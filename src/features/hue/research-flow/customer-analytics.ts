/**
 * Hue Market Research — Phase 1 (P1): Customer analytics & pricing research.
 *
 * Pure module: no React, no DOM, no network calls.
 * Strictly separates individual responses from group_summary rows and gates
 * aggregate statistics behind `minSample` to avoid thin-sample hallucination.
 */

import { isValidHueObservedAt } from "./date-time";
import type {
	CustomerSegment,
	CustomerSurveyRecord,
	ObservationSourceType,
	PriceTradeoffChoice,
	PrimaryObservation,
	PurchaseChannel,
} from "./surveys";
import type { Locale } from "./types";

/* --------------------------------------------------------------- constants */

export const DISPLAY_MIN_SAMPLE = 5;
export const FIELD_TARGET_SAMPLE = 30;
export const PSM_RELIABILITY_THRESHOLD = 100;

/* ------------------------------------------------------------------- types */

export type SampleTier =
	| "empty"
	| "insufficient"
	| "exploratory"
	| "field_target";

export type TradeoffPreset = {
	industry: string;
	nearPriceVnd: number;
	walkPriceVnd: number;
	nearMinutes: number;
	walkMinutes: number;
	unitVi: string;
	unitEn: string;
};

export type SourceTypeResponseRate = {
	sourceType: ObservationSourceType;
	recordCount: number;
	totalAsked: number;
	totalValid: number;
	refusalCount: number;
	responseRatePct: number | null;
};

export type ResponseRateSummary = {
	totalAsked: number;
	totalValid: number;
	refusalCount: number;
	responseRatePct: number | null;
	bySourceType: readonly SourceTypeResponseRate[];
};

export type CrossTabEntry = {
	key: string;
	label: string;
	count: number;
	sharePct: number;
	medianSpendVnd: number | null;
	medianWtpVnd: number | null;
	avgFrequency: number | null;
};

export type CustomerCrossTabs = {
	status: "empty" | "insufficient_sample" | "ready";
	minSample: number;
	totalValid: number;
	byPurpose: readonly CrossTabEntry[] | null;
	byDayTimeSlot: readonly CrossTabEntry[] | null;
	byChannel: readonly CrossTabEntry[] | null;
	bySegment: readonly CrossTabEntry[] | null;
};

export type WtpDemandPoint = {
	priceVnd: number;
	willingCount: number;
	sharePct: number;
	revenueIndex: number;
};

export type WtpDemandCurveResult = {
	status: "empty" | "insufficient_sample" | "ready";
	minSample: number;
	responderCount: number;
	points: readonly WtpDemandPoint[];
	peakRevenuePoint: WtpDemandPoint | null;
	medianWtpVnd: number | null;
};

export type PsmSeriesPoint = {
	priceVnd: number;
	tooCheapPct: number;
	bargainPct: number;
	notCheapPct: number;
	expensivePct: number;
	notExpensivePct: number;
	tooExpensivePct: number;
};

export type VanWestendorpResult = {
	status: "empty" | "insufficient_sample" | "ready";
	minSample: number;
	responderCount: number;
	exploratoryWarning: boolean;
	points: readonly PsmSeriesPoint[];
	pmcVnd: number | null;
	pmeVnd: number | null;
	idpVnd: number | null;
	oppVnd: number | null;
	acceptableRangeVnd: readonly [number, number] | null;
};

export type NpsSummary = {
	status: "empty" | "insufficient_sample" | "ready";
	minSample: number;
	responderCount: number;
	promoters: number;
	passives: number;
	detractors: number;
	npsScore: number | null;
	meanScore: number | null;
};

export type ThemeTagSummaryEntry = {
	tag: string;
	normalizedKey: string;
	count: number;
	sharePct: number;
};

/* ----------------------------------------------------------------- helpers */

function normalizeToken(value: string): string {
	return value.trim().toLocaleLowerCase("vi-VN").replace(/\s+/g, " ");
}

function safeMin(minSample: number): number {
	return Number.isFinite(minSample) && minSample > 0 ? Math.ceil(minSample) : 1;
}

