/**
 * HUE-21/HUE-22 + P0.1/P0.2/P0.3 — site score for a business pin and market
 * gaps per ward. Pure module: no React, no DOM, no revenue model, safe to unit
 * test.
 *
 * A pin is compared with one reference point per covered ward (the recorded POI
 * nearest that ward's mean POI position), scored on the exact same radius
 * (`distance <= radiusKm`) and filter. A percentile therefore reads "against
 * the covered wards of this snapshot", never as an absolute market claim, and
 * every readout carries its sample size, reference version, formula version,
 * and raw breakdown.
 *
 * Competition is the inverse of the recorded target count: a ward whose point
 * coverage is missing is excluded from the reference, never scored as the
 * weakest competition.
 */

import {
	broadGroupOfIndustry,
	type CompetitorTerm,
	competitorSampleMinimum,
	dedupeFeaturesById,
	type Industry,
	industryCompetitorTerm,
	industryLabel,
	insideTerritory,
	isIndustry,
	type Locale,
	majorRoadKinds,
	matchesIndustry,
	polygonContains,
	type SupportCounts,
} from "./competition";
import { matchesMarketCategory } from "./market-categories";
import type { Data } from "./model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	poiGroup,
	poiGroupLabel,
	pointProperties,
} from "./points";
import {
	EQUATOR_M,
	MERIDIAN_M,
	pointToRoadMetres,
	roadProperties,
} from "./roads";
import {
	precomputedSamples,
	type ReferenceSample,
	type RoadBoxes,
	roadBoxes,
} from "./site-index";
import { wardMissingColor, wardTint } from "./wards";
import { featureProperties } from "./workspace-data";

/* ---------------------------------------------------------------- constants */

export const SITE_FORMULA_VERSION = "hue-site-score.v2";

export const SITE_REFERENCE_UNIT = "ward-representative-center-circle";

export const SITE_REFERENCE_UNIT_DESCRIPTION: Record<Locale, string> = {
	vi: "Mỗi phường có dữ liệu được đại diện bởi 1 tâm (POI ghi nhận gần vị trí trung bình của phường nhất), đánh giá trên cùng vòng bán kính ≤ radiusKm và cùng bộ lọc ngành.",
	en: "Each covered ward is represented by 1 center (the recorded POI nearest that ward's mean POI position), evaluated over the exact same circle radius ≤ radiusKm and industry filter.",
};

export const UNIFORM_DISTRIBUTION_NOTE: Record<Locale, string> = {
	vi: "Mật độ dân cư cấp phường giả định phân bố đều trong từng phường theo hồ sơ 2025; không phải dân số thực tế theo từng dãy nhà.",
	en: "Ward-level resident density assumes uniform distribution within each ward (2025 administrative profile), not block-level headcount.",
};

export const WATER_OVERLAP_NOTE: Record<Locale, string> = {
	vi: "Vòng bán kính hình học có thể phủ mặt nước (như sông Hương) hoặc khu vực không có dân cư; khoảng cách thẳng không phản ánh tuyến đi bộ hay cầu qua sông.",
	en: "A geometric circle may overlap water (such as the Hương River) or uninhabited ground; straight-line distance does not model bridges or walking routes.",
};

export const ROAD_DISTANCE_NOTE: Record<Locale, string> = {
	vi: "Khoảng cách đường thẳng hình học tới tim đường chính hoặc cầu gần nhất; không phải thời gian đi bộ hay khoảng cách tới lối vào.",
	en: "Geometric straight-line distance to the nearest major road centerline or bridge; not walking time or entrance distance.",
};

/** All radii supported by direct scoring and the precomputed reference set. */
export const supportedSiteRadii = [0.25, 0.5, 0.75, 1, 2] as const;

/** The four comparison radii used by /hue/compare (250/500/750/1,000 m). */
export const compareSiteRadii = [0.25, 0.5, 0.75, 1] as const;

/* ------------------------------------------------------- sectors & targets */

export type Sector = "food" | "shopping" | "lodging";

/** Exact narrow industry (default for Compare) or legacy broad sector. */
export type ScoreTarget = Industry | Sector;

export const legacySectors: readonly Sector[] = ["food", "shopping", "lodging"];

// The ordinary map combines shops with services. Screening needs retail only.
const services = new Set([
	"motorcycle_repair",
	"car_repair",
	"beauty",
	"hairdresser",
	"laundry",
	"tattoo",
	"copyshop",
	"photo",
]);

function inSector(kind: string, sector: Sector): boolean {
	return (
		poiGroup(kind) === sector && (sector !== "shopping" || !services.has(kind))
	);
}

/**
 * Single source of truth for POI matching by exact industry or legacy sector.
 * Exact industries (`cafe`, `restaurant`, `hotel`, `school`, `tourism`) NEVER
 * collapse into broad sectors.
 */
export function matchesScoreTarget(
	feature: GeoJSON.Feature,
	target: ScoreTarget,
): boolean {
	if (isIndustry(target)) return matchesIndustry(feature, target);
	return inSector(pointProperties(feature).kind, target);
}

export type SitePin = {
	lon: number;
	lat: number;
	name: string;
	/**
	 * Optional stable POI source ID if the pin explicitly targets an existing
	 * place to exclude from counted competitors. Never auto-populated for free pins.
	 */
	anchorId?: string;
};

export type PillarKey = "demand" | "competition" | "access";

export type Pillars = { demand: number; competition: number; access: number };

/**
 * Illustrative weights, in the spirit of the HUE-22 example table: they sum to
 * 100 per sector and were not validated against revenue or footfall.
 */
export const siteWeights: Record<Sector, Pillars> = {
	food: { demand: 40, competition: 35, access: 25 },
	shopping: { demand: 45, competition: 30, access: 25 },
	lodging: { demand: 35, competition: 40, access: 25 },
};

export const industryWeights: Record<Industry, Pillars> = {
	cafe: { demand: 40, competition: 35, access: 25 },
	restaurant: { demand: 40, competition: 35, access: 25 },
	hotel: { demand: 35, competition: 40, access: 25 },
	school: { demand: 40, competition: 35, access: 25 },
	tourism: { demand: 40, competition: 35, access: 25 },
};

export function defaultSiteWeights(target: ScoreTarget): Pillars {
	if (isIndustry(target)) return industryWeights[target];
	return siteWeights[target];
}

export type WeightValidation = {
	valid: boolean;
	reason: string | null;
};

/**
 * Strict weight validation: finite, non-negative, sum === 100.
 * Never silently renormalizes or substitutes missing weights.
 */
export function validateSiteWeights(weights: Pillars): WeightValidation {
	const values = [weights.demand, weights.competition, weights.access];
	if (
		!values.every(
			(value) => typeof value === "number" && Number.isFinite(value),
		)
	)
		return { valid: false, reason: "non-finite" };
	if (values.some((value) => value < 0))
		return { valid: false, reason: "negative" };
	const sum = weights.demand + weights.competition + weights.access;
	if (Math.abs(sum - 100) > 1e-9)
		return { valid: false, reason: "sum-not-100" };
	return { valid: true, reason: null };
}

/**
 * Below this many covered wards the percentile scale carries no information, so
 * the pin is reported as sparse instead of scored.
 */
export const minReferenceSamples = 5;

export type DemandSpatialMode = "multi-ward" | "center-ward";

export type ScoreSitesOptions = {
	/**
	 * Optional explicit stable POI IDs to exclude from counted competitors.
	 * Free pins without explicit anchor IDs NEVER auto-exclude the nearest POI.
	 */
	excludeAnchorIds?: readonly string[];
	/** Optional per-pin anchor IDs aligned with `pins` (merged with `pin.anchorId`). */
	pinAnchorIds?: readonly (string | null | undefined)[];
	/** Recorded reason when an explicit anchor ID is excluded. */
	excludeReason?: string;
	/**
	 * Demand spatial attribution mode:
	 * - `"multi-ward"` (default for exact Industries): area-weighted ward circle
	 *   intersection with hole support and outside-city clamping.
	 * - `"center-ward"` (default for legacy broad Sectors to preserve backward
	 *   compatibility on /hue): center ward density × πr².
	 */
	demandMode?: DemandSpatialMode;
	/** Set false to bypass per-session raw metrics cache (defaults to true). */
	useCache?: boolean;
};

export function defaultDemandMode(target: ScoreTarget): DemandSpatialMode {
	return isIndustry(target) ? "multi-ward" : "center-ward";
}

/* --------------------------------------------------------------- geometry */

type Box = [number, number, number, number];
type Position = [number, number];

/** About 2 km per cell, so a 0.25–2 km circle touches a handful of cells. */
const cellDeg = 0.02;

/**
 * Deterministic odd grid resolution for circle-to-ward area estimation.
 * Odd resolution guarantees the exact circle center `(0, 0)` is always sampled;
 * N = 25 yields 489 deterministic interior points per circle.
 */
const CIRCLE_GRID_N = 25;

function boxOfGeometry(
	geometry: GeoJSON.Geometry | null | undefined,
): Box | null {
	if (!geometry) return null;
	const box: Box = [
		Number.POSITIVE_INFINITY,
		Number.POSITIVE_INFINITY,
		Number.NEGATIVE_INFINITY,
		Number.NEGATIVE_INFINITY,
	];
	const walk = (value: unknown): void => {
		if (!Array.isArray(value)) return;
		const [first, second] = value;
		if (typeof first === "number" && typeof second === "number") {
			if (!Number.isFinite(first) || !Number.isFinite(second)) return;
			box[0] = Math.min(box[0], first);
			box[1] = Math.min(box[1], second);
			box[2] = Math.max(box[2], first);
			box[3] = Math.max(box[3], second);
			return;
		}
		for (const child of value) walk(child);
	};
	walk((geometry as { coordinates?: unknown }).coordinates);
	return Number.isFinite(box[0]) ? box : null;
}

