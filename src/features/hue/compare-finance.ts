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

export type CashFlowOptions = {
	/** Optional refundable security deposit locked at month 0, VND. */
	deposit?: number;
	/**
	 * Month when the refundable deposit is assumed returned (`1..months`), or
	 * `null` if kept held for the full horizon. Defaults to `months` when
	 * `deposit > 0`.
	 */
	depositRefundMonth?: number | null;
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
	| "invalid_refund_month";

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
		surplusBasisNote: { ...SURPLUS_BASIS_NOTE },
	};
}

/**
 * Builds a 12 / 24 / 36-month cumulative cash-flow schedule on entered costs.
 *
 * - Month 0 deducts one-time `fitOut` once (never double-counted).
 * - Optional `deposit` is separated into `cashHeld` and `depositFlow` so locked
 *   security deposits are never confused with operating expenses.
 * - `paybackMonth` is strictly `null` whenever `surplusMonth <= 0` or when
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
	if (!readout.usable || readout.surplusMonth === null) {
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

	const fitOut = normalizeZero(finance.fitOut);
	const surplusMonth = normalizeZero(readout.surplusMonth);
	const points: CashFlowPoint[] = [];

	// Month 0: one-time fit-out deducted once; deposit recorded separately as cash held.
	points.push({
		month: 0,
		operatingCashFlow: normalizeZero(-fitOut),
		cumulativeCashFlow: normalizeZero(-fitOut),
		depositFlow: deposit > 0 ? normalizeZero(-deposit) : 0,
		cashHeld: deposit,
		cumulativeNetCash: normalizeZero(-fitOut - deposit),
	});

	let paybackMonth: number | null = surplusMonth > 0 && fitOut === 0 ? 0 : null;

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

	const last = points[points.length - 1];
	const exactPaybackMonths =
		fitOut > 0 && surplusMonth > 0 ? fitOut / surplusMonth : null;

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
