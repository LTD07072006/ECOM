/**
 * Opt-in preview comparison for road-length weighted access scoring
 * (`hue-site-score.v3-access-preview`).
 *
 * Pure module: never mutates or replaces `hue-site-score.v2`. Replaces v2's
 * binary segment count (major + residential/alley only) with exact circle-clipped
 * line length (km) across all navigable road classes, weighted by class capacity,
 * and ranked via midrank percentile over the exact same valid reference ward
 * centers as `liveReferenceWardAnchors`.
 */

import { majorRoadKindSet } from "./competition";
import type { Data } from "./model";
import type { Coordinates } from "./points";
import { EQUATOR_M, MERIDIAN_M } from "./roads";
import {
	type DemandSpatialMode,
	defaultDemandMode,
	liveReferenceWardAnchors,
	midrankPercentile,
	type Pillars,
	type ScoreTarget,
	type SiteResult,
	validateSiteWeights,
} from "./site-score";

export const ACCESS_V3_FORMULA_VERSION = "hue-site-score.v3-access-preview";

/**
 * Relative access weights per navigable OSM highway class.
 * Non-navigable / unbuilt classes (`construction`, `proposed`, `corridor`)
 * are intentionally omitted (weight 0).
 */
export const ACCESS_V3_CLASS_WEIGHTS: Readonly<Record<string, number>> = {
	trunk: 1.5,
	primary: 1.5,
	secondary: 1.3,
	trunk_link: 1.2,
	tertiary: 1.15,
	primary_link: 1.2,
	secondary_link: 1.1,
	tertiary_link: 1.0,
	pedestrian: 0.95,
	unclassified: 0.9,
	living_street: 0.85,
	residential: 0.8,
	footway: 0.6,
	service: 0.5,
	road: 0.5,
	motorway: 0.4,
	motorway_link: 0.4,
	cycleway: 0.4,
	path: 0.35,
	steps: 0.3,
	track: 0.25,
};

export type AccessV3ResultInput = SiteResult & {
	siteId?: string;
	label?: string;
};

export type AccessV3Metrics = {
	segments: number;
	rawKm: number;
	weightedKm: number;
	previouslyExcludedKm: number;
};

export type AccessV3ComparisonRow = {
	siteId: string;
	label: string;
	v2Segments: number | null;
	v2AccessPct: number | null;
	v3Segments: number | null;
	v3RawKm: number | null;
	v3WeightedKm: number | null;
	v3PreviouslyExcludedKm: number | null;
	v3AccessPct: number | null;
	v2ScoreRaw: number | null;
	v3ScoreRaw: number | null;
	deltaAccessPct: number | null;
	deltaScore: number | null;
};

export type AccessV3Comparison = {
	formulaVersion: typeof ACCESS_V3_FORMULA_VERSION;
	referenceCount: number;
	rows: AccessV3ComparisonRow[];
	v2Leader: string | null;
	v3Leader: string | null;
	rankChanged: boolean;
	v2MarginRaw: number | null;
	v3MarginRaw: number | null;
};

export type CompareAccessV3Input = {
	data: Data;
	results: readonly AccessV3ResultInput[];
	target: ScoreTarget;
	radiusKm: number;
	weights: Pillars;
	demandMode?: DemandSpatialMode;
	classWeights?: Readonly<Record<string, number>>;
};

const DEFAULT_TIE_EPSILON = 1e-6;
const SITE_FALLBACK_LABELS = ["A", "B", "C"] as const;
const ROAD_CELL_DEG = 0.01;
const MAX_DENSE_GRID_CELLS = 250_000;

/**
 * Exact quadratic intersection length (in km) of a line segment
 * `(lon1, lat1) -> (lon2, lat2)` clipped to the circle `(center, radiusKm)`
 * in local equirectangular metric coordinates.
 */
