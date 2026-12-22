/**
 * Shared decision derivation for the Huế research flow (D13).
 *
 * One pure function decides whether we have enough inputs to speak: no sites,
 * one site, missing layers, invalid weights, uncomparable sites, a tie, a
 * survey-first ordering while rent/survey evidence is missing, all sites
 * deferred by the current scenario, or a verified decision with chosen/rejected
 * sites. Every surface (verdict, 30-second summary, six questions, shortlist,
 * report, AI context) reads this module instead of deriving its own status.
 *
 * Rules kept here on purpose:
 * - 0 sites never becomes "defer both"; 1 site is evaluated alone and asks for B.
 * - Missing layers are named, never treated as zero.
 * - Only existing sites (2+) that are all scenario-deferred can be defer-all.
 * - A decision key changes when scope, sites, weights or evidence state change,
 *   so a late response can be rejected as stale instead of reviving old advice.
 */

import type { EvaluationResult } from "./evaluation";
import type { Locale } from "./types";

export type DecisionPhase =
	| "empty"
	| "single"
	| "missing_layers"
	| "invalid_weights"
	| "uncomparable"
	| "tie"
	| "prioritize_survey"
	| "defer_all"
	| "verified_sufficient";

export type DecisionEvaluation = Pick<
	EvaluationResult,
	"siteId" | "feasibilityStatus"
> & {
	label?: string | null;
	gisScoreRaw?: number | null;
	statusLabel?: string | null;
	reasonCodes?: readonly string[];
	missingItems?: readonly string[];
	capacityOrdersPerDay?: number | null;
	breakEvenOrdersPerDay?: number | null;
	usedConfirmedRentVndMonth?: number | null;
	usedTotalFixedCostVndMonth?: number | null;
	usedOpenDaysPerMonth?: number | null;
	verificationChecks?: Partial<EvaluationResult["verificationChecks"]>;
	warnings?: readonly string[];
};

export type DecisionStateInput = {
	locale: Locale;
	siteCount?: number;
	siteIds?: readonly string[];
	siteEvaluations?: readonly DecisionEvaluation[];
	roadsLoaded?: boolean;
	poisLoaded?: boolean;
	loading?: boolean;
	weightsValid?: boolean;
	verdictState?: string | null;
	canDeclareLeader?: boolean | null;
	hasSiteEvidence?: boolean;
	missingAxes?: readonly string[];
	scopeKey?: string | null;
	industry?: string | null;
	radiusKm?: number | null;
	weights?: Readonly<Record<string, number>> | null;
};

export type DecisionCondition = {
	siteId: string;
	label: string;
	condition: string;
	reasonCodes: readonly string[];
};

export type DecisionDerivation = {
	phase: DecisionPhase;
	siteCount: number;
	/** True only when 2+ real sites exist and every one is scenario-deferred. */
	deferAll: boolean;
	/** Same rule as deferAll; 0/1 sites can never be "defer both". */
	deferBoth: boolean;
	missingLayers: readonly string[];
	surveyOrder: readonly string[];
	conditions: readonly DecisionCondition[];
	selectedSiteIds: readonly string[];
	rejectedSiteIds: readonly string[];
	canDeclareRentReady: false;
	key: string;
};

function text(locale: Locale, vi: string, en: string): string {
	return locale === "vi" ? vi : en;
}

function formatNumber(value: number, locale: Locale): string {
	return new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US").format(
		value,
	);
}

function finite(value: number | null | undefined): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function hashString(value: string): string {
	let hash = 2166136261;
	for (let index = 0; index < value.length; index += 1) {
		hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
	}
	return (hash >>> 0).toString(16);
}

function stableWeights(
	weights: Readonly<Record<string, number>> | null | undefined,
): readonly (readonly [string, number])[] {
	if (!weights) return [];
	return Object.keys(weights)
		.sort()
		.map((key) => [key, weights[key]] as const);
}

export function decisionKeyFrom(parts: unknown): string {
	return `d13:${hashString(JSON.stringify(parts))}`;
}

export function isStaleDecisionKey(
	previousKey: string | null | undefined,
	current: Pick<DecisionDerivation, "key">,
): boolean {
	return Boolean(previousKey && previousKey !== current.key);
}

function isDeferredStatus(status: DecisionEvaluation["feasibilityStatus"]) {
	return status === "deferred_capacity" || status === "deferred_constraint";
}

