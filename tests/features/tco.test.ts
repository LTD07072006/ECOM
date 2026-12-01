import { expect, test } from "bun:test";
import {
	blendedTariff,
	EVN_PRODUCTION_TARIFF,
	REGIONAL_MIN_WAGE,
} from "../../src/features/decision/reference-costs";
import {
	estimateTco,
	incentiveSchedule,
	irr,
	npv,
	payback,
	type TcoInput,
} from "../../src/features/decision/tco";

const base: TcoInput = {
	horizonYears: 10,
	startYear: 2027,
	discountRate: 0.1,
	upfront: 100e9,
	depreciationYears: 10,
	areaM2: 20_000,
	rentPerM2Year: 1_500_000,
	rentEscalation: 0.03,
	workers: 300,
	monthlyWage: REGIONAL_MIN_WAGE.values.I * 1.6,
	wageGrowth: 0.06,
	annualMWh: 4_000,
	tariffPerKWh: blendedTariff("1-35kV") ?? 0,
	tariffGrowth: 0.03,
	revenueYear1: 400e9,
	revenueGrowth: 0.05,
	variableCostShare: 0.6,
	containersPerYear: 800,
	freightKmOneWay: 60,
	freightCostPerKm: 30_000,
	citRates: [],
	landExemptYears: 0,
	pillarTwoInScope: false,
};

test("financial helpers", () => {
	expect(npv(0.1, [-100, 110])).toBeCloseTo(0, 9);
	expect(irr([-100, 110])).toBeCloseTo(0.1, 6);
	expect(irr([100, 100])).toBeNull();
	expect(payback([-100, 40, 40, 40])).toBeCloseTo(2.5, 9);
	expect(payback([-100, 10])).toBeNull();
});

test("reference data is the 2026 statutory values", () => {
	expect(REGIONAL_MIN_WAGE.values.I).toBe(5_310_000);
	expect(REGIONAL_MIN_WAGE.values.IV).toBe(3_700_000);
	expect(EVN_PRODUCTION_TARIFF.values["1-35kV"]).toEqual({
		normal: 1814,
		offPeak: 1166,
		peak: 3348,
	});
	expect(blendedTariff("1-35kV", { normal: 1, offPeak: 0, peak: 0 })).toBe(
		1814,
	);
});

test("incentive schedule: 4 yrs exempt, 9 yrs 50% of 10%", () => {
	const s = incentiveSchedule(15, {
		preferentialRate: 0.1,
		preferentialYears: 15,
		exemptYears: 4,
		halfYears: 9,
	});
	expect(s.slice(0, 4)).toEqual([0, 0, 0, 0]);
	expect(s[4]).toBe(0.05);
	expect(s[13]).toBe(0.1);
	expect(s).toHaveLength(15);
});

test("TCO produces consistent NPV/IRR/payback and rejects bad horizons", () => {
	const r = estimateTco(base);
	expect(r).not.toBeNull();
	if (!r) return;
	expect(r.rows).toHaveLength(10);
	const flows = [-base.upfront, ...r.rows.map((x) => x.cashFlow)];
	expect(r.npv).toBeCloseTo(npv(0.1, flows), 0);
	if (r.irr !== null) expect(npv(r.irr, flows)).toBeLessThan(1e3);
	expect(r.rows[0].cit).toBeCloseTo(Math.max(0, r.rows[0].taxable) * 0.2, 0);
	expect(estimateTco({ ...base, horizonYears: 5 })).toBeNull();
	expect(estimateTco({ ...base, citRates: [0.25] })).toBeNull();
});

test("QDMTT claws back tax-holiday value for in-scope groups", () => {
	const holiday = incentiveSchedule(10, {
		preferentialRate: 0.1,
		preferentialYears: 10,
		exemptYears: 4,
		halfYears: 6,
	});
	const out = estimateTco({
		...base,
		citRates: holiday,
		pillarTwoInScope: false,
	});
	const inScope = estimateTco({
		...base,
		citRates: holiday,
		pillarTwoInScope: true,
	});
	expect(out?.totals.topUp).toBe(0);
	expect(inScope?.totals.topUp ?? 0).toBeGreaterThan(0);
	expect(inScope?.totals.incentiveNet ?? 0).toBeLessThan(
		out?.totals.incentiveNet ?? 0,
	);
	expect(inScope?.npv ?? 0).toBeLessThan(out?.npv ?? 0);
	// No top-up when ETR is already ≥ 15% (standard 20%).
	expect(estimateTco({ ...base, pillarTwoInScope: true })?.totals.topUp).toBe(
		0,
	);
});
