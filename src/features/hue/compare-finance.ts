/**
 * So sánh mặt bằng — hòa vốn trên đúng những con số người xem tự nhập.
 *
 * Pure module: no React, no DOM. It never supplies a rent, a price or a sales
 * forecast. A missing or impossible input stops the arithmetic with a named
 * problem instead of a number that looks like evidence.
 *
 * Fixed monthly costs are rent, payroll, utilities and operations. Fit-out is a
 * one-time amount, so it stays out of the monthly sum and only returns as the
 * payback of the monthly surplus.
 */

export type CompareFinance = {
	rent: number;
	fitOut: number;
	payroll: number;
	utilities: number;
	operations: number;
	price: number;
	variableCost: number;
	days: number;
	orders: number;
};

export const financeFields = [
	"rent",
	"fitOut",
	"payroll",
	"utilities",
	"operations",
	"price",
	"variableCost",
	"days",
	"orders",
] as const;
export type FinanceField = (typeof financeFields)[number];
export type FinanceDraft = Partial<Record<FinanceField, string>>;

/** A calendar month has at most 31 open days. */
export const maxDaysPerMonth = 31;

export type FinanceProblem =
	| "finite"
	| "negative"
	| "price"
	| "contribution"
	| "days";

export type FinanceReadout = {
	input: CompareFinance;
	/** Rent + payroll + utilities + operations, VND per month. */
	monthlyFixed: number | null;
	/** Price minus variable cost of one order, VND. */
	contribution: number | null;
	/** Orders a month that cover the fixed costs, before rounding up. */
	breakEvenMonth: number | null;
	/** Orders a day that cover the fixed costs, rounded up. */
	breakEvenPerDay: number | null;
	/** Orders × days × contribution − monthly fixed, VND per month. */
	surplusMonth: number | null;
	/** The rent at which the entered orders just break even, VND per month. */
	maxRent: number | null;
	/** Max rent minus the rent being paid, VND per month. */
	rentHeadroom: number | null;
	/** Months of the monthly surplus needed to pay the one-time fit-out. */
	paybackMonths: number | null;
	problems: FinanceProblem[];
	usable: boolean;
};

/**
 * The first reason the input cannot carry a break-even readout, or nothing.
 * Each check stops on its own so one message names one fixable field.
 */
function financeProblems(input: CompareFinance): FinanceProblem[] {
	if (!financeFields.every((field) => Number.isFinite(input[field])))
		return ["finite"];
	if (financeFields.some((field) => input[field] < 0)) return ["negative"];
	if (!(input.price > 0)) return ["price"];
	if (
		!Number.isInteger(input.days) ||
		input.days < 1 ||
		input.days > maxDaysPerMonth
	)
		return ["days"];
	if (!(input.price - input.variableCost > 0)) return ["contribution"];
	return [];
}

const empty: Omit<FinanceReadout, "input" | "problems" | "usable"> = {
	monthlyFixed: null,
	contribution: null,
	breakEvenMonth: null,
	breakEvenPerDay: null,
	surplusMonth: null,
	maxRent: null,
	rentHeadroom: null,
	paybackMonths: null,
};

const DIVISION_EPS = 1e-9;

function normalizeZero(value: number): number {
	return value === 0 ? 0 : value;
}

/**
 * Exact ceiling for non-negative integer ratios with floating-point epsilon
 * guard so exact multiples (e.g. 30,000,000 / 600,000 = 50) never jump up by 1.
 */
function exactCeilRatio(numerator: number, denominator: number): number {
	if (Number.isSafeInteger(numerator) && Number.isSafeInteger(denominator)) {
		const quotient = Math.trunc(numerator / denominator);
		const remainder = numerator % denominator;
		if (remainder === 0) return normalizeZero(quotient);
		return numerator > 0 ? quotient + 1 : quotient;
	}
	const raw = numerator / denominator;
	const nearest = Math.round(raw);
	if (Math.abs(raw - nearest) <= DIVISION_EPS) return normalizeZero(nearest);
	return normalizeZero(Math.ceil(raw - DIVISION_EPS));
}

/** One threshold rule for site finance, research scenarios and feasibility. */
export function orderThresholds(
	fixed: number | null,
	margin: number | null,
	days: number | null,
) {
	if (
		fixed == null ||
		margin == null ||
		days == null ||
		!Number.isFinite(fixed) ||
		fixed < 0 ||
		!Number.isFinite(margin) ||
		margin <= 0 ||
		!Number.isInteger(days) ||
		days < 1 ||
		days > maxDaysPerMonth ||
		!Number.isFinite(margin * days)
	)
		return null;
	const exactMonth = fixed / margin;
	if (!Number.isFinite(exactMonth)) return null;
	return {
		exactMonth,
		month: exactCeilRatio(fixed, margin),
		day: exactCeilRatio(fixed, margin * days),
	};
}

export function financeReadout(input: CompareFinance): FinanceReadout {
	const problems = financeProblems(input);
	if (problems.length) return { input, ...empty, problems, usable: false };

	const contribution = input.price - input.variableCost;
	const monthlyFixed =
		input.rent + input.payroll + input.utilities + input.operations;
	const thresholds = orderThresholds(monthlyFixed, contribution, input.days);
	if (!thresholds)
		return { input, ...empty, problems: ["finite"], usable: false };
	const { exactMonth: breakEvenMonth, day: breakEvenPerDay } = thresholds;
	const grossMonth = input.orders * input.days * contribution;
	if (!Number.isFinite(grossMonth))
		return { input, ...empty, problems: ["finite"], usable: false };
	const surplusMonth = grossMonth - monthlyFixed;
	const maxRent =
		grossMonth - (input.payroll + input.utilities + input.operations);
	return {
		input,
		monthlyFixed,
		contribution,
		breakEvenMonth,
		breakEvenPerDay,
		surplusMonth,
		maxRent,
		rentHeadroom: maxRent - input.rent,
		paybackMonths:
			input.fitOut > 0 && surplusMonth > 0 ? input.fitOut / surplusMonth : null,
		problems,
		usable: true,
	};
}

/**
 * A ranking over the complete readouts, or nothing when fewer than two are
 * complete: one site alone has no order to be first in. Equal rent headroom
 * shares a rank, and the next rank skips the places the tie used (1, 1, 3).
 */
export type FinanceRanking = {
	/** Readout indices, best rent headroom first; ties keep input order. */
	order: number[];
	/** Standard competition rank per input index; null when not ranked. */
	rank: (number | null)[];
	/** Every index sharing rank 1; empty unless two readouts can be compared. */
	leaders: number[];
	/** Readouts with complete inputs, whatever the ranking decided. */
	complete: number;
};

export function rankFinance(
	readouts: readonly FinanceReadout[],
): FinanceRanking {
	const rank: (number | null)[] = readouts.map(() => null);
	const usable = readouts
		.map((readout, index) => ({ readout, index }))
		.filter(({ readout }) => readout.usable);
	if (usable.length < 2)
		return { order: [], rank, leaders: [], complete: usable.length };

	usable.sort(
		(a, b) =>
			(b.readout.rentHeadroom ?? 0) - (a.readout.rentHeadroom ?? 0) ||
			a.index - b.index,
	);
	let previousHeadroom: number | null = null;
	let previousRank = 0;
	usable.forEach(({ readout, index }, position) => {
		const headroom = readout.rentHeadroom ?? 0;
		const place = headroom === previousHeadroom ? previousRank : position + 1;
		rank[index] = place;
		previousHeadroom = headroom;
		previousRank = place;
	});
	const order = usable.map(({ index }) => index);
	return {
		order,
		rank,
		leaders: order.filter((index) => rank[index] === 1),
		complete: order.length,
	};
}