function evaluationConditions(
	evaluation: DecisionEvaluation,
	locale: Locale,
): string[] {
	const vi = locale === "vi";
	const reasonCodes = evaluation.reasonCodes ?? [];
	const conditions: string[] = [];

	if (evaluation.feasibilityStatus === "deferred_capacity") {
		const capacity = evaluation.capacityOrdersPerDay;
		const breakEven = evaluation.breakEvenOrdersPerDay;
		conditions.push(
			finite(capacity) && finite(breakEven)
				? vi
					? `Công suất tối đa ${formatNumber(capacity, locale)} thấp hơn ngưỡng hòa vốn ${formatNumber(breakEven, locale)} đơn/ngày — đàm phán giảm giá thuê hoặc tăng công suất.`
					: `Max capacity ${formatNumber(capacity, locale)} is below break-even ${formatNumber(breakEven, locale)} orders/day — negotiate lower rent or raise capacity.`
				: vi
					? "Công suất thấp hơn ngưỡng hòa vốn — giảm chi phí cố định hoặc tăng công suất trước khi xem xét lại."
					: "Capacity is below break-even — reduce fixed costs or raise capacity before reconsidering.",
		);
		return conditions;
	}

	if (evaluation.feasibilityStatus === "deferred_constraint") {
		if (reasonCodes.includes("nonpositive_contribution")) {
			conditions.push(
				vi
					? "Biên đóng góp mỗi đơn phải lớn hơn 0 (giá bán cao hơn chi phí biến đổi)."
					: "Contribution per order must be positive (price above variable cost).",
			);
		} else if (reasonCodes.includes("access_constraint")) {
			conditions.push(
				vi
					? "Lối vào không phù hợp — kiểm tra lại tuyến tiếp cận thực tế."
					: "Entrance access is unsuitable — verify the actual approach on site.",
			);
		} else if (reasonCodes.includes("demand_below_break_even")) {
			conditions.push(
				vi
					? "Nhu cầu dự kiến thấp hơn ngưỡng hòa vốn — xác minh lại cầu và giá thuê."
					: "Projected demand is below break-even — re-verify demand and rent.",
			);
		} else {
			conditions.push(
				vi
					? "Ràng buộc vận hành chưa đạt — bổ sung hoặc điều chỉnh điều kiện trước khi xem xét lại."
					: "Operating constraints are unmet — add or adjust conditions before reconsidering.",
			);
		}
		return conditions;
	}

	if (evaluation.feasibilityStatus === "unranked_missing_data") {
		conditions.push(
			vi
				? "Thiếu lớp dữ liệu bắt buộc — tải đủ lớp đường/POI và thử lại trước khi xếp hạng."
				: "Required map layers are missing — load roads/POIs and retry before ranking.",
		);
		return conditions;
	}

	if (evaluation.feasibilityStatus === "undetermined") {
		if (reasonCodes.includes("invalid_scenario")) {
			conditions.push(
				vi
					? "Đầu vào tài chính không hợp lệ — kiểm tra lại giá, chi phí, ngày mở và công suất."
					: "Financial inputs are invalid — check price, costs, open days and capacity.",
			);
		} else if (reasonCodes.includes("missing_capacity_or_confirmed_rent")) {
			if (!finite(evaluation.capacityOrdersPerDay)) {
				conditions.push(
					vi
						? "Thiếu công suất tối đa đơn/ngày."
						: "Missing maximum orders/day capacity.",
				);
			}
			if (
				!finite(evaluation.usedConfirmedRentVndMonth) ||
				!finite(evaluation.usedTotalFixedCostVndMonth)
			) {
				conditions.push(
					vi
						? "Thiếu giá thuê/chi phí cố định đã xác nhận."
						: "Missing confirmed rent/fixed cost.",
				);
			}
			if (!finite(evaluation.usedOpenDaysPerMonth)) {
				conditions.push(
					vi
						? "Thiếu số ngày mở cửa mỗi tháng."
						: "Missing open days per month.",
				);
			}
		}
		if (conditions.length === 0) {
			conditions.push(
				vi
					? "Chưa đủ đầu vào khả thi (giá thuê, công suất, khảo sát) — bổ sung trước khi kết luận."
					: "Insufficient feasibility inputs (rent, capacity, survey) — add before concluding.",
			);
		}
		return conditions;
	}

	if (evaluation.feasibilityStatus === "priority_survey") {
		conditions.push(
			vi
				? "Thu thập khảo sát khách hàng và đếm lưu lượng có thời lượng thực địa."
				: "Collect customer surveys and a timed on-site footfall count.",
		);
		const checks = evaluation.verificationChecks;
		if (checks?.rent !== "verified") {
			conditions.push(
				vi
					? "Xác nhận giá thuê và điều kiện hợp đồng với chủ nhà."
					: "Confirm rent and lease terms with the landlord.",
			);
		}
		if (checks?.access !== "verified") {
			conditions.push(
				vi
					? "Kiểm tra lối vào và tuyến tiếp cận thực tế."
					: "Check entrance and approach access on site.",
			);
		}
		if (conditions.length === 1) {
			conditions.push(
				vi
					? "Xác minh các kiểm tra còn thiếu trước khi chốt danh sách rút gọn."
					: "Verify remaining checks before shortlisting.",
			);
		}
		return conditions;
	}

	if (evaluation.feasibilityStatus === "shortlisted") {
		conditions.push(
			vi
				? "Đã kiểm chứng đủ theo quy tắc hiện hành; duy trì theo dõi và xem xét lại khi điều kiện thay đổi."
				: "Verified under the current rules; keep monitoring and reconsider if conditions change.",
		);
		return conditions;
	}

	// Unknown legacy status: say what is missing instead of guessing a verdict.
	conditions.push(
		vi
			? "Trạng thái đánh giá chưa xác định — kiểm tra lại dữ liệu đầu vào."
			: "Evaluation status is undetermined — check the input data.",
	);
	return conditions;
}