function boxesHit(a: Box, b: Box): boolean {
	return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

type Grid = {
	buckets: Map<string, number[]>;
	boxes: (Box | null)[];
	features: GeoJSON.Feature[];
};

const gridCache = new WeakMap<GeoJSON.FeatureCollection, Grid>();

/**
 * One bucketed index per collection object, built on first use and reused for
 * the session. Features are filed under every cell their bounding box spans.
 */
function gridOf(
	collection: GeoJSON.FeatureCollection | undefined,
): Grid | null {
	if (!collection) return null;
	const cached = gridCache.get(collection);
	if (cached) return cached;
	const buckets = new Map<string, number[]>();
	const boxes: (Box | null)[] = [];
	collection.features.forEach((feature, index) => {
		const box = boxOfGeometry(feature.geometry);
		boxes.push(box);
		if (!box) return;
		const west = Math.floor(box[0] / cellDeg);
		const east = Math.floor(box[2] / cellDeg);
		const south = Math.floor(box[1] / cellDeg);
		const north = Math.floor(box[3] / cellDeg);
		for (let x = west; x <= east; x += 1) {
			for (let y = south; y <= north; y += 1) {
				const key = `${x}:${y}`;
				const list = buckets.get(key);
				if (list) list.push(index);
				else buckets.set(key, [index]);
			}
		}
	});
	const grid: Grid = { buckets, boxes, features: collection.features };
	gridCache.set(collection, grid);
	return grid;
}

function circleBox(point: Coordinates, radiusKm: number): Box {
	const dLat = radiusKm / 0.110574 / 1000;
	const cos = Math.max(1e-6, Math.abs(Math.cos((point.lat * Math.PI) / 180)));
	// A conservative bound must contain the spherical POI circle as well as road segments.
	const dLon = dLat / cos;
	return [
		point.lon - dLon,
		point.lat - dLat,
		point.lon + dLon,
		point.lat + dLat,
	];
}

/** Every feature whose box touches the query box, each feature once. */
function candidates(grid: Grid, box: Box): GeoJSON.Feature[] {
	const west = Math.floor(box[0] / cellDeg);
	const east = Math.floor(box[2] / cellDeg);
	const south = Math.floor(box[1] / cellDeg);
	const north = Math.floor(box[3] / cellDeg);
	const seen = new Set<number>();
	for (let x = west; x <= east; x += 1) {
		for (let y = south; y <= north; y += 1) {
			for (const index of grid.buckets.get(`${x}:${y}`) ?? []) {
				seen.add(index);
			}
		}
	}
	const found: GeoJSON.Feature[] = [];
	for (const index of seen) {
		const featureBox = grid.boxes[index];
		if (featureBox && boxesHit(featureBox, box))
			found.push(grid.features[index]);
	}
	return found;
}

const dedupedCollectionCache = new WeakMap<
	GeoJSON.FeatureCollection,
	GeoJSON.Feature[]
>();

function uniqueFeaturesOf(
	collection: GeoJSON.FeatureCollection | undefined,
): GeoJSON.Feature[] {
	if (!collection) return [];
	const cached = dedupedCollectionCache.get(collection);
	if (cached) return cached;
	const unique = dedupeFeaturesById(collection.features);
	dedupedCollectionCache.set(collection, unique);
	return unique;
}

/**
 * Recorded points inside the circle (`distance <= radiusKm`), deduplicated
 * deterministically by stable non-empty `id` so distinct points at identical
 * coordinates are preserved while duplicate IDs are never double-counted.
 */
function pointsInRadius(
	collection: GeoJSON.FeatureCollection | undefined,
	point: Coordinates,
	radiusKm: number,
): GeoJSON.Feature[] {
	if (!collection) return [];
	const found: GeoJSON.Feature[] = [];
	for (const feature of uniqueFeaturesOf(collection)) {
		const coordinates = coordinatesOf(feature);
		if (coordinates && distanceKm(point, coordinates) <= radiusKm)
			found.push(feature);
	}
	return found;
}

/**
 * Road segments inside the circle, measured to the centre line. A segment that
 * enters and leaves the circle twice is still one feature and counts once.
 */
function roadsFromGrid(
	grid: Grid | null,
	point: Coordinates,
	radiusKm: number,
): GeoJSON.Feature[] {
	if (!grid) return [];
	const metres = radiusKm * 1000;
	const position: [number, number] = [point.lon, point.lat];
	const found: GeoJSON.Feature[] = [];
	for (const feature of candidates(grid, circleBox(point, radiusKm))) {
		if (pointToRoadMetres(position, feature) <= metres) found.push(feature);
	}
	return found;
}

/**
 * Squared metres from the point to one stored box, on the same graticule scale
 * as `pointToRoadMetres`, so it can never exceed the distance to a centre line
 * inside that box.
 */
function boxSquaredMetres(
	point: Coordinates,
	west: number,
	south: number,
	east: number,
	north: number,
	scaleX: number,
): number {
	const dx =
		point.lon < west
			? (west - point.lon) * scaleX
			: point.lon > east
				? (point.lon - east) * scaleX
				: 0;
	const dy =
		point.lat < south
			? (south - point.lat) * MERIDIAN_M
			: point.lat > north
				? (point.lat - north) * MERIDIAN_M
				: 0;
	return dx * dx + dy * dy;
}

/**
 * The same circle read from the checked-in box index. Boxes are stored rounded
 * outwards, and every feature is still measured exactly, so this can only skip a
 * road that is out of the circle under the metric the score already uses.
 */
function roadsFromBoxes(
	boxes: RoadBoxes,
	roads: GeoJSON.FeatureCollection | undefined,
	point: Coordinates,
	radiusKm: number,
): GeoJSON.Feature[] {
	const found: GeoJSON.Feature[] = [];
	if (!roads) return found;
	const metres = radiusKm * 1000;
	const limit = metres * metres;
	const scaleX = EQUATOR_M * Math.cos((point.lat * Math.PI) / 180);
	const position: [number, number] = [point.lon, point.lat];
	const count = Math.min(boxes.features, roads.features.length);
	for (let index = 0; index < count; index += 1) {
		const base = index * 4;
		// A stored max below its min is a feature without coordinates.
		if (boxes.quads[base + 2] < boxes.quads[base]) continue;
		if (
			boxSquaredMetres(
				point,
				boxes.originLon + boxes.quads[base] / boxes.units,
				boxes.originLat + boxes.quads[base + 1] / boxes.units,
				boxes.originLon + boxes.quads[base + 2] / boxes.units,
				boxes.originLat + boxes.quads[base + 3] / boxes.units,
				scaleX,
			) > limit
		)
			continue;
		const feature = roads.features[index];
		if (pointToRoadMetres(position, feature) <= metres) found.push(feature);
	}
	return found;
}

function roadsInRadius(
	data: Data,
	point: Coordinates,
	radiusKm: number,
): GeoJSON.Feature[] {
	const boxes = roadBoxes(data);
	if (boxes) return roadsFromBoxes(boxes, data.roads, point, radiusKm);
	return roadsFromGrid(gridOf(data.roads), point, radiusKm);
}

/** The radius the place card states as its nearest-street context. */
export const nearestRoadMaxMeters = 500;

export type NearestRoad = { feature: GeoJSON.Feature; meters: number };

/**
 * The closest published road centre line within `maxMeters`, or null when the
 * layer is absent or holds no road that close.
 */
export function nearestRoadWithin(
	data: Data,
	point: Coordinates,
	maxMeters: number = nearestRoadMaxMeters,
): NearestRoad | null {
	if (!Number.isFinite(point.lon) || !Number.isFinite(point.lat)) return null;
	if (!Number.isFinite(maxMeters) || maxMeters <= 0) return null;
	const position: [number, number] = [point.lon, point.lat];
	let best: NearestRoad | null = null;
	let bestId = "";
	for (const feature of roadsInRadius(data, point, maxMeters / 1000)) {
		const meters = pointToRoadMetres(position, feature);
		if (!Number.isFinite(meters) || meters > maxMeters) continue;
		const id = roadProperties(feature).id;
		if (
			best &&
			(meters > best.meters || (meters === best.meters && id >= bestId))
		)
			continue;
		best = { feature, meters };
		bestId = id;
	}
	return best;
}

/* ----------------------------------------------------- wards & intersection */

type WardCell = {
	code: string;
	name: string;
	population: number | null;
	areaKm2: number | null;
	polygons: Position[][][];
	box: Box | null;
};

const wardCache = new WeakMap<GeoJSON.FeatureCollection, WardCell[]>();

function polygonsOf(
	geometry: GeoJSON.Geometry | null | undefined,
): Position[][][] {
	if (geometry?.type === "Polygon") {
		return [geometry.coordinates as Position[][]];
	}
	if (geometry?.type === "MultiPolygon") {
		return geometry.coordinates as Position[][][];
	}
	return [];
}

function wardCells(
	collection: GeoJSON.FeatureCollection | undefined,
): WardCell[] {
	if (!collection) return [];
	const cached = wardCache.get(collection);
	if (cached) return cached;
	const cells: WardCell[] = [];
	for (const feature of collection.features) {
		const props = featureProperties(feature);
		const code = props.code || props.id;
		if (!code) continue;
		const geometry = feature.geometry;
		cells.push({
			code,
			name: props.name,
			population: props.population ?? null,
			areaKm2: props.areaKm2 ?? null,
			polygons: polygonsOf(geometry),
			box: boxOfGeometry(geometry),
		});
	}
	wardCache.set(collection, cells);
	return cells;
}

function polygonHolds(polygon: Position[][], point: Coordinates): boolean {
	return polygonContains(polygon, point);
}

/**
 * The ward whose polygon holds the pin (honoring inner holes and MultiPolygon).
 */
function wardAt(cells: WardCell[], point: Coordinates): WardCell | null {
	for (const cell of cells) {
		if (
			cell.box &&
			!boxesHit(cell.box, [point.lon, point.lat, point.lon, point.lat])
		)
			continue;
		if (cell.polygons.some((polygon) => polygonHolds(polygon, point)))
			return cell;
	}
	return null;
}

function densityOf(ward: WardCell): number | null {
	const { population, areaKm2 } = ward;
	if (population === null || areaKm2 === null) return null;
	if (!Number.isFinite(population) || !Number.isFinite(areaKm2)) return null;
	// A zero or negative profile area is "no data", never Infinity (EC-30).
	if (areaKm2 <= 0) return null;
	return population / areaKm2;
}

export type WardShare = {
	code: string;
	name: string;
	/** Area fraction of the survey circle falling inside this ward (0..1). */
	share: number;
	population: number | null;
	areaKm2: number | null;
	densityPerKm2: number | null;
};

export type WardCircleIntersection = {
	wardShares: WardShare[];
	multiWard: boolean;
	/** Area fraction of the circle falling outside all published ward polygons (or inside holes). */
	outsideShare: number;
	/** Area-weighted resident density (outside area contributes 0); null if any covered ward lacks density. */
	weightedDensityPerKm2: number | null;
	/** Weighted resident proxy inside the circle (`weightedDensityPerKm2 × πr²`); null if density missing. */
	proxy: number | null;
};

type Edge = [number, number, number, number]; // x0, y0, x1, y1

function ringEdgesInBand(
	ring: Position[],
	minLat: number,
	maxLat: number,
): Edge[] {
	const edges: Edge[] = [];
	const len = ring.length;
	if (len < 3) return edges;
	for (let index = 0, previous = len - 1; index < len; previous = index++) {
		const [x0, y0] = ring[index];
		const [x1, y1] = ring[previous];
		const lo = y0 < y1 ? y0 : y1;
		const hi = y0 > y1 ? y0 : y1;
		if (hi < minLat || lo > maxLat) continue;
		edges.push([x0, y0, x1, y1]);
	}
	return edges;
}

function scanlineRingFlags(
	edges: readonly Edge[],
	rowLat: number,
	rowLons: readonly number[],
): boolean[] {
	const xs: number[] = [];
	for (const [x0, y0, x1, y1] of edges) {
		if (y0 > rowLat !== y1 > rowLat) {
			xs.push(((x1 - x0) * (rowLat - y0)) / (y1 - y0) + x0);
		}
	}
	const flags = new Array<boolean>(rowLons.length).fill(false);
	if (xs.length < 2) return flags;
	xs.sort((a, b) => a - b);
	// Match `ringContains`: point is inside iff an odd number of crossings lie strictly to the right (`lon < x`).
	let crossing = 0;
	const totalCrossings = xs.length;
	for (let col = 0; col < rowLons.length; col += 1) {
		const lon = rowLons[col];
		while (crossing < totalCrossings && !(lon < xs[crossing])) crossing += 1;
		flags[col] = ((totalCrossings - crossing) & 1) === 1;
	}
	return flags;
}

function intersectCircleWithCells(
	cells: WardCell[],
	point: Coordinates,
	radiusKm: number,
): WardCircleIntersection {
	if (!cells.length || !Number.isFinite(radiusKm) || radiusKm <= 0) {
		return {
			wardShares: [],
			multiWard: false,
			outsideShare: 1,
			weightedDensityPerKm2: null,
			proxy: null,
		};
	}

	const rM = radiusKm * 1000;
	const r2 = rM * rM;
	const scaleX = Math.max(
		1e-6,
		EQUATOR_M * Math.cos((point.lat * Math.PI) / 180),
	);
	const dLat = rM / MERIDIAN_M;
	const dLon = rM / scaleX;
	const queryBox: Box = [
		point.lon - dLon,
		point.lat - dLat,
		point.lon + dLon,
		point.lat + dLat,
	];

	const candidateCells = cells.filter(
		(cell) => !cell.box || boxesHit(cell.box, queryBox),
	);
	if (!candidateCells.length) {
		return {
			wardShares: [],
			multiWard: false,
			outsideShare: 1,
			weightedDensityPerKm2: null,
			proxy: null,
		};
	}

	// Pre-filter each candidate ward's ring edges to the circle's latitude band.
	const prepared = candidateCells.map((cell) => ({
		cell,
		polygons: cell.polygons
			.map((polygon) => {
				const [outer, ...holes] = polygon;
				if (!outer || outer.length < 3) return null;
				const outerEdges = ringEdgesInBand(outer, queryBox[1], queryBox[3]);
				if (!outerEdges.length) return null;
				const holeEdges = holes
					.map((hole) => ringEdgesInBand(hole, queryBox[1], queryBox[3]))
					.filter((edges) => edges.length > 0);
				return { outerEdges, holeEdges };
			})
			.filter(
				(
					poly,
				): poly is {
					outerEdges: Edge[];
					holeEdges: Edge[][];
				} => poly !== null,
			),
	}));

	const counts = new Int32Array(prepared.length);
	let totalSamples = 0;
	let outsideCount = 0;

	for (let iy = 0; iy < CIRCLE_GRID_N; iy += 1) {
		const dy = (((iy + 0.5) / CIRCLE_GRID_N) * 2 - 1) * rM;
		const dy2 = dy * dy;
		if (dy2 > r2) continue;
		const rowLat = point.lat + dy / MERIDIAN_M;
		const rowLons: number[] = [];
		for (let ix = 0; ix < CIRCLE_GRID_N; ix += 1) {
			const dx = (((ix + 0.5) / CIRCLE_GRID_N) * 2 - 1) * rM;
			if (dx * dx + dy2 <= r2) {
				rowLons.push(point.lon + dx / scaleX);
			}
		}
		if (!rowLons.length) continue;
		totalSamples += rowLons.length;

		// Assign each sample point to at most one ward (first match in published
		// order), preventing double-counting when two ward polygons overlap.
		const assigned = new Uint8Array(rowLons.length);
		for (let wIdx = 0; wIdx < prepared.length; wIdx += 1) {
			const entry = prepared[wIdx];
			if (!entry.polygons.length) continue;
			const inWard = new Uint8Array(rowLons.length);
			for (const poly of entry.polygons) {
				const inOuter = scanlineRingFlags(poly.outerEdges, rowLat, rowLons);
				for (const hole of poly.holeEdges) {
					const inHole = scanlineRingFlags(hole, rowLat, rowLons);
					for (let col = 0; col < rowLons.length; col += 1) {
						if (inHole[col]) inOuter[col] = false;
					}
				}
				for (let col = 0; col < rowLons.length; col += 1) {
					if (inOuter[col]) inWard[col] = 1;
				}
			}
			for (let col = 0; col < rowLons.length; col += 1) {
				if (!assigned[col] && inWard[col]) {
					assigned[col] = 1;
					counts[wIdx] += 1;
				}
			}
		}
		for (let col = 0; col < rowLons.length; col += 1) {
			if (!assigned[col]) outsideCount += 1;
		}
	}

	if (totalSamples === 0) {
		return {
			wardShares: [],
			multiWard: false,
			outsideShare: 1,
			weightedDensityPerKm2: null,
			proxy: null,
		};
	}

	const wardShares: WardShare[] = [];
	for (let wIdx = 0; wIdx < prepared.length; wIdx += 1) {
		const count = counts[wIdx];
		if (count <= 0) continue;
		const cell = prepared[wIdx].cell;
		wardShares.push({
			code: cell.code,
			name: cell.name,
			share: count / totalSamples,
			population: cell.population,
			areaKm2: cell.areaKm2,
			densityPerKm2: densityOf(cell),
		});
	}

	wardShares.sort((a, b) => b.share - a.share || a.code.localeCompare(b.code));

	const outsideShare = outsideCount / totalSamples;
	const allDensitiesValid =
		wardShares.length > 0 &&
		wardShares.every((share) => share.densityPerKm2 !== null);
	const weightedDensityPerKm2 = allDensitiesValid
		? wardShares.reduce(
				(sum, entry) => sum + entry.share * (entry.densityPerKm2 ?? 0),
				0,
			)
		: null;
	const areaKm2 = Math.PI * radiusKm * radiusKm;
	const proxy =
		weightedDensityPerKm2 === null ? null : weightedDensityPerKm2 * areaKm2;

	return {
		wardShares,
		multiWard: wardShares.length > 1,
		outsideShare,
		weightedDensityPerKm2,
		proxy,
	};
}

/**
 * Public pure helper for multi-ward circle intersection with hole support and
 * outside-city clamping (no double-counting).
 */
export function computeWardCircleIntersection(
	data: Data,
	point: Coordinates,
	radiusKm: number,
): WardCircleIntersection {
	return intersectCircleWithCells(wardCells(data.wards), point, radiusKm);
}

/* ----------------------------------------------------------------- pillars */

type BusinessSample = {
	/** Combined sample count, not legal entities. */
	companies: number | null;
	companyPoints: number | null;
	establishments: number | null;
};

export type NearestMajorRoad = {
	id: string;
	name: string;
	kind: string;
	meters: number;
	measurementBasis: "centerline-or-bridge-geometric";
	note: Record<Locale, string>;
};

export type ResidentProxyBreakdown = {
	label: Record<Locale, string>;
	value: number | null;
	weightedDensityPerKm2: number | null;
	unit: "residents-proxy";
	demandMode: DemandSpatialMode;
	multiWard: boolean;
	wardShares: WardShare[];
	outsideShare: number;
};

export type ActivityAttractorsBreakdown = {
	companies: number | null;
	companyPoints: number | null;
	establishments: number | null;
	reviewCompanies: number | null;
	education: number;
	lodging: number;
	tourism: number;
};

export type CoverageMetrics = {
	totalPois: number;
	matchedIndustryPois: number | null;
	countedCompetitors: number | null;
	broadGroupPois: number | null;
	roadsLoaded: boolean;
	poisLoaded: boolean;
	companiesLoaded: boolean;
	thinSample: boolean;
	thinSampleThreshold: number;
};

export type AxisState = "ok" | "missing" | "unloaded" | "zero" | "sparse";

export type PillarExplain = {
	axis: PillarKey;
	label: Record<Locale, string>;
	rawValue: number | null;
	unit: string;
	spatialScope: string;
	formula: string;
	sampleSize: number;
	referenceSize: number;
	referenceUnit: string;
	referenceVersion: string;
	formulaVersion: string;
	/** Unrounded midrank percentile (0–100) before display rounding. */
	percentileRaw: number | null;
	/** Rounded percentile for display (2 decimals). */
	percentileDisplay: number | null;
	weight: number;
	/** Unrounded weighted contribution: percentileRaw * weight / 100. */
	weightedContributionRaw: number | null;
	/** Rounded weighted contribution for display (2 decimals). */
	weightedContributionDisplay: number | null;
	/** True for competition axis (fewer recorded competitors => higher score). */
	competitionInverted: boolean;
	status: AxisState;
	statusReason: string | null;
};

type Raw = BusinessSample & {
	ward: string;
	wardName: string;
	wardShares: WardShare[];
	multiWard: boolean;
	outsideShare: number;
	density: number | null;
	weightedDensityPerKm2: number | null;
	proxy: number | null;
	reviewCompanies: number | null;
	matchedPoiCount: number | null;
	countedCompetitorCount: number | null;
	excludedAnchorIds: string[];
	excludedReason: string | null;
	competitorTerm: CompetitorTerm;
	broadGroupId: string | null;
	broadGroupLabel: Record<Locale, string> | null;
	broadGroupCount: number | null;
	support: SupportCounts;
	competitors: number | null;
	main: number | null;
	local: number | null;
	nearestMajorRoad: NearestMajorRoad | null;
	demand: number | null;
	competition: number | null;
	access: number | null;
	sampleSize: number;
};

function targetBroadGroup(target: ScoreTarget): {
	id: string;
	label: Record<Locale, string>;
} {
	if (isIndustry(target)) {
		const info = broadGroupOfIndustry(target);
		if (info) return info;
	}
	return {
		id: target,
		label: {
			vi: poiGroupLabel(target, "vi"),
			en: poiGroupLabel(target, "en"),
		},
	};
}

function targetCompetitorTerm(target: ScoreTarget): CompetitorTerm {
	if (isIndustry(target)) return industryCompetitorTerm(target);
	return "competitor";
}

function normalizeAnchorSet(ids?: readonly string[]): Set<string> {
	const set = new Set<string>();
	if (!ids) return set;
	for (const id of ids) {
		const trimmed = id.trim();
		if (trimmed) set.add(trimmed);
	}
	return set;
}

/**
 * Demand = resident proxy (multi-ward intersection for exact industries; center
 * ward density × πr² for legacy broad sectors) + sampled business sites in the
 * circle (OSM company points + Overture establishments; no review points).
 * Competition = deduplicated target count after optional explicit anchor-ID
 * exclusion, inverted downstream. Never merges POIs and companies into one count.
 */
function rawPillars(
	data: Data,
	cells: WardCell[],
	ward: WardCell | null,
	point: Coordinates,
	target: ScoreTarget,
	radiusKm: number,
	demandMode: DemandSpatialMode,
	excludeAnchorIds?: readonly string[],
	excludeReason?: string,
): Raw {
	const intersection = intersectCircleWithCells(cells, point, radiusKm);
	const centerDensity = ward ? densityOf(ward) : null;
	const area = Math.PI * radiusKm * radiusKm;
	const proxy =
		demandMode === "multi-ward"
			? intersection.proxy
			: centerDensity === null
				? null
				: centerDensity * area;
	const weightedDensityPerKm2 =
		demandMode === "multi-ward"
			? intersection.weightedDensityPerKm2
			: centerDensity;

	const broad = targetBroadGroup(target);
	const competitorTerm = targetCompetitorTerm(target);
	const excludedSet = normalizeAnchorSet(excludeAnchorIds);
	const support: SupportCounts = { education: 0, lodging: 0, tourism: 0 };

	let matchedPoiCount: number | null = null;
	let countedCompetitorCount: number | null = null;
	let broadGroupCount: number | null = null;
	let sampleSize = 0;
	const excludedFound: string[] = [];

	if (data.pois) {
		const pois = pointsInRadius(data.pois, point, radiusKm);
		sampleSize = pois.length;
		matchedPoiCount = 0;
		countedCompetitorCount = 0;
		broadGroupCount = 0;
		for (const feature of pois) {
			const props = pointProperties(feature);
			const group = matchesMarketCategory(props.kind, ["tourism"])
				? "tourism"
				: poiGroup(props.kind);
			if (group === "education" || group === "lodging" || group === "tourism") {
				support[group] += 1;
			}
			if (group === broad.id) broadGroupCount += 1;

			if (matchesScoreTarget(feature, target)) {
				matchedPoiCount += 1;
				if (props.id && excludedSet.has(props.id)) {
					excludedFound.push(props.id);
				} else {
					countedCompetitorCount += 1;
				}
			}
		}
		excludedFound.sort((a, b) => a.localeCompare(b));
	}

	let companyPoints: number | null = null;
	let establishments: number | null = null;
	let reviewCompanies: number | null = null;
	if (data.companies) {
		companyPoints = 0;
		establishments = 0;
		reviewCompanies = 0;
		for (const feature of pointsInRadius(data.companies, point, radiusKm)) {
			const props = feature.properties;
			if (props?.verification === "review" || props?.sample === false) {
				if (props?.verification === "review") reviewCompanies += 1;
				continue;
			}
			if (props?.siteType === "overture-place") establishments += 1;
			else companyPoints += 1;
		}
	}

	const companies =
		companyPoints !== null && establishments !== null
			? companyPoints + establishments
			: null;

	let main: number | null = null;
	let local: number | null = null;
	let nearestMajorRoad: NearestMajorRoad | null = null;
	if (data.roads) {
		main = 0;
		local = 0;
		const position: [number, number] = [point.lon, point.lat];
		let bestMeters = Number.POSITIVE_INFINITY;
		let bestId = "";
		for (const feature of roadsInRadius(data, point, radiusKm)) {
			const props = roadProperties(feature);
			if (majorRoadKinds.includes(props.kind)) {
				main += 1;
				const meters = pointToRoadMetres(position, feature);
				if (
					Number.isFinite(meters) &&
					(meters < bestMeters || (meters === bestMeters && props.id < bestId))
				) {
					bestMeters = meters;
					bestId = props.id;
					nearestMajorRoad = {
						id: props.id,
						name: props.name,
						kind: props.kind,
						meters,
						measurementBasis: "centerline-or-bridge-geometric",
						note: ROAD_DISTANCE_NOTE,
					};
				}
			} else if (props.alley || props.kind === "residential") {
				local += 1;
			}
		}
	}

	const demand =
		proxy === null || companies === null ? null : proxy + companies;
	const access = main === null || local === null ? null : main + local;

	return {
		ward: ward?.code ?? "",
		wardName: ward?.name ?? "",
		wardShares: intersection.wardShares,
		multiWard: intersection.multiWard,
		outsideShare: intersection.outsideShare,
		density: centerDensity,
		weightedDensityPerKm2,
		proxy,
		companies,
		companyPoints,
		establishments,
		reviewCompanies,
		matchedPoiCount,
		countedCompetitorCount,
		excludedAnchorIds: excludedFound,
		excludedReason:
			excludedFound.length > 0
				? excludeReason?.trim() || "explicit-anchor-exclusion"
				: null,
		competitorTerm,
		broadGroupId: broad.id,
		broadGroupLabel: broad.label,
		broadGroupCount,
		support,
		competitors: countedCompetitorCount,
		main,
		local,
		nearestMajorRoad,
		demand,
		competition: countedCompetitorCount,
		access,
		sampleSize,
	};
}

/* --------------------------------------------------------------- reference */

/** One reference ward: a recorded point scored at this target and radius. */
type Sample = ReferenceSample;

const sampleCache = new WeakMap<Data, Map<string, Sample[]>>();

function positionsByWard(data: Data): Map<string, Coordinates[]> {
	const positions = new Map<string, Coordinates[]>();
	for (const feature of dedupeFeaturesById(data.pois?.features ?? [])) {
		const ward = pointProperties(feature).ward;
		const coordinates = coordinatesOf(feature);
		if (!ward || !coordinates) continue;
		const list = positions.get(ward);
		if (list) list.push(coordinates);
		else positions.set(ward, [coordinates]);
	}
	return positions;
}

export type ReferenceSampleReport = {
	key: string;
	target: ScoreTarget;
	radiusKm: number;
	demandMode: DemandSpatialMode;
	samples: Sample[];
	totalWards: number;
	validSamples: number;
	excludedSamples: number;
	excludedReasons: Record<string, number>;
	nonZeroIndustrySamples: number;
};

export type ReferenceDemandComponent = {
	ward: string;
	proxy: number;
	companies: number;
};

/**
 * Shared internal reference computation so `v2` reporting and opt-in
 * independent demand-normalization previews always evaluate the exact same
 * representative ward centers and exclusion rules.
 */
function computeReferenceSamplesInternal(
	data: Data,
	target: ScoreTarget,
	radiusKm: number,
	demandMode: DemandSpatialMode,
): {
	report: ReferenceSampleReport;
	demandComponents: ReferenceDemandComponent[];
} {
	const samples: Sample[] = [];
	const demandComponents: ReferenceDemandComponent[] = [];
	const cells = wardCells(data.wards);
	const excludedReasons: Record<string, number> = {};
	const bump = (reason: string) => {
		excludedReasons[reason] = (excludedReasons[reason] ?? 0) + 1;
	};
	let nonZeroIndustrySamples = 0;

	if (!data.pois || !data.roads || !cells.length) {
		return {
			report: {
				key: `${target}|${radiusKm}`,
				target,
				radiusKm,
				demandMode,
				samples: [],
				totalWards: cells.length,
				validSamples: 0,
				excludedSamples: cells.length,
				excludedReasons: cells.length ? { missing_layers: cells.length } : {},
				nonZeroIndustrySamples: 0,
			},
			demandComponents: [],
		};
	}

	const positions = positionsByWard(data);
	for (const cell of cells) {
		const list = positions.get(cell.code);
		if (!list?.length) {
			bump("no_poi_in_ward");
			continue;
		}
		let lon = 0;
		let lat = 0;
		for (const entry of list) {
			lon += entry.lon;
			lat += entry.lat;
		}
		const mean: Coordinates = {
			lon: lon / list.length,
			lat: lat / list.length,
		};
		let nearest = list[0];
		let shortest = distanceKm(mean, nearest);
		for (const entry of list) {
			const dist = distanceKm(mean, entry);
			if (dist < shortest) {
				shortest = dist;
				nearest = entry;
			}
		}
		if (!cell.polygons.some((polygon) => polygonHolds(polygon, nearest))) {
			bump("representative_outside_ward");
			continue;
		}
		const raw = rawPillars(
			data,
			cells,
			cell,
			nearest,
			target,
			radiusKm,
			demandMode,
		);
		if (raw.demand === null || raw.proxy === null || raw.companies === null) {
			bump("missing_demand_density");
			continue;
		}
		if (raw.sampleSize === 0) {
			bump("no_poi_in_circle");
			continue;
		}
		if (raw.access === null || raw.access === 0) {
			bump("no_road_in_circle");
			continue;
		}
		const competition = raw.competition ?? 0;
		if (competition > 0) nonZeroIndustrySamples += 1;
		samples.push({
			ward: cell.code,
			demand: raw.demand,
			competition,
			access: raw.access,
		});
		demandComponents.push({
			ward: cell.code,
			proxy: raw.proxy,
			companies: raw.companies,
		});
	}

	return {
		report: {
			key: `${target}|${radiusKm}`,
			target,
			radiusKm,
			demandMode,
			samples,
			totalWards: cells.length,
			validSamples: samples.length,
			excludedSamples: cells.length - samples.length,
			excludedReasons,
			nonZeroIndustrySamples,
		},
		demandComponents,
	};
}

/**
 * One reference point per covered ward: the recorded POI nearest the ward's
 * mean POI position, scored at the exact same radius (`<= radiusKm`), target
 * filter, and spatial demand mode. Returns both the samples and an explicit
 * coverage/exclusion audit report.
 */
export function liveReferenceSamplesWithReport(
	data: Data,
	target: ScoreTarget,
	radiusKm: number,
	demandMode: DemandSpatialMode = defaultDemandMode(target),
): ReferenceSampleReport {
	return computeReferenceSamplesInternal(data, target, radiusKm, demandMode)
		.report;
}

/**
 * Resident-density proxy and sampled-site count for the exact same valid
 * reference wards returned by `liveReferenceSamplesWithReport`.
 */
export function liveReferenceDemandComponents(
	data: Data,
	target: ScoreTarget,
	radiusKm: number,
	demandMode: DemandSpatialMode = defaultDemandMode(target),
): ReferenceDemandComponent[] {
	return computeReferenceSamplesInternal(data, target, radiusKm, demandMode)
		.demandComponents;
}

/**
 * Direct reference sample computation for one target and radius.
 * The checked-in reference set is generated from this exact function.
 */
export function liveReferenceSamples(
	data: Data,
	target: ScoreTarget,
	radiusKm: number,
	demandMode: DemandSpatialMode = defaultDemandMode(target),
): Sample[] {
	return liveReferenceSamplesWithReport(data, target, radiusKm, demandMode)
		.samples;
}

/**
 * The reference set for this read: the checked-in one when the layers on the page
 * are the files it was generated from (and default demand mode), and the direct
 * read otherwise.
 */
function referenceSamples(
	data: Data,
	target: ScoreTarget,
	radiusKm: number,
	demandMode: DemandSpatialMode,
): { samples: readonly Sample[]; precomputed: boolean } {
	if (demandMode === defaultDemandMode(target)) {
		const fast = precomputedSamples(data, target, radiusKm);
		if (fast) return { samples: fast, precomputed: true };
	}
	const cached = sampleCache.get(data);
	const key = `${SITE_FORMULA_VERSION}|${target}|${radiusKm}|${demandMode}`;
	const fromCache = cached?.get(key);
	if (fromCache) return { samples: fromCache, precomputed: false };

	const samples = liveReferenceSamples(data, target, radiusKm, demandMode);
	if (cached) cached.set(key, samples);
	else sampleCache.set(data, new Map([[key, samples]]));
	return { samples, precomputed: false };
}

/** Midrank percentile (unrounded, 0–100), so tied reference values share one rank. */
export function midrankPercentile(
	values: readonly number[],
	value: number,
): number {
	if (!values.length) return 0;
	let less = 0;
	let equal = 0;
	for (const other of values) {
		if (other < value) less += 1;
		else if (other === value) equal += 1;
	}
	return (100 * (less + 0.5 * equal)) / values.length;
}

function round(value: number, decimals: number): number {
	const factor = 10 ** decimals;
	return Math.round(value * factor) / factor;
}

/* ------------------------------------------------------------------- cache */

export type SiteCacheKeyParams = {
	dataVersion: string;
	formulaVersion?: string;
	target: ScoreTarget;
	lon: number;
	lat: number;
	radiusKm: number;
	roadsLoaded: boolean;
	excludeAnchorIds?: readonly string[];
	demandMode?: DemandSpatialMode;
};

/**
 * Explicit cache key incorporating data version, formula version, target
 * industry/sector, exact coordinates, radius, road-layer load state, demand
 * mode, and sorted explicit anchor exclusions.
 * Weight changes intentionally share this key so raw geometry & reference
 * percentiles are reused without re-scanning roads or POIs.
 */
export function buildSiteCacheKey(params: SiteCacheKeyParams): string {
	const anchors = [...normalizeAnchorSet(params.excludeAnchorIds)].sort(
		(a, b) => a.localeCompare(b),
	);
	const formulaVersion = params.formulaVersion ?? SITE_FORMULA_VERSION;
	const demandMode = params.demandMode ?? defaultDemandMode(params.target);
	return [
		`v=${params.dataVersion || "live"}`,
		`f=${formulaVersion}`,
		`t=${params.target}`,
		`m=${demandMode}`,
		`c=${params.lon},${params.lat}`,
		`r=${params.radiusKm}`,
		`roads=${params.roadsLoaded ? 1 : 0}`,
		`excl=${anchors.join(",")}`,
	].join("|");
}

function layerCountsSignature(data: Data): string {
	return [
		data.city?.features.length ?? -1,
		data.wards?.features.length ?? -1,
		data.roads?.features.length ?? -1,
		data.pois?.features.length ?? -1,
		data.companies?.features.length ?? -1,
	].join(":");
}

type PreparedSite = {
	cacheKey: string;
	dataVersion: string;
	referenceVersion: string;
	target: ScoreTarget;
	demandMode: DemandSpatialMode;
	radiusKm: number;
	ward: string;
	wardName: string;
	wardShares: WardShare[];
	multiWard: boolean;
	outsideShare: number;
	weightedDensityPerKm2: number | null;
	proxyRaw: number | null;
	companies: number | null;
	companyPoints: number | null;
	establishments: number | null;
	reviewCompanies: number | null;
	matchedPoiCount: number | null;
	countedCompetitorCount: number | null;
	excludedAnchorIds: string[];
	excludedReason: string | null;
	competitorTerm: CompetitorTerm;
	broadGroupId: string | null;
	broadGroupLabel: Record<Locale, string> | null;
	broadGroupCount: number | null;
	support: SupportCounts;
	main: number | null;
	local: number | null;
	nearestMajorRoad: NearestMajorRoad | null;
	demandRaw: number | null;
	competitionRaw: number | null;
	accessRaw: number | null;
	sampleSize: number;
	referenceSize: number;
	percentilesRaw: Pillars | null;
	baseReason: SiteResult["reason"];
	axisStates: Record<PillarKey, AxisState>;
	roadsLoaded: boolean;
	poisLoaded: boolean;
	companiesLoaded: boolean;
};

const preparedCache = new WeakMap<Data, Map<string, PreparedSite>>();

export const siteScoreCacheStats = {
	hits: 0,
	misses: 0,
};

export function resetSiteScoreCacheStats(): void {
	siteScoreCacheStats.hits = 0;
	siteScoreCacheStats.misses = 0;
}

/* ------------------------------------------------------------------ result */

export type SiteResultExtensions = {
	target: ScoreTarget;
	wardName: string;
	/** Unrounded resident population proxy. */
	proxyRaw: number | null;
	/** Deduplicated POIs of the selected industry inside the circle ("POI cùng ngành ghi nhận"). */
	matchedPoiCount: number | null;
	/** Counted competitors entering the competition axis ("đối thủ đưa vào tính"). */
	countedCompetitorCount: number | null;
	/** Explicit anchor POI IDs matched inside the circle and excluded. */
	excludedAnchorIds: string[];
	excludedReason: string | null;
	competitorTerm: CompetitorTerm;
	/** Explicit broad sector/group reference (never silently substituted for narrow industry). */
	broadGroupId: string | null;
	broadGroupLabel: Record<Locale, string> | null;
	broadGroupCount: number | null;
	nearestMajorRoad: NearestMajorRoad | null;
	/** Unrounded midrank percentiles (0–100). */
	percentilesRaw: Pillars | null;
	/** Unrounded total score. */
	scoreRaw: number | null;
	/** Exact axes missing or unloaded when a positive weight requires them. */
	missingAxes: PillarKey[];
	axisStates: Record<PillarKey, AxisState>;
	remediation: Record<Locale, string> | null;
	/** True when fewer than 10 same-industry POIs are recorded in the circle. */
	thinSample: boolean;
	wardShares: WardShare[];
	multiWard: boolean;
	outsideShare: number;
	uniformDistributionNote: Record<Locale, string>;
	waterOverlapNote: Record<Locale, string>;
	residentProxy: ResidentProxyBreakdown;
	activityAttractors: ActivityAttractorsBreakdown;
	coverage: CoverageMetrics;
	pillarExplain: Record<PillarKey, PillarExplain>;
	referenceUnit: string;
	referenceVersion: string;
	formulaVersion: string;
	cacheKey: string;
};

/**
 * Backward-compatible site score shape: legacy callers/mocks only need the core
 * fields, while `scoreSites` always returns `EnrichedSiteResult` with every
 * P0.1/P0.2/P0.3 extension populated.
 */
export type SiteResult = BusinessSample & {
	pin: SitePin;
	ward: string;
	/** Resident population proxy (display-rounded to 2 decimals; null when unavailable). */
	proxy: number | null;
	/** Counted competitors after optional explicit anchor-ID exclusion (equals `countedCompetitorCount`). */
	competitors: number | null;
	main: number | null;
	local: number | null;
	/** Display-rounded percentiles (2 decimals) for UI & backward compatibility. */
	percentiles: Pillars | null;
	/** Display-rounded total score (2 decimals), computed from unrounded percentiles. */
	score: number | null;
	reason: "missing" | "outside" | "sparse" | "radius" | "weights" | null;
	referenceSize: number;
	sampleSize: number;
} & Partial<SiteResultExtensions>;

export type EnrichedSiteResult = Omit<SiteResult, keyof SiteResultExtensions> &
	SiteResultExtensions;

function finitePin(pin: SitePin): boolean {
	return (
		Number.isFinite(pin.lon) &&
		Number.isFinite(pin.lat) &&
		Math.abs(pin.lat) <= 90 &&
		Math.abs(pin.lon) <= 180
	);
}

function targetDisplayLabel(target: ScoreTarget, locale: Locale): string {
	if (isIndustry(target)) return industryLabel(target, locale);
	return poiGroupLabel(target, locale);
}

function buildPillarExplain(
	prepared: PreparedSite,
	weights: Pillars,
	effectiveReason: SiteResult["reason"],
): Record<PillarKey, PillarExplain> {
	const radiusMeters = Math.round(prepared.radiusKm * 1000);
	const spatialScope = `≤ ${radiusMeters} m (${prepared.demandMode === "multi-ward" ? "multi-ward circle" : "center-ward circle"})`;
	const pct = effectiveReason === null ? prepared.percentilesRaw : null;

	const demandPct = pct ? pct.demand : null;
	const compPct = pct ? pct.competition : null;
	const accessPct = pct ? pct.access : null;

	const demandContrib =
		demandPct === null ? null : (demandPct * weights.demand) / 100;
	const compContrib =
		compPct === null ? null : (compPct * weights.competition) / 100;
	const accessContrib =
		accessPct === null ? null : (accessPct * weights.access) / 100;

	const statusReasonFor = (axis: PillarKey): string | null => {
		const st = prepared.axisStates[axis];
		if (st === "unloaded") {
			if (axis === "access") return "roads_layer_not_loaded";
			if (axis === "competition") return "pois_layer_not_loaded";
			return "layer_not_loaded";
		}
		if (st === "missing") {
			if (axis === "demand") return "missing_ward_density_or_companies";
			return "missing_required_data";
		}
		if (st === "sparse") {
			if (axis === "access") return "no_road_in_circle";
			return "sparse_sample_or_reference";
		}
		if (effectiveReason === "outside") return "pin_outside_territory";
		if (effectiveReason === "radius") return "unsupported_radius";
		if (effectiveReason === "weights") return "invalid_weights";
		if (effectiveReason === "sparse") return "sparse_reference";
		return null;
	};

	return {
		demand: {
			axis: "demand",
			label: {
				vi: "Nhu cầu (proxy dân cư + cơ sở mẫu)",
				en: "Demand proxy (residents + sampled sites)",
			},
			rawValue: prepared.demandRaw,
			unit: "residents-proxy + sampled-sites",
			spatialScope,
			formula:
				prepared.demandMode === "multi-ward"
					? "Σ(share_ward × density_ward) × πr² + sampled_companies (OSM + Overture; excl. review)"
					: "density_center_ward × πr² + sampled_companies (OSM + Overture; excl. review)",
			sampleSize: prepared.sampleSize,
			referenceSize: prepared.referenceSize,
			referenceUnit: SITE_REFERENCE_UNIT,
			referenceVersion: prepared.referenceVersion,
			formulaVersion: SITE_FORMULA_VERSION,
			percentileRaw: demandPct,
			percentileDisplay: demandPct === null ? null : round(demandPct, 2),
			weight: weights.demand,
			weightedContributionRaw: demandContrib,
			weightedContributionDisplay:
				demandContrib === null ? null : round(demandContrib, 2),
			competitionInverted: false,
			status: prepared.axisStates.demand,
			statusReason: statusReasonFor("demand"),
		},
		competition: {
			axis: "competition",
			label: {
				vi: `Cạnh tranh (${targetDisplayLabel(prepared.target, "vi")}, đảo chiều)`,
				en: `Competition (${targetDisplayLabel(prepared.target, "en")}, inverted)`,
			},
			rawValue: prepared.competitionRaw,
			unit:
				prepared.competitorTerm === "sameCategory"
					? "same-category-places"
					: "same-industry-competitors",
			spatialScope: `≤ ${radiusMeters} m (deduplicated by stable POI ID)`,
			formula:
				"midrank_percentile(-countedCompetitorCount vs -reference); higher percentile = fewer recorded places",
			sampleSize: prepared.sampleSize,
			referenceSize: prepared.referenceSize,
			referenceUnit: SITE_REFERENCE_UNIT,
			referenceVersion: prepared.referenceVersion,
			formulaVersion: SITE_FORMULA_VERSION,
			percentileRaw: compPct,
			percentileDisplay: compPct === null ? null : round(compPct, 2),
			weight: weights.competition,
			weightedContributionRaw: compContrib,
			weightedContributionDisplay:
				compContrib === null ? null : round(compContrib, 2),
			competitionInverted: true,
			status: prepared.axisStates.competition,
			statusReason: statusReasonFor("competition"),
		},
		access: {
			axis: "access",
			label: {
				vi: "Tiếp cận (mật độ đoạn đường cắt vòng)",
				en: "Accessibility (road segments intersecting circle)",
			},
			rawValue: prepared.accessRaw,
			unit: "road-segments",
			spatialScope: `≤ ${radiusMeters} m (geometric distance to road centerline)`,
			formula: "main_road_segments + local_alley_residential_segments",
			sampleSize: prepared.sampleSize,
			referenceSize: prepared.referenceSize,
			referenceUnit: SITE_REFERENCE_UNIT,
			referenceVersion: prepared.referenceVersion,
			formulaVersion: SITE_FORMULA_VERSION,
			percentileRaw: accessPct,
			percentileDisplay: accessPct === null ? null : round(accessPct, 2),
			weight: weights.access,
			weightedContributionRaw: accessContrib,
			weightedContributionDisplay:
				accessContrib === null ? null : round(accessContrib, 2),
			competitionInverted: false,
			status: prepared.axisStates.access,
			statusReason: statusReasonFor("access"),
		},
	};
}

function buildRemediation(
	reason: SiteResult["reason"],
	missingAxes: readonly PillarKey[],
	axisStates: Record<PillarKey, AxisState>,
): Record<Locale, string> | null {
	if (reason === null) return null;
	if (reason === "weights") {
		return {
			vi: "Điều chỉnh ba trọng số sao cho hữu hạn, không âm và tổng đúng 100%.",
			en: "Adjust the three weights so all are finite, non-negative, and sum to 100%.",
		};
	}
	if (reason === "radius") {
		return {
			vi: "Chọn bán kính có bộ tham chiếu: 250 m, 500 m, 750 m, 1 km hoặc 2 km.",
			en: "Select a supported reference radius: 250 m, 500 m, 750 m, 1 km, or 2 km.",
		};
	}
	if (reason === "outside") {
		return {
			vi: "Di chuyển ghim vào trong ranh giới phường/xã hợp lệ của TP. Huế.",
			en: "Move the pin inside a published ward boundary of Huế.",
		};
	}
	if (axisStates.access === "unloaded") {
		return {
			vi: "Tải lớp đường phố Huế để chấm trục Tiếp cận và tính chỉ số tổng hợp.",
			en: "Load the Huế road layer to score the Accessibility axis and compute the composite score.",
		};
	}
	if (missingAxes.length > 0) {
		return {
			vi: `Bổ sung dữ liệu còn thiếu cho các trục: ${missingAxes.join(", ")}.`,
			en: `Load or supply missing data for axes: ${missingAxes.join(", ")}.`,
		};
	}
	if (reason === "sparse") {
		return {
			vi: "Khu vực hoặc bộ tham chiếu quá mỏng ở bán kính này; thử mở rộng bán kính hoặc kiểm chứng thực địa.",
			en: "Coverage or reference sample is too sparse at this radius; try a wider radius or field verification.",
		};
	}
	return {
		vi: "Thiếu dữ liệu nền cần thiết để tính chỉ số.",
		en: "Missing required baseline layers to compute the score.",
	};
}

function prepareSite(
	data: Data,
	cells: WardCell[],
	pin: SitePin,
	target: ScoreTarget,
	radiusKm: number,
	demandMode: DemandSpatialMode,
	anchorIds: readonly string[],
	excludeReason: string | undefined,
	useCache: boolean,
): PreparedSite {
	const dataVersion = data.version ?? "live";
	const roadsLoaded = Boolean(data.roads);
	const poisLoaded = Boolean(data.pois);
	const companiesLoaded = Boolean(data.companies);
	const cacheKey = buildSiteCacheKey({
		dataVersion,
		formulaVersion: SITE_FORMULA_VERSION,
		target,
		lon: pin.lon,
		lat: pin.lat,
		radiusKm,
		roadsLoaded,
		excludeAnchorIds: anchorIds,
		demandMode,
	});
	const internalCacheKey = `${cacheKey}|cnt=${layerCountsSignature(data)}`;

	if (useCache) {
		const cached = preparedCache.get(data)?.get(internalCacheKey);
		if (cached) {
			siteScoreCacheStats.hits += 1;
			return cached;
		}
	}
	siteScoreCacheStats.misses += 1;

	const store = (entry: PreparedSite): PreparedSite => {
		if (useCache) {
			const map = preparedCache.get(data);
			if (map) map.set(internalCacheKey, entry);
			else preparedCache.set(data, new Map([[internalCacheKey, entry]]));
		}
		return entry;
	};

	const broad = targetBroadGroup(target);
	const competitorTerm = targetCompetitorTerm(target);

	const emptyAxisStates: Record<PillarKey, AxisState> = {
		demand: companiesLoaded && data.wards ? "missing" : "unloaded",
		competition: poisLoaded ? "missing" : "unloaded",
		access: roadsLoaded ? "missing" : "unloaded",
	};

	if (!finitePin(pin)) {
		return store({
			cacheKey,
			dataVersion,
			referenceVersion: dataVersion,
			target,
			demandMode,
			radiusKm,
			ward: "",
			wardName: "",
			wardShares: [],
			multiWard: false,
			outsideShare: 1,
			weightedDensityPerKm2: null,
			proxyRaw: null,
			companies: null,
			companyPoints: null,
			establishments: null,
			reviewCompanies: null,
			matchedPoiCount: null,
			countedCompetitorCount: null,
			excludedAnchorIds: [],
			excludedReason: null,
			competitorTerm,
			broadGroupId: broad.id,
			broadGroupLabel: broad.label,
			broadGroupCount: null,
			support: { education: 0, lodging: 0, tourism: 0 },
			main: null,
			local: null,
			nearestMajorRoad: null,
			demandRaw: null,
			competitionRaw: null,
			accessRaw: null,
			sampleSize: 0,
			referenceSize: 0,
			percentilesRaw: null,
			baseReason: "missing",
			axisStates: emptyAxisStates,
			roadsLoaded,
			poisLoaded,
			companiesLoaded,
		});
	}

	const point: Coordinates = { lon: pin.lon, lat: pin.lat };
	const territoryCheck = insideTerritory(data, point);
	const ward = data.wards ? wardAt(cells, point) : null;

	// If wards layer is loaded and pin is outside territory or outside all wards
	// (including inside a polygon hole), immediately mark outside without scoring.
	if (territoryCheck === false || (data.wards && !ward)) {
		const outsideIntersection = data.wards
			? intersectCircleWithCells(cells, point, radiusKm)
			: {
					wardShares: [],
					multiWard: false,
					outsideShare: 1,
					weightedDensityPerKm2: null,
					proxy: null,
				};
		return store({
			cacheKey,
			dataVersion,
			referenceVersion: dataVersion,
			target,
			demandMode,
			radiusKm,
			ward: "",
			wardName: "",
			wardShares: outsideIntersection.wardShares,
			multiWard: outsideIntersection.multiWard,
			outsideShare: outsideIntersection.outsideShare,
			weightedDensityPerKm2: null,
			proxyRaw: null,
			companies: null,
			companyPoints: null,
			establishments: null,
			reviewCompanies: null,
			matchedPoiCount: null,
			countedCompetitorCount: null,
			excludedAnchorIds: [],
			excludedReason: null,
			competitorTerm,
			broadGroupId: broad.id,
			broadGroupLabel: broad.label,
			broadGroupCount: null,
			support: { education: 0, lodging: 0, tourism: 0 },
			main: null,
			local: null,
			nearestMajorRoad: null,
			demandRaw: null,
			competitionRaw: null,
			accessRaw: null,
			sampleSize: 0,
			referenceSize: 0,
			percentilesRaw: null,
			baseReason: "outside",
			axisStates: {
				demand: "missing",
				competition: "missing",
				access: roadsLoaded ? "missing" : "unloaded",
			},
			roadsLoaded,
			poisLoaded,
			companiesLoaded,
		});
	}

	// Compute all raw metrics from whatever layers ARE loaded so partial state
	// (such as unloaded roads or missing reference) preserves raw numbers.
	const raw = rawPillars(
		data,
		cells,
		ward,
		point,
		target,
		radiusKm,
		demandMode,
		anchorIds,
		excludeReason,
	);

	const axisStates: Record<PillarKey, AxisState> = {
		demand:
			!data.wards || !data.companies
				? "unloaded"
				: raw.demand === null
					? "missing"
					: "ok",
		competition: !data.pois
			? "unloaded"
			: raw.sampleSize === 0
				? "sparse"
				: (raw.countedCompetitorCount ?? 0) === 0
					? "zero"
					: "ok",
		access: !data.roads ? "unloaded" : (raw.access ?? 0) === 0 ? "zero" : "ok",
	};

	const base: Omit<
		PreparedSite,
		"referenceSize" | "percentilesRaw" | "baseReason"
	> = {
		cacheKey,
		dataVersion,
		referenceVersion: dataVersion,
		target,
		demandMode,
		radiusKm,
		ward: raw.ward,
		wardName: raw.wardName,
		wardShares: raw.wardShares,
		multiWard: raw.multiWard,
		outsideShare: raw.outsideShare,
		weightedDensityPerKm2: raw.weightedDensityPerKm2,
		proxyRaw: raw.proxy,
		companies: raw.companies,
		companyPoints: raw.companyPoints,
		establishments: raw.establishments,
		reviewCompanies: raw.reviewCompanies,
		matchedPoiCount: raw.matchedPoiCount,
		countedCompetitorCount: raw.countedCompetitorCount,
		excludedAnchorIds: raw.excludedAnchorIds,
		excludedReason: raw.excludedReason,
		competitorTerm: raw.competitorTerm,
		broadGroupId: raw.broadGroupId,
		broadGroupLabel: raw.broadGroupLabel,
		broadGroupCount: raw.broadGroupCount,
		support: raw.support,
		main: raw.main,
		local: raw.local,
		nearestMajorRoad: raw.nearestMajorRoad,
		demandRaw: raw.demand,
		competitionRaw: raw.competition,
		accessRaw: raw.access,
		sampleSize: raw.sampleSize,
		axisStates,
		roadsLoaded,
		poisLoaded,
		companiesLoaded,
	};

	if (!data.wards || !data.pois || !data.roads) {
		return store({
			...base,
			referenceSize: 0,
			percentilesRaw: null,
			baseReason: "missing",
		});
	}

	if (!(supportedSiteRadii as readonly number[]).includes(radiusKm)) {
		return store({
			...base,
			referenceSize: 0,
			percentilesRaw: null,
			baseReason: "radius",
		});
	}

	// No recorded POI in the circle is missing coverage, not weak competition.
	if (raw.sampleSize === 0) {
		return store({
			...base,
			referenceSize: 0,
			percentilesRaw: null,
			baseReason: "sparse",
		});
	}

	if (raw.demand === null || raw.companies === null || !data.city) {
		return store({
			...base,
			referenceSize: 0,
			percentilesRaw: null,
			baseReason: "missing",
		});
	}

	if (!raw.main && !raw.local) {
		axisStates.access = "sparse";
		return store({
			...base,
			referenceSize: 0,
			percentilesRaw: null,
			baseReason: "sparse",
		});
	}

	const { samples } = referenceSamples(data, target, radiusKm, demandMode);
	if (!ward || !samples.some((sample) => sample.ward === ward.code)) {
		return store({
			...base,
			referenceSize: samples.length,
			percentilesRaw: null,
			baseReason: "sparse",
		});
	}
	if (samples.length < minReferenceSamples) {
		return store({
			...base,
			referenceSize: samples.length,
			percentilesRaw: null,
			baseReason: "sparse",
		});
	}

	const percentilesRaw: Pillars = {
		demand: midrankPercentile(
			samples.map((sample) => sample.demand),
			raw.demand,
		),
		// Fewer recorded competitors ranks higher (inverted competition axis).
		competition: midrankPercentile(
			samples.map((sample) => -sample.competition),
			-(raw.competition ?? 0),
		),
		access: midrankPercentile(
			samples.map((sample) => sample.access),
			raw.access ?? 0,
		),
	};

	return store({
		...base,
		referenceSize: samples.length,
		percentilesRaw,
		baseReason: null,
	});
}

function finalizeSiteResult(
	prepared: PreparedSite,
	pin: SitePin,
	weights: Pillars,
	weightsCheck: WeightValidation,
	radiusValid: boolean,
): EnrichedSiteResult {
	let reason: SiteResult["reason"] = prepared.baseReason;
	if (!radiusValid) reason = "radius";
	else if (!weightsCheck.valid) reason = "weights";

	const missingAxes: PillarKey[] = [];
	const checkAxis = (axis: PillarKey, weight: number) => {
		const st = prepared.axisStates[axis];
		if (
			st === "missing" ||
			st === "unloaded" ||
			(st === "sparse" && reason !== null)
		) {
			if (weight > 0 || !weightsCheck.valid || reason === "missing") {
				missingAxes.push(axis);
			}
		}
	};
	checkAxis("demand", weights.demand);
	checkAxis("competition", weights.competition);
	checkAxis("access", weights.access);

	const canScore =
		reason === null &&
		prepared.percentilesRaw !== null &&
		weightsCheck.valid &&
		radiusValid;

	const percentilesRaw = canScore ? prepared.percentilesRaw : null;
	const percentiles = percentilesRaw
		? {
				demand: round(percentilesRaw.demand, 2),
				competition: round(percentilesRaw.competition, 2),
				access: round(percentilesRaw.access, 2),
			}
		: null;

	// Compute weighted total strictly on UNROUNDED percentiles; round only for display.
	const scoreRaw = percentilesRaw
		? (percentilesRaw.demand * weights.demand +
				percentilesRaw.competition * weights.competition +
				percentilesRaw.access * weights.access) /
			100
		: null;
	const score = scoreRaw === null ? null : round(scoreRaw, 2);

	const thinSample =
		prepared.matchedPoiCount !== null &&
		prepared.matchedPoiCount < competitorSampleMinimum;

	const pillarExplain = buildPillarExplain(prepared, weights, reason);
	const remediation = buildRemediation(
		reason,
		missingAxes,
		prepared.axisStates,
	);

	return {
		pin,
		target: prepared.target,
		ward: prepared.ward,
		wardName: prepared.wardName,
		proxy: prepared.proxyRaw === null ? null : round(prepared.proxyRaw, 2),
		proxyRaw: prepared.proxyRaw,
		companies: prepared.companies,
		companyPoints: prepared.companyPoints,
		establishments: prepared.establishments,
		competitors: prepared.countedCompetitorCount,
		matchedPoiCount: prepared.matchedPoiCount,
		countedCompetitorCount: prepared.countedCompetitorCount,
		excludedAnchorIds: prepared.excludedAnchorIds,
		excludedReason: prepared.excludedReason,
		competitorTerm: prepared.competitorTerm,
		broadGroupId: prepared.broadGroupId,
		broadGroupLabel: prepared.broadGroupLabel,
		broadGroupCount: prepared.broadGroupCount,
		main: prepared.main,
		local: prepared.local,
		nearestMajorRoad: prepared.nearestMajorRoad,
		percentiles,
		percentilesRaw,
		score,
		scoreRaw,
		reason,
		missingAxes,
		axisStates: { ...prepared.axisStates },
		remediation,
		referenceSize: prepared.referenceSize,
		sampleSize: prepared.sampleSize,
		thinSample,
		wardShares: prepared.wardShares,
		multiWard: prepared.multiWard,
		outsideShare: prepared.outsideShare,
		uniformDistributionNote: UNIFORM_DISTRIBUTION_NOTE,
		waterOverlapNote: WATER_OVERLAP_NOTE,
		residentProxy: {
			label: {
				vi: "Mật độ dân cư cấp phường",
				en: "Ward-level resident density proxy",
			},
			value: prepared.proxyRaw,
			weightedDensityPerKm2: prepared.weightedDensityPerKm2,
			unit: "residents-proxy",
			demandMode: prepared.demandMode,
			multiWard: prepared.multiWard,
			wardShares: prepared.wardShares,
			outsideShare: prepared.outsideShare,
		},
		activityAttractors: {
			companies: prepared.companies,
			companyPoints: prepared.companyPoints,
			establishments: prepared.establishments,
			reviewCompanies: prepared.reviewCompanies,
			education: prepared.support.education,
			lodging: prepared.support.lodging,
			tourism: prepared.support.tourism,
		},
		coverage: {
			totalPois: prepared.sampleSize,
			matchedIndustryPois: prepared.matchedPoiCount,
			countedCompetitors: prepared.countedCompetitorCount,
			broadGroupPois: prepared.broadGroupCount,
			roadsLoaded: prepared.roadsLoaded,
			poisLoaded: prepared.poisLoaded,
			companiesLoaded: prepared.companiesLoaded,
			thinSample,
			thinSampleThreshold: competitorSampleMinimum,
		},
		pillarExplain,
		referenceUnit: SITE_REFERENCE_UNIT,
		referenceVersion: prepared.referenceVersion,
		formulaVersion: SITE_FORMULA_VERSION,
		cacheKey: prepared.cacheKey,
	};
}

/**
 * Detailed scoring entry point returning `EnrichedSiteResult[]` with all
 * P0.1/P0.2/P0.3 fields strictly typed as required.
 */
export function scoreSitesDetailed(
	data: Data,
	pins: readonly SitePin[],
	target: ScoreTarget,
	radiusKm: number,
	weights: Pillars = defaultSiteWeights(target),
	options: ScoreSitesOptions = {},
): EnrichedSiteResult[] {
	const radiusValid = (supportedSiteRadii as readonly number[]).includes(
		radiusKm,
	);
	const weightsCheck = validateSiteWeights(weights);
	const demandMode = options.demandMode ?? defaultDemandMode(target);
	const useCache = options.useCache !== false;
	const cells = wardCells(data.wards);

	return pins.map((pin, index) => {
		const anchorIds: string[] = [];
		if (options.excludeAnchorIds?.length)
			anchorIds.push(...options.excludeAnchorIds);
		if (pin.anchorId) anchorIds.push(pin.anchorId);
		const perPinAnchor = options.pinAnchorIds?.[index];
		if (perPinAnchor) anchorIds.push(perPinAnchor);

		const prepared = prepareSite(
			data,
			cells,
			pin,
			target,
			radiusKm,
			demandMode,
			anchorIds,
			options.excludeReason,
			useCache,
		);
		return finalizeSiteResult(
			prepared,
			pin,
			weights,
			weightsCheck,
			radiusValid,
		);
	});
}

/**
 * One result per pin, in the pin order it was given.
 * Accepts exact `Industry` (`cafe`, `restaurant`, `hotel`, `school`, `tourism`)
 * or legacy broad `Sector` (`food`, `shopping`, `lodging`).
 * Returns `SiteResult[]` for full backward compatibility with legacy callers
 * while populating every `EnrichedSiteResult` field at runtime.
 */
export function scoreSites(
	data: Data,
	pins: readonly SitePin[],
	target: ScoreTarget,
	radiusKm: number,
	weights: Pillars = defaultSiteWeights(target),
	options: ScoreSitesOptions = {},
): SiteResult[] {
	return scoreSitesDetailed(data, pins, target, radiusKm, weights, options);
}

/* ------------------------------------------------------------- market gaps */

export type GapRow = {
	code: string;
	name: string;
	population: number | null;
	count: number | null;
	ratio: number | null;
	color: string;
	status: "missing" | "zero" | "known";
};

/** A recorded zero for a sector is drawn apart from a measured ratio. */
export const gapZeroColor = "#e8b364";

/**
 * Residents per recorded sector/industry POI for every published ward (HUE-21).
 *
 * `missing` is absent coverage — no POI layer, no point at all in the ward, or no
 * profile population — and is never drawn as an empty market. `zero` is a ward
 * with other points but none in this target, which is a recorded zero, not proof
 * that the target is absent on the ground.
 */
export function marketGaps(data: Data, target: ScoreTarget): GapRow[] {
	const cells = wardCells(data.wards);
	const totals = new Map<string, number>();
	const counts = new Map<string, number>();
	for (const feature of dedupeFeaturesById(data.pois?.features ?? [])) {
		const { ward } = pointProperties(feature);
		if (!ward) continue;
		totals.set(ward, (totals.get(ward) ?? 0) + 1);
		if (matchesScoreTarget(feature, target))
			counts.set(ward, (counts.get(ward) ?? 0) + 1);
	}

	const rows: GapRow[] = cells.map((cell) => {
		const population = cell.population;
		const known = data.pois ? totals.get(cell.code) : undefined;
		if (!data.pois || !known) {
			return {
				code: cell.code,
				name: cell.name,
				population,
				count: null,
				ratio: null,
				color: wardMissingColor,
				status: "missing",
			};
		}
		const count = counts.get(cell.code) ?? 0;
		if (count === 0 && population && population > 0) {
			return {
				code: cell.code,
				name: cell.name,
				population,
				count: 0,
				ratio: null,
				color: gapZeroColor,
				status: "zero",
			};
		}
		if (population === null || !(population > 0)) {
			return {
				code: cell.code,
				name: cell.name,
				population,
				count,
				ratio: null,
				color: wardMissingColor,
				status: "missing",
			};
		}
		return {
			code: cell.code,
			name: cell.name,
			population,
			count,
			ratio: population / count,
			color: wardMissingColor,
			status: "known",
		};
	});

	const known = rows.filter(
		(row): row is GapRow & { ratio: number } =>
			row.status === "known" && row.ratio !== null,
	);
	const values = known.map((row) => row.ratio).sort((a, b) => a - b);
	for (const row of known) {
		let lower = 0;
		for (const value of values) if (value < row.ratio) lower += 1;
		const quartile = Math.min(
			3,
			Math.floor((lower * 4) / Math.max(1, values.length)),
		);
		row.color = wardTint(quartile, 4);
	}
	return rows;
}
