/**
 * HUE-21/HUE-22 — site score for a business pin and market gaps per ward.
 * Pure module: no React, no DOM, no revenue model, safe to unit test.
 *
 * A pin is compared with one reference point per covered ward (the recorded POI
 * nearest that ward's mean POI position), scored on the same radius. A
 * percentile therefore reads "against the covered wards of this snapshot",
 * never as an absolute market claim, and every readout carries its sample size.
 *
 * Competition is the inverse of the recorded sector count: a ward whose point
 * coverage is missing is excluded from the reference, never scored as the
 * weakest competition.
 */

import { insideTerritory, majorRoadKinds, ringContains } from "./competition";
import type { Data } from "./model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	poiGroup,
	pointProperties,
} from "./points";
import {
	EQUATOR_M,
	MERIDIAN_M,
	pointToRoadMetres,
	roadProperties,
} from "./roads";
import { precomputedSamples, type RoadBoxes, roadBoxes } from "./site-index";
import type { ReferenceSample } from "./site-index";
import { wardMissingColor, wardTint } from "./wards";
import { featureProperties } from "./workspace-data";

/* ------------------------------------------------------------------ sectors */

export type Sector = "food" | "shopping" | "lodging";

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
function inSector(kind: string, sector: Sector) {
	return (
		poiGroup(kind) === sector && (sector !== "shopping" || !services.has(kind))
	);
}
export type SitePin = { lon: number; lat: number; name: string };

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

/**
 * Below this many covered wards the percentile scale carries no information, so
 * the pin is reported as sparse instead of scored.
 */
export const minReferenceSamples = 5;

/* --------------------------------------------------------------- geometry */

type Box = [number, number, number, number];

/** About 2 km per cell, so a 0.25–2 km circle touches a handful of cells. */
const cellDeg = 0.02;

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

/**
 * Recorded points inside the circle, on the exact great-circle distance. The two
 * point layers together hold under 4,000 features, which makes reading every
 * one of them cheaper than keeping an index — and nothing to build on a click.
 */
function pointsInRadius(
	collection: GeoJSON.FeatureCollection | undefined,
	point: Coordinates,
	radiusKm: number,
): GeoJSON.Feature[] {
	if (!collection) return [];
	const found: GeoJSON.Feature[] = [];
	for (const feature of collection.features) {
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
 * layer is absent or holds no road that close. Both tolerances are real: the
 * box index only skips roads that cannot be inside the circle, and every
 * candidate is measured exactly, so a coincident pair of points reads the same
 * street and a point exactly on a centre line reads zero metres.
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
		// Equal distances fall back to the published id, so the same place always
		// names the same street.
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

type WardCell = {
	code: string;
	name: string;
	population: number | null;
	areaKm2: number | null;
	polygons: [number, number][][][];
	box: Box | null;
};

const wardCache = new WeakMap<GeoJSON.FeatureCollection, WardCell[]>();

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
		const polygons = polygonsOf(geometry);
		cells.push({
			code,
			name: props.name,
			population: props.population ?? null,
			areaKm2: props.areaKm2 ?? null,
			polygons,
			box: boxOfGeometry(geometry),
		});
	}
	wardCache.set(collection, cells);
	return cells;
}

function polygonsOf(
	geometry: GeoJSON.Geometry | null | undefined,
): [number, number][][][] {
	if (geometry?.type === "Polygon") {
		return [geometry.coordinates as [number, number][][]];
	}
	if (geometry?.type === "MultiPolygon") {
		return geometry.coordinates as [number, number][][][];
	}
	return [];
}

function polygonHolds(
	polygon: [number, number][][],
	point: Coordinates,
): boolean {
	const [outer, ...holes] = polygon;
	if (!outer?.length) return false;
	if (!ringContains(outer, point)) return false;
	return !holes.some((hole) => ringContains(hole, point));
}

/**
 * The ward whose polygon holds the pin. Because the 40 published wards tile the
 * city, "in no ward" is also the out-of-city answer, so no separate city test is
 * needed.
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

/* ----------------------------------------------------------------- pillars */

type BusinessSample = {
	/** Combined sample count, not legal entities. */
	companies: number | null;
	companyPoints: number | null;
	establishments: number | null;
};

type Raw = BusinessSample & {
	ward: string;
	density: number | null;
	proxy: number | null;
	competitors: number;
	main: number;
	local: number;
	demand: number | null;
	competition: number;
	access: number;
	sampleSize: number;
};

function densityOf(ward: WardCell): number | null {
	const { population, areaKm2 } = ward;
	if (population === null || areaKm2 === null) return null;
	if (!Number.isFinite(population) || !Number.isFinite(areaKm2)) return null;
	// A zero or negative profile area is "no data", never Infinity (EC-30).
	if (areaKm2 <= 0) return null;
	return population / areaKm2;
}

