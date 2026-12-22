import { orderThresholds } from "../compare-finance";
import type { EvidenceSiteInput } from "./evidence";

export type FeasibilityStatus =
	| "unranked_missing_data"
	| "priority_survey"
	| "deferred_capacity"
	| "deferred_constraint"
	| "shortlisted"
	| "undetermined";

export type EvaluationEvidence = {
	thinSample?: boolean;
	unverified?: boolean;
	surveyed?: boolean;
	crossesHuongRiver?: boolean;
	crossesRiver?: boolean;
	dataLocalOnly?: boolean;
	accessSuitable?: boolean;
	missingRequiredLayers?: readonly string[];
};

export type VerificationStatus =
	| "verified"
	| "conflict"
	| "not_checked"
	| "not_applicable";

export type VerificationChecks = {
	presence: VerificationStatus;
	price: VerificationStatus;
	rent: VerificationStatus;
	access: VerificationStatus;
	legal: VerificationStatus;
};

export type ReconciliationStatus = "match" | "conflict" | "unverifiable";

export type ReconciliationObservationInput = {
	id: string;
	claim: string;
	mapBasis: string;
	fieldObservation: string;
	observedAt: string | null;
	status: ReconciliationStatus;
	nextAction?: string;
	closedShop?: boolean;
};

export type ReconciliationRow = {
	id: string;
	claim: string;
	mapBasis: string;
	fieldObservation: string;
	observedAt: string | null;
	status: ReconciliationStatus;
	nextAction: string;
};

export type EvidenceQualityTier =
	| "insufficient"
	| "preliminary"
	| "moderate"
	| "solid";

export type EvidenceQualityCriterionKey =
	| "source"
	| "recency"
	| "validSample"
	| "slotCoverage"
	| "conflicts"
	| "crossChecks";

export type EvidenceQualityCriterion = {
	key: EvidenceQualityCriterionKey;
	labelVi: string;
	labelEn: string;
	status: "met" | "partial" | "missing";
	detail: string;
};

export type EvidenceQualityAssessment = {
	tier: EvidenceQualityTier;
	labelVi: string;
	labelEn: string;
	criteria: EvidenceQualityCriterion[];
	conventionNote: string;
};

export const EVIDENCE_QUALITY_CONVENTION_NOTE =
	"Quy ước phân tích của nhóm — không phải % độ tin cậy hay p-value";

export type EvaluationInput = {
	siteId: string;
	label?: string;
	name?: string;
	gisScoreRaw: number | null;
	priorityScoreThreshold?: number;
	demandOrdersPerMonth?: number | null;
	invalidScenario?: boolean;
	priceVnd?: number | null;
	productPriceVnd?: number | null;
	variableCostPerOrderVnd?: number | null;
	fixedCostVndPerMonth?: number | null;
	fixedCostVnd?: number | null;
	otherFixedCostVndMonth?: number | null;
	fixedCostIncludesRent?: boolean;
	openDaysPerMonth?: number | null;
	maxOrdersPerDay?: number | null;
	capacityOrdersPerDay?: number | null;
	trafficPeoplePerWindow?: number | null;
	trafficDurationMinutes?: number | null;
	confirmedRentVndMonth?: number | null;
	rentVndMonth?: number | null;
	rentConfirmedByUser?: boolean;
	confirmedByUser?: boolean;
	surveyed?: boolean;
	missingRequiredItems?: readonly string[];
	evidence?: EvaluationEvidence;
	/** Optional A1-A4 record; it is read by siteId only and never by slot label. */
	evidenceSite?: EvidenceSiteInput | null;
	activeScopeKey?: string;
	verificationChecks?: Partial<VerificationChecks>;
	reconciliationObservations?: readonly ReconciliationObservationInput[];
	sampleCount?: number | null;
	slotCoverageCount?: number | null;
	recencyDays?: number | null;
	sourceQuality?: "field" | "remote" | "secondary" | "unknown";
	conflictCount?: number | null;
	crossChecksCount?: number | null;
};

