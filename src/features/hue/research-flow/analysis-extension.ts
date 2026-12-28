import { orderThresholds } from "../compare-finance";
import type { MatrixCell, SiteLetter } from "../compare-analysis";
import type { Locale } from "./types";

export interface Top5BridgeItem {
	candidateId: string;
	rank: number;
	name: string;
	wardCode: string | null;
	lat: number;
	lon: number;
	scoreRaw: number | null;
	thinSample: boolean;
	warnings: readonly string[];
}

export interface Top5BridgePayload {
	runKey: string;
	datasetVersion: string;
	formulaVersion: string;
	items: readonly Top5BridgeItem[];
}

const competitorMetrics = [
	"customersFourGroupPoi",
	"compareAllGroupPoi",
	"sameIndustry",
	"checkedCompetitors",
] as const;

type CompetitorMetric = (typeof competitorMetrics)[number];
/** null means uncollected. IDs must be stable and shared across the input areas. */
type CompetitorMeasure = number | readonly string[] | null;

export type CompetitorArea = {
	areaId: string;
} & Record<CompetitorMetric, CompetitorMeasure>;

export function competitorOverlap(
	areaCount: number,
	pairs: readonly { distanceKm: number }[],
	radiusKm: number,
): CompetitorBreakdownInput["overlap"] {
	if (
		!Number.isFinite(radiusKm) ||
		radiusKm <= 0 ||
		pairs.length !== (areaCount * (areaCount - 1)) / 2 ||
		pairs.some(
			({ distanceKm }) => !Number.isFinite(distanceKm) || distanceKm < 0,
		)
	)
		return "unknown";
	// A point on a shared boundary belongs to both closed circles.
	return pairs.some(({ distanceKm }) => distanceKm <= 2 * radiusKm)
		? "overlap"
		: "disjoint";
}

/** Preserve the per-site measurement if IDs cannot account for every point. */
export function competitorMeasure(
	count: number | null,
	ids?: readonly string[],
): CompetitorMeasure {
	if (count === null || !ids || ids.length !== count) return count;
	const unique = new Set(ids.map((id) => id.trim()));
	return !unique.has("") && unique.size === count ? ids : count;
}

type CompetitorTotals = Record<CompetitorMetric, number | null>;
type CompetitorAreaSummary = { areaId: string } & CompetitorTotals;

export type CompetitorBreakdownInput = {
	areas: readonly CompetitorArea[];
	overlap?: "disjoint" | "overlap" | "unknown";
};

export type CompetitorBreakdown =
	| { status: "ok"; areas: CompetitorAreaSummary[]; totals: CompetitorTotals }
	| {
			status: "deduplication_required" | "invalid_counts" | "incomplete";
			areas: CompetitorAreaSummary[];
			totals: null;
	  };

function isCount(value: number): boolean {
	return Number.isSafeInteger(value) && value >= 0;
}

function measuredCount(value: CompetitorMeasure): number | null {
	if (typeof value === "number") return isCount(value) ? value : null;
	return value === null ? null : new Set(value.map((id) => id.trim())).size;
}

function combineMeasures(values: readonly CompetitorMeasure[]): number | null {
	if (values.some((value) => value === null)) return null;
	const ids = new Set<string>();
	let count = 0;
	for (const value of values) {
		if (typeof value === "number") count += value;
		else if (value !== null) for (const id of value) ids.add(id.trim());
	}
	return count + ids.size;
}

