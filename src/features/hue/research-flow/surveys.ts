/**
 * Hue Market Research — Phase A3 (03): Primary field & survey collection.
 *
 * Pure module: no React, no DOM, no network calls.
 * Keeps three observation types strictly independent:
 * 1. Customer survey responses (no PII: no name, phone, email, personal GPS).
 * 2. Competitor price observations (grouped by item + serving size + channel;
 *    never counted as customer survey respondents).
 * 3. Foot-traffic counts (durationMinutes > 0 required for new entries; legacy
 *    records missing durationMinutes stay null — never coerced to 15 minutes;
 *    footfall is never treated as orders).
 */

import {
	compareObservationOrder,
	isValidHueObservedAt,
	parseHueObservedAt,
	parseHueTimeWindow,
} from "./date-time";
import type { Locale } from "./types";

/* ------------------------------------------------------------------- types */

export type ObservationSourceType =
	| "field"
	| "remote_interview"
	| "public_menu"
	| "group_summary";

export type PurchaseChannel = "in_store" | "app";

export type PriceTradeoffChoice = "near_35k" | "walk_25k" | "neither";

export type SurveyDayType = "weekday" | "weekend";

export type SurveyTimeSlot = "morning" | "midday" | "evening";

export type PriceVerificationMethod =
	| "on_site_menu"
	| "receipt"
	| "public_menu"
	| "photo_board";

export type CustomerSegment =
	| "local_resident"
	| "student"
	| "office_worker"
	| "domestic_tourist"
	| "international_tourist";

export type CompetitorOperatingStatus =
	| "open"
	| "temporarily_closed"
	| "permanently_closed";

export type CompetitorPriceTier = "budget" | "mid" | "specialty" | "premium";

export type CompetitorRatingPlatform =
	| "google_maps"
	| "foody"
	| "shopee_food"
	| "tripadvisor"
	| "booking"
	| "other";

export type BaseObservation = {
	id: string;
	researchId: string;
	siteId: string;
	observedAt: string;
	sourceType: ObservationSourceType;
	consentSaved: boolean;
};

/** Zero PII fields by design: no name, phone, email, or personal GPS. */
export type CustomerSurveyRecord = BaseObservation & {
	kind: "customer";
	purpose: string;
	weeklyFrequency: number | null;
	recentSpendVnd: number | null;
	channel: PurchaseChannel | null;
	tradeoffChoice: PriceTradeoffChoice | null;
	tradeoffReason?: string | null;
	validCount: number;
	askedCount: number;
	samplingMethod: string;
	/** Optional pre-aggregated median on group_summary rows only. */
	summaryMedianSpendVnd?: number | null;
	/** Sample plan metadata. */
	dayType?: SurveyDayType | null;
	timeSlot?: SurveyTimeSlot | null;
	/** Strictly separate from recentSpendVnd and hypothetical tradeoffChoice. */
	willingnessToPayVnd?: number | null;
	/** Anonymous qualitative note — ZERO PII (no name/phone/email/GPS). */
	interviewSummaryNote?: string | null;
	/** Optional P1 structured fields (backward-compatible). */
	customerSegment?: CustomerSegment | null;
	themeTags?: string[];
	incumbentNps?: number | null;
	psmTooCheapVnd?: number | null;
	psmBargainVnd?: number | null;
	psmExpensiveVnd?: number | null;
	psmTooExpensiveVnd?: number | null;
};

/** Price observation — NEVER counted as customer respondents. */
export type PriceObservationRecord = BaseObservation & {
	kind: "price";
	shopName: string;
	itemName: string;
	servingSize: string;
	channel: PurchaseChannel;
	regularPriceVnd: number;
	promoPriceVnd?: number | null;
	promoCondition?: string | null;
	sourceNote: string;
	matchedPoiId?: string | null;
	outsideMapList?: boolean;
	verificationMethod?: PriceVerificationMethod | null;
	closedShop?: boolean;
};

/** Foot-traffic count — footfall is NEVER equated to orders. */
export type TrafficCountRecord = BaseObservation & {
	kind: "traffic";
	timeWindow: string;
	/** Null only for legacy records missing duration; NEVER defaulted to 15. */
	durationMinutes: number | null;
	direction: string;
	standPoint: string;
	weather: string;
	peopleCount: number;
	anomalyNote?: string | null;
};

/** Competitor profile observation — NEVER counted as customer respondents. */
export type CompetitorProfileRecord = BaseObservation & {
	kind: "competitor_profile";
	shopName: string;
	matchedPoiId?: string | null;
	outsideMapList?: boolean;
	operatingStatus: CompetitorOperatingStatus;
	priceTier: CompetitorPriceTier;
	typicalPriceVnd: number;
	seatingCapacity?: number | null;
	peakOccupancyPct?: number | null;
	ratingScore?: number | null;
	reviewCount?: number | null;
	ratingPlatform?: CompetitorRatingPlatform | null;
	distanceM?: number | null;
	uspNote?: string | null;
	weaknessNote?: string | null;
};

export type PrimaryObservation =
	| CustomerSurveyRecord
	| PriceObservationRecord
	| TrafficCountRecord
	| CompetitorProfileRecord;

export type ObservationScopeFilter = {
	researchId?: string;
	siteId?: string;
	kind?: PrimaryObservation["kind"];
};

export type UpsertResult =
	| { ok: true; records: PrimaryObservation[]; updated: boolean }
	| { ok: false; error: string; records: PrimaryObservation[] };

export type SamplePlanTarget = {
	siteId: string;
	dayType: SurveyDayType;
	timeSlot: SurveyTimeSlot;
	targetCount: number;
};

export type SamplePlanSlotProgress = {
	siteId: string;
	dayType: SurveyDayType;
	timeSlot: SurveyTimeSlot;
	targetCount: number;
	achievedCount: number;
	missingCount: number;
};

export type SamplePlanProgress = {
	target: readonly SamplePlanTarget[];
	achieved: readonly SamplePlanSlotProgress[];
	missing: readonly SamplePlanSlotProgress[];
	uncollectedSlots: readonly SamplePlanSlotProgress[];
	totalTarget: number;
	totalAchieved: number;
	isPlanOnlyNote: string;
};

export type SegmentEntry = {
	label: string;
	count: number;
	denominator: number;
	missingCount: number;
};

export type CustomerSurveySegments = {
	purpose: readonly SegmentEntry[];
	frequencyBand: readonly SegmentEntry[];
	spendBand: readonly SegmentEntry[];
	wtpBand: readonly SegmentEntry[];
};

export type CustomerSurveySummary = {
	status: "empty" | "insufficient_sample" | "ready";
	minSample: number;
	individualRecordCount: number;
	individualValidCount: number;
	individualAskedCount: number;
	groupSummaryRecordCount: number;
	groupSummaryValidCount: number;
	/** True when both group_summary and individual rows exist — never summed. */
	mixedSummaryAndIndividual: boolean;
	/** Always null unless status === "ready". */
	medianSpendVnd: number | null;
	medianFrequency: number | null;
	medianWillingnessToPayVnd: number | null;
	willingnessToPayCount: number;
	topPurpose: string | null;
	channelCounts: Record<PurchaseChannel, number> | null;
	tradeoffCounts: Record<PriceTradeoffChoice, number> | null;
	segments: CustomerSurveySegments | null;
	note: string;
};

export type PriceGroupSummary = {
	groupKey: string;
	itemName: string;
	servingSize: string;
	channel: PurchaseChannel;
	observationCount: number;
	uniqueShopCount: number;
	medianRegularPriceVnd: number;
	minRegularPriceVnd: number;
	maxRegularPriceVnd: number;
	promoCount: number;
};

export type CheckedCompetitorsSummary = {
	checkedMapShopCount: number;
	checkedMapShopKeys: string[];
	discoveredOutsideMapCount: number;
	totalUniqueCheckedShops: number;
	unverifiedPublicMenuShopCount: number;
	shopNames: readonly string[];
};

export type RejectionReason =
	| "duplicate_id"
	| "wrong_scope"
	| "invalid_fields"
	| "zero_or_negative_duration";

export type RejectedObservation = {
	id: string | null;
	reason: RejectionReason;
	detail?: string;
};

export type BatchClassificationResult = {
	valid: PrimaryObservation[];
	rejected: RejectedObservation[];
};

export type SurveyStorageLoadResult = {
	status: "ok" | "empty" | "unknown_version" | "corrupt";
	records: PrimaryObservation[];
	rawVersion: unknown;
	legacyNullDurationCount: number;
	rejected: readonly RejectedObservation[];
};

export type SurveyStorageSaveResult =
	| { saved: true; count: number }
	| {
			saved: false;
			reason:
				| "no_consent"
				| "unknown_version_preserved"
				| "corrupt_storage_preserved"
				| "storage_error";
			rawVersion?: unknown;
	  };

export type ImportConflictPair = {
	existing: PrimaryObservation;
	incoming: PrimaryObservation;
};

export type SurveysImportPreview = {
	ok: boolean;
	version: number | null;
	toAdd: PrimaryObservation[];
	duplicates: PrimaryObservation[];
	conflicts: ImportConflictPair[];
	rejected: RejectedObservation[];
	error?: string;
};

export type InterviewGuideQuestion = {
	id: string;
	question: string;
	fieldMapping: string;
	note: string;
};

