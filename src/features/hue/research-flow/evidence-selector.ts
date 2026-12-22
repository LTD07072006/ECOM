/**
 * Hue Market Research — Canonical evidence selector.
 *
 * Pure module: no React, no DOM, no network calls.
 * Provides one shared calculation for Customers, Compare, Fieldwork,
 * ExecutiveSummaryCard, and PDF report-addon so metrics, dates,
 * slot coverage, source quality, and competitor verification never drift.
 */

import {
	type EvaluationInput,
	type ReconciliationObservationInput,
	type VerificationChecks,
} from "./evaluation";
import {
	buildEvidenceSummary,
	type EvidenceScope,
	type EvidenceSiteCompetitorPriceInput,
	type EvidenceSiteInput,
	type EvidenceSiteOperationsInput,
	type EvidenceSiteTerritoryInput,
	type EvidenceSummary,
} from "./evidence";
import {
	type CheckedCompetitorsSummary,
	type CustomerSurveyRecord,
	type CustomerSurveySummary,
	computeTrafficRatePerHour,
	isFieldVerifiedPriceObservation,
	latestShopQuotes,
	newerObservation,
	priceGroupKey,
	type PriceGroupSummary,
	type PriceObservationRecord,
	type PrimaryObservation,
	type SurveyDayType,
	type SurveyTimeSlot,
	SURVEY_DAY_TYPES,
	SURVEY_TIME_SLOTS,
	summarizeCheckedCompetitors,
	summarizeCustomerSurvey,
	summarizePriceObservations,
	type TrafficCountRecord,
} from "./surveys";
import type { Locale, ResearchBrief } from "./types";

/* ------------------------------------------------------------------- types */

export type SourceQualityLevel = "field" | "remote" | "secondary" | "unknown";

export type PriceVerificationStatus = "verified" | "unverified" | "not_checked";

export type SlotCoverageMissingItem = {
	dayType: SurveyDayType;
	timeSlot: SurveyTimeSlot;
};

export type SlotCoverageSummary = {
	matrix: Record<SurveyDayType, Record<SurveyTimeSlot, number>>;
	coveredCellCount: number;
	totalCells: 6;
	missingSlots: readonly SlotCoverageMissingItem[];
	unknownSlotCount: number;
};

export type TrafficWindowSummary = {
	recordCount: number;
	latestPeopleCount: number | null;
	latestDurationMinutes: number | null;
	latestRatePerHour: number | null;
	latestTimeWindow: string | null;
	latestObservedAt: string | null;
	legacyNullDurationCount: number;
	timeWindows: readonly string[];
};

export type ObservedPriceSummary = {
	priceVnd: number | null;
	minVnd: number | null;
	maxVnd: number | null;
	sampleSize: number;
	observedDate: string | null;
	sourceNote: string | null;
	itemSpec: string | null;
	verificationStatus: PriceVerificationStatus;
};

export type SelectObservationMetricsOptions = {
	minSample: number;
	mapPoiIds?: readonly string[];
	productSpec?: ResearchBrief["productSpec"] | null;
	now?: Date;
	userConflicts?: readonly ReconciliationObservationInput[];
};

export type ObservationMetrics = {
	customerSummary: CustomerSurveySummary;
	individualValidCount: number;
	groupSummaryValidCount: number;
	customerAskedCount: number;
	mixedSummaryAndIndividual: boolean;
	sampleStatus: "empty" | "insufficient_sample" | "ready";
	customerRows: readonly CustomerSurveyRecord[];
	priceRows: readonly PriceObservationRecord[];
	trafficRows: readonly TrafficCountRecord[];
	priceGroups: readonly PriceGroupSummary[];
	matchingPriceRows: readonly PriceObservationRecord[];
	verifiedPriceRows: readonly PriceObservationRecord[];
	priceVerificationStatus: PriceVerificationStatus;
	observedPriceSummary: ObservedPriceSummary;
	checkedCompetitors: CheckedCompetitorsSummary;
	checkedCompetitorsCount: number | null;
	competitorListTotal: number | null;
	discoveredOutsideMapCount: number;
	unverifiedPublicMenuShopCount: number;
	earliestObservedAt: string | null;
	latestObservedAt: string | null;
	latestCustomerObservedAt: string | null;
	recencyDays: number | null;
	slotCoverage: SlotCoverageSummary;
	trafficSummary: TrafficWindowSummary;
	sourceQuality: SourceQualityLevel;
	reconciliationObservations: readonly ReconciliationObservationInput[];
};

