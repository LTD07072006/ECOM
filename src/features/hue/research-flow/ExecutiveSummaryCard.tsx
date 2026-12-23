"use client";

import {
	type DecisionDerivation,
	type DecisionPhase,
	deriveDecisionState,
} from "./decision-state";
import type { EvaluationResult } from "./evaluation";
import type {
	EvidenceGroupKey,
	EvidenceRow,
	EvidenceSiteSummary,
} from "./evidence";
import { resolveSiteScenario } from "./scenario";
import type { Locale, ResearchBrief } from "./types";
import "./research-flow.css";

/* ------------------------------------------------------------------- types */

export type SixQuestionKey =
	| "where_first"
	| "who_serves"
	| "what_price"
	| "who_competes"
	| "what_risks"
	| "what_to_verify";

export type SummaryTargetTab = "compare" | "customers" | "fieldwork";

export type SummaryEvidenceRef = {
	siteId: string;
	group: EvidenceGroupKey;
	code: string;
};

export type VerificationTrigger = {
	metric: string;
	threshold: string;
	nextAction: string;
	targetTab: SummaryTargetTab;
	evidenceCode?: string;
	evidenceGroup?: EvidenceGroupKey;
	siteId?: string;
};

export type SixQuestionItem = {
	key: SixQuestionKey;
	number: 1 | 2 | 3 | 4 | 5 | 6;
	question: string;
	answer: string;
	status: "ok" | "partial" | "missing" | "blocked";
	detail?: string;
	evidenceRef?: SummaryEvidenceRef;
	targetTab?: SummaryTargetTab;
	triggers?: VerificationTrigger[];
};

export type ExecutiveSummaryReason = {
	label: string;
	detail: string;
	evidenceRef?: SummaryEvidenceRef;
};

export type ExecutiveSummaryDeepLink = {
	label: string;
	targetTab: SummaryTargetTab;
	evidenceRef?: SummaryEvidenceRef;
};

export type ExecutiveDecisionStatus =
	| "prioritize_survey"
	| "defer_both"
	| "defer_all"
	| "blocked_missing_layer"
	| "select_site"
	| "single_site"
	| "invalid_weights"
	| "uncomparable"
	| "tie"
	| "verified_sufficient";

export type ExecutiveSummary = {
	primaryAction: string;
	decisionStatus: ExecutiveDecisionStatus;
	/** GIS alone never authorizes declaring a site ready to rent. */
	canDeclareRentReady: false;
	topReasons: ExecutiveSummaryReason[];
	biggestObstacle: string;
	/** Source/data snapshot date. NEVER overwritten with exportedAt. */
	dataDate: string | null;
	dataDateLabel: string;
	datasetVersion: string | null;
	exportedAt: string | null;
	nextStep: {
		label: string;
		targetTab: SummaryTargetTab;
	};
	missingDeepLinks: ExecutiveSummaryDeepLink[];
	sixQuestions: SixQuestionItem[];
};

export type ExecutiveSummaryInput = {
	publicReport?: boolean;
	locale: Locale;
	brief?: ResearchBrief | null;
	siteEvidence?: EvidenceSiteSummary | null;
	siteEvaluations?: readonly EvaluationResult[];
	/** Explicit count when evaluations are absent (0/1/2/3 states). */
	siteCount?: number;
	roadsLoaded?: boolean;
	poisLoaded?: boolean;
	loading?: boolean;
	weightsValid?: boolean;
	verdictState?: string | null;
	missingAxes?: readonly string[];
	industry?: string | null;
	radiusKm?: number | null;
	topLeaderName?: string | null;
	comparisonIncluded?: boolean;
	observedPriceRangeVnd?: {
		min: number;
		max: number;
		sampleSize?: number | null;
	} | null;
	/** Data snapshot/update date (strictly separated from exportedAt). */
	dataDate?: string | null;
	datasetVersion?: string | null;
	/** Export or report date (strictly separated from dataDate). */
	exportedAt?: string | null;
};

export type ExecutiveSummaryCardProps = ExecutiveSummaryInput & {
	onInspectEvidence?: (ref: SummaryEvidenceRef) => void;
	onNavigateTab?: (tab: SummaryTargetTab) => void;
	defaultExpanded?: boolean;
};

/* ----------------------------------------------------------------- helpers */

function withoutTrailingPeriod(value: string): string {
	return value.replace(/\.+\s*$/, "");
}

function formatNumber(value: number, locale: Locale): string {
	return new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US").format(
		value,
	);
}

function findRow(
	site: EvidenceSiteSummary | null | undefined,
	code: string,
): EvidenceRow | undefined {
	return site?.rows.find((row) => row.code === code);
}

function tabForGroup(group: EvidenceGroupKey): SummaryTargetTab {
	if (group === "customer") return "customers";
	if (group === "site_operations") return "fieldwork";
	return "compare";
}

function formatSiteName(site: EvidenceSiteSummary | null | undefined): string {
	if (!site) return "";
	return site.slotLabel ? `${site.slotLabel} · ${site.name}` : site.name;
}

function pickDataDate(
	site: EvidenceSiteSummary | null | undefined,
	explicit: string | null | undefined,
): string | null {
	const validDate = (value?: string | null): value is string =>
		!!value &&
		/^\d{4}-\d{2}-\d{2}$/.test(value) &&
		Number.isFinite(Date.parse(value)) &&
		new Date(value).toISOString().startsWith(value);
	const date = explicit?.trim();
	if (validDate(date)) return date;
	if (!site) return null;
	const rowDates = site.rows
		.filter((row) => row.siteId !== "scope" && row.evidenceKind === "published")
		.map((row) => row.sourceDate)
		.filter(validDate)
		.sort();
	return rowDates.length > 0 ? rowDates[rowDates.length - 1] : null;
}

function questionTitles(locale: Locale): Record<SixQuestionKey, string> {
	return locale === "vi"
		? {
				where_first: "Khảo sát đâu trước và vì sao?",
				who_serves: "Phục vụ ai?",
				what_price: "Giá nào?",
				who_competes: "Cạnh tranh với ai?",
				what_risks: "Rủi ro gì?",
				what_to_verify: "Cần xác minh gì để đổi quyết định?",
			}
		: {
				where_first: "Where should we survey first and why?",
				who_serves: "Who are we serving?",
				what_price: "What price?",
				who_competes: "Who are we competing with?",
				what_risks: "What are the risks?",
				what_to_verify: "What must be verified to change the decision?",
			};
}

