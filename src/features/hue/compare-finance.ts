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

export function financeReadout(input: CompareFinance): FinanceReadout {
	const problems = financeProblems(input);
	if (problems.length) return { input, ...empty, problems, usable: false };

	const contribution = input.price - input.variableCost;
	const monthlyFixed =
		input.rent + input.payroll + input.utilities + input.operations;
	const breakEvenMonth = monthlyFixed / contribution;
	const breakEvenPerDay = Math.ceil(monthlyFixed / (contribution * input.days));
	const grossMonth = input.orders * input.days * contribution;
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
