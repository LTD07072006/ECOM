/**
 * Preview-only dasymetric population redistribution for Huế wards.
 *
 * Keeps the published ward population invariant (`sum(cellPop) === ward.population`)
 * while concentrating weight onto interior grid cells crossed by roads or POIs.
 * Does NOT modify or replace `hue-site-score.v2`.
 */
import { majorRoadKindSet, polygonContains } from "./competition";
import type { Data } from "./model";
import { type Coordinates, coordinatesOf, distanceKm } from "./points";
import { EQUATOR_M, MERIDIAN_M } from "./roads";

export const DASYMETRIC_PREVIEW_VERSION = "hue-dasymetric-pop.v1-preview";

export const DASYMETRIC_WEIGHTS = {
	majorRoad: 2.0,
	localRoad: 1.0,
	poi: 1.5,
	baseline: 0.02,
} as const;

const MIN_GRID_DIM = 4;
const MAX_GRID_DIM = 24;
const TARGET_CELL_KM = 0.5;

const LOCAL_ROAD_KINDS: ReadonlySet<string> = new Set([
	"residential",
	"living_street",
	"unclassified",
	"service",
]);

export type DasymetricCell = {
	lon: number;
	lat: number;
	majorRoads: number;
	localRoads: number;
	pois: number;
	weight: number;
	uniformPopulation: number;
	population: number;
	hasActivity: boolean;
};

export type WardDasymetricGrid = {
	code: string;
	name: string;
	population: number;
	rows: number;
	cols: number;
	cells: readonly DasymetricCell[];
	totalActivity: number;
	activeCells: number;
	fallbackUniform: boolean;
};

export type WardDasymetricBreakdown = {
	code: string;
	name: string;
	wardPopulation: number;
	uniformPop: number;
	dasymetricPop: number;
	deltaPeople: number;
	cellsInCircle: number;
	totalCells: number;
	activeCellsInCircle: number;
	fallbackUniform: boolean;
};

export type DasymetricCircleEstimate = {
	formulaVersion: typeof DASYMETRIC_PREVIEW_VERSION;
	uniformProxy: number;
	dasymetricProxy: number;
	deltaPeople: number;
	deltaPct: number;
	activeCellShare: number;
	roadsLoaded: boolean;
	wardBreakdown: WardDasymetricBreakdown[];
};

type BBox = {
	minLon: number;
	minLat: number;
	maxLon: number;
	maxLat: number;
};

type CachedDatasetGrids = {
	roadsLoaded: boolean;
	wards: WardDasymetricGrid[];
	byWardFeature: WeakMap<GeoJSON.Feature, WardDasymetricGrid>;
	wardBoxes: BBox[];
};

const EMPTY_KEY: object = {};
const gridCache = new WeakMap<
	object,
	WeakMap<object, WeakMap<object, CachedDatasetGrids>>
>();

function clampInt(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, Math.round(value)));
}

function wardCodeOf(feature: GeoJSON.Feature): string {
	const props = (feature.properties ?? {}) as Record<string, unknown>;
	return String(props.code ?? props.id ?? "").trim();
}

function wardNameOf(feature: GeoJSON.Feature): string {
	const props = (feature.properties ?? {}) as Record<string, unknown>;
	return String(props.name ?? props.code ?? props.id ?? "").trim();
}

function wardPopulationOf(feature: GeoJSON.Feature): number {
	const props = (feature.properties ?? {}) as Record<string, unknown>;
	const raw = Number(props.population);
	return Number.isFinite(raw) && raw > 0 ? raw : 0;
}

function polygonsOf(
	geometry: GeoJSON.Geometry | null | undefined,
): GeoJSON.Position[][][] {
	if (!geometry) return [];
	if (geometry.type === "Polygon") return [geometry.coordinates];
	if (geometry.type === "MultiPolygon") return geometry.coordinates;
	return [];
}

function bboxOfPolygons(
	polygons: readonly GeoJSON.Position[][][],
): BBox | null {
	let minLon = Number.POSITIVE_INFINITY;
	let minLat = Number.POSITIVE_INFINITY;
	let maxLon = Number.NEGATIVE_INFINITY;
	let maxLat = Number.NEGATIVE_INFINITY;

	for (const poly of polygons) {
		const outer = poly[0];
		if (!outer) continue;
		for (const pos of outer) {
			const lon = pos[0];
			const lat = pos[1];
			if (lon === undefined || lat === undefined) continue;
			if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
			if (lon < minLon) minLon = lon;
			if (lon > maxLon) maxLon = lon;
			if (lat < minLat) minLat = lat;
			if (lat > maxLat) maxLat = lat;
		}
	}

	if (!Number.isFinite(minLon) || !Number.isFinite(minLat)) return null;
	return { minLon, minLat, maxLon, maxLat };
}