export type Reversal = {
	/** Rent change in percent, shared by both sites, at which they tie. */
	rentPercent: number | null;
	/** Orders a day both sites would need for their headroom to tie. */
	ordersPerDay: number | null;
};

/**
 * The two conditions that would flip the order of two sites: one rent change
 * applied to both, or one order level in common. Both follow from the entered
 * numbers, so a reversal outside a possible range (negative rent) reads as a
 * null instead of an invented scenario.
 */
export function reversalBetween(
	a: CompareFinance,
	b: CompareFinance,
): Reversal | null {
	const readoutA = financeReadout(a);
	const readoutB = financeReadout(b);
	const contributionA = readoutA.contribution;
	const contributionB = readoutB.contribution;
	const maxRentA = readoutA.maxRent;
	const maxRentB = readoutB.maxRent;
	if (
		contributionA === null ||
		contributionB === null ||
		maxRentA === null ||
		maxRentB === null
	)
		return null;

	const rentDiff = a.rent - b.rent;
	const rentPercent =
		rentDiff === 0 ? null : ((maxRentA - maxRentB) / rentDiff - 1) * 100;

	const gainDiff = contributionA * a.days - contributionB * b.days;
	const fixedDiff =
		a.payroll +
		a.utilities +
		a.operations +
		a.rent -
		(b.payroll + b.utilities + b.operations + b.rent);
	return {
		rentPercent,
		ordersPerDay: gainDiff === 0 ? null : fixedDiff / gainDiff,
	};
}

/** Fields whose box is empty or not a number, in the form's order. */
export function draftGaps(draft: FinanceDraft): FinanceField[] {
	return financeFields.filter((field) => {
		const text = (draft[field] ?? "").trim();
		return text === "" || !Number.isFinite(Number(text));
	});
}

/** The typed numbers, or null while any box still needs a number. */
export function parseFinanceDraft(draft: FinanceDraft): CompareFinance | null {
	if (draftGaps(draft).length) return null;
	const value = {} as CompareFinance;
	for (const field of financeFields) value[field] = Number(draft[field]);
	return value;
}

/** Every box empty: the readout that carries no decision. */
export const blankFinance: CompareFinance = {
	rent: 0,
	fitOut: 0,
	payroll: 0,
	utilities: 0,
	operations: 0,
	price: 0,
	variableCost: 0,
	days: 0,
	orders: 0,
};

/* ----------------------------------------------------- P1.3: framing labels */

/**
 * Explicit distinction between operating surplus on user-entered costs and net
 * profit (which also depends on taxes, depreciation, loan interest, shrinkage).
 */
export const SURPLUS_BASIS_NOTE = {
	vi: "Thặng dư theo chi phí đã nhập — chưa phải lợi nhuận ròng (chưa gồm thuế, khấu hao, lãi vay hoặc hao hụt nếu chưa nhập).",
	en: "Operating surplus on entered costs — not net profit (excludes taxes, depreciation, loan interest, or shrinkage unless entered).",
} as const;

/* -------------------------------------------- P1.3: pairwise order threshold */

export type PairwiseThresholdProblem =
	| "missing_target"
	| "missing_baseline"
	| "non_positive_contribution"
	| "invalid_days"
	| "invalid_target"
	| "invalid_baseline";

export type PairwiseOrderThreshold = {
	usable: boolean;
	reason: PairwiseThresholdProblem | null;
	explanation: { vi: string; en: string } | null;
	/** Baseline monthly operating surplus on entered costs (du_A), VND/month. */
	baselineSurplusMonth: number | null;
	/** Target current monthly operating surplus on entered costs (du_B), VND/month. */
	targetCurrentSurplusMonth: number | null;
	/** Current surplus difference (du_B - du_A), VND/month. */
	currentSurplusDelta: number | null;
	/** Target monthly fixed costs (coDinh_B), VND/month. */
	targetMonthlyFixed: number | null;
	/** Target contribution margin per order (bien_B), VND. */
	targetContribution: number | null;
	/** Target monthly gain per 1 daily order (ngayMo_B × bien_B), VND. */
	targetMonthlyGainPerDailyOrder: number | null;
	/** Unrounded threshold nguong_B = (du_A + coDinh_B) / (ngayMo_B × bien_B). */
	exactThreshold: number | null;
	/**
	 * Minimum integer orders/day for target not to fall below baseline:
	 * `max(0, ceil(nguong_B))`.
	 */
	ordersToMatch: number | null;
	/**
	 * Minimum integer orders/day for target to strictly beat baseline:
	 * `max(0, floor(nguong_B) + 1)`.
	 */
	ordersToBeat: number | null;
	/**
	 * True ONLY when `ordersToMatch` produces an exact tie with baseline
	 * (`nguong_B` is a non-negative integer). Never true when `nguong_B` is fractional.
	 */
	isExactTieAtMatch: boolean;
	/** Target monthly operating surplus at `ordersToMatch` orders/day, VND/month. */
	targetSurplusAtMatch: number | null;
	/** Target monthly operating surplus at `ordersToBeat` orders/day, VND/month. */
	targetSurplusAtBeat: number | null;
	/** True when baseline and target are both losing (surplus < 0) at `ordersToMatch`. */
	bothLosingAtMatch: boolean;
	/** True when target is still losing (surplus < 0) even at `ordersToBeat`. */
	targetLosingAtBeat: boolean;
	/** Additional daily orders from target's current orders to match baseline. */
	deltaFromCurrentToMatch: number | null;
	/** Additional daily orders from target's current orders to strictly beat baseline. */
	deltaFromCurrentToBeat: number | null;
	/** Framing note separating entered-cost operating surplus from net profit. */
	surplusBasisNote: { vi: string; en: string };
};

const thresholdExplanations: Record<
	PairwiseThresholdProblem,
	{ vi: string; en: string }
> = {
	missing_target: {
		vi: "Chưa đủ đầu vào tài chính cho điểm cần đối chiếu.",
		en: "Missing financial inputs for the target site.",
	},
	missing_baseline: {
		vi: "Chưa đủ đầu vào tài chính cho điểm làm mốc so sánh.",
		en: "Missing financial inputs for the baseline site.",
	},
	non_positive_contribution: {
		vi: "Biên đóng góp mỗi đơn không dương (giá bán ≤ biến phí), nên tăng số đơn mỗi ngày không thể cải thiện thặng dư tháng.",
		en: "Contribution margin per order is non-positive (price ≤ variable cost), so increasing daily orders cannot improve monthly surplus.",
	},
	invalid_days: {
		vi: "Số ngày mở cửa mỗi tháng của điểm cần đối chiếu không hợp lệ (cần số nguyên từ 1 đến 31).",
		en: "Target open days per month must be an integer between 1 and 31.",
	},
	invalid_target: {
		vi: "Đầu vào tài chính của điểm cần đối chiếu chưa hợp lệ.",
		en: "Target site financial inputs are invalid.",
	},
	invalid_baseline: {
		vi: "Đầu vào tài chính của điểm làm mốc chưa hợp lệ.",
		en: "Baseline site financial inputs are invalid.",
	},
};

function unavailableThreshold(
	reason: PairwiseThresholdProblem,
	extra?: Partial<
		Pick<
			PairwiseOrderThreshold,
			"baselineSurplusMonth" | "targetMonthlyFixed" | "targetContribution"
		>
	>,
): PairwiseOrderThreshold {
	return {
		usable: false,
		reason,
		explanation: thresholdExplanations[reason],
		baselineSurplusMonth: extra?.baselineSurplusMonth ?? null,
		targetCurrentSurplusMonth: null,
		currentSurplusDelta: null,
		targetMonthlyFixed: extra?.targetMonthlyFixed ?? null,
		targetContribution: extra?.targetContribution ?? null,
		targetMonthlyGainPerDailyOrder: null,
		exactThreshold: null,
		ordersToMatch: null,
		ordersToBeat: null,
		isExactTieAtMatch: false,
		targetSurplusAtMatch: null,
		targetSurplusAtBeat: null,
		bothLosingAtMatch: false,
		targetLosingAtBeat: false,
		deltaFromCurrentToMatch: null,
		deltaFromCurrentToBeat: null,
		surplusBasisNote: { ...SURPLUS_BASIS_NOTE },
	};
}