/**
 * Demand = centre-ward profile density × πr² + sampled sites in the circle
 * (OSM company points + Overture establishments; no review points). `proxy` is the density term alone, so the two can be
 * read apart. Competition is the recorded sector count, inverted downstream.
 */
function rawPillars(
	data: Data,
	ward: WardCell,
	point: Coordinates,
	sector: Sector,
	radiusKm: number,
): Raw {
	const density = densityOf(ward);
	const area = Math.PI * radiusKm * radiusKm;
	const proxy = density === null ? null : density * area;

	const pois = pointsInRadius(data.pois, point, radiusKm);
	let competitors = 0;
	for (const feature of pois) {
		if (inSector(pointProperties(feature).kind, sector)) competitors += 1;
	}

	let companyPoints = 0;
	let establishments = 0;
	if (data.companies) {
		for (const feature of pointsInRadius(data.companies, point, radiusKm)) {
			const props = feature.properties;
			if (props?.sample === false) continue;
			if (props?.siteType === "overture-place") establishments += 1;
			else companyPoints += 1;
		}
	}

	const companies = data.companies ? companyPoints + establishments : null;
	let main = 0;
	let local = 0;
	for (const feature of roadsInRadius(data, point, radiusKm)) {
		const props = roadProperties(feature);
		if (majorRoadKinds.includes(props.kind)) main += 1;
		else if (props.alley || props.kind === "residential") local += 1;
	}

	return {
		ward: ward.code,
		density,
		proxy,
		companies,
		companyPoints: data.companies ? companyPoints : null,
		establishments: data.companies ? establishments : null,
		competitors,
		main,
		local,
		demand: proxy === null ? null : proxy + (companies ?? 0),
		competition: competitors,
		access: main + local,
		sampleSize: pois.length,
	};
}

/* --------------------------------------------------------------- reference */

/** One reference ward: a recorded point scored at this sector and radius. */
type Sample = ReferenceSample;

const sampleCache = new WeakMap<Data, Map<string, Sample[]>>();

function positionsByWard(data: Data): Map<string, Coordinates[]> {
	const positions = new Map<string, Coordinates[]>();
	for (const feature of data.pois?.features ?? []) {
		const ward = pointProperties(feature).ward;
		const coordinates = coordinatesOf(feature);
		if (!ward || !coordinates) continue;
		const list = positions.get(ward);
		if (list) list.push(coordinates);
		else positions.set(ward, [coordinates]);
	}
	return positions;
}

/**
 * One reference point per ward that has coverage: the recorded POI nearest the
 * ward's mean POI position, scored at the same radius. A ward without a recorded
 * POI, without a road in the circle, without a profile density, or whose sample
 * falls outside its own polygon is left out rather than scored as zero.
 *
 * The checked-in reference set was generated from this function, so it is also
 * the definition the fast path is measured against.
 */
export function liveReferenceSamples(
	data: Data,
	sector: Sector,
	radiusKm: number,
): Sample[] {
	const samples: Sample[] = [];
	const cells = wardCells(data.wards);
	if (data.pois && data.roads && cells.length) {
		const positions = positionsByWard(data);
		for (const cell of cells) {
			const list = positions.get(cell.code);
			if (!list?.length) continue;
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
				const metres = distanceKm(mean, entry);
				if (metres < shortest) {
					shortest = metres;
					nearest = entry;
				}
			}
			if (!cell.polygons.some((polygon) => polygonHolds(polygon, nearest)))
				continue;
			const raw = rawPillars(data, cell, nearest, sector, radiusKm);
			if (raw.demand === null || raw.sampleSize === 0) continue;
			if (raw.main + raw.local === 0) continue;
			samples.push({
				ward: cell.code,
				demand: raw.demand,
				competition: raw.competition,
				access: raw.access,
			});
		}
	}
	return samples;
}

/**
 * The reference set for this read: the checked-in one when the layers on the page
 * are the files it was generated from, and the direct read otherwise. A filtered
 * or rebuilt collection therefore still scores, only slower.
 */
function referenceSamples(
	data: Data,
	sector: Sector,
	radiusKm: number,
): readonly Sample[] {
	const fast = precomputedSamples(data, sector, radiusKm);
	if (fast) return fast;
	const cached = sampleCache.get(data);
	const key = `${sector}|${radiusKm}`;
	const fromCache = cached?.get(key);
	if (fromCache) return fromCache;

	const samples = liveReferenceSamples(data, sector, radiusKm);
	if (cached) cached.set(key, samples);
	else sampleCache.set(data, new Map([[key, samples]]));
	return samples;
}