function bboxContains(box: BBox, lon: number, lat: number): boolean {
	return (
		lon >= box.minLon &&
		lon <= box.maxLon &&
		lat >= box.minLat &&
		lat <= box.maxLat
	);
}

function boxesOverlap(a: BBox, b: BBox): boolean {
	return !(
		a.maxLon < b.minLon ||
		a.minLon > b.maxLon ||
		a.maxLat < b.minLat ||
		a.minLat > b.maxLat
	);
}

function pointInsidePolygons(
	polygons: readonly GeoJSON.Position[][][],
	point: Coordinates,
): boolean {
	for (const poly of polygons) {
		if (polygonContains(poly, point)) return true;
	}
	return false;
}

function roadWeightClass(feature: GeoJSON.Feature): "major" | "local" | null {
	const raw = (feature.properties ?? {}) as Record<string, unknown>;
	const kind = typeof raw.kind === "string" ? raw.kind.trim() : "";
	if (majorRoadKindSet.has(kind)) return "major";
	if (raw.alley === true || LOCAL_ROAD_KINDS.has(kind)) return "local";
	return null;
}

function lineStringsOf(
	geometry: GeoJSON.Geometry | null | undefined,
): GeoJSON.Position[][] {
	if (!geometry) return [];
	if (geometry.type === "LineString") return [geometry.coordinates];
	if (geometry.type === "MultiLineString") return geometry.coordinates;
	return [];
}

