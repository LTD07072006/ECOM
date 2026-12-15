/**
 * Huế scope statistics (HUE-16) — the figures behind the compact statistics
 * row. Pure module: no React, no DOM, safe to unit test.
 *
 * Three scopes stay separate, and each one is labelled in the UI:
 *
 * - `fileFigures` reads the whole published file, whatever the filters say;
 * - `scopeFigures` reads the layers after filtering, with the whole-file figure
 *   kept beside it as a reference, never added to it;
 * - `viewportFigures` reads what the camera currently covers.
 *
 * Counts are features counted once. A road segment whose `wardMeters` covers two
 * wards appears in both ward totals, but the city total is the number of
 * segments, so no segment is ever counted twice in one figure.
 *
 * Population and area exist only per administrative unit. A viewport therefore
 * carries no population: the layers hold no clipped population, and scaling a
 * ward figure to a camera rectangle would invent one.
 *
 * Sample status is never folded into a total: company points are counted by
 * `sample`, and the rows left out for review are reported beside them.
 */
import type { BBox } from "geojson";
import type { Data } from "./model";
import { pointProperties } from "./points";

import type { WemapMap } from "./wemap-map";
import { featureProperties } from "./workspace-data";

export type StatKey =
	| "population"
	| "units"
	| "area"
	| "density"
	| "roads"
	| "pois"
	| "companies";

/** A figure is measured, measured as nothing in scope, or not available. */
export type StatStatus = "value" | "empty" | "unavailable";

export type StatFigure = {
	key: StatKey;
	status: StatStatus;
	/** The figure itself; null only when the source cannot supply it. */
	value: number | null;
	decimals: number;
	/** Whole published file, when this figure covers a narrower scope. */
	total: number | null;
	/** Units counted here whose source figure is missing. */
	missing: number;
	/** Published rows this count leaves out, e.g. company points under review. */
	excluded: number;
};

/** Longitude/latitude rectangle, WGS84, the same order as GeoJSON. */
export type Bounds = {
	west: number;
	south: number;
	east: number;
	north: number;
};

/** Which scope the primary figures describe. */
export type ScopeKind = "file" | "filter" | "ward";

/**
 * The only map event that recomputes a viewport figure. `mousemove` never does:
 * counting 30,444 bounding boxes on every pointer move would stall the map.
 */
export const viewportEvent = "moveend" as const;

export const statDecimals: Record<StatKey, number> = {
	population: 0,
	units: 0,
	area: 2,
	density: 0,
	roads: 0,
	pois: 0,
	companies: 0,
};

/** Keys each scope shows, in reading order. */
export const fileFigureKeys: readonly StatKey[] = [
	"population",
	"units",
	"roads",
	"pois",
	"companies",
];
export const wardFigureKeys: readonly StatKey[] = [
	"population",
	"area",
	"density",
	"roads",
	"pois",
	"companies",
];
export const viewportFigureKeys: readonly StatKey[] = [
	"roads",
	"pois",
	"companies",
];

function blank(
	key: StatKey,
	status: StatStatus,
	value: number | null,
): StatFigure {
	return {
		key,
		status,
		value,
		decimals: statDecimals[key],
		total: null,
		missing: 0,
		excluded: 0,
	};
}

/**
 * A measured count, or an absence. `zero` decides how a real 0 reads: a road
 * count of 0 inside the camera is a measured zero, while 0 POI or 0 company
 * points in a scope is "nothing recorded here", which is not the same claim.
 */
function countFigure(
	key: StatKey,
	value: number | null,
	zero: StatStatus = "value",
): StatFigure {
	if (value === null || !Number.isFinite(value))
		return blank(key, "unavailable", null);
	if (value === 0 && zero === "empty") return blank(key, "empty", 0);
	return blank(key, "value", value);
}

type Summed = { total: number; present: number; missing: number };

