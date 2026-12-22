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

import type { Locale } from "./types";

/* ------------------------------------------------------------------- types */

export type ObservationSourceType =
	| "field"
	| "remote_interview"
	| "public_menu"
	| "group_summary";

export type PurchaseChannel = "in_store" | "app";

export type PriceTradeoffChoice = "near_35k" | "walk_25k" | "neither";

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
};

export type PrimaryObservation =
	| CustomerSurveyRecord
	| PriceObservationRecord
	| TrafficCountRecord;

export type ObservationScopeFilter = {
	researchId?: string;
	siteId?: string;
	kind?: PrimaryObservation["kind"];
};

export type UpsertResult =
	| { ok: true; records: PrimaryObservation[]; updated: boolean }
	| { ok: false; error: string; records: PrimaryObservation[] };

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
	topPurpose: string | null;
	channelCounts: Record<PurchaseChannel, number> | null;
	tradeoffCounts: Record<PriceTradeoffChoice, number> | null;
	note: string;
};

export type PriceGroupSummary = {
	groupKey: string;
	itemName: string;
	servingSize: string;
	channel: PurchaseChannel;
	observationCount: number;
	medianRegularPriceVnd: number;
	minRegularPriceVnd: number;
	maxRegularPriceVnd: number;
	promoCount: number;
};

export type SurveyStorageLoadResult = {
	status: "ok" | "empty" | "unknown_version" | "corrupt";
	records: PrimaryObservation[];
	rawVersion: unknown;
	legacyNullDurationCount: number;
};