export type SelectSiteEvidenceInputParams = {
	siteId: string;
	slotLabel?: string;
	name: string;
	scopeKey?: string;
	observations: readonly PrimaryObservation[];
	minSample: number;
	mapPoiIds?: readonly string[];
	brief?: ResearchBrief | null;
	territory?: EvidenceSiteTerritoryInput;
	competitorPrice?: Partial<EvidenceSiteCompetitorPriceInput>;
	siteOperations?: Partial<EvidenceSiteOperationsInput>;
	now?: Date;
	locale?: Locale;
};

export type SelectResearchEvidenceSummaryParams = {
	locale: Locale;
	scope: EvidenceScope;
	sites: readonly Omit<SelectSiteEvidenceInputParams, "locale">[];
	activeSiteId?: string | null;
	exportedAt?: string | null;
};

export type SelectSiteEvaluationInputParams = SelectSiteEvidenceInputParams & {
	gisScoreRaw: number | null;
	priorityScoreThreshold?: number;
	activeScopeKey?: string;
	priceVnd?: number | null;
	variableCostPerOrderVnd?: number | null;
	fixedCostVndPerMonth?: number | null;
	fixedCostVnd?: number | null;
	otherFixedCostVndMonth?: number | null;
	fixedCostIncludesRent?: boolean;
	openDaysPerMonth?: number | null;
	maxOrdersPerDay?: number | null;
	capacityOrdersPerDay?: number | null;
	confirmedRentVndMonth?: number | null;
	rentVndMonth?: number | null;
	rentConfirmedByUser?: boolean;
	confirmedByUser?: boolean;
	missingRequiredItems?: readonly string[];
	evidence?: EvaluationInput["evidence"];
	verificationChecks?: Partial<VerificationChecks>;
	userConflicts?: readonly ReconciliationObservationInput[];
	conflictCount?: number | null;
	crossChecksCount?: number | null;
};

/* ---------------------------------------------------------- VN date helpers */

export const VN_TIME_ZONE = "Asia/Ho_Chi_Minh";

const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const vnDateFormatter = new Intl.DateTimeFormat("en-US", {
	timeZone: VN_TIME_ZONE,
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
});

function formatDateInVn(date: Date): string {
	const parts = vnDateFormatter.formatToParts(date);
	const year = parts.find((p) => p.type === "year")?.value ?? "";
	const month = parts.find((p) => p.type === "month")?.value ?? "";
	const day = parts.find((p) => p.type === "day")?.value ?? "";
	return `${year}-${month}-${day}`;
}

function isValidCalendarDate(
	year: number,
	month: number,
	day: number,
): boolean {
	if (
		!Number.isInteger(year) ||
		!Number.isInteger(month) ||
		!Number.isInteger(day)
	) {
		return false;
	}
	if (month < 1 || month > 12 || day < 1 || day > 31) return false;
	const check = new Date(Date.UTC(year, month - 1, day));
	return (
		check.getUTCFullYear() === year &&
		check.getUTCMonth() === month - 1 &&
		check.getUTCDate() === day
	);
}

export function toVnDateOnly(raw: string | null | undefined): string | null {
	if (typeof raw !== "string") return null;
	const trimmed = raw.trim();
	if (!trimmed) return null;

	const match = ISO_DATE_ONLY_RE.exec(trimmed);
	if (match) {
		const year = Number(match[1]);
		const month = Number(match[2]);
		const day = Number(match[3]);
		return isValidCalendarDate(year, month, day) ? trimmed : null;
	}

	const parsed = Date.parse(trimmed);
	if (!Number.isFinite(parsed)) return null;
	return formatDateInVn(new Date(parsed));
}

function dateOnlyToUtcMs(isoDate: string): number | null {
	const match = ISO_DATE_ONLY_RE.exec(isoDate);
	if (!match) return null;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	if (!isValidCalendarDate(year, month, day)) return null;
	return Date.UTC(year, month - 1, day);
}

/**
 * Current calendar date (YYYY-MM-DD) in Asia/Ho_Chi_Minh timezone.
 */
export function todayVnIsoDate(now: Date = new Date()): string {
	return formatDateInVn(now);
}