export function summarizeCompetitorBreakdown({
	areas,
	overlap = "unknown",
}: CompetitorBreakdownInput): CompetitorBreakdown {
	const summaries = areas.map((area) => ({
		areaId: area.areaId,
		customersFourGroupPoi: measuredCount(area.customersFourGroupPoi),
		compareAllGroupPoi: measuredCount(area.compareAllGroupPoi),
		sameIndustry: measuredCount(area.sameIndustry),
		checkedCompetitors: measuredCount(area.checkedCompetitors),
	}));
	if (!areas.length)
		return { status: "incomplete", areas: summaries, totals: null };
	if (
		new Set(areas.map((area) => area.areaId)).size !== areas.length ||
		areas.some((area) =>
			competitorMetrics.some((key) => {
				const value = area[key];
				return typeof value === "number"
					? !isCount(value)
					: value?.some((id) => id.trim() === "") === true;
			}),
		)
	) {
		return { status: "invalid_counts", areas: summaries, totals: null };
	}
	if (
		areas.length > 1 &&
		overlap !== "disjoint" &&
		competitorMetrics.some((key) =>
			areas.some((area) => typeof area[key] === "number"),
		)
	) {
		return { status: "deduplication_required", areas: summaries, totals: null };
	}

	const totals = {
		customersFourGroupPoi: combineMeasures(
			areas.map((area) => area.customersFourGroupPoi),
		),
		compareAllGroupPoi: combineMeasures(
			areas.map((area) => area.compareAllGroupPoi),
		),
		sameIndustry: combineMeasures(areas.map((area) => area.sameIndustry)),
		checkedCompetitors: combineMeasures(
			areas.map((area) => area.checkedCompetitors),
		),
	};
	if (Object.values(totals).some((value) => value !== null && !isCount(value)))
		return { status: "invalid_counts", areas: summaries, totals: null };
	return { status: "ok", areas: summaries, totals };
}

type StabilityCell = Pick<
	MatrixCell,
	"status" | "radiusKm" | "weightsLabel" | "presetIndex"
> & {
	leader: Pick<NonNullable<MatrixCell["leader"]>, "letter"> | null;
	isActive?: boolean;
};
export type StabilityMatrix = { cells: readonly StabilityCell[] };
type RankFlip = Pick<
	MatrixCell,
	"radiusKm" | "weightsLabel" | "presetIndex"
> & {
	leader: SiteLetter;
};
export type StabilitySummary = {
	wins: number;
	winsBySite: Record<SiteLetter, number>;
	ties: number;
	validConfigs: number;
	baselineLeader: SiteLetter | null;
	flips: RankFlip[];
	text: Record<Locale, string>;
	note: Record<Locale, string>;
};

/** Uses the classified Compare cells. It does not rank candidates or recalculate scores. */
export function summarizeStabilityFromMatrix(
	matrix: StabilityMatrix,
): StabilitySummary {
	const winsBySite = { A: 0, B: 0, C: 0 };
	const activeCells = matrix.cells.filter((cell) => cell.isActive);
	const active = activeCells.length === 1 ? activeCells[0] : undefined;
	const baselineLeader =
		active?.status === "lead" ? (active.leader?.letter ?? null) : null;
	const flips: RankFlip[] = [];
	let ties = 0;
	for (const cell of matrix.cells) {
		if (cell.status === "tie") ties += 1;
		if (cell.status !== "lead" || !cell.leader) continue;
		const leader = cell.leader.letter;
		winsBySite[leader] += 1;
		if (baselineLeader !== null && leader !== baselineLeader) {
			flips.push({
				leader,
				radiusKm: cell.radiusKm,
				presetIndex: cell.presetIndex,
				weightsLabel: cell.weightsLabel,
			});
		}
	}
	const validConfigs = winsBySite.A + winsBySite.B + winsBySite.C + ties;
	// Without a strict active lead, use slot A for the count and leave reversals empty.
	const reference = baselineLeader ?? "A";
	const wins = winsBySite[reference];
	return {
		wins,
		winsBySite,
		ties,
		validConfigs,
		baselineLeader,
		flips,
		text: {
			vi: validConfigs
				? `${reference} dẫn đầu ở ${wins}/${validConfigs} cấu hình hợp lệ, ${ties} cấu hình hòa`
				: "Chưa có cấu hình hợp lệ.",
			en: validConfigs
				? `${reference} leads in ${wins}/${validConfigs} valid configurations, ${ties} tied ${ties === 1 ? "configuration" : "configurations"}`
				: "No valid configurations yet.",
		},
		note: {
			vi: "Số cấu hình dẫn đầu mô tả độ ổn định thứ hạng. Không phải xác suất kinh doanh thành công.",
			en: "Leading configurations measure ranking stability. They do not estimate the probability of business success.",
		},
	};
}

export type CapacityFeasibility =
	| {
			status: "feasible" | "insufficient_capacity";
			breakEvenOrdersPerDay: number;
			maxOrdersPerDay: number;
			headroomOrdersPerDay: number;
	  }
	| {
			status: "incomplete" | "nonpositive_contribution" | "invalid_assumptions";
	  };