export function resolveDeferBothReason(
	siteEvaluations: readonly EvaluationResult[] | undefined,
	locale: Locale,
	hideAmounts = false,
): { isDeferBoth: boolean; headline: string; detail: string } | null {
	if (!siteEvaluations || siteEvaluations.length < 2) return null;
	const derived = deriveDecisionState({
		locale,
		siteCount: siteEvaluations.length,
		siteEvaluations,
	});
	if (derived.phase !== "defer_all") return null;
	const allDeferred = siteEvaluations.every(
		(ev) =>
			ev.feasibilityStatus === "deferred_capacity" ||
			ev.feasibilityStatus === "deferred_constraint",
	);
	if (!allDeferred) return null;
	const vi = locale === "vi";
	const allCapacity = siteEvaluations.every(
		(ev) => ev.feasibilityStatus === "deferred_capacity",
	);
	if (
		siteEvaluations.length !== 2 ||
		siteEvaluations.some((e) =>
			e.reasonCodes.includes("demand_below_break_even"),
		)
	) {
		const reasons = siteEvaluations
			.map((e) => {
				const demand = e.reasonCodes.includes("demand_below_break_even");
				const capacity = e.reasonCodes.includes("capacity_below_break_even");
				const reason = [
					demand ? (vi ? "thiếu nhu cầu" : "insufficient demand") : null,
					capacity ? (vi ? "thiếu công suất" : "insufficient capacity") : null,
				]
					.filter(Boolean)
					.join(", ");
				return (e.label ?? e.siteId) + " · " + (reason || e.statusLabel);
			})
			.join("; ");
		return {
			isDeferBoth: true,
			headline:
				(vi
					? siteEvaluations.length === 2
						? "Hoãn cả hai"
						: "Tạm hoãn"
					: "Defer") +
				(vi ? " theo kịch bản. " : " under this scenario. ") +
				reasons,
			detail: vi
				? "Chỉ khảo sát để xác minh trước khi xem xét lại."
				: "Verify in the field before reconsidering.",
		};
	}
	if (allCapacity) {
		const first = siteEvaluations[0];
		const cap = first.capacityOrdersPerDay;
		const be = first.breakEvenOrdersPerDay;
		const capBeNumbers =
			!hideAmounts &&
			siteEvaluations.every(
				(e) => e.capacityOrdersPerDay === cap && e.breakEvenOrdersPerDay === be,
			) &&
			typeof cap === "number" &&
			Number.isFinite(cap) &&
			typeof be === "number" &&
			Number.isFinite(be)
				? ` (${formatNumber(cap, locale)} < ${formatNumber(be, locale)} ${vi ? "đơn/ngày" : "orders/day"})`
				: "";
		return {
			isDeferBoth: true,
			headline: vi
				? `Hoãn cả hai (công suất thấp hơn ngưỡng hòa vốn)${capBeNumbers}. Xếp hạng GIS chỉ là sàng lọc, không phải khuyến nghị thuê.`
				: `Defer both (capacity below break-even)${capBeNumbers}. GIS rank is screening-only, not a lease recommendation.`,
			detail: vi
				? `Tất cả phương án đã đánh giá đều có công suất thấp hơn điểm hòa vốn${capBeNumbers}.`
				: `All evaluated options fall below break-even capacity${capBeNumbers}.`,
		};
	}
	return {
		isDeferBoth: true,
		headline: vi
			? "Hoãn cả hai phương án do điều kiện bắt buộc hoặc công suất chưa đạt. Xếp hạng GIS chỉ là sàng lọc, không phải khuyến nghị thuê."
			: "Defer both options due to unmet constraints or capacity. GIS rank is screening-only, not a lease recommendation.",
		detail: vi
			? "Tất cả phương án đã đánh giá đều bị tạm hoãn theo điều kiện ràng buộc hoặc công suất."
			: "All evaluated options are deferred due to constraints or capacity limits.",
	};
}

export function deriveSummaryDecision(
	input: ExecutiveSummaryInput,
): DecisionDerivation {
	const evaluations = input.siteEvaluations ?? [];
	const siteCount =
		input.siteCount ??
		(evaluations.length > 0 ? evaluations.length : input.siteEvidence ? 1 : 0);
	return deriveDecisionState({
		locale: input.locale,
		siteCount,
		siteEvaluations: input.publicReport
			? evaluations.map((evaluation) =>
					evaluation.feasibilityStatus === "deferred_capacity"
						? {
								...evaluation,
								capacityOrdersPerDay: null,
								breakEvenOrdersPerDay: null,
							}
						: evaluation,
				)
			: evaluations,
		roadsLoaded: input.roadsLoaded,
		poisLoaded: input.poisLoaded,
		loading: input.loading,
		weightsValid: input.weightsValid,
		verdictState: input.verdictState,
		canDeclareLeader: input.siteEvidence?.canDeclareLeader,
		hasSiteEvidence: Boolean(input.siteEvidence),
		missingAxes: input.missingAxes,
		scopeKey: input.datasetVersion ?? null,
		industry: input.industry ?? null,
		radiusKm: input.radiusKm ?? null,
	});
}

function evaluationLabel(
	evaluation: Pick<EvaluationResult, "siteId" | "label">,
): string {
	return (evaluation.label ?? evaluation.siteId).trim() || evaluation.siteId;
}

function verifiedDecisionParts(
	input: ExecutiveSummaryInput,
	decision: DecisionDerivation,
): {
	selected: string[];
	rejected: string[];
	risks: string;
	assumptions: string;
	nextStep: string;
	reconsider: string;
} {
	const vi = input.locale === "vi";
	const evaluations = input.siteEvaluations ?? [];
	const labelById = new Map(
		evaluations.map((evaluation) => [
			evaluation.siteId,
			evaluationLabel(evaluation),
		]),
	);
	const conditionBySite = new Map(
		decision.conditions.map((condition) => [
			condition.siteId,
			withoutTrailingPeriod(condition.condition),
		]),
	);
	const selected = decision.selectedSiteIds.map(
		(siteId) => labelById.get(siteId) ?? siteId,
	);
	const rejected = decision.rejectedSiteIds.map((siteId) => {
		const label = labelById.get(siteId) ?? siteId;
		const condition = conditionBySite.get(siteId);
		return condition ? `${label} (${condition})` : label;
	});
	return {
		selected,
		rejected,
		risks:
			input.siteEvidence?.topLimitation ??
			(vi
				? "Mẫu mỏng hoặc dữ liệu chưa xác minh cần theo dõi thêm."
				: "Thin sample or unverified data still needs monitoring."),
		assumptions: vi
			? "Theo kịch bản giá bán, giá thuê, chi phí và công suất đã nhập."
			: "Entered price, rent, cost and capacity scenario.",
		nextStep:
			input.siteEvidence?.nextAction ??
			(vi
				? "Khảo sát thực địa và xác minh hợp đồng trước khi quyết định."
				: "Field-survey and verify lease terms before deciding."),
		reconsider: input.brief?.switchCondition.trim()
			? input.brief.switchCondition.trim()
			: vi
				? "Đối thủ mới, giá thuê tăng hoặc kết quả khảo sát khác giả định."
				: "New competitor, higher rent, or survey results differing from assumptions.",
	};
}