/**
 * Whole calendar days between two dates interpreted in Asia/Ho_Chi_Minh.
 * Returns (toIso - fromIso) in days, or null if either date is invalid.
 */
export function calendarDaysBetweenVn(
	fromIso: string,
	toIso: string,
): number | null {
	const fromDate = toVnDateOnly(fromIso);
	const toDate = toVnDateOnly(toIso);
	if (!fromDate || !toDate) return null;
	const fromMs = dateOnlyToUtcMs(fromDate);
	const toMs = dateOnlyToUtcMs(toDate);
	if (fromMs === null || toMs === null) return null;
	return Math.round((toMs - fromMs) / 86_400_000);
}

/* ----------------------------------------------------------------- helpers */

function normalizeToken(value: string): string {
	return value.trim().toLocaleLowerCase("vi-VN").replace(/\s+/g, " ");
}

function computeMedian(values: readonly number[]): number | null {
	const finite = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
	if (finite.length === 0) return null;
	const mid = Math.floor(finite.length / 2);
	if (finite.length % 2 === 1) return finite[mid] ?? null;
	const left = finite[mid - 1];
	const right = finite[mid];
	return left !== undefined && right !== undefined ? (left + right) / 2 : null;
}

function matchesProductSpec(
	row: PriceObservationRecord,
	spec: ResearchBrief["productSpec"],
): boolean {
	const specItem = normalizeToken(spec.itemName);
	const specSize = normalizeToken(spec.servingSize);
	const specChannel = normalizeToken(spec.channel);
	if (specItem && normalizeToken(row.itemName) !== specItem) return false;
	if (specSize && normalizeToken(row.servingSize) !== specSize) return false;
	if (specChannel === "in_store" || specChannel === "app") {
		if (row.channel !== specChannel) return false;
	}
	return true;
}

function formatItemSpec(
	spec: ResearchBrief["productSpec"] | null | undefined,
): string | null {
	if (!spec) return null;
	const bits = [
		spec.itemName.trim(),
		spec.servingSize.trim(),
		spec.channel.trim(),
	].filter(Boolean);
	return bits.length > 0 ? bits.join(" · ") : null;
}

function buildSlotCoverage(
	customerRows: readonly CustomerSurveyRecord[],
): SlotCoverageSummary {
	const matrix: Record<SurveyDayType, Record<SurveyTimeSlot, number>> = {
		weekday: { morning: 0, midday: 0, evening: 0 },
		weekend: { morning: 0, midday: 0, evening: 0 },
	};
	let unknownSlotCount = 0;

	for (const row of customerRows) {
		if (row.sourceType === "group_summary") continue;
		if (row.validCount <= 0) continue;
		if (!row.dayType || !row.timeSlot) {
			unknownSlotCount += row.validCount;
			continue;
		}
		matrix[row.dayType][row.timeSlot] += row.validCount;
	}

	const missingSlots: SlotCoverageMissingItem[] = [];
	let coveredCellCount = 0;
	for (const dayType of SURVEY_DAY_TYPES) {
		for (const timeSlot of SURVEY_TIME_SLOTS) {
			if (matrix[dayType][timeSlot] > 0) {
				coveredCellCount += 1;
			} else {
				missingSlots.push({ dayType, timeSlot });
			}
		}
	}

	return {
		matrix,
		coveredCellCount,
		totalCells: 6,
		missingSlots,
		unknownSlotCount,
	};
}

function buildTrafficSummary(
	trafficRows: readonly TrafficCountRecord[],
): TrafficWindowSummary {
	if (trafficRows.length === 0) {
		return {
			recordCount: 0,
			latestPeopleCount: null,
			latestDurationMinutes: null,
			latestRatePerHour: null,
			latestTimeWindow: null,
			latestObservedAt: null,
			legacyNullDurationCount: 0,
			timeWindows: [],
		};
	}

	const windows = new Set<string>();
	let legacyNullDurationCount = 0;
	let latest: TrafficCountRecord | null = null;

	for (const row of trafficRows) {
		const win = row.timeWindow.trim();
		if (win) windows.add(win);
		if (row.durationMinutes === null) legacyNullDurationCount += 1;

		if (!latest || newerObservation(row, latest)) {
			latest = row;
		}
	}

	return {
		recordCount: trafficRows.length,
		latestPeopleCount: latest ? latest.peopleCount : null,
		latestDurationMinutes: latest ? latest.durationMinutes : null,
		latestRatePerHour: latest ? computeTrafficRatePerHour(latest) : null,
		latestTimeWindow:
			latest && latest.timeWindow.trim().length > 0
				? latest.timeWindow.trim()
				: null,
		latestObservedAt: latest ? toVnDateOnly(latest.observedAt) : null,
		legacyNullDurationCount,
		timeWindows: [...windows].sort(),
	};
}