/**
 * With two arguments, the caller supplies a break-even threshold already
 * computed from a positive margin. Pass null to indicate an unknown margin.
 */
export function checkCapacityFeasibility(
	breakEvenOrdersPerDay: number | null | undefined,
	maxOrdersPerDay: number | null | undefined,
	contributionPerOrderVnd?: number | null,
): CapacityFeasibility {
	if (contributionPerOrderVnd != null) {
		if (!Number.isFinite(contributionPerOrderVnd))
			return { status: "invalid_assumptions" };
		if (contributionPerOrderVnd <= 0)
			return { status: "nonpositive_contribution" };
	}
	if (
		breakEvenOrdersPerDay == null ||
		maxOrdersPerDay == null ||
		contributionPerOrderVnd === null
	)
		return { status: "incomplete" };
	if (
		!Number.isFinite(breakEvenOrdersPerDay) ||
		breakEvenOrdersPerDay < 0 ||
		!isCount(maxOrdersPerDay)
	)
		return { status: "invalid_assumptions" };

	const headroomOrdersPerDay = maxOrdersPerDay - breakEvenOrdersPerDay;
	return {
		status: headroomOrdersPerDay < 0 ? "insufficient_capacity" : "feasible",
		breakEvenOrdersPerDay,
		maxOrdersPerDay,
		headroomOrdersPerDay,
	};
}

type MarketAssumptions = {
	totalTargetCustomers: number;
	serviceableTargetCustomers: number;
	monthlyFrequency: number;
	avgTicketVnd: number;
	expectedShareRatio: number;
	maxOrdersPerDay: number;
	openDaysPerMonth: number;
};

export type TamSamSomField = keyof MarketAssumptions;
export type TamSamSomInput = Partial<Record<TamSamSomField, number | null>>;

export const tamSamSomFields = [
	"totalTargetCustomers",
	"serviceableTargetCustomers",
	"monthlyFrequency",
	"avgTicketVnd",
	"expectedShareRatio",
	"maxOrdersPerDay",
	"openDaysPerMonth",
] as const satisfies readonly TamSamSomField[];

export type TamSamSomIssue =
	| "sam_exceeds_tam"
	| "share_exceeds_one"
	| "nonnegative_finite_required"
	| "invalid_order_capacity"
	| "invalid_open_days"
	| "nonfinite_result"
	| "market_order_violation";

export type TamSamSomResult =
	| { status: "incomplete"; missing: TamSamSomField[] }
	| {
			status: "invalid_assumptions";
			reason: TamSamSomIssue;
			field?: TamSamSomField;
	  }
	| {
			status: "ok";
			unit: "VND/month";
			tamVnd: number;
			samVnd: number;
			somVnd: number;
			shareLimitedVnd: number;
			capacityVnd: number;
			capacityLimited: boolean;
			ratiosOfTam: { tam: number; sam: number; som: number };
	  };

function isComplete(input: TamSamSomInput): input is MarketAssumptions {
	return tamSamSomFields.every((field) => input[field] != null);
}