export type InterviewGuide = {
	title: string;
	noPiiReminder: string;
	fieldProtocol: string;
	remoteProtocol: string;
	questions: readonly InterviewGuideQuestion[];
};

type SurveyStorage = Pick<Storage, "getItem" | "setItem">;

/* --------------------------------------------------------------- constants */

export const primarySurveyStorageKey = "hue.research.surveys";
export const SURVEY_STORAGE_VERSION = 1;

export const SURVEY_DAY_TYPES: readonly SurveyDayType[] = [
	"weekday",
	"weekend",
];

export const SURVEY_TIME_SLOTS: readonly SurveyTimeSlot[] = [
	"morning",
	"midday",
	"evening",
];

export const CUSTOMER_SEGMENTS: readonly CustomerSegment[] = [
	"local_resident",
	"student",
	"office_worker",
	"domestic_tourist",
	"international_tourist",
];

export const COMPETITOR_OPERATING_STATUSES: readonly CompetitorOperatingStatus[] =
	["open", "temporarily_closed", "permanently_closed"];

export const COMPETITOR_PRICE_TIERS: readonly CompetitorPriceTier[] = [
	"budget",
	"mid",
	"specialty",
	"premium",
];

export const COMPETITOR_RATING_PLATFORMS: readonly CompetitorRatingPlatform[] =
	["google_maps", "foody", "shopee_food", "tripadvisor", "booking", "other"];

export const INTERVIEW_GUIDE_VI: InterviewGuide = {
	title: "Hướng dẫn khảo sát 4 câu hỏi chuẩn",
	noPiiReminder:
		"Không ghi tên, số điện thoại, email hay tọa độ cá nhân người trả lời.",
	fieldProtocol:
		"Khảo sát tại chỗ: đứng đúng mốc quan sát, hỏi ngắn gọn tối đa 60 giây, ghi rõ cả số người được hỏi lẫn số phiếu hợp lệ.",
	remoteProtocol:
		"Phỏng vấn từ xa: chọn nguồn phỏng vấn từ xa, hỏi cùng bộ 4 câu và ghi lại phương pháp chọn mẫu để tránh thiên lệch.",
	questions: [
		{
			id: "q1",
			question: "Hôm nay bạn đến khu vực này để làm gì?",
			fieldMapping: "purpose",
			note: "Phân loại mục đích (đi làm, đi học, du lịch, gặp gỡ, mua mang đi).",
		},
		{
			id: "q2",
			question: "Trong 7 ngày qua bạn mua nhóm sản phẩm này mấy lần?",
			fieldMapping: "weeklyFrequency",
			note: "Ghi số nguyên >= 0; bỏ trống nếu người trả lời không nhớ rõ.",
		},
		{
			id: "q3",
			question: "Lần mua gần nhất bạn trả bao nhiêu tiền và mua qua kênh nào?",
			fieldMapping: "recentSpendVnd / channel",
			note: "Tách rõ mua tại quán và đặt qua ứng dụng.",
		},
		{
			id: "q4",
			question:
				"Nếu chọn giữa quán cách 3 phút giá 35.000đ và quán cách 10 phút giá 25.000đ, bạn chọn bên nào và vì sao?",
			fieldMapping: "tradeoffChoice / tradeoffReason",
			note: "Đo mức đánh đổi giữa giá và khoảng cách đi bộ thực tế.",
		},
	],
};

export const INTERVIEW_GUIDE_EN: InterviewGuide = {
	title: "Standard 4-question interview guide",
	noPiiReminder:
		"Do not record respondent name, phone number, email, or personal GPS location.",
	fieldProtocol:
		"On-site survey: stand at the logged landmark, keep each interview under 60 seconds, and record both asked and valid counts.",
	remoteProtocol:
		"Remote interview: select the remote interview source, use the exact same 4 questions, and document the sampling method.",
	questions: [
		{
			id: "q1",
			question: "What brought you to this area today?",
			fieldMapping: "purpose",
			note: "Capture primary trip purpose (work, study, tourism, meetup, takeaway).",
		},
		{
			id: "q2",
			question: "How many times did you buy this category in the past 7 days?",
			fieldMapping: "weeklyFrequency",
			note: "Record integer >= 0; leave blank if the respondent cannot recall.",
		},
		{
			id: "q3",
			question: "How much did you spend last time and through which channel?",
			fieldMapping: "recentSpendVnd / channel",
			note: "Separate in-store purchases from app orders.",
		},
		{
			id: "q4",
			question:
				"Between a 3-minute walk at 35,000 VND and a 10-minute walk at 25,000 VND, which would you pick and why?",
			fieldMapping: "tradeoffChoice / tradeoffReason",
			note: "Measures actual price-versus-distance trade-off.",
		},
	],
};