function getIndividualCustomerRows(
	records: readonly PrimaryObservation[],
): CustomerSurveyRecord[] {
	return records.filter(
		(row): row is CustomerSurveyRecord =>
			row.kind === "customer" &&
			row.sourceType !== "group_summary" &&
			isValidHueObservedAt(row.observedAt) &&
			row.validCount > 0,
	);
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
	return (findAt(totalWeight / 2) + findAt(totalWeight / 2 + 1)) / 2;
}

function computeWeightedMean(
	entries: readonly { value: number; weight: number }[],
): number | null {
	let sum = 0;
	let weight = 0;
	for (const entry of entries) {
		if (!Number.isFinite(entry.value) || entry.weight <= 0) continue;
		sum += entry.value * entry.weight;
		weight += entry.weight;
	}
	return weight > 0 ? sum / weight : null;
}

function formatVndShort(amount: number, locale: Locale): string {
	const k = Math.round(amount / 1000);
	if (amount >= 1000 && amount % 1000 === 0) {
		return locale === "en" ? `${k}k VND` : `${k}k đ`;
	}
	return `${new Intl.NumberFormat(locale === "en" ? "en-US" : "vi-VN").format(amount)} ${locale === "en" ? "VND" : "đ"}`;
}

/* ----------------------------------------------------- sample & tradeoffs */

export function classifySampleTier(
	validCount: number,
	minSample = DISPLAY_MIN_SAMPLE,
	fieldTarget = FIELD_TARGET_SAMPLE,
): SampleTier {
	const safeValid = Number.isFinite(validCount) ? Math.max(0, validCount) : 0;
	if (safeValid <= 0) return "empty";
	if (safeValid < safeMin(minSample)) return "insufficient";
	if (safeValid < Math.max(safeMin(minSample), fieldTarget)) {
		return "exploratory";
	}
	return "field_target";
}

const DEFAULT_TRADEOFF_PRESET: TradeoffPreset = {
	industry: "cafe",
	nearPriceVnd: 35_000,
	walkPriceVnd: 25_000,
	nearMinutes: 3,
	walkMinutes: 10,
	unitVi: "ly",
	unitEn: "cup",
};

const TRADEOFF_PRESETS: Record<string, TradeoffPreset> = {
	cafe: DEFAULT_TRADEOFF_PRESET,
	restaurant: {
		industry: "restaurant",
		nearPriceVnd: 90_000,
		walkPriceVnd: 65_000,
		nearMinutes: 3,
		walkMinutes: 10,
		unitVi: "suất",
		unitEn: "meal",
	},
	hotel: {
		industry: "hotel",
		nearPriceVnd: 900_000,
		walkPriceVnd: 650_000,
		nearMinutes: 3,
		walkMinutes: 10,
		unitVi: "đêm",
		unitEn: "night",
	},
	school: {
		industry: "school",
		nearPriceVnd: 300_000,
		walkPriceVnd: 200_000,
		nearMinutes: 3,
		walkMinutes: 10,
		unitVi: "buổi/gói",
		unitEn: "session",
	},
	tourism: {
		industry: "tourism",
		nearPriceVnd: 150_000,
		walkPriceVnd: 100_000,
		nearMinutes: 3,
		walkMinutes: 10,
		unitVi: "lượt",
		unitEn: "visit",
	},
};

export function getTradeoffPreset(industry?: string): TradeoffPreset {
	const key = industry?.trim().toLowerCase() ?? "cafe";
	return TRADEOFF_PRESETS[key] ?? DEFAULT_TRADEOFF_PRESET;
}

export function formatTradeoffChoiceLabel(
	choice: PriceTradeoffChoice,
	locale: Locale,
	industry?: string,
): string {
	const preset = getTradeoffPreset(industry);
	if (choice === "near_35k") {
		const price = formatVndShort(preset.nearPriceVnd, locale);
		return locale === "en"
			? `Closer (${preset.nearMinutes}m walk) — ${price}`
			: `Gần (${preset.nearMinutes} phút) — ${price}`;
	}
	if (choice === "walk_25k") {
		const price = formatVndShort(preset.walkPriceVnd, locale);
		return locale === "en"
			? `Walk further (${preset.walkMinutes}m) — ${price}`
			: `Đi xa hơn (${preset.walkMinutes} phút) — ${price}`;
	}
	return locale === "en" ? "Neither / unsure" : "Không chọn bên nào";
}