/**
 * Answers "How many orders per day must `target` (B) sell to match or beat
 * `baseline` (A) while `baseline` stays unchanged?".
 *
 * Uses integer-safe division when inputs are safe integers and an epsilon guard
 * for floating-point values so exact integers never misround. Never returns
 * `NaN` or `Infinity`, and flags losing-side ties so callers never claim profit
 * when both sites are losing money.
 */
export function ordersToMatchOrBeat(
	target: CompareFinance | null | undefined,
	baseline: CompareFinance | null | undefined,
): PairwiseOrderThreshold {
	if (!target) return unavailableThreshold("missing_target");
	if (!baseline) return unavailableThreshold("missing_baseline");

	const baselineReadout = financeReadout(baseline);
	const targetReadout = financeReadout(target);

	const rawTargetContribution =
		Number.isFinite(target.price) && Number.isFinite(target.variableCost)
			? target.price - target.variableCost
			: null;
	const rawTargetFixed =
		Number.isFinite(target.rent) &&
		Number.isFinite(target.payroll) &&
		Number.isFinite(target.utilities) &&
		Number.isFinite(target.operations)
			? target.rent + target.payroll + target.utilities + target.operations
			: null;

	if (!targetReadout.usable) {
		if (targetReadout.problems.includes("contribution")) {
			return unavailableThreshold("non_positive_contribution", {
				baselineSurplusMonth: baselineReadout.surplusMonth,
				targetMonthlyFixed: rawTargetFixed,
				targetContribution: rawTargetContribution,
			});
		}
		if (targetReadout.problems.includes("days")) {
			return unavailableThreshold("invalid_days", {
				baselineSurplusMonth: baselineReadout.surplusMonth,
				targetMonthlyFixed: rawTargetFixed,
				targetContribution: rawTargetContribution,
			});
		}
		return unavailableThreshold("invalid_target", {
			baselineSurplusMonth: baselineReadout.surplusMonth,
		});
	}

	if (!baselineReadout.usable) {
		return unavailableThreshold("invalid_baseline", {
			targetMonthlyFixed: targetReadout.monthlyFixed,
			targetContribution: targetReadout.contribution,
		});
	}

	const duA = baselineReadout.surplusMonth;
	const duB = targetReadout.surplusMonth;
	const coDinhB = targetReadout.monthlyFixed;
	const bienB = targetReadout.contribution;
	if (duA === null || duB === null || coDinhB === null || bienB === null) {
		return unavailableThreshold("invalid_target");
	}

	const denominator = target.days * bienB;
	if (!Number.isFinite(denominator) || denominator <= 0) {
		return unavailableThreshold("non_positive_contribution", {
			baselineSurplusMonth: duA,
			targetMonthlyFixed: coDinhB,
			targetContribution: bienB,
		});
	}

	const numerator = duA + coDinhB;
	if (!Number.isFinite(numerator)) {
		return unavailableThreshold("invalid_target");
	}

	let exactThreshold: number;
	let rawCeil: number;
	let rawFloorPlusOne: number;
	let isExactInteger: boolean;

	if (Number.isSafeInteger(numerator) && Number.isSafeInteger(denominator)) {
		const remainder = numerator % denominator;
		if (remainder === 0) {
			const quotient = normalizeZero(numerator / denominator);
			exactThreshold = quotient;
			rawCeil = quotient;
			rawFloorPlusOne = quotient + 1;
			isExactInteger = true;
		} else {
			exactThreshold = numerator / denominator;
			const floored = Math.floor(exactThreshold);
			rawCeil = floored + 1;
			rawFloorPlusOne = floored + 1;
			isExactInteger = false;
		}
	} else {
		const raw = numerator / denominator;
		const nearest = Math.round(raw);
		if (Math.abs(raw - nearest) <= DIVISION_EPS) {
			exactThreshold = normalizeZero(nearest);
			rawCeil = normalizeZero(nearest);
			rawFloorPlusOne = normalizeZero(nearest + 1);
			isExactInteger = true;
		} else {
			exactThreshold = raw;
			rawCeil = Math.ceil(raw - DIVISION_EPS);
			rawFloorPlusOne = Math.floor(raw + DIVISION_EPS) + 1;
			isExactInteger = false;
		}
	}

	const ordersToMatch = normalizeZero(Math.max(0, rawCeil));
	const ordersToBeat = normalizeZero(Math.max(0, rawFloorPlusOne));
	// A clamped negative threshold (e.g. -2 -> 0) means target ALREADY beats baseline at 0 orders,
	// so it is NOT an exact tie at 0.
	const isExactTieAtMatch = isExactInteger && rawCeil >= 0;

	const targetSurplusAtMatch = normalizeZero(
		ordersToMatch * denominator - coDinhB,
	);
	const targetSurplusAtBeat = normalizeZero(
		ordersToBeat * denominator - coDinhB,
	);

	return {
		usable: true,
		reason: null,
		explanation: null,
		baselineSurplusMonth: normalizeZero(duA),
		targetCurrentSurplusMonth: normalizeZero(duB),
		currentSurplusDelta: normalizeZero(duB - duA),
		targetMonthlyFixed: normalizeZero(coDinhB),
		targetContribution: normalizeZero(bienB),
		targetMonthlyGainPerDailyOrder: normalizeZero(denominator),
		exactThreshold: normalizeZero(exactThreshold),
		ordersToMatch,
		ordersToBeat,
		isExactTieAtMatch,
		targetSurplusAtMatch,
		targetSurplusAtBeat,
		bothLosingAtMatch: duA < 0 && targetSurplusAtMatch < 0,
		targetLosingAtBeat: targetSurplusAtBeat < 0,
		deltaFromCurrentToMatch: normalizeZero(ordersToMatch - target.orders),
		deltaFromCurrentToBeat: normalizeZero(ordersToBeat - target.orders),
		surplusBasisNote: { ...SURPLUS_BASIS_NOTE },
	};
}

/* ------------------------------------ P1.3: 12/24/36-month cumulative cash */

export const cashFlowHorizons = [12, 24, 36] as const;
export type CashFlowHorizon = (typeof cashFlowHorizons)[number];

/** Illustrative ramp-up preset for the first 3 operating months (40% -> 70% -> 100%). */
export const HUE_RAMP_UP_PRESET = [0.4, 0.7, 1.0] as const;

/**
 * Illustrative Hue monthly seasonality preset (Jan–Dec).
 * Sum = 12.00, mean = 1.00 — redistributes revenue across the year without
 * inventing extra annual volume. Reflects Tet lift, peak spring/summer travel,
 * and rainy/flood dip in Oct–Nov.
 */
export const HUE_SEASONALITY_PRESET = [
	0.95, 1.1, 1.0, 1.15, 1.15, 1.1, 1.05, 0.95, 0.95, 0.75, 0.75, 1.1,
] as const;

/** Default illustrative flood-closure days per year for Hue rainy-season sensitivity. */
export const HUE_DEFAULT_FLOOD_CLOSURE_DAYS = 5;

export const HUE_SEASONALITY_NOTE = {
	vi: "Hệ số mùa vụ, giai đoạn chạy đà và ngày đóng cửa mùa mưa lũ là giả định minh họa do người dùng tùy chỉnh, không phải dự báo doanh thu đã kiểm chứng.",
	en: "Seasonality multipliers, ramp-up pacing, and flood-closure days are illustrative user-editable assumptions, not verified revenue forecasts.",
} as const;