function phaseDecisionStatus(
	phase: DecisionPhase,
	siteCount: number,
): ExecutiveSummary["decisionStatus"] {
	switch (phase) {
		case "empty":
			return "select_site";
		case "single":
			return "single_site";
		case "missing_layers":
			return "blocked_missing_layer";
		case "invalid_weights":
			return "invalid_weights";
		case "uncomparable":
			return "uncomparable";
		case "tie":
			return "tie";
		case "prioritize_survey":
			return "prioritize_survey";
		case "defer_all":
			return siteCount === 2 ? "defer_both" : "defer_all";
		case "verified_sufficient":
			return "verified_sufficient";
	}
}

/* ----------------------------------------------------------- pure builders */

// Evidence prose can contain private scenario values even without numeric rows.
function summaryInput(input: ExecutiveSummaryInput): ExecutiveSummaryInput {
	if (!input.publicReport) return input;
	const { siteEvidence, brief } = input;
	return {
		...input,
		brief: brief ? { ...brief, switchCondition: "" } : brief,
		siteEvidence: siteEvidence
			? {
					...siteEvidence,
					headline: "",
					topLimitation:
						input.locale === "vi"
							? "Kiểm tra điều kiện vận hành tại chỗ."
							: "Check operating constraints on site.",
					nextAction:
						input.locale === "vi"
							? "Xác minh tại thực địa."
							: "Verify on site.",
				}
			: siteEvidence,
	};
}
export function buildSixQuestions(
	source: ExecutiveSummaryInput,
): SixQuestionItem[] {
	const input = summaryInput(source);
	const {
		locale,
		brief,
		siteEvidence,
		siteEvaluations,
		topLeaderName,
		comparisonIncluded,
		observedPriceRangeVnd,
	} = input;
	const vi = locale === "vi";
	const titles = questionTitles(locale);
	const siteId = siteEvidence?.siteId ?? "";
	const siteName = formatSiteName(siteEvidence);
	const decision = deriveSummaryDecision(input);
	const deferBoth =
		decision.phase === "defer_all"
			? resolveDeferBothReason(siteEvaluations, locale, input.publicReport)
			: null;
	// 1. Where first & why (separates GIS rank from feasibility; never rent-ready from GIS alone)
	const stabilityRow = findRow(siteEvidence, "op_matrix_stability");
	const evaluations = siteEvaluations ?? [];
	const singleEvaluation = evaluations[0];
	const singleLabel =
		siteName || (singleEvaluation ? evaluationLabel(singleEvaluation) : "");
	const missingLayersText = decision.missingLayers.join(", ");
	const conditionSummary = decision.conditions
		.map(
			(condition) =>
				`${condition.label}: ${withoutTrailingPeriod(condition.condition)}`,
		)
		.join(" · ");
	const orderText = (
		decision.surveyOrder.length > 0
			? decision.surveyOrder
			: siteName
				? [siteName]
				: []
	).join(" → ");
	const verifiedParts =
		decision.phase === "verified_sufficient"
			? verifiedDecisionParts(input, decision)
			: null;

	let q1: SixQuestionItem;
	if (decision.phase === "empty") {
		q1 = {
			key: "where_first",
			number: 1,
			question: titles.where_first,
			answer: vi
				? "Chưa chọn điểm A hoặc B — hãy chọn điểm A hoặc nạp cặp A/B mẫu để bắt đầu so sánh."
				: "No site A or B selected — choose site A or load the sample A/B pair to start comparing.",
			detail:
				comparisonIncluded === false && topLeaderName
					? vi
						? `Top 5 #1 (${topLeaderName}) chỉ là sàng lọc GIS, chưa đủ điều kiện chốt thuê mặt bằng.`
						: `Top 5 #1 (${topLeaderName}) is GIS screening only, not ready to sign a lease.`
					: vi
						? "Chưa có kết luận nào khi chưa có điểm."
						: "No conclusion is drawn without a selected site.",
			status: "missing",
			targetTab: "compare",
		};
	} else if (decision.phase === "single") {
		const singleCondition = decision.conditions[0]
			? withoutTrailingPeriod(decision.conditions[0].condition)
			: null;
		q1 = {
			key: "where_first",
			number: 1,
			question: titles.where_first,
			answer: vi
				? `Đánh giá riêng điểm ${singleLabel || "A"}${singleCondition ? `: ${singleCondition}` : "."} Gợi ý thêm điểm B để so sánh — chưa tuyên bố thắng và chưa xếp hạng đôi.`
				: `Evaluate site ${singleLabel || "A"} on its own${singleCondition ? `: ${singleCondition}` : "."} Add site B to compare — no winner is declared and no two-site ranking yet.`,
			status: "partial",
			targetTab:
				singleEvaluation?.feasibilityStatus === "shortlisted"
					? "compare"
					: "fieldwork",
			evidenceRef: siteEvidence
				? { siteId, group: "site_operations", code: "op_matrix_stability" }
				: undefined,
		};
	} else if (decision.phase === "defer_all" && deferBoth) {
		q1 = {
			key: "where_first",
			number: 1,
			question: titles.where_first,
			answer: deferBoth.headline,
			detail: deferBoth.detail,
			status: "blocked",
			targetTab: "fieldwork",
			evidenceRef: siteEvidence
				? { siteId, group: "site_operations", code: "op_capacity" }
				: undefined,
		};
	} else if (decision.phase === "missing_layers") {
		q1 = {
			key: "where_first",
			number: 1,
			question: titles.where_first,
			answer: vi
				? `Thiếu lớp dữ liệu bắt buộc${missingLayersText ? ` (${missingLayersText})` : ""}. Tải hoặc thử lại lớp còn thiếu trước khi xếp hạng — không coi thiếu là 0.`
				: `Missing required layers${missingLayersText ? ` (${missingLayersText})` : ""}. Load or retry missing layers before ranking — never treat missing as zero.`,
			detail:
				siteEvidence?.topLimitation ??
				(vi
					? "Lớp đường/POI chưa sẵn sàng nên chưa tính điểm tổng hợp."
					: "Road/POI layers are not ready, so composite scores are withheld."),
			status: "blocked",
			targetTab: "compare",
			evidenceRef: siteEvidence
				? {
						siteId,
						group: "site_operations",
						code: "op_matrix_stability",
					}
				: undefined,
		};
	} else if (decision.phase === "invalid_weights") {
		q1 = {
			key: "where_first",
			number: 1,
			question: titles.where_first,
			answer: vi
				? "Bộ trọng số không hợp lệ — chỉnh ba trọng số không âm, tổng 100% trước khi xếp hạng."
				: "Weights are invalid — set three non-negative weights summing to 100% before ranking.",
			status: "blocked",
			targetTab: "compare",
		};
	} else if (decision.phase === "uncomparable") {
		q1 = {
			key: "where_first",
			number: 1,
			question: titles.where_first,
			answer: vi
				? "Chưa đủ hai điểm hợp lệ để xếp hạng — kiểm tra lớp dữ liệu và đầu vào từng điểm, không coi thiếu là 0."
				: "Fewer than two valid scored sites to rank — check each site's layers and inputs; never treat missing as zero.",
			detail: siteEvidence?.topLimitation,
			status: "blocked",
			targetTab: "compare",
		};
	} else if (decision.phase === "tie") {
		q1 = {
			key: "where_first",
			number: 1,
			question: titles.where_first,
			answer: vi
				? "Các điểm đang đồng hạng ở cấu hình hiện tại — đổi trọng số, bán kính hoặc khảo sát thực địa trước khi quyết định."
				: "Sites are tied under the current setup — change weights/radius or field-survey before deciding.",
			status: "partial",
			targetTab: "compare",
		};
	} else if (decision.phase === "verified_sufficient" && verifiedParts) {
		q1 = {
			key: "where_first",
			number: 1,
			question: titles.where_first,
			answer: vi
				? `Đã kiểm chứng đủ theo quy tắc hiện hành. Chọn: ${verifiedParts.selected.join(", ") || "—"}; loại: ${verifiedParts.rejected.join(", ") || "không"}. Rủi ro: ${verifiedParts.risks} Giả định: ${verifiedParts.assumptions} Bước tiếp theo: ${verifiedParts.nextStep} Điều kiện xem xét lại: ${verifiedParts.reconsider}`
				: `Verified under the current rules. Selected: ${verifiedParts.selected.join(", ") || "—"}; rejected: ${verifiedParts.rejected.join(", ") || "none"}. Risks: ${verifiedParts.risks} Assumptions: ${verifiedParts.assumptions} Next step: ${verifiedParts.nextStep} Reconsider when: ${verifiedParts.reconsider}`,
			detail:
				typeof stabilityRow?.value === "string"
					? stabilityRow.value
					: siteEvidence?.headline,
			status: "ok",
			targetTab: "compare",
			evidenceRef: siteEvidence
				? {
						siteId,
						group: "site_operations",
						code: "op_matrix_stability",
					}
				: undefined,
		};
	} else {
		// prioritize_survey (or fallback when data is enough for GIS only)
		q1 = {
			key: "where_first",
			number: 1,
			question: titles.where_first,
			answer:
				decision.phase === "prioritize_survey" && conditionSummary
					? vi
						? `Ưu tiên khảo sát thực địa theo thứ tự ${orderText || siteName || "các điểm"} (chỉ là sàng lọc GIS, chưa đủ điều kiện chốt thuê). Điều kiện cần bổ sung: ${conditionSummary}.`
						: `Prioritize fieldwork in this order: ${orderText || siteName || "the sites"} (GIS screening only, not ready to sign a lease). Conditions to add: ${conditionSummary}.`
					: vi
						? `Ưu tiên khảo sát thực địa ${orderText || siteName || "các điểm"} trước — chỉ là sàng lọc GIS, chưa đủ điều kiện chốt thuê mặt bằng.`
						: `Prioritize fieldwork at ${orderText || siteName || "the sites"} first — GIS screening only, not ready to sign a lease.`,
			detail:
				typeof stabilityRow?.value === "string"
					? stabilityRow.value
					: siteEvidence?.headline,
			status: "partial",
			targetTab: "fieldwork",
			evidenceRef: siteEvidence
				? {
						siteId,
						group: "site_operations",
						code: "op_matrix_stability",
					}
				: undefined,
		};
	}

	// 2. Who serves (hypothesis vs surveyed segment + sample count)
	const hypothesis = brief?.targetCustomer.description.trim() || null;
	const custRow = findRow(siteEvidence, "cust_purpose");
	const isCustThinSample = custRow?.status === "thin_sample";
	const rawCustValue =
		typeof custRow?.value === "string" && custRow.value.trim().length > 0
			? custRow.value.trim()
			: null;
	const surveyedSegment =
		!isCustThinSample && custRow?.status === "ok" ? rawCustValue : null;
	const custSample =
		typeof custRow?.sampleSize === "number" ? custRow.sampleSize : null;
	const thinProgress = isCustThinSample
		? (rawCustValue ?? (custSample !== null ? `n=${custSample}` : null))
		: null;
	const whoParts: string[] = [];
	if (hypothesis) {
		whoParts.push(
			vi ? `Giả thuyết: ${hypothesis}.` : `Hypothesis: ${hypothesis}.`,
		);
	} else {
		whoParts.push(
			vi
				? "Giả thuyết khách hàng mục tiêu: chưa nhập."
				: "Target customer hypothesis: not entered.",
		);
	}
	if (surveyedSegment) {
		whoParts.push(
			vi
				? `Đã khảo sát: ${surveyedSegment}${custSample !== null ? ` (n=${custSample})` : ""}.`
				: `Surveyed: ${surveyedSegment}${custSample !== null ? ` (n=${custSample})` : ""}.`,
		);
	} else if (isCustThinSample) {
		whoParts.push(
			vi
				? `Mẫu mỏng${thinProgress ? ` (${thinProgress})` : ""} — cần thu thập thêm phản hồi hợp lệ.`
				: `Thin sample${thinProgress ? ` (${thinProgress})` : ""} — collect more valid responses.`,
		);
	} else {
		whoParts.push(
			vi
				? "Dữ liệu khảo sát khách hàng: chưa thu thập."
				: "Customer survey data: not collected.",
		);
	}
	const q2: SixQuestionItem = {
		key: "who_serves",
		number: 2,
		question: titles.who_serves,
		answer: whoParts.join(" "),
		status: surveyedSegment
			? "ok"
			: isCustThinSample || hypothesis
				? "partial"
				: "missing",
		targetTab: "customers",
		evidenceRef: siteEvidence
			? { siteId, group: "customer", code: "cust_purpose" }
			: undefined,
	};

	// 3. What price (item, serving size, channel, expected vs observed range & sample)
	const itemBits = [
		brief?.productSpec.itemName.trim(),
		brief?.productSpec.servingSize.trim(),
		brief?.productSpec.channel.trim(),
	].filter(Boolean);
	const expectedPrice = input.publicReport
		? null
		: (brief?.productSpec.expectedPriceVnd ?? null);
	const applied = siteId && brief ? resolveSiteScenario(brief, siteId) : null;
	const obsPriceRow = findRow(siteEvidence, "price_observed");
	const obsPrice =
		typeof obsPriceRow?.value === "number" ? obsPriceRow.value : null;
	const priceParts: string[] = [];
	if (itemBits.length > 0) {
		priceParts.push(itemBits.join(" · "));
	}
	if (expectedPrice !== null) {
		priceParts.push(
			vi
				? `Dự kiến: ${formatNumber(expectedPrice, locale)} ₫`
				: `Expected: ${formatNumber(expectedPrice, locale)} VND`,
		);
	}
	if (!input.publicReport && applied && applied.priceSource !== "expected") {
		priceParts.push(
			(applied.priceSource === "override"
				? vi
					? "Giá riêng tại điểm"
					: "Site override"
				: vi
					? "Giá quan sát được chọn"
					: "Selected observed price") +
				" · " +
				(applied.effectivePriceVnd == null
					? "—"
					: formatNumber(applied.effectivePriceVnd, locale) + " ₫"),
		);
	}
	if (observedPriceRangeVnd) {
		const sampleNote =
			typeof observedPriceRangeVnd.sampleSize === "number"
				? ` (n=${observedPriceRangeVnd.sampleSize})`
				: "";
		priceParts.push(
			vi
				? `Quan sát: ${formatNumber(observedPriceRangeVnd.min, locale)}–${formatNumber(observedPriceRangeVnd.max, locale)} ₫${sampleNote}`
				: `Observed: ${formatNumber(observedPriceRangeVnd.min, locale)}–${formatNumber(observedPriceRangeVnd.max, locale)} VND${sampleNote}`,
		);
	} else if (obsPrice !== null) {
		priceParts.push(
			vi
				? `Quan sát: ${formatNumber(obsPrice, locale)} ₫${obsPriceRow?.sampleSize !== null && obsPriceRow?.sampleSize !== undefined ? ` (n=${obsPriceRow.sampleSize})` : ""}`
				: `Observed: ${formatNumber(obsPrice, locale)} VND${obsPriceRow?.sampleSize !== null && obsPriceRow?.sampleSize !== undefined ? ` (n=${obsPriceRow.sampleSize})` : ""}`,
		);
	} else {
		priceParts.push(
			vi
				? "Giá quan sát thực tế: chưa ghi nhận"
				: "Observed market price: not recorded",
		);
	}
	const q3: SixQuestionItem = {
		key: "what_price",
		number: 3,
		question: titles.what_price,
		answer: priceParts.join(" · "),
		status:
			observedPriceRangeVnd || obsPrice !== null
				? "ok"
				: expectedPrice !== null
					? "partial"
					: "missing",
		targetTab: "fieldwork",
		evidenceRef: siteEvidence
			? { siteId, group: "competitor_price", code: "price_observed" }
			: undefined,
	};

	// 4. Who competes (same-industry map vs field checked vs newly discovered outside map)
	const sameIndRow = findRow(siteEvidence, "poi_same_industry");
	const checkedRow = findRow(siteEvidence, "competitors_checked");
	const outsideRow = findRow(
		siteEvidence,
		"competitors_discovered_outside_map",
	);
	const sameIndVal =
		typeof sameIndRow?.value === "number" ? sameIndRow.value : null;
	const checkedVal =
		typeof checkedRow?.value === "string" ? checkedRow.value : null;
	const outsideVal =
		typeof outsideRow?.value === "number" ? outsideRow.value : null;
	const compParts: string[] = [];
	if (sameIndRow?.status === "missing_layer") {
		compParts.push(
			vi
				? "Lớp POI chưa nạp — không coi là 0 đối thủ."
				: "POI layer missing — never treat as 0 competitors.",
		);
	} else if (sameIndVal !== null) {
		compParts.push(
			vi
				? `Bản đồ ghi nhận ${formatNumber(sameIndVal, locale)} điểm cùng ngành.`
				: `Map records ${formatNumber(sameIndVal, locale)} same-industry points.`,
		);
	} else {
		compParts.push(
			vi ? "Chưa có số đối thủ cùng ngành." : "Same-industry count missing.",
		);
	}
	if (checkedVal) {
		compParts.push(
			vi
				? `Đã kiểm tra thực địa: ${checkedVal}.`
				: `Field-checked: ${checkedVal}.`,
		);
	}
	if (outsideVal !== null && outsideVal > 0) {
		compParts.push(
			vi
				? `Phát hiện thêm ${formatNumber(outsideVal, locale)} quán ngoài danh sách bản đồ.`
				: `Discovered ${formatNumber(outsideVal, locale)} additional competitors outside map list.`,
		);
	}
	const q4: SixQuestionItem = {
		key: "who_competes",
		number: 4,
		question: titles.who_competes,
		answer: compParts.join(" "),
		status:
			sameIndRow?.status === "missing_layer"
				? "blocked"
				: checkedVal
					? "ok"
					: sameIndVal !== null
						? "partial"
						: "missing",
		targetTab: "compare",
		evidenceRef: siteEvidence
			? { siteId, group: "competitor_price", code: "poi_same_industry" }
			: undefined,
	};

	// 5. Risks (only tied to active site & scenario)
	const rentRow = findRow(siteEvidence, "op_rent");
	const trafficRow = findRow(siteEvidence, "op_traffic");
	const capacityRow = findRow(siteEvidence, "op_capacity");
	const risks: string[] = [];
	if (siteEvidence && !siteEvidence.canDeclareLeader) {
		risks.push(
			input.publicReport
				? vi
					? "Cần kiểm tra các lớp dữ liệu và ràng buộc vận hành trước khi kết luận."
					: "Check map layers and operating constraints before deciding."
				: siteEvidence.topLimitation,
		);
	}
	if (sameIndRow?.status === "thin_sample") {
		risks.push(
			vi
				? "Mẫu đối thủ mỏng: lệch 1 quán có thể đổi thứ hạng."
				: "Thin competitor sample: 1 site difference can flip rank.",
		);
	}
	if (isCustThinSample) {
		risks.push(
			vi
				? `Khảo sát khách hàng mới ở mức mẫu mỏng${thinProgress ? ` (${thinProgress})` : ""}, chưa đủ đại diện.`
				: `Customer survey is a thin sample${thinProgress ? ` (${thinProgress})` : ""}, not yet representative.`,
		);
	} else if (!surveyedSegment) {
		risks.push(
			vi
				? "Chưa có khảo sát khách hàng thực tế tại mốc."
				: "No customer survey recorded for this site.",
		);
	}
	if (!rentRow || rentRow.status !== "ok") {
		risks.push(
			rentRow?.status === "scenario"
				? vi
					? "Giá thuê đang là giả định kịch bản, chưa xác minh chủ nhà."
					: "Rent is a scenario assumption, unconfirmed with landlord."
				: vi
					? "Chưa có giá thuê thực tế."
					: "No observed rent recorded.",
		);
	}
	if (!trafficRow || trafficRow.status === "not_collected") {
		risks.push(
			vi
				? "Chưa đếm lưu lượng người qua đường có ghi thời lượng."
				: "No timed footfall count recorded.",
		);
	}
	if (capacityRow?.status === "not_collected") {
		risks.push(
			vi
				? "Chưa kiểm tra trần công suất phục vụ so với điểm hòa vốn."
				: "Daily capacity vs break-even not yet checked.",
		);
	}
	const q5: SixQuestionItem = {
		key: "what_risks",
		number: 5,
		question: titles.what_risks,
		answer:
			risks.length > 0
				? risks.join(" · ")
				: vi
					? "Các chỉ báo chính đã có dữ liệu; vẫn cần theo dõi sau khi mở bán."
					: "Core indicators are recorded; continue monitoring post-launch.",
		status:
			siteEvidence && !siteEvidence.canDeclareLeader
				? "blocked"
				: risks.length > 0
					? "partial"
					: "ok",
		targetTab: "fieldwork",
		evidenceRef: siteEvidence
			? { siteId, group: "site_operations", code: "op_rent" }
			: undefined,
	};

	// 6. What must be verified to change decision
	const triggers: VerificationTrigger[] = [];
	if (siteEvidence && !siteEvidence.canDeclareLeader) {
		triggers.push({
			metric: vi ? "Lớp dữ liệu bắt buộc" : "Required map layers",
			threshold: vi ? "Đủ lớp đường và POI" : "Roads and POIs loaded",
			nextAction: vi
				? "Nạp lại dữ liệu nền rồi chạy so sánh."
				: "Reload required layers and re-run comparison.",
			targetTab: "compare",
			evidenceCode: "poi_same_industry",
			evidenceGroup: "competitor_price",
			siteId,
		});
	}
	if (isCustThinSample) {
		triggers.push({
			metric: vi ? "Khảo sát khách hàng hợp lệ" : "Valid customer responses",
			threshold: vi
				? `Bổ sung thêm phản hồi (hiện ${thinProgress ?? "mẫu mỏng"})`
				: `Add more responses (currently ${thinProgress ?? "thin sample"})`,
			nextAction: vi
				? "Thu thập thêm khảo sát khách hàng ẩn danh để đạt ngưỡng mẫu tối thiểu."
				: "Collect additional anonymous customer responses to reach minimum sample.",
			targetTab: "customers",
			evidenceCode: "cust_purpose",
			evidenceGroup: "customer",
			siteId: siteId || undefined,
		});
	} else if (!surveyedSegment) {
		triggers.push({
			metric: vi ? "Khảo sát khách hàng hợp lệ" : "Valid customer responses",
			threshold: vi ? "Đạt ngưỡng mẫu tối thiểu" : "Meet minimum sample count",
			nextAction: vi
				? "Thu thập khảo sát khách hàng ẩn danh tại khu vực."
				: "Collect anonymous customer responses for this area.",
			targetTab: "customers",
			evidenceCode: "cust_purpose",
			evidenceGroup: "customer",
			siteId: siteId || undefined,
		});
	}
	if (!rentRow || rentRow.status !== "ok") {
		triggers.push({
			metric: vi ? "Giá thuê thực tế" : "Confirmed monthly rent",
			threshold: vi
				? "Xác nhận báo giá từ chủ mặt bằng"
				: "Confirmed quote from landlord",
			nextAction: vi
				? "Cập nhật giá thuê và điều kiện hợp đồng tại mục Thực địa."
				: "Record confirmed rent and lease terms in Fieldwork.",
			targetTab: "fieldwork",
			evidenceCode: "op_rent",
			evidenceGroup: "site_operations",
			siteId: siteId || undefined,
		});
	}
	if (obsPrice === null && !observedPriceRangeVnd) {
		triggers.push({
			metric: vi ? "Giá bán quan sát" : "Observed competitor price",
			threshold: vi
				? "Cùng món, cùng cỡ, cùng kênh"
				: "Matching item, size, and channel",
			nextAction: vi
				? "Ghi nhận thực đơn đối thủ đang mở quanh mốc."
				: "Log open competitor menu prices around the pin.",
			targetTab: "fieldwork",
			evidenceCode: "price_observed",
			evidenceGroup: "competitor_price",
			siteId: siteId || undefined,
		});
	}
	if (
		decision.phase === "prioritize_survey" ||
		decision.phase === "verified_sufficient"
	) {
		for (const condition of decision.conditions) {
			if (
				triggers.some(
					(trigger) =>
						trigger.siteId === condition.siteId &&
						trigger.threshold.includes(condition.condition),
				)
			)
				continue;
			triggers.push({
				metric: vi
					? `Điều kiện cho ${condition.label}`
					: `Condition for ${condition.label}`,
				threshold: condition.condition,
				nextAction: vi
					? "Bổ sung và xác minh tại thực địa."
					: "Add and verify in the field.",
				targetTab: "fieldwork",
				evidenceGroup: "site_operations",
				siteId: condition.siteId,
			});
		}
	}
	if (triggers.length === 0) {
		triggers.push({
			metric: vi ? "Điều kiện đổi quyết định" : "Decision switch condition",
			threshold:
				brief?.switchCondition.trim() ||
				(vi
					? "Phát hiện đối thủ mới hoặc giá thuê tăng vượt kịch bản"
					: "New competitor or rent exceeding scenario"),
			nextAction: vi
				? "Rà soát lại thực địa trước khi ký hợp đồng."
				: "Re-verify fieldwork before signing any lease.",
			targetTab: "fieldwork",
			evidenceCode: "op_rent",
			evidenceGroup: "site_operations",
			siteId: siteId || undefined,
		});
	}
	const q6: SixQuestionItem = {
		key: "what_to_verify",
		number: 6,
		question: titles.what_to_verify,
		answer: triggers.map((tr) => `${tr.metric} (${tr.threshold})`).join(" · "),
		status:
			triggers.length > 0 && siteEvidence?.canDeclareLeader !== false
				? "partial"
				: "blocked",
		targetTab: triggers[0]?.targetTab ?? "fieldwork",
		triggers,
	};

	return [q1, q2, q3, q4, q5, q6];
}