/** Midrank percentile, so tied reference values share one rank. */
function percentile(values: number[], value: number): number {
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

/* ------------------------------------------------------------------ result */

export type SiteResult = BusinessSample & {
	pin: SitePin;
	ward: string;
	proxy: number | null;
	competitors: number | null;
	main: number | null;
	local: number | null;
	percentiles: Pillars | null;
	score: number | null;
	reason: "missing" | "outside" | "sparse" | "radius" | "weights" | null;
	referenceSize: number;
	sampleSize: number;
};

function blank(pin: SitePin, reason: SiteResult["reason"]): SiteResult {
	return {
		pin,
		ward: "",
		proxy: null,
		companies: null,
		companyPoints: null,
		establishments: null,
		competitors: null,
		main: null,
		local: null,
		percentiles: null,
		score: null,
		reason,
		sampleSize: 0,
		referenceSize: 0,
	};
}

function finitePin(pin: SitePin): boolean {
	return (
		Number.isFinite(pin.lon) &&
		Number.isFinite(pin.lat) &&
		Math.abs(pin.lat) <= 90 &&
		Math.abs(pin.lon) <= 180
	);
}

function scoreOne(
	data: Data,
	pin: SitePin,
	sector: Sector,
	radiusKm: number,
	weights: Pillars,
): SiteResult {
	if (!finitePin(pin)) return blank(pin, "missing");
	if (!data.wards || !data.pois || !data.roads) return blank(pin, "missing");

	const point: Coordinates = { lon: pin.lon, lat: pin.lat };
	// The published wards tile the city, so a pin in no ward is also outside it.
	if (insideTerritory(data, point) === false) return blank(pin, "outside");
	const ward = wardAt(wardCells(data.wards), point);
	if (!ward) return blank(pin, "outside");

	const raw = rawPillars(data, ward, point, sector, radiusKm);
	const result: SiteResult = {
		pin,
		ward: raw.ward,
		proxy: raw.proxy === null ? null : round(raw.proxy, 2),
		companies: raw.companies,
		companyPoints: raw.companyPoints,
		establishments: raw.establishments,
		competitors: raw.competitors,
		main: raw.main,
		local: raw.local,
		percentiles: null,
		score: null,
		reason: null,
		sampleSize: raw.sampleSize,
		referenceSize: 0,
	};

	// No recorded POI in the circle is missing coverage, not weak competition.
	if (raw.sampleSize === 0) return { ...result, reason: "sparse" };
	// A ward with no profile density cannot carry the demand pillar.
	if (raw.demand === null || raw.companies === null || !data.city)
		return { ...result, reason: "missing" };
	if (!raw.main && !raw.local) return { ...result, reason: "sparse" };

	const samples = referenceSamples(data, sector, radiusKm);
	result.referenceSize = samples.length;
	if (!samples.some((sample) => sample.ward === ward.code))
		return { ...result, reason: "sparse" };
	if (samples.length < minReferenceSamples)
		return { ...result, reason: "sparse" };

	const percentiles: Pillars = {
		demand: round(
			percentile(
				samples.map((sample) => sample.demand),
				raw.demand,
			),
			2,
		),
		// Fewer recorded competitors ranks higher.
		competition: round(
			percentile(
				samples.map((sample) => -sample.competition),
				-raw.competition,
			),
			2,
		),
		access: round(
			percentile(
				samples.map((sample) => sample.access),
				raw.access,
			),
			2,
		),
	};
	return {
		...result,
		percentiles,
		score: round(
			(percentiles.demand * weights.demand +
				percentiles.competition * weights.competition +
				percentiles.access * weights.access) /
				100,
			2,
		),
	};
}

/** One result per pin, in the pin order it was given. */
export function scoreSites(
	data: Data,
	pins: SitePin[],
	sector: Sector,
	radiusKm: number,
	weights: Pillars = siteWeights[sector],
): SiteResult[] {
	if (![0.5, 1, 2].includes(radiusKm))
		return pins.map((pin) => blank(pin, "radius"));
	if (
		!Object.values(weights).every((v) => Number.isInteger(v) && v >= 0) ||
		weights.demand + weights.competition + weights.access !== 100
	)
		return pins.map((pin) => blank(pin, "weights"));
	return pins.map((pin) => scoreOne(data, pin, sector, radiusKm, weights));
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
 * Residents per recorded sector POI for every published ward (HUE-21 gap view).
 *
 * `missing` is absent coverage — no POI layer, no point at all in the ward, or no
 * profile population — and is never drawn as an empty market. `zero` is a ward
 * with other points but none in this sector, which is a recorded zero, not proof
 * that the sector is absent on the ground.
 */
export function marketGaps(data: Data, sector: Sector): GapRow[] {
	const cells = wardCells(data.wards);
	const totals = new Map<string, number>();
	const counts = new Map<string, number>();
	for (const feature of data.pois?.features ?? []) {
		const { ward, kind } = pointProperties(feature);
		if (!ward) continue;
		totals.set(ward, (totals.get(ward) ?? 0) + 1);
		if (inSector(kind, sector)) counts.set(ward, (counts.get(ward) ?? 0) + 1);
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
