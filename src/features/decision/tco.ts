import {
	EMPLOYER_CONTRIBUTION_RATE,
	PILLAR_TWO,
	STANDARD_CIT,
	sbieRates,
} from "./reference-costs";

export type TcoInput = {
	horizonYears: number; // 10–15
	startYear: number; // first operating calendar year (for SBIE transition)
	discountRate: number; // e.g. 0.1
	upfront: number; // year-0 capex, VND
	depreciationYears: number;
	areaM2: number;
	rentPerM2Year: number;
	rentEscalation: number;
	workers: number;
	monthlyWage: number; // gross, VND
	wageGrowth: number;
	annualMWh: number;
	tariffPerKWh: number;
	tariffGrowth: number;
	revenueYear1: number;
	revenueGrowth: number;
	variableCostShare: number; // materials etc. as share of revenue
	containersPerYear: number;
	freightKmOneWay: number;
	freightCostPerKm: number;
	citRates: number[]; // per operating year; shorter arrays repeat the standard rate
	landExemptYears: number;
	pillarTwoInScope: boolean;
};

export type TcoYear = {
	year: number;
	calendarYear: number;
	revenue: number;
	variable: number;
	labor: number;
	power: number;
	rent: number;
	freight: number;
	ebitda: number;
	depreciation: number;
	taxable: number;
	cit: number;
	topUp: number;
	cashFlow: number;
	discounted: number;
};

/** CIT schedule: preferential rate for N years, with exemption then 50% reduction. */
export function incentiveSchedule(
	horizon: number,
	opts: {
		preferentialRate: number;
		preferentialYears: number;
		exemptYears: number;
		halfYears: number;
	},
): number[] {
	return Array.from({ length: horizon }, (_, i) => {
		const base =
			i < opts.preferentialYears ? opts.preferentialRate : STANDARD_CIT;
		if (i < opts.exemptYears) return 0;
		if (i < opts.exemptYears + opts.halfYears) return base / 2;
		return base;
	});
}

export function npv(rate: number, flows: number[]) {
	return flows.reduce((s, f, t) => s + f / (1 + rate) ** t, 0);
}

/** IRR by bisection on [-0.99, 10]; null when cash flows never change sign. */
export function irr(flows: number[]): number | null {
	if (!flows.some((f) => f < 0) || !flows.some((f) => f > 0)) return null;
	let lo = -0.99;
	let hi = 10;
	let fLo = npv(lo, flows);
	if (fLo * npv(hi, flows) > 0) return null;
	for (let i = 0; i < 200; i++) {
		const mid = (lo + hi) / 2;
		const fMid = npv(mid, flows);
		if (Math.abs(fMid) < 1e-6 || hi - lo < 1e-9) return mid;
		if (fLo * fMid < 0) hi = mid;
		else {
			lo = mid;
			fLo = fMid;
		}
	}
	return (lo + hi) / 2;
}

/** Fractional payback year (interpolated); null if never recovered. */
export function payback(flows: number[]): number | null {
	let cum = 0;
	for (let t = 0; t < flows.length; t++) {
		const prev = cum;
		cum += flows[t];
		if (t > 0 && cum >= 0 && prev < 0) return t - 1 + -prev / flows[t];
	}
	return null;
}

const ok = (v: number) => Number.isFinite(v) && v >= 0;

export function estimateTco(input: TcoInput) {
	const n = input.horizonYears;
	if (
		!Number.isInteger(n) ||
		n < 10 ||
		n > 15 ||
		!Number.isInteger(input.startYear) ||
		!Number.isInteger(input.depreciationYears) ||
		input.depreciationYears < 1 ||
		![
			input.rentEscalation,
			input.wageGrowth,
			input.tariffGrowth,
			input.revenueGrowth,
		].every((v) => Number.isFinite(v) && v > -1) ||
		!(input.discountRate > -1 && input.discountRate < 1) ||
		![
			input.upfront,
			input.areaM2,
			input.rentPerM2Year,
			input.workers,
			input.monthlyWage,
			input.annualMWh,
			input.tariffPerKWh,
			input.revenueYear1,
			input.containersPerYear,
			input.freightKmOneWay,
			input.freightCostPerKm,
		].every(ok) ||
		!(input.variableCostShare >= 0 && input.variableCostShare < 1) ||
		!input.citRates.every((r) => r >= 0 && r <= STANDARD_CIT) ||
		!Number.isInteger(input.landExemptYears) ||
		input.landExemptYears < 0
	)
		return null;

	const rows: TcoYear[] = [];
	const flows = [-input.upfront];
	let topUpTotal = 0;
	let citTotal = 0;
	let citAtStandard = 0;
	for (let i = 0; i < n; i++) {
		const calendarYear = input.startYear + i;
		const revenue = input.revenueYear1 * (1 + input.revenueGrowth) ** i;
		const variable = revenue * input.variableCostShare;
		const payroll =
			input.workers * input.monthlyWage * 12 * (1 + input.wageGrowth) ** i;
		const labor = payroll * (1 + EMPLOYER_CONTRIBUTION_RATE);
		const power =
			input.annualMWh *
			1000 *
			input.tariffPerKWh *
			(1 + input.tariffGrowth) ** i;
		const rent =
			i < input.landExemptYears
				? 0
				: input.areaM2 * input.rentPerM2Year * (1 + input.rentEscalation) ** i;
		const freight =
			input.containersPerYear *
			input.freightKmOneWay *
			2 *
			input.freightCostPerKm;
		const ebitda = revenue - variable - labor - power - rent - freight;
		const depreciation =
			i < input.depreciationYears ? input.upfront / input.depreciationYears : 0;
		const taxable = ebitda - depreciation;
		const rate = input.citRates[i] ?? STANDARD_CIT;
		const cit = Math.max(0, taxable) * rate;
		// QDMTT top-up: (15% − ETR) × (GloBE income − SBIE), simplified to one entity.
		let topUp = 0;
		if (input.pillarTwoInScope && taxable > 0) {
			const etr = cit / taxable;
			const remainingBook = Math.max(0, input.upfront - depreciation * i);
			const sbie = sbieRates(calendarYear);
			const excess = Math.max(
				0,
				taxable - sbie.payroll * labor - sbie.tangible * remainingBook,
			);
			topUp = Math.max(0, PILLAR_TWO.minimumRate - etr) * excess;
		}
		const cashFlow = ebitda - cit - topUp;
		flows.push(cashFlow);
		topUpTotal += topUp;
		citTotal += cit;
		citAtStandard += Math.max(0, taxable) * STANDARD_CIT;
		rows.push({
			year: i + 1,
			calendarYear,
			revenue,
			variable,
			labor,
			power,
			rent,
			freight,
			ebitda,
			depreciation,
			taxable,
			cit,
			topUp,
			cashFlow,
			discounted: cashFlow / (1 + input.discountRate) ** (i + 1),
		});
	}
	const discountedFlows = flows.map(
		(f, t) => f / (1 + input.discountRate) ** t,
	);
	const incentiveGross = citAtStandard - citTotal;
	return {
		rows,
		npv: npv(input.discountRate, flows),
		irr: irr(flows),
		payback: payback(flows),
		discountedPayback: payback(discountedFlows),
		totals: {
			cit: citTotal,
			topUp: topUpTotal,
			incentiveGross,
			// What the CIT incentive is really worth once the QDMTT claws part of it back.
			incentiveNet: incentiveGross - topUpTotal,
		},
	};
}
