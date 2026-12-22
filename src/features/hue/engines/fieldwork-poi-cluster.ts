/**
 * Pure client-side POI filtering and screen-grid clustering for the Fieldwork
 * Leaflet map. Never mutates source POI arrays and never changes analytics
 * counts or denominators.
 */

import { type Coordinates, coordinatesOf, pointProperties } from "../points";

export type PoiFilterMode = "corridor" | "focus" | "all" | "hidden";

export const DEFAULT_POI_CORRIDOR_RADIUS_KM = 0.3;
export const DEFAULT_POI_CLUSTER_CELL_PX = 44;

export type ScreenPoint = { x: number; y: number };

export type FieldworkPoiEntry = {
	feature: GeoJSON.Feature;
	coords: Coordinates;
	id: string;
	name: string;
};

export type FieldworkPoiSingle = {
	kind: "single";
	entry: FieldworkPoiEntry;
};

export type FieldworkPoiCluster = {
	kind: "cluster";
	key: string;
	count: number;
	coords: Coordinates;
	entries: FieldworkPoiEntry[];
};

export type FieldworkPoiClusterItem = FieldworkPoiSingle | FieldworkPoiCluster;

export type LineSegment = readonly [Coordinates, Coordinates];

const KM_PER_DEG_LAT = 111.32;

function toLocalKm(
	point: Coordinates,
	refLat: number,
): { x: number; y: number } {
	const cosLat = Math.max(0.2, Math.cos((refLat * Math.PI) / 180));
	return {
		x: point.lon * KM_PER_DEG_LAT * cosLat,
		y: point.lat * KM_PER_DEG_LAT,
	};
}

/** Shortest equirectangular distance in km from a point to a line segment. */
export function pointToSegmentKm(
	point: Coordinates,
	start: Coordinates,
	end: Coordinates,
): number {
	const refLat = (point.lat + start.lat + end.lat) / 3;
	const p = toLocalKm(point, refLat);
	const a = toLocalKm(start, refLat);
	const b = toLocalKm(end, refLat);
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const lenSq = dx * dx + dy * dy;
	if (lenSq <= 1e-12) {
		return Math.hypot(p.x - a.x, p.y - a.y);
	}
	const t = Math.max(
		0,
		Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq),
	);
	const projX = a.x + t * dx;
	const projY = a.y + t * dy;
	return Math.hypot(p.x - projX, p.y - projY);
}

/** Extracts consecutive coordinate segments from GeoJSON LineString/MultiLineString features. */
export function extractLineSegments(
	features: readonly GeoJSON.Feature[],
): LineSegment[] {
	const segments: LineSegment[] = [];
	for (const feature of features) {
		const geom = feature.geometry;
		if (!geom) continue;
		const lines =
			geom.type === "LineString"
				? [geom.coordinates]
				: geom.type === "MultiLineString"
					? geom.coordinates
					: [];
		for (const line of lines) {
			for (let i = 0; i < line.length - 1; i += 1) {
				const c0 = line[i];
				const c1 = line[i + 1];
				if (
					typeof c0?.[0] === "number" &&
					typeof c0?.[1] === "number" &&
					typeof c1?.[0] === "number" &&
					typeof c1?.[1] === "number"
				) {
					segments.push([
						{ lon: c0[0], lat: c0[1] },
						{ lon: c1[0], lat: c1[1] },
					]);
				}
			}
		}
	}
	return segments;
}

/** Converts a GeoJSON `[lon, lat][]` / `Position[]` route coordinate array into segments. */
export function routeCoordsToSegments(
	coords: readonly (readonly number[])[] | null | undefined,
): LineSegment[] {
	if (!coords || coords.length < 2) return [];
	const segments: LineSegment[] = [];
	for (let i = 0; i < coords.length - 1; i += 1) {
		const c0 = coords[i];
		const c1 = coords[i + 1];
		if (
			typeof c0?.[0] === "number" &&
			typeof c0?.[1] === "number" &&
			typeof c1?.[0] === "number" &&
			typeof c1?.[1] === "number"
		) {
			segments.push([
				{ lon: c0[0], lat: c0[1] },
				{ lon: c1[0], lat: c1[1] },
			]);
		}
	}
	return segments;
}

/**
 * Extracts valid named POI entries without mutating the source feature array.
 */