export function computeTamSamSom(input: TamSamSomInput): TamSamSomResult {
	if (!isComplete(input)) {
		return {
			status: "incomplete",
			missing: tamSamSomFields.filter((field) => input[field] == null),
		};
	}
	for (const field of tamSamSomFields) {
		if (!Number.isFinite(input[field]) || input[field] < 0)
			return {
				status: "invalid_assumptions",
				field,
				reason: "nonnegative_finite_required",
			};
	}
	const {
		totalTargetCustomers,
		serviceableTargetCustomers,
		monthlyFrequency,
		avgTicketVnd,
		expectedShareRatio,
		maxOrdersPerDay,
		openDaysPerMonth,
	} = input;
	if (serviceableTargetCustomers > totalTargetCustomers)
		return {
			status: "invalid_assumptions",
			reason: "sam_exceeds_tam",
			field: "serviceableTargetCustomers",
		};
	if (expectedShareRatio > 1)
		return {
			status: "invalid_assumptions",
			reason: "share_exceeds_one",
			field: "expectedShareRatio",
		};
	if (!isCount(maxOrdersPerDay))
		return {
			status: "invalid_assumptions",
			reason: "invalid_order_capacity",
			field: "maxOrdersPerDay",
		};
	if (
		!isCount(openDaysPerMonth) ||
		openDaysPerMonth < 1 ||
		openDaysPerMonth > 31
	)
		return {
			status: "invalid_assumptions",
			reason: "invalid_open_days",
			field: "openDaysPerMonth",
		};

	const tamVnd = totalTargetCustomers * monthlyFrequency * avgTicketVnd;
	const samVnd = serviceableTargetCustomers * monthlyFrequency * avgTicketVnd;
	const shareLimitedVnd =
		serviceableTargetCustomers *
		monthlyFrequency *
		expectedShareRatio *
		avgTicketVnd;
	const capacityVnd = maxOrdersPerDay * openDaysPerMonth * avgTicketVnd;
	const somVnd = Math.min(shareLimitedVnd, capacityVnd);
	if (![tamVnd, samVnd, somVnd, capacityVnd].every(Number.isFinite))
		return { status: "invalid_assumptions", reason: "nonfinite_result" };
	if (!(0 <= somVnd && somVnd <= samVnd && samVnd <= tamVnd))
		return { status: "invalid_assumptions", reason: "market_order_violation" };

	return {
		status: "ok",
		unit: "VND/month",
		tamVnd,
		samVnd,
		somVnd,
		shareLimitedVnd,
		capacityVnd,
		capacityLimited: capacityVnd < shareLimitedVnd,
		ratiosOfTam: {
			tam: tamVnd === 0 ? 0 : 1,
			sam: tamVnd === 0 ? 0 : samVnd / tamVnd,
			som: tamVnd === 0 ? 0 : somVnd / tamVnd,
		},
	};
}

/** Converts a percentage in [0, 100] to a ratio in [0, 1] exactly once. */
export function normalizeSharePercentToRatio(percent: number): number | null {
	if (!Number.isFinite(percent) || percent < 0 || percent > 100) return null;
	return percent / 100;
}

export type MarketAndBreakEvenInput = TamSamSomInput & {
	variableCostPerOrderVnd?: number | null;
	/** Rent portion of monthly fixed cost (VND/month). */
	rentVndMonth?: number | null;
	/** Non-rent monthly fixed costs (VND/month). */
	otherFixedCostVndMonth?: number | null;
	/** Combined monthly fixed cost (VND/month). Treated as including rent unless fixedCostIncludesRent is false. */
	fixedCostVnd?: number | null;
	fixedCostIncludesRent?: boolean;
};

export type LimitingFactor = "share" | "capacity" | "both";

export type MarketAndBreakEvenIssue =
	| TamSamSomIssue
	| "nonpositive_contribution"
	| "open_days_required_for_breakeven";

export type MarketAndBreakEvenResult =
	| { status: "incomplete"; missing: string[] }
	| {
			status: "invalid_assumptions";
			reason: MarketAndBreakEvenIssue;
			field?: string;
	  }
	| {
			status: "ok";
			unit: "VND/month";
			tamVnd: number;
			samVnd: number;
			somVnd: number;
			shareLimitedVnd: number;
			capacityVnd: number;
			demandOrdersPerMonth: number;
			capacityOrdersPerMonth: number;
			limitingFactor: LimitingFactor;
			totalFixedCostVnd: number;
			fixedCostIncludesRent: boolean;
			contributionPerOrderVnd: number;
			breakEvenOrdersPerMonth: number;
			breakEvenOrdersPerDay: number;
			demandShortfallOrdersPerMonth: number;
			capacityMeetsBreakEven: boolean;
			demandMeetsBreakEven: boolean;
			netMonthlySurplusVnd: number;
			sellableOrdersPerMonth: number;
			safetyMarginRatio: number | null;
			maxRentVnd: number | null;
			breakEvenPriceVnd: number | null;
			commerciallyFeasible: boolean;
			capacityWarning: string | null;
			demandWarning: string | null;
			rentNote: string | null;
			ratiosOfTam: { tam: number; sam: number; som: number };
	  };

