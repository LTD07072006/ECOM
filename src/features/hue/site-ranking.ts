/**
 * Huế Top 5 survey sites — deterministic ranking of named POI candidates.
 *
 * Scoring always goes through `scoreSitesDetailed` with the same industry,
 * radius, weights and demand mode as Mặt bằng; this module never recomputes
 * percentiles or adjusts the formula. Candidate filtering lives in
 * `site-candidates.ts`; results are batched and cancellable.
 */
import type { Industry } from "./competition";
import type { Data } from "./model";
import { distanceKm } from "./points";
import {
	buildSiteCandidates,
	type FieldStopCandidateInput,
	SITE_CANDIDATE_RULES,
	type SiteCandidate,
	type SiteCandidateMode,
} from "./site-candidates";
import {
	computeSiteConfidence,
	computeSmoothedScore,
	type SiteConfidence,
	TOP_RANKING_FORMULA_VERSION,
} from "./site-confidence";
import {
	defaultDemandMode,
	type EnrichedSiteResult,
	type Pillars,
	SITE_FORMULA_VERSION,
	type SitePin,
	scoreSitesDetailed,
} from "./site-score";

import { sensitivityWeights, weightSensitivity } from "./site-sensitivity";

/** Rank within this fixed shortlist, not a new citywide search at each radius. */
export function topSiteSensitivity(options: TopOptions, sites: TopSite[]) {
	if (sites.length < 2) return [];
	const pins = sites.map(({ lon, lat, name, id }) => ({
		lon,
		lat,
		name,
		anchorId: options.excludedIds.includes(id) ? id : undefined,
	}));
	return weightSensitivity(
		[0.5, 0.75].flatMap((radius) =>
			sensitivityWeights.slice(0, 2).map((weights) => ({
				weights,
				scores: scoreSitesDetailed(
					options.data,
					pins,
					options.industry,
					radius,
					weights,
					options.excludedIds.length
						? { excludeReason: "user-selected-anchor-replacement" }
						: {},
				).map(
					(result) =>
						computeSmoothedScore(result, weights)?.smoothedScore ??
						result.scoreRaw,
				),
			})),
		),
	);
}

export const TOP_SITE_LIMIT = 5;

/** Same tie band as `buildCompareAnalysis` (`DEFAULT_TIE_EPSILON`). */
export const TOP_TIE_EPSILON = 1e-6;
const TOP_BATCH_SIZE = 32;

export type TopSite = {
	stability?: Pick<
		ReturnType<typeof topSiteSensitivity>[number],
		"best" | "worst" | "missing" | "ranks"
	>;
	id: string;
	source: string;
	name: string;
	lon: number;
	lat: number;
	wardCode: string;
	wardName: string;
	rank: number;
	result: EnrichedSiteResult;
	/** Evidence confidence indicator computed by `computeSiteConfidence`. */
	confidence?: SiteConfidence;
	/** Unmodified `hue-site-score.v2` raw weighted score. */
	rawScore?: number;
	/** Empirical-Bayes smoothed score used for `hue-top-ranking.v3-smoothed`. */
	smoothedScore?: number;
	/** Ranking formula identifier (separate from underlying `SITE_FORMULA_VERSION`). */
	rankingFormulaVersion?: typeof TOP_RANKING_FORMULA_VERSION;
};

export type TopSiteCoverage = {
	recordedSameIndustry: number | null;
	referencePoiCount: number;

	thinSample: boolean;
};

/** Coverage describes recorded data only; it is not an estimate of market coverage. */
export function topSiteCoverage(site: TopSite): TopSiteCoverage {
	return {
		recordedSameIndustry: site.result.matchedPoiCount ?? null,
		referencePoiCount: site.result.sampleSize,

		thinSample: site.result.thinSample,
	};
}

export type TopRun = {
	poiSourceDate?: string;
	key: string;
	dataVersion: string;
	formulaVersion: string;
	/** Ranking formula version (`hue-top-ranking.v3-smoothed`). */
	rankingFormulaVersion?: typeof TOP_RANKING_FORMULA_VERSION;

	/** Candidate generation mode (`"poi"` default). */
	candidateMode: SiteCandidateMode;
	industry: Industry;
	radiusKm: number;
	weights: Pillars;
	wardCode: string;
	wardName: string;
	examined: number;
	valid: number;
	scored: number;
	eligible: number;
	skipped: number;
	minDistanceM: number;
	rejected: Record<string, number>;
	sites: TopSite[];
	/** Low-evidence scored sites (up to 5) ranked separately to avoid OSM blind-spot bias. */
	lowEvidenceSites?: TopSite[];
	/** Total number of eligible scored candidates placed in the low-evidence group. */
	lowEvidenceCount?: number;
};

