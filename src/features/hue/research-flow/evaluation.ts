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

export type EvaluationInput = {
	siteId: string;
	label?: string;
	name?: string;
	gisScoreRaw: number | null;
	priorityScoreThreshold?: number;
	priceVnd?: number | null;
	productPriceVnd?: number | null;
	variableCostPerOrderVnd?: number | null;
	fixedCostVndPerMonth?: number | null;
	fixedCostVnd?: number | null;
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
};

const STATUS_LABELS: Record<FeasibilityStatus, string> = {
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
	const price = firstNumber(
		input.priceVnd,
		input.productPriceVnd,
		input.evidenceSite?.competitorPrice?.observedPriceVnd,
	);
	const variableCost = firstNumber(input.variableCostPerOrderVnd);
	const fixedCost = firstNumber(input.fixedCostVndPerMonth, input.fixedCostVnd);
	const openDays = firstNumber(input.openDaysPerMonth) ?? 30;
	const contribution =
		finite(price) && finite(variableCost) ? price - variableCost : null;
	const confirmedRent =
		input.rentConfirmedByUser || input.confirmedByUser
			? firstNumber(input.confirmedRentVndMonth, input.rentVndMonth)
			: null;
	const monthlyFixed = firstNumber(fixedCost, confirmedRent);
	const breakEven =
		finite(contribution) &&
		contribution > 0 &&
		finite(monthlyFixed) &&
		monthlyFixed >= 0 &&
		openDays > 0
			? monthlyFixed / contribution / openDays
			: null;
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
	if (evidence.thinSample || input.evidenceSite?.competitorPrice?.thinSample)
		warnings.push("Mẫu mỏng");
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
		evidence.accessSuitable ?? (siteOps?.accessChecked ? true : null);
	const reasonCodes: string[] = [];
	let feasibilityStatus: FeasibilityStatus;
	if (requiredDataMissing) {
		feasibilityStatus = "unranked_missing_data";
		reasonCodes.push("missing_required_data");
	} else if (contribution != null && contribution <= 0) {
		feasibilityStatus = "deferred_constraint";
		reasonCodes.push("nonpositive_contribution");
		missingItems.push("Biên đóng góp phải lớn hơn 0");
	} else if (accessSuitable === false) {
		feasibilityStatus = "deferred_constraint";
		reasonCodes.push("access_constraint");
		missingItems.push("Lối vào không phù hợp");
	} else if (capacity == null || monthlyFixed == null || breakEven == null) {
		feasibilityStatus = "undetermined";
		reasonCodes.push("missing_capacity_or_confirmed_rent");
		if (capacity == null) missingItems.push("Thiếu công suất tối đa đơn/ngày");
		if (monthlyFixed == null)
			missingItems.push("Thiếu tiền thuê/chi phí cố định đã xác nhận");
	} else if (capacity < breakEven) {
		feasibilityStatus = "deferred_capacity";
		reasonCodes.push("capacity_below_break_even");
		if (shortfall)
			missingItems.push(`Thiếu ${shortfall} đơn/ngày so với hòa vốn`);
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
		missingItems.push("Chưa có bằng chứng khảo sát vận hành");
	} else {
		feasibilityStatus = "shortlisted";
		reasonCodes.push("checks_passed");
	}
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
	};
}