function evaluationLabel(evaluation: DecisionEvaluation): string {
	return (evaluation.label ?? evaluation.siteId).trim() || evaluation.siteId;
}

export function deriveDecisionState(
	input: DecisionStateInput,
): DecisionDerivation {
	const { locale } = input;
	const evaluations = input.siteEvaluations ?? [];
	const siteCount =
		input.siteCount ??
		(evaluations.length > 0
			? evaluations.length
			: input.hasSiteEvidence
				? 1
				: 0);

	const missingLayers: string[] = [];
	if (input.loading) {
		missingLayers.push(
			text(locale, "đang tải lớp dữ liệu", "connecting data layers"),
		);
	}
	if (input.roadsLoaded === false) {
		missingLayers.push(text(locale, "lớp đường", "road layer"));
	}
	if (input.poisLoaded === false) {
		missingLayers.push(text(locale, "lớp POI", "POI layer"));
	}
	for (const axis of input.missingAxes ?? []) {
		if (axis && !missingLayers.includes(axis)) missingLayers.push(axis);
	}
	const evaluationsMissingData = evaluations.filter(
		(e) =>
			e.feasibilityStatus === "unranked_missing_data" ||
			(e.reasonCodes ?? []).includes("missing_required_data"),
	);
	const hasDeferredEvaluation = evaluations.some((e) =>
		isDeferredStatus(e.feasibilityStatus),
	);
	if (
		evaluationsMissingData.length > 0 &&
		!hasDeferredEvaluation &&
		missingLayers.length === 0
	) {
		missingLayers.push(
			text(
				locale,
				"dữ liệu bắt buộc (đường/POI)",
				"required data (roads/POIs)",
			),
		);
	}
	if (input.verdictState === "roads-unloaded" && missingLayers.length === 0) {
		missingLayers.push(text(locale, "lớp đường", "road layer"));
	}
	if (
		input.canDeclareLeader === false &&
		!hasDeferredEvaluation &&
		missingLayers.length === 0
	) {
		missingLayers.push(text(locale, "dữ liệu bắt buộc", "required data"));
	}

	const conditions: DecisionCondition[] = evaluations.map((evaluation) => ({
		siteId: evaluation.siteId,
		label: evaluationLabel(evaluation),
		condition: evaluationConditions(evaluation, locale).join(" "),
		reasonCodes: Object.freeze([...(evaluation.reasonCodes ?? [])]),
	}));

	const orderedForSurvey = [...evaluations].sort((left, right) => {
		const scoreLeft = finite(left.gisScoreRaw)
			? left.gisScoreRaw
			: Number.NEGATIVE_INFINITY;
		const scoreRight = finite(right.gisScoreRaw)
			? right.gisScoreRaw
			: Number.NEGATIVE_INFINITY;
		if (scoreLeft !== scoreRight) return scoreRight - scoreLeft;
		return left.siteId.localeCompare(right.siteId);
	});
	const surveyOrder = orderedForSurvey.map(evaluationLabel);

	const allDeferred =
		siteCount >= 2 &&
		evaluations.length >= siteCount &&
		evaluations.every((e) => isDeferredStatus(e.feasibilityStatus));
	const completeEvaluations =
		evaluations.length >= siteCount &&
		evaluations.every(
			(e) =>
				e.feasibilityStatus === "shortlisted" ||
				isDeferredStatus(e.feasibilityStatus),
		);
	const hasShortlisted = evaluations.some(
		(e) => e.feasibilityStatus === "shortlisted",
	);
	const allMissingRequired =
		evaluations.length >= siteCount &&
		evaluations.length > 0 &&
		evaluations.every((e) => e.feasibilityStatus === "unranked_missing_data");

	let phase: DecisionPhase;
	if (siteCount <= 0) {
		phase = "empty";
	} else if (siteCount === 1) {
		phase = "single";
	} else if (input.loading || missingLayers.length > 0) {
		phase = "missing_layers";
	} else if (
		input.weightsValid === false ||
		input.verdictState === "invalid-weights"
	) {
		phase = "invalid_weights";
	} else if (input.verdictState === "uncomparable") {
		phase = "uncomparable";
	} else if (allDeferred) {
		phase = "defer_all";
	} else if (allMissingRequired) {
		phase = "uncomparable";
	} else if (input.verdictState === "tie") {
		phase = "tie";
	} else if (completeEvaluations && hasShortlisted) {
		phase = "verified_sufficient";
	} else {
		phase = "prioritize_survey";
	}

	const selectedSiteIds = evaluations
		.filter((e) => e.feasibilityStatus === "shortlisted")
		.map((e) => e.siteId);
	const rejectedSiteIds = evaluations
		.filter((e) => isDeferredStatus(e.feasibilityStatus))
		.map((e) => e.siteId);

	const key = decisionKeyFrom({
		scopeKey: input.scopeKey ?? null,
		industry: input.industry ?? null,
		radiusKm: input.radiusKm ?? null,
		weights: stableWeights(input.weights),
		siteIds: [
			...(input.siteIds ??
				(siteCount === 1 && input.hasSiteEvidence
					? ["<site>"]
					: evaluations.map((e) => e.siteId))),
		].sort(),
		siteCount,
		roadsLoaded: input.roadsLoaded ?? null,
		poisLoaded: input.poisLoaded ?? null,
		loading: Boolean(input.loading),
		weightsValid: input.weightsValid ?? null,
		verdictState: input.verdictState ?? null,
		canDeclareLeader: input.canDeclareLeader ?? null,
		evaluations: [...evaluations]
			.map((e) => ({
				siteId: e.siteId,
				status: e.feasibilityStatus,
				score: finite(e.gisScoreRaw) ? e.gisScoreRaw : null,
				reasons: [...(e.reasonCodes ?? [])].sort(),
			}))
			.sort((a, b) => a.siteId.localeCompare(b.siteId)),
	});

	return {
		phase,
		siteCount,
		deferAll: allDeferred && phase === "defer_all",
		deferBoth: allDeferred && phase === "defer_all",
		missingLayers: Object.freeze(
			phase === "missing_layers" ? missingLayers : [],
		),
		surveyOrder: Object.freeze(
			phase === "prioritize_survey" ? surveyOrder : [],
		),
		conditions: Object.freeze(
			phase === "single" ||
				phase === "prioritize_survey" ||
				phase === "verified_sufficient" ||
				phase === "defer_all"
				? conditions
				: [],
		),
		selectedSiteIds: Object.freeze(
			phase === "verified_sufficient" ? selectedSiteIds : [],
		),
		rejectedSiteIds: Object.freeze(
			phase === "verified_sufficient" ? rejectedSiteIds : [],
		),
		canDeclareRentReady: false,
		key,
	};
}