export type TopOptions = {
	poiSourceDate?: string;
	data: Data;
	industry: Industry;
	radiusKm: number;
	weights: Pillars;
	wardCode: string;
	diverse: boolean;
	excludedIds: string[];
	/** Candidate generation mode; omitted defaults to `"poi"`. */
	candidateMode?: SiteCandidateMode;
	/** Optional hex cell spacing (metres) when `candidateMode === "hex_grid"`. */
	hexSpacingM?: number;
	/** Optional fieldwork stops merged when `candidateMode === "verified_premises"`. */
	fieldworkStops?: readonly FieldStopCandidateInput[];
};

function stableCompare(a: string, b: string): number {
	return a < b ? -1 : a > b ? 1 : 0;
}

function normalizedExcluded(ids: readonly string[]): string[] {
	const unique = new Set<string>();
	for (const id of ids) {
		const trimmed = id.trim();
		if (trimmed) unique.add(trimmed);
	}
	return [...unique].sort(stableCompare);
}

function layerSignature(data: Data): string {
	return [
		data.city?.features.length ?? -1,
		data.wards?.features.length ?? -1,
		data.roads?.features.length ?? -1,
		data.pois?.features.length ?? -1,
		data.companies?.features.length ?? -1,
	].join(",");
}

/**
 * Effective diversity spacing in metres: `min(250 m, radius / 2)` when the
 * proposed-order rule is on, 0 when the pure score order is requested.
 */
export function topMinDistanceM(radiusKm: number, diverse: boolean): number {
	if (!diverse) return 0;
	if (!Number.isFinite(radiusKm) || radiusKm <= 0) return 0;
	return Math.min(250, (radiusKm * 1000) / 2);
}

/**
 * Run key covering data/layer state, formula, scope, industry, radius, weights,
 * road layer state, explicit anchor exclusions and the diversity rule.
 */
export function topRunKey(options: TopOptions): string {
	const weights = options.weights;
	const candidateMode: SiteCandidateMode = options.candidateMode ?? "poi";
	const parts = [
		`v=${options.data.version ?? "live"}`,
		`layers=${layerSignature(options.data)}`,
		`f=${SITE_FORMULA_VERSION}`,
		`rf=${TOP_RANKING_FORMULA_VERSION}`,
		`rules=${SITE_CANDIDATE_RULES}`,
		`mode=${defaultDemandMode(options.industry)}`,
		`scope=${options.wardCode.trim() || "city"}`,
		`industry=${options.industry}`,
		`radius=${options.radiusKm}`,
		`weights=${weights.demand},${weights.competition},${weights.access}`,
		`roads=${options.data.roads ? 1 : 0}`,
		`excl=${normalizedExcluded(options.excludedIds).join(",")}`,
		`diverse=${options.diverse ? 1 : 0}:${topMinDistanceM(options.radiusKm, options.diverse)}`,
	];
	if (
		candidateMode === "hex_grid" &&
		typeof options.hexSpacingM === "number" &&
		Number.isFinite(options.hexSpacingM) &&
		options.hexSpacingM > 0
	) {
		parts.push(`hex=${options.hexSpacingM}`);
	}
	if (candidateMode === "verified_premises" && options.fieldworkStops?.length) {
		const stopTokens = options.fieldworkStops.map(
			(s) => `${s.id.trim()}@${s.lon},${s.lat}`,
		);
		parts.push(`stops=${stopTokens.join(";")}`);
	}
	if (candidateMode !== "poi") parts.push(`cand=${candidateMode}`);
	return parts.join("|");
}

function abortError(): Error {
	const error = new Error("Top site ranking aborted");
	error.name = "AbortError";
	return error;
}

function throwIfAborted(signal: AbortSignal): void {
	if (signal.aborted) throw abortError();
}