/* ----------------------------------------------------------- response rate */

export function computeResponseRate(
	records: readonly PrimaryObservation[],
): ResponseRateSummary {
	const bySource = new Map<
		ObservationSourceType,
		{ recordCount: number; totalAsked: number; totalValid: number }
	>();

	let totalAsked = 0;
	let totalValid = 0;

	for (const row of records) {
		if (row.kind !== "customer" || !isValidHueObservedAt(row.observedAt)) {
			continue;
		}
		const asked = Math.max(0, row.askedCount);
		const valid = Math.max(0, row.validCount);

		const entry = bySource.get(row.sourceType) ?? {
			recordCount: 0,
			totalAsked: 0,
			totalValid: 0,
		};
		entry.recordCount += 1;
		entry.totalAsked += asked;
		entry.totalValid += valid;
		bySource.set(row.sourceType, entry);

		if (row.sourceType !== "group_summary") {
			totalAsked += asked;
			totalValid += valid;
		}
	}

	const refusalCount = Math.max(0, totalAsked - totalValid);
	const responseRatePct =
		totalAsked > 0 ? (totalValid / totalAsked) * 100 : null;

	const bySourceType: SourceTypeResponseRate[] = [...bySource.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([sourceType, stats]) => ({
			sourceType,
			recordCount: stats.recordCount,
			totalAsked: stats.totalAsked,
			totalValid: stats.totalValid,
			refusalCount: Math.max(0, stats.totalAsked - stats.totalValid),
			responseRatePct:
				stats.totalAsked > 0
					? (stats.totalValid / stats.totalAsked) * 100
					: null,
		}));

	return {
		totalAsked,
		totalValid,
		refusalCount,
		responseRatePct,
		bySourceType,
	};
}

/* -------------------------------------------------------------- cross tabs */

type CrossTabAccumulator = {
	key: string;
	label: string;
	count: number;
	spends: { value: number; weight: number }[];
	wtps: { value: number; weight: number }[];
	freqs: { value: number; weight: number }[];
};

function pushCrossTab(
	map: Map<string, CrossTabAccumulator>,
	key: string,
	label: string,
	row: CustomerSurveyRecord,
): void {
	const weight = row.validCount;
	let acc = map.get(key);
	if (!acc) {
		acc = { key, label, count: 0, spends: [], wtps: [], freqs: [] };
		map.set(key, acc);
	}
	acc.count += weight;
	if (row.recentSpendVnd !== null && Number.isFinite(row.recentSpendVnd)) {
		acc.spends.push({ value: row.recentSpendVnd, weight });
	}
	if (
		row.willingnessToPayVnd !== undefined &&
		row.willingnessToPayVnd !== null &&
		Number.isFinite(row.willingnessToPayVnd)
	) {
		acc.wtps.push({ value: row.willingnessToPayVnd, weight });
	}
	if (row.weeklyFrequency !== null && Number.isFinite(row.weeklyFrequency)) {
		acc.freqs.push({ value: row.weeklyFrequency, weight });
	}
}

function finalizeCrossTab(
	map: Map<string, CrossTabAccumulator>,
	totalValid: number,
): CrossTabEntry[] {
	return [...map.values()]
		.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
		.map((acc) => ({
			key: acc.key,
			label: acc.label,
			count: acc.count,
			sharePct: totalValid > 0 ? (acc.count / totalValid) * 100 : 0,
			medianSpendVnd: computeWeightedMedian(acc.spends),
			medianWtpVnd: computeWeightedMedian(acc.wtps),
			avgFrequency: computeWeightedMean(acc.freqs),
		}));
}