function deriveSourceQuality(
	customerRows: readonly CustomerSurveyRecord[],
	priceRows: readonly PriceObservationRecord[],
	trafficRows: readonly TrafficCountRecord[],
): SourceQualityLevel {
	const hasFieldCustomer = customerRows.some(
		(row) => row.sourceType === "field" && row.validCount > 0,
	);
	const hasFieldVerifiedPrice = priceRows.some(isFieldVerifiedPriceObservation);
	const hasFieldTraffic = trafficRows.some(
		(row) =>
			row.sourceType === "field" &&
			row.durationMinutes !== null &&
			row.durationMinutes > 0,
	);
	if (hasFieldCustomer || hasFieldVerifiedPrice || hasFieldTraffic) {
		return "field";
	}

	const hasRemote =
		customerRows.some(
			(row) => row.sourceType === "remote_interview" && row.validCount > 0,
		) ||
		priceRows.some((row) => row.sourceType === "remote_interview") ||
		trafficRows.some((row) => row.sourceType === "remote_interview");
	if (hasRemote) return "remote";

	const hasSecondary =
		customerRows.some((row) => row.sourceType === "group_summary") ||
		priceRows.some((row) => row.sourceType === "public_menu") ||
		trafficRows.some((row) => row.sourceType === "public_menu");
	if (hasSecondary) return "secondary";

	return "unknown";
}

function buildReconciliationObservationsFromRecords(
	priceRows: readonly PriceObservationRecord[],
	trafficRows: readonly TrafficCountRecord[],
	userConflicts: readonly ReconciliationObservationInput[] = [],
): ReconciliationObservationInput[] {
	const items: ReconciliationObservationInput[] = [];

	for (const row of priceRows) {
		const isVerified = isFieldVerifiedPriceObservation(row);
		const mapBasis = row.outsideMapList
			? "Không có trong danh sách bản đồ"
			: row.matchedPoiId
				? `POI bản đồ: ${row.matchedPoiId}`
				: "Chưa ghép POI bản đồ";
		const channelLabel = row.channel === "app" ? "app" : "tại quán";
		const priceLabel = `${new Intl.NumberFormat("vi-VN").format(row.regularPriceVnd)} đ (${row.servingSize}, ${channelLabel})`;
		items.push({
			id: `recon-price-${row.id}`,
			claim: `Giá ${row.shopName.trim()} — ${row.itemName.trim()} (${row.servingSize}, ${channelLabel})`,
			mapBasis,
			fieldObservation: isVerified
				? `${priceLabel} [${row.verificationMethod}]`
				: `${priceLabel} [menu công khai, chưa xác minh thực địa]`,
			observedAt: toVnDateOnly(row.observedAt),
			status: isVerified ? "match" : "unverifiable",
			nextAction: isVerified
				? "Giữ kết quả đối chiếu giá thực địa."
				: "Xác minh trực tiếp tại quán (menu tại chỗ, hóa đơn hoặc ảnh bảng giá).",
		});
	}

	for (const row of trafficRows) {
		const rate = computeTrafficRatePerHour(row);
		const win = row.timeWindow.trim() || "chưa rõ khung giờ";
		const obs =
			row.durationMinutes !== null && rate !== null
				? `${row.peopleCount} lượt / ${row.durationMinutes} phút (${Math.round(rate)} lượt/giờ)`
				: `${row.peopleCount} lượt (thiếu thời lượng phút)`;
		items.push({
			id: `recon-traffic-${row.id}`,
			claim: `Lưu lượng ${win}`,
			mapBasis: "Dữ liệu bản đồ không có lưu lượng thực tế",
			fieldObservation: obs,
			observedAt: toVnDateOnly(row.observedAt),
			status:
				row.durationMinutes !== null && row.durationMinutes > 0
					? "match"
					: "unverifiable",
			nextAction:
				row.durationMinutes !== null && row.durationMinutes > 0
					? "Lưu lượng chỉ tham khảo, không quy đổi thẳng thành đơn hàng."
					: "Đếm lại có ghi rõ số phút quan sát.",
		});
	}

	for (const conflict of userConflicts) {
		items.push({ ...conflict });
	}

	return items;
}