export function clipSegmentLengthKm(
	lon1: number,
	lat1: number,
	lon2: number,
	lat2: number,
	center: Coordinates,
	radiusKm: number,
	mPerDegLon?: number,
): number {
	if (!(radiusKm > 0)) return 0;
	const scaleLon =
		mPerDegLon ?? EQUATOR_M * Math.cos((center.lat * Math.PI) / 180);
	const x1 = (lon1 - center.lon) * scaleLon;
	const y1 = (lat1 - center.lat) * MERIDIAN_M;
	const x2 = (lon2 - center.lon) * scaleLon;
	const y2 = (lat2 - center.lat) * MERIDIAN_M;

	const dx = x2 - x1;
	const dy = y2 - y1;
	const a = dx * dx + dy * dy;
	if (a <= 0) return 0;

	const radiusM = radiusKm * 1000;
	const b = 2 * (x1 * dx + y1 * dy);
	const c = x1 * x1 + y1 * y1 - radiusM * radiusM;
	const disc = b * b - 4 * a * c;
	if (disc <= 0) return 0;

	const sqrtDisc = Math.sqrt(disc);
	const inv2a = 1 / (2 * a);
	const t0 = Math.max(0, (-b - sqrtDisc) * inv2a);
	const t1 = Math.min(1, (-b + sqrtDisc) * inv2a);
	if (t1 <= t0) return 0;

	return ((t1 - t0) * Math.sqrt(a)) / 1000;
}

type CellGrid = {
	cellDeg: number;
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
	width: number;
	dense: (Int32Array | null)[] | null;
	sparse: Map<number, Int32Array> | null;
};

type RoadV3Index = {
	/** Flat [west, south, east, north] per feature (stride 4). */
	boxes: Float64Array;
	/** OSM highway kind per feature. */
	kinds: string[];
	/** 1 if included in v2 (major, alley, or residential), 0 otherwise. */
	v2Included: Uint8Array;
	/** Flattened coordinate chains per feature. */
	parts: Float64Array[][];
	grid: CellGrid;
	seen: Int32Array;
	gen: number;
};

const roadV3IndexCache = new WeakMap<GeoJSON.FeatureCollection, RoadV3Index>();

function sparseCellKey(cx: number, cy: number): number {
	return (cx + 1_000_000) * 2_000_000 + (cy + 1_000_000);
}

function flatChain(value: unknown): Float64Array {
	if (!Array.isArray(value)) return new Float64Array(0);
	let count = 0;
	for (let i = 0; i < value.length; i += 1) {
		const entry = value[i];
		if (
			Array.isArray(entry) &&
			entry.length >= 2 &&
			typeof entry[0] === "number" &&
			typeof entry[1] === "number" &&
			Number.isFinite(entry[0]) &&
			Number.isFinite(entry[1])
		) {
			count += 1;
		}
	}
	const out = new Float64Array(count * 2);
	let offset = 0;
	for (let i = 0; i < value.length; i += 1) {
		const entry = value[i];
		if (
			Array.isArray(entry) &&
			entry.length >= 2 &&
			typeof entry[0] === "number" &&
			typeof entry[1] === "number" &&
			Number.isFinite(entry[0]) &&
			Number.isFinite(entry[1])
		) {
			out[offset] = entry[0];
			out[offset + 1] = entry[1];
			offset += 2;
		}
	}
	return out;
}

function extractLineParts(
	geometry: GeoJSON.Geometry | null | undefined,
): Float64Array[] {
	if (!geometry) return [];
	if (geometry.type === "LineString") {
		const chain = flatChain(geometry.coordinates);
		return chain.length >= 4 ? [chain] : [];
	}
	if (geometry.type === "MultiLineString") {
		const out: Float64Array[] = [];
		const coords = geometry.coordinates as unknown[];
		for (let i = 0; i < coords.length; i += 1) {
			const chain = flatChain(coords[i]);
			if (chain.length >= 4) out.push(chain);
		}
		return out;
	}
	return [];
}

