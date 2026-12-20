/**
 * Opt-in preview comparison for independent demand normalization
 * (`hue-site-score.v3-norm-preview`).
 *
 * Pure module: never mutates or replaces `hue-site-score.v2`. Computes separate
 * midrank percentiles for resident density proxy (`pPop`) and sampled business
 * sites (`pSites`) over the exact same valid reference wards as
 * `liveReferenceSamplesWithReport`, then blends them using caller-supplied
 * sub-weights (`pop + sites === 100`).
 */

import type { Data } from "./model";
import {
	type DemandSpatialMode,
	defaultDemandMode,
	liveReferenceDemandComponents,
	midrankPercentile,
	type Pillars,
	type ReferenceDemandComponent,
	type ScoreTarget,
	type SiteResult,
	validateSiteWeights,
	type WeightValidation,
} from "./site-score";

export const DEMAND_NORM_FORMULA_VERSION = "hue-site-score.v3-norm-preview";

export type DemandSubWeights = {
	pop: number;
	sites: number;
};

export const DEMAND_SUB_WEIGHT_PRESETS: readonly DemandSubWeights[] = [
	{ pop: 70, sites: 30 },
	{ pop: 50, sites: 50 },
	{ pop: 30, sites: 70 },
];

export type DemandNormResultInput = SiteResult & {
	siteId?: string;
	label?: string;
};

export type DemandNormalizationRow = {
	siteId: string;
	label: string;
	v2ScoreRaw: number | null;
	normScoreRaw: number | null;
	pPop: number | null;
	pSites: number | null;
	v2DemandPct: number | null;
	normDemandPct: number | null;
	deltaScore: number | null;
};

export type DemandNormalizationComparison = {
	formulaVersion: typeof DEMAND_NORM_FORMULA_VERSION;
	referenceCount: number;
	subWeights: DemandSubWeights;
	rows: DemandNormalizationRow[];
	v2Leader: string | null;
	normLeader: string | null;
	rankChanged: boolean;
	v2MarginRaw: number | null;
	normMarginRaw: number | null;
	v2SmallMargin: boolean;
	normSmallMargin: boolean;
};

const DEFAULT_TIE_EPSILON = 1e-6;
const SITE_FALLBACK_LABELS = ["A", "B", "C"] as const;

const referenceComponentCache = new WeakMap<
	Data,
	Map<string, ReferenceDemandComponent[]>
>();

function layerSignature(data: Data): string {
	return [
		data.version ?? "",
		data.city?.features.length ?? -1,
		data.wards?.features.length ?? -1,
		data.roads?.features.length ?? -1,
		data.pois?.features.length ?? -1,
		data.companies?.features.length ?? -1,
	].join(":");
}

export function validateDemandSubWeights(
	subWeights: DemandSubWeights,
): WeightValidation {
	const { pop, sites } = subWeights;
	if (
		typeof pop !== "number" ||
		typeof sites !== "number" ||
		!Number.isFinite(pop) ||
		!Number.isFinite(sites)
	) {
		return { valid: false, reason: "non-finite" };
	}
	if (pop < 0 || sites < 0) {
		return { valid: false, reason: "negative" };
	}
	if (Math.abs(pop + sites - 100) > 1e-9) {
		return { valid: false, reason: "sum-not-100" };
	}
	return { valid: true, reason: null };
}

/**
 * Returns `{ ward, proxy, companies }[]` over the exact same valid reference
 * ward IDs as `liveReferenceSamplesWithReport`, memoized with a `WeakMap` so
 * toggling sub-weights is O(1).
 */
export function computeDemandReferenceComponents(
	data: Data,
	target: ScoreTarget,
	radiusKm: number,
	demandMode: DemandSpatialMode = defaultDemandMode(target),
): ReferenceDemandComponent[] {
	const key = `${target}|${radiusKm}|${demandMode}|${layerSignature(data)}`;
	let byKey = referenceComponentCache.get(data);
	if (!byKey) {
		byKey = new Map();
		referenceComponentCache.set(data, byKey);
	}
	const cached = byKey.get(key);
	if (cached) return cached;

	const computed = liveReferenceDemandComponents(
		data,
		target,
		radiusKm,
		demandMode,
	);
	byKey.set(key, computed);
	return computed;
}