/* ----------------------------------------------------------------- helpers */

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
	return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNonNegative(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isPositiveFinite(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isSourceType(value: unknown): value is ObservationSourceType {
	return (
		value === "field" ||
		value === "remote_interview" ||
		value === "public_menu" ||
		value === "group_summary"
	);
}

function isPurchaseChannel(value: unknown): value is PurchaseChannel {
	return value === "in_store" || value === "app";
}

function isTradeoffChoice(value: unknown): value is PriceTradeoffChoice {
	return value === "near_35k" || value === "walk_25k" || value === "neither";
}

function isSurveyDayType(value: unknown): value is SurveyDayType {
	return value === "weekday" || value === "weekend";
}

function isSurveyTimeSlot(value: unknown): value is SurveyTimeSlot {
	return value === "morning" || value === "midday" || value === "evening";
}

function isPriceVerificationMethod(
	value: unknown,
): value is PriceVerificationMethod {
	return (
		value === "on_site_menu" ||
		value === "receipt" ||
		value === "public_menu" ||
		value === "photo_board"
	);
}

function isCustomerSegment(value: unknown): value is CustomerSegment {
	return (
		value === "local_resident" ||
		value === "student" ||
		value === "office_worker" ||
		value === "domestic_tourist" ||
		value === "international_tourist"
	);
}

function isCompetitorOperatingStatus(
	value: unknown,
): value is CompetitorOperatingStatus {
	return (
		value === "open" ||
		value === "temporarily_closed" ||
		value === "permanently_closed"
	);
}

function isCompetitorPriceTier(value: unknown): value is CompetitorPriceTier {
	return (
		value === "budget" ||
		value === "mid" ||
		value === "specialty" ||
		value === "premium"
	);
}

function isCompetitorRatingPlatform(
	value: unknown,
): value is CompetitorRatingPlatform {
	return (
		value === "google_maps" ||
		value === "foody" ||
		value === "shopee_food" ||
		value === "tripadvisor" ||
		value === "booking" ||
		value === "other"
	);
}

function cleanThemeTags(raw: unknown): string[] | undefined {
	if (!Array.isArray(raw)) return undefined;
	const seen = new Set<string>();
	const tags: string[] = [];
	for (const item of raw) {
		if (typeof item !== "string") continue;
		const trimmed = item.trim();
		if (trimmed.length === 0 || trimmed.length > 60) continue;
		const key = normalizeToken(trimmed);
		if (seen.has(key)) continue;
		seen.add(key);
		tags.push(trimmed);
	}
	return tags;
}

function normalizeToken(value: string): string {
	return value.trim().toLocaleLowerCase("vi-VN").replace(/\s+/g, " ");
}

function extractRawId(raw: unknown): string | null {
	if (!isRecord(raw)) return null;
	return typeof raw.id === "string" && raw.id.trim().length > 0 ? raw.id : null;
}

function computeWeightedMedian(
	entries: readonly { value: number; weight: number }[],
): number | null {
	const positive = entries.filter(
		(entry) => Number.isFinite(entry.value) && entry.weight > 0,
	);
	if (positive.length === 0) return null;
	const sorted = [...positive].sort((a, b) => a.value - b.value);
	const totalWeight = sorted.reduce((sum, entry) => sum + entry.weight, 0);
	if (totalWeight <= 0) return null;

	const findAt = (rank: number): number => {
		let cumulative = 0;
		for (const entry of sorted) {
			cumulative += entry.weight;
			if (cumulative >= rank) return entry.value;
		}
		return sorted[sorted.length - 1]?.value ?? 0;
	};

	if (totalWeight % 2 === 1) {
		return findAt((totalWeight + 1) / 2);
	}
	const left = findAt(totalWeight / 2);
	const right = findAt(totalWeight / 2 + 1);
	return (left + right) / 2;
}

function computeMedian(values: readonly number[]): number | null {
	return computeWeightedMedian(values.map((value) => ({ value, weight: 1 })));
}

function canonicalRecordString(record: PrimaryObservation): string {
	const clean: Record<string, unknown> = {};
	for (const key of Object.keys(record).sort()) {
		const value = (record as Record<string, unknown>)[key];
		if (value !== undefined && value !== null) {
			clean[key] = value;
		}
	}
	return JSON.stringify(clean);
}

function shopDedupKey(record: PriceObservationRecord): string {
	if (
		typeof record.matchedPoiId === "string" &&
		record.matchedPoiId.trim().length > 0
	) {
		return `poi::${normalizeToken(record.matchedPoiId)}`;
	}
	return `shop::${normalizeToken(record.shopName)}`;
}

function validateBase(record: PrimaryObservation): string[] {
	const errors: string[] = [];
	if (!isNonEmptyString(record.id)) errors.push("Missing observation id.");
	if (!isNonEmptyString(record.researchId)) errors.push("Missing researchId.");
	if (!isNonEmptyString(record.siteId)) errors.push("Missing siteId.");
	if (!isNonEmptyString(record.observedAt)) {
		errors.push("Missing observedAt date.");
	} else if (!parseHueObservedAt(record.observedAt)) {
		errors.push(
			`Invalid observedAt "${record.observedAt}": expected a valid YYYY-MM-DD Hue calendar date or ISO datetime (datetimes without offset are Asia/Ho_Chi_Minh).`,
		);
	}
	if (!isSourceType(record.sourceType)) errors.push("Invalid sourceType.");
	return errors;
}

export function validateObservation(
	record: PrimaryObservation,
	options?: {
		allowLegacyNullDuration?: boolean;
		allowLegacyEmptyTimeWindow?: boolean;
		allowLegacyTimeWindow?: boolean;
	},
): { valid: boolean; errors: string[] } {
	const errors = validateBase(record);

	if (record.kind === "customer") {
		if (!Number.isInteger(record.validCount) || record.validCount < 0) {
			errors.push("validCount must be a non-negative integer.");
		}
		if (!Number.isInteger(record.askedCount) || record.askedCount < 0) {
			errors.push("askedCount must be a non-negative integer.");
		}
		if (record.askedCount < record.validCount) {
			errors.push("askedCount cannot be less than validCount.");
		}
		if (
			record.weeklyFrequency !== null &&
			!isFiniteNonNegative(record.weeklyFrequency)
		) {
			errors.push("weeklyFrequency must be >= 0 or null.");
		}
		if (
			record.recentSpendVnd !== null &&
			!isFiniteNonNegative(record.recentSpendVnd)
		) {
			errors.push("recentSpendVnd must be >= 0 or null.");
		}
		if (
			record.willingnessToPayVnd !== undefined &&
			record.willingnessToPayVnd !== null &&
			!isFiniteNonNegative(record.willingnessToPayVnd)
		) {
			errors.push("willingnessToPayVnd must be >= 0 or null.");
		}
		if (
			record.dayType !== undefined &&
			record.dayType !== null &&
			!isSurveyDayType(record.dayType)
		) {
			errors.push("Invalid dayType.");
		}
		if (
			record.timeSlot !== undefined &&
			record.timeSlot !== null &&
			!isSurveyTimeSlot(record.timeSlot)
		) {
			errors.push("Invalid timeSlot.");
		}
		if (record.channel !== null && !isPurchaseChannel(record.channel)) {
			errors.push("Invalid purchase channel.");
		}
		if (
			record.tradeoffChoice !== null &&
			!isTradeoffChoice(record.tradeoffChoice)
		) {
			errors.push("Invalid tradeoffChoice.");
		}
		if (
			record.customerSegment !== undefined &&
			record.customerSegment !== null &&
			!isCustomerSegment(record.customerSegment)
		) {
			errors.push("Invalid customerSegment.");
		}
		if (record.themeTags !== undefined) {
			if (!Array.isArray(record.themeTags)) {
				errors.push("themeTags must be an array of strings.");
			} else {
				for (const tag of record.themeTags) {
					if (typeof tag !== "string") {
						errors.push("Each themeTag must be a string.");
						break;
					}
					const trimmed = tag.trim();
					if (trimmed.length === 0 || trimmed.length > 60) {
						errors.push("Each themeTag must be 1 to 60 characters.");
						break;
					}
				}
			}
		}
		if (record.incumbentNps !== undefined && record.incumbentNps !== null) {
			if (
				!Number.isInteger(record.incumbentNps) ||
				record.incumbentNps < 0 ||
				record.incumbentNps > 10
			) {
				errors.push("incumbentNps must be an integer between 0 and 10.");
			}
		}
		const psmEntries: { label: string; value: number | null | undefined }[] = [
			{ label: "psmTooCheapVnd", value: record.psmTooCheapVnd },
			{ label: "psmBargainVnd", value: record.psmBargainVnd },
			{ label: "psmExpensiveVnd", value: record.psmExpensiveVnd },
			{ label: "psmTooExpensiveVnd", value: record.psmTooExpensiveVnd },
		];
		let psmValidNumbers = true;
		for (const entry of psmEntries) {
			if (entry.value !== undefined && entry.value !== null) {
				if (!isFiniteNonNegative(entry.value)) {
					errors.push(`${entry.label} must be >= 0 or null.`);
					psmValidNumbers = false;
				}
			}
		}
		if (psmValidNumbers) {
			const present = psmEntries
				.map((entry, idx) =>
					typeof entry.value === "number" ? { idx, value: entry.value } : null,
				)
				.filter(
					(item): item is { idx: number; value: number } => item !== null,
				);
			for (let i = 1; i < present.length; i += 1) {
				const cur = present[i];
				const prev = present[i - 1];
				if (cur && prev && cur.value < prev.value) {
					errors.push(
						"PSM prices must be monotonic: tooCheap <= bargain <= expensive <= tooExpensive.",
					);
					break;
				}
			}
			if (
				present.length === 4 &&
				typeof record.psmTooExpensiveVnd === "number" &&
				record.psmTooExpensiveVnd <= 0
			) {
				errors.push(
					"psmTooExpensiveVnd must be greater than 0 when all 4 PSM prices are provided.",
				);
			}
		}
	} else if (record.kind === "price") {
		if (!isNonEmptyString(record.shopName)) errors.push("Missing shopName.");
		if (!isPurchaseChannel(record.channel)) errors.push("Invalid channel.");
		if (record.closedShop === true) {
			if (!isFiniteNonNegative(record.regularPriceVnd)) {
				errors.push(
					"regularPriceVnd must be >= 0 for a closed-shop observation.",
				);
			}
		} else {
			if (!isNonEmptyString(record.itemName)) errors.push("Missing itemName.");
			if (!isNonEmptyString(record.servingSize))
				errors.push("Missing servingSize.");
			if (!isPositiveFinite(record.regularPriceVnd)) {
				errors.push("regularPriceVnd must be greater than 0.");
			}
		}
		if (
			record.promoPriceVnd !== undefined &&
			record.promoPriceVnd !== null &&
			!isPositiveFinite(record.promoPriceVnd)
		) {
			errors.push("promoPriceVnd must be greater than 0 when provided.");
		}
		if (
			record.verificationMethod !== undefined &&
			record.verificationMethod !== null &&
			!isPriceVerificationMethod(record.verificationMethod)
		) {
			errors.push("Invalid verificationMethod.");
		}
	} else if (record.kind === "traffic") {
		const legacyTimingAllowed = Boolean(
			options?.allowLegacyNullDuration ||
				options?.allowLegacyEmptyTimeWindow ||
				options?.allowLegacyTimeWindow,
		);
		if (!isNonEmptyString(record.timeWindow)) {
			if (!options?.allowLegacyEmptyTimeWindow) {
				errors.push("Missing timeWindow.");
			}
		} else {
			const observedDate = parseHueObservedAt(record.observedAt)?.date ?? null;
			const parsedWindow = parseHueTimeWindow(record.timeWindow, observedDate);
			if (parsedWindow.kind === "invalid") {
				if (parsedWindow.reason === "cross_midnight_ambiguous") {
					errors.push(
						"timeWindow crosses midnight without an explicit end date; use YYYY-MM-DD HH:mm–YYYY-MM-DD HH:mm or split the session.",
					);
				} else if (parsedWindow.reason === "start_date_mismatch") {
					errors.push(
						"timeWindow start date must match observedAt Hue calendar date.",
					);
				} else {
					errors.push(
						"Invalid timeWindow: expected HH:mm-HH:mm (same day, end > start) or explicit dates for overnight windows.",
					);
				}
			} else if (
				parsedWindow.kind === "text_label" ||
				parsedWindow.kind === "single_time"
			) {
				if (!legacyTimingAllowed) {
					errors.push(
						"timeWindow must be a valid HH:mm-HH:mm range with a positive length (use explicit dates for overnight windows).",
					);
				}
			} else if (
				parsedWindow.kind === "range" &&
				parsedWindow.validRange &&
				parsedWindow.durationMinutes !== null &&
				record.durationMinutes !== null &&
				Number.isFinite(record.durationMinutes) &&
				Math.abs(record.durationMinutes - parsedWindow.durationMinutes) > 0.001
			) {
				errors.push(
					`durationMinutes (${record.durationMinutes}) does not match timeWindow length (${parsedWindow.durationMinutes}).`,
				);
			}
		}
		if (!isFiniteNonNegative(record.peopleCount)) {
			errors.push("peopleCount must be a non-negative number.");
		}
		if (record.durationMinutes === null) {
			if (!options?.allowLegacyNullDuration) {
				errors.push("durationMinutes must be greater than 0.");
			}
		} else if (!isPositiveFinite(record.durationMinutes)) {
			errors.push("durationMinutes must be greater than 0.");
		}
	} else if (record.kind === "competitor_profile") {
		if (!isNonEmptyString(record.shopName)) errors.push("Missing shopName.");
		if (!isCompetitorOperatingStatus(record.operatingStatus)) {
			errors.push("Invalid operatingStatus.");
		}
		if (!isCompetitorPriceTier(record.priceTier)) {
			errors.push("Invalid priceTier.");
		}
		if (record.operatingStatus === "permanently_closed") {
			if (!isFiniteNonNegative(record.typicalPriceVnd)) {
				errors.push(
					"typicalPriceVnd must be >= 0 for a permanently closed competitor.",
				);
			}
		} else if (!isPositiveFinite(record.typicalPriceVnd)) {
			errors.push("typicalPriceVnd must be greater than 0.");
		}
		if (
			record.seatingCapacity !== undefined &&
			record.seatingCapacity !== null &&
			(!Number.isInteger(record.seatingCapacity) || record.seatingCapacity < 0)
		) {
			errors.push("seatingCapacity must be a non-negative integer or null.");
		}
		if (
			record.peakOccupancyPct !== undefined &&
			record.peakOccupancyPct !== null &&
			(!Number.isFinite(record.peakOccupancyPct) ||
				record.peakOccupancyPct < 0 ||
				record.peakOccupancyPct > 100)
		) {
			errors.push("peakOccupancyPct must be between 0 and 100.");
		}
		if (
			record.ratingPlatform !== undefined &&
			record.ratingPlatform !== null &&
			!isCompetitorRatingPlatform(record.ratingPlatform)
		) {
			errors.push("Invalid ratingPlatform.");
		}
		if (record.ratingScore !== undefined && record.ratingScore !== null) {
			const maxRating = record.ratingPlatform === "booking" ? 10 : 5;
			if (
				!Number.isFinite(record.ratingScore) ||
				record.ratingScore < 0 ||
				record.ratingScore > maxRating
			) {
				errors.push(`ratingScore must be between 0 and ${maxRating}.`);
			}
		}
		if (
			record.reviewCount !== undefined &&
			record.reviewCount !== null &&
			(!Number.isInteger(record.reviewCount) || record.reviewCount < 0)
		) {
			errors.push("reviewCount must be a non-negative integer or null.");
		}
		if (
			record.distanceM !== undefined &&
			record.distanceM !== null &&
			!isFiniteNonNegative(record.distanceM)
		) {
			errors.push("distanceM must be >= 0 or null.");
		}
	} else {
		errors.push("Unknown observation kind.");
	}

	return { valid: errors.length === 0, errors };
}

/* ----------------------------------------------------------- sample plan */

/**
 * Create a default collection sample plan:
 * sites × (weekday, weekend) × (morning, midday, evening).
 * Plan targets are NEVER counted as collected survey responses.
 */
export function createDefaultSamplePlan(
	siteIds: readonly string[],
	targetPerSlot = 5,
): SamplePlanTarget[] {
	const safeTarget =
		Number.isFinite(targetPerSlot) && targetPerSlot > 0
			? Math.ceil(targetPerSlot)
			: 1;
	const targets: SamplePlanTarget[] = [];
	const seen = new Set<string>();
	for (const rawSiteId of siteIds) {
		const siteId = rawSiteId.trim();
		if (!siteId || seen.has(siteId)) continue;
		seen.add(siteId);
		for (const dayType of SURVEY_DAY_TYPES) {
			for (const timeSlot of SURVEY_TIME_SLOTS) {
				targets.push({ siteId, dayType, timeSlot, targetCount: safeTarget });
			}
		}
	}
	return targets;
}

/**
 * Compute collection progress against a sample plan.
 * Counts ONLY valid individual customer records (never group_summary,
 * never price/traffic rows, never turning plan targets into results).
 */
export function computeSamplePlanProgress(
	targets: readonly SamplePlanTarget[],
	observations: readonly PrimaryObservation[],
): SamplePlanProgress {
	const counts = new Map<string, number>();
	for (const row of observations) {
		if (row.kind !== "customer") continue;
		if (!isValidHueObservedAt(row.observedAt)) continue;
		if (row.sourceType === "group_summary") continue;
		if (row.validCount <= 0) continue;
		if (!row.dayType || !row.timeSlot) continue;
		const key = `${row.siteId}::${row.dayType}::${row.timeSlot}`;
		counts.set(key, (counts.get(key) ?? 0) + row.validCount);
	}

	const achieved: SamplePlanSlotProgress[] = [];
	const missing: SamplePlanSlotProgress[] = [];
	const uncollectedSlots: SamplePlanSlotProgress[] = [];
	let totalTarget = 0;
	let totalAchieved = 0;

	for (const t of targets) {
		const key = `${t.siteId}::${t.dayType}::${t.timeSlot}`;
		const achievedCount = counts.get(key) ?? 0;
		const safeTarget = Math.max(0, t.targetCount);
		const missingCount = Math.max(0, safeTarget - achievedCount);
		const slot: SamplePlanSlotProgress = {
			siteId: t.siteId,
			dayType: t.dayType,
			timeSlot: t.timeSlot,
			targetCount: safeTarget,
			achievedCount,
			missingCount,
		};
		achieved.push(slot);
		if (missingCount > 0) missing.push(slot);
		if (achievedCount === 0) uncollectedSlots.push(slot);
		totalTarget += safeTarget;
		totalAchieved += achievedCount;
	}

	return {
		target: [...targets],
		achieved,
		missing,
		uncollectedSlots,
		totalTarget,
		totalAchieved,
		isPlanOnlyNote:
			"Kế hoạch thu thập mẫu (không phải kết quả khảo sát đã thu).",
	};
}

/* ----------------------------------------------------------- pure CRUD API */

/**
 * Insert or replace strictly by `id` (idempotent on double-save).
 * Rejects invalid records (e.g. traffic durationMinutes <= 0).
 */
export function upsertObservation(
	list: readonly PrimaryObservation[],
	record: PrimaryObservation,
): UpsertResult {
	const check = validateObservation(record, {
		allowLegacyNullDuration: false,
		allowLegacyEmptyTimeWindow: false,
	});
	if (!check.valid) {
		return {
			ok: false,
			error: check.errors.join(" "),
			records: [...list],
		};
	}

	const next = [...list];
	const existingIndex = next.findIndex((item) => item.id === record.id);
	if (existingIndex >= 0) {
		next[existingIndex] = record;
		return { ok: true, records: next, updated: true };
	}
	next.push(record);
	return { ok: true, records: next, updated: false };
}

export function deleteObservation(
	list: readonly PrimaryObservation[],
	id: string,
): PrimaryObservation[] {
	return list.filter((item) => item.id !== id);
}

export function filterObservationsByScope(
	list: readonly PrimaryObservation[],
	scope: ObservationScopeFilter,
): PrimaryObservation[] {
	return list.filter((item) => {
		if (scope.researchId !== undefined && item.researchId !== scope.researchId)
			return false;
		if (scope.siteId !== undefined && item.siteId !== scope.siteId)
			return false;
		if (scope.kind !== undefined && item.kind !== scope.kind) return false;
		return true;
	});
}

/* -------------------------------------------------------------- analytics */

function frequencyBandLabel(freq: number): string {
	if (freq <= 1) return "0-1 lần/tuần";
	if (freq <= 4) return "2-4 lần/tuần";
	return "5+ lần/tuần";
}

function spendBandLabel(spend: number): string {
	if (spend < 25_000) return "< 25.000đ";
	if (spend <= 40_000) return "25.000-40.000đ";
	return "> 40.000đ";
}

function buildSegments(
	map: Map<string, { label: string; count: number }>,
	denominator: number,
	missingCount: number,
): SegmentEntry[] {
	return [...map.values()].map((entry) => ({
		label: entry.label,
		count: entry.count,
		denominator,
		missingCount,
	}));
}

/**
 * Summarize customer survey records ONLY (ignores price & traffic rows).
 * - Never sums group_summary counts onto individual responses.
 * - Never averages pre-computed medians.
 * - Blocks aggregate stats until individual valid responses >= minSample.
 * - Weights recentSpendVnd, weeklyFrequency, and willingnessToPayVnd
 *   consistently by validCount for individual rows (skipping validCount === 0).
 */
export function summarizeCustomerSurvey(
	records: readonly PrimaryObservation[],
	minSample: number,
): CustomerSurveySummary {
	const safeMinSample =
		Number.isFinite(minSample) && minSample > 0 ? Math.ceil(minSample) : 1;

	const customerRecords = records.filter(
		(item): item is CustomerSurveyRecord =>
			item.kind === "customer" && isValidHueObservedAt(item.observedAt),
	);
	const individual = customerRecords.filter(
		(item) => item.sourceType !== "group_summary",
	);
	const summaries = customerRecords.filter(
		(item) => item.sourceType === "group_summary",
	);

	const individualValidCount = individual.reduce(
		(sum, item) => sum + item.validCount,
		0,
	);
	const individualAskedCount = individual.reduce(
		(sum, item) => sum + item.askedCount,
		0,
	);
	const groupSummaryValidCount = summaries.reduce(
		(sum, item) => sum + item.validCount,
		0,
	);
	const mixedSummaryAndIndividual =
		individual.length > 0 && summaries.length > 0;

	if (customerRecords.length === 0) {
		return {
			status: "empty",
			minSample: safeMinSample,
			individualRecordCount: 0,
			individualValidCount: 0,
			individualAskedCount: 0,
			groupSummaryRecordCount: 0,
			groupSummaryValidCount: 0,
			mixedSummaryAndIndividual: false,
			medianSpendVnd: null,
			medianFrequency: null,
			medianWillingnessToPayVnd: null,
			willingnessToPayCount: 0,
			topPurpose: null,
			channelCounts: null,
			tradeoffCounts: null,
			segments: null,
			note: "Chưa có phản hồi — không tự gắn trạng thái đã kiểm chứng.",
		};
	}

	if (individualValidCount < safeMinSample) {
		return {
			status: "insufficient_sample",
			minSample: safeMinSample,
			individualRecordCount: individual.length,
			individualValidCount,
			individualAskedCount,
			groupSummaryRecordCount: summaries.length,
			groupSummaryValidCount,
			mixedSummaryAndIndividual,
			medianSpendVnd: null,
			medianFrequency: null,
			medianWillingnessToPayVnd: null,
			willingnessToPayCount: 0,
			topPurpose: null,
			channelCounts: null,
			tradeoffCounts: null,
			segments: null,
			note: mixedSummaryAndIndividual
				? `Đang có ${individualValidCount}/${safeMinSample} phiếu lẻ và ${groupSummaryValidCount} phiếu tổng hợp nhóm (không cộng gộp) — chặn thống kê chi tiết.`
				: `Chưa đủ mẫu (${individualValidCount}/${safeMinSample} phiếu hợp lệ) — chặn thống kê chi tiết.`,
		};
	}

	const spends: { value: number; weight: number }[] = [];
	const freqs: { value: number; weight: number }[] = [];
	const wtps: { value: number; weight: number }[] = [];
	let willingnessToPayCount = 0;

	const wtpMap = new Map<string, { label: string; count: number }>();
	const purposeMap = new Map<string, { label: string; count: number }>();
	const freqBandMap = new Map<string, { label: string; count: number }>();
	const spendBandMap = new Map<string, { label: string; count: number }>();
	let purposeMissing = 0;
	let freqMissing = 0;
	let spendMissing = 0;

	const channelCounts: Record<PurchaseChannel, number> = {
		in_store: 0,
		app: 0,
	};
	const tradeoffCounts: Record<PriceTradeoffChoice, number> = {
		near_35k: 0,
		walk_25k: 0,
		neither: 0,
	};

	for (const row of individual) {
		if (row.validCount <= 0) continue;
		const weight = row.validCount;

		if (row.recentSpendVnd !== null) {
			spends.push({ value: row.recentSpendVnd, weight });
			const label = spendBandLabel(row.recentSpendVnd);
			const existing = spendBandMap.get(label);
			spendBandMap.set(label, {
				label,
				count: (existing?.count ?? 0) + weight,
			});
		} else {
			spendMissing += weight;
		}

		if (row.weeklyFrequency !== null) {
			freqs.push({ value: row.weeklyFrequency, weight });
			const label = frequencyBandLabel(row.weeklyFrequency);
			const existing = freqBandMap.get(label);
			freqBandMap.set(label, {
				label,
				count: (existing?.count ?? 0) + weight,
			});
		} else {
			freqMissing += weight;
		}

		if (
			row.willingnessToPayVnd !== undefined &&
			row.willingnessToPayVnd !== null
		) {
			wtps.push({ value: row.willingnessToPayVnd, weight });
			willingnessToPayCount += weight;
			const band = spendBandLabel(row.willingnessToPayVnd);
			wtpMap.set(band, {
				label: band,
				count: (wtpMap.get(band)?.count ?? 0) + weight,
			});
		}

		const trimmedPurpose = row.purpose.trim();
		if (trimmedPurpose.length > 0) {
			const key = normalizeToken(trimmedPurpose);
			const existing = purposeMap.get(key);
			purposeMap.set(key, {
				label: existing?.label ?? trimmedPurpose,
				count: (existing?.count ?? 0) + weight,
			});
		} else {
			purposeMissing += weight;
		}

		if (row.channel !== null) {
			channelCounts[row.channel] += weight;
		}
		if (row.tradeoffChoice !== null) {
			tradeoffCounts[row.tradeoffChoice] += weight;
		}
	}

	let topPurpose: string | null = null;
	let topCount = 0;
	for (const entry of purposeMap.values()) {
		if (entry.count > topCount) {
			topPurpose = entry.label;
			topCount = entry.count;
		}
	}

	const segments: CustomerSurveySegments = {
		purpose: buildSegments(purposeMap, individualValidCount, purposeMissing),
		frequencyBand: buildSegments(
			freqBandMap,
			individualValidCount,
			freqMissing,
		),
		wtpBand: buildSegments(
			wtpMap,
			individualValidCount,
			individualValidCount - willingnessToPayCount,
		),
		spendBand: buildSegments(spendBandMap, individualValidCount, spendMissing),
	};

	return {
		status: "ready",
		minSample: safeMinSample,
		individualRecordCount: individual.length,
		individualValidCount,
		individualAskedCount,
		groupSummaryRecordCount: summaries.length,
		groupSummaryValidCount,
		mixedSummaryAndIndividual,
		medianSpendVnd: computeWeightedMedian(spends),
		medianFrequency: computeWeightedMedian(freqs),
		medianWillingnessToPayVnd: computeWeightedMedian(wtps),
		willingnessToPayCount,
		topPurpose,
		channelCounts,
		tradeoffCounts,
		segments,
		note: mixedSummaryAndIndividual
			? `Đã đạt ngưỡng từ phiếu lẻ (${individualValidCount}/${safeMinSample}); ${groupSummaryValidCount} phiếu tổng hợp nhóm được tách riêng.`
			: `Đã đạt ngưỡng mẫu từ phiếu lẻ (${individualValidCount}/${safeMinSample}).`,
	};
}

export function priceGroupKey(row: PriceObservationRecord) {
	return JSON.stringify([
		normalizeToken(row.itemName),
		normalizeToken(row.servingSize),
		row.channel,
	]);
}

// Break same-time ties by ID so reversing the input never changes the result.
export function newerObservation<
	T extends Pick<BaseObservation, "observedAt" | "id"> & {
		timeWindow?: string | null;
	},
>(row: T, prior: T) {
	return compareObservationOrder(row, prior) > 0;
}
export function latestShopQuotes(rows: readonly PriceObservationRecord[]) {
	const latest = new Map<string, PriceObservationRecord>();
	for (const row of rows) {
		if (!isValidHueObservedAt(row.observedAt)) continue;
		if (row.closedShop === true) continue;
		const key = JSON.stringify([priceGroupKey(row), shopDedupKey(row)]);
		const prev = latest.get(key);
		if (!prev || newerObservation(row, prev)) latest.set(key, row);
	}
	return [...latest.values()];
}

export function summarizePriceObservations(
	records: readonly PrimaryObservation[],
): PriceGroupSummary[] {
	const groups = new Map<string, PriceObservationRecord[]>();
	for (const row of records) {
		if (
			row.kind !== "price" ||
			!isValidHueObservedAt(row.observedAt) ||
			row.closedShop === true
		) {
			continue;
		}
		const key = priceGroupKey(row);
		const bucket = groups.get(key);
		if (bucket) bucket.push(row);
		else groups.set(key, [row]);
	}
	return [...groups.entries()].map(([groupKey, bucket]) => {
		const latest = latestShopQuotes(bucket);
		const { itemName, servingSize, channel } = latest[0];
		const prices = latest
			.map((row) => row.regularPriceVnd)
			.sort((a, b) => a - b);
		return {
			groupKey,
			itemName: itemName.trim(),
			servingSize: servingSize.trim(),
			channel,
			observationCount: bucket.length,
			uniqueShopCount: latest.length,
			medianRegularPriceVnd: computeMedian(prices) ?? 0,
			minRegularPriceVnd: prices[0],
			maxRegularPriceVnd: prices[prices.length - 1],
			promoCount: bucket.filter((row) => row.promoPriceVnd != null).length,
		};
	});
}

/**
 * Returns true ONLY for field-verified price observations:
 * sourceType === "field" AND an explicit field verificationMethod
 * ("on_site_menu" | "receipt" | "photo_board").
 * Missing/null/"unknown" verificationMethod and public_menu rows return false.
 */
export function isFieldVerifiedPriceObservation(
	row: PriceObservationRecord,
): boolean {
	const method = row.verificationMethod;
	return (
		row.sourceType === "field" &&
		(method === "on_site_menu" ||
			method === "receipt" ||
			method === "photo_board")
	);
}

/**
 * Summarize unique competitors actually checked by field-verified price
 * observations, separating POIs matched to the map list vs newly discovered
 * outside the map. Unverified public_menu shops are counted separately and
 * excluded from totalUniqueCheckedShops.
 */
export function summarizeCheckedCompetitors(
	records: readonly PrimaryObservation[],
	mapPoiIds?: readonly string[],
): CheckedCompetitorsSummary {
	const normalizedMapPois = new Set(
		(mapPoiIds ?? []).map((id) => normalizeToken(id)),
	);
	const shops = new Map<string, { displayName: string; isOnMap: boolean }>();
	const unverifiedShops = new Set<string>();

	for (const row of records) {
		if (row.kind !== "price" || !isValidHueObservedAt(row.observedAt)) continue;
		const key = shopDedupKey(row);

		const hasMatchedPoi =
			typeof row.matchedPoiId === "string" &&
			row.matchedPoiId.trim().length > 0;
		const matchesMapPoiId =
			hasMatchedPoi &&
			normalizedMapPois.has(normalizeToken(row.matchedPoiId as string));
		const isVerifiedClosedMapShop =
			row.sourceType === "field" &&
			row.closedShop === true &&
			mapPoiIds !== undefined &&
			matchesMapPoiId &&
			row.outsideMapList !== true;

		if (!isFieldVerifiedPriceObservation(row) && !isVerifiedClosedMapShop) {
			unverifiedShops.add(key);
			continue;
		}

		let isOnMap: boolean | null;
		if (row.outsideMapList === true) {
			isOnMap = false;
		} else if (mapPoiIds !== undefined) {
			if (matchesMapPoiId) {
				isOnMap = true;
			} else if (hasMatchedPoi) {
				isOnMap = false;
			} else {
				isOnMap = null;
			}
		} else {
			isOnMap = hasMatchedPoi ? true : null;
		}

		if (isOnMap === null) {
			continue;
		}

		const prev = shops.get(key);
		if (!prev) {
			shops.set(key, {
				displayName: row.shopName.trim() || key,
				isOnMap,
			});
		} else if (isOnMap && !prev.isOnMap && row.outsideMapList !== true) {
			prev.isOnMap = true;
		}
	}

	const checkedMapShopKeys: string[] = [];
	let discoveredOutsideMapCount = 0;
	const shopNames: string[] = [];
	for (const [key, entry] of shops) {
		if (entry.isOnMap) {
			checkedMapShopKeys.push(key);
		} else {
			discoveredOutsideMapCount += 1;
		}
		shopNames.push(entry.displayName);
	}

	let unverifiedPublicMenuShopCount = 0;
	for (const key of unverifiedShops) {
		if (!shops.has(key)) {
			unverifiedPublicMenuShopCount += 1;
		}
	}

	return {
		checkedMapShopCount: checkedMapShopKeys.length,
		checkedMapShopKeys,
		discoveredOutsideMapCount,
		totalUniqueCheckedShops: shops.size,
		unverifiedPublicMenuShopCount,
		shopNames,
	};
}

/**
 * Convert a traffic count into passersby/hour (converted rate ONLY).
 * Example: 90 people / 15 min = 360 passersby/hour.
 * Returns null if durationMinutes is null, non-finite, or <= 0.
 * Footfall is NEVER equated to orders or daily total.
 */
export function computeTrafficRatePerHour(
	record: Pick<TrafficCountRecord, "peopleCount" | "durationMinutes">,
): number | null {
	if (
		record.durationMinutes === null ||
		!Number.isFinite(record.durationMinutes) ||
		record.durationMinutes <= 0
	) {
		return null;
	}
	if (!Number.isFinite(record.peopleCount) || record.peopleCount < 0) {
		return null;
	}
	return (record.peopleCount / record.durationMinutes) * 60;
}

/* ------------------------------------------- normalization & diagnostics */

function normalizeLegacyRecord(
	raw: unknown,
	options?: { allowLegacyNullDuration?: boolean },
): {
	record: PrimaryObservation | null;
	legacyNullDuration: boolean;
	rejection: RejectedObservation | null;
} {
	if (!isRecord(raw)) {
		return {
			record: null,
			legacyNullDuration: false,
			rejection: {
				id: null,
				reason: "invalid_fields",
				detail: "Entry is not an object.",
			},
		};
	}

	const rawId = extractRawId(raw);
	const kind = raw.kind;

	if (kind === "traffic") {
		const missingDuration =
			raw.durationMinutes === undefined || raw.durationMinutes === null;
		const parsedDuration = missingDuration
			? null
			: typeof raw.durationMinutes === "number"
				? raw.durationMinutes
				: Number.NaN;

		const candidate: TrafficCountRecord = {
			kind: "traffic",
			id: typeof raw.id === "string" ? raw.id : "",
			researchId: typeof raw.researchId === "string" ? raw.researchId : "",
			siteId: typeof raw.siteId === "string" ? raw.siteId : "",
			observedAt: typeof raw.observedAt === "string" ? raw.observedAt : "",
			sourceType: isSourceType(raw.sourceType) ? raw.sourceType : "field",
			consentSaved: Boolean(raw.consentSaved),
			timeWindow: typeof raw.timeWindow === "string" ? raw.timeWindow : "",
			// Legacy entries missing durationMinutes stay null — NEVER coerced to 15.
			durationMinutes: parsedDuration,
			direction: typeof raw.direction === "string" ? raw.direction : "",
			standPoint: typeof raw.standPoint === "string" ? raw.standPoint : "",
			weather: typeof raw.weather === "string" ? raw.weather : "",
			peopleCount:
				typeof raw.peopleCount === "number" ? raw.peopleCount : Number.NaN,
			...(typeof raw.anomalyNote === "string"
				? { anomalyNote: raw.anomalyNote }
				: raw.anomalyNote === null
					? { anomalyNote: null }
					: {}),
		};

		const allowNull = options?.allowLegacyNullDuration ?? true;
		const check = validateObservation(candidate, {
			allowLegacyNullDuration: allowNull,
			allowLegacyEmptyTimeWindow: allowNull,
			allowLegacyTimeWindow: allowNull,
		});
		if (!check.valid) {
			const isDurationBad =
				parsedDuration !== null &&
				(!Number.isFinite(parsedDuration) || parsedDuration <= 0);
			return {
				record: null,
				legacyNullDuration: false,
				rejection: {
					id: rawId,
					reason: isDurationBad
						? "zero_or_negative_duration"
						: "invalid_fields",
					detail: check.errors.join(" "),
				},
			};
		}
		return {
			record: candidate,
			legacyNullDuration: missingDuration,
			rejection: null,
		};
	}

	if (kind === "customer") {
		const candidate: CustomerSurveyRecord = {
			kind: "customer",
			id: typeof raw.id === "string" ? raw.id : "",
			researchId: typeof raw.researchId === "string" ? raw.researchId : "",
			siteId: typeof raw.siteId === "string" ? raw.siteId : "",
			observedAt: typeof raw.observedAt === "string" ? raw.observedAt : "",
			sourceType: isSourceType(raw.sourceType) ? raw.sourceType : "field",
			consentSaved: Boolean(raw.consentSaved),
			purpose: typeof raw.purpose === "string" ? raw.purpose : "",
			weeklyFrequency:
				typeof raw.weeklyFrequency === "number" ? raw.weeklyFrequency : null,
			recentSpendVnd:
				typeof raw.recentSpendVnd === "number" ? raw.recentSpendVnd : null,
			channel: isPurchaseChannel(raw.channel) ? raw.channel : null,
			tradeoffChoice: isTradeoffChoice(raw.tradeoffChoice)
				? raw.tradeoffChoice
				: null,
			tradeoffReason:
				typeof raw.tradeoffReason === "string" ? raw.tradeoffReason : null,
			validCount:
				typeof raw.validCount === "number" ? raw.validCount : Number.NaN,
			askedCount:
				typeof raw.askedCount === "number" ? raw.askedCount : Number.NaN,
			samplingMethod:
				typeof raw.samplingMethod === "string" ? raw.samplingMethod : "",
			summaryMedianSpendVnd:
				typeof raw.summaryMedianSpendVnd === "number"
					? raw.summaryMedianSpendVnd
					: null,
			...(isSurveyDayType(raw.dayType)
				? { dayType: raw.dayType }
				: raw.dayType === null
					? { dayType: null }
					: {}),
			...(isSurveyTimeSlot(raw.timeSlot)
				? { timeSlot: raw.timeSlot }
				: raw.timeSlot === null
					? { timeSlot: null }
					: {}),
			...(typeof raw.willingnessToPayVnd === "number"
				? { willingnessToPayVnd: raw.willingnessToPayVnd }
				: raw.willingnessToPayVnd === null
					? { willingnessToPayVnd: null }
					: {}),
			...(typeof raw.interviewSummaryNote === "string"
				? { interviewSummaryNote: raw.interviewSummaryNote }
				: raw.interviewSummaryNote === null
					? { interviewSummaryNote: null }
					: {}),
			...(isCustomerSegment(raw.customerSegment)
				? { customerSegment: raw.customerSegment }
				: raw.customerSegment === null
					? { customerSegment: null }
					: {}),
			...(Array.isArray(raw.themeTags)
				? { themeTags: cleanThemeTags(raw.themeTags) ?? [] }
				: {}),
			...(typeof raw.incumbentNps === "number"
				? { incumbentNps: raw.incumbentNps }
				: raw.incumbentNps === null
					? { incumbentNps: null }
					: {}),
			...(typeof raw.psmTooCheapVnd === "number"
				? { psmTooCheapVnd: raw.psmTooCheapVnd }
				: raw.psmTooCheapVnd === null
					? { psmTooCheapVnd: null }
					: {}),
			...(typeof raw.psmBargainVnd === "number"
				? { psmBargainVnd: raw.psmBargainVnd }
				: raw.psmBargainVnd === null
					? { psmBargainVnd: null }
					: {}),
			...(typeof raw.psmExpensiveVnd === "number"
				? { psmExpensiveVnd: raw.psmExpensiveVnd }
				: raw.psmExpensiveVnd === null
					? { psmExpensiveVnd: null }
					: {}),
			...(typeof raw.psmTooExpensiveVnd === "number"
				? { psmTooExpensiveVnd: raw.psmTooExpensiveVnd }
				: raw.psmTooExpensiveVnd === null
					? { psmTooExpensiveVnd: null }
					: {}),
		};
		const check = validateObservation(candidate);
		if (!check.valid) {
			return {
				record: null,
				legacyNullDuration: false,
				rejection: {
					id: rawId,
					reason: "invalid_fields",
					detail: check.errors.join(" "),
				},
			};
		}
		return { record: candidate, legacyNullDuration: false, rejection: null };
	}

	if (kind === "price") {
		const candidate: PriceObservationRecord = {
			kind: "price",
			id: typeof raw.id === "string" ? raw.id : "",
			researchId: typeof raw.researchId === "string" ? raw.researchId : "",
			siteId: typeof raw.siteId === "string" ? raw.siteId : "",
			observedAt: typeof raw.observedAt === "string" ? raw.observedAt : "",
			sourceType: isSourceType(raw.sourceType) ? raw.sourceType : "public_menu",
			consentSaved: Boolean(raw.consentSaved),
			shopName: typeof raw.shopName === "string" ? raw.shopName : "",
			itemName: typeof raw.itemName === "string" ? raw.itemName : "",
			servingSize: typeof raw.servingSize === "string" ? raw.servingSize : "",
			channel: isPurchaseChannel(raw.channel) ? raw.channel : "in_store",
			regularPriceVnd:
				typeof raw.regularPriceVnd === "number"
					? raw.regularPriceVnd
					: Number.NaN,
			promoPriceVnd:
				typeof raw.promoPriceVnd === "number" ? raw.promoPriceVnd : null,
			promoCondition:
				typeof raw.promoCondition === "string" ? raw.promoCondition : null,
			sourceNote: typeof raw.sourceNote === "string" ? raw.sourceNote : "",
			...(typeof raw.matchedPoiId === "string"
				? { matchedPoiId: raw.matchedPoiId }
				: raw.matchedPoiId === null
					? { matchedPoiId: null }
					: {}),
			...(typeof raw.outsideMapList === "boolean"
				? { outsideMapList: raw.outsideMapList }
				: {}),
			...(isPriceVerificationMethod(raw.verificationMethod)
				? { verificationMethod: raw.verificationMethod }
				: raw.verificationMethod === null
					? { verificationMethod: null }
					: {}),
			...(typeof raw.closedShop === "boolean"
				? { closedShop: raw.closedShop }
				: {}),
		};
		const check = validateObservation(candidate);
		if (!check.valid) {
			return {
				record: null,
				legacyNullDuration: false,
				rejection: {
					id: rawId,
					reason: "invalid_fields",
					detail: check.errors.join(" "),
				},
			};
		}
		return { record: candidate, legacyNullDuration: false, rejection: null };
	}

	if (kind === "competitor_profile") {
		const candidate: CompetitorProfileRecord = {
			kind: "competitor_profile",
			id: typeof raw.id === "string" ? raw.id : "",
			researchId: typeof raw.researchId === "string" ? raw.researchId : "",
			siteId: typeof raw.siteId === "string" ? raw.siteId : "",
			observedAt: typeof raw.observedAt === "string" ? raw.observedAt : "",
			sourceType: isSourceType(raw.sourceType) ? raw.sourceType : "field",
			consentSaved: Boolean(raw.consentSaved),
			shopName: typeof raw.shopName === "string" ? raw.shopName : "",
			...(typeof raw.matchedPoiId === "string"
				? { matchedPoiId: raw.matchedPoiId }
				: raw.matchedPoiId === null
					? { matchedPoiId: null }
					: {}),
			...(typeof raw.outsideMapList === "boolean"
				? { outsideMapList: raw.outsideMapList }
				: {}),
			operatingStatus: isCompetitorOperatingStatus(raw.operatingStatus)
				? raw.operatingStatus
				: ("invalid" as CompetitorOperatingStatus),
			priceTier: isCompetitorPriceTier(raw.priceTier)
				? raw.priceTier
				: ("invalid" as CompetitorPriceTier),
			typicalPriceVnd:
				typeof raw.typicalPriceVnd === "number"
					? raw.typicalPriceVnd
					: Number.NaN,
			...(typeof raw.seatingCapacity === "number"
				? { seatingCapacity: raw.seatingCapacity }
				: raw.seatingCapacity === null
					? { seatingCapacity: null }
					: {}),
			...(typeof raw.peakOccupancyPct === "number"
				? { peakOccupancyPct: raw.peakOccupancyPct }
				: raw.peakOccupancyPct === null
					? { peakOccupancyPct: null }
					: {}),
			...(typeof raw.ratingScore === "number"
				? { ratingScore: raw.ratingScore }
				: raw.ratingScore === null
					? { ratingScore: null }
					: {}),
			...(typeof raw.reviewCount === "number"
				? { reviewCount: raw.reviewCount }
				: raw.reviewCount === null
					? { reviewCount: null }
					: {}),
			...(isCompetitorRatingPlatform(raw.ratingPlatform)
				? { ratingPlatform: raw.ratingPlatform }
				: raw.ratingPlatform === null
					? { ratingPlatform: null }
					: {}),
			...(typeof raw.distanceM === "number"
				? { distanceM: raw.distanceM }
				: raw.distanceM === null
					? { distanceM: null }
					: {}),
			...(typeof raw.uspNote === "string"
				? { uspNote: raw.uspNote }
				: raw.uspNote === null
					? { uspNote: null }
					: {}),
			...(typeof raw.weaknessNote === "string"
				? { weaknessNote: raw.weaknessNote }
				: raw.weaknessNote === null
					? { weaknessNote: null }
					: {}),
		};
		const check = validateObservation(candidate);
		if (!check.valid) {
			return {
				record: null,
				legacyNullDuration: false,
				rejection: {
					id: rawId,
					reason: "invalid_fields",
					detail: check.errors.join(" "),
				},
			};
		}
		return { record: candidate, legacyNullDuration: false, rejection: null };
	}

	return {
		record: null,
		legacyNullDuration: false,
		rejection: {
			id: rawId,
			reason: "invalid_fields",
			detail: "Unknown observation kind.",
		},
	};
}

/**
 * Validate and classify a batch of raw observation records against an optional scope.
 * Never silently drops invalid, duplicate, or out-of-scope entries.
 */
export function validateAndClassifyBatch(
	records: readonly unknown[],
	scope?: ObservationScopeFilter,
): BatchClassificationResult {
	const valid: PrimaryObservation[] = [];
	const rejected: RejectedObservation[] = [];
	const seenIds = new Set<string>();

	for (const entry of records) {
		const normalized = normalizeLegacyRecord(entry, {
			allowLegacyNullDuration: true,
		});
		if (!normalized.record) {
			rejected.push(
				normalized.rejection ?? {
					id: extractRawId(entry),
					reason: "invalid_fields",
				},
			);
			continue;
		}
		const rec = normalized.record;
		if (
			scope &&
			((scope.researchId !== undefined &&
				rec.researchId !== scope.researchId) ||
				(scope.siteId !== undefined && rec.siteId !== scope.siteId) ||
				(scope.kind !== undefined && rec.kind !== scope.kind))
		) {
			rejected.push({
				id: rec.id,
				reason: "wrong_scope",
				detail: `Record (${rec.researchId}/${rec.siteId}/${rec.kind}) does not match expected scope.`,
			});
			continue;
		}
		if (seenIds.has(rec.id)) {
			rejected.push({
				id: rec.id,
				reason: "duplicate_id",
				detail: `Duplicate observation id "${rec.id}" in batch.`,
			});
			continue;
		}
		seenIds.add(rec.id);
		valid.push(rec);
	}

	return { valid, rejected };
}

/* --------------------------------------------------------- storage helpers */

export function loadSurveysFromStorage(
	storage: SurveyStorage | null | undefined,
): SurveyStorageLoadResult {
	if (!storage) {
		return {
			status: "empty",
			records: [],
			rawVersion: null,
			legacyNullDurationCount: 0,
			rejected: [],
		};
	}

	let raw: string | null = null;
	try {
		raw = storage.getItem(primarySurveyStorageKey);
	} catch {
		return {
			status: "empty",
			records: [],
			rawVersion: null,
			legacyNullDurationCount: 0,
			rejected: [],
		};
	}

	if (!raw) {
		return {
			status: "empty",
			records: [],
			rawVersion: null,
			legacyNullDurationCount: 0,
			rejected: [],
		};
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return {
			status: "corrupt",
			records: [],
			rawVersion: null,
			legacyNullDurationCount: 0,
			rejected: [],
		};
	}

	if (!isRecord(parsed)) {
		return {
			status: "corrupt",
			records: [],
			rawVersion: null,
			legacyNullDurationCount: 0,
			rejected: [],
		};
	}

	if (parsed.version !== SURVEY_STORAGE_VERSION) {
		return {
			status: "unknown_version",
			records: [],
			rawVersion: parsed.version,
			legacyNullDurationCount: 0,
			rejected: [],
		};
	}

	if (!Array.isArray(parsed.records)) {
		return {
			status: "corrupt",
			records: [],
			rawVersion: parsed.version,
			legacyNullDurationCount: 0,
			rejected: [],
		};
	}

	const records: PrimaryObservation[] = [];
	const rejected: RejectedObservation[] = [];
	const seenIds = new Set<string>();
	let legacyNullDurationCount = 0;

	for (const entry of parsed.records) {
		const normalized = normalizeLegacyRecord(entry, {
			allowLegacyNullDuration: true,
		});
		if (!normalized.record) {
			rejected.push(
				normalized.rejection ?? {
					id: extractRawId(entry),
					reason: "invalid_fields",
				},
			);
			continue;
		}
		if (seenIds.has(normalized.record.id)) {
			rejected.push({
				id: normalized.record.id,
				reason: "duplicate_id",
				detail: `Duplicate observation id "${normalized.record.id}" in storage.`,
			});
			continue;
		}
		seenIds.add(normalized.record.id);
		records.push(normalized.record);
		if (normalized.legacyNullDuration) {
			legacyNullDurationCount += 1;
		}
	}

	return {
		status: "ok",
		records,
		rawVersion: parsed.version,
		legacyNullDurationCount,
		rejected,
	};
}

/**
 * Persist observations to storage while respecting:
 * 1. `consent === false` -> never calls `storage.setItem`.
 * 2. Unknown existing storage version -> preserves raw payload without overwriting.
 */
export function saveSurveysToStorage(
	records: readonly PrimaryObservation[],
	consent: boolean,
	storage: SurveyStorage | null | undefined,
): SurveyStorageSaveResult {
	if (!consent) {
		return { saved: false, reason: "no_consent" };
	}
	if (!storage) {
		return { saved: false, reason: "storage_error" };
	}

	try {
		const existingRaw = storage.getItem(primarySurveyStorageKey);
		if (existingRaw) {
			let existingParsed: unknown;
			try {
				existingParsed = JSON.parse(existingRaw);
			} catch {
				return { saved: false, reason: "corrupt_storage_preserved" };
			}
			if (!isRecord(existingParsed)) {
				return { saved: false, reason: "corrupt_storage_preserved" };
			}
			if (
				!("version" in existingParsed) ||
				typeof existingParsed.version !== "number" ||
				!Number.isFinite(existingParsed.version)
			) {
				return {
					saved: false,
					reason: "corrupt_storage_preserved",
					rawVersion: existingParsed.version,
				};
			}
			if (existingParsed.version !== SURVEY_STORAGE_VERSION) {
				return {
					saved: false,
					reason: "unknown_version_preserved",
					rawVersion: existingParsed.version,
				};
			}
			if (!Array.isArray(existingParsed.records)) {
				return {
					saved: false,
					reason: "corrupt_storage_preserved",
					rawVersion: existingParsed.version,
				};
			}
		}
	} catch {
		return { saved: false, reason: "storage_error" };
	}

	try {
		const payload = JSON.stringify({
			version: SURVEY_STORAGE_VERSION,
			records,
		});
		storage.setItem(primarySurveyStorageKey, payload);
		return { saved: true, count: records.length };
	} catch {
		return { saved: false, reason: "storage_error" };
	}
}

/* ------------------------------------------- versioned JSON import/export */

/**
 * Export observations as a versioned JSON envelope.
 * Strips `interviewSummaryNote` by default (zero photos / zero PII).
 */
export function exportSurveysJson(
	records: readonly PrimaryObservation[],
	options?: { includePrivateNotes?: boolean },
): string {
	const includePrivateNotes = options?.includePrivateNotes === true;
	const sanitized = records.map((record) => {
		if (record.kind === "customer" && !includePrivateNotes) {
			const { interviewSummaryNote: _stripped, ...rest } = record;
			return rest;
		}
		return record;
	});

	return JSON.stringify(
		{
			version: SURVEY_STORAGE_VERSION,
			exportedAt: new Date().toISOString(),
			includePrivateNotes,
			records: sanitized,
		},
		null,
		2,
	);
}

/**
 * Parse and preview a versioned JSON import against existing records.
 * Classifies into toAdd, duplicates, conflicts, and rejected without mutating state.
 */
export function previewSurveysImport(
	rawJson: string,
	existingRecords: readonly PrimaryObservation[],
): SurveysImportPreview {
	let parsed: unknown;
	try {
		parsed = JSON.parse(rawJson);
	} catch {
		return {
			ok: false,
			version: null,
			toAdd: [],
			duplicates: [],
			conflicts: [],
			rejected: [],
			error: "Invalid JSON syntax.",
		};
	}

	if (!isRecord(parsed)) {
		return {
			ok: false,
			version: null,
			toAdd: [],
			duplicates: [],
			conflicts: [],
			rejected: [],
			error: "Import payload must be a JSON object.",
		};
	}

	if (parsed.version !== SURVEY_STORAGE_VERSION) {
		return {
			ok: false,
			version: typeof parsed.version === "number" ? parsed.version : null,
			toAdd: [],
			duplicates: [],
			conflicts: [],
			rejected: [],
			error: `Unsupported import version: ${String(parsed.version)}.`,
		};
	}

	if (!Array.isArray(parsed.records)) {
		return {
			ok: false,
			version: SURVEY_STORAGE_VERSION,
			toAdd: [],
			duplicates: [],
			conflicts: [],
			rejected: [],
			error: "Import payload is missing a records array.",
		};
	}

	const batch = validateAndClassifyBatch(parsed.records);
	const existingById = new Map<string, PrimaryObservation>(
		existingRecords.map((record) => [record.id, record]),
	);

	const toAdd: PrimaryObservation[] = [];
	const duplicates: PrimaryObservation[] = [];
	const conflicts: ImportConflictPair[] = [];

	for (const incoming of batch.valid) {
		const existing = existingById.get(incoming.id);
		if (!existing) {
			toAdd.push(incoming);
		} else if (
			canonicalRecordString(existing) === canonicalRecordString(incoming)
		) {
			duplicates.push(incoming);
		} else {
			conflicts.push({ existing, incoming });
		}
	}

	return {
		ok: true,
		version: SURVEY_STORAGE_VERSION,
		toAdd,
		duplicates,
		conflicts,
		rejected: batch.rejected,
	};
}

/**
 * Apply a previewed import to existing records.
 * Default strategy `"keep_existing"` never silently overwrites conflicting records.
 * Preserves IDs and source metadata.
 */
export function applySurveysImport(
	existingRecords: readonly PrimaryObservation[],
	preview: SurveysImportPreview,
	conflictStrategy: "keep_existing" | "replace_conflicts" = "keep_existing",
): PrimaryObservation[] {
	if (!preview.ok) return [...existingRecords];

	const next = [...existingRecords];
	if (conflictStrategy === "replace_conflicts") {
		const incomingById = new Map<string, PrimaryObservation>(
			preview.conflicts.map((pair) => [pair.incoming.id, pair.incoming]),
		);
		for (let i = 0; i < next.length; i += 1) {
			const current = next[i];
			if (!current) continue;
			const replacement = incomingById.get(current.id);
			if (replacement) {
				next[i] = replacement;
			}
		}
	}

	for (const added of preview.toAdd) {
		next.push(added);
	}
	return next;
}

const INDUSTRY_Q4_OVERRIDES: Record<string, { vi: string; en: string }> = {
	restaurant: {
		vi: "Nếu chọn giữa quán gần cách 3 phút giá 90.000đ/suất và quán xa cách 10 phút giá 65.000đ/suất, bạn chọn bên nào và vì sao?",
		en: "Between a 3-minute walk at 90,000 VND per meal and a 10-minute walk at 65,000 VND per meal, which would you pick and why?",
	},
	hotel: {
		vi: "Nếu chọn giữa khách sạn gần trung tâm cách 3 phút giá 900.000đ/đêm và lựa chọn xa hơn cách 10 phút giá 650.000đ/đêm, bạn chọn bên nào và vì sao?",
		en: "Between a hotel 3 minutes away at 900,000 VND per night and one 10 minutes away at 650,000 VND per night, which would you pick and why?",
	},
	school: {
		vi: "Nếu chọn giữa cơ sở gần cách 3 phút phí 300.000đ và cơ sở xa hơn cách 10 phút phí 200.000đ, bạn chọn bên nào và vì sao?",
		en: "Between a center 3 minutes away at 300,000 VND and one 10 minutes away at 200,000 VND, which would you pick and why?",
	},
	tourism: {
		vi: "Nếu chọn giữa dịch vụ gần điểm tham quan cách 3 phút giá 150.000đ và lựa chọn xa hơn cách 10 phút giá 100.000đ, bạn chọn bên nào và vì sao?",
		en: "Between a service 3 minutes from the attraction at 150,000 VND and one 10 minutes away at 100,000 VND, which would you pick and why?",
	},
};

export function getInterviewGuide(
	locale: Locale,
	industry?: string,
): InterviewGuide {
	const base = locale === "en" ? INTERVIEW_GUIDE_EN : INTERVIEW_GUIDE_VI;
	const normalized = industry?.trim().toLowerCase() ?? "";
	const override = INDUSTRY_Q4_OVERRIDES[normalized];
	if (!override) return base;
	return {
		...base,
		questions: base.questions.map((q) =>
			q.id === "q4" ? { ...q, question: override[locale] } : q,
		),
	};
}