function resolveTotalFixedCost(input: MarketAndBreakEvenInput): {
	total: number | null;
	includesRent: boolean;
	invalidField?: string;
	rentNote: string | null;
} {
	const combined = input.fixedCostVnd;
	const rent = input.rentVndMonth;
	const other = input.otherFixedCostVndMonth;
	const hasCombined = combined != null;
	const hasRent = rent != null;
	const hasOther = other != null;

	if (hasRent && (!Number.isFinite(rent) || rent < 0))
		return {
			total: null,
			includesRent: false,
			invalidField: "rentVndMonth",
			rentNote: null,
		};
	if (hasOther && (!Number.isFinite(other) || other < 0))
		return {
			total: null,
			includesRent: false,
			invalidField: "otherFixedCostVndMonth",
			rentNote: null,
		};
	if (hasCombined) {
		if (input.fixedCostIncludesRent === false && !hasRent)
			return { total: null, includesRent: false, rentNote: null };
		if (!Number.isFinite(combined) || combined < 0) {
			return {
				total: null,
				includesRent: false,
				invalidField: "fixedCostVnd",
				rentNote: null,
			};
		}
		if (input.fixedCostIncludesRent === false && hasRent) {
			return {
				total: combined + rent,
				includesRent: true,
				rentNote: "Tổng chi phí cố định = chi phí cố định khác + tiền thuê.",
			};
		}
		return {
			total: combined,
			includesRent: input.fixedCostIncludesRent !== false,
			rentNote: hasRent
				? "Chi phí cố định đã bao gồm tiền thuê; không cộng trùng."
				: null,
		};
	}

	if (!hasRent || !hasOther)
		return { total: null, includesRent: false, rentNote: null };
	return {
		total: rent + other,
		includesRent: true,
		rentNote:
			"Tổng chi phí cố định = tiền thuê + chi phí cố định khác (không cộng trùng).",
	};
}

/**
 * Links TAM/SAM/SOM with break-even under a single period, product, and scope.
 * Never marks a scenario commercially feasible when demand < break-even.
 */