export type CashFlowOptions = {
	/** Optional refundable security deposit locked at month 0, VND. */
	deposit?: number;
	/**
	 * Month when the refundable deposit is assumed returned (`1..months`), or
	 * `null` if kept held for the full horizon. Defaults to `months` when
	 * `deposit > 0`.
	 */
	depositRefundMonth?: number | null;
	/** Optional per-month demand ramp-up multipliers starting at operating month 1 (e.g. `[0.4, 0.7, 1.0]`). */
	rampUpMonths?: readonly number[];
	/** Optional 12-element calendar-month seasonality multipliers (index 0 = Jan .. 11 = Dec). */
	seasonalityMultipliers?: readonly number[];
	/** Optional 1-based calendar month (`1..12`) corresponding to operating month 1. Defaults to `1`. */
	startMonth?: number;
	/** Optional annual flood-closure days (allocated across Oct–Nov when feasible). */
	floodClosureDaysPerYear?: number;
	/** Optional override for upfront non-refundable capex at month 0 (replaces `finance.fitOut`). */
	upfrontCapexOverride?: number;
};

export type CashFlowPoint = {
	month: number;
	/** Operating flow in this month: `-fitOut` at month 0, `surplusMonth` at months 1..N. */
	operatingCashFlow: number;
	/**
	 * Cumulative operating cash flow (`-fitOut + month × surplusMonth`).
	 * Fit-out is deducted once at month 0; refundable deposit is tracked
	 * separately in `cashHeld` and `cumulativeNetCash`.
	 */
	cumulativeCashFlow: number;
	/** Refundable deposit movement in this month (`-deposit` at month 0, `+deposit` at refund). */
	depositFlow: number;
	/** Refundable deposit cash still tied up with the landlord at month end, VND. */
	cashHeld: number;
	/** Total cumulative cash position including tied-up deposit (`cumulativeCashFlow - cashHeld`). */
	cumulativeNetCash: number;
};

export type CashFlowProblem =
	| "missing_finance"
	| "invalid_finance"
	| "invalid_horizon"
	| "invalid_deposit"
	| "invalid_refund_month"
	| "invalid_ramp_up"
	| "invalid_seasonality"
	| "invalid_start_month"
	| "invalid_flood_days"
	| "invalid_capex";

export type CumulativeCashFlowSchedule = {
	usable: boolean;
	reason: CashFlowProblem | null;
	months: CashFlowHorizon;
	fitOut: number | null;
	deposit: number;
	depositRefundMonth: number | null;
	surplusMonth: number | null;
	points: CashFlowPoint[];
	/**
	 * First integer month in `0..months` where `cumulativeCashFlow >= 0` AND
	 * `surplusMonth > 0`; `null` whenever `surplusMonth <= 0` or cumulative cash
	 * flow has not recovered within the horizon.
	 */
	paybackMonth: number | null;
	/** Unrounded `fitOut / surplusMonth` when `fitOut > 0` and `surplusMonth > 0`, else `null`. */
	exactPaybackMonths: number | null;
	endCumulativeCashFlow: number | null;
	endCashHeld: number;
	endCumulativeNetCash: number | null;
	/** Lowest cumulative operating cash flow across months `0..months`. */
	minCumulativeCashFlow: number | null;
	/** Lowest cumulative net cash (including tied-up deposit) across months `0..months`. */
	minCumulativeNetCash: number | null;
	/** First month where `cumulativeNetCash` reaches its minimum. */
	cashTroughMonth: number | null;
	/** Extra operating working-capital buffer needed beyond upfront capex + deposit to survive the trough. */
	minWorkingCapitalBufferVnd: number | null;
	/** Total peak cash outlay from pocket (`max(0, -minCumulativeNetCash)`). */
	peakCashOutlayVnd: number | null;
	/** True if cumulative operating cash flow dips back below 0 after reaching payback. */
	dipsAfterPayback: boolean;
	/** True when seasonality multipliers were provided. */
	seasonalityApplied: boolean;
	/** True when ramp-up multipliers were provided. */
	rampUpApplied: boolean;
	surplusBasisNote: { vi: string; en: string };
};

function unavailableCashFlow(
	months: CashFlowHorizon,
	reason: CashFlowProblem,
): CumulativeCashFlowSchedule {
	return {
		usable: false,
		reason,
		months,
		fitOut: null,
		deposit: 0,
		depositRefundMonth: null,
		surplusMonth: null,
		points: [],
		paybackMonth: null,
		exactPaybackMonths: null,
		endCumulativeCashFlow: null,
		endCashHeld: 0,
		endCumulativeNetCash: null,
		minCumulativeCashFlow: null,
		minCumulativeNetCash: null,
		cashTroughMonth: null,
		minWorkingCapitalBufferVnd: null,
		peakCashOutlayVnd: null,
		dipsAfterPayback: false,
		seasonalityApplied: false,
		rampUpApplied: false,
		surplusBasisNote: { ...SURPLUS_BASIS_NOTE },
	};
}

/**
 * Builds a 12 / 24 / 36-month cumulative cash-flow schedule on entered costs.
 *
 * - Month 0 deducts one-time `fitOut` (or `upfrontCapexOverride`) once (never double-counted).
 * - Optional `deposit` is separated into `cashHeld` and `depositFlow` so locked
 *   security deposits are never confused with operating expenses.
 * - Flat fast-path stays bit-for-bit identical when dynamic options are omitted.
 * - `paybackMonth` is strictly `null` whenever `surplusMonth <= 0` (flat) or when
 *   `cumulativeCashFlow` never reaches `>= 0` inside the selected horizon.
 */
