/**
 * HUE-18 — radius and survey-area analysis.
 * Pure module: no React, no DOM, no network, safe to unit test.
 *
 * Units. Every length is a geodesic length in kilometres (haversine, mean Earth
 * radius 6371 km). A shape boundary is that circle or ring approximated on the
 * local equirectangular plane, so a road is measured only over the part of it
 * that lies inside the shape — the module never reports an uncropped length.
 *
 * Population. A shape carries no population figure at all: ward population is
 * not interpolated, summed or apportioned to a circle or a drawn area.
 */
import type { Locale } from "../../lib/i18n/locale";
import { formatArea, formatDistance, radiusCircle } from "./map-tools";
import type { Data } from "./model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	type GroupCount,
	poiGroup,
	poiGroups,
	radiusOptions,
} from "./points";

/* --------------------------------------------------------------- contract */

/** Radius presets the analysis offers, in kilometres (HUE-18: 250 m … 5 km). */
export const surveyRadii: readonly number[] = radiusOptions;
export const minSurveyRadiusKm = 0.05;
export const maxSurveyRadiusKm = 50;
/** Two centres is the comparison the analysis screen supports. */
export const maxSurveyCenters = 2;
/** A drawn area with more vertices than this is refused instead of measured. */
export const maxPolygonPoints = 200;
/**
 * Segments one analysis may cost, so a slow device still answers. The published
 * Huế roads layer holds 311,386 segments (03/12/2026 snapshot), so a full pass
 * fits with headroom; a larger layer stops and reports a partial length.
 */
export const maxRoadSegments = 400_000;
export const surveyPageSize = 10;

/* ---------------------------------------------------------------- polygons */

export type PolygonProblem =
	| "too-few-points"
	| "too-many-points"
	| "duplicate-points"
	| "zero-area"
	| "self-intersection";

export type PolygonValidation =
	| { valid: true }
	| { valid: false; problem: PolygonProblem };

const comparePoints = (a: Coordinates, b: Coordinates): boolean =>
	Math.abs(a.lon - b.lon) < 1e-9 && Math.abs(a.lat - b.lat) < 1e-9;

/** Drops non-finite points, repeated neighbours and a repeated closing point. */
export function cleanRing(points: readonly Coordinates[]): Coordinates[] {
	const ring: Coordinates[] = [];
	for (const point of points) {
		if (
			!Number.isFinite(point.lon) ||
			!Number.isFinite(point.lat) ||
			Math.abs(point.lon) > 180 ||
			Math.abs(point.lat) > 90
		)
			continue;
		const last = ring.at(-1);
		if (last && comparePoints(last, point)) continue;
		ring.push({ lon: point.lon, lat: point.lat });
	}
	if (ring.length > 1 && comparePoints(ring[0], ring[ring.length - 1]))
		ring.pop();
	return ring;
}

type Position = [number, number];
const toPosition = (point: Coordinates): Position => [point.lon, point.lat];

function orientation(a: Position, b: Position, c: Position): number {
	const value = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
	if (value > 1e-15) return 1;
	if (value < -1e-15) return -1;
	return 0;
}

/** Two edges cross in their interiors; shared endpoints and overlaps do not. */
function edgesCross(
	a: Position,
	b: Position,
	c: Position,
	d: Position,
): boolean {
	return (
		orientation(a, b, c) * orientation(a, b, d) < 0 &&
		orientation(c, d, a) * orientation(c, d, b) < 0
	);
}

/** A ring drawn on the map, or a polygon whose interior folds over itself. */
export function validatePolygon(
	points: readonly Coordinates[],
): PolygonValidation {
	const ring = cleanRing(points);
	if (points.length > maxPolygonPoints || ring.length > maxPolygonPoints)
		return { valid: false, problem: "too-many-points" };
	if (ring.length < 3) return { valid: false, problem: "too-few-points" };
	// Two vertices at the same place make a ring that cannot be measured.
	const distinct = new Set(ring.map((point) => `${point.lon},${point.lat}`));
	if (distinct.size < 3) return { valid: false, problem: "duplicate-points" };
	for (let i = 0; i < ring.length; i += 1) {
		const a = toPosition(ring[i]);
		const b = toPosition(ring[(i + 1) % ring.length]);
		for (let j = i + 1; j < ring.length; j += 1) {
			// Adjacent edges share an endpoint by design.
			if (j === i || (j + 1) % ring.length === i) continue;
			const c = toPosition(ring[j]);
			const d = toPosition(ring[(j + 1) % ring.length]);
			if (edgesCross(a, b, c, d))
				return { valid: false, problem: "self-intersection" };
		}
	}
	// A ring that folds, or one whose edges only retrace a line, cannot be measured.
	if (ringAreaKm2(ring) <= 1e-9) return { valid: false, problem: "zero-area" };
	return { valid: true };
}