export type EvaluationAxes = {
	gisScreening: {
		scoreRaw: number | null;
		note: string;
	};
	evidenceQuality: EvidenceQualityAssessment;
	feasibility: {
		status: FeasibilityStatus;
		statusLabel: string;
		breakEvenOrdersPerDay: number | null;
		capacityOrdersPerDay: number | null;
		shortfallOrdersPerDay: number | null;
		limitingReasons: string[];
	};
};

export type EvaluationResult = {
	siteId: string;
	label: string | null;
	gisScoreRaw: number | null;
	feasibilityStatus: FeasibilityStatus;
	statusLabel: string;
	missingItems: string[];
	reasonCodes: string[];
	warnings: string[];
	contributionPerOrderVnd: number | null;
	breakEvenOrdersPerDay: number | null;
	capacityOrdersPerDay: number | null;
	shortfallOrdersPerDay: number | null;
	usedConfirmedRentVndMonth: number | null;
	usedTotalFixedCostVndMonth: number | null;
	usedOpenDaysPerMonth: number | null;
	verificationChecks: VerificationChecks;
	reconciliationRows: ReconciliationRow[];
	evidenceQuality: EvidenceQualityAssessment;
	axes: EvaluationAxes;
};

export const STATUS_LABELS: Record<FeasibilityStatus, string> = {
	unranked_missing_data: "Thiếu dữ liệu bắt buộc",
	priority_survey: "Ưu tiên khảo sát",
	deferred_capacity: "Tạm loại theo kịch bản công suất",
	deferred_constraint: "Tạm hoãn do điều kiện bắt buộc",
	shortlisted: "Giữ trong danh sách rút gọn",
	undetermined: "Chưa đánh giá được",
};

function finite(value: number | null | undefined): value is number {
	return value != null && Number.isFinite(value);
}

function firstNumber(
	...values: Array<number | null | undefined>
): number | null {
	return values.find(finite) ?? null;
}

function unique(values: readonly string[]): string[] {
	return [...new Set(values.filter((value) => value.trim().length > 0))];
}

const EVIDENCE_TIER_LABELS: Record<
	EvidenceQualityTier,
	{ vi: string; en: string }
> = {
	insufficient: { vi: "Chưa đủ bằng chứng", en: "Insufficient evidence" },
	preliminary: { vi: "Bằng chứng sơ bộ", en: "Preliminary evidence" },
	moderate: { vi: "Bằng chứng trung bình", en: "Moderate evidence" },
	solid: { vi: "Bằng chứng khá vững", en: "Solid evidence" },
};

function parseTimestamp(value: string | null): number {
	if (!value) return Number.NEGATIVE_INFINITY;
	const parsed = Date.parse(value);
	return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
}

/**
 * Reconciles field observations against map claims without mutating the source.
 * When multiple observations share the same claim, the newest timestamp supersedes older ones.
 */
export function buildVerificationReconciliation(
	observations: readonly ReconciliationObservationInput[],
): ReconciliationRow[] {
	const latestByClaim = new Map<string, ReconciliationObservationInput>();
	for (const obs of observations) {
		const key = obs.claim.trim().toLowerCase();
		if (!key) continue;
		const existing = latestByClaim.get(key);
		if (!existing) {
			latestByClaim.set(key, obs);
			continue;
		}
		const obsTime = parseTimestamp(obs.observedAt);
		const existingTime = parseTimestamp(existing.observedAt);
		if (obsTime > existingTime) {
			latestByClaim.set(key, obs);
		}
	}
	return [...latestByClaim.values()].map((obs) => {
		const isClosedConflict = obs.closedShop === true;
		const status: ReconciliationStatus = isClosedConflict
			? "conflict"
			: obs.status;
		const defaultAction =
			status === "conflict"
				? isClosedConflict
					? "Ghi nhận quán đã đóng cửa; giữ nguyên nguồn bản đồ và loại khỏi đối chiếu giá/đối thủ hiện hành."
					: "Xác minh lại tại hiện trường và giữ cả hai nguồn trong báo cáo."
				: status === "unverifiable"
					? "Bổ sung bằng chứng hoặc ảnh chụp ngày quan sát."
					: "Giữ kết quả đối chiếu.";
		return {
			id: obs.id,
			claim: obs.claim,
			mapBasis: obs.mapBasis,
			fieldObservation: obs.fieldObservation,
			observedAt: obs.observedAt,
			status,
			nextAction: obs.nextAction?.trim() || defaultAction,
		};
	});
}