export function buildCumulativeCashFlow(
	finance: CompareFinance | null | undefined,
	months: CashFlowHorizon,
	options?: CashFlowOptions,
): CumulativeCashFlowSchedule {
	if (!cashFlowHorizons.includes(months)) {
		return unavailableCashFlow(12, "invalid_horizon");
	}
	if (!finance) {
		return unavailableCashFlow(months, "missing_finance");
	}
	const readout = financeReadout(finance);
	if (
		!readout.usable ||
		readout.surplusMonth === null ||
		readout.monthlyFixed === null ||
		readout.contribution === null
	) {
		return unavailableCashFlow(months, "invalid_finance");
	}

	const rawDeposit = options?.deposit ?? 0;
	if (!Number.isFinite(rawDeposit) || rawDeposit < 0) {
		return unavailableCashFlow(months, "invalid_deposit");
	}
	const deposit = normalizeZero(rawDeposit);

	let refundMonth: number | null = null;
	if (deposit > 0) {
		if (options?.depositRefundMonth === undefined) {
			refundMonth = months;
		} else if (options.depositRefundMonth === null) {
			refundMonth = null;
		} else if (
			Number.isInteger(options.depositRefundMonth) &&
			options.depositRefundMonth >= 1 &&
			options.depositRefundMonth <= months
		) {
			refundMonth = options.depositRefundMonth;
		} else {
			return unavailableCashFlow(months, "invalid_refund_month");
		}
	}

	const hasRampUp = options?.rampUpMonths !== undefined;
	const hasSeasonality = options?.seasonalityMultipliers !== undefined;
	const hasStartMonth = options?.startMonth !== undefined;
	const hasFloodDays = options?.floodClosureDaysPerYear !== undefined;
	const hasCapexOverride = options?.upfrontCapexOverride !== undefined;
	const isDynamic =
		hasRampUp ||
		hasSeasonality ||
		hasStartMonth ||
		hasFloodDays ||
		hasCapexOverride;

	let rampUpMonths: readonly number[] | undefined;
	if (hasRampUp) {
		const raw = options?.rampUpMonths;
		if (
			!Array.isArray(raw) ||
			!raw.every((value) => Number.isFinite(value) && value >= 0)
		) {
			return unavailableCashFlow(months, "invalid_ramp_up");
		}
		rampUpMonths = raw;
	}

	let seasonalityMultipliers: readonly number[] | undefined;
	if (hasSeasonality) {
		const raw = options?.seasonalityMultipliers;
		if (
			!Array.isArray(raw) ||
			raw.length !== 12 ||
			!raw.every((value) => Number.isFinite(value) && value >= 0)
		) {
			return unavailableCashFlow(months, "invalid_seasonality");
		}
		seasonalityMultipliers = raw;
	}

	const startMonth = options?.startMonth ?? 1;
	if (
		hasStartMonth &&
		(!Number.isInteger(startMonth) || startMonth < 1 || startMonth > 12)
	) {
		return unavailableCashFlow(months, "invalid_start_month");
	}

	const floodClosureDays = options?.floodClosureDaysPerYear ?? 0;
	if (
		hasFloodDays &&
		(!Number.isFinite(floodClosureDays) ||
			floodClosureDays < 0 ||
			floodClosureDays > 365)
	) {
		return unavailableCashFlow(months, "invalid_flood_days");
	}

	if (
		hasCapexOverride &&
		(options?.upfrontCapexOverride === undefined ||
			!Number.isFinite(options.upfrontCapexOverride) ||
			options.upfrontCapexOverride < 0)
	) {
		return unavailableCashFlow(months, "invalid_capex");
	}

	const fitOut = normalizeZero(
		hasCapexOverride
			? (options?.upfrontCapexOverride as number)
			: finance.fitOut,
	);
	const surplusMonth = normalizeZero(readout.surplusMonth);
	const monthlyFixed = readout.monthlyFixed;
	const baseGrossMonth = finance.orders * finance.days * readout.contribution;
	const points: CashFlowPoint[] = [];

	// Month 0: one-time fit-out deducted once; deposit recorded separately as cash held.
	const month0NetCash = normalizeZero(-fitOut - deposit);
	points.push({
		month: 0,
		operatingCashFlow: normalizeZero(-fitOut),
		cumulativeCashFlow: normalizeZero(-fitOut),
		depositFlow: deposit > 0 ? normalizeZero(-deposit) : 0,
		cashHeld: deposit,
		cumulativeNetCash: month0NetCash,
	});

	let minCumulativeCashFlow = normalizeZero(-fitOut);
	let minCumulativeNetCash = month0NetCash;
	let cashTroughMonth = 0;
	let paybackMonth: number | null = surplusMonth > 0 && fitOut === 0 ? 0 : null;
	let dipsAfterPayback = false;

	if (!isDynamic) {
		for (let month = 1; month <= months; month += 1) {
			const cumulativeCashFlow = normalizeZero(-fitOut + month * surplusMonth);
			const refundedNow = deposit > 0 && refundMonth === month;
			const cashHeld =
				deposit > 0 && (refundMonth === null || month < refundMonth)
					? deposit
					: 0;
			const depositFlow = refundedNow ? deposit : 0;
			const cumulativeNetCash = normalizeZero(cumulativeCashFlow - cashHeld);

			points.push({
				month,
				operatingCashFlow: surplusMonth,
				cumulativeCashFlow,
				depositFlow,
				cashHeld,
				cumulativeNetCash,
			});

			if (cumulativeCashFlow < minCumulativeCashFlow) {
				minCumulativeCashFlow = cumulativeCashFlow;
			}
			if (cumulativeNetCash < minCumulativeNetCash) {
				minCumulativeNetCash = cumulativeNetCash;
				cashTroughMonth = month;
			}

			if (
				paybackMonth === null &&
				surplusMonth > 0 &&
				(Number.isSafeInteger(fitOut) && Number.isSafeInteger(surplusMonth)
					? -fitOut + month * surplusMonth >= 0
					: cumulativeCashFlow >= -DIVISION_EPS)
			) {
				paybackMonth = month;
			}
		}
	} else {
		let runningCumulative = normalizeZero(-fitOut);
		const annualOpenDays = 12 * finance.days;

		for (let month = 1; month <= months; month += 1) {
			const rampFactor =
				rampUpMonths && month - 1 < rampUpMonths.length
					? rampUpMonths[month - 1]
					: 1;
			const calendarMonth = ((startMonth - 1 + (month - 1)) % 12) + 1;
			const seasonFactor = seasonalityMultipliers
				? seasonalityMultipliers[calendarMonth - 1]
				: 1;

			let floodFactor = 1;
			if (floodClosureDays > 0 && finance.days > 0) {
				if (floodClosureDays <= 2 * finance.days) {
					const monthClosure =
						calendarMonth === 10 || calendarMonth === 11
							? floodClosureDays / 2
							: 0;
					floodFactor = Math.max(
						0,
						(finance.days - monthClosure) / finance.days,
					);
				} else {
					floodFactor = Math.max(0, 1 - floodClosureDays / annualOpenDays);
				}
			}

			const operatingCashFlow = normalizeZero(
				baseGrossMonth * rampFactor * seasonFactor * floodFactor - monthlyFixed,
			);
			runningCumulative = normalizeZero(runningCumulative + operatingCashFlow);

			const refundedNow = deposit > 0 && refundMonth === month;
			const cashHeld =
				deposit > 0 && (refundMonth === null || month < refundMonth)
					? deposit
					: 0;
			const depositFlow = refundedNow ? deposit : 0;
			const cumulativeNetCash = normalizeZero(runningCumulative - cashHeld);

			points.push({
				month,
				operatingCashFlow,
				cumulativeCashFlow: runningCumulative,
				depositFlow,
				cashHeld,
				cumulativeNetCash,
			});

			if (runningCumulative < minCumulativeCashFlow) {
				minCumulativeCashFlow = runningCumulative;
			}
			if (cumulativeNetCash < minCumulativeNetCash) {
				minCumulativeNetCash = cumulativeNetCash;
				cashTroughMonth = month;
			}

			if (paybackMonth === null) {
				if (operatingCashFlow > 0 && runningCumulative >= -DIVISION_EPS) {
					paybackMonth = month;
				}
			} else if (runningCumulative < -DIVISION_EPS) {
				dipsAfterPayback = true;
			}
		}
	}

	const last = points[points.length - 1];
	const exactPaybackMonths =
		fitOut > 0 && surplusMonth > 0 ? fitOut / surplusMonth : null;
	const peakCashOutlayVnd = normalizeZero(Math.max(0, -minCumulativeNetCash));
	const minWorkingCapitalBufferVnd = normalizeZero(
		Math.max(0, peakCashOutlayVnd - (fitOut + deposit)),
	);

	return {
		usable: true,
		reason: null,
		months,
		fitOut,
		deposit,
		depositRefundMonth: refundMonth,
		surplusMonth,
		points,
		paybackMonth,
		exactPaybackMonths,
		endCumulativeCashFlow: last?.cumulativeCashFlow ?? null,
		endCashHeld: last?.cashHeld ?? 0,
		endCumulativeNetCash: last?.cumulativeNetCash ?? null,
		minCumulativeCashFlow,
		minCumulativeNetCash,
		cashTroughMonth,
		minWorkingCapitalBufferVnd,
		peakCashOutlayVnd,
		dipsAfterPayback,
		seasonalityApplied: Boolean(seasonalityMultipliers),
		rampUpApplied: Boolean(rampUpMonths && rampUpMonths.length > 0),
		surplusBasisNote: { ...SURPLUS_BASIS_NOTE },
	};
}

/* ------------------------------------------- P1.3: three-scenario evaluator */

export type ScenarioOrderDraft = {
	low?: string | null;
	high?: string | null;
};