function buildBoxGrid(boxes: Float64Array, cellDeg: number): CellGrid {
	const count = boxes.length >> 2;
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	let valid = 0;

	for (let i = 0; i < count; i += 1) {
		const base = i * 4;
		const west = boxes[base];
		const east = boxes[base + 2];
		if (!(east >= west)) continue;
		const south = boxes[base + 1];
		const north = boxes[base + 3];
		const cx0 = Math.floor(west / cellDeg);
		const cx1 = Math.floor(east / cellDeg);
		const cy0 = Math.floor(south / cellDeg);
		const cy1 = Math.floor(north / cellDeg);
		if (cx0 < minX) minX = cx0;
		if (cx1 > maxX) maxX = cx1;
		if (cy0 < minY) minY = cy0;
		if (cy1 > maxY) maxY = cy1;
		valid += 1;
	}

	if (valid === 0) {
		return {
			cellDeg,
			minX: 0,
			minY: 0,
			maxX: -1,
			maxY: -1,
			width: 0,
			dense: [],
			sparse: null,
		};
	}

	const width = maxX - minX + 1;
	const height = maxY - minY + 1;
	if (width * height <= MAX_DENSE_GRID_CELLS) {
		const totalCells = width * height;
		const counts = new Int32Array(totalCells);
		for (let i = 0; i < count; i += 1) {
			const base = i * 4;
			const west = boxes[base];
			const east = boxes[base + 2];
			if (!(east >= west)) continue;
			const cx0 = Math.floor(west / cellDeg) - minX;
			const cx1 = Math.floor(east / cellDeg) - minX;
			const cy0 = Math.floor(boxes[base + 1] / cellDeg) - minY;
			const cy1 = Math.floor(boxes[base + 3] / cellDeg) - minY;
			for (let cy = cy0; cy <= cy1; cy += 1) {
				const rowBase = cy * width;
				for (let cx = cx0; cx <= cx1; cx += 1) {
					counts[rowBase + cx] += 1;
				}
			}
		}
		const dense: (Int32Array | null)[] = new Array(totalCells).fill(null);
		const offsets = new Int32Array(totalCells);
		for (let c = 0; c < totalCells; c += 1) {
			if (counts[c] > 0) dense[c] = new Int32Array(counts[c]);
		}
		for (let i = 0; i < count; i += 1) {
			const base = i * 4;
			const west = boxes[base];
			const east = boxes[base + 2];
			if (!(east >= west)) continue;
			const cx0 = Math.floor(west / cellDeg) - minX;
			const cx1 = Math.floor(east / cellDeg) - minX;
			const cy0 = Math.floor(boxes[base + 1] / cellDeg) - minY;
			const cy1 = Math.floor(boxes[base + 3] / cellDeg) - minY;
			for (let cy = cy0; cy <= cy1; cy += 1) {
				const rowBase = cy * width;
				for (let cx = cx0; cx <= cx1; cx += 1) {
					const cell = rowBase + cx;
					const bucket = dense[cell];
					if (bucket) {
						bucket[offsets[cell]] = i;
						offsets[cell] += 1;
					}
				}
			}
		}
		return { cellDeg, minX, minY, maxX, maxY, width, dense, sparse: null };
	}

	const lists = new Map<number, number[]>();
	for (let i = 0; i < count; i += 1) {
		const base = i * 4;
		const west = boxes[base];
		const east = boxes[base + 2];
		if (!(east >= west)) continue;
		const cx0 = Math.floor(west / cellDeg);
		const cx1 = Math.floor(east / cellDeg);
		const cy0 = Math.floor(boxes[base + 1] / cellDeg);
		const cy1 = Math.floor(boxes[base + 3] / cellDeg);
		for (let cy = cy0; cy <= cy1; cy += 1) {
			for (let cx = cx0; cx <= cx1; cx += 1) {
				const key = sparseCellKey(cx, cy);
				const list = lists.get(key);
				if (list) list.push(i);
				else lists.set(key, [i]);
			}
		}
	}
	const sparse = new Map<number, Int32Array>();
	for (const [key, list] of lists) {
		sparse.set(key, Int32Array.from(list));
	}
	return { cellDeg, minX, minY, maxX, maxY, width, dense: null, sparse };
}