export type SurveyStorageSaveResult =
	| { saved: true; count: number }
	| {
			saved: false;
			reason: "no_consent" | "unknown_version_preserved" | "storage_error";
			rawVersion?: unknown;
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

export const INTERVIEW_GUIDE_VI: InterviewGuide = {
	title: "Hướng dẫn khảo sát 4 câu hỏi chuẩn",
	noPiiReminder:
		"Không ghi tên, số điện thoại, email hay tọa độ cá nhân người trả lời.",
	fieldProtocol:
		"Khảo sát tại chỗ: đứng đúng mốc quan sát, hỏi ngắn gọn tối đa 60 giây, ghi rõ cả số người được hỏi lẫn số phiếu hợp lệ.",
	remoteProtocol:
		"Phỏng vấn từ xa: chọn nguồn remote_interview, hỏi cùng bộ 4 câu và ghi lại phương pháp chọn mẫu để tránh thiên lệch.",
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
			note: "Tách rõ mua tại quán (in_store) và đặt qua ứng dụng (app).",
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
		"Remote interview: tag sourceType as remote_interview, use the exact same 4 questions, and document the sampling method.",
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
			note: "Separate in-store purchases (in_store) from app orders (app).",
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

function normalizeToken(value: string): string {
	return value.trim().toLocaleLowerCase("vi-VN").replace(/\s+/g, " ");
}

function computeMedian(values: readonly number[]): number | null {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	if (sorted.length % 2 === 1) {
		return sorted[mid] ?? null;
	}
	const left = sorted[mid - 1];
	const right = sorted[mid];
	if (left === undefined || right === undefined) return null;
	return (left + right) / 2;
}

function validateBase(record: PrimaryObservation): string[] {
	const errors: string[] = [];
	if (!isNonEmptyString(record.id)) errors.push("Missing observation id.");
	if (!isNonEmptyString(record.researchId)) errors.push("Missing researchId.");
	if (!isNonEmptyString(record.siteId)) errors.push("Missing siteId.");
	if (!isNonEmptyString(record.observedAt))
		errors.push("Missing observedAt date.");
	if (!isSourceType(record.sourceType)) errors.push("Invalid sourceType.");
	return errors;
}

export function validateObservation(
	record: PrimaryObservation,
	options?: { allowLegacyNullDuration?: boolean },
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
		if (record.channel !== null && !isPurchaseChannel(record.channel)) {
			errors.push("Invalid purchase channel.");
		}
		if (
			record.tradeoffChoice !== null &&
			!isTradeoffChoice(record.tradeoffChoice)
		) {
			errors.push("Invalid tradeoffChoice.");
		}
	} else if (record.kind === "price") {
		if (!isNonEmptyString(record.shopName)) errors.push("Missing shopName.");
		if (!isNonEmptyString(record.itemName)) errors.push("Missing itemName.");
		if (!isNonEmptyString(record.servingSize))
			errors.push("Missing servingSize.");
		if (!isPurchaseChannel(record.channel)) errors.push("Invalid channel.");
		if (!isPositiveFinite(record.regularPriceVnd)) {
			errors.push("regularPriceVnd must be greater than 0.");
		}
		if (
			record.promoPriceVnd !== undefined &&
			record.promoPriceVnd !== null &&
			!isPositiveFinite(record.promoPriceVnd)
		) {
			errors.push("promoPriceVnd must be greater than 0 when provided.");
		}
	} else if (record.kind === "traffic") {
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
	} else {
		errors.push("Unknown observation kind.");
	}

	return { valid: errors.length === 0, errors };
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

/**
 * Summarize customer survey records ONLY (ignores price & traffic rows).
 * - Never sums group_summary counts onto individual responses.
 * - Never averages pre-computed medians.
 * - Blocks aggregate stats until individual valid responses >= minSample.
 */
export function summarizeCustomerSurvey(
	records: readonly PrimaryObservation[],
	minSample: number,
): CustomerSurveySummary {
	const safeMinSample =
		Number.isFinite(minSample) && minSample > 0 ? Math.ceil(minSample) : 1;

	const customerRecords = records.filter(
		(item): item is CustomerSurveyRecord => item.kind === "customer",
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
			topPurpose: null,
			channelCounts: null,
			tradeoffCounts: null,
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
			topPurpose: null,
			channelCounts: null,
			tradeoffCounts: null,
			note: mixedSummaryAndIndividual
				? `Đang có ${individualValidCount}/${safeMinSample} phiếu lẻ và ${groupSummaryValidCount} phiếu tổng hợp nhóm (không cộng gộp) — chặn thống kê chi tiết.`
				: `Chưa đủ mẫu (${individualValidCount}/${safeMinSample} phiếu hợp lệ) — chặn thống kê chi tiết.`,
		};
	}

	const spends: number[] = [];
	const freqs: number[] = [];
	const purposeCounts = new Map<string, number>();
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
		if (row.recentSpendVnd !== null) {
			spends.push(row.recentSpendVnd);
		}
		if (row.weeklyFrequency !== null) {
			freqs.push(row.weeklyFrequency);
		}
		const trimmedPurpose = row.purpose.trim();
		if (trimmedPurpose.length > 0) {
			const weight = row.validCount;
			purposeCounts.set(
				trimmedPurpose,
				(purposeCounts.get(trimmedPurpose) ?? 0) + weight,
			);
		}
		if (row.channel !== null) {
			channelCounts[row.channel] += row.validCount;
		}
		if (row.tradeoffChoice !== null) {
			tradeoffCounts[row.tradeoffChoice] += row.validCount;
		}
	}

	let topPurpose: string | null = null;
	let topCount = 0;
	for (const [purpose, count] of purposeCounts.entries()) {
		if (count > topCount) {
			topPurpose = purpose;
			topCount = count;
		}
	}

	return {
		status: "ready",
		minSample: safeMinSample,
		individualRecordCount: individual.length,
		individualValidCount,
		individualAskedCount,
		groupSummaryRecordCount: summaries.length,
		groupSummaryValidCount,
		mixedSummaryAndIndividual,
		medianSpendVnd: computeMedian(spends),
		medianFrequency: computeMedian(freqs),
		topPurpose,
		channelCounts,
		tradeoffCounts,
		note: mixedSummaryAndIndividual
			? `Đã đạt ngưỡng từ phiếu lẻ (${individualValidCount}/${safeMinSample}); ${groupSummaryValidCount} phiếu tổng hợp nhóm được tách riêng.`
			: `Đã đạt ngưỡng mẫu từ phiếu lẻ (${individualValidCount}/${safeMinSample}).`,
	};
}

/**
 * Group competitor price observations strictly by normalized
 * (itemName, servingSize, channel) so Size M and Size L never merge.
 */