export type ShortlistDecisionCounts = {
	keep: number;
	defer: number;
	reject: number;
};

export type ShortlistDecisionCandidate = {
	siteId: string;
	label?: string | null;
	feasibilityStatus?: DecisionEvaluation["feasibilityStatus"];
	shortlistAction?: "keep" | "defer" | "reject";
	reasonCodes?: readonly string[];
	gisScoreRaw?: number | null;
};

/**
 * Shortlist policy shares the same 0/1/2+ rule: one site is never "defer all",
 * and a snapshot is defer-all only when 2+ existing sites are all scenario-deferred
 * (unless a legacy caller explicitly passed its own boolean).
 */
export function deriveShortlistDecision(
	candidates: readonly ShortlistDecisionCandidate[],
	locale: Locale = "vi",
): DecisionDerivation & { counts: ShortlistDecisionCounts } {
	let keep = 0;
	let defer = 0;
	let reject = 0;
	for (const candidate of candidates) {
		const action =
			candidate.shortlistAction ??
			(candidate.feasibilityStatus === "shortlisted" ||
			candidate.feasibilityStatus === "priority_survey"
				? "keep"
				: "defer");
		if (action === "keep") keep += 1;
		else if (action === "reject") reject += 1;
		else defer += 1;
	}
	const derived = deriveDecisionState({
		locale,
		siteCount: candidates.length,
		siteIds: candidates.map((candidate) => candidate.siteId),
		siteEvaluations: candidates.map((candidate) => ({
			siteId: candidate.siteId,
			label: candidate.label ?? candidate.siteId,
			feasibilityStatus: candidate.feasibilityStatus ?? "undetermined",
			reasonCodes: candidate.reasonCodes ?? [],
			gisScoreRaw: candidate.gisScoreRaw ?? null,
		})),
	});
	return {
		...derived,
		counts: Object.freeze({ keep, defer, reject }),
	};
}