/** Planar ring area in km² at the ring's mean latitude. */
function ringAreaKm2(ring: readonly Coordinates[]): number {
	if (ring.length < 3) return 0;
	const meanLat = ring.reduce((sum, point) => sum + point.lat, 0) / ring.length;
	const lonKm = kmPerDegree * Math.cos((meanLat * Math.PI) / 180);
	const latKm = kmPerDegree;
	let twice = 0;
	for (let index = 0; index < ring.length; index += 1) {
		const current = ring[index];
		const next = ring[(index + 1) % ring.length];
		twice +=
			current.lon * lonKm * (next.lat * latKm) -
			next.lon * lonKm * (current.lat * latKm);
	}
	return Math.abs(twice) / 2;
}

/* ------------------------------------------------------------- point tests */

/** Ray casting on a closed ring, counting a point on the edge as inside. */
export function pointInRing(
	point: Coordinates,
	ring: readonly Coordinates[],
): boolean {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
		const a = ring[j];
		const b = ring[i];
		if (pointOnEdge(point, a, b)) return true;
		if (
			a.lat > point.lat !== b.lat > point.lat &&
			point.lon <
				((b.lon - a.lon) * (point.lat - a.lat)) / (b.lat - a.lat) + a.lon
		)
			inside = !inside;
	}
	return inside;
}

function pointOnEdge(
	point: Coordinates,
	a: Coordinates,
	b: Coordinates,
): boolean {
	const cross =
		(b.lon - a.lon) * (point.lat - a.lat) -
		(b.lat - a.lat) * (point.lon - a.lon);
	if (Math.abs(cross) > 1e-12) return false;
	return (
		point.lon >= Math.min(a.lon, b.lon) - 1e-12 &&
		point.lon <= Math.max(a.lon, b.lon) + 1e-12 &&
		point.lat >= Math.min(a.lat, b.lat) - 1e-12 &&
		point.lat <= Math.max(a.lat, b.lat) + 1e-12
	);
}

/** Inside the outer ring and not inside any hole; a hole edge is excluded. */
export function pointInPolygon(
	point: Coordinates,
	outer: readonly Coordinates[],
	holes: readonly (readonly Coordinates[])[] = [],
): boolean {
	if (!pointInRing(point, outer)) return false;
	for (const hole of holes) if (pointInRing(point, hole)) return false;
	return true;
}

/* ------------------------------------------------------------------ shapes */

export type SurveyCircle = {
	kind: "circle";
	/** Position in the analysis, used as the shape label. */
	index: number;
	center: Coordinates;
	radiusKm: number;
	areaKm2: number;
};

export type SurveyArea = {
	kind: "polygon";
	index: number;
	/** Closed, cleaned ring in GeoJSON order. */
	ring: Coordinates[];
	areaKm2: number;
};

export type SurveyShape = SurveyCircle | SurveyArea;

/**
 * One boundary rule for every shape: a point on the edge is inside. The
 * tolerance keeps that true when a computed distance lands one rounding step
 * above the radius, so a shared edge never drops a point.
 */
const boundaryToleranceKm = 1e-9;

function clampRadius(radiusKm: number): number | null {
	if (!Number.isFinite(radiusKm)) return null;
	if (radiusKm < minSurveyRadiusKm || radiusKm > maxSurveyRadiusKm) return null;
	return radiusKm;
}

/**
 * The circles the analysis measures: valid centres only, first two, one radius.
 * `<= radiusKm` is the one boundary rule, so a point exactly on the edge is
 * inside and a later shape test for the same point does not add it again.
 */