export function summarizePriceObservations(
	records: readonly PrimaryObservation[],
): PriceGroupSummary[] {
	const priceRecords = records.filter(
		(item): item is PriceObservationRecord => item.kind === "price",
	);
	const buckets = new Map<
		string,
		{
			itemName: string;
			servingSize: string;
			channel: PurchaseChannel;
			prices: number[];
			promoCount: number;
		}
	>();

	for (const row of priceRecords) {
		const groupKey = [
			normalizeToken(row.itemName),
			normalizeToken(row.servingSize),
			row.channel,
		].join("::");
		const existing = buckets.get(groupKey);
		const hasPromo =
			row.promoPriceVnd !== undefined && row.promoPriceVnd !== null;
		if (existing) {
			existing.prices.push(row.regularPriceVnd);
			if (hasPromo) existing.promoCount += 1;
		} else {
			buckets.set(groupKey, {
				itemName: row.itemName.trim(),
				servingSize: row.servingSize.trim(),
				channel: row.channel,
				prices: [row.regularPriceVnd],
				promoCount: hasPromo ? 1 : 0,
			});
		}
	}

	return [...buckets.entries()].map(([groupKey, bucket]) => {
		const sorted = [...bucket.prices].sort((a, b) => a - b);
		return {
			groupKey,
			itemName: bucket.itemName,
			servingSize: bucket.servingSize,
			channel: bucket.channel,
			observationCount: sorted.length,
			medianRegularPriceVnd: computeMedian(sorted) ?? 0,
			minRegularPriceVnd: sorted[0] ?? 0,
			maxRegularPriceVnd: sorted[sorted.length - 1] ?? 0,
			promoCount: bucket.promoCount,
		};
	});
}

/**
 * Convert a traffic count into people/hour.
 * Returns null if durationMinutes is null, non-finite, or <= 0.
 * Footfall is NEVER equated to orders.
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

/* --------------------------------------------------------- storage helpers */

function normalizeLegacyRecord(raw: unknown): {
	record: PrimaryObservation | null;
	legacyNullDuration: boolean;
} {
	if (!isRecord(raw)) return { record: null, legacyNullDuration: false };

	const kind = raw.kind;
	if (kind === "traffic") {
		const missingDuration =
			raw.durationMinutes === undefined || raw.durationMinutes === null;
		const parsedDuration = missingDuration
			? null
			: typeof raw.durationMinutes === "number"
				? raw.durationMinutes
				: null;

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
		};

		const check = validateObservation(candidate, {
			allowLegacyNullDuration: true,
		});
		return check.valid
			? { record: candidate, legacyNullDuration: missingDuration }
			: { record: null, legacyNullDuration: false };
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
		};
		const check = validateObservation(candidate);
		return check.valid
			? { record: candidate, legacyNullDuration: false }
			: { record: null, legacyNullDuration: false };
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
		};
		const check = validateObservation(candidate);
		return check.valid
			? { record: candidate, legacyNullDuration: false }
			: { record: null, legacyNullDuration: false };
	}

	return { record: null, legacyNullDuration: false };
}

export function loadSurveysFromStorage(
	storage: SurveyStorage | null | undefined,
): SurveyStorageLoadResult {
	if (!storage) {
		return {
			status: "empty",
			records: [],
			rawVersion: null,
			legacyNullDurationCount: 0,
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
		};
	}

	if (!raw) {
		return {
			status: "empty",
			records: [],
			rawVersion: null,
			legacyNullDurationCount: 0,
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
		};
	}

	if (!isRecord(parsed)) {
		return {
			status: "corrupt",
			records: [],
			rawVersion: null,
			legacyNullDurationCount: 0,
		};
	}

	if (parsed.version !== SURVEY_STORAGE_VERSION) {
		return {
			status: "unknown_version",
			records: [],
			rawVersion: parsed.version,
			legacyNullDurationCount: 0,
		};
	}

	if (!Array.isArray(parsed.records)) {
		return {
			status: "corrupt",
			records: [],
			rawVersion: parsed.version,
			legacyNullDurationCount: 0,
		};
	}

	const records: PrimaryObservation[] = [];
	let legacyNullDurationCount = 0;
	for (const entry of parsed.records) {
		const normalized = normalizeLegacyRecord(entry);
		if (normalized.record) {
			records.push(normalized.record);
			if (normalized.legacyNullDuration) {
				legacyNullDurationCount += 1;
			}
		}
	}

	return {
		status: "ok",
		records,
		rawVersion: parsed.version,
		legacyNullDurationCount,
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
			const existingParsed: unknown = JSON.parse(existingRaw);
			if (
				isRecord(existingParsed) &&
				"version" in existingParsed &&
				existingParsed.version !== SURVEY_STORAGE_VERSION
			) {
				return {
					saved: false,
					reason: "unknown_version_preserved",
					rawVersion: existingParsed.version,
				};
			}
		}
	} catch {
		// Unparseable existing payload does not carry a valid version marker; proceed.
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

export function getInterviewGuide(locale: Locale): InterviewGuide {
	return locale === "en" ? INTERVIEW_GUIDE_EN : INTERVIEW_GUIDE_VI;
}