function getRoadV3Index(data: Data): RoadV3Index | null {
	const roads = data.roads;
	if (!roads) return null;
	const cached = roadV3IndexCache.get(roads);
	if (cached) return cached;

	const features = roads.features;
	const count = features.length;
	const boxes = new Float64Array(count * 4);
	const kinds: string[] = new Array(count);
	const v2Included = new Uint8Array(count);
	const parts: Float64Array[][] = new Array(count);

	for (let i = 0; i < count; i += 1) {
		const feature = features[i];
		const raw = feature.properties;
		const kind = typeof raw?.kind === "string" ? raw.kind.trim() : "";
		kinds[i] = kind;
		v2Included[i] =
			majorRoadKindSet.has(kind) ||
			raw?.alley === true ||
			kind === "residential"
				? 1
				: 0;

		const featureParts = extractLineParts(feature.geometry);
		parts[i] = featureParts;

		const base = i * 4;
		if (featureParts.length === 0) {
			boxes[base] = 1;
			boxes[base + 2] = -1;
			continue;
		}
		let west = Number.POSITIVE_INFINITY;
		let south = Number.POSITIVE_INFINITY;
		let east = Number.NEGATIVE_INFINITY;
		let north = Number.NEGATIVE_INFINITY;
		for (let p = 0; p < featureParts.length; p += 1) {
			const chain = featureParts[p];
			for (let k = 0; k < chain.length; k += 2) {
				const lon = chain[k];
				const lat = chain[k + 1];
				if (lon < west) west = lon;
				if (lon > east) east = lon;
				if (lat < south) south = lat;
				if (lat > north) north = lat;
			}
		}
		boxes[base] = west;
		boxes[base + 1] = south;
		boxes[base + 2] = east;
		boxes[base + 3] = north;
	}

	const index: RoadV3Index = {
		boxes,
		kinds,
		v2Included,
		parts,
		grid: buildBoxGrid(boxes, ROAD_CELL_DEG),
		seen: new Int32Array(count),
		gen: 0,
	};
	roadV3IndexCache.set(roads, index);
	return index;
}

function nextGen(index: RoadV3Index): number {
	if (index.gen >= 0x7fffffff) {
		index.seen.fill(0);
		index.gen = 1;
	} else {
		index.gen += 1;
	}
	return index.gen;
}

function measureAccessV3WithIndex(
	index: RoadV3Index,
	center: Coordinates,
	radiusKm: number,
	classWeights: Readonly<Record<string, number>>,
): AccessV3Metrics {
	if (!(radiusKm > 0)) {
		return { segments: 0, rawKm: 0, weightedKm: 0, previouslyExcludedKm: 0 };
	}

	const mPerDegLon = EQUATOR_M * Math.cos((center.lat * Math.PI) / 180);
	const dLat = (radiusKm * 1000) / MERIDIAN_M + 1e-5;
	const dLon = (radiusKm * 1000) / Math.max(1, mPerDegLon) + 1e-5;
	const qWest = center.lon - dLon;
	const qSouth = center.lat - dLat;
	const qEast = center.lon + dLon;
	const qNorth = center.lat + dLat;

	const { grid, boxes, kinds, v2Included, parts, seen } = index;
	const gen = nextGen(index);

	let segments = 0;
	let rawKm = 0;
	let weightedKm = 0;
	let previouslyExcludedKm = 0;

	const processBucket = (bucket: Int32Array | null | undefined) => {
		if (!bucket) return;
		for (let b = 0; b < bucket.length; b += 1) {
			const i = bucket[b];
			if (seen[i] === gen) continue;
			seen[i] = gen;

			const base = i * 4;
			if (
				boxes[base + 2] < qWest ||
				boxes[base] > qEast ||
				boxes[base + 3] < qSouth ||
				boxes[base + 1] > qNorth
			) {
				continue;
			}

			const weight = classWeights[kinds[i]];
			if (!(typeof weight === "number" && weight > 0)) continue;

			const featureParts = parts[i];
			let featureKm = 0;
			for (let p = 0; p < featureParts.length; p += 1) {
				const chain = featureParts[p];
				for (let k = 2; k < chain.length; k += 2) {
					featureKm += clipSegmentLengthKm(
						chain[k - 2],
						chain[k - 1],
						chain[k],
						chain[k + 1],
						center,
						radiusKm,
						mPerDegLon,
					);
				}
			}

			if (featureKm > 0) {
				segments += 1;
				rawKm += featureKm;
				weightedKm += featureKm * weight;
				if (v2Included[i] === 0) {
					previouslyExcludedKm += featureKm;
				}
			}
		}
	};

	const cx0 = Math.floor(qWest / grid.cellDeg);
	const cx1 = Math.floor(qEast / grid.cellDeg);
	const cy0 = Math.floor(qSouth / grid.cellDeg);
	const cy1 = Math.floor(qNorth / grid.cellDeg);

	if (grid.dense) {
		const lx0 = Math.max(0, cx0 - grid.minX);
		const lx1 = Math.min(grid.maxX - grid.minX, cx1 - grid.minX);
		const ly0 = Math.max(0, cy0 - grid.minY);
		const ly1 = Math.min(grid.maxY - grid.minY, cy1 - grid.minY);
		for (let cy = ly0; cy <= ly1; cy += 1) {
			const rowBase = cy * grid.width;
			for (let cx = lx0; cx <= lx1; cx += 1) {
				processBucket(grid.dense[rowBase + cx]);
			}
		}
	} else if (grid.sparse) {
		for (let cy = cy0; cy <= cy1; cy += 1) {
			for (let cx = cx0; cx <= cx1; cx += 1) {
				processBucket(grid.sparse.get(sparseCellKey(cx, cy)));
			}
		}
	}

	return { segments, rawKm, weightedKm, previouslyExcludedKm };
}