function summed(
	collection: GeoJSON.FeatureCollection | undefined,
	field: "population" | "areaKm2",
): Summed | null {
	if (!collection) return null;
	let total = 0;
	let present = 0;
	let missing = 0;
	for (const feature of collection.features) {
		const value = featureProperties(feature)[field];
		if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
			total += value;
			present += 1;
		} else {
			missing += 1;
		}
	}
	return { total, present, missing };
}

/** Sum of the profile figures in a ward collection, or unavailable. */
function sumFigure(
	key: "population" | "area",
	collection: GeoJSON.FeatureCollection | undefined,
	field: "population" | "areaKm2",
): StatFigure {
	const sums = summed(collection, field);
	if (!sums || !sums.present) {
		const figure = blank(key, "unavailable", null);
		figure.missing = sums?.missing ?? 0;
		return figure;
	}
	const figure = blank(key, "value", sums.total);
	figure.missing = sums.missing;
	return figure;
}

/** Company points split by the published sample flag, review rows kept apart. */
function sampleSplit(collection: GeoJSON.FeatureCollection | undefined): {
	sample: number;
	review: number;
} | null {
	if (!collection) return null;
	let sample = 0;
	let review = 0;
	for (const feature of collection.features) {
		if (pointProperties(feature).sample) sample += 1;
		else review += 1;
	}
	return { sample, review };
}

function companyFigure(
	split: { sample: number; review: number } | null,
): StatFigure {
	if (!split) return blank("companies", "unavailable", null);
	const figure =
		split.sample === 0
			? blank("companies", "empty", 0)
			: blank("companies", "value", split.sample);
	figure.excluded = split.review;
	return figure;
}

/* ------------------------------------------------------------------- file */

/**
 * The whole published file, untouched by filters. POI counts every published
 * place (2,936); the company figure counts sample points (17) and reports the
 * review rows (2) beside it, because a sample is not a register.
 */
export function fileFigures(raw: Data): StatFigure[] {
	return [
		sumFigure("population", raw.wards, "population"),
		countFigure("units", raw.wards?.features.length ?? null, "empty"),
		countFigure("roads", raw.roads?.features.length ?? null),
		countFigure("pois", raw.pois?.features.length ?? null, "empty"),
		companyFigure(sampleSplit(raw.companies)),
	];
}

const narrowedKeys = ["wards", "roads", "pois", "companies"] as const;

/**
 * True when the filtered layers cover less than the published file: fewer or
 * different wards, or fewer roads, places or company points.
 */
export function isNarrowed(raw: Data, data: Data): boolean {
	if (!raw.wards) return false;
	const whole = new Set(
		raw.wards.features.map((feature) => {
			const props = featureProperties(feature);
			return props.code || props.id;
		}),
	);
	const scope = new Set(
		(data.wards?.features ?? []).map((feature) => {
			const props = featureProperties(feature);
			return props.code || props.id;
		}),
	);
	if (scope.size !== whole.size) return true;
	for (const code of scope) if (!whole.has(code)) return true;
	return narrowedKeys.some((key) => {
		if (key === "companies")
			return (
				sampleSplit(raw.companies)?.sample !==
				sampleSplit(data.companies)?.sample
			);
		const before = raw[key]?.features.length ?? 0;
		const after = data[key]?.features.length ?? 0;
		return before !== after;
	});
}

/**
 * Figures for the layers after filtering. The whole-file figure rides along as
 * `total` so the reader can see both, and neither is summed into the other.
 */
export function scopeFigures(raw: Data, data: Data): StatFigure[] {
	const figures = fileFigures(data);
	if (!isNarrowed(raw, data)) return figures;
	const whole = fileFigures(raw);
	return figures.map((figure) => {
		const reference = whole.find((item) => item.key === figure.key);
		if (!reference || reference.value === null) return figure;
		if (reference.value === figure.value) return figure;
		return { ...figure, total: reference.value };
	});
}

/* ------------------------------------------------------------------- ward */

/** Segments and clipped metres per ward code, built once per road collection. */
const wardRoads = new WeakMap<
	GeoJSON.FeatureCollection,
	Map<string, { segments: number; metres: number }>
>();