export function computeCustomerCrossTabs(
	records: readonly PrimaryObservation[],
	minSample = DISPLAY_MIN_SAMPLE,
): CustomerCrossTabs {
	const threshold = safeMin(minSample);
	const rows = getIndividualCustomerRows(records);
	const totalValid = rows.reduce((sum, row) => sum + row.validCount, 0);

	if (rows.length === 0) {
		return {
			status: "empty",
			minSample: threshold,
			totalValid: 0,
			byPurpose: null,
			byDayTimeSlot: null,
			byChannel: null,
			bySegment: null,
		};
	}

	if (totalValid < threshold) {
		return {
			status: "insufficient_sample",
			minSample: threshold,
			totalValid,
			byPurpose: null,
			byDayTimeSlot: null,
			byChannel: null,
			bySegment: null,
		};
	}

	const purposeMap = new Map<string, CrossTabAccumulator>();
	const slotMap = new Map<string, CrossTabAccumulator>();
	const channelMap = new Map<string, CrossTabAccumulator>();
	const segmentMap = new Map<string, CrossTabAccumulator>();

	const channelLabels: Record<PurchaseChannel, string> = {
		in_store: "in_store",
		app: "app",
	};

	const segmentLabels: Record<CustomerSegment, string> = {
		local_resident: "local_resident",
		student: "student",
		office_worker: "office_worker",
		domestic_tourist: "domestic_tourist",
		international_tourist: "international_tourist",
	};

	for (const row of rows) {
		const purpose = row.purpose.trim();
		const purposeKey = purpose ? normalizeToken(purpose) : "unspecified";
		pushCrossTab(purposeMap, purposeKey, purpose || "unspecified", row);

		const slotKey =
			row.dayType && row.timeSlot
				? `${row.dayType}_${row.timeSlot}`
				: "unspecified";
		pushCrossTab(slotMap, slotKey, slotKey, row);

		const chanKey = row.channel ? channelLabels[row.channel] : "unspecified";
		pushCrossTab(channelMap, chanKey, chanKey, row);

		const segKey = row.customerSegment
			? segmentLabels[row.customerSegment]
			: "unspecified";
		pushCrossTab(segmentMap, segKey, segKey, row);
	}

	return {
		status: "ready",
		minSample: threshold,
		totalValid,
		byPurpose: finalizeCrossTab(purposeMap, totalValid),
		byDayTimeSlot: finalizeCrossTab(slotMap, totalValid),
		byChannel: finalizeCrossTab(channelMap, totalValid),
		bySegment: finalizeCrossTab(segmentMap, totalValid),
	};
}

/* -------------------------------------------------------- WTP demand curve */

export function computeWtpDemandCurve(
	records: readonly PrimaryObservation[],
	minSample = DISPLAY_MIN_SAMPLE,
): WtpDemandCurveResult {
	const threshold = safeMin(minSample);
	const rows = getIndividualCustomerRows(records);
	const entries: { value: number; weight: number }[] = [];

	for (const row of rows) {
		if (
			row.willingnessToPayVnd !== undefined &&
			row.willingnessToPayVnd !== null &&
			Number.isFinite(row.willingnessToPayVnd) &&
			row.willingnessToPayVnd >= 0
		) {
			entries.push({ value: row.willingnessToPayVnd, weight: row.validCount });
		}
	}

	const responderCount = entries.reduce((sum, entry) => sum + entry.weight, 0);

	if (responderCount === 0) {
		return {
			status: "empty",
			minSample: threshold,
			responderCount: 0,
			points: [],
			peakRevenuePoint: null,
			medianWtpVnd: null,
		};
	}

	if (responderCount < threshold) {
		return {
			status: "insufficient_sample",
			minSample: threshold,
			responderCount,
			points: [],
			peakRevenuePoint: null,
			medianWtpVnd: null,
		};
	}

	const distinctPrices = [...new Set(entries.map((entry) => entry.value))].sort(
		(a, b) => a - b,
	);

	const points: WtpDemandPoint[] = distinctPrices.map((priceVnd) => {
		const willingCount = entries.reduce(
			(sum, entry) => (entry.value >= priceVnd ? sum + entry.weight : sum),
			0,
		);
		const share = willingCount / responderCount;
		return {
			priceVnd,
			willingCount,
			sharePct: share * 100,
			revenueIndex: priceVnd * share,
		};
	});

	let peakRevenuePoint: WtpDemandPoint | null = null;
	for (const point of points) {
		if (
			!peakRevenuePoint ||
			point.revenueIndex > peakRevenuePoint.revenueIndex ||
			(point.revenueIndex === peakRevenuePoint.revenueIndex &&
				point.priceVnd > peakRevenuePoint.priceVnd)
		) {
			peakRevenuePoint = point;
		}
	}

	return {
		status: "ready",
		minSample: threshold,
		responderCount,
		points,
		peakRevenuePoint,
		medianWtpVnd: computeWeightedMedian(entries),
	};
}