/**
 * Computes Access v3 metrics (segment count, raw km, class-weighted km, and
 * previously excluded km) inside the circle `(center, radiusKm)`.
 */
export function measureAccessV3(
	data: Data,
	center: Coordinates,
	radiusKm: number,
	classWeights: Readonly<Record<string, number>> = ACCESS_V3_CLASS_WEIGHTS,
): AccessV3Metrics {
	const index = getRoadV3Index(data);
	if (!index) {
		return { segments: 0, rawKm: 0, weightedKm: 0, previouslyExcludedKm: 0 };
	}
	return measureAccessV3WithIndex(index, center, radiusKm, classWeights);
}

const referenceAccessV3Cache = new WeakMap<Data, Map<string, number[]>>();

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

function classWeightsSignature(
	classWeights: Readonly<Record<string, number>>,
): string {
	if (classWeights === ACCESS_V3_CLASS_WEIGHTS) return "default";
	return Object.keys(classWeights)
		.sort()
		.map((k) => `${k}=${classWeights[k]}`)
		.join(",");
}

function getReferenceWeightedKmDistribution(
	data: Data,
	target: ScoreTarget,
	radiusKm: number,
	demandMode: DemandSpatialMode,
	classWeights: Readonly<Record<string, number>>,
): number[] {
	const key = `${target}|${radiusKm}|${demandMode}|${layerSignature(data)}|${classWeightsSignature(classWeights)}`;
	let byKey = referenceAccessV3Cache.get(data);
	if (!byKey) {
		byKey = new Map();
		referenceAccessV3Cache.set(data, byKey);
	}
	const cached = byKey.get(key);
	if (cached) return cached;

	const index = getRoadV3Index(data);
	if (!index) {
		byKey.set(key, []);
		return [];
	}

	const anchors = liveReferenceWardAnchors(data, target, radiusKm, demandMode);
	const values = anchors.map(
		(anchor) =>
			measureAccessV3WithIndex(index, anchor.point, radiusKm, classWeights)
				.weightedKm,
	);
	byKey.set(key, values);
	return values;
}

function summarizeLeader(
	entries: readonly { siteId: string; score: number | null }[],
): { leader: string | null; marginRaw: number | null } {
	const scored = entries.filter(
		(entry): entry is { siteId: string; score: number } =>
			typeof entry.score === "number" && Number.isFinite(entry.score),
	);
	if (scored.length === 0) return { leader: null, marginRaw: null };
	if (scored.length === 1) return { leader: scored[0].siteId, marginRaw: null };
	const sorted = [...scored].sort(
		(a, b) => b.score - a.score || a.siteId.localeCompare(b.siteId),
	);
	const marginRaw = sorted[0].score - sorted[1].score;
	if (Math.abs(marginRaw) <= DEFAULT_TIE_EPSILON) {
		return { leader: null, marginRaw: 0 };
	}
	return { leader: sorted[0].siteId, marginRaw };
}

