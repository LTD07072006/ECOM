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
	getRingBandIndex,
	type Industry,
	industryCompetitorTerm,
	industryLabel,
	insideTerritory,
	isIndustry,
	type Locale,
	majorRoadKindSet,
	matchesIndustry,
	parsedRingOf,
	polygonContains,
	type RingBandIndex,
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
	pointToRoadMetresWithScale,
	roadProperties,
} from "./roads";
import {
	precomputedSamples,
	type ReferenceSample,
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
	vi: "Mật độ dân cư cấp phường giả định phân bố đều trong từng phường theo hồ sơ hành chính; không phải dân số thực tế theo từng dãy nhà.",
	en: "Ward-level resident density assumes uniform distribution within each ward (administrative profile), not block-level headcount.",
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

const ROAD_CELL_DEG = 0.01;
const POINT_CELL_DEG = 0.015;
const MAX_DENSE_GRID_CELLS = 250_000;
const EARTH_RADIUS_KM = 6371;

const ROAD_ROLE_OTHER = 0;
const ROAD_ROLE_MAJOR = 1;
const ROAD_ROLE_LOCAL = 2;

const SUPPORT_NONE = 0;
const SUPPORT_EDUCATION = 1;
const SUPPORT_LODGING = 2;
const SUPPORT_TOURISM = 3;

const COMPANY_ROLE_EXCLUDED = 0;
const COMPANY_ROLE_REVIEW = 1;
const COMPANY_ROLE_ESTABLISHMENT = 2;
const COMPANY_ROLE_POINT = 3;

const TARGET_BIT: Record<ScoreTarget, number> = {
	cafe: 1,
	restaurant: 2,
	hotel: 4,
	school: 8,
	tourism: 16,
	food: 32,
	shopping: 64,
	lodging: 128,
};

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

function sparseCellKey(cx: number, cy: number): number {
	return (cx + 1_000_000) * 2_000_000 + (cy + 1_000_000);
}

function buildPointCellGrid(
	lons: Float64Array,
	lats: Float64Array,
	cellDeg: number,
): CellGrid {
	const count = lons.length;
	if (count === 0) {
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

	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	const cxs = new Int32Array(count);
	const cys = new Int32Array(count);

	for (let i = 0; i < count; i += 1) {
		const cx = Math.floor(lons[i] / cellDeg);
		const cy = Math.floor(lats[i] / cellDeg);
		cxs[i] = cx;
		cys[i] = cy;
		if (cx < minX) minX = cx;
		if (cx > maxX) maxX = cx;
		if (cy < minY) minY = cy;
		if (cy > maxY) maxY = cy;
	}

	const width = maxX - minX + 1;
	const height = maxY - minY + 1;
	if (width * height <= MAX_DENSE_GRID_CELLS) {
		const totalCells = width * height;
		const counts = new Int32Array(totalCells);
		for (let i = 0; i < count; i += 1) {
			const cell = (cys[i] - minY) * width + (cxs[i] - minX);
			counts[cell] += 1;
		}
		const dense: (Int32Array | null)[] = new Array(totalCells).fill(null);
		const offsets = new Int32Array(totalCells);
		for (let c = 0; c < totalCells; c += 1) {
			if (counts[c] > 0) dense[c] = new Int32Array(counts[c]);
		}
		for (let i = 0; i < count; i += 1) {
			const cell = (cys[i] - minY) * width + (cxs[i] - minX);
			const bucket = dense[cell];
			if (bucket) {
				bucket[offsets[cell]] = i;
				offsets[cell] += 1;
			}
		}
		return { cellDeg, minX, minY, maxX, maxY, width, dense, sparse: null };
	}

	const lists = new Map<number, number[]>();
	for (let i = 0; i < count; i += 1) {
		const key = sparseCellKey(cxs[i], cys[i]);
		const list = lists.get(key);
		if (list) list.push(i);
		else lists.set(key, [i]);
	}
	const sparse = new Map<number, Int32Array>();
	for (const [key, list] of lists) {
		sparse.set(key, Int32Array.from(list));
	}
	return { cellDeg, minX, minY, maxX, maxY, width, dense: null, sparse };
}

function buildBoxCellGrid(
	boxes: Float64Array,
	roles: Uint8Array | null,
	scorableOnly: boolean,
	cellDeg: number,
): CellGrid {
	const count = boxes.length >> 2;
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	let valid = 0;

	for (let i = 0; i < count; i += 1) {
		if (scorableOnly && roles && roles[i] === ROAD_ROLE_OTHER) continue;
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
			if (scorableOnly && roles && roles[i] === ROAD_ROLE_OTHER) continue;
			const base = i * 4;
			const west = boxes[base];
			const east = boxes[base + 2];
			if (!(east >= west)) continue;
			const south = boxes[base + 1];
			const north = boxes[base + 3];
			const cx0 = Math.floor(west / cellDeg) - minX;
			const cx1 = Math.floor(east / cellDeg) - minX;
			const cy0 = Math.floor(south / cellDeg) - minY;
			const cy1 = Math.floor(north / cellDeg) - minY;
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
			if (scorableOnly && roles && roles[i] === ROAD_ROLE_OTHER) continue;
			const base = i * 4;
			const west = boxes[base];
			const east = boxes[base + 2];
			if (!(east >= west)) continue;
			const south = boxes[base + 1];
			const north = boxes[base + 3];
			const cx0 = Math.floor(west / cellDeg) - minX;
			const cx1 = Math.floor(east / cellDeg) - minX;
			const cy0 = Math.floor(south / cellDeg) - minY;
			const cy1 = Math.floor(north / cellDeg) - minY;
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
		if (scorableOnly && roles && roles[i] === ROAD_ROLE_OTHER) continue;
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

function pointQueryBounds(
	point: Coordinates,
	radiusKm: number,
): [number, number, number, number] {
	const dLat = radiusKm / 0.110574 / 1000 + 1e-5;
	const maxAbsLat = Math.min(89.999, Math.abs(point.lat) + dLat);
	const cos = Math.max(1e-6, Math.cos((maxAbsLat * Math.PI) / 180));
	const dLon = dLat / cos + 1e-5;
	return [
		point.lon - dLon,
		point.lat - dLat,
		point.lon + dLon,
		point.lat + dLat,
	];
}

function haversineKmFast(
	lonA: number,
	latA: number,
	cosLatA: number,
	lonB: number,
	latB: number,
	cosLatB: number,
): number {
	const dLat = ((latB - latA) * Math.PI) / 180;
	const dLon = ((lonB - lonA) * Math.PI) / 180;
	const h =
		Math.sin(dLat / 2) ** 2 + cosLatA * cosLatB * Math.sin(dLon / 2) ** 2;
	return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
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

type PoiSpatialIndex = {
	lons: Float64Array;
	lats: Float64Array;
	cosLats: Float64Array;
	ids: string[];
	kinds: string[];
	groups: string[];
	supportCodes: Uint8Array;
	targetMasks: Uint16Array;
	grid: CellGrid;
};

const poiSpatialCache = new WeakMap<
	GeoJSON.FeatureCollection,
	PoiSpatialIndex
>();

function computeTargetMask(kind: string): number {
	if (!kind) return 0;
	let mask = 0;
	if (matchesMarketCategory(kind, ["cafe"])) mask |= TARGET_BIT.cafe;
	if (matchesMarketCategory(kind, ["restaurant"]))
		mask |= TARGET_BIT.restaurant;
	if (matchesMarketCategory(kind, ["hotel"])) mask |= TARGET_BIT.hotel;
	if (kind === "school") mask |= TARGET_BIT.school;
	if (matchesMarketCategory(kind, ["tourism"])) mask |= TARGET_BIT.tourism;
	const grp = poiGroup(kind);
	if (grp === "food") mask |= TARGET_BIT.food;
	else if (grp === "shopping" && !services.has(kind))
		mask |= TARGET_BIT.shopping;
	else if (grp === "lodging") mask |= TARGET_BIT.lodging;
	return mask;
}

function getPoiSpatialIndex(
	collection: GeoJSON.FeatureCollection,
): PoiSpatialIndex {
	const cached = poiSpatialCache.get(collection);
	if (cached) return cached;
	const unique = uniqueFeaturesOf(collection);
	const tmpLons: number[] = [];
	const tmpLats: number[] = [];
	const ids: string[] = [];
	const kinds: string[] = [];
	const groups: string[] = [];
	const tmpSupport: number[] = [];
	const tmpMask: number[] = [];

	for (let i = 0; i < unique.length; i += 1) {
		const feature = unique[i];
		const coordinates = coordinatesOf(feature);
		if (!coordinates) continue;
		const props = pointProperties(feature);
		const kind = props.kind;
		const group = matchesMarketCategory(kind, ["tourism"])
			? "tourism"
			: poiGroup(kind);
		tmpLons.push(coordinates.lon);
		tmpLats.push(coordinates.lat);
		ids.push(props.id);
		kinds.push(kind);
		groups.push(group);
		tmpSupport.push(
			group === "education"
				? SUPPORT_EDUCATION
				: group === "lodging"
					? SUPPORT_LODGING
					: group === "tourism"
						? SUPPORT_TOURISM
						: SUPPORT_NONE,
		);
		tmpMask.push(computeTargetMask(kind));
	}

	const count = tmpLons.length;
	const lons = Float64Array.from(tmpLons);
	const lats = Float64Array.from(tmpLats);
	const cosLats = new Float64Array(count);
	for (let i = 0; i < count; i += 1) {
		cosLats[i] = Math.cos((lats[i] * Math.PI) / 180);
	}
	const index: PoiSpatialIndex = {
		lons,
		lats,
		cosLats,
		ids,
		kinds,
		groups,
		supportCodes: Uint8Array.from(tmpSupport),
		targetMasks: Uint16Array.from(tmpMask),
		grid: buildPointCellGrid(lons, lats, POINT_CELL_DEG),
	};
	poiSpatialCache.set(collection, index);
	return index;
}

type CompanySpatialIndex = {
	lons: Float64Array;
	lats: Float64Array;
	cosLats: Float64Array;
	roles: Uint8Array;
	grid: CellGrid;
};

const companySpatialCache = new WeakMap<
	GeoJSON.FeatureCollection,
	CompanySpatialIndex
>();

function getCompanySpatialIndex(
	collection: GeoJSON.FeatureCollection,
): CompanySpatialIndex {
	const cached = companySpatialCache.get(collection);
	if (cached) return cached;
	const unique = uniqueFeaturesOf(collection);
	const tmpLons: number[] = [];
	const tmpLats: number[] = [];
	const tmpRoles: number[] = [];

	for (let i = 0; i < unique.length; i += 1) {
		const feature = unique[i];
		const coordinates = coordinatesOf(feature);
		if (!coordinates) continue;
		const props = feature.properties;
		let role = COMPANY_ROLE_POINT;
		if (props?.verification === "review" || props?.sample === false) {
			role =
				props?.verification === "review"
					? COMPANY_ROLE_REVIEW
					: COMPANY_ROLE_EXCLUDED;
		} else if (props?.siteType === "overture-place") {
			role = COMPANY_ROLE_ESTABLISHMENT;
		}
		tmpLons.push(coordinates.lon);
		tmpLats.push(coordinates.lat);
		tmpRoles.push(role);
	}

	const count = tmpLons.length;
	const lons = Float64Array.from(tmpLons);
	const lats = Float64Array.from(tmpLats);
	const cosLats = new Float64Array(count);
	for (let i = 0; i < count; i += 1) {
		cosLats[i] = Math.cos((lats[i] * Math.PI) / 180);
	}
	const index: CompanySpatialIndex = {
		lons,
		lats,
		cosLats,
		roles: Uint8Array.from(tmpRoles),
		grid: buildPointCellGrid(lons, lats, POINT_CELL_DEG),
	};
	companySpatialCache.set(collection, index);
	return index;
}

type MajorRoadMeta = { id: string; name: string; kind: string };

type RoadSpatialIndex = {
	features: GeoJSON.Feature[];
	/** Flat [west, south, east, north] per feature (stride 4); invalid box has east < west. */
	boxes: Float64Array;
	/** 0 = other, 1 = major, 2 = local. */
	roles: Uint8Array;
	majorMeta: (MajorRoadMeta | null)[];
	scorableGrid: CellGrid;
	allGrid: CellGrid | null;
	seen: Int32Array;
	gen: number;
};

const roadSpatialCache = new WeakMap<
	GeoJSON.FeatureCollection,
	RoadSpatialIndex
>();

function getRoadSpatialIndex(data: Data): RoadSpatialIndex | null {
	const roads = data.roads;
	if (!roads) return null;
	const cached = roadSpatialCache.get(roads);
	if (cached) return cached;

	const features = roads.features;
	const count = features.length;
	const boxes = new Float64Array(count * 4);
	const roles = new Uint8Array(count);
	const majorMeta: (MajorRoadMeta | null)[] = new Array(count).fill(null);

	const precomputedBoxes = roadBoxes(data);
	const boxLimit = precomputedBoxes
		? Math.min(precomputedBoxes.features, count)
		: 0;

	for (let i = 0; i < count; i += 1) {
		const feature = features[i];
		const base = i * 4;
		if (precomputedBoxes && i < boxLimit) {
			const q0 = precomputedBoxes.quads[base];
			const q2 = precomputedBoxes.quads[base + 2];
			if (q2 < q0) {
				boxes[base] = 1;
				boxes[base + 2] = -1;
			} else {
				boxes[base] = precomputedBoxes.originLon + q0 / precomputedBoxes.units;
				boxes[base + 1] =
					precomputedBoxes.originLat +
					precomputedBoxes.quads[base + 1] / precomputedBoxes.units;
				boxes[base + 2] =
					precomputedBoxes.originLon + q2 / precomputedBoxes.units;
				boxes[base + 3] =
					precomputedBoxes.originLat +
					precomputedBoxes.quads[base + 3] / precomputedBoxes.units;
			}
		} else {
			const box = boxOfGeometry(feature.geometry);
			if (!box) {
				boxes[base] = 1;
				boxes[base + 2] = -1;
			} else {
				boxes[base] = box[0];
				boxes[base + 1] = box[1];
				boxes[base + 2] = box[2];
				boxes[base + 3] = box[3];
			}
		}

		const raw = feature.properties;
		const kind = typeof raw?.kind === "string" ? raw.kind.trim() : "";
		if (majorRoadKindSet.has(kind)) {
			roles[i] = ROAD_ROLE_MAJOR;
			majorMeta[i] = {
				id: typeof raw?.id === "string" ? raw.id.trim() : "",
				name: typeof raw?.name === "string" ? raw.name.trim() : "",
				kind,
			};
		} else if (raw?.alley === true || kind === "residential") {
			roles[i] = ROAD_ROLE_LOCAL;
		} else {
			roles[i] = ROAD_ROLE_OTHER;
		}
	}

	const index: RoadSpatialIndex = {
		features,
		boxes,
		roles,
		majorMeta,
		scorableGrid: buildBoxCellGrid(boxes, roles, true, ROAD_CELL_DEG),
		allGrid: null,
		seen: new Int32Array(count),
		gen: 0,
	};
	roadSpatialCache.set(roads, index);
	return index;
}

function nextRoadGen(index: RoadSpatialIndex): number {
	if (index.gen >= 0x7fffffff) {
		index.seen.fill(0);
		index.gen = 1;
	} else {
		index.gen += 1;
	}
	return index.gen;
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
	const index = getRoadSpatialIndex(data);
	if (!index) return null;
	if (!index.allGrid) {
		index.allGrid = buildBoxCellGrid(index.boxes, null, false, ROAD_CELL_DEG);
	}
	const grid = index.allGrid;
	if (grid.maxX < grid.minX) return null;

	const scaleX = EQUATOR_M * Math.cos((point.lat * Math.PI) / 180);
	const limit = maxMeters * maxMeters;
	const dLat = maxMeters / MERIDIAN_M + 1e-6;
	const dLon = scaleX > 1e-6 ? maxMeters / scaleX + 1e-6 : 360;
	const cx0 = Math.max(
		grid.minX,
		Math.floor((point.lon - dLon) / grid.cellDeg),
	);
	const cx1 = Math.min(
		grid.maxX,
		Math.floor((point.lon + dLon) / grid.cellDeg),
	);
	const cy0 = Math.max(
		grid.minY,
		Math.floor((point.lat - dLat) / grid.cellDeg),
	);
	const cy1 = Math.min(
		grid.maxY,
		Math.floor((point.lat + dLat) / grid.cellDeg),
	);
	if (cx0 > cx1 || cy0 > cy1) return null;

	const gen = nextRoadGen(index);
	const seen = index.seen;
	const boxes = index.boxes;
	const features = index.features;
	let best: NearestRoad | null = null;
	let bestId = "";
	let bestIdx = Number.POSITIVE_INFINITY;

	for (let cy = cy0; cy <= cy1; cy += 1) {
		const rowBase = grid.dense ? (cy - grid.minY) * grid.width : 0;
		for (let cx = cx0; cx <= cx1; cx += 1) {
			const bucket = grid.dense
				? grid.dense[rowBase + (cx - grid.minX)]
				: grid.sparse?.get(sparseCellKey(cx, cy));
			if (!bucket) continue;
			for (let k = 0; k < bucket.length; k += 1) {
				const idx = bucket[k];
				if (seen[idx] === gen) continue;
				seen[idx] = gen;
				const base = idx * 4;
				if (
					boxSquaredMetres(
						point,
						boxes[base],
						boxes[base + 1],
						boxes[base + 2],
						boxes[base + 3],
						scaleX,
					) > limit
				) {
					continue;
				}
				const feature = features[idx];
				const meters = pointToRoadMetresWithScale(
					point.lon,
					point.lat,
					scaleX,
					feature,
				);
				if (!Number.isFinite(meters) || meters > maxMeters) continue;
				const id = roadProperties(feature).id;
				if (
					best &&
					(meters > best.meters ||
						(meters === best.meters &&
							(id > bestId || (id === bestId && idx >= bestIdx))))
				) {
					continue;
				}
				best = { feature, meters };
				bestId = id;
				bestIdx = idx;
			}
		}
	}
	return best;
}

/* ----------------------------------------------------- wards & intersection */

type PreparedWardRing = {
	ring: Position[];
	band: RingBandIndex | null;
};

type PreparedWardPolygon = {
	outer: PreparedWardRing;
	holes: PreparedWardRing[];
};

type WardCell = {
	code: string;
	name: string;
	population: number | null;
	areaKm2: number | null;
	polygons: Position[][][];
	box: Box | null;
	preparedPolygons?: PreparedWardPolygon[];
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

function preparedPolygonsOf(cell: WardCell): PreparedWardPolygon[] {
	if (cell.preparedPolygons) return cell.preparedPolygons;
	const prepared: PreparedWardPolygon[] = [];
	for (const polygon of cell.polygons) {
		const [rawOuter, ...rawHoles] = polygon;
		if (!rawOuter || rawOuter.length < 3) continue;
		const outer = parsedRingOf(rawOuter);
		if (outer.length < 3) continue;
		const preparedHoles: PreparedWardRing[] = [];
		for (const rawHole of rawHoles) {
			if (rawHole.length < 3) continue;
			const hole = parsedRingOf(rawHole);
			if (hole.length >= 3) {
				preparedHoles.push({ ring: hole, band: getRingBandIndex(hole) });
			}
		}
		prepared.push({
			outer: { ring: outer, band: getRingBandIndex(outer) },
			holes: preparedHoles,
		});
	}
	cell.preparedPolygons = prepared;
	return prepared;
}

function polygonHolds(polygon: Position[][], point: Coordinates): boolean {
	return polygonContains(polygon, point);
}

/**
 * The ward whose polygon holds the pin (honoring inner holes and MultiPolygon).
 */
function wardAt(cells: WardCell[], point: Coordinates): WardCell | null {
	const lon = point.lon;
	const lat = point.lat;
	for (let i = 0; i < cells.length; i += 1) {
		const cell = cells[i];
		const box = cell.box;
		if (box && (lon < box[0] || lon > box[2] || lat < box[1] || lat > box[3])) {
			continue;
		}
		for (let p = 0; p < cell.polygons.length; p += 1) {
			if (polygonHolds(cell.polygons[p], point)) return cell;
		}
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

// Module-level reusable scratch buffers for synchronous scanline intersection.
const scanRowLons = new Float64Array(CIRCLE_GRID_N);
const scanAssigned = new Uint8Array(CIRCLE_GRID_N);
const scanInWard = new Uint8Array(CIRCLE_GRID_N);
const scanInOuter = new Uint8Array(CIRCLE_GRID_N);
const scanInHole = new Uint8Array(CIRCLE_GRID_N);
const scanXs: number[] = [];

function sortAscending(values: number[]): void {
	const len = values.length;
	if (len <= 16) {
		for (let i = 1; i < len; i += 1) {
			const v = values[i];
			let j = i - 1;
			while (j >= 0 && values[j] > v) {
				values[j + 1] = values[j];
				j -= 1;
			}
			values[j + 1] = v;
		}
		return;
	}
	values.sort((a, b) => a - b);
}

function scanlineRingIntoFlags(
	preparedRing: PreparedWardRing,
	rowLat: number,
	rowMinLon: number,
	rowMaxLon: number,
	rowCount: number,
	outFlags: Uint8Array,
): boolean {
	const bandIndex = preparedRing.band;
	scanXs.length = 0;

	if (bandIndex) {
		if (
			!(rowLat >= bandIndex.minY && rowLat < bandIndex.maxY) ||
			!(
				bandIndex.maxX >= rowMinLon - 1e-12 &&
				bandIndex.minX <= rowMaxLon + 1e-12
			) ||
			bandIndex.invBandHeight === 0
		) {
			return false;
		}
		let b = Math.floor((rowLat - bandIndex.minY) * bandIndex.invBandHeight);
		if (b < 0) b = 0;
		else if (b >= bandIndex.bandCount) b = bandIndex.bandCount - 1;
		const band = bandIndex.bands[b];
		const edges = bandIndex.edges;
		for (let i = 0; i < band.length; i += 1) {
			const base = band[i] * 4;
			const y0 = edges[base + 1];
			const y1 = edges[base + 3];
			if (y0 > rowLat !== y1 > rowLat) {
				const x0 = edges[base];
				const x1 = edges[base + 2];
				scanXs.push(((x1 - x0) * (rowLat - y0)) / (y1 - y0) + x0);
			}
		}
	} else {
		const ring = preparedRing.ring;
		const len = ring.length;
		for (let index = 0, previous = len - 1; index < len; previous = index++) {
			const x0 = ring[index][0];
			const y0 = ring[index][1];
			const x1 = ring[previous][0];
			const y1 = ring[previous][1];
			if (y0 > rowLat !== y1 > rowLat) {
				scanXs.push(((x1 - x0) * (rowLat - y0)) / (y1 - y0) + x0);
			}
		}
	}

	const totalCrossings = scanXs.length;
	if (totalCrossings < 2) return false;
	sortAscending(scanXs);

	// Match `ringContains`: point is inside iff an odd number of crossings lie strictly to the right (`lon < x`).
	let crossing = 0;
	let anyInside = false;
	for (let col = 0; col < rowCount; col += 1) {
		const lon = scanRowLons[col];
		while (crossing < totalCrossings && !(lon < scanXs[crossing]))
			crossing += 1;
		const inside = ((totalCrossings - crossing) & 1) === 1 ? 1 : 0;
		outFlags[col] = inside;
		if (inside) anyInside = true;
	}
	return anyInside;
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

	const candidateCells: WardCell[] = [];
	const candidatePolys: PreparedWardPolygon[][] = [];
	for (let i = 0; i < cells.length; i += 1) {
		const cell = cells[i];
		if (cell.box && !boxesHit(cell.box, queryBox)) continue;
		candidateCells.push(cell);
		candidatePolys.push(preparedPolygonsOf(cell));
	}
	if (!candidateCells.length) {
		return {
			wardShares: [],
			multiWard: false,
			outsideShare: 1,
			weightedDensityPerKm2: null,
			proxy: null,
		};
	}

	const candCount = candidateCells.length;
	const counts = new Int32Array(candCount);
	let totalSamples = 0;
	let outsideCount = 0;

	for (let iy = 0; iy < CIRCLE_GRID_N; iy += 1) {
		const dy = (((iy + 0.5) / CIRCLE_GRID_N) * 2 - 1) * rM;
		const dy2 = dy * dy;
		if (dy2 > r2) continue;
		const rowLat = point.lat + dy / MERIDIAN_M;
		let rowCount = 0;
		for (let ix = 0; ix < CIRCLE_GRID_N; ix += 1) {
			const dx = (((ix + 0.5) / CIRCLE_GRID_N) * 2 - 1) * rM;
			if (dx * dx + dy2 <= r2) {
				scanRowLons[rowCount] = point.lon + dx / scaleX;
				rowCount += 1;
			}
		}
		if (rowCount === 0) continue;
		totalSamples += rowCount;
		const rowMinLon = scanRowLons[0];
		const rowMaxLon = scanRowLons[rowCount - 1];

		// Assign each sample point to at most one ward (first match in published
		// order), preventing double-counting when two ward polygons overlap.
		scanAssigned.fill(0, 0, rowCount);
		let assignedCount = 0;

		for (let wIdx = 0; wIdx < candCount; wIdx += 1) {
			if (assignedCount === rowCount) break;
			const cell = candidateCells[wIdx];
			const box = cell.box;
			if (
				box &&
				(box[3] < rowLat ||
					box[1] > rowLat ||
					box[2] < rowMinLon - 1e-12 ||
					box[0] > rowMaxLon + 1e-12)
			) {
				continue;
			}
			const polys = candidatePolys[wIdx];
			if (!polys.length) continue;

			let wardHit = false;
			for (let p = 0; p < polys.length; p += 1) {
				const poly = polys[p];
				if (
					!scanlineRingIntoFlags(
						poly.outer,
						rowLat,
						rowMinLon,
						rowMaxLon,
						rowCount,
						scanInOuter,
					)
				) {
					continue;
				}
				const holes = poly.holes;
				for (let h = 0; h < holes.length; h += 1) {
					if (
						scanlineRingIntoFlags(
							holes[h],
							rowLat,
							rowMinLon,
							rowMaxLon,
							rowCount,
							scanInHole,
						)
					) {
						for (let col = 0; col < rowCount; col += 1) {
							if (scanInHole[col]) scanInOuter[col] = 0;
						}
					}
				}
				if (!wardHit) {
					for (let col = 0; col < rowCount; col += 1) {
						scanInWard[col] = scanInOuter[col];
					}
					wardHit = true;
				} else {
					for (let col = 0; col < rowCount; col += 1) {
						if (scanInOuter[col]) scanInWard[col] = 1;
					}
				}
			}
			if (!wardHit) continue;
			for (let col = 0; col < rowCount; col += 1) {
				if (!scanAssigned[col] && scanInWard[col]) {
					scanAssigned[col] = 1;
					assignedCount += 1;
					counts[wIdx] += 1;
				}
			}
		}
		outsideCount += rowCount - assignedCount;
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
	for (let wIdx = 0; wIdx < candCount; wIdx += 1) {
		const count = counts[wIdx];
		if (count <= 0) continue;
		const cell = candidateCells[wIdx];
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
	const hasExclusions = Boolean(
		excludeAnchorIds && excludeAnchorIds.length > 0,
	);
	const excludedSet = hasExclusions
		? normalizeAnchorSet(excludeAnchorIds)
		: null;
	const support: SupportCounts = { education: 0, lodging: 0, tourism: 0 };

	let matchedPoiCount: number | null = null;
	let countedCompetitorCount: number | null = null;
	let broadGroupCount: number | null = null;
	let sampleSize = 0;
	const excludedFound: string[] = [];

	const validRadius = Number.isFinite(radiusKm) && radiusKm >= 0;
	const cosLatA = Math.cos((point.lat * Math.PI) / 180);
	const ptBox = validRadius ? pointQueryBounds(point, radiusKm) : null;

	if (data.pois) {
		matchedPoiCount = 0;
		countedCompetitorCount = 0;
		broadGroupCount = 0;
		if (ptBox) {
			const poiIdx = getPoiSpatialIndex(data.pois);
			const grid = poiIdx.grid;
			if (grid.maxX >= grid.minX) {
				const cx0 =
					ptBox[0] < -180 || ptBox[2] > 180
						? grid.minX
						: Math.max(grid.minX, Math.floor(ptBox[0] / grid.cellDeg));
				const cx1 =
					ptBox[0] < -180 || ptBox[2] > 180
						? grid.maxX
						: Math.min(grid.maxX, Math.floor(ptBox[2] / grid.cellDeg));
				const cy0 = Math.max(grid.minY, Math.floor(ptBox[1] / grid.cellDeg));
				const cy1 = Math.min(grid.maxY, Math.floor(ptBox[3] / grid.cellDeg));
				const targetBit = TARGET_BIT[target] ?? 0;
				const lons = poiIdx.lons;
				const lats = poiIdx.lats;
				const cosLats = poiIdx.cosLats;
				const ids = poiIdx.ids;
				const groups = poiIdx.groups;
				const supportCodes = poiIdx.supportCodes;
				const targetMasks = poiIdx.targetMasks;
				const broadId = broad.id;

				for (let cy = cy0; cy <= cy1; cy += 1) {
					const rowBase = grid.dense ? (cy - grid.minY) * grid.width : 0;
					for (let cx = cx0; cx <= cx1; cx += 1) {
						const bucket = grid.dense
							? grid.dense[rowBase + (cx - grid.minX)]
							: grid.sparse?.get(sparseCellKey(cx, cy));
						if (!bucket) continue;
						for (let k = 0; k < bucket.length; k += 1) {
							const i = bucket[k];
							if (
								!(
									haversineKmFast(
										point.lon,
										point.lat,
										cosLatA,
										lons[i],
										lats[i],
										cosLats[i],
									) <= radiusKm
								)
							) {
								continue;
							}
							sampleSize += 1;
							const sCode = supportCodes[i];
							if (sCode === SUPPORT_EDUCATION) support.education += 1;
							else if (sCode === SUPPORT_LODGING) support.lodging += 1;
							else if (sCode === SUPPORT_TOURISM) support.tourism += 1;

							if (groups[i] === broadId) broadGroupCount += 1;

							if ((targetMasks[i] & targetBit) !== 0) {
								matchedPoiCount += 1;
								if (excludedSet && ids[i] && excludedSet.has(ids[i])) {
									excludedFound.push(ids[i]);
								} else {
									countedCompetitorCount += 1;
								}
							}
						}
					}
				}
				if (excludedFound.length > 1) {
					excludedFound.sort((a, b) => a.localeCompare(b));
				}
			}
		}
	}

	let companyPoints: number | null = null;
	let establishments: number | null = null;
	let reviewCompanies: number | null = null;
	if (data.companies) {
		companyPoints = 0;
		establishments = 0;
		reviewCompanies = 0;
		if (ptBox) {
			const compIdx = getCompanySpatialIndex(data.companies);
			const grid = compIdx.grid;
			if (grid.maxX >= grid.minX) {
				const cx0 =
					ptBox[0] < -180 || ptBox[2] > 180
						? grid.minX
						: Math.max(grid.minX, Math.floor(ptBox[0] / grid.cellDeg));
				const cx1 =
					ptBox[0] < -180 || ptBox[2] > 180
						? grid.maxX
						: Math.min(grid.maxX, Math.floor(ptBox[2] / grid.cellDeg));
				const cy0 = Math.max(grid.minY, Math.floor(ptBox[1] / grid.cellDeg));
				const cy1 = Math.min(grid.maxY, Math.floor(ptBox[3] / grid.cellDeg));
				const lons = compIdx.lons;
				const lats = compIdx.lats;
				const cosLats = compIdx.cosLats;
				const roles = compIdx.roles;

				for (let cy = cy0; cy <= cy1; cy += 1) {
					const rowBase = grid.dense ? (cy - grid.minY) * grid.width : 0;
					for (let cx = cx0; cx <= cx1; cx += 1) {
						const bucket = grid.dense
							? grid.dense[rowBase + (cx - grid.minX)]
							: grid.sparse?.get(sparseCellKey(cx, cy));
						if (!bucket) continue;
						for (let k = 0; k < bucket.length; k += 1) {
							const i = bucket[k];
							const role = roles[i];
							if (role === COMPANY_ROLE_EXCLUDED) continue;
							if (
								!(
									haversineKmFast(
										point.lon,
										point.lat,
										cosLatA,
										lons[i],
										lats[i],
										cosLats[i],
									) <= radiusKm
								)
							) {
								continue;
							}
							if (role === COMPANY_ROLE_REVIEW) reviewCompanies += 1;
							else if (role === COMPANY_ROLE_ESTABLISHMENT) establishments += 1;
							else companyPoints += 1;
						}
					}
				}
			}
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
		const roadIdx = validRadius ? getRoadSpatialIndex(data) : null;
		if (roadIdx && roadIdx.scorableGrid.maxX >= roadIdx.scorableGrid.minX) {
			const grid = roadIdx.scorableGrid;
			const metres = radiusKm * 1000;
			const limit = metres * metres;
			const scaleX = EQUATOR_M * cosLatA;
			const dLat = metres / MERIDIAN_M + 1e-6;
			const dLon = scaleX > 1e-6 ? metres / scaleX + 1e-6 : 360;
			const cx0 = Math.max(
				grid.minX,
				Math.floor((point.lon - dLon) / grid.cellDeg),
			);
			const cx1 = Math.min(
				grid.maxX,
				Math.floor((point.lon + dLon) / grid.cellDeg),
			);
			const cy0 = Math.max(
				grid.minY,
				Math.floor((point.lat - dLat) / grid.cellDeg),
			);
			const cy1 = Math.min(
				grid.maxY,
				Math.floor((point.lat + dLat) / grid.cellDeg),
			);

			if (cx0 <= cx1 && cy0 <= cy1) {
				const gen = nextRoadGen(roadIdx);
				const seen = roadIdx.seen;
				const boxes = roadIdx.boxes;
				const roles = roadIdx.roles;
				const features = roadIdx.features;
				const majorMeta = roadIdx.majorMeta;
				let bestMeters = Number.POSITIVE_INFINITY;
				let bestId = "";
				let bestIdx = Number.POSITIVE_INFINITY;

				for (let cy = cy0; cy <= cy1; cy += 1) {
					const rowBase = grid.dense ? (cy - grid.minY) * grid.width : 0;
					for (let cx = cx0; cx <= cx1; cx += 1) {
						const bucket = grid.dense
							? grid.dense[rowBase + (cx - grid.minX)]
							: grid.sparse?.get(sparseCellKey(cx, cy));
						if (!bucket) continue;
						for (let k = 0; k < bucket.length; k += 1) {
							const idx = bucket[k];
							if (seen[idx] === gen) continue;
							seen[idx] = gen;
							const base = idx * 4;
							if (
								boxSquaredMetres(
									point,
									boxes[base],
									boxes[base + 1],
									boxes[base + 2],
									boxes[base + 3],
									scaleX,
								) > limit
							) {
								continue;
							}
							const meters = pointToRoadMetresWithScale(
								point.lon,
								point.lat,
								scaleX,
								features[idx],
							);
							if (!(meters <= metres)) continue;
							const role = roles[idx];
							if (role === ROAD_ROLE_MAJOR) {
								main += 1;
								const meta = majorMeta[idx];
								if (
									meta &&
									Number.isFinite(meters) &&
									(meters < bestMeters ||
										(meters === bestMeters &&
											(meta.id < bestId ||
												(meta.id === bestId && idx < bestIdx))))
								) {
									bestMeters = meters;
									bestId = meta.id;
									bestIdx = idx;
									nearestMajorRoad = {
										id: meta.id,
										name: meta.name,
										kind: meta.kind,
										meters,
										measurementBasis: "centerline-or-bridge-geometric",
										note: ROAD_DISTANCE_NOTE,
									};
								}
							} else if (role === ROAD_ROLE_LOCAL) {
								local += 1;
							}
						}
					}
				}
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

export type ReferenceWardAnchor = {
	ward: string;
	point: Coordinates;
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
	wardAnchors: ReferenceWardAnchor[];
} {
	const samples: Sample[] = [];
	const demandComponents: ReferenceDemandComponent[] = [];
	const wardAnchors: ReferenceWardAnchor[] = [];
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
			wardAnchors: [],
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
		wardAnchors.push({
			ward: cell.code,
			point: nearest,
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
		wardAnchors,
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
 * Representative ward center points for the exact same valid reference wards
 * returned by `liveReferenceSamplesWithReport`.
 */
export function liveReferenceWardAnchors(
	data: Data,
	target: ScoreTarget,
	radiusKm: number,
	demandMode: DemandSpatialMode = defaultDemandMode(target),
): ReferenceWardAnchor[] {
	return computeReferenceSamplesInternal(data, target, radiusKm, demandMode)
		.wardAnchors;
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
	values: readonly number[] | Float64Array,
	value: number,
): number {
	const len = values.length;
	if (!len) return 0;
	let less = 0;
	let equal = 0;
	for (let i = 0; i < len; i += 1) {
		const other = values[i];
		if (other < value) less += 1;
		else if (other === value) equal += 1;
	}
	return (100 * (less + 0.5 * equal)) / len;
}

type PreparedReference = {
	size: number;
	wardCodes: Set<string>;
	demandValues: Float64Array;
	negCompetitionValues: Float64Array;
	accessValues: Float64Array;
};

const preparedReferenceCache = new WeakMap<
	readonly Sample[],
	PreparedReference
>();

function prepareReferenceSamples(
	samples: readonly Sample[],
): PreparedReference {
	const cached = preparedReferenceCache.get(samples);
	if (cached) return cached;
	const size = samples.length;
	const wardCodes = new Set<string>();
	const demandValues = new Float64Array(size);
	const negCompetitionValues = new Float64Array(size);
	const accessValues = new Float64Array(size);
	for (let i = 0; i < size; i += 1) {
		const sample = samples[i];
		wardCodes.add(sample.ward);
		demandValues[i] = sample.demand;
		negCompetitionValues[i] = -sample.competition;
		accessValues[i] = sample.access;
	}
	const prepared: PreparedReference = {
		size,
		wardCodes,
		demandValues,
		negCompetitionValues,
		accessValues,
	};
	preparedReferenceCache.set(samples, prepared);
	return prepared;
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
	wardExcludedAtRadius?: boolean;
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
	wardExcludedAtRadius = false,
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
		if (wardExcludedAtRadius) {
			return {
				vi: "Tâm đại diện mặc định của phường/xã không có đoạn đường tính điểm trong bán kính này (ví dụ 250 m); giữ nguyên bộ tham chiếu v2, thử mở rộng bán kính ≥ 500 m.",
				en: "The ward's default representative center has no scorable road segments within this radius (e.g. 250 m); v2 reference stays unchanged — try a radius of ≥ 500 m.",
			};
		}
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

type ScoreBatchContext = {
	dataVersion: string;
	layerCounts: string;
	roadsLoaded: boolean;
	poisLoaded: boolean;
	companiesLoaded: boolean;
	broad: { id: string; label: Record<Locale, string> };
	competitorTerm: CompetitorTerm;
	cachePrefix: string;
	cacheSuffix: string;
	preparedRef: PreparedReference | null;
};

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
	ctx: ScoreBatchContext,
): PreparedSite {
	const {
		dataVersion,
		layerCounts,
		roadsLoaded,
		poisLoaded,
		companiesLoaded,
		broad,
		competitorTerm,
	} = ctx;
	const cacheKey =
		anchorIds.length === 0
			? `${ctx.cachePrefix}|c=${pin.lon},${pin.lat}|${ctx.cacheSuffix}`
			: buildSiteCacheKey({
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
	const internalCacheKey = `${cacheKey}|cnt=${layerCounts}`;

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
		if (!data.city && axisStates.demand === "ok") {
			axisStates.demand = "missing";
		}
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

	if (!ctx.preparedRef) {
		const { samples } = referenceSamples(data, target, radiusKm, demandMode);
		ctx.preparedRef = prepareReferenceSamples(samples);
	}
	const ref = ctx.preparedRef;
	if (!ward || !ref.wardCodes.has(ward.code)) {
		return store({
			...base,
			referenceSize: ref.size,
			percentilesRaw: null,
			baseReason: "sparse",
			wardExcludedAtRadius: Boolean(ward),
		});
	}
	if (ref.size < minReferenceSamples) {
		return store({
			...base,
			referenceSize: ref.size,
			percentilesRaw: null,
			baseReason: "sparse",
		});
	}

	const percentilesRaw: Pillars = {
		demand: midrankPercentile(ref.demandValues, raw.demand),
		// Fewer recorded competitors ranks higher (inverted competition axis).
		competition: midrankPercentile(
			ref.negCompetitionValues,
			-(raw.competition ?? 0),
		),
		access: midrankPercentile(ref.accessValues, raw.access ?? 0),
	};

	return store({
		...base,
		referenceSize: ref.size,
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
		prepared.wardExcludedAtRadius,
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
	const dataVersion = data.version ?? "live";
	const roadsLoaded = Boolean(data.roads);
	const ctx: ScoreBatchContext = {
		dataVersion,
		layerCounts: layerCountsSignature(data),
		roadsLoaded,
		poisLoaded: Boolean(data.pois),
		companiesLoaded: Boolean(data.companies),
		broad: targetBroadGroup(target),
		competitorTerm: targetCompetitorTerm(target),
		cachePrefix: `v=${dataVersion || "live"}|f=${SITE_FORMULA_VERSION}|t=${target}|m=${demandMode}`,
		cacheSuffix: `r=${radiusKm}|roads=${roadsLoaded ? 1 : 0}|excl=`,
		preparedRef: null,
	};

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
			ctx,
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
