/**
 * Huế study — road filtering, connected routes and measurements along a road.
 * Pure module: no React, no DOM, safe to unit test.
 */
import type { Locale } from "../../lib/i18n/locale";
import { normalizeSearch } from "../geography/domain";
import type { Data } from "./model";

/** Mean Earth radius (IUGG), the unit for every length in this module. */
const EARTH_RADIUS_M = 6371008.8;
/** Meanings per degree on the local graticule, for point-to-segment distances. */
export const MERIDIAN_M = 110574;
export const EQUATOR_M = 111320;

/** Zoom at which the map draws named kiệt and ngõ (index: hue-roads-alley). */
export const alleyZoom = 14;
/** Zoom at which the map draws every other OSM road class. */
export const streetZoom = 12;

/** Radii the road detail offers, measured to the centre line. */
export const nearbyRadii: readonly number[] = [100, 250, 500];

export type RoadFilters = {
	/** OSM highway class; an empty string keeps every class. */
	kind: string;
	/** Accent-insensitive name match; unnamed segments never match. */
	query: string;
	/** Ward code taken from `wardMeters`; an empty string keeps every ward. */
	ward: string;
};

export const initialRoads: RoadFilters = { kind: "", query: "", ward: "" };

export type RoadProperties = {
	id: string;
	name: string;
	kind: string;
	alley: boolean;
	/** Raw OSM `lanes` tag, such as "2" or "2;3", not a derived count. */
	lanes: string;
	/** Raw OSM `oneway` tag: "yes", "no" or "-1". */
	oneway: string;
	/** Raw OSM `surface` tag, such as "asphalt". */
	surface: string;
	/** Metres of this segment inside each published ward code. */
	wardMeters: Record<string, number>;
};

const text = (value: unknown): string =>
	typeof value === "string" ? value.trim() : "";

function wardMetres(value: unknown): Record<string, number> {
	if (!value || typeof value !== "object") return {};
	const metres: Record<string, number> = {};
	for (const [code, length] of Object.entries(
		value as Record<string, unknown>,
	)) {
		if (typeof length !== "number" || !Number.isFinite(length) || length <= 0)
			continue;
		if (!/^\d{5}$/.test(code)) continue;
		metres[code] = length;
	}
	return metres;
}

// Published features are immutable; filters share the original feature objects.
const roadTags = new WeakMap<GeoJSON.Feature, RoadProperties>();

export function roadProperties(feature: GeoJSON.Feature): RoadProperties {
	const cached = roadTags.get(feature);
	if (cached) return cached;
	const raw = (feature.properties ?? {}) as Record<string, unknown>;
	const props = {
		id: text(raw.id),
		name: text(raw.name),
		kind: text(raw.kind),
		alley: raw.alley === true,
		lanes: text(raw.lanes),
		oneway: text(raw.oneway),
		surface: text(raw.surface),
		wardMeters: wardMetres(raw.wardMeters),
	};
	roadTags.set(feature, props);
	return props;
}

type Position = [number, number];

function positions(value: unknown): Position[] {
	if (!Array.isArray(value)) return [];
	const points: Position[] = [];
	for (const entry of value) {
		if (
			Array.isArray(entry) &&
			entry.length >= 2 &&
			typeof entry[0] === "number" &&
			typeof entry[1] === "number"
		)
			points.push([entry[0], entry[1]]);
	}
	return points;
}

const parsedLineParts = new WeakMap<GeoJSON.Geometry, Position[][]>();
const parsedFlatLineParts = new WeakMap<GeoJSON.Geometry, Float64Array[]>();

function flatPositions(value: unknown): Float64Array {
	if (!Array.isArray(value)) return new Float64Array(0);
	let count = 0;
	for (let i = 0; i < value.length; i += 1) {
		const entry = value[i];
		if (
			Array.isArray(entry) &&
			entry.length >= 2 &&
			typeof entry[0] === "number" &&
			typeof entry[1] === "number"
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
			typeof entry[1] === "number"
		) {
			out[offset] = entry[0];
			out[offset + 1] = entry[1];
			offset += 2;
		}
	}
	return out;
}