function assessEvidenceQuality(params: {
	sourceQuality: EvaluationInput["sourceQuality"];
	recencyDays: number | null;
	sampleCount: number | null;
	slotCoverageCount: number | null;
	conflictCount: number;
	crossChecksCount: number;
	thinSample: boolean;
}): EvidenceQualityAssessment {
	const {
		sourceQuality,
		recencyDays,
		sampleCount,
		slotCoverageCount,
		conflictCount,
		crossChecksCount,
		thinSample,
	} = params;

	const sourceStatus: EvidenceQualityCriterion["status"] =
		sourceQuality === "field"
			? "met"
			: sourceQuality === "remote" || sourceQuality === "secondary"
				? "partial"
				: "missing";
	const recencyStatus: EvidenceQualityCriterion["status"] =
		recencyDays == null
			? "missing"
			: recencyDays <= 30
				? "met"
				: recencyDays <= 90
					? "partial"
					: "missing";
	const sampleStatus: EvidenceQualityCriterion["status"] =
		sampleCount == null
			? "missing"
			: !thinSample && sampleCount >= 30
				? "met"
				: sampleCount > 0
					? "partial"
					: "missing";
	const slotStatus: EvidenceQualityCriterion["status"] =
		slotCoverageCount == null
			? "missing"
			: slotCoverageCount >= 3
				? "met"
				: slotCoverageCount >= 1
					? "partial"
					: "missing";
	const conflictStatus: EvidenceQualityCriterion["status"] =
		conflictCount === 0 ? "met" : conflictCount === 1 ? "partial" : "missing";
	const crossCheckStatus: EvidenceQualityCriterion["status"] =
		crossChecksCount >= 3
			? "met"
			: crossChecksCount >= 1
				? "partial"
				: "missing";

	const criteria: EvidenceQualityCriterion[] = [
		{
			key: "source",
			labelVi: "Nguồn dữ liệu",
			labelEn: "Data source",
			status: sourceStatus,
			detail:
				sourceQuality === "field"
					? "Khảo sát hiện trường"
					: sourceQuality === "remote"
						? "Phỏng vấn/menu từ xa"
						: sourceQuality === "secondary"
							? "Nguồn thứ cấp"
							: "Chưa rõ nguồn",
		},
		{
			key: "recency",
			labelVi: "Độ mới",
			labelEn: "Recency",
			status: recencyStatus,
			detail:
				recencyDays == null
					? "Chưa ghi ngày quan sát"
					: `${recencyDays} ngày trước`,
		},
		{
			key: "validSample",
			labelVi: "Cỡ mẫu hợp lệ",
			labelEn: "Valid sample",
			status: sampleStatus,
			detail:
				sampleCount == null
					? "Chưa có cỡ mẫu"
					: `${sampleCount} quan sát${thinSample ? " (mẫu mỏng)" : ""}`,
		},
		{
			key: "slotCoverage",
			labelVi: "Phủ khung giờ",
			labelEn: "Time-slot coverage",
			status: slotStatus,
			detail:
				slotCoverageCount == null
					? "Chưa ghi khung giờ"
					: `${slotCoverageCount} khung giờ`,
		},
		{
			key: "conflicts",
			labelVi: "Xung đột dữ liệu",
			labelEn: "Conflicts",
			status: conflictStatus,
			detail: `${conflictCount} mục mâu thuẫn`,
		},
		{
			key: "crossChecks",
			labelVi: "Hạng mục đã kiểm chéo",
			labelEn: "Cross-checks",
			status: crossCheckStatus,
			detail: `${crossChecksCount}/4 hạng mục đã xác minh`,
		},
	];

	const metCount = criteria.filter((c) => c.status === "met").length;
	const partialCount = criteria.filter((c) => c.status === "partial").length;
	const tier: EvidenceQualityTier =
		metCount >= 5 && conflictCount === 0 && !thinSample
			? "solid"
			: metCount >= 3
				? "moderate"
				: metCount + partialCount >= 2
					? "preliminary"
					: "insufficient";

	return {
		tier,
		labelVi: EVIDENCE_TIER_LABELS[tier].vi,
		labelEn: EVIDENCE_TIER_LABELS[tier].en,
		criteria,
		conventionNote: EVIDENCE_QUALITY_CONVENTION_NOTE,
	};
}