/**
 * Road segments touching each ward, read from `wardMeters`. A segment crossing
 * two wards counts once in each, with the metres that fall inside each; a city
 * total uses the number of segments, so nothing is counted twice. Returns null
 * when the layer is absent or carries no clipped lengths — unknown, not zero.
 */
export function wardRoadTotals(
	roads: GeoJSON.FeatureCollection | undefined,
): Map<string, { segments: number; metres: number }> | null {
	if (!roads) return null;
	const cached = wardRoads.get(roads);
	if (cached) return cached;
	const totals = new Map<string, { segments: number; metres: number }>();
	let carriesClipping = false;
	for (const feature of roads.features) {
		const wardMeters: unknown = feature.properties?.wardMeters;
		if (!wardMeters || typeof wardMeters !== "object") continue;
		for (const [code, metres] of Object.entries(wardMeters)) {
			if (
				typeof metres !== "number" ||
				!Number.isFinite(metres) ||
				metres <= 0 ||
				!/^\d{5}$/.test(code)
			)
				continue;
			carriesClipping = true;
			const entry = totals.get(code) ?? { segments: 0, metres: 0 };
			entry.segments += 1;
			entry.metres += metres;
			totals.set(code, entry);
		}
	}
	if (!carriesClipping) return null;
	wardRoads.set(roads, totals);
	return totals;
}

function codeOf(feature: GeoJSON.Feature): string {
	const props = featureProperties(feature);
	return props.code || props.id;
}

function countByWard(
	collection: GeoJSON.FeatureCollection | undefined,
	code: string,
	sampleOnly: boolean,
): number | null {
	if (!collection) return null;
	let count = 0;
	for (const feature of collection.features) {
		if (featureProperties(feature).ward !== code) continue;
		if (sampleOnly && !pointProperties(feature).sample) continue;
		count += 1;
	}
	return count;
}

function reviewByWard(
	collection: GeoJSON.FeatureCollection | undefined,
	code: string,
): number {
	if (!collection) return 0;
	let count = 0;
	for (const feature of collection.features) {
		if (featureProperties(feature).ward !== code) continue;
		if (!pointProperties(feature).sample) count += 1;
	}
	return count;
}

/**
 * Figures for one selected ward, from the published profile rather than the
 * filtered layers: population, area and density are the unit's own record, and
 * the map filter must not rewrite them.
 */
export function wardFigures(raw: Data, ward: GeoJSON.Feature): StatFigure[] {
	const code = codeOf(ward);
	const published =
		raw.wards?.features.find((feature) => codeOf(feature) === code) ?? ward;
	const props = featureProperties(published);
	const population =
		typeof props.population === "number" && Number.isFinite(props.population)
			? props.population
			: null;
	const area =
		typeof props.areaKm2 === "number" &&
		Number.isFinite(props.areaKm2) &&
		props.areaKm2 >= 0
			? props.areaKm2
			: null;
	// A zero or missing denominator is "no data", never Infinity (EC-30).
	const density =
		population !== null && area !== null && area > 0 ? population / area : null;

	const roads = wardRoadTotals(raw.roads)?.get(code) ?? null;
	const companies = countByWard(raw.companies, code, true);
	const companyFigureForWard =
		companies === null
			? blank("companies", "unavailable", null)
			: companies === 0
				? blank("companies", "empty", 0)
				: blank("companies", "value", companies);
	companyFigureForWard.excluded = reviewByWard(raw.companies, code);

	return [
		population === null
			? blank("population", "unavailable", null)
			: blank("population", "value", population),
		area === null
			? blank("area", "unavailable", null)
			: blank("area", "value", area),
		density === null
			? blank("density", "unavailable", null)
			: blank("density", "value", density),
		countFigure("roads", roads?.segments ?? null),
		countFigure("pois", countByWard(raw.pois, code, false), "empty"),
		companyFigureForWard,
	];
}

/* --------------------------------------------------------------- viewport */

const featureBoxes = new WeakMap<GeoJSON.Feature, BBox | null>();

type Box = [number, number, number, number];