function yieldToMain(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

type Scored = {
	candidate: SiteCandidate;
	result: EnrichedSiteResult;
	rawScore: number;
	smoothedScore: number;
	confidence: SiteConfidence;
};

/**
 * Sorts by unrounded `smoothedScore` descending, re-orders each
 * Compare-threshold tie band by stable source id and assigns Compare-style
 * competition ranks.
 */
export function rankEligible(
	entries: readonly Scored[],
): (Scored & { rank: number })[] {
	const sorted = [...entries].sort(
		(a, b) =>
			b.smoothedScore - a.smoothedScore ||
			stableCompare(a.candidate.id, b.candidate.id),
	);
	const ranked: (Scored & { rank: number })[] = [];
	let group: Scored[] = [];
	let groupRank = 1;
	let groupHeadScore: number | null = null;
	const flush = () => {
		if (!group.length) return;
		const ordered = [...group].sort((a, b) =>
			stableCompare(a.candidate.id, b.candidate.id),
		);
		for (const item of ordered) ranked.push({ ...item, rank: groupRank });
		group = [];
	};
	for (let index = 0; index < sorted.length; index += 1) {
		const item = sorted[index];
		if (
			groupHeadScore === null ||
			Math.abs(item.smoothedScore - groupHeadScore) > TOP_TIE_EPSILON
		) {
			if (groupHeadScore !== null) {
				flush();
				groupRank = index + 1;
			}
			groupHeadScore = item.smoothedScore;
		}
		group.push(item);
	}
	flush();
	return ranked;
}

function selectWithSpacing(
	ranked: readonly (Scored & { rank: number })[],
	minDistanceM: number,
): { selected: Scored[]; skipped: number } {
	const selected: Scored[] = [];
	let skipped = 0;
	for (const entry of ranked) {
		if (selected.length >= TOP_SITE_LIMIT) break;
		if (minDistanceM > 0) {
			const tooClose = selected.some(
				(accepted) =>
					distanceKm(
						{ lon: accepted.candidate.lon, lat: accepted.candidate.lat },
						{ lon: entry.candidate.lon, lat: entry.candidate.lat },
					) *
						1000 <
					minDistanceM,
			);
			if (tooClose) {
				skipped += 1;
				continue;
			}
		}
		selected.push(entry);
	}
	return { selected, skipped };
}

function toTopSites(selected: readonly Scored[]): TopSite[] {
	const sites: TopSite[] = [];
	let groupHeadScore: number | null = null;
	let previousTier: SiteConfidence["tier"] | null = null;
	let previousRank = 0;
	selected.forEach((entry, index) => {
		const tied =
			groupHeadScore !== null &&
			previousTier === entry.confidence.tier &&
			Math.abs(entry.smoothedScore - groupHeadScore) <= TOP_TIE_EPSILON;
		const rank = tied ? previousRank : index + 1;
		if (!tied) {
			groupHeadScore = entry.smoothedScore;
			previousTier = entry.confidence.tier;
			previousRank = rank;
		}
		sites.push({
			id: entry.candidate.id,
			source: entry.candidate.source,
			name: entry.candidate.name,
			lon: entry.candidate.lon,
			lat: entry.candidate.lat,
			wardCode: entry.candidate.wardCode,
			wardName: entry.candidate.wardName,
			rank,
			result: entry.result,
			confidence: entry.confidence,
			rawScore: entry.rawScore,
			smoothedScore: entry.smoothedScore,
			rankingFormulaVersion: TOP_RANKING_FORMULA_VERSION,
		});
	});
	return sites;
}

/**
 * Scores every valid candidate in short cancellable batches, then selects at
 * most five sites. With `diverse` on, candidates closer than
 * `min(250 m, radius / 2)` to an accepted centre are skipped and counted.
 */
export async function rankTopSites(
	options: TopOptions,
	signal: AbortSignal,
	onProgress: (done: number, total: number) => void,
): Promise<TopRun> {
	throwIfAborted(signal);
	const key = topRunKey(options);
	const candidateMode: SiteCandidateMode = options.candidateMode ?? "poi";
	const candidateSet = buildSiteCandidates(options.data, options.wardCode, {
		mode: candidateMode,
		radiusKm: options.radiusKm,
		hexSpacingM: options.hexSpacingM,
		fieldworkStops: options.fieldworkStops,
	});
	const candidates = candidateSet.candidates;
	const total = candidates.length;
	const rejected: Record<string, number> = { ...candidateSet.rejected };
	const excluded = normalizedExcluded(options.excludedIds);
	const excludedSet = new Set(excluded);
	const scoreOptions = excluded.length
		? {
				excludeReason: "user-selected-anchor-replacement",
			}
		: {};
	const eligible: Scored[] = [];
	let scored = 0;

	onProgress(0, total);
	let sliceStart = performance.now();
	for (let start = 0; start < total; start += TOP_BATCH_SIZE) {
		throwIfAborted(signal);
		const batch = candidates.slice(start, start + TOP_BATCH_SIZE);
		const pins: SitePin[] = batch.map((candidate) => ({
			lon: candidate.lon,
			lat: candidate.lat,
			name: candidate.name,
			anchorId: excludedSet.has(candidate.id) ? candidate.id : undefined,
		}));
		const results = scoreSitesDetailed(
			options.data,
			pins,
			options.industry,
			options.radiusKm,
			options.weights,
			scoreOptions,
		);
		throwIfAborted(signal);
		batch.forEach((candidate, index) => {
			const result = results[index];
			const scoreRaw = result?.scoreRaw;
			if (result && typeof scoreRaw === "number" && Number.isFinite(scoreRaw)) {
				const confidence = computeSiteConfidence(result);
				const smoothed = computeSmoothedScore(result, options.weights);
				eligible.push({
					candidate,
					result,
					rawScore: scoreRaw,
					smoothedScore: smoothed?.smoothedScore ?? scoreRaw,
					confidence,
				});
				return;
			}
			if (!result) {
				rejected["reason:unknown"] = (rejected["reason:unknown"] ?? 0) + 1;
				return;
			}
			const reasonKey = `reason:${result.reason ?? "unknown"}`;
			rejected[reasonKey] = (rejected[reasonKey] ?? 0) + 1;
			for (const axis of result.missingAxes) {
				const axisKey = `missing:${axis}`;
				rejected[axisKey] = (rejected[axisKey] ?? 0) + 1;
			}
			for (const axis of ["demand", "competition", "access"] as const) {
				const stateKey = `axis:${axis}:${result.axisStates[axis]}`;
				rejected[stateKey] = (rejected[stateKey] ?? 0) + 1;
			}
		});
		scored += batch.length;
		onProgress(scored, total);
		if (start + TOP_BATCH_SIZE < total) {
			const now = performance.now();
			if (start === 0 || now - sliceStart >= 16) {
				await yieldToMain();
				sliceStart = performance.now();
			}
		}
		throwIfAborted(signal);
	}
	throwIfAborted(signal);

	const highTier = eligible.filter((entry) => entry.confidence.tier === "high");
	const mediumTier = eligible.filter(
		(entry) => entry.confidence.tier === "medium",
	);
	const lowEvidence = eligible.filter(
		(entry) => entry.confidence.tier === "low",
	);
	const minDistanceM = topMinDistanceM(options.radiusKm, options.diverse);
	// Prioritize high-confidence sites first; use medium-confidence sites only to
	// backfill up to TOP_SITE_LIMIT when the filtered scope has fewer than 5 high sites.
	const mainSelection = selectWithSpacing(
		[...rankEligible(highTier), ...rankEligible(mediumTier)],
		minDistanceM,
	);
	const lowSelection = selectWithSpacing(
		rankEligible(lowEvidence),
		minDistanceM,
	);
	const sites = toTopSites(mainSelection.selected);
	const lowEvidenceSites = toTopSites(lowSelection.selected);
	const skipped = mainSelection.skipped;

	const matrix = topSiteSensitivity(options, sites);
	for (const row of matrix) {
		const { best, worst, missing, ranks } = row;
		sites[row.index].stability = { best, worst, missing, ranks };
	}
	const sortedRejected: Record<string, number> = {};
	for (const rejectionKey of Object.keys(rejected).sort(stableCompare))
		sortedRejected[rejectionKey] = rejected[rejectionKey];

	return {
		key,
		dataVersion: options.data.version ?? "live",
		poiSourceDate: options.poiSourceDate,
		formulaVersion: SITE_FORMULA_VERSION,
		rankingFormulaVersion: TOP_RANKING_FORMULA_VERSION,
		candidateMode,

		industry: options.industry,
		radiusKm: options.radiusKm,
		weights: { ...options.weights },
		wardCode: candidateSet.wardCode,
		wardName: candidateSet.wardName,
		examined: candidateSet.examined,
		valid: candidates.length,
		scored,
		eligible: eligible.length,
		skipped,
		minDistanceM,
		rejected: sortedRejected,
		sites,
		lowEvidenceSites,
		lowEvidenceCount: lowEvidence.length,
	};
}