export function computeMarketAndBreakEven(
	input: MarketAndBreakEvenInput,
): MarketAndBreakEvenResult {
	const market = computeTamSamSom(input);
	const fixed = resolveTotalFixedCost(input);
	const missing: string[] =
		market.status === "incomplete" ? [...market.missing] : [];
	if (input.variableCostPerOrderVnd == null) {
		missing.push("variableCostPerOrderVnd");
	}
	if (fixed.total === null && !fixed.invalidField) {
		missing.push("fixedCostVnd");
	}
	if (missing.length > 0) {
		return { status: "incomplete", missing };
	}
	if (market.status === "invalid_assumptions") {
		return {
			status: "invalid_assumptions",
			reason: market.reason,
			field: market.field,
		};
	}
	if (market.status !== "ok") {
		return { status: "incomplete", missing: [...market.missing] };
	}
	if (fixed.invalidField) {
		return {
			status: "invalid_assumptions",
			reason: "nonnegative_finite_required",
			field: fixed.invalidField,
		};
	}
	if (
		input.variableCostPerOrderVnd == null ||
		!Number.isFinite(input.variableCostPerOrderVnd) ||
		input.variableCostPerOrderVnd < 0
	) {
		return {
			status: "invalid_assumptions",
			reason: "nonnegative_finite_required",
			field: "variableCostPerOrderVnd",
		};
	}
	if (input.openDaysPerMonth == null || input.openDaysPerMonth <= 0) {
		return {
			status: "invalid_assumptions",
			reason: "open_days_required_for_breakeven",
			field: "openDaysPerMonth",
		};
	}

	const serviceableTargetCustomers = input.serviceableTargetCustomers ?? 0;
	const monthlyFrequency = input.monthlyFrequency ?? 0;
	const avgTicketVnd = input.avgTicketVnd ?? 0;
	const expectedShareRatio = input.expectedShareRatio ?? 0;
	const maxOrdersPerDay = input.maxOrdersPerDay ?? 0;
	const openDaysPerMonth = input.openDaysPerMonth;
	const totalFixedCostVnd = fixed.total ?? 0;

	const contributionPerOrderVnd = avgTicketVnd - input.variableCostPerOrderVnd;
	if (
		!Number.isFinite(contributionPerOrderVnd) ||
		contributionPerOrderVnd <= 0
	) {
		return {
			status: "invalid_assumptions",
			reason: "nonpositive_contribution",
			field: "variableCostPerOrderVnd",
		};
	}

	const demandOrdersPerMonth =
		serviceableTargetCustomers * monthlyFrequency * expectedShareRatio;
	const capacityOrdersPerMonth = maxOrdersPerDay * openDaysPerMonth;
	const limitingFactor: LimitingFactor =
		capacityOrdersPerMonth < demandOrdersPerMonth
			? "capacity"
			: demandOrdersPerMonth < capacityOrdersPerMonth
				? "share"
				: "both";
	const thresholds = orderThresholds(
		totalFixedCostVnd,
		contributionPerOrderVnd,
		openDaysPerMonth,
	);
	if (!thresholds)
		return { status: "invalid_assumptions", reason: "nonfinite_result" };
	const { month: breakEvenOrdersPerMonth, day: breakEvenOrdersPerDay } =
		thresholds;
	const sellableOrdersPerMonth = Math.min(
		demandOrdersPerMonth,
		capacityOrdersPerMonth,
	);
	const nonRent =
		input.fixedCostIncludesRent === false && input.fixedCostVnd != null
			? input.fixedCostVnd
			: input.rentVndMonth != null
				? totalFixedCostVnd - input.rentVndMonth
				: (input.otherFixedCostVndMonth ?? null);
	if (nonRent != null && (nonRent < 0 || nonRent > totalFixedCostVnd))
		return {
			status: "invalid_assumptions",
			reason: "nonnegative_finite_required",
			field: "rentVndMonth",
		};
	const maxRentVnd =
		nonRent == null
			? null
			: sellableOrdersPerMonth * contributionPerOrderVnd - nonRent;
	const safetyMarginRatio =
		sellableOrdersPerMonth > 0
			? (sellableOrdersPerMonth - thresholds.exactMonth) /
				sellableOrdersPerMonth
			: null;
	const breakEvenPriceVnd =
		sellableOrdersPerMonth > 0
			? input.variableCostPerOrderVnd +
				totalFixedCostVnd / sellableOrdersPerMonth
			: null;
	if (
		[safetyMarginRatio, breakEvenPriceVnd, maxRentVnd].some(
			(v) => v != null && !Number.isFinite(v),
		)
	)
		return { status: "invalid_assumptions", reason: "nonfinite_result" };
	const demandShortfallOrdersPerMonth = Math.max(
		0,
		breakEvenOrdersPerMonth - demandOrdersPerMonth,
	);
	const capacityMeetsBreakEven =
		capacityOrdersPerMonth >= breakEvenOrdersPerMonth;
	const demandMeetsBreakEven = demandOrdersPerMonth >= breakEvenOrdersPerMonth;
	const netMonthlySurplusVnd =
		sellableOrdersPerMonth * contributionPerOrderVnd - totalFixedCostVnd;
	const commerciallyFeasible = capacityMeetsBreakEven && demandMeetsBreakEven;

	const capacityWarning = capacityMeetsBreakEven
		? null
		: "Trần công suất tháng thấp hơn điểm hòa vốn.";
	const demandWarning = demandMeetsBreakEven
		? null
		: "Nhu cầu dự kiến theo thị phần thấp hơn điểm hòa vốn.";

	return {
		status: "ok",
		unit: "VND/month",
		tamVnd: market.tamVnd,
		samVnd: market.samVnd,
		somVnd: market.somVnd,
		shareLimitedVnd: market.shareLimitedVnd,
		capacityVnd: market.capacityVnd,
		demandOrdersPerMonth,
		capacityOrdersPerMonth,
		limitingFactor,
		totalFixedCostVnd,
		fixedCostIncludesRent: fixed.includesRent,
		contributionPerOrderVnd,
		breakEvenOrdersPerMonth,
		breakEvenOrdersPerDay,
		demandShortfallOrdersPerMonth,
		capacityMeetsBreakEven,
		demandMeetsBreakEven,
		netMonthlySurplusVnd,
		sellableOrdersPerMonth,
		safetyMarginRatio,
		breakEvenPriceVnd,
		maxRentVnd,
		commerciallyFeasible,
		capacityWarning,
		demandWarning,
		rentNote: fixed.rentNote,
		ratiosOfTam: market.ratiosOfTam,
	};
}

export type ScenarioRangeInput = {
	lowShareRatio: number;
	baseShareRatio: number;
	highShareRatio: number;
};