export function surveyCircles(
	centers: readonly Coordinates[],
	radiusKm: number,
): SurveyCircle[] {
	const radius = clampRadius(radiusKm);
	if (radius === null) return [];
	return centers
		.filter(
			(center) =>
				Number.isFinite(center.lon) &&
				Number.isFinite(center.lat) &&
				Math.abs(center.lon) <= 180 &&
				Math.abs(center.lat) <= 90,
		)
		.slice(0, maxSurveyCenters)
		.map((center, index) => ({
			kind: "circle" as const,
			index,
			center: { lon: center.lon, lat: center.lat },
			radiusKm: radius,
			areaKm2: Math.PI * radius * radius,
		}));
}

export function pointInShape(shape: SurveyShape, point: Coordinates): boolean {
	if (shape.kind === "circle")
		return (
			distanceKm(shape.center, point) <= shape.radiusKm + boundaryToleranceKm
		);
	return pointInRing(point, shape.ring);
}

/* ------------------------------------------------------ geodesic clipping */

/** Mean Earth radius (IUGG); the unit for every length here. */
const earthRadiusKm = 6371;
/** One degree on the same sphere the geodesic length uses, so clip and length agree. */
const kmPerDegree = (earthRadiusKm * Math.PI) / 180;
const kmPerLatDegree = kmPerDegree;
const kmPerLonDegree = kmPerDegree;