export type ScenarioEvaluationCell = {
	status: "ready" | "blank" | "invalid" | "unavailable";
	orders: number | null;
	readout: FinanceReadout | null;
	breaksEven: boolean | null;
	shortfallPerDay: number | null;
};

export type ScenarioEvaluation = {
	usable: boolean;
	low: ScenarioEvaluationCell;
	base: ScenarioEvaluationCell;
	high: ScenarioEvaluationCell;
};

const unavailableScenarioCell = (
	status: ScenarioEvaluationCell["status"],
): ScenarioEvaluationCell => ({
	status,
	orders: null,
	readout: null,
	breaksEven: null,
	shortfallPerDay: null,
});

function parseOptionalOrders(
	raw: string | null | undefined,
):
	| { status: "blank" }
	| { status: "invalid" }
	| { status: "ready"; value: number } {
	const text = (raw ?? "").trim();
	if (text === "") return { status: "blank" };
	const parsed = Number(text);
	if (!Number.isFinite(parsed) || parsed < 0) return { status: "invalid" };
	return { status: "ready", value: parsed };
}

function evaluateScenarioAt(
	base: CompareFinance,
	orders: number,
): ScenarioEvaluationCell {
	const readout = financeReadout({ ...base, orders });
	if (!readout.usable || readout.breakEvenPerDay === null) {
		return unavailableScenarioCell("unavailable");
	}
	return {
		status: "ready",
		orders: normalizeZero(orders),
		readout,
		breaksEven: orders >= readout.breakEvenPerDay,
		shortfallPerDay: Math.max(0, readout.breakEvenPerDay - orders),
	};
}

/**
 * Evaluates low / base / high daily-order scenarios without ever turning a
 * blank low or high input into `0`.
 */
export function evaluateOrderScenarios(
	finance: CompareFinance | null | undefined,
	draft?: ScenarioOrderDraft,
): ScenarioEvaluation {
	if (!finance) {
		return {
			usable: false,
			low: unavailableScenarioCell("unavailable"),
			base: unavailableScenarioCell("unavailable"),
			high: unavailableScenarioCell("unavailable"),
		};
	}
	const baseReadout = financeReadout(finance);
	if (!baseReadout.usable || baseReadout.breakEvenPerDay === null) {
		return {
			usable: false,
			low: unavailableScenarioCell("unavailable"),
			base: unavailableScenarioCell("unavailable"),
			high: unavailableScenarioCell("unavailable"),
		};
	}

	const resolveOptional = (raw: string | null | undefined) => {
		const parsed = parseOptionalOrders(raw);
		if (parsed.status !== "ready")
			return unavailableScenarioCell(parsed.status);
		return evaluateScenarioAt(finance, parsed.value);
	};

	return {
		usable: true,
		low: resolveOptional(draft?.low),
		base: evaluateScenarioAt(finance, finance.orders),
		high: resolveOptional(draft?.high),
	};
}

/* ------------------------------------------- P1: capex breakdown summary */

export type CapexBreakdown = {
	fitOut: number;
	equipment: number;
	deposit: number;
	licensesAndSetup: number;
	workingCapitalReserve: number;
};

export type CapexBreakdownSummary = {
	usable: boolean;
	totalUpfrontCash: number | null;
	nonRefundableCapex: number | null;
	refundableDeposit: number | null;
	workingCapitalReserve: number | null;
	shares: CapexBreakdown | null;
};

const capexFields = [
	"fitOut",
	"equipment",
	"deposit",
	"licensesAndSetup",
	"workingCapitalReserve",
] as const;

export function summarizeCapexBreakdown(
	input: CapexBreakdown,
): CapexBreakdownSummary {
	if (
		!capexFields.every(
			(field) => Number.isFinite(input[field]) && input[field] >= 0,
		)
	) {
		return {
			usable: false,
			totalUpfrontCash: null,
			nonRefundableCapex: null,
			refundableDeposit: null,
			workingCapitalReserve: null,
			shares: null,
		};
	}
	const nonRefundableCapex = normalizeZero(
		input.fitOut + input.equipment + input.licensesAndSetup,
	);
	const refundableDeposit = normalizeZero(input.deposit);
	const workingCapitalReserve = normalizeZero(input.workingCapitalReserve);
	const totalUpfrontCash = normalizeZero(
		nonRefundableCapex + refundableDeposit + workingCapitalReserve,
	);
	const shareOf = (value: number) =>
		totalUpfrontCash > 0 ? normalizeZero(value / totalUpfrontCash) : 0;

	return {
		usable: true,
		totalUpfrontCash,
		nonRefundableCapex,
		refundableDeposit,
		workingCapitalReserve,
		shares: {
			fitOut: shareOf(input.fitOut),
			equipment: shareOf(input.equipment),
			deposit: shareOf(input.deposit),
			licensesAndSetup: shareOf(input.licensesAndSetup),
			workingCapitalReserve: shareOf(input.workingCapitalReserve),
		},
	};
}

/* ------------------------------------------- P1: investment metrics (NPV) */

export type InvestmentMetrics = {
	usable: boolean;
	reason: "invalid_cash_flow" | "invalid_discount_rate" | null;
	discountRateAnnual: number;
	monthlyDiscountRate: number | null;
	npvVnd: number | null;
	roiPercent: number | null;
	year1CashOnCashPercent: number | null;
	paybackMonth: number | null;
	exactPaybackMonths: number | null;
	minWorkingCapitalBufferVnd: number | null;
	peakCashOutlayVnd: number | null;
	cashTroughMonth: number | null;
};

/**
 * Computes NPV, ROI %, and Year-1 Cash-on-Cash % from a cumulative cash-flow
 * schedule using the effective monthly discount rate `(1 + r)^(1/12) - 1`.
 */
export function computeInvestmentMetrics(
	cashFlow: CumulativeCashFlowSchedule,
	discountRateAnnual: number,
): InvestmentMetrics {
	if (!cashFlow.usable || cashFlow.points.length === 0) {
		return {
			usable: false,
			reason: "invalid_cash_flow",
			discountRateAnnual,
			monthlyDiscountRate: null,
			npvVnd: null,
			roiPercent: null,
			year1CashOnCashPercent: null,
			paybackMonth: null,
			exactPaybackMonths: null,
			minWorkingCapitalBufferVnd: null,
			peakCashOutlayVnd: null,
			cashTroughMonth: null,
		};
	}
	if (
		!Number.isFinite(discountRateAnnual) ||
		discountRateAnnual <= -1 ||
		discountRateAnnual > 5
	) {
		return {
			usable: false,
			reason: "invalid_discount_rate",
			discountRateAnnual,
			monthlyDiscountRate: null,
			npvVnd: null,
			roiPercent: null,
			year1CashOnCashPercent: null,
			paybackMonth: cashFlow.paybackMonth,
			exactPaybackMonths: cashFlow.exactPaybackMonths,
			minWorkingCapitalBufferVnd: cashFlow.minWorkingCapitalBufferVnd,
			peakCashOutlayVnd: cashFlow.peakCashOutlayVnd,
			cashTroughMonth: cashFlow.cashTroughMonth,
		};
	}

	const monthlyDiscountRate = normalizeZero(
		(1 + discountRateAnnual) ** (1 / 12) - 1,
	);
	let npvVnd = 0;
	let year1Operating = 0;
	for (const pt of cashFlow.points) {
		const netFlow = pt.operatingCashFlow + pt.depositFlow;
		npvVnd += netFlow / (1 + monthlyDiscountRate) ** pt.month;
		if (pt.month >= 1 && pt.month <= 12) {
			year1Operating += pt.operatingCashFlow;
		}
	}

	const peakCashOutlayVnd =
		cashFlow.peakCashOutlayVnd ??
		normalizeZero(Math.max(0, (cashFlow.fitOut ?? 0) + cashFlow.deposit));
	const endNet = cashFlow.endCumulativeNetCash ?? 0;

	const roiPercent =
		peakCashOutlayVnd > 0
			? normalizeZero((endNet / peakCashOutlayVnd) * 100)
			: null;
	const year1CashOnCashPercent =
		peakCashOutlayVnd > 0
			? normalizeZero((year1Operating / peakCashOutlayVnd) * 100)
			: null;

	return {
		usable: true,
		reason: null,
		discountRateAnnual,
		monthlyDiscountRate,
		npvVnd: normalizeZero(npvVnd),
		roiPercent,
		year1CashOnCashPercent,
		paybackMonth: cashFlow.paybackMonth,
		exactPaybackMonths: cashFlow.exactPaybackMonths,
		minWorkingCapitalBufferVnd: cashFlow.minWorkingCapitalBufferVnd,
		peakCashOutlayVnd,
		cashTroughMonth: cashFlow.cashTroughMonth,
	};
}