/* ----------------------------------------------------- Van Westendorp PSM */

type PsmRow = {
	tooCheap: number;
	bargain: number;
	expensive: number;
	tooExpensive: number;
	weight: number;
};

function findCrossingPrice(
	points: readonly PsmSeriesPoint[],
	getDecreasing: (p: PsmSeriesPoint) => number,
	getIncreasing: (p: PsmSeriesPoint) => number,
): number | null {
	if (points.length === 0) return null;
	for (let i = 0; i < points.length; i += 1) {
		const cur = points[i];
		if (!cur) continue;
		const diffCur = getDecreasing(cur) - getIncreasing(cur);
		if (diffCur === 0) return cur.priceVnd;
		if (i > 0 && diffCur < 0) {
			const prev = points[i - 1];
			if (!prev) continue;
			const diffPrev = getDecreasing(prev) - getIncreasing(prev);
			if (diffPrev >= 0) {
				const denom = diffPrev - diffCur;
				if (denom === 0) return cur.priceVnd;
				const t = diffPrev / denom;
				return prev.priceVnd + t * (cur.priceVnd - prev.priceVnd);
			}
		}
	}
	return null;
}

export function computeVanWestendorpPsm(
	records: readonly PrimaryObservation[],
	minSample = DISPLAY_MIN_SAMPLE,
): VanWestendorpResult {
	const threshold = safeMin(minSample);
	const rows = getIndividualCustomerRows(records);
	const psmRows: PsmRow[] = [];

	for (const row of rows) {
		const tc = row.psmTooCheapVnd;
		const bg = row.psmBargainVnd;
		const ex = row.psmExpensiveVnd;
		const te = row.psmTooExpensiveVnd;
		if (
			typeof tc !== "number" ||
			typeof bg !== "number" ||
			typeof ex !== "number" ||
			typeof te !== "number"
		) {
			continue;
		}
		if (
			!Number.isFinite(tc) ||
			!Number.isFinite(bg) ||
			!Number.isFinite(ex) ||
			!Number.isFinite(te) ||
			tc < 0 ||
			te <= 0 ||
			tc > bg ||
			bg > ex ||
			ex > te
		) {
			continue;
		}
		psmRows.push({
			tooCheap: tc,
			bargain: bg,
			expensive: ex,
			tooExpensive: te,
			weight: row.validCount,
		});
	}

	const responderCount = psmRows.reduce((sum, r) => sum + r.weight, 0);
	const exploratoryWarning = responderCount < PSM_RELIABILITY_THRESHOLD;

	if (responderCount === 0) {
		return {
			status: "empty",
			minSample: threshold,
			responderCount: 0,
			exploratoryWarning: true,
			points: [],
			pmcVnd: null,
			pmeVnd: null,
			idpVnd: null,
			oppVnd: null,
			acceptableRangeVnd: null,
		};
	}

	if (responderCount < threshold) {
		return {
			status: "insufficient_sample",
			minSample: threshold,
			responderCount,
			exploratoryWarning,
			points: [],
			pmcVnd: null,
			pmeVnd: null,
			idpVnd: null,
			oppVnd: null,
			acceptableRangeVnd: null,
		};
	}

	const priceSet = new Set<number>();
	for (const r of psmRows) {
		priceSet.add(r.tooCheap);
		priceSet.add(r.bargain);
		priceSet.add(r.expensive);
		priceSet.add(r.tooExpensive);
	}
	const sortedPrices = [...priceSet].sort((a, b) => a - b);

	const points: PsmSeriesPoint[] = sortedPrices.map((priceVnd) => {
		let tcWeight = 0;
		let bgWeight = 0;
		let exWeight = 0;
		let teWeight = 0;
		for (const r of psmRows) {
			if (r.tooCheap >= priceVnd) tcWeight += r.weight;
			if (r.bargain >= priceVnd) bgWeight += r.weight;
			if (r.expensive <= priceVnd) exWeight += r.weight;
			if (r.tooExpensive <= priceVnd) teWeight += r.weight;
		}
		const tooCheapPct = (tcWeight / responderCount) * 100;
		const bargainPct = (bgWeight / responderCount) * 100;
		const expensivePct = (exWeight / responderCount) * 100;
		const tooExpensivePct = (teWeight / responderCount) * 100;
		return {
			priceVnd,
			tooCheapPct,
			bargainPct,
			notCheapPct: 100 - bargainPct,
			expensivePct,
			notExpensivePct: 100 - expensivePct,
			tooExpensivePct,
		};
	});

	const pmcVnd = findCrossingPrice(
		points,
		(p) => p.tooCheapPct,
		(p) => p.notCheapPct,
	);
	const pmeVnd = findCrossingPrice(
		points,
		(p) => p.notExpensivePct,
		(p) => p.tooExpensivePct,
	);
	const idpVnd = findCrossingPrice(
		points,
		(p) => p.bargainPct,
		(p) => p.expensivePct,
	);
	const oppVnd = findCrossingPrice(
		points,
		(p) => p.tooCheapPct,
		(p) => p.tooExpensivePct,
	);
	const acceptableRangeVnd: readonly [number, number] | null =
		pmcVnd !== null && pmeVnd !== null && pmcVnd <= pmeVnd
			? [pmcVnd, pmeVnd]
			: null;

	return {
		status: "ready",
		minSample: threshold,
		responderCount,
		exploratoryWarning,
		points,
		pmcVnd,
		pmeVnd,
		idpVnd,
		oppVnd,
		acceptableRangeVnd,
	};
}