export function buildExecutiveSummary(
	source: ExecutiveSummaryInput,
): ExecutiveSummary {
	const input = summaryInput(source);
	const { locale, siteEvidence, exportedAt } = input;
	const vi = locale === "vi";
	const sixQuestions = buildSixQuestions(source);
	const decision = deriveSummaryDecision(input);
	const siteId = siteEvidence?.siteId ?? "";
	const siteName = formatSiteName(siteEvidence);
	const evaluations = input.siteEvaluations ?? [];
	const singleEvaluation = evaluations[0];
	const singleLabel =
		siteName || (singleEvaluation ? evaluationLabel(singleEvaluation) : "");
	const dataDate = pickDataDate(siteEvidence, input.dataDate);
	const dataDateLabel =
		dataDate ?? (vi ? "Chưa có ngày cập nhật" : "No update date");
	const decisionStatus = phaseDecisionStatus(
		decision.phase,
		decision.siteCount,
	);
	const deferBoth =
		decision.phase === "defer_all"
			? resolveDeferBothReason(
					input.siteEvaluations,
					locale,
					input.publicReport,
				)
			: null;
	const missingLayersText = decision.missingLayers.join(", ");
	const conditionSummary = decision.conditions
		.map(
			(condition) =>
				`${condition.label}: ${withoutTrailingPeriod(condition.condition)}`,
		)
		.join(" · ");
	const orderText = (
		decision.surveyOrder.length > 0
			? decision.surveyOrder
			: siteName
				? [siteName]
				: []
	).join(" → ");
	const verifiedParts =
		decision.phase === "verified_sufficient"
			? verifiedDecisionParts(input, decision)
			: null;

	let primaryAction: string;
	switch (decision.phase) {
		case "empty":
			primaryAction = vi
				? "Chưa chọn điểm so sánh. Chọn điểm A hoặc nạp cặp A/B mẫu để bắt đầu."
				: "No comparison sites selected. Choose site A or load the sample A/B pair to start.";
			break;
		case "single": {
			const singleCondition = decision.conditions[0]
				? withoutTrailingPeriod(decision.conditions[0].condition)
				: null;
			primaryAction = vi
				? `Chỉ có điểm ${singleLabel || "A"}: đánh giá riêng${singleCondition ? ` — ${singleCondition}` : ""}. Gợi ý thêm điểm B để so sánh (chưa tuyên bố thắng, chưa xếp hạng đôi).`
				: `Only site ${singleLabel || "A"} selected: evaluate it on its own${singleCondition ? ` — ${singleCondition}` : ""}. Add site B to compare (no winner declared, no two-site ranking yet).`;
			break;
		}
		case "missing_layers":
			primaryAction = vi
				? `Thiếu lớp dữ liệu bắt buộc${missingLayersText ? ` (${missingLayersText})` : ""} — tải hoặc thử lại lớp còn thiếu trước khi xếp hạng; không coi thiếu là 0.`
				: `Missing required layers${missingLayersText ? ` (${missingLayersText})` : ""} — load or retry missing layers before ranking; never treat missing as zero.`;
			break;
		case "invalid_weights":
			primaryAction = vi
				? "Bộ trọng số không hợp lệ — chỉnh ba trọng số không âm, tổng 100% trước khi xếp hạng."
				: "Weights are invalid — set three non-negative weights summing to 100% before ranking.";
			break;
		case "uncomparable":
			primaryAction = vi
				? "Chưa đủ hai điểm hợp lệ để xếp hạng — kiểm tra lớp dữ liệu và đầu vào từng điểm, không coi thiếu là 0."
				: "Fewer than two valid scored sites to rank — check each site's layers and inputs; never treat missing as zero.";
			break;
		case "tie":
			primaryAction = vi
				? "Các điểm đang đồng hạng ở cấu hình hiện tại — đổi trọng số, bán kính hoặc khảo sát thực địa trước khi quyết định."
				: "Sites are tied under the current setup — change weights/radius or field-survey before deciding.";
			break;
		case "defer_all":
			primaryAction =
				deferBoth?.headline ??
				(vi
					? "Hoãn cả hai phương án do điều kiện bắt buộc hoặc công suất chưa đạt. Xếp hạng GIS chỉ là sàng lọc, không phải khuyến nghị thuê."
					: "Defer both options due to unmet constraints or capacity. GIS rank is screening-only, not a lease recommendation.");
			break;
		case "verified_sufficient":
			primaryAction = verifiedParts
				? vi
					? `Đã kiểm chứng đủ theo quy tắc hiện hành. Chọn: ${verifiedParts.selected.join(", ") || "—"}; loại: ${verifiedParts.rejected.join(", ") || "không"}. Lý do chọn/loại theo quy tắc hiện hành; rủi ro: ${verifiedParts.risks} Giả định: ${verifiedParts.assumptions} Bước tiếp theo: ${verifiedParts.nextStep} Điều kiện xem xét lại: ${verifiedParts.reconsider}`
					: `Verified under the current rules. Selected: ${verifiedParts.selected.join(", ") || "—"}; rejected: ${verifiedParts.rejected.join(", ") || "none"}. Reasons follow the current rules. Risks: ${verifiedParts.risks} Assumptions: ${verifiedParts.assumptions} Next step: ${verifiedParts.nextStep} Reconsider when: ${verifiedParts.reconsider}`
				: vi
					? "Đã kiểm chứng đủ theo quy tắc hiện hành."
					: "Verified under the current rules.";
			break;
		case "prioritize_survey":
			primaryAction = conditionSummary
				? vi
					? `Ưu tiên khảo sát thực địa theo thứ tự ${orderText || siteName || "các điểm"} (chưa kết luận thuê). Điều kiện cần bổ sung: ${conditionSummary}.`
					: `Prioritize fieldwork in this order: ${orderText || siteName || "the sites"} (not lease-ready yet). Conditions to add: ${conditionSummary}.`
				: siteName
					? vi
						? `Ưu tiên khảo sát thực địa ${siteName} trước (chưa kết luận thuê).`
						: `Prioritize fieldwork at ${siteName} first (not lease-ready yet).`
					: vi
						? "Chọn mốc địa điểm để ưu tiên khảo sát thực địa (chưa kết luận thuê)."
						: "Select a site pin to prioritize fieldwork (not lease-ready yet).";
			break;
	}

	const topReasons: ExecutiveSummaryReason[] = [];
	if (siteEvidence) {
		const stabilityRow = findRow(siteEvidence, "op_matrix_stability");
		if (stabilityRow) {
			topReasons.push({
				label: vi ? "Độ ổn định GIS" : "GIS stability",
				detail:
					typeof stabilityRow.value === "string"
						? stabilityRow.value
						: stabilityRow.label,
				evidenceRef: {
					siteId,
					group: stabilityRow.group,
					code: stabilityRow.code,
				},
			});
		}
		const sameIndRow = findRow(siteEvidence, "poi_same_industry");
		if (sameIndRow) {
			topReasons.push({
				label: vi ? "Đối thủ cùng ngành" : "Same-industry competitors",
				detail:
					typeof sameIndRow.value === "number"
						? vi
							? `${formatNumber(sameIndRow.value, locale)} điểm ghi nhận trên bản đồ`
							: `${formatNumber(sameIndRow.value, locale)} points recorded on map`
						: (sameIndRow.caveat ?? sameIndRow.label),
				evidenceRef: {
					siteId,
					group: sameIndRow.group,
					code: sameIndRow.code,
				},
			});
		}
	}

	const biggestObstacle =
		decision.phase === "empty"
			? vi
				? "Chưa chọn điểm A hoặc B."
				: "No site A or B selected."
			: (siteEvidence?.topLimitation ??
				(vi
					? "Chưa có dữ liệu khảo sát thực địa và giá thuê xác nhận."
					: "Field survey data and confirmed rent are not yet recorded."));

	const missingDeepLinks: ExecutiveSummaryDeepLink[] = [];
	if (siteEvidence) {
		for (const group of siteEvidence.groups) {
			if (group.missingCount > 0) {
				const firstMissing = group.rows.find(
					(r) => r.status === "not_collected" || r.status === "missing_layer",
				);
				missingDeepLinks.push({
					label: vi
						? `${group.title} (thiếu ${group.missingCount})`
						: `${group.title} (${group.missingCount} missing)`,
					targetTab: tabForGroup(group.key),
					evidenceRef: firstMissing
						? {
								siteId,
								group: group.key,
								code: firstMissing.code,
							}
						: undefined,
				});
			}
		}
	}

	const nextStepTarget =
		decision.phase === "empty" || decision.phase === "single"
			? "compare"
			: decision.phase === "missing_layers"
				? "compare"
				: decision.phase === "verified_sufficient"
					? "fieldwork"
					: (sixQuestions[5]?.targetTab ?? "fieldwork");
	const nextStepLabel =
		decision.phase === "empty"
			? vi
				? "Chọn điểm A hoặc nạp cặp A/B mẫu để bắt đầu."
				: "Choose site A or load the sample A/B pair to start."
			: decision.phase === "single"
				? vi
					? `Thêm điểm B để so sánh${siteEvidence?.nextAction ? `; ${siteEvidence.nextAction}` : "."}`
					: `Add site B to compare${siteEvidence?.nextAction ? `; ${siteEvidence.nextAction}` : "."}`
				: decision.phase === "missing_layers"
					? vi
						? "Tải hoặc thử lại lớp dữ liệu còn thiếu trước khi xếp hạng."
						: "Load or retry missing data layers before ranking."
					: decision.phase === "verified_sufficient" && verifiedParts
						? verifiedParts.nextStep
						: (siteEvidence?.nextAction ??
							(vi
								? "Bổ sung khảo sát khách hàng và giá thuê thực tế."
								: "Add customer survey responses and confirmed rent."));

	return {
		primaryAction,
		decisionStatus,
		canDeclareRentReady: false,
		topReasons: topReasons.slice(0, 2),
		biggestObstacle,
		dataDate,
		dataDateLabel,
		datasetVersion: input.datasetVersion?.trim() || null,
		exportedAt: exportedAt?.trim() || null,
		nextStep: {
			label: nextStepLabel,
			targetTab: nextStepTarget,
		},
		missingDeepLinks,
		sixQuestions,
	};
}

