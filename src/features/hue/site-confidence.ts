/**
 * P0-02 — Site confidence indicator and Empirical-Bayes competition smoothing
 * for Huế Top 5 ranking (`hue-top-ranking.v3-smoothed`).
 *
 * Pure module: no React, no DOM, no network. Never modifies `site-score.ts`
 * (`hue-site-score.v2`); callers retain `result.scoreRaw` alongside the
 * smoothed ranking score so v2 vs v3 comparisons remain transparent.
 */

import type { Locale } from "./competition";
import type { EnrichedSiteResult, Pillars } from "./site-score";

export const TOP_RANKING_FORMULA_VERSION = "hue-top-ranking.v3-smoothed";

/** Empirical-Bayes prior pseudo-count controlling shrinkage speed. */
export const DEFAULT_SMOOTHING_K = 5;

/** Conservative lower-tail competition percentile prior when recorded same-industry POIs -> 0. */
export const DEFAULT_COMPETITION_PRIOR = 20;

export const CONFIDENCE_MEDIUM_MIN_MATCHED = 5;
export const CONFIDENCE_HIGH_MIN_MATCHED = 10;
export const CONFIDENCE_MEDIUM_MIN_SAMPLE = 10;
export const CONFIDENCE_HIGH_MIN_SAMPLE = 15;

const MATCHED_SATURATION = 15;
const SAMPLE_SATURATION = 30;

export type ConfidenceTier = "high" | "medium" | "low";

export type SiteConfidence = {
	/** Continuous confidence index in [0, 100]. */
	score: number;
	/** Discrete evidence tier governing Top 5 separation. */
	tier: ConfidenceTier;
	/** Machine-readable explanation codes for UI/PDF transparency. */
	reasons: string[];
	/** Recorded same-industry POIs within the analysis radius. */
	recordedSameIndustry: number;
	/** Total recorded POIs (all categories) within the analysis radius. */
	referencePoiCount: number;
};

export type SmoothingOptions = {
	/** Pseudo-count parameter `k` in `w = n / (n + k)` (default `5`). */
	k?: number;
	/** Conservative lower-tail prior competition percentile cap when `n = 0` (default `20`). */
	priorCompetitionPct?: number;
};

export type SmoothedScoreBreakdown = {
	rankingFormulaVersion: typeof TOP_RANKING_FORMULA_VERSION;
	/** Unmodified `hue-site-score.v2` weighted raw score. */
	rawScore: number;
	/** Weighted score using Empirical-Bayes smoothed competition percentile. */
	smoothedScore: number;
	rawCompetitionPct: number;
	smoothedCompetitionPct: number;
	/** Shrinkage weight `w = n / (n + k)` in `[0, 1]`. */
	shrinkageWeight: number;
	priorCompetitionPct: number;
	smoothingK: number;
};

const TIER_LABELS: Record<ConfidenceTier, Record<Locale, string>> = {
	high: { vi: "Tin cậy cao", en: "High confidence" },
	medium: { vi: "Trung bình", en: "Medium confidence" },
	low: { vi: "Bằng chứng mỏng", en: "Low evidence" },
};

const REASON_LABELS: Record<string, Record<Locale, string>> = {
	"adequate-sample": {
		vi: "Đủ dữ liệu POI cùng ngành và POI tham chiếu",
		en: "Adequate same-industry and reference POI coverage",
	},
	"no-recorded-same-industry": {
		vi: "0 POI cùng ngành được ghi nhận (nguy cơ thiếu dữ liệu OSM)",
		en: "0 recorded same-industry POIs (OSM blind-spot risk)",
	},
	"very-few-same-industry": {
		vi: "Rất ít POI cùng ngành (< 5) — nguy cơ thiếu dữ liệu OSM",
		en: "Very few same-industry POIs (< 5) — OSM blind-spot risk",
	},
	"thin-same-industry-sample": {
		vi: "Mẫu cùng ngành mỏng (5–9 POI)",
		en: "Thin same-industry sample (5–9 POIs)",
	},
	"very-small-poi-reference": {
		vi: "Ít hơn 10 POI tham chiếu trong vòng",
		en: "Fewer than 10 reference POIs in circle",
	},
	"small-poi-reference": {
		vi: "10–14 POI tham chiếu trong vòng (mẫu tham chiếu trung bình; mốc cao ≥ 15)",
		en: "10–14 reference POIs in circle (medium reference; high ≥ 15)",
	},
	"missing-road-evidence": {
		vi: "Không có dữ liệu đường giao thông trong vòng",
		en: "No recorded road segments in circle",
	},
	"no-recorded-companies": {
		vi: "Không có cơ sở kinh doanh ghi nhận trong vòng",
		en: "No recorded businesses in circle",
	},
};

export function confidenceTierLabel(
	tier: ConfidenceTier,
	locale: Locale,
): string {
	return TIER_LABELS[tier][locale];
}

export function confidenceReasonLabel(reason: string, locale: Locale): string {
	return REASON_LABELS[reason]?.[locale] ?? reason;
}

function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}

function nonNegativeInt(value: number | null | undefined): number {
	if (typeof value !== "number" || !Number.isFinite(value)) return 0;
	return Math.max(0, Math.floor(value));
}

/**
 * Computes a transparent 0–100 confidence score and discrete evidence tier for a
 * scored candidate without mutating the underlying `hue-site-score.v2` result.
 *
 * Rules:
 * - `low`: `matchedPoiCount === 0`, `matchedPoiCount < 5`, or `sampleSize < 10`
 *   (separated from main Top 5 to avoid OSM blind-spot distortion).
 * - `high`: `matchedPoiCount >= 10` and `sampleSize >= 15`.
 * - `medium`: otherwise (i.e. `5 <= matchedPoiCount < 10` or `10 <= sampleSize < 15`).
 */