/* ----------------------------------------------------------- main selectors */

/**
 * Single canonical aggregation of primary observations (customers, prices, traffic).
 */
export function selectObservationMetrics(
	observations: readonly PrimaryObservation[],
	options: SelectObservationMetricsOptions,
): ObservationMetrics {
	const customerRows = observations.filter(
		(row): row is CustomerSurveyRecord => row.kind === "customer",
	);
	const priceRows = observations.filter(
		(row): row is PriceObservationRecord => row.kind === "price",
	);
	const trafficRows = observations.filter(
		(row): row is TrafficCountRecord => row.kind === "traffic",
	);

	const customerSummary = summarizeCustomerSurvey(
		observations,
		options.minSample,
	);
	const priceGroups = summarizePriceObservations(observations);
	const checkedCompetitors = summarizeCheckedCompetitors(
		observations,
		options.mapPoiIds,
	);

	const hasMapPoiList = options.mapPoiIds !== undefined;
	const competitorListTotal = hasMapPoiList
		? new Set(
				(options.mapPoiIds ?? [])
					.map((id) => normalizeToken(id))
					.filter((id) => id.length > 0),
			).size
		: null;
	const checkedCompetitorsCount = hasMapPoiList
		? checkedCompetitors.checkedMapShopCount
		: null;

	const matchingPriceRows = options.productSpec
		? priceRows.filter((row) => matchesProductSpec(row, options.productSpec!))
		: priceRows;
	const latestQuotes = latestShopQuotes(matchingPriceRows);
	const comparable = new Set(latestQuotes.map(priceGroupKey)).size <= 1;
	const verifiedPriceRows = (comparable ? latestQuotes : []).filter(
		isFieldVerifiedPriceObservation,
	);

	let priceVerificationStatus: PriceVerificationStatus = "not_checked";
	if (verifiedPriceRows.length > 0) {
		priceVerificationStatus = "verified";
	} else if (matchingPriceRows.length > 0) {
		priceVerificationStatus = "unverified";
	}

	// A partial product description can match several non-comparable sizes or channels.
	const pricePool = !comparable
		? []
		: verifiedPriceRows.length > 0
			? verifiedPriceRows
			: latestQuotes;
	const priceValues = pricePool
		.map((r) => r.regularPriceVnd)
		.filter((v) => Number.isFinite(v) && v > 0);
	const sortedPriceDates = pricePool
		.map((r) => toVnDateOnly(r.observedAt))
		.filter((d): d is string => d !== null)
		.sort();

	const observedPriceSummary: ObservedPriceSummary = {
		priceVnd: computeMedian(priceValues),
		minVnd: priceValues.length > 0 ? Math.min(...priceValues) : null,
		maxVnd: priceValues.length > 0 ? Math.max(...priceValues) : null,
		sampleSize: priceValues.length,
		observedDate:
			sortedPriceDates.length > 0
				? (sortedPriceDates[sortedPriceDates.length - 1] ?? null)
				: null,
		sourceNote:
			priceVerificationStatus === "verified"
				? "Khảo sát giá thực địa đã xác minh"
				: priceVerificationStatus === "unverified"
					? "Menu công khai (chưa xác minh thực địa)"
					: null,
		itemSpec: formatItemSpec(options.productSpec),
		verificationStatus: priceVerificationStatus,
	};

	const allDates = [
		...customerRows.map((r) => toVnDateOnly(r.observedAt)),
		...priceRows.map((r) => toVnDateOnly(r.observedAt)),
		...trafficRows.map((r) => toVnDateOnly(r.observedAt)),
	]
		.filter((d): d is string => d !== null)
		.sort();

	const earliestObservedAt = allDates.length > 0 ? (allDates[0] ?? null) : null;
	const latestObservedAt =
		allDates.length > 0 ? (allDates[allDates.length - 1] ?? null) : null;

	const customerDates = customerRows
		.filter((r) => r.sourceType !== "group_summary" && r.validCount > 0)
		.map((r) => toVnDateOnly(r.observedAt))
		.filter((d): d is string => d !== null)
		.sort();
	const latestCustomerObservedAt =
		customerDates.length > 0
			? (customerDates[customerDates.length - 1] ?? null)
			: null;

	const todayVn = todayVnIsoDate(options.now);
	const recencyDays =
		latestObservedAt !== null
			? calendarDaysBetweenVn(latestObservedAt, todayVn)
			: null;

	const slotCoverage = buildSlotCoverage(customerRows);
	const trafficSummary = buildTrafficSummary(trafficRows);
	const sourceQuality = deriveSourceQuality(
		customerRows,
		priceRows,
		trafficRows,
	);
	const reconciliationObservations = buildReconciliationObservationsFromRecords(
		priceRows,
		trafficRows,
		options.userConflicts,
	);

	return {
		customerSummary,
		individualValidCount: customerSummary.individualValidCount,
		groupSummaryValidCount: customerSummary.groupSummaryValidCount,
		customerAskedCount: customerSummary.individualAskedCount,
		mixedSummaryAndIndividual: customerSummary.mixedSummaryAndIndividual,
		sampleStatus: customerSummary.status,
		customerRows,
		priceRows,
		trafficRows,
		priceGroups,
		matchingPriceRows,
		verifiedPriceRows,
		priceVerificationStatus,
		observedPriceSummary,
		checkedCompetitors,
		checkedCompetitorsCount,
		competitorListTotal,
		discoveredOutsideMapCount: checkedCompetitors.discoveredOutsideMapCount,
		unverifiedPublicMenuShopCount:
			checkedCompetitors.unverifiedPublicMenuShopCount,
		earliestObservedAt,
		latestObservedAt,
		latestCustomerObservedAt,
		recencyDays,
		slotCoverage,
		trafficSummary,
		sourceQuality,
		reconciliationObservations,
	};
}