export type LowBaseHighScenarioResult =
	| { status: "invalid_range" | "incomplete" | "invalid_assumptions" }
	| {
			status: "ok";
			low: Extract<MarketAndBreakEvenResult, { status: "ok" }>;
			base: Extract<MarketAndBreakEvenResult, { status: "ok" }>;
			high: Extract<MarketAndBreakEvenResult, { status: "ok" }>;
			disclaimer: string;
	  };

/** Computes Low/Base/High scenarios only from a user-supplied ordered range. */
export function computeLowBaseHighScenarios(
	baseInput: MarketAndBreakEvenInput,
	range: ScenarioRangeInput,
): LowBaseHighScenarioResult {
	const { lowShareRatio, baseShareRatio, highShareRatio } = range;
	if (
		![lowShareRatio, baseShareRatio, highShareRatio].every(
			(v) => Number.isFinite(v) && v >= 0 && v <= 1,
		) ||
		!(lowShareRatio <= baseShareRatio && baseShareRatio <= highShareRatio)
	) {
		return { status: "invalid_range" };
	}
	const low = computeMarketAndBreakEven({
		...baseInput,
		expectedShareRatio: lowShareRatio,
	});
	const base = computeMarketAndBreakEven({
		...baseInput,
		expectedShareRatio: baseShareRatio,
	});
	const high = computeMarketAndBreakEven({
		...baseInput,
		expectedShareRatio: highShareRatio,
	});
	if (
		low.status === "incomplete" ||
		base.status === "incomplete" ||
		high.status === "incomplete"
	) {
		return { status: "incomplete" };
	}
	if (low.status !== "ok" || base.status !== "ok" || high.status !== "ok") {
		return { status: "invalid_assumptions" };
	}
	return {
		status: "ok",
		low,
		base,
		high,
		disclaimer:
			"Kịch bản Thấp/Cơ sở/Cao do người dùng tự nhập (không phải khoảng tin cậy thống kê).",
	};
}

export type PeriodDataPoint = {
	period: string;
	value: number;
	isWeightChange?: boolean;
};

export type PeriodTrendResult = {
	status:
		| "not_market_trend"
		| "insufficient_periods"
		| "two_period_change"
		| "multi_period_observed";
	comparablePeriods: number;
	excludedWeightChanges: number;
	delta: number | null;
	percentChange: number | null;
	isSustainedTrend: boolean;
	note: string;
};

/** Evaluates period data while refusing to treat weight changes or 2 points as a sustained trend. */
export function evaluatePeriodTrend(
	periods: readonly PeriodDataPoint[],
): PeriodTrendResult {
	const excludedWeightChanges = periods.filter((p) => p.isWeightChange).length;
	const comparable = periods.filter(
		(p) => !p.isWeightChange && Number.isFinite(p.value),
	);
	if (excludedWeightChanges > 0 && comparable.length === 0) {
		return {
			status: "not_market_trend",
			comparablePeriods: 0,
			excludedWeightChanges,
			delta: null,
			percentChange: null,
			isSustainedTrend: false,
			note: "Thay đổi trọng số không phải xu hướng thị trường.",
		};
	}
	if (comparable.length < 2) {
		return {
			status: "insufficient_periods",
			comparablePeriods: comparable.length,
			excludedWeightChanges,
			delta: null,
			percentChange: null,
			isSustainedTrend: false,
			note: "Cần ít nhất 2 kỳ so sánh cùng định nghĩa để tính chênh lệch.",
		};
	}
	const first = comparable[0];
	const last = comparable[comparable.length - 1];
	const delta = last.value - first.value;
	const percentChange = first.value === 0 ? null : (delta / first.value) * 100;
	if (comparable.length === 2) {
		return {
			status: "two_period_change",
			comparablePeriods: 2,
			excludedWeightChanges,
			delta,
			percentChange,
			isSustainedTrend: false,
			note: "Chỉ có 2 kỳ so sánh: đây là mức thay đổi giữa 2 kỳ, chưa phải xu hướng dài hạn.",
		};
	}
	return {
		status: "multi_period_observed",
		comparablePeriods: comparable.length,
		excludedWeightChanges,
		delta,
		percentChange,
		isSustainedTrend: true,
		note: `Đã quan sát qua ${comparable.length} kỳ so sánh cùng định nghĩa.`,
	};
}