export function toFieldworkPoiEntries(
	features: readonly GeoJSON.Feature[],
): FieldworkPoiEntry[] {
	const entries: FieldworkPoiEntry[] = [];
	for (const feature of features) {
		const coords = coordinatesOf(feature);
		if (!coords) continue;
		const props = pointProperties(feature);
		if (!props.name) continue;
		entries.push({
			feature,
			coords,
			id: props.id,
			name: props.name,
		});
	}
	return entries;
}

export type FilterFieldworkPoisInput = {
	entries: readonly FieldworkPoiEntry[];
	mode: PoiFilterMode;
	segments?: readonly LineSegment[];
	pin?: Coordinates | null;
	selectedId?: string | null;
	radiusKm?: number;
};

/**
 * Filters fieldwork POIs for display only (never mutates `entries` and never
 * alters analytics denominators).
 * - `"hidden"`: returns `[]`.
 * - `"all"`: returns a shallow copy of all entries.
 * - `"focus"`: keeps POIs within `radiusKm` of `pin`, plus the selected POI.
 * - `"corridor"`: keeps POIs within `radiusKm` of any corridor/route segment or
 *   `pin`, and always keeps the currently selected POI.
 */
export function filterFieldworkPois({
	entries,
	mode,
	segments = [],
	pin = null,
	selectedId = null,
	radiusKm = DEFAULT_POI_CORRIDOR_RADIUS_KM,
}: FilterFieldworkPoisInput): FieldworkPoiEntry[] {
	if (mode === "hidden") return [];
	if (mode === "all") return [...entries];

	const hasAnchors =
		mode === "focus" ? pin !== null : segments.length > 0 || pin !== null;
	if (!hasAnchors && mode === "corridor") return [...entries];

	const result: FieldworkPoiEntry[] = [];
	for (const entry of entries) {
		if (selectedId !== null && entry.id === selectedId) {
			result.push(entry);
			continue;
		}
		let keep = false;
		if (pin && pointToSegmentKm(entry.coords, pin, pin) <= radiusKm) {
			keep = true;
		}
		if (!keep && mode === "corridor") {
			for (const [start, end] of segments) {
				if (pointToSegmentKm(entry.coords, start, end) <= radiusKm) {
					keep = true;
					break;
				}
			}
		}
		if (keep) result.push(entry);
	}
	return result;
}

export type ClusterFieldworkPoisInput = {
	entries: readonly FieldworkPoiEntry[];
	project: (coords: Coordinates) => ScreenPoint;
	cellSizePx?: number;
	selectedId?: string | null;
};

/**
 * Groups nearby visible POIs into fixed pixel grid cells without mutating the
 * input array. The selected POI is always emitted individually so it remains
 * visible and clickable regardless of zoom or density.
 */
export function clusterFieldworkPois({
	entries,
	project,
	cellSizePx = DEFAULT_POI_CLUSTER_CELL_PX,
	selectedId = null,
}: ClusterFieldworkPoisInput): FieldworkPoiClusterItem[] {
	const safeCell =
		Number.isFinite(cellSizePx) && cellSizePx > 0
			? cellSizePx
			: DEFAULT_POI_CLUSTER_CELL_PX;
	const buckets = new Map<string, FieldworkPoiEntry[]>();
	const items: FieldworkPoiClusterItem[] = [];

	for (const entry of entries) {
		if (selectedId !== null && entry.id === selectedId) {
			items.push({ kind: "single", entry });
			continue;
		}
		const pt = project(entry.coords);
		if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) {
			items.push({ kind: "single", entry });
			continue;
		}
		const col = Math.floor(pt.x / safeCell);
		const row = Math.floor(pt.y / safeCell);
		const key = `${col}:${row}`;
		const bucket = buckets.get(key);
		if (bucket) {
			bucket.push(entry);
		} else {
			buckets.set(key, [entry]);
		}
	}

	for (const [key, bucket] of buckets.entries()) {
		if (bucket.length === 1) {
			items.push({ kind: "single", entry: bucket[0] });
			continue;
		}
		let sumLat = 0;
		let sumLon = 0;
		for (const entry of bucket) {
			sumLat += entry.coords.lat;
			sumLon += entry.coords.lon;
		}
		items.push({
			kind: "cluster",
			key,
			count: bucket.length,
			coords: {
				lat: sumLat / bucket.length,
				lon: sumLon / bucket.length,
			},
			entries: bucket,
		});
	}

	return items;
}