function buildWardGrid(
	feature: GeoJSON.Feature,
	roads: readonly GeoJSON.Feature[],
	pois: readonly GeoJSON.Feature[],
	roadsLoaded: boolean,
): { grid: WardDasymetricGrid; box: BBox } | null {
	const polygons = polygonsOf(feature.geometry);
	const box = bboxOfPolygons(polygons);
	if (!box) return null;

	const code = wardCodeOf(feature);
	const name = wardNameOf(feature);
	const population = wardPopulationOf(feature);

	const midLatRad = (((box.minLat + box.maxLat) / 2) * Math.PI) / 180;
	const widthKm =
		((box.maxLon - box.minLon) *
			EQUATOR_M *
			Math.max(0.1, Math.cos(midLatRad))) /
		1000;
	const heightKm = ((box.maxLat - box.minLat) * MERIDIAN_M) / 1000;

	const cols = clampInt(widthKm / TARGET_CELL_KM, MIN_GRID_DIM, MAX_GRID_DIM);
	const rows = clampInt(heightKm / TARGET_CELL_KM, MIN_GRID_DIM, MAX_GRID_DIM);

	const lonSpan = box.maxLon - box.minLon;
	const latSpan = box.maxLat - box.minLat;
	const dLon = lonSpan > 0 ? lonSpan / cols : 0;
	const dLat = latSpan > 0 ? latSpan / rows : 0;

	const slotToInterior = new Int32Array(rows * cols).fill(-1);
	const centers: Coordinates[] = [];

	for (let r = 0; r < rows; r++) {
		const lat = box.minLat + (r + 0.5) * dLat;
		for (let c = 0; c < cols; c++) {
			const lon = box.minLon + (c + 0.5) * dLon;
			if (pointInsidePolygons(polygons, { lon, lat })) {
				slotToInterior[r * cols + c] = centers.length;
				centers.push({ lon, lat });
			}
		}
	}

	if (centers.length === 0) {
		centers.push({
			lon: (box.minLon + box.maxLon) / 2,
			lat: (box.minLat + box.maxLat) / 2,
		});
		const midR = Math.floor(rows / 2);
		const midC = Math.floor(cols / 2);
		slotToInterior[midR * cols + midC] = 0;
	}

	const count = centers.length;
	const majorCounts = new Int32Array(count);
	const localCounts = new Int32Array(count);
	const poiCounts = new Int32Array(count);

	const cellIndexAt = (lon: number, lat: number): number => {
		if (!bboxContains(box, lon, lat)) return -1;
		const c =
			dLon > 0
				? Math.min(cols - 1, Math.max(0, Math.floor((lon - box.minLon) / dLon)))
				: 0;
		const r =
			dLat > 0
				? Math.min(rows - 1, Math.max(0, Math.floor((lat - box.minLat) / dLat)))
				: 0;
		return slotToInterior[r * cols + c] ?? -1;
	};

	if (roadsLoaded) {
		for (const poi of pois) {
			const pt = coordinatesOf(poi);
			if (!pt) continue;
			const idx = cellIndexAt(pt.lon, pt.lat);
			if (idx >= 0) {
				poiCounts[idx] = (poiCounts[idx] ?? 0) + 1;
			}
		}

		for (const road of roads) {
			const cls = roadWeightClass(road);
			if (!cls) continue;
			const lines = lineStringsOf(road.geometry);
			if (lines.length === 0) continue;

			const visited = new Set<number>();
			for (const line of lines) {
				for (let i = 0; i < line.length; i++) {
					const pos = line[i];
					if (!pos || pos[0] === undefined || pos[1] === undefined) continue;
					const idx = cellIndexAt(pos[0], pos[1]);
					if (idx >= 0) visited.add(idx);

					if (i + 1 < line.length) {
						const next = line[i + 1];
						if (next && next[0] !== undefined && next[1] !== undefined) {
							const midIdx = cellIndexAt(
								(pos[0] + next[0]) / 2,
								(pos[1] + next[1]) / 2,
							);
							if (midIdx >= 0) visited.add(midIdx);
						}
					}
				}
			}

			for (const idx of visited) {
				if (cls === "major") {
					majorCounts[idx] = (majorCounts[idx] ?? 0) + 1;
				} else {
					localCounts[idx] = (localCounts[idx] ?? 0) + 1;
				}
			}
		}
	}

	let totalActivity = 0;
	let activeCells = 0;
	for (let i = 0; i < count; i++) {
		const major = majorCounts[i] ?? 0;
		const local = localCounts[i] ?? 0;
		const poi = poiCounts[i] ?? 0;
		const activity =
			DASYMETRIC_WEIGHTS.majorRoad * major +
			DASYMETRIC_WEIGHTS.localRoad * local +
			DASYMETRIC_WEIGHTS.poi * poi;
		if (activity > 0) activeCells += 1;
		totalActivity += activity;
	}

	const fallbackUniform = !roadsLoaded || totalActivity <= 0;
	const uniformPopulation = population / count;
	const weights = new Float64Array(count);
	let weightSum = 0;

	for (let i = 0; i < count; i++) {
		const w = fallbackUniform
			? 1
			: DASYMETRIC_WEIGHTS.majorRoad * (majorCounts[i] ?? 0) +
				DASYMETRIC_WEIGHTS.localRoad * (localCounts[i] ?? 0) +
				DASYMETRIC_WEIGHTS.poi * (poiCounts[i] ?? 0) +
				DASYMETRIC_WEIGHTS.baseline;
		weights[i] = w;
		weightSum += w;
	}

	const cells: DasymetricCell[] = new Array(count);
	let popSum = 0;
	for (let i = 0; i < count; i++) {
		const center = centers[i];
		if (!center) continue;
		const majorRoads = majorCounts[i] ?? 0;
		const localRoads = localCounts[i] ?? 0;
		const poiCount = poiCounts[i] ?? 0;
		const w = weights[i] ?? 0;
		const cellPop =
			weightSum > 0 ? (population * w) / weightSum : uniformPopulation;
		popSum += cellPop;
		cells[i] = {
			lon: center.lon,
			lat: center.lat,
			majorRoads,
			localRoads,
			pois: poiCount,
			weight: w,
			uniformPopulation,
			population: cellPop,
			hasActivity: majorRoads + localRoads + poiCount > 0,
		};
	}

	// Adjust rounding residual on the heaviest cell so sum(cellPop) === population.
	const residual = population - popSum;
	if (residual !== 0 && cells.length > 0) {
		let maxIdx = 0;
		for (let i = 1; i < cells.length; i++) {
			const cell = cells[i];
			const maxCell = cells[maxIdx];
			if (cell && maxCell && cell.weight > maxCell.weight) maxIdx = i;
		}
		const target = cells[maxIdx];
		if (target) target.population += residual;
	}

	return {
		grid: {
			code,
			name,
			population,
			rows,
			cols,
			cells,
			totalActivity,
			activeCells,
			fallbackUniform,
		},
		box,
	};
}