/* --------------------------------------------------------------------- NPS */

export function computeNpsSummary(
	records: readonly PrimaryObservation[],
	minSample = DISPLAY_MIN_SAMPLE,
): NpsSummary {
	const threshold = safeMin(minSample);
	const rows = getIndividualCustomerRows(records);
	let promoters = 0;
	let passives = 0;
	let detractors = 0;
	let scoreSum = 0;
	let responderCount = 0;

	for (const row of rows) {
		const score = row.incumbentNps;
		if (
			typeof score !== "number" ||
			!Number.isInteger(score) ||
			score < 0 ||
			score > 10
		) {
			continue;
		}
		const weight = row.validCount;
		responderCount += weight;
		scoreSum += score * weight;
		if (score >= 9) promoters += weight;
		else if (score >= 7) passives += weight;
		else detractors += weight;
	}

	if (responderCount === 0) {
		return {
			status: "empty",
			minSample: threshold,
			responderCount: 0,
			promoters: 0,
			passives: 0,
			detractors: 0,
			npsScore: null,
			meanScore: null,
		};
	}

	if (responderCount < threshold) {
		return {
			status: "insufficient_sample",
			minSample: threshold,
			responderCount,
			promoters,
			passives,
			detractors,
			npsScore: null,
			meanScore: null,
		};
	}

	return {
		status: "ready",
		minSample: threshold,
		responderCount,
		promoters,
		passives,
		detractors,
		npsScore: Math.round(((promoters - detractors) / responderCount) * 100),
		meanScore: scoreSum / responderCount,
	};
}

/* -------------------------------------------------------------- theme tags */

export function summarizeThemeTags(
	records: readonly PrimaryObservation[],
): ThemeTagSummaryEntry[] {
	const rows = getIndividualCustomerRows(records);
	const map = new Map<string, { tag: string; count: number }>();
	let totalValid = 0;

	for (const row of rows) {
		totalValid += row.validCount;
		if (!Array.isArray(row.themeTags) || row.themeTags.length === 0) continue;
		const seenInRow = new Set<string>();
		for (const rawTag of row.themeTags) {
			if (typeof rawTag !== "string") continue;
			const trimmed = rawTag.trim();
			if (trimmed.length === 0 || trimmed.length > 60) continue;
			const key = normalizeToken(trimmed);
			if (seenInRow.has(key)) continue;
			seenInRow.add(key);
			const prev = map.get(key);
			if (prev) {
				prev.count += row.validCount;
			} else {
				map.set(key, { tag: trimmed, count: row.validCount });
			}
		}
	}

	return [...map.entries()]
		.map(([normalizedKey, entry]) => ({
			tag: entry.tag,
			normalizedKey,
			count: entry.count,
			sharePct: totalValid > 0 ? (entry.count / totalValid) * 100 : 0,
		}))
		.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}