export function evaluateCandidate(input: EvaluationInput): EvaluationResult {
	const missingItems = [...(input.missingRequiredItems ?? [])];
	const siteOps = input.evidenceSite?.siteOperations;
	if (
		input.activeScopeKey &&
		input.evidenceSite?.scopeKey &&
		input.evidenceSite.scopeKey !== input.activeScopeKey
	)
		missingItems.push("Phiếu cũ không khớp ngành/phạm vi hiện tại");
	const evidence = input.evidence ?? {};
	const missingLayers = [
		...(evidence.missingRequiredLayers ?? []),
		...(siteOps?.missingRequiredLayers ?? []),
	];
	missingItems.push(...missingLayers.map((layer) => `Lớp bắt buộc: ${layer}`));
	const price = firstNumber(input.priceVnd, input.productPriceVnd);
	const variableCost = firstNumber(input.variableCostPerOrderVnd);
	const fixedCost = firstNumber(input.fixedCostVndPerMonth, input.fixedCostVnd);
	const otherFixedCost = firstNumber(input.otherFixedCostVndMonth);
	// Do NOT silently default explicit missing/null openDaysPerMonth to 30.
	const openDays =
		finite(input.openDaysPerMonth) &&
		Number.isInteger(input.openDaysPerMonth) &&
		input.openDaysPerMonth > 0 &&
		input.openDaysPerMonth <= 31
			? input.openDaysPerMonth
			: null;
	const contribution =
		finite(price) && finite(variableCost) ? price - variableCost : null;
	const rentConfirmed = Boolean(
		input.rentConfirmedByUser || input.confirmedByUser,
	);
	const confirmedRent = rentConfirmed
		? firstNumber(input.confirmedRentVndMonth, input.rentVndMonth)
		: null;
	const unconfirmedRentInFixed =
		finite(fixedCost) &&
		!rentConfirmed &&
		input.fixedCostIncludesRent !== false &&
		!finite(otherFixedCost);
	let monthlyFixed: number | null = null;
	if (finite(fixedCost)) {
		monthlyFixed =
			input.fixedCostIncludesRent === false && finite(confirmedRent)
				? fixedCost + confirmedRent
				: fixedCost;
	} else if (finite(confirmedRent) && finite(otherFixedCost)) {
		monthlyFixed = confirmedRent + otherFixedCost;
	} else if (finite(confirmedRent)) {
		monthlyFixed = confirmedRent;
	}
	const invalidScenario =
		input.invalidScenario ||
		[
			input.demandOrdersPerMonth,
			input.maxOrdersPerDay,
			input.capacityOrdersPerDay,
			price,
			variableCost,
			monthlyFixed,
		].some((v) => v != null && (!Number.isFinite(v) || v < 0));
	const thresholds = invalidScenario
		? null
		: orderThresholds(monthlyFixed, contribution, openDays);
	const breakEven = thresholds?.day ?? null;
	const demandShort =
		thresholds != null &&
		input.demandOrdersPerMonth != null &&
		input.demandOrdersPerMonth < thresholds.month;
	const capacity = firstNumber(
		input.maxOrdersPerDay,
		input.capacityOrdersPerDay,
		siteOps?.maxOrdersPerDay,
	);
	const shortfall =
		finite(breakEven) && finite(capacity)
			? Math.max(0, Math.ceil(breakEven - capacity))
			: null;
	const warnings: string[] = [];
	const thinSample = Boolean(
		evidence.thinSample || input.evidenceSite?.competitorPrice?.thinSample,
	);
	if (thinSample) warnings.push("Mẫu mỏng");
	if (
		evidence.unverified ||
		(input.evidenceSite?.competitorPrice?.verifiedLegalCount ?? null) === 0
	)
		warnings.push("Chưa xác minh");
	if (evidence.crossesHuongRiver || evidence.crossesRiver)
		warnings.push("Cắt qua sông Hương");
	if (evidence.dataLocalOnly)
		warnings.push("Dữ liệu chỉ lưu trên máy người dùng");
	const requiredDataMissing =
		input.gisScoreRaw == null || missingItems.length > 0;
	const gisScore = input.gisScoreRaw;
	const accessSuitable =
		evidence.accessSuitable ??
		(input.verificationChecks?.access === "conflict"
			? false
			: input.verificationChecks?.access === "verified" ||
					siteOps?.accessChecked
				? true
				: null);
	const reasonCodes: string[] = [];
	const limitingReasons: string[] = [];
	let feasibilityStatus: FeasibilityStatus;
	if (requiredDataMissing) {
		feasibilityStatus = "unranked_missing_data";
		reasonCodes.push("missing_required_data");
		limitingReasons.push("missing_required_data");
	} else if (invalidScenario) {
		feasibilityStatus = "undetermined";
		reasonCodes.push("invalid_scenario");
		limitingReasons.push("invalid_scenario");
		missingItems.push("Kiểm tra lại các đầu vào tài chính");
	} else if (contribution != null && contribution <= 0) {
		feasibilityStatus = "deferred_constraint";
		reasonCodes.push("nonpositive_contribution");
		limitingReasons.push("nonpositive_contribution");
		missingItems.push("Biên đóng góp phải lớn hơn 0");
	} else if (accessSuitable === false) {
		feasibilityStatus = "deferred_constraint";
		reasonCodes.push("access_constraint");
		limitingReasons.push("access");
		missingItems.push("Lối vào không phù hợp");
	} else if (
		capacity == null ||
		monthlyFixed == null ||
		openDays == null ||
		breakEven == null
	) {
		feasibilityStatus = "undetermined";
		reasonCodes.push("missing_capacity_or_confirmed_rent");
		if (capacity == null) {
			missingItems.push("Thiếu công suất tối đa đơn/ngày");
			limitingReasons.push("capacity_unknown");
		}
		if (monthlyFixed == null) {
			missingItems.push("Thiếu tiền thuê/chi phí cố định đã xác nhận");
			limitingReasons.push("rent_unconfirmed");
		}
		if (openDays == null) {
			missingItems.push("Thiếu số ngày mở cửa mỗi tháng");
			limitingReasons.push("open_days_missing");
		}
	} else if (capacity < breakEven) {
		feasibilityStatus = "deferred_capacity";
		reasonCodes.push("capacity_below_break_even");
		limitingReasons.push("capacity");
		if (shortfall)
			missingItems.push(`Thiếu ${shortfall} đơn/ngày so với hòa vốn`);
	} else if (demandShort) {
		feasibilityStatus = "deferred_constraint";
	} else if (
		input.demandOrdersPerMonth !== undefined &&
		(input.demandOrdersPerMonth === null ||
			!rentConfirmed ||
			accessSuitable !== true ||
			(input.sampleCount ?? 0) < 5 ||
			Object.values(input.verificationChecks ?? {}).includes("conflict"))
	) {
		feasibilityStatus = "priority_survey";
		reasonCodes.push("operational_evidence_missing");
		limitingReasons.push("demand_unverified");
		missingItems.push(
			input.demandOrdersPerMonth === null
				? "Chưa đối chiếu nhu cầu cùng kịch bản"
				: "Cần xác minh mẫu khách, giá thuê, lối vào và các mâu thuẫn",
		);
	} else if (
		gisScore != null &&
		gisScore >= (input.priorityScoreThreshold ?? 70) &&
		!(
			input.surveyed ||
			evidence.surveyed ||
			input.evidenceSite?.customer?.observed
		)
	) {
		feasibilityStatus = "priority_survey";
		reasonCodes.push("operational_evidence_missing");
		limitingReasons.push("demand_unverified");
		missingItems.push("Chưa có bằng chứng khảo sát vận hành");
	} else {
		feasibilityStatus = "shortlisted";
		reasonCodes.push("checks_passed");
	}
	if (demandShort) {
		reasonCodes.push("demand_below_break_even");
		limitingReasons.push("demand");
		missingItems.push("Nhu cầu dự kiến thấp hơn ngưỡng hòa vốn tháng");
	}
	if (accessSuitable === null) {
		limitingReasons.push("access_unchecked");
	}
	if (unconfirmedRentInFixed) {
		limitingReasons.push("rent_unconfirmed");
	}

	const verificationChecks: VerificationChecks = {
		// Demand responses and scenario inputs do not verify a site or its prices.
		presence: input.verificationChecks?.presence ?? "not_checked",
		price: input.verificationChecks?.price ?? "not_checked",
		rent:
			input.verificationChecks?.rent ??
			(confirmedRent != null ? "verified" : "not_checked"),
		access:
			input.verificationChecks?.access ??
			(accessSuitable === null
				? "not_checked"
				: accessSuitable
					? "verified"
					: "conflict"),
		legal: input.verificationChecks?.legal ?? "not_checked",
	};

	const reconciliationRows = buildVerificationReconciliation(
		input.reconciliationObservations ?? [],
	);
	const conflictCount =
		input.conflictCount ??
		reconciliationRows.filter((r) => r.status === "conflict").length +
			Object.values(verificationChecks).filter((s) => s === "conflict").length;
	const crossChecksCount =
		input.crossChecksCount ??
		Object.values(verificationChecks).filter((s) => s === "verified").length;
	const inferredSource =
		input.sourceQuality ??
		(input.surveyed || evidence.surveyed ? "field" : "unknown");
	const evidenceQuality = assessEvidenceQuality({
		sourceQuality: inferredSource,
		recencyDays: input.recencyDays ?? null,
		sampleCount: input.sampleCount ?? null,
		slotCoverageCount: input.slotCoverageCount ?? null,
		conflictCount,
		crossChecksCount,
		thinSample,
	});

	const axes: EvaluationAxes = {
		gisScreening: {
			scoreRaw: input.gisScoreRaw,
			note: "Điểm sàng lọc GIS thô — không phải xác suất thành công.",
		},
		evidenceQuality,
		feasibility: {
			status: feasibilityStatus,
			statusLabel: STATUS_LABELS[feasibilityStatus],
			breakEvenOrdersPerDay: breakEven,
			capacityOrdersPerDay: capacity,
			shortfallOrdersPerDay: shortfall,
			limitingReasons: unique(limitingReasons),
		},
	};

	return {
		siteId: input.siteId,
		label: input.label ?? input.name ?? input.evidenceSite?.slotLabel ?? null,
		gisScoreRaw: input.gisScoreRaw,
		feasibilityStatus,
		statusLabel: STATUS_LABELS[feasibilityStatus],
		missingItems: unique(missingItems),
		reasonCodes: unique(reasonCodes),
		warnings: unique(warnings),
		contributionPerOrderVnd: contribution,
		breakEvenOrdersPerDay: breakEven,
		capacityOrdersPerDay: capacity,
		shortfallOrdersPerDay: shortfall,
		usedConfirmedRentVndMonth: confirmedRent,
		usedTotalFixedCostVndMonth: monthlyFixed,
		usedOpenDaysPerMonth: openDays,
		verificationChecks,
		reconciliationRows,
		evidenceQuality,
		axes,
	};
}
