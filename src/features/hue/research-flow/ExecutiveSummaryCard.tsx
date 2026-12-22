"use client";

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

export type ExecutiveSummary = {
	primaryAction: string;
	decisionStatus: "prioritize_survey" | "defer_both" | "blocked_missing_layer";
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
	if (!siteEvaluations || siteEvaluations.length === 0) return null;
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

/* ----------------------------------------------------------- pure builders */

export function buildSixQuestions(
	input: ExecutiveSummaryInput,
): SixQuestionItem[] {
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
	const deferBoth = resolveDeferBothReason(
		siteEvaluations,
		locale,
		input.publicReport,
	);

	const constrained = siteEvaluations?.find(
		(e) =>
			e.siteId === siteId &&
			(e.feasibilityStatus === "deferred_capacity" ||
				e.feasibilityStatus === "deferred_constraint"),
	);
	// 1. Where first & why (separates GIS rank from feasibility; never rent-ready from GIS alone)
	const stabilityRow = findRow(siteEvidence, "op_matrix_stability");
	const hasRequiredLayers = siteEvidence
		? siteEvidence.canDeclareLeader
		: false;
	const q1: SixQuestionItem = deferBoth
		? {
				key: "where_first",
				number: 1,
				question: titles.where_first,
				answer: deferBoth.headline,
				detail: deferBoth.detail,
				status: "blocked",
				targetTab: "fieldwork",
				evidenceRef: siteEvidence
					? {
							siteId,
							group: "site_operations",
							code: "op_capacity",
						}
					: undefined,
			}
		: constrained
			? {
					key: "where_first",
					number: 1,
					question: titles.where_first,
					answer: vi
						? `${siteName}: tạm hoãn theo kịch bản. Chỉ khảo sát để xác minh ràng buộc trước khi xem xét lại.`
						: `${siteName}: defer under this scenario. Survey to verify constraints before reconsidering.`,
					status: "blocked",
					targetTab: "fieldwork",
				}
			: !siteEvidence
				? {
						key: "where_first",
						number: 1,
						question: titles.where_first,
						answer:
							comparisonIncluded === false && topLeaderName
								? vi
									? `Top 5 #1 (${topLeaderName}) chỉ là sàng lọc GIS, chưa đủ điều kiện chốt thuê mặt bằng.`
									: `Top 5 #1 (${topLeaderName}) is GIS screening only, not ready to sign a lease.`
								: vi
									? "Chưa chọn điểm đặt mốc để ưu tiên khảo sát. Điểm GIS chưa đủ để kết luận nên thuê."
									: "No pin selected for survey prioritization. GIS scores alone never confirm lease readiness.",
						status: "missing",
						targetTab: "compare",
					}
				: !hasRequiredLayers
					? {
							key: "where_first",
							number: 1,
							question: titles.where_first,
							answer: vi
								? `${siteName}: chưa đủ lớp dữ liệu bắt buộc để xếp hạng hoặc chọn đi khảo sát trước.`
								: `${siteName}: missing required map layers to rank or prioritize fieldwork.`,
							detail: siteEvidence.topLimitation,
							status: "blocked",
							targetTab: "compare",
							evidenceRef: {
								siteId,
								group: "site_operations",
								code: "op_matrix_stability",
							},
						}
					: {
							key: "where_first",
							number: 1,
							question: titles.where_first,
							answer: vi
								? `Ưu tiên khảo sát thực địa ${siteName} trước — chỉ là sàng lọc GIS, chưa đủ điều kiện chốt thuê mặt bằng.`
								: `Prioritize fieldwork at ${siteName} first — GIS screening only, not ready to sign a lease.`,
							detail:
								typeof stabilityRow?.value === "string"
									? stabilityRow.value
									: siteEvidence.headline,
							status: "partial",
							targetTab: "compare",
							evidenceRef: {
								siteId,
								group: "site_operations",
								code: "op_matrix_stability",
							},
						};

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
	const expectedPrice = brief?.productSpec.expectedPriceVnd ?? null;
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
	input: ExecutiveSummaryInput,
): ExecutiveSummary {
	const { locale, brief, siteEvidence, exportedAt } = input;
	const vi = locale === "vi";
	const sixQuestions = buildSixQuestions(input);
	const siteId = siteEvidence?.siteId ?? "";
	const siteName = formatSiteName(siteEvidence);
	const dataDate = pickDataDate(siteEvidence, input.dataDate);
	const dataDateLabel =
		dataDate ?? (vi ? "Chưa có ngày cập nhật" : "No update date");

	let decisionStatus: ExecutiveSummary["decisionStatus"];
	let primaryAction: string;
	const deferBoth = resolveDeferBothReason(input.siteEvaluations, locale);
	if (deferBoth) {
		decisionStatus = "defer_both";
		primaryAction = deferBoth.headline;
	} else if (siteEvidence && !siteEvidence.canDeclareLeader) {
		decisionStatus = "blocked_missing_layer";
		primaryAction = vi
			? `Chưa đủ dữ liệu bắt buộc cho ${siteName} — nạp đủ lớp trước khi ưu tiên khảo sát.`
			: `Missing required layers for ${siteName} — load layers before prioritizing fieldwork.`;
	} else if (brief?.decision === "defer_both") {
		decisionStatus = "defer_both";
		primaryAction = vi
			? "Tạm hoãn cả hai phương án và bổ sung dữ liệu thực địa trước khi quyết định."
			: "Defer both options and gather field evidence before deciding.";
	} else {
		decisionStatus = "prioritize_survey";
		primaryAction = siteName
			? vi
				? `Ưu tiên khảo sát thực địa ${siteName} trước (chưa kết luận thuê).`
				: `Prioritize fieldwork at ${siteName} first (not lease-ready yet).`
			: vi
				? "Chọn mốc địa điểm để ưu tiên khảo sát thực địa (chưa kết luận thuê)."
				: "Select a site pin to prioritize fieldwork (not lease-ready yet).";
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
		siteEvidence?.topLimitation ??
		(vi
			? "Chưa có dữ liệu khảo sát thực địa và giá thuê xác nhận."
			: "Field survey data and confirmed rent are not yet recorded.");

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
		decisionStatus === "blocked_missing_layer"
			? "compare"
			: (sixQuestions[5]?.targetTab ?? "fieldwork");
	const nextStepLabel =
		siteEvidence?.nextAction ??
		(vi
			? "Bổ sung khảo sát khách hàng và giá thuê thực tế."
			: "Add customer survey responses and confirmed rent.");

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
					{summary.topReasons.map((reason) => {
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
				{onNavigateTab ? (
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