/* --------------------------------------------------------------- component */

export function ExecutiveSummaryCard({
	onInspectEvidence,
	onNavigateTab,
	defaultExpanded = false,
	...input
}: ExecutiveSummaryCardProps) {
	const vi = input.locale === "vi";
	const summary = buildExecutiveSummary(input);

	return (
		<section
			className="rf-exec-summary"
			aria-label={vi ? "Tóm tắt 30 giây" : "30-second executive summary"}
		>
			<div className="rf-exec-summary-head">
				<span className="rf-exec-summary-eyebrow">
					{vi ? "Tóm tắt 30 giây" : "30-second summary"}
				</span>
				<div className="rf-exec-summary-dates">
					<span>
						{vi ? "Ngày dữ liệu" : "Data date"}: {summary.dataDateLabel}
					</span>
					{summary.datasetVersion && (
						<span>
							{vi ? "Phiên bản dữ liệu" : "Data version"}:{" "}
							{summary.datasetVersion}
						</span>
					)}
					{summary.exportedAt ? (
						<span>
							{vi ? "Ngày xuất" : "Export date"}: {summary.exportedAt}
						</span>
					) : null}
				</div>
			</div>

			<p className="rf-exec-summary-action">{summary.primaryAction}</p>

			{summary.topReasons.length > 0 ? (
				<ul className="rf-exec-summary-reasons">
					{summary.topReasons.slice(0, 1).map((reason) => {
						const ref = reason.evidenceRef;
						return (
							<li key={`${reason.label}:${ref?.code ?? ""}`}>
								{ref && onInspectEvidence ? (
									<button
										type="button"
										className="rf-exec-reason-btn"
										onClick={() => onInspectEvidence(ref)}
									>
										<strong>{reason.label}:</strong> {reason.detail}
									</button>
								) : (
									<span>
										<strong>{reason.label}:</strong> {reason.detail}
									</span>
								)}
							</li>
						);
					})}
				</ul>
			) : null}

			<p className="rf-exec-summary-obstacle">
				<strong>{vi ? "Rào cản lớn nhất" : "Biggest obstacle"}:</strong>{" "}
				{summary.biggestObstacle}
			</p>

			<div className="rf-exec-summary-next">
				{onNavigateTab && summary.nextStep.targetTab !== "compare" ? (
					<button
						type="button"
						className="rf-exec-next-btn"
						onClick={() => onNavigateTab(summary.nextStep.targetTab)}
					>
						{vi ? "Bước tiếp theo" : "Next step"}: {summary.nextStep.label}
					</button>
				) : (
					<span>
						<strong>{vi ? "Bước tiếp theo" : "Next step"}:</strong>{" "}
						{summary.nextStep.label}
					</span>
				)}
			</div>

			<details className="rf-exec-six-details" open={defaultExpanded}>
				<summary>
					{vi ? "6 câu hỏi quyết định" : "6 decision questions"}
				</summary>
				{summary.topReasons.slice(1).map((reason) => (
					<p key={reason.label}>
						<strong>{reason.label}:</strong> {reason.detail}
						{reason.evidenceRef && onInspectEvidence && (
							<button
								type="button"
								onClick={() => {
									if (reason.evidenceRef) onInspectEvidence(reason.evidenceRef);
								}}
							>
								{vi ? "Xem căn cứ" : "View evidence"}
							</button>
						)}
					</p>
				))}
				<ol className="rf-exec-six-list">
					{summary.sixQuestions.map((item) => (
						<li
							key={item.key}
							data-question-key={item.key}
							data-question-status={item.status}
						>
							<p>
								<strong>
									{item.number}. {item.question}
								</strong>{" "}
								<span>{item.answer}</span>
							</p>
							{item.detail ? <p>{item.detail}</p> : null}
							{item.triggers && item.triggers.length > 0 ? (
								<ul>
									{item.triggers.map((trigger) => (
										<li key={`${trigger.metric}:${trigger.threshold}`}>
											<strong>{trigger.metric}</strong>: {trigger.threshold} —{" "}
											{trigger.nextAction}
										</li>
									))}
								</ul>
							) : null}
						</li>
					))}
				</ol>

				{summary.missingDeepLinks.length > 0 ? (
					<div className="rf-exec-missing-links">
						<p>
							<strong>
								{vi ? "Mục còn thiếu dữ liệu" : "Missing evidence links"}:
							</strong>
						</p>
						<ul>
							{summary.missingDeepLinks.map((link) => {
								const ref = link.evidenceRef;
								return (
									<li key={link.label}>
										{onNavigateTab ? (
											<button
												type="button"
												onClick={() => onNavigateTab(link.targetTab)}
											>
												{link.label}
											</button>
										) : onInspectEvidence && ref ? (
											<button
												type="button"
												onClick={() => onInspectEvidence(ref)}
											>
												{link.label}
											</button>
										) : (
											<span>{link.label}</span>
										)}
									</li>
								);
							})}
						</ul>
					</div>
				) : null}
			</details>
		</section>
	);
}