function summarizeLeader(
	entries: readonly { siteId: string; score: number | null }[],
): { leader: string | null; marginRaw: number | null; smallMargin: boolean } {
	const scored = entries.filter(
		(entry): entry is { siteId: string; score: number } =>
			typeof entry.score === "number" && Number.isFinite(entry.score),
	);
	if (scored.length === 0) {
		return { leader: null, marginRaw: null, smallMargin: false };
	}
	if (scored.length === 1) {
		return { leader: scored[0].siteId, marginRaw: null, smallMargin: false };
	}
	const sorted = [...scored].sort(
		(a, b) => b.score - a.score || a.siteId.localeCompare(b.siteId),
	);
	const top = sorted[0];
	const runnerUp = sorted[1];
	const marginRaw = top.score - runnerUp.score;
	if (Math.abs(marginRaw) <= DEFAULT_TIE_EPSILON) {
		return { leader: null, marginRaw: 0, smallMargin: false };
	}
	return {
		leader: top.siteId,
		marginRaw,
		smallMargin: Math.abs(marginRaw) < 1,
	};
}

export type CompareDemandNormalizationInput = {
	data: Data;
	results: readonly DemandNormResultInput[];
	target: ScoreTarget;
	radiusKm: number;
	weights: Pillars;
	subWeights: DemandSubWeights;
	demandMode?: DemandSpatialMode;
};

/**
 * Side-by-side comparison between default `hue-site-score.v2` (raw-summed
 * demand) and `hue-site-score.v3-norm-preview` (independently normalized
 * resident proxy + sampled business sites).
 *
 * Strictly rejects invalid `subWeights` (`pop + sites !== 100`, negative, or
 * non-finite) and invalid `weights` without silent renormalization.
 */
export function compareDemandNormalization(
	input: CompareDemandNormalizationInput,
): DemandNormalizationComparison {
	const subCheck = validateDemandSubWeights(input.subWeights);
	if (!subCheck.valid) {
		throw new Error(
			`Invalid demand sub-weights (${subCheck.reason}): pop=${input.subWeights.pop}, sites=${input.subWeights.sites}`,
		);
	}
	const weightCheck = validateSiteWeights(input.weights);
	if (!weightCheck.valid) {
		throw new Error(
			`Invalid site weights (${weightCheck.reason}): demand=${input.weights.demand}, competition=${input.weights.competition}, access=${input.weights.access}`,
		);
	}

	const demandMode = input.demandMode ?? defaultDemandMode(input.target);
	const refs = computeDemandReferenceComponents(
		input.data,
		input.target,
		input.radiusKm,
		demandMode,
	);
	const refProxies = refs.map((entry) => entry.proxy);
	const refCompanies = refs.map((entry) => entry.companies);

	const rows: DemandNormalizationRow[] = input.results.map((res, index) => {
		const fallbackLetter = SITE_FALLBACK_LABELS[index] ?? String(index + 1);
		const siteId =
			res.siteId ?? res.pin.anchorId ?? (res.pin.name || fallbackLetter);
		const label = res.label ?? (res.pin.name || fallbackLetter);

		const v2ScoreRaw = res.scoreRaw ?? null;
		const pct = res.percentilesRaw ?? null;
		const proxyRaw = res.proxyRaw ?? null;
		const companies = res.companies ?? null;

		if (
			res.reason !== null ||
			v2ScoreRaw === null ||
			pct === null ||
			proxyRaw === null ||
			companies === null ||
			refs.length === 0
		) {
			return {
				siteId,
				label,
				v2ScoreRaw,
				normScoreRaw: null,
				pPop: null,
				pSites: null,
				v2DemandPct: pct?.demand ?? null,
				normDemandPct: null,
				deltaScore: null,
			};
		}

		const pPop = midrankPercentile(refProxies, proxyRaw);
		const pSites = midrankPercentile(refCompanies, companies);
		const normDemandPct =
			(pPop * input.subWeights.pop + pSites * input.subWeights.sites) / 100;
		const normScoreRaw =
			(normDemandPct * input.weights.demand +
				pct.competition * input.weights.competition +
				pct.access * input.weights.access) /
			100;
		const deltaScore = normScoreRaw - v2ScoreRaw;

		return {
			siteId,
			label,
			v2ScoreRaw,
			normScoreRaw,
			pPop,
			pSites,
			v2DemandPct: pct.demand,
			normDemandPct,
			deltaScore,
		};
	});

	const v2Summary = summarizeLeader(
		rows.map((row) => ({ siteId: row.siteId, score: row.v2ScoreRaw })),
	);
	const normSummary = summarizeLeader(
		rows.map((row) => ({ siteId: row.siteId, score: row.normScoreRaw })),
	);

	return {
		formulaVersion: DEMAND_NORM_FORMULA_VERSION,
		referenceCount: refs.length,
		subWeights: { pop: input.subWeights.pop, sites: input.subWeights.sites },
		rows,
		v2Leader: v2Summary.leader,
		normLeader: normSummary.leader,
		rankChanged: v2Summary.leader !== normSummary.leader,
		v2MarginRaw: v2Summary.marginRaw,
		normMarginRaw: normSummary.marginRaw,
		v2SmallMargin: v2Summary.smallMargin,
		normSmallMargin: normSummary.smallMargin,
	};
}