function getCachedGrids(data: Data): CachedDatasetGrids {
	const wardsKey = (data.wards ?? EMPTY_KEY) as object;
	const roadsKey = (data.roads ?? EMPTY_KEY) as object;
	const poisKey = (data.pois ?? EMPTY_KEY) as object;

	let byRoads = gridCache.get(wardsKey);
	if (!byRoads) {
		byRoads = new WeakMap();
		gridCache.set(wardsKey, byRoads);
	}
	let byPois = byRoads.get(roadsKey);
	if (!byPois) {
		byPois = new WeakMap();
		byRoads.set(roadsKey, byPois);
	}
	const hit = byPois.get(poisKey);
	if (hit) return hit;

	const roadFeatures = data.roads?.features ?? [];
	const poiFeatures = data.pois?.features ?? [];
	const wardFeatures = data.wards?.features ?? [];
	const roadsLoaded = Boolean(data.roads && roadFeatures.length > 0);

	const wards: WardDasymetricGrid[] = [];
	const wardBoxes: BBox[] = [];
	const byWardFeature = new WeakMap<GeoJSON.Feature, WardDasymetricGrid>();

	for (const wf of wardFeatures) {
		const built = buildWardGrid(wf, roadFeatures, poiFeatures, roadsLoaded);
		if (!built) continue;
		wards.push(built.grid);
		wardBoxes.push(built.box);
		byWardFeature.set(wf, built.grid);
	}

	const cached: CachedDatasetGrids = {
		roadsLoaded,
		wards,
		byWardFeature,
		wardBoxes,
	};
	byPois.set(poisKey, cached);
	return cached;
}

/**
 * Returns the cached adaptive interior grid for a single ward feature.
 */
export function getWardDasymetricGrid(
	data: Data,
	wardFeature: GeoJSON.Feature,
): WardDasymetricGrid | null {
	const cached = getCachedGrids(data);
	return cached.byWardFeature.get(wardFeature) ?? null;
}

/**
 * Estimates population inside a circle using a mass-conserving dasymetric grid
 * preview versus an equal-weight uniform grid baseline over the same polygons.
 */
export function estimateDasymetricCirclePopulation(
	data: Data,
	point: Coordinates,
	radiusKm: number,
): DasymetricCircleEstimate {
	const cached = getCachedGrids(data);
	if (!Number.isFinite(radiusKm) || radiusKm <= 0) {
		return {
			formulaVersion: DASYMETRIC_PREVIEW_VERSION,
			uniformProxy: 0,
			dasymetricProxy: 0,
			deltaPeople: 0,
			deltaPct: 0,
			activeCellShare: 0,
			roadsLoaded: cached.roadsLoaded,
			wardBreakdown: [],
		};
	}

	const cosLat = Math.max(0.1, Math.cos((point.lat * Math.PI) / 180));
	const dLat = (radiusKm * 1000) / MERIDIAN_M;
	const dLon = (radiusKm * 1000) / (EQUATOR_M * cosLat);
	const circleBox: BBox = {
		minLon: point.lon - dLon,
		maxLon: point.lon + dLon,
		minLat: point.lat - dLat,
		maxLat: point.lat + dLat,
	};

	let uniformProxy = 0;
	let dasymetricProxy = 0;
	let totalCellsInCircle = 0;
	let totalActiveCellsInCircle = 0;
	const wardBreakdown: WardDasymetricBreakdown[] = [];

	for (let i = 0; i < cached.wards.length; i++) {
		const wardBox = cached.wardBoxes[i];
		const ward = cached.wards[i];
		if (!wardBox || !ward || !boxesOverlap(circleBox, wardBox)) continue;
		let wardUniformPop = 0;
		let wardDasymetricPop = 0;
		let cellsInCircle = 0;
		let activeCellsInCircle = 0;

		for (const cell of ward.cells) {
			if (distanceKm(point, { lon: cell.lon, lat: cell.lat }) <= radiusKm) {
				wardUniformPop += cell.uniformPopulation;
				wardDasymetricPop += cell.population;
				cellsInCircle += 1;
				if (cell.hasActivity) activeCellsInCircle += 1;
			}
		}

		if (cellsInCircle === 0) continue;

		uniformProxy += wardUniformPop;
		dasymetricProxy += wardDasymetricPop;
		totalCellsInCircle += cellsInCircle;
		totalActiveCellsInCircle += activeCellsInCircle;

		wardBreakdown.push({
			code: ward.code,
			name: ward.name,
			wardPopulation: ward.population,
			uniformPop: wardUniformPop,
			dasymetricPop: wardDasymetricPop,
			deltaPeople: wardDasymetricPop - wardUniformPop,
			cellsInCircle,
			totalCells: ward.cells.length,
			activeCellsInCircle,
			fallbackUniform: ward.fallbackUniform,
		});
	}

	const deltaPeople = dasymetricProxy - uniformProxy;
	const deltaPct = uniformProxy > 0 ? (deltaPeople / uniformProxy) * 100 : 0;
	const activeCellShare =
		totalCellsInCircle > 0 ? totalActiveCellsInCircle / totalCellsInCircle : 0;

	return {
		formulaVersion: DASYMETRIC_PREVIEW_VERSION,
		uniformProxy,
		dasymetricProxy,
		deltaPeople,
		deltaPct,
		activeCellShare,
		roadsLoaded: cached.roadsLoaded,
		wardBreakdown,
	};
}