/* ------------------------------------ P1: 2D rent × orders surplus matrix */

export type RentOrdersBand = "deficit" | "tight" | "healthy";

export type RentOrdersCell = {
	rent: number;
	orders: number;
	surplusMonth: number | null;
	band: RentOrdersBand | null;
	isBase: boolean;
};

export type RentOrdersMatrix = {
	usable: boolean;
	rents: number[];
	orders: number[];
	cells: RentOrdersCell[][];
	baseRent: number | null;
	baseOrders: number | null;
};

const DEFAULT_MATRIX_STEPS = [-0.2, -0.1, 0, 0.1, 0.2] as const;

export function buildRentOrdersMatrix(
	input: CompareFinance,
	rentSteps: readonly number[] = DEFAULT_MATRIX_STEPS,
	orderSteps: readonly number[] = DEFAULT_MATRIX_STEPS,
): RentOrdersMatrix {
	const base = financeReadout(input);
	if (!base.usable) {
		return {
			usable: false,
			rents: [],
			orders: [],
			cells: [],
			baseRent: null,
			baseOrders: null,
		};
	}

	const rents = rentSteps.map((step) =>
		normalizeZero(Math.max(0, Math.round(input.rent * (1 + step)))),
	);
	const orders = orderSteps.map((step) =>
		normalizeZero(Math.max(0, Math.round(input.orders * (1 + step)))),
	);

	const cells: RentOrdersCell[][] = rentSteps.map((rentStep, rIdx) => {
		const rent = rents[rIdx];
		return orderSteps.map((orderStep, oIdx) => {
			const orderCount = orders[oIdx];
			const cellReadout = financeReadout({
				...input,
				rent,
				orders: orderCount,
			});
			if (
				!cellReadout.usable ||
				cellReadout.surplusMonth === null ||
				cellReadout.monthlyFixed === null
			) {
				return {
					rent,
					orders: orderCount,
					surplusMonth: null,
					band: null,
					isBase: rentStep === 0 && orderStep === 0,
				};
			}
			const surplus = normalizeZero(cellReadout.surplusMonth);
			const threshold = cellReadout.monthlyFixed * 0.15;
			const band: RentOrdersBand =
				surplus < 0
					? "deficit"
					: surplus > 0 && surplus >= threshold
						? "healthy"
						: "tight";
			return {
				rent,
				orders: orderCount,
				surplusMonth: surplus,
				band,
				isBase: rentStep === 0 && orderStep === 0,
			};
		});
	});

	return {
		usable: true,
		rents,
		orders,
		cells,
		baseRent: input.rent,
		baseOrders: input.orders,
	};
}

/* --------------------------------- P1: compare-finance tornado sensitivity */

export type CompareFinanceSensitivityField =
	| "orders"
	| "price"
	| "variableCost"
	| "rent"
	| "otherFixed"
	| "days";

export type CompareFinanceSensitivityRow = {
	field: CompareFinanceSensitivityField;
	lowerDeltaVnd: number | null;
	upperDeltaVnd: number | null;
	impact: number;
};

/**
 * One-at-a-time sensitivity for `CompareFinance`.
 * Perturbs `orders`, `price`, `variableCost`, `rent`, `otherFixed`, and `days`
 * by `±change` (`0 < change <= 1`) and returns rows sorted by max |delta| desc.
 */
export function compareFinanceSensitivity(
	input: CompareFinance,
	change: number,
): CompareFinanceSensitivityRow[] {
	const base = financeReadout(input);
	if (
		!base.usable ||
		base.surplusMonth === null ||
		!Number.isFinite(change) ||
		change <= 0 ||
		change > 1
	) {
		return [];
	}
	const baseSurplus = base.surplusMonth;
	const fields: CompareFinanceSensitivityField[] = [
		"orders",
		"price",
		"variableCost",
		"rent",
		"otherFixed",
		"days",
	];

	function delta(
		field: CompareFinanceSensitivityField,
		factor: number,
	): number | null {
		const updated: CompareFinance = { ...input };
		switch (field) {
			case "orders":
				updated.orders = Math.max(0, input.orders * factor);
				break;
			case "price":
				updated.price = Math.max(0, input.price * factor);
				break;
			case "variableCost":
				updated.variableCost = Math.max(0, input.variableCost * factor);
				break;
			case "rent":
				updated.rent = Math.max(0, input.rent * factor);
				break;
			case "otherFixed":
				updated.payroll = Math.max(0, input.payroll * factor);
				updated.utilities = Math.max(0, input.utilities * factor);
				updated.operations = Math.max(0, input.operations * factor);
				break;
			case "days":
				updated.days = Math.max(
					1,
					Math.min(maxDaysPerMonth, Math.round(input.days * factor)),
				);
				break;
		}
		const adjusted = financeReadout(updated);
		return adjusted.usable && adjusted.surplusMonth !== null
			? normalizeZero(adjusted.surplusMonth - baseSurplus)
			: null;
	}

	return fields
		.map((field) => {
			const lowerDeltaVnd = delta(field, 1 - change);
			const upperDeltaVnd = delta(field, 1 + change);
			return {
				field,
				lowerDeltaVnd,
				upperDeltaVnd,
				impact: Math.max(
					Math.abs(lowerDeltaVnd ?? 0),
					Math.abs(upperDeltaVnd ?? 0),
				),
			};
		})
		.sort((a, b) => b.impact - a.impact);
}

/** Sales channel for a financial scenario at the selected site. */
export type SalesChannel = "dine_in" | "delivery" | "hybrid";

export type ChannelFinanceInput = {
	channel: SalesChannel;
	/** Fraction of orders fulfilled online, from 0 to 1. */
	onlineShare: number;
	/** Marketplace fee as a fraction of the selling price. */
	platformFeeRate: number;
	/** Incremental packaging cost per online order, in VND. */
	packagingCostPerOrder: number;
	/** One-time fit-out investment, in VND. */
	fitOut: number;
	price: number;
	baseVariableCost: number;
	/** Monthly fixed cost that already includes rent. */
	monthlyFixedCost: number;
	/** Rent component of monthlyFixedCost, in VND. */
	monthlyRent: number;
	dailyOrders: number;
	maxOrdersPerDay: number;
	openDays: number;
};

export type ChannelFinanceProblem =
	| FinanceProblem
	| "online_share"
	| "platform_fee_rate"
	| "rent_exceeds_fixed_cost"
	| "channel";

export type ChannelFinanceReadout = {
	onlineShare: number | null;
	platformFeePerOrder: number | null;
	avgContribution: number | null;
	monthlyRevenue: number | null;
	monthlyPlatformFee: number | null;
	monthlyPackagingCost: number | null;
	monthlyOperatingProfit: number | null;
	breakEvenDailyOrders: number | null;
	paybackMonths: number | null;
	ordersExceedCapacity: boolean;
	breakEvenExceedsCapacity: boolean;
	problems: ChannelFinanceProblem[];
};