/**
 * Build a canonical four-pillar EvidenceSiteInput from primary observations
 * and caller-supplied map/scenario inputs.
 */
export function selectSiteEvidenceInput(
	params: SelectSiteEvidenceInputParams,
): EvidenceSiteInput {
	const metrics = selectObservationMetrics(params.observations, {
		minSample: params.minSample,
		mapPoiIds: params.mapPoiIds,
		productSpec: params.brief?.productSpec ?? null,
		now: params.now,
	});
	const cust = metrics.customerSummary;
	const hasCustomerObs = cust.individualValidCount > 0;
	const customerSource = hasCustomerObs
		? metrics.sourceQuality === "field"
			? "Khảo sát thực địa"
			: metrics.sourceQuality === "remote"
				? "Phỏng vấn từ xa"
				: "Khảo sát khách hàng"
		: null;

	const obsPrice = metrics.observedPriceSummary;
	const hasVerifiedPrice = obsPrice.verificationStatus === "verified";

	return {
		siteId: params.siteId,
		slotLabel: params.slotLabel,
		name: params.name,
		scopeKey: params.scopeKey,
		territory: params.territory,
		customer: {
			observed: hasCustomerObs,
			validResponses: hasCustomerObs ? cust.individualValidCount : null,
			sampleStatus: cust.status,
			minSample: cust.minSample,
			observedDate: metrics.latestCustomerObservedAt,
			source: customerSource,
			topPurpose: cust.topPurpose,
			weeklyFrequency: cust.medianFrequency,
			recentSpendVnd: cust.medianSpendVnd,
		},
		competitorPrice: {
			...params.competitorPrice,
			observedPriceVnd:
				params.competitorPrice?.observedPriceVnd ??
				(hasVerifiedPrice ? obsPrice.priceVnd : null),
			observedPriceDate:
				params.competitorPrice?.observedPriceDate ??
				(hasVerifiedPrice ? obsPrice.observedDate : null),
			observedPriceSource:
				params.competitorPrice?.observedPriceSource ??
				(hasVerifiedPrice ? obsPrice.sourceNote : null),
			observedItemSpec:
				params.competitorPrice?.observedItemSpec ?? obsPrice.itemSpec,
			assumedPriceVnd:
				params.competitorPrice?.assumedPriceVnd ??
				params.brief?.productSpec.expectedPriceVnd ??
				null,
			checkedCompetitorsCount:
				params.competitorPrice?.checkedCompetitorsCount ??
				metrics.checkedCompetitorsCount,
			competitorListTotal:
				params.competitorPrice?.competitorListTotal ??
				metrics.competitorListTotal,
			discoveredOutsideMapCount:
				params.competitorPrice?.discoveredOutsideMapCount ??
				(metrics.priceRows.length > 0
					? metrics.discoveredOutsideMapCount
					: null),
		},
		siteOperations: {
			...params.siteOperations,
			trafficCount:
				params.siteOperations?.trafficCount ??
				metrics.trafficSummary.latestPeopleCount,
			trafficDurationMinutes:
				params.siteOperations?.trafficDurationMinutes ??
				metrics.trafficSummary.latestDurationMinutes,
			trafficObservedDate:
				params.siteOperations?.trafficObservedDate ??
				metrics.trafficSummary.latestObservedAt,
		},
	};
}