function segmentKm(a: Position, b: Position): number {
	const rad = Math.PI / 180;
	const phi1 = a[1] * rad;
	const phi2 = b[1] * rad;
	const dPhi = phi2 - phi1;
	const dLambda = (b[0] - a[0]) * rad;
	const h =
		Math.sin(dPhi / 2) ** 2 +
		Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
	return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Geodesic kilometres of one segment inside a circle. The segment is solved
 * against the circle on the local plane; the surviving fraction multiplies the
 * segment's own great-circle length, so the unit stays kilometres of road.
 */
export function segmentKmInCircle(
	a: Position,
	b: Position,
	center: Coordinates,
	radiusKm: number,
): number {
	const length = segmentKm(a, b);
	if (!(length > 0)) return 0;
	const cosLat = Math.cos((center.lat * Math.PI) / 180);
	const ax = (a[0] - center.lon) * kmPerLonDegree * cosLat;
	const ay = (a[1] - center.lat) * kmPerLatDegree;
	const dx = (b[0] - a[0]) * kmPerLonDegree * cosLat;
	const dy = (b[1] - a[1]) * kmPerLatDegree;
	const qa = dx * dx + dy * dy;
	if (qa <= 0) return 0;
	const qb = 2 * (ax * dx + ay * dy);
	const qc = ax * ax + ay * ay - radiusKm * radiusKm;
	const disc = qb * qb - 4 * qa * qc;
	let lo = 0;
	let hi = 1;
	if (disc > 0) {
		const root = Math.sqrt(disc);
		const t0 = (-qb - root) / (2 * qa);
		const t1 = (-qb + root) / (2 * qa);
		lo = Math.max(0, Math.min(t0, t1));
		hi = Math.min(1, Math.max(t0, t1));
		if (hi <= lo) return 0;
	} else if (qc > 0) {
		// No crossing and the start is outside: the whole segment is outside.
		return 0;
	}
	return (hi - lo) * length;
}

/** Parameter where segment `p→q` meets edge `a→b`, or null when they miss. */
function intersectionT(
	p: Position,
	q: Position,
	a: Position,
	b: Position,
): number | null {
	const rx = q[0] - p[0];
	const ry = q[1] - p[1];
	const sx = b[0] - a[0];
	const sy = b[1] - a[1];
	const denom = rx * sy - ry * sx;
	if (Math.abs(denom) < 1e-15) return null;
	const t = ((a[0] - p[0]) * sy - (a[1] - p[1]) * sx) / denom;
	const u = ((a[0] - p[0]) * ry - (a[1] - p[1]) * rx) / denom;
	if (t < 0 || t > 1 || u < 0 || u > 1) return null;
	return t;
}

/**
 * Geodesic kilometres of one segment inside a ring. Every edge crossing splits
 * the segment; each piece is kept only when its midpoint is inside, which is
 * what makes concavities and holes measure correctly.
 */
export function segmentKmInRing(
	a: Position,
	b: Position,
	ring: readonly Coordinates[],
): number {
	const length = segmentKm(a, b);
	if (!(length > 0) || ring.length < 3) return 0;
	const cuts: number[] = [0, 1];
	for (let index = 0; index < ring.length; index += 1) {
		const edgeA = toPosition(ring[index]);
		const edgeB = toPosition(ring[(index + 1) % ring.length]);
		const t = intersectionT(a, b, edgeA, edgeB);
		if (t !== null) cuts.push(t);
	}
	cuts.sort((left, right) => left - right);
	let km = 0;
	for (let index = 1; index < cuts.length; index += 1) {
		const from = cuts[index - 1];
		const to = cuts[index];
		if (to - from <= 1e-12) continue;
		const middle = (from + to) / 2;
		const point = {
			lon: a[0] + (b[0] - a[0]) * middle,
			lat: a[1] + (b[1] - a[1]) * middle,
		};
		if (pointInRing(point, ring)) km += (to - from) * length;
	}
	return km;
}

export function segmentKmInShape(
	a: Position,
	b: Position,
	shape: SurveyShape,
): number {
	return shape.kind === "circle"
		? segmentKmInCircle(a, b, shape.center, shape.radiusKm)
		: segmentKmInRing(a, b, shape.ring);
}

/* -------------------------------------------------------------- road pass */

type BBox = [number, number, number, number];

function segmentBBox(a: Position, b: Position): BBox {
	return [
		Math.min(a[0], b[0]),
		Math.min(a[1], b[1]),
		Math.max(a[0], b[0]),
		Math.max(a[1], b[1]),
	];
}

export function shapeBBox(shape: SurveyShape): BBox {
	if (shape.kind === "circle") {
		const cosLat = Math.max(
			0.01,
			Math.abs(Math.cos((shape.center.lat * Math.PI) / 180)),
		);
		const dLat = shape.radiusKm / kmPerLatDegree;
		const dLon = shape.radiusKm / (kmPerLonDegree * cosLat);
		return [
			shape.center.lon - dLon,
			shape.center.lat - dLat,
			shape.center.lon + dLon,
			shape.center.lat + dLat,
		];
	}
	const box: BBox = [
		Number.POSITIVE_INFINITY,
		Number.POSITIVE_INFINITY,
		Number.NEGATIVE_INFINITY,
		Number.NEGATIVE_INFINITY,
	];
	for (const point of shape.ring) {
		box[0] = Math.min(box[0], point.lon);
		box[1] = Math.min(box[1], point.lat);
		box[2] = Math.max(box[2], point.lon);
		box[3] = Math.max(box[3], point.lat);
	}
	return box;
}

function boxesHit(first: BBox, second: BBox): boolean {
	return !(
		second[2] < first[0] ||
		second[0] > first[2] ||
		second[3] < first[1] ||
		second[1] > first[3]
	);
}

function positions(value: unknown): Position[] {
	if (!Array.isArray(value)) return [];
	const points: Position[] = [];
	for (const entry of value) {
		if (
			Array.isArray(entry) &&
			entry.length >= 2 &&
			typeof entry[0] === "number" &&
			typeof entry[1] === "number" &&
			Number.isFinite(entry[0]) &&
			Number.isFinite(entry[1])
		)
			points.push([entry[0], entry[1]]);
	}
	return points;
}

function roadChains(
	geometry: GeoJSON.Geometry | null | undefined,
): Position[][] {
	if (!geometry) return [];
	if (geometry.type === "LineString") return [positions(geometry.coordinates)];
	if (geometry.type === "MultiLineString")
		return (geometry.coordinates as unknown[]).map((part) => positions(part));
	return [];
}

export type ShapeRoadLength = { km: number; segments: number };
export type RoadMeasure = {
	shapes: ShapeRoadLength[];
	/** True when the segment budget stopped the pass early. */
	truncated: boolean;
};

/**
 * Clipped road length per shape over `data.roads`. Segments are pre-filtered by
 * bounding box, and the budget bounds one analysis so a dense layer cannot lock
 * the screen; a stopped pass says so instead of reporting a partial length.
 */
export function measureRoads(
	data: Data,
	shapes: readonly SurveyShape[],
	budget = maxRoadSegments,
): RoadMeasure {
	const lengths: ShapeRoadLength[] = shapes.map(() => ({ km: 0, segments: 0 }));
	if (!shapes.length) return { shapes: lengths, truncated: false };
	const boxes = shapes.map(shapeBBox);
	let processed = 0;
	let truncated = false;
	for (const feature of data.roads?.features ?? []) {
		if (truncated) break;
		for (const chain of roadChains(feature.geometry)) {
			for (let index = 1; index < chain.length; index += 1) {
				processed += 1;
				if (processed > budget) {
					truncated = true;
					break;
				}
				const a = chain[index - 1];
				const b = chain[index];
				const box = segmentBBox(a, b);
				for (let shapeIndex = 0; shapeIndex < shapes.length; shapeIndex += 1) {
					if (!boxesHit(box, boxes[shapeIndex])) continue;
					const km = segmentKmInShape(a, b, shapes[shapeIndex]);
					if (km <= 0) continue;
					lengths[shapeIndex].km += km;
					lengths[shapeIndex].segments += 1;
				}
			}
			if (truncated) break;
		}
	}
	return { shapes: lengths, truncated };
}

/* ----------------------------------------------------------------- points */

export type SurveyPointRow = {
	dataset: "pois" | "companies";
	id: string;
	name: string;
	kind: string;
	group: string;
	ward: string;
	coordinates: Coordinates;
	/** Shape indices this point falls in; a point on a shared edge is listed once. */
	shapes: number[];
	feature: GeoJSON.Feature;
};

function propertiesOf(feature: GeoJSON.Feature): Record<string, unknown> {
	return (feature.properties ?? {}) as Record<string, unknown>;
}

function textValue(value: unknown): string {
	return typeof value === "string" ? value : "";
}

/**
 * Every published point inside at least one shape, deduplicated by feature, so
 * overlapping circles list a shared point once and the union counts it once.
 */
export function surveyRows(
	data: Data,
	shapes: readonly SurveyShape[],
): SurveyPointRow[] {
	if (!shapes.length) return [];
	const rows: SurveyPointRow[] = [];
	for (const dataset of ["pois", "companies"] as const) {
		for (const feature of data[dataset]?.features ?? []) {
			const coordinates = coordinatesOf(feature);
			if (!coordinates) continue;
			const inside: number[] = [];
			for (const shape of shapes)
				if (pointInShape(shape, coordinates)) inside.push(shape.index);
			if (!inside.length) continue;
			const props = propertiesOf(feature);
			const kind = textValue(props.kind);
			rows.push({
				dataset,
				id: textValue(props.id),
				name: textValue(props.name),
				kind,
				group: poiGroup(kind),
				ward: textValue(props.ward),
				coordinates,
				shapes: inside,
				feature,
			});
		}
	}
	return rows.sort(
		(left, right) =>
			left.shapes[0] - right.shapes[0] ||
			left.dataset.localeCompare(right.dataset) ||
			left.name.localeCompare(right.name, "vi") ||
			left.kind.localeCompare(right.kind),
	);
}

/** POI or company counts per group, empty groups dropped, largest first. */
export function groupTotals(rows: readonly SurveyPointRow[]): GroupCount[] {
	const counts = new Map<string, number>();
	for (const row of rows)
		counts.set(row.group, (counts.get(row.group) ?? 0) + 1);
	return poiGroups
		.map((group) => ({ id: group.id, count: counts.get(group.id) ?? 0 }))
		.filter((entry) => entry.count > 0)
		.sort(
			(left, right) =>
				right.count - left.count || left.id.localeCompare(right.id),
		);
}

/* ------------------------------------------------------- city border check */

type CityPolygon = { outer: Coordinates[]; holes: Coordinates[][] };

function ringOf(value: unknown): Coordinates[] {
	if (!Array.isArray(value)) return [];
	const ring: Coordinates[] = [];
	for (const entry of value) {
		if (
			Array.isArray(entry) &&
			typeof entry[0] === "number" &&
			typeof entry[1] === "number"
		)
			ring.push({ lon: entry[0], lat: entry[1] });
	}
	return ring;
}

function polygonRings(
	value: unknown,
): { outer: Coordinates[]; holes: Coordinates[][] } | null {
	if (!Array.isArray(value) || !Array.isArray(value[0])) return null;
	const outer = ringOf(value[0]);
	if (outer.length < 3) return null;
	const holes = value
		.slice(1)
		.map(ringOf)
		.filter((ring) => ring.length >= 3);
	return { outer, holes };
}

/** The published city outline, holes included, as measurable rings. */
export function cityPolygons(data: Data): CityPolygon[] {
	const polygons: CityPolygon[] = [];
	for (const feature of data.city?.features ?? []) {
		const geometry = feature.geometry;
		if (!geometry) continue;
		if (geometry.type === "Polygon") {
			const polygon = polygonRings(geometry.coordinates);
			if (polygon) polygons.push(polygon);
		} else if (geometry.type === "MultiPolygon") {
			for (const part of geometry.coordinates as unknown[]) {
				const polygon = polygonRings(part);
				if (polygon) polygons.push(polygon);
			}
		}
	}
	return polygons;
}

/** Sample points along a shape outline: ring vertices plus edge midpoints. */
export function shapeSamples(shape: SurveyShape): Coordinates[] {
	if (shape.kind === "circle") {
		const circle = radiusCircle(shape.center, shape.radiusKm);
		const ring = circle
			? ringOf(circle.geometry.coordinates[0]).slice(0, -1)
			: [];
		return ring;
	}
	const samples: Coordinates[] = [];
	for (let index = 0; index < shape.ring.length; index += 1) {
		const a = shape.ring[index];
		const b = shape.ring[(index + 1) % shape.ring.length];
		samples.push(a);
		samples.push({ lon: (a.lon + b.lon) / 2, lat: (a.lat + b.lat) / 2 });
	}
	return samples;
}

export type BorderLevel = "crossing" | "outside" | "in-city-hole";

export type BorderWarning = {
	shape: number;
	level: BorderLevel;
	/** Outline samples outside the city outline. */
	outside: number;
	samples: number;
};

/**
 * Shapes that leave the published city outline, judged from the outline points
 * themselves and edge midpoints, so a hole or a concave notch is not skipped.
 */
export function borderWarnings(
	data: Data,
	shapes: readonly SurveyShape[],
): BorderWarning[] {
	const city = cityPolygons(data);
	if (!city.length) return [];
	const warnings: BorderWarning[] = [];
	for (const shape of shapes) {
		const samples = shapeSamples(shape);
		if (!samples.length) continue;
		const inside = samples.filter((sample) =>
			city.some((polygon) =>
				pointInPolygon(sample, polygon.outer, polygon.holes),
			),
		).length;
		if (inside === samples.length) continue;
		const inHole = samples.filter((sample) =>
			city.some((polygon) =>
				polygon.holes.some((hole) => pointInRing(sample, hole)),
			),
		).length;
		const level: BorderLevel =
			inside > 0
				? "crossing"
				: inHole === samples.length
					? "in-city-hole"
					: "outside";
		warnings.push({
			shape: shape.index,
			level,
			outside: samples.length - inside,
			samples: samples.length,
		});
	}
	return warnings;
}

/* --------------------------------------------------------------- analysis */

export type SurveyInput = {
	centers: readonly Coordinates[];
	polygon: readonly Coordinates[];
	radiusKm: number;
};

export type SurveyShapeSummary = {
	shape: SurveyShape;
	poiTotal: number;
	companyTotal: number;
	poiGroups: GroupCount[];
	companyGroups: GroupCount[];
	roadKm: number;
	roadSegments: number;
};

export type SurveyResult = {
	/** Inputs this result was computed from, so a later input can drop it. */
	key: string;
	radiusKm: number;
	polygon: PolygonValidation;
	shapes: SurveyShapeSummary[];
	rows: SurveyPointRow[];
	union: { points: number; pois: number; companies: number };
	borders: BorderWarning[];
	truncated: boolean;
};

const rounded = (value: number): string => value.toFixed(5);

/** Stable identity of an analysis input, used to reject a stale result. */
export function surveyKey(input: SurveyInput): string {
	const centers = input.centers
		.slice(0, maxSurveyCenters)
		.map((center) => `${rounded(center.lon)},${rounded(center.lat)}`)
		.join("|");
	const ring = cleanRing(input.polygon)
		.map((point) => `${rounded(point.lon)},${rounded(point.lat)}`)
		.join("|");
	const radius = Number.isFinite(input.radiusKm)
		? input.radiusKm.toFixed(3)
		: "none";
	return `${centers}@${radius}#${ring}`;
}

/** A result is shown only while it still describes the current inputs. */
export function isCurrentResult(
	result: Pick<SurveyResult, "key">,
	input: SurveyInput,
): boolean {
	return result.key === surveyKey(input);
}

/**
 * One analysis of the current centres, radius and drawn area. Everything is
 * derived from the filtered layers it is given; nothing is estimated, and an
 * invalid or over-long area is refused rather than measured.
 */
export function surveyAnalysis(
	data: Data,
	input: SurveyInput,
	options: { budget?: number } = {},
): SurveyResult {
	const key = surveyKey(input);
	const radiusKm = clampRadius(input.radiusKm);
	const circles = surveyCircles(input.centers, input.radiusKm);
	const polygon = validatePolygon(input.polygon);
	const shapes: SurveyShape[] = [...circles];
	if (polygon.valid) {
		const ring = cleanRing(input.polygon);
		if (ring.length >= 3)
			shapes.push({
				kind: "polygon",
				index: shapes.length,
				ring,
				areaKm2: ringAreaKm2(ring),
			});
	}
	const roads = measureRoads(data, shapes, options.budget);
	const rows = surveyRows(data, shapes);
	const summaries = shapes.map((shape, index) => {
		const own = rows.filter((row) => row.shapes.includes(shape.index));
		const pois = own.filter((row) => row.dataset === "pois");
		const companies = own.filter((row) => row.dataset === "companies");
		return {
			shape,
			poiTotal: pois.length,
			companyTotal: companies.length,
			poiGroups: groupTotals(pois),
			companyGroups: groupTotals(companies),
			roadKm: roads.shapes[index]?.km ?? 0,
			roadSegments: roads.shapes[index]?.segments ?? 0,
		};
	});
	return {
		key,
		radiusKm: radiusKm ?? 0,
		polygon,
		shapes: summaries,
		rows,
		union: {
			points: rows.length,
			pois: rows.filter((row) => row.dataset === "pois").length,
			companies: rows.filter((row) => row.dataset === "companies").length,
		},
		borders: borderWarnings(data, shapes),
		truncated: roads.truncated,
	};
}

/* ------------------------------------------------------------- pagination */

export type Page<T> = {
	items: T[];
	page: number;
	pages: number;
	total: number;
	/** 1-based position of the first item, 0 for an empty page. */
	from: number;
	to: number;
};

/** One page of a list, clamped so a shorter result never shows a blank page. */
export function paginate<T>(
	items: readonly T[],
	page: number,
	size = surveyPageSize,
): Page<T> {
	const step = Math.max(1, Math.floor(size));
	const pages = Math.max(1, Math.ceil(items.length / step));
	const current = Math.min(
		pages,
		Math.max(1, Number.isFinite(page) ? Math.floor(page) : 1),
	);
	const start = (current - 1) * step;
	const slice = items.slice(start, start + step);
	return {
		items: slice,
		page: current,
		pages,
		total: items.length,
		from: slice.length ? start + 1 : 0,
		to: slice.length ? start + slice.length : 0,
	};
}

/* ------------------------------------------------------------------- copy */

/** Area with its unit; circle or drawn area, never a population figure. */
export function formatShapeArea(km2: number, locale: Locale): string {
	return formatArea(km2, locale);
}

/** Clipped road length with its unit: metres below 1 km, kilometres above. */
export function formatRoadKm(km: number, locale: Locale): string {
	return formatDistance(km, locale);
}