const emptyChannelReadout: Omit<ChannelFinanceReadout, "problems"> = {
	onlineShare: null,
	platformFeePerOrder: null,
	avgContribution: null,
	monthlyRevenue: null,
	monthlyPlatformFee: null,
	monthlyPackagingCost: null,
	monthlyOperatingProfit: null,
	breakEvenDailyOrders: null,
	paybackMonths: null,
	ordersExceedCapacity: false,
	breakEvenExceedsCapacity: false,
};

function channelInputProblem(
	input: ChannelFinanceInput,
	onlineShare: number,
): ChannelFinanceProblem | null {
	if (!["dine_in", "delivery", "hybrid"].includes(input.channel))
		return "channel";
	const amounts = [
		input.packagingCostPerOrder,
		input.fitOut,
		input.price,
		input.baseVariableCost,
		input.monthlyFixedCost,
		input.monthlyRent,
		input.dailyOrders,
		input.maxOrdersPerDay,
	];
	if (
		![...amounts, input.platformFeeRate, onlineShare, input.openDays].every(
			Number.isFinite,
		)
	)
		return "finite";
	if (amounts.some((amount) => amount < 0)) return "negative";
	if (input.price === 0) return "price";
	if (
		!Number.isInteger(input.openDays) ||
		input.openDays < 1 ||
		input.openDays > maxDaysPerMonth
	)
		return "days";
	if (onlineShare < 0 || onlineShare > 1) return "online_share";
	if (input.platformFeeRate < 0 || input.platformFeeRate > 1)
		return "platform_fee_rate";
	if (input.monthlyRent > input.monthlyFixedCost)
		return "rent_exceeds_fixed_cost";
	return null;
}

/** Projects the entered volume and flags orders beyond the stated capacity. */
export function channelFinanceReadout(
	input: ChannelFinanceInput,
): ChannelFinanceReadout {
	const onlineShare =
		input.channel === "dine_in"
			? 0
			: input.channel === "delivery"
				? 1
				: input.onlineShare;
	const problem = channelInputProblem(input, onlineShare);
	if (problem) return { ...emptyChannelReadout, problems: [problem] };

	const platformFeePerOrder = input.price * input.platformFeeRate;
	const monthlyOrders = input.dailyOrders * input.openDays;
	const monthlyOnlineOrders = monthlyOrders * onlineShare;
	const monthlyRevenue = input.price * monthlyOrders;
	const monthlyPlatformFee = platformFeePerOrder * monthlyOnlineOrders;
	const monthlyPackagingCost =
		input.packagingCostPerOrder * monthlyOnlineOrders;
	const avgContribution =
		input.price -
		input.baseVariableCost -
		(onlineShare * platformFeePerOrder +
			onlineShare * input.packagingCostPerOrder);
	const monthlyOperatingProfit =
		avgContribution * monthlyOrders - input.monthlyFixedCost;
	const breakEvenDailyOrders =
		orderThresholds(input.monthlyFixedCost, avgContribution, input.openDays)
			?.day ?? null;
	const paybackMonths =
		input.fitOut > 0 && monthlyOperatingProfit > 0
			? input.fitOut / monthlyOperatingProfit
			: null;
	if (
		![
			monthlyRevenue,
			monthlyPlatformFee,
			monthlyPackagingCost,
			avgContribution,
			monthlyOperatingProfit,
			paybackMonths ?? 0,
			breakEvenDailyOrders ?? 0,
		].every(Number.isFinite) ||
		(avgContribution > 0 && breakEvenDailyOrders == null)
	) {
		return { ...emptyChannelReadout, problems: ["finite"] };
	}

	return {
		onlineShare: normalizeZero(onlineShare),
		platformFeePerOrder,
		avgContribution,
		monthlyRevenue,
		monthlyPlatformFee,
		monthlyPackagingCost,
		monthlyOperatingProfit,
		breakEvenDailyOrders,
		paybackMonths,
		ordersExceedCapacity: input.dailyOrders > input.maxOrdersPerDay,
		breakEvenExceedsCapacity:
			breakEvenDailyOrders != null &&
			breakEvenDailyOrders > input.maxOrdersPerDay,
		problems: avgContribution <= 0 ? ["contribution"] : [],
	};
}

export type ChannelRentSensitivityRow = {
	rentChangePercent: -20 | 0 | 20;
	monthlyRent: number;
	monthlyFixedCost: number;
	breakEvenDailyOrders: number | null;
	monthlyOperatingProfit: number;
};

export type ChannelRentSensitivity = {
	/** Negative when even free rent would miss the profit target. */
	maxRent: number;
	rows: ChannelRentSensitivityRow[];
};

/** Changes only the rent component of fixed costs. */
export function channelRentSensitivity(
	input: ChannelFinanceInput,
	monthlyProfitTarget = 0,
): ChannelRentSensitivity | null {
	if (!Number.isFinite(monthlyProfitTarget) || monthlyProfitTarget < 0)
		return null;
	const base = channelFinanceReadout(input);
	if (base.monthlyOperatingProfit == null) return null;
	const maxRent =
		base.monthlyOperatingProfit + input.monthlyRent - monthlyProfitTarget;
	if (!Number.isFinite(maxRent)) return null;

	const otherFixedCost = input.monthlyFixedCost - input.monthlyRent;
	const rows: ChannelRentSensitivityRow[] = [];
	for (const rentChangePercent of [-20, 0, 20] as const) {
		const monthlyRent = input.monthlyRent * (1 + rentChangePercent / 100);
		const monthlyFixedCost =
			rentChangePercent === 0
				? input.monthlyFixedCost
				: otherFixedCost + monthlyRent;
		const result = channelFinanceReadout({
			...input,
			monthlyRent,
			monthlyFixedCost,
		});
		if (result.monthlyOperatingProfit == null) return null;
		rows.push({
			rentChangePercent,
			monthlyRent,
			monthlyFixedCost,
			breakEvenDailyOrders: result.breakEvenDailyOrders,
			monthlyOperatingProfit: result.monthlyOperatingProfit,
		});
	}
	return { maxRent, rows };
}

export type FloodDisruptionOptions = {
	/** Integer number of flood/storm closure days in the month (>= 0). */
	disruptionDays: number;
	/** Optional percentage change in daily orders during remaining open days. */
	orderDeltaPct?: number;
};

/**
 * Applies a user-editable flood disruption scenario to a channel finance input.
 * Reduces `openDays` (clamped to `1..31`) and scales `dailyOrders` by
 * `max(0, 1 + (orderDeltaPct ?? 0) / 100)` while keeping `monthlyRent` and
 * `monthlyFixedCost` strictly unchanged.
 */
export function applyFloodDisruption(
	input: ChannelFinanceInput,
	opts: FloodDisruptionOptions,
): ChannelFinanceInput {
	const rawDisruption = Number.isFinite(opts.disruptionDays)
		? Math.max(0, Math.trunc(opts.disruptionDays))
		: 0;
	const hasValidBaseOpenDays =
		Number.isInteger(input.openDays) &&
		input.openDays >= 1 &&
		input.openDays <= maxDaysPerMonth;
	const openDays = hasValidBaseOpenDays
		? Math.max(1, Math.min(maxDaysPerMonth, input.openDays - rawDisruption))
		: input.openDays;
	const rawDelta =
		typeof opts.orderDeltaPct === "number" &&
		Number.isFinite(opts.orderDeltaPct)
			? opts.orderDeltaPct
			: 0;
	const orderScale = Math.max(0, 1 + rawDelta / 100);
	const dailyOrders = normalizeZero(input.dailyOrders * orderScale);
	return {
		...input,
		openDays,
		dailyOrders,
		monthlyRent: input.monthlyRent,
		monthlyFixedCost: input.monthlyFixedCost,
	};
}