/**
 * Build a canonical EvidenceSummary across multiple sites using one selector.
 */
export function selectResearchEvidenceSummary(
	params: SelectResearchEvidenceSummaryParams,
): EvidenceSummary {
	const siteInputs = params.sites.map((site) =>
		selectSiteEvidenceInput({ ...site, locale: params.locale }),
	);
	return buildEvidenceSummary({
		locale: params.locale,
		scope: params.scope,
		sites: siteInputs,
		activeSiteId: params.activeSiteId,
		exportedAt: params.exportedAt,
	});
}

/**
 * Build a canonical EvaluationInput from primary observations and site params.
 * Never upgrades sourceQuality from remote to field, and never marks presence
 * or rent as verified without explicit evidence.
 */
export function selectSiteEvaluationInput(
	params: SelectSiteEvaluationInputParams,
): EvaluationInput {
	const metrics = selectObservationMetrics(params.observations, {
		minSample: params.minSample,
		mapPoiIds: params.mapPoiIds,
		productSpec: params.brief?.productSpec ?? null,
		now: params.now,
		userConflicts: params.userConflicts,
	});
	const evidenceSite = selectSiteEvidenceInput(params);
	const hasCustomerRecords = metrics.customerRows.length > 0;

	const derivedPriceCheck: VerificationChecks["price"] =
		metrics.priceVerificationStatus === "verified" ? "verified" : "not_checked";

	return {
		siteId: params.siteId,
		label: params.slotLabel ?? params.name,
		name: params.name,
		gisScoreRaw: params.gisScoreRaw,
		priorityScoreThreshold: params.priorityScoreThreshold,
		activeScopeKey: params.activeScopeKey,
		priceVnd: params.priceVnd,
		variableCostPerOrderVnd: params.variableCostPerOrderVnd,
		fixedCostVndPerMonth: params.fixedCostVndPerMonth,
		fixedCostVnd: params.fixedCostVnd,
		otherFixedCostVndMonth: params.otherFixedCostVndMonth,
		fixedCostIncludesRent: params.fixedCostIncludesRent,
		openDaysPerMonth: params.openDaysPerMonth,
		maxOrdersPerDay: params.maxOrdersPerDay,
		capacityOrdersPerDay: params.capacityOrdersPerDay,
		trafficPeoplePerWindow: metrics.trafficSummary.latestPeopleCount,
		trafficDurationMinutes: metrics.trafficSummary.latestDurationMinutes,
		confirmedRentVndMonth: params.confirmedRentVndMonth,
		rentVndMonth: params.rentVndMonth,
		rentConfirmedByUser: params.rentConfirmedByUser,
		confirmedByUser: params.confirmedByUser,
		surveyed: metrics.individualValidCount > 0,
		missingRequiredItems: params.missingRequiredItems,
		evidence: {
			...params.evidence,
			thinSample:
				params.evidence?.thinSample ??
				metrics.sampleStatus === "insufficient_sample",
		},
		evidenceSite,
		verificationChecks: {
			price: derivedPriceCheck,
			...params.verificationChecks,
		},
		reconciliationObservations: metrics.reconciliationObservations,
		sampleCount: hasCustomerRecords ? metrics.individualValidCount : null,
		slotCoverageCount: metrics.slotCoverage.coveredCellCount,
		recencyDays: metrics.recencyDays,
		sourceQuality: metrics.sourceQuality,
		conflictCount: params.conflictCount,
		crossChecksCount: params.crossChecksCount,
	};
}