function extend(value: unknown, box: Box): void {
	if (!Array.isArray(value)) return;
	if (typeof value[0] === "number" && typeof value[1] === "number") {
		const lon = value[0];
		const lat = value[1];
		if (!Number.isFinite(lon) || !Number.isFinite(lat)) return;
		if (lon < box[0]) box[0] = lon;
		if (lat < box[1]) box[1] = lat;
		if (lon > box[2]) box[2] = lon;
		if (lat > box[3]) box[3] = lat;
		return;
	}
	for (const item of value) extend(item, box);
}

/** Cached bounding box of a feature, in GeoJSON lon/lat order. */
export function featureBounds(feature: GeoJSON.Feature): BBox | null {
	const cached = featureBoxes.get(feature);
	if (cached !== undefined) return cached;
	const geometry = feature.geometry;
	const box: Box = [
		Number.POSITIVE_INFINITY,
		Number.POSITIVE_INFINITY,
		Number.NEGATIVE_INFINITY,
		Number.NEGATIVE_INFINITY,
	];
	if (geometry && "coordinates" in geometry)
		extend((geometry as { coordinates: unknown }).coordinates, box);
	else if (geometry?.type === "GeometryCollection")
		for (const child of geometry.geometries)
			if ("coordinates" in child)
				extend((child as { coordinates: unknown }).coordinates, box);
	const result = box[0] <= box[2] && box[1] <= box[3] ? box : null;
	featureBoxes.set(feature, result);
	return result;
}

/**
 * Whether a feature's bounding box meets the camera rectangle. Each feature is
 * tested once, so a segment crossing the viewport edge counts once; a segment
 * that spans the viewport without a vertex inside still counts, which is why
 * the UI calls this "touching the view" rather than "inside the view".
 */
export function touchesBounds(
	feature: GeoJSON.Feature,
	bounds: Bounds,
): boolean {
	const box = featureBounds(feature);
	if (!box) return false;
	return (
		box[0] <= bounds.east &&
		box[2] >= bounds.west &&
		box[1] <= bounds.north &&
		box[3] >= bounds.south
	);
}

function countInBounds(
	collection: GeoJSON.FeatureCollection | undefined,
	bounds: Bounds | null,
	sampleOnly: boolean,
): { count: number; excluded: number } | null {
	if (!collection || !bounds) return null;
	let count = 0;
	let excluded = 0;
	for (const feature of collection.features) {
		if (!touchesBounds(feature, bounds)) continue;
		if (sampleOnly && !pointProperties(feature).sample) excluded += 1;
		else count += 1;
	}
	return { count, excluded };
}

/** What the camera covers, from the filtered layers. Null bounds = no map yet. */
export function viewportFigures(
	data: Data,
	bounds: Bounds | null,
): StatFigure[] {
	const roads = countInBounds(data.roads, bounds, false);
	const pois = countInBounds(data.pois, bounds, false);
	const companies = countInBounds(data.companies, bounds, true);
	const company =
		companies === null
			? blank("companies", "unavailable", null)
			: companies.count === 0
				? blank("companies", "empty", 0)
				: blank("companies", "value", companies.count);
	if (companies) company.excluded = companies.excluded;
	return [
		countFigure("roads", roads?.count ?? null),
		countFigure("pois", pois?.count ?? null, "empty"),
		company,
	];
}

/** The camera rectangle, in GeoJSON lon/lat order, or null before the map draws. */
export function boundsFromMap(map: WemapMap | null): Bounds | null {
	const bounds = map?.getBounds();
	if (!bounds || typeof bounds.getWest !== "function") return null;
	const west = bounds.getWest();
	const south = bounds.getSouth();
	const east = bounds.getEast();
	const north = bounds.getNorth();
	const values = [west, south, east, north];
	if (!values.every((value) => Number.isFinite(value))) return null;
	// shortcut: the study area never crosses the antimeridian; revisit if a
	// second dataset outside Huế is added to this workspace.
	if (west > east || south > north) return null;
	return { west, south, east, north };
}