function flatLineParts(
	geometry: GeoJSON.Geometry | null | undefined,
): Float64Array[] {
	if (!geometry) return [];
	const cached = parsedFlatLineParts.get(geometry);
	if (cached) return cached;
	let parts: Float64Array[] = [];
	if (geometry.type === "LineString") {
		parts = [flatPositions(geometry.coordinates)];
	} else if (geometry.type === "MultiLineString") {
		const coords = geometry.coordinates as unknown[];
		parts = new Array(coords.length);
		for (let i = 0; i < coords.length; i += 1) {
			parts[i] = flatPositions(coords[i]);
		}
	}
	parsedFlatLineParts.set(geometry, parts);
	return parts;
}

/** A road geometry as a list of coordinate chains. */
function lineParts(
	geometry: GeoJSON.Geometry | null | undefined,
): Position[][] {
	if (!geometry) return [];
	const cached = parsedLineParts.get(geometry);
	if (cached) return cached;
	let parts: Position[][] = [];
	if (geometry.type === "LineString") {
		parts = [positions(geometry.coordinates)];
	} else if (geometry.type === "MultiLineString") {
		parts = (geometry.coordinates as unknown[]).map((part) => positions(part));
	}
	parsedLineParts.set(geometry, parts);
	return parts;
}

function haversineMetres(a: Position, b: Position): number {
	const rad = Math.PI / 180;
	const phi1 = a[1] * rad;
	const phi2 = b[1] * rad;
	const dPhi = phi2 - phi1;
	const dLambda = (b[0] - a[0]) * rad;
	const h =
		Math.sin(dPhi / 2) ** 2 +
		Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
	return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Great-circle length of the stored geometry, in metres. */
export function roadLengthMeters(feature: GeoJSON.Feature): number {
	let total = 0;
	for (const part of lineParts(feature.geometry)) {
		for (let index = 1; index < part.length; index += 1)
			total += haversineMetres(part[index - 1], part[index]);
	}
	return total;
}

/**
 * Clipped length from `wardMeters`, which is what the published layer and the
 * per-ward breakdown report. Falls back to the geometry when it is absent.
 */
export function clippedLengthMeters(feature: GeoJSON.Feature): number {
	const lengths = Object.values(roadProperties(feature).wardMeters);
	return lengths.length
		? lengths.reduce((total, length) => total + length, 0)
		: roadLengthMeters(feature);
}

/**
 * Wards the parent's ward selection restricts to. Fewer than every published
 * ward is a restriction; an empty list or all 40 wards means the whole city.
 */
export function restrictedWards(
	data: Data,
	codes: readonly string[],
): ReadonlySet<string> | null {
	const published = data.wards?.features.length ?? 0;
	if (codes.length === 0) return null;
	if (published > 0 && codes.length >= published) return null;
	return new Set(codes);
}

export function filterRoads(
	data: Data,
	filters: RoadFilters,
	codes: readonly string[],
): GeoJSON.FeatureCollection {
	const included = restrictedWards(data, codes);
	const needle = normalizeSearch(filters.query);
	const kind = filters.kind.trim();
	const ward = filters.ward.trim();
	const features = (data.roads?.features ?? []).filter((feature) => {
		const props = roadProperties(feature);
		if (kind && props.kind !== kind) return false;
		if (
			needle &&
			(!props.name || !normalizeSearch(props.name).includes(needle))
		)
			return false;
		if (included) {
			const codes = Object.keys(props.wardMeters);
			if (!codes.some((code) => included.has(code))) return false;
		}
		if (ward && !(props.wardMeters[ward] > 0)) return false;
		return true;
	});
	return { type: "FeatureCollection", features };
}

export type RoadKindCount = { kind: string; segments: number };

export function roadKindCounts(data: Data): RoadKindCount[] {
	const counts = new Map<string, number>();
	for (const feature of data.roads?.features ?? []) {
		const { kind } = roadProperties(feature);
		counts.set(kind, (counts.get(kind) ?? 0) + 1);
	}
	return [...counts]
		.map(([kind, segments]) => ({ kind, segments }))
		.sort(
			(a, b) => b.segments - a.segments || a.kind.localeCompare(b.kind, "vi"),
		);
}

export type RoadWardCount = { code: string; segments: number };

export function roadWardCounts(data: Data): RoadWardCount[] {
	const counts = new Map<string, number>();
	for (const feature of data.roads?.features ?? []) {
		for (const code of Object.keys(roadProperties(feature).wardMeters))
			counts.set(code, (counts.get(code) ?? 0) + 1);
	}
	return [...counts]
		.map(([code, segments]) => ({ code, segments }))
		.sort((a, b) => b.segments - a.segments || a.code.localeCompare(b.code));
}

/** Ward code to published ward name, for labels beside a code. */
export function wardNames(data: Data): Map<string, string> {
	const names = new Map<string, string>();
	for (const feature of data.wards?.features ?? []) {
		const props = (feature.properties ?? {}) as Record<string, unknown>;
		const code = text(props.code);
		if (code) names.set(code, text(props.name) || code);
	}
	return names;
}

export type RoadRoute = {
	/** Stable key: normalised name plus the smallest segment id in the route. */
	key: string;
	name: string;
	kind: string;
	alley: boolean;
	segments: GeoJSON.Feature[];
	lengthMeters: number;
	wards: string[];
	/** Longest segment: what a route selection points at. */
	representative: GeoJSON.Feature;
};

function endKeys(feature: GeoJSON.Feature): string[] {
	const keys: string[] = [];
	for (const part of lineParts(feature.geometry)) {
		const first = part[0];
		const last = part[part.length - 1];
		for (const point of [first, last]) {
			if (!point) continue;
			keys.push(`${point[0].toFixed(6)},${point[1].toFixed(6)}`);
		}
	}
	return keys;
}

const routeCache = new WeakMap<GeoJSON.FeatureCollection, RoadRoute[]>();
/**
 * Connected same-name segments become one route. Two roads that share a name
 * but no node stay separate, so "Kiệt 27" in two wards is two routes. Unnamed
 * segments are skipped: a nameless row cannot be a named route.
 */
export function groupRoutes(data: Data): RoadRoute[] {
	if (!data.roads) return [];
	const cached = routeCache.get(data.roads);
	if (cached) return cached;
	const byName = new Map<string, GeoJSON.Feature[]>();
	for (const feature of data.roads?.features ?? []) {
		const name = text(feature.properties?.name);
		if (!name) continue;
		const key = normalizeSearch(name);
		const group = byName.get(key);
		if (group) group.push(feature);
		else byName.set(key, [feature]);
	}

	const routes: RoadRoute[] = [];
	for (const [normalized, features] of byName) {
		const parent = features.map((_, index) => index);
		const find = (index: number): number => {
			let root = index;
			while (parent[root] !== root) root = parent[root];
			parent[index] = root;
			return root;
		};
		const union = (a: number, b: number) => {
			const rootA = find(a);
			const rootB = find(b);
			if (rootA !== rootB)
				parent[Math.max(rootA, rootB)] = Math.min(rootA, rootB);
		};
		const byEnd = new Map<string, number>();
		features.forEach((feature, index) => {
			for (const key of endKeys(feature)) {
				const seen = byEnd.get(key);
				if (seen === undefined) byEnd.set(key, index);
				else union(seen, index);
			}
		});

		const components = new Map<number, GeoJSON.Feature[]>();
		features.forEach((feature, index) => {
			const root = find(index);
			const component = components.get(root);
			if (component) component.push(feature);
			else components.set(root, [feature]);
		});

		for (const segments of components.values()) {
			let lengthMeters = 0;
			let representative = segments[0];
			let best = -1;
			const wards = new Set<string>();
			let kind = "";
			let alley = false;
			for (const segment of segments) {
				const measured = roadLengthMeters(segment);
				lengthMeters += measured;
				const props = roadProperties(segment);
				if (measured > best) {
					best = measured;
					representative = segment;
				}
				if (!kind) kind = props.kind;
				alley = alley || props.alley;
				for (const code of Object.keys(props.wardMeters)) wards.add(code);
			}
			const ids = segments.map((segment) => roadProperties(segment).id).sort();
			routes.push({
				key: `${normalized}:${ids[0] ?? representative.properties?.id ?? ""}`,
				name: roadProperties(representative).name,
				kind,
				alley,
				segments,
				lengthMeters,
				wards: [...wards].sort(),
				representative,
			});
		}
	}

	routes.sort(
		(a, b) => a.name.localeCompare(b.name, "vi") || a.key.localeCompare(b.key),
	);
	routeCache.set(data.roads, routes);
	return routes;
}

/** The route that contains this segment, if it is a named, grouped one. */
export function routeOf(
	routes: readonly RoadRoute[],
	feature: GeoJSON.Feature,
): RoadRoute | null {
	for (const route of routes) {
		if (route.segments.includes(feature)) return route;
	}
	return null;
}

function orientation(a: Position, b: Position, c: Position): number {
	const value = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
	if (value > 1e-15) return 1;
	if (value < -1e-15) return -1;
	return 0;
}

/** Segment interiors cross. Shared endpoints and overlaps are not crossings. */
function segmentsCross(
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

function bounds(points: Position[]): [number, number, number, number] {
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const [x, y] of points) {
		minX = Math.min(minX, x);
		minY = Math.min(minY, y);
		maxX = Math.max(maxX, x);
		maxY = Math.max(maxY, y);
	}
	return [minX, minY, maxX, maxY];
}

/** Box-to-box overlap, so a crossing whose vertices all lie outside still counts. */
function boxesHit(
	first: [number, number, number, number],
	second: [number, number, number, number],
): boolean {
	return !(
		second[2] < first[0] ||
		second[0] > first[2] ||
		second[3] < first[1] ||
		second[1] > first[3]
	);
}

function chainsCross(target: Position[][], candidate: Position[][]): boolean {
	for (const chain of target) {
		for (const other of candidate) {
			for (let i = 1; i < chain.length; i += 1) {
				for (let j = 1; j < other.length; j += 1) {
					if (segmentsCross(chain[i - 1], chain[i], other[j - 1], other[j]))
						return true;
				}
			}
		}
	}
	return false;
}

/** Roads whose centre line crosses this one, in layer order. */
export function crossingRoads(
	data: Data,
	feature: GeoJSON.Feature,
	limit = 12,
): GeoJSON.Feature[] {
	if (limit <= 0) return [];
	const target = lineParts(feature.geometry);
	if (!target.length) return [];
	const targetBounds = bounds(target.flat());
	const targetId = roadProperties(feature).id;
	const found: GeoJSON.Feature[] = [];
	for (const candidate of data.roads?.features ?? []) {
		if (candidate === feature) continue;
		const props = roadProperties(candidate);
		if (targetId && props.id === targetId) continue;
		const parts = lineParts(candidate.geometry);
		if (!parts.length) continue;
		if (!boxesHit(bounds(parts.flat()), targetBounds)) continue;
		if (!chainsCross(target, parts)) continue;
		found.push(candidate);
		if (found.length >= limit) break;
	}
	return found;
}

export type NearbyRoadPoint = {
	dataset: "pois" | "companies";
	name: string;
	kind: string;
	ward: string;
	meters: number;
	feature: GeoJSON.Feature;
};

/**
 * Shortest distance from a point `(lon, lat)` to the road centre line, in
 * metres, reusing a caller-precomputed `scaleX = EQUATOR_M * cos(lat * π / 180)`.
 */
export function pointToRoadMetresWithScale(
	px: number,
	py: number,
	scaleX: number,
	feature: GeoJSON.Feature,
): number {
	const parts = flatLineParts(feature.geometry);
	if (parts.length === 0) return Number.POSITIVE_INFINITY;
	let bestSq = Number.POSITIVE_INFINITY;
	let bestX = 0;
	let bestY = 0;
	let found = false;

	for (let p = 0; p < parts.length; p += 1) {
		const coords = parts[p];
		const len = coords.length;
		if (len < 2) continue;
		if (len === 2) {
			const ax = (coords[0] - px) * scaleX;
			const ay = (coords[1] - py) * MERIDIAN_M;
			const sq = ax * ax + ay * ay;
			if (Number.isNaN(sq)) return Number.NaN;
			if (sq < bestSq) {
				bestSq = sq;
				bestX = ax;
				bestY = ay;
				found = true;
			}
			continue;
		}
		let ax = (coords[0] - px) * scaleX;
		let ay = (coords[1] - py) * MERIDIAN_M;
		for (let i = 2; i < len; i += 2) {
			const bx = (coords[i] - px) * scaleX;
			const by = (coords[i + 1] - py) * MERIDIAN_M;
			const dx = bx - ax;
			const dy = by - ay;
			const squared = dx * dx + dy * dy;
			const t =
				squared === 0
					? 0
					: Math.max(0, Math.min(1, -(ax * dx + ay * dy) / squared));
			const rx = ax + t * dx;
			const ry = ay + t * dy;
			const sq = rx * rx + ry * ry;
			if (Number.isNaN(sq)) return Number.NaN;
			if (sq < bestSq) {
				bestSq = sq;
				bestX = rx;
				bestY = ry;
				found = true;
			}
			ax = bx;
			ay = by;
		}
	}
	return found ? Math.hypot(bestX, bestY) : Number.POSITIVE_INFINITY;
}

/** Shortest distance from a point to the road centre line, in metres. */
export function pointToRoadMetres(
	point: Position,
	feature: GeoJSON.Feature,
): number {
	const scaleX = EQUATOR_M * Math.cos((point[1] * Math.PI) / 180);
	return pointToRoadMetresWithScale(point[0], point[1], scaleX, feature);
}

/**
 * POIs and companies within `radiusMeters` of the road, nearest first. The
 * distance is measured to the segment, so a point beside the middle of a long
 * road is not pushed away by the nearest vertex.
 */
export function nearbyPoints(
	data: Data,
	feature: GeoJSON.Feature,
	radiusMeters: number,
): NearbyRoadPoint[] {
	const points: NearbyRoadPoint[] = [];
	for (const dataset of ["pois", "companies"] as const) {
		for (const candidate of data[dataset]?.features ?? []) {
			if (candidate.geometry?.type !== "Point") continue;
			const [lon, lat] = candidate.geometry.coordinates;
			if (typeof lon !== "number" || typeof lat !== "number") continue;
			const meters = pointToRoadMetres([lon, lat], feature);
			if (!(meters <= radiusMeters)) continue;
			const props = (candidate.properties ?? {}) as Record<string, unknown>;
			points.push({
				dataset,
				name: text(props.name),
				kind: text(props.kind),
				ward: text(props.ward),
				meters,
				feature: candidate,
			});
		}
	}
	return points.sort(
		(a, b) => a.meters - b.meters || a.name.localeCompare(b.name, "vi"),
	);
}

/** Zoom the filtered roads need before they become visible. */
export function requiredZoom(data: Data): number {
	const list = data.roads?.features;
	return list?.length && list.every((f) => f.properties?.alley === true)
		? alleyZoom
		: streetZoom;
}

export type AlleyArea = {
	ward: string;
	name: string;
	segments: number;
	sample: GeoJSON.Feature | null;
};

/** The ward carrying most named kiệt/ngõ in the current selection. */
export function alleyArea(data: Data): AlleyArea | null {
	const names = wardNames(data);
	const byWard = new Map<
		string,
		{ segments: number; sample: GeoJSON.Feature; sampleMeters: number }
	>();
	for (const feature of data.roads?.features ?? []) {
		const props = roadProperties(feature);
		if (!props.alley || !props.name) continue;
		const meters = roadLengthMeters(feature);
		for (const code of Object.keys(props.wardMeters)) {
			const entry = byWard.get(code);
			if (!entry)
				byWard.set(code, {
					segments: 1,
					sample: feature,
					sampleMeters: meters,
				});
			else {
				entry.segments += 1;
				if (meters > entry.sampleMeters) entry.sample = feature;
				entry.sampleMeters = Math.max(entry.sampleMeters, meters);
			}
		}
	}
	const ranked = [...byWard].sort(
		([codeA, a], [codeB, b]) =>
			b.segments - a.segments || codeA.localeCompare(codeB),
	);
	if (!ranked.length) return null;
	const [code, best] = ranked[0];
	return {
		ward: code,
		name: names.get(code) ?? code,
		segments: best.segments,
		sample: best.sample,
	};
}

const kindLabels: Record<string, Record<Locale, string>> = {
	motorway: { vi: "Đường cao tốc", en: "Motorway" },
	motorway_link: { vi: "Nhánh cao tốc", en: "Motorway link" },
	trunk: { vi: "Đường trục", en: "Trunk road" },
	trunk_link: { vi: "Nhánh đường trục", en: "Trunk link" },
	primary: { vi: "Đường cấp một", en: "Primary road" },
	primary_link: { vi: "Nhánh cấp một", en: "Primary link" },
	secondary: { vi: "Đường cấp hai", en: "Secondary road" },
	secondary_link: { vi: "Nhánh cấp hai", en: "Secondary link" },
	tertiary: { vi: "Đường cấp ba", en: "Tertiary road" },
	tertiary_link: { vi: "Nhánh cấp ba", en: "Tertiary link" },
	unclassified: { vi: "Đường chưa phân loại", en: "Unclassified road" },
	residential: { vi: "Đường khu dân cư", en: "Residential street" },
	living_street: { vi: "Phố dân cư", en: "Living street" },
	pedestrian: { vi: "Phố đi bộ", en: "Pedestrian street" },
	service: { vi: "Đường dịch vụ, lối vào", en: "Service or access road" },
	track: { vi: "Đường mòn, đường đất", en: "Track" },
	footway: { vi: "Đường đi bộ", en: "Footway" },
	path: { vi: "Lối nhỏ", en: "Path" },
	steps: { vi: "Bậc thang", en: "Steps" },
	cycleway: { vi: "Đường xe đạp", en: "Cycleway" },
	corridor: { vi: "Hành lang", en: "Corridor" },
	construction: { vi: "Đang xây dựng", en: "Under construction" },
	proposed: { vi: "Đề xuất, chưa mở", en: "Proposed" },
	road: { vi: "Loại chưa xác định", en: "Unknown road class" },
};

/** OSM class as readable text. Keep the raw code for the technical detail. */
export function roadKindLabel(kind: string, locale: Locale): string {
	const key = kind.trim();
	if (!key) return locale === "vi" ? "Chưa rõ loại" : "Unknown class";
	return kindLabels[key]?.[locale] ?? key;
}

const onewayLabels: Record<string, Record<Locale, string>> = {
	yes: { vi: "Một chiều", en: "One-way" },
	"-1": { vi: "Một chiều, ngược chiều số điểm", en: "One-way (reverse)" },
	no: { vi: "Hai chiều", en: "Two-way" },
	reversible: { vi: "Đổi chiều theo giờ", en: "Reversible" },
	alternating: { vi: "Một chiều luân phiên", en: "Alternating one-way" },
};

export function onewayLabel(oneway: string, locale: Locale): string {
	const key = oneway.trim();
	if (!key) return locale === "vi" ? "Chưa ghi nhận" : "Not recorded";
	return onewayLabels[key]?.[locale] ?? key;
}

const surfaceLabels: Record<string, Record<Locale, string>> = {
	asphalt: { vi: "Nhựa đường", en: "Asphalt" },
	concrete: { vi: "Bê tông", en: "Concrete" },
	paved: { vi: "Đã lát", en: "Paved" },
	unpaved: { vi: "Chưa lát", en: "Unpaved" },
	paving_stones: { vi: "Đá lát", en: "Paving stones" },
	sett: { vi: "Đá lát vuông", en: "Sett" },
	compacted: { vi: "Đất nén", en: "Compacted" },
	gravel: { vi: "Sỏi", en: "Gravel" },
	fine_gravel: { vi: "Sỏi mịn", en: "Fine gravel" },
	dirt: { vi: "Đất", en: "Dirt" },
	ground: { vi: "Nền đất", en: "Ground" },
	earth: { vi: "Đất", en: "Earth" },
	sand: { vi: "Cát", en: "Sand" },
	grass: { vi: "Cỏ", en: "Grass" },
};

export function surfaceLabel(surface: string, locale: Locale): string {
	const key = surface.trim();
	if (!key) return locale === "vi" ? "Chưa ghi nhận" : "Not recorded";
	return surfaceLabels[key]?.[locale] ?? key;
}

/** Length in metres or kilometres, formatted for the content locale. */
export function formatMeters(meters: number, locale: Locale): string {
	if (!Number.isFinite(meters) || meters <= 0) return "—";
	const tag = locale === "vi" ? "vi-VN" : "en-US";
	if (meters < 1000)
		return `${new Intl.NumberFormat(tag, { maximumFractionDigits: 0 }).format(meters)} m`;
	return `${new Intl.NumberFormat(tag, { maximumFractionDigits: 2 }).format(meters / 1000)} km`;
}