/**
 * Side-by-side comparison between default `hue-site-score.v2` (binary major +
 * residential/alley segment count) and `hue-site-score.v3-access-preview`
 * (circle-clipped road length in km weighted by navigable road class).
 */
export function compareAccessV3(
	input: CompareAccessV3Input,
): AccessV3Comparison {
	const weightCheck = validateSiteWeights(input.weights);
	if (!weightCheck.valid) {
		throw new Error(
			`Invalid site weights (${weightCheck.reason}): demand=${input.weights.demand}, competition=${input.weights.competition}, access=${input.weights.access}`,
		);
	}

	const demandMode = input.demandMode ?? defaultDemandMode(input.target);
	const classWeights = input.classWeights ?? ACCESS_V3_CLASS_WEIGHTS;
	const refWeightedKm = getReferenceWeightedKmDistribution(
		input.data,
		input.target,
		input.radiusKm,
		demandMode,
		classWeights,
	);
	const index = getRoadV3Index(input.data);

	const rows: AccessV3ComparisonRow[] = input.results.map((res, idx) => {
		const fallbackLetter = SITE_FALLBACK_LABELS[idx] ?? String(idx + 1);
		const siteId =
			res.siteId ?? res.pin.anchorId ?? (res.pin.name || fallbackLetter);
		const label = res.label ?? (res.pin.name || fallbackLetter);
		const pct = res.percentilesRaw ?? null;
		const v2Segments =
			res.main !== null && res.local !== null ? res.main + res.local : null;

		if (
			res.reason !== null ||
			pct === null ||
			!index ||
			refWeightedKm.length === 0
		) {
			return {
				siteId,
				label,
				v2Segments,
				v2AccessPct: pct?.access ?? null,
				v3Segments: null,
				v3RawKm: null,
				v3WeightedKm: null,
				v3PreviouslyExcludedKm: null,
				v3AccessPct: null,
				v2ScoreRaw: res.scoreRaw ?? null,
				v3ScoreRaw: null,
				deltaAccessPct: null,
				deltaScore: null,
			};
		}

		const metrics = measureAccessV3WithIndex(
			index,
			{ lon: res.pin.lon, lat: res.pin.lat },
			input.radiusKm,
			classWeights,
		);
		const v3AccessPct = midrankPercentile(refWeightedKm, metrics.weightedKm);
		const v2ScoreRaw =
			(pct.demand * input.weights.demand +
				pct.competition * input.weights.competition +
				pct.access * input.weights.access) /
			100;
		const v3ScoreRaw =
			(pct.demand * input.weights.demand +
				pct.competition * input.weights.competition +
				v3AccessPct * input.weights.access) /
			100;

		return {
			siteId,
			label,
			v2Segments,
			v2AccessPct: pct.access,
			v3Segments: metrics.segments,
			v3RawKm: metrics.rawKm,
			v3WeightedKm: metrics.weightedKm,
			v3PreviouslyExcludedKm: metrics.previouslyExcludedKm,
			v3AccessPct,
			v2ScoreRaw,
			v3ScoreRaw,
			deltaAccessPct: v3AccessPct - pct.access,
			deltaScore: v3ScoreRaw - v2ScoreRaw,
		};
	});

	const v2Summary = summarizeLeader(
		rows.map((row) => ({ siteId: row.siteId, score: row.v2ScoreRaw })),
	);
	const v3Summary = summarizeLeader(
		rows.map((row) => ({ siteId: row.siteId, score: row.v3ScoreRaw })),
	);

	return {
		formulaVersion: ACCESS_V3_FORMULA_VERSION,
		referenceCount: refWeightedKm.length,
		rows,
		v2Leader: v2Summary.leader,
		v3Leader: v3Summary.leader,
		rankChanged: v2Summary.leader !== v3Summary.leader,
		v2MarginRaw: v2Summary.marginRaw,
		v3MarginRaw: v3Summary.marginRaw,
	};
}