export function computeSiteConfidence(
	result: EnrichedSiteResult,
): SiteConfidence {
	const recordedSameIndustry = nonNegativeInt(result.matchedPoiCount);
	const referencePoiCount = nonNegativeInt(result.sampleSize);
	const hasRoads =
		typeof result.main === "number" &&
		typeof result.local === "number" &&
		result.main + result.local > 0;
	const hasCompanies =
		typeof result.companies === "number" && result.companies > 0;

	const reasons: string[] = [];
	if (recordedSameIndustry === 0) reasons.push("no-recorded-same-industry");
	else if (recordedSameIndustry < CONFIDENCE_MEDIUM_MIN_MATCHED)
		reasons.push("very-few-same-industry");
	else if (recordedSameIndustry < CONFIDENCE_HIGH_MIN_MATCHED)
		reasons.push("thin-same-industry-sample");

	if (referencePoiCount < CONFIDENCE_MEDIUM_MIN_SAMPLE)
		reasons.push("very-small-poi-reference");
	else if (referencePoiCount < CONFIDENCE_HIGH_MIN_SAMPLE)
		reasons.push("small-poi-reference");

	if (!hasRoads) reasons.push("missing-road-evidence");
	if (!hasCompanies) reasons.push("no-recorded-companies");

	let tier: ConfidenceTier;
	if (
		recordedSameIndustry === 0 ||
		recordedSameIndustry < CONFIDENCE_MEDIUM_MIN_MATCHED ||
		referencePoiCount < CONFIDENCE_MEDIUM_MIN_SAMPLE
	) {
		tier = "low";
	} else if (
		recordedSameIndustry >= CONFIDENCE_HIGH_MIN_MATCHED &&
		referencePoiCount >= CONFIDENCE_HIGH_MIN_SAMPLE
	) {
		tier = "high";
	} else {
		tier = "medium";
	}

	if (reasons.length === 0) reasons.push("adequate-sample");

	// Continuous score (0–100): matched POIs (50), reference POIs (30), roads (10), companies (10).
	const matchedScore =
		50 * Math.min(1, recordedSameIndustry / MATCHED_SATURATION);
	const sampleScore = 30 * Math.min(1, referencePoiCount / SAMPLE_SATURATION);
	const roadScore = hasRoads ? 10 : 0;
	const companyScore = hasCompanies ? 10 : 0;
	const score = clamp(
		Math.round(matchedScore + sampleScore + roadScore + companyScore),
		0,
		100,
	);

	return {
		score,
		tier,
		reasons,
		recordedSameIndustry,
		referencePoiCount,
	};
}

/**
 * Applies conservative lower-tail Empirical-Bayes shrinkage to the inverted
 * competition percentile when recorded same-industry POI counts are small:
 *
 *   w = n / (n + k)   (default k = 5)
 *   effectivePrior = min(rawCompetitionPct, priorCompetitionPct)   (default prior = 20)
 *   smoothedCompetitionPct = w * rawCompetitionPct + (1 - w) * effectivePrior
 *   smoothedScore = (demand * wD + smoothedCompetitionPct * wC + access * wA) / (wD + wC + wA)
 *
 * Only pulls down artificially inflated competition percentiles in data-sparse
 * areas; never boosts thin-sample sites above their raw competition percentile.
 *
 * Returns `null` when the site lacks valid percentiles, raw score, or positive weight sum.
 */
export function computeSmoothedScore(
	result: EnrichedSiteResult,
	weights: Pillars,
	options: SmoothingOptions = {},
): SmoothedScoreBreakdown | null {
	const percentiles = result.percentilesRaw;
	const rawScore = result.scoreRaw;
	if (
		!percentiles ||
		typeof rawScore !== "number" ||
		!Number.isFinite(rawScore)
	) {
		return null;
	}
	if (
		!Number.isFinite(percentiles.demand) ||
		!Number.isFinite(percentiles.competition) ||
		!Number.isFinite(percentiles.access)
	) {
		return null;
	}
	const totalWeight = weights.demand + weights.competition + weights.access;
	if (!(totalWeight > 0) || !Number.isFinite(totalWeight)) return null;

	const smoothingK =
		typeof options.k === "number" &&
		Number.isFinite(options.k) &&
		options.k >= 0
			? options.k
			: DEFAULT_SMOOTHING_K;
	const priorCompetitionPct =
		typeof options.priorCompetitionPct === "number" &&
		Number.isFinite(options.priorCompetitionPct)
			? clamp(options.priorCompetitionPct, 0, 100)
			: DEFAULT_COMPETITION_PRIOR;

	const n = nonNegativeInt(result.matchedPoiCount);
	const shrinkageWeight = n + smoothingK > 0 ? n / (n + smoothingK) : 1;
	const rawCompetitionPct = percentiles.competition;
	const effectivePrior = Math.min(rawCompetitionPct, priorCompetitionPct);
	const smoothedCompetitionPct =
		shrinkageWeight * rawCompetitionPct +
		(1 - shrinkageWeight) * effectivePrior;
	const smoothedScore =
		(percentiles.demand * weights.demand +
			smoothedCompetitionPct * weights.competition +
			percentiles.access * weights.access) /
		totalWeight;

	return {
		rankingFormulaVersion: TOP_RANKING_FORMULA_VERSION,
		rawScore,
		smoothedScore,
		rawCompetitionPct,
		smoothedCompetitionPct,
		shrinkageWeight,
		priorCompetitionPct,
		smoothingK,
	};
}
