/**
 * Huế market analysis (HUE-19, HUE-20) — competitor identity, per-centre survey
 * readouts and the SDK heat layer. Counting and geometry are pure; the heat sync
 * only touches the map instance the workspace already owns, and never creates a
 * second data source, so an overlay can only show what the filters produced.
 */
import {
	marketCategoryById,
	marketCategoryOf,
	matchesMarketCategory,
} from "./market-categories";
import type { Data } from "./model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	poiGroup,
	pointProperties,
} from "./points";
import { pointToRoadMetres, roadProperties } from "./roads";
import { type WemapMap, wemapSourceIds } from "./wemap-map";

export type Locale = "vi" | "en";

/* --------------------------------------------------------------- industries */

/**
 * The industries a competitor set is counted for. Four are the market
 * categories from `market-categories.ts` (`cafe`, `restaurant`, `hotel` and
 * `tourism`, which now carries museums and landmarks); `school` stays an exact
 * OSM kind code. Hospitality is never folded into tourism.
 */
export const industries = [
	"cafe",
	"restaurant",
	"hotel",
	"school",
	"tourism",
] as const;
export type Industry = (typeof industries)[number];

/** An empty key means every POI: the heat layer's whole-layer view. */
export type IndustryKey = "" | Industry;

export const industryKeys: readonly IndustryKey[] = ["", ...industries];

const industryLabels: Record<IndustryKey, Record<Locale, string>> = {
	"": { vi: "Tất cả POI", en: "All POIs" },
	cafe: { vi: "Quán cà phê", en: "Cafés" },
	restaurant: { vi: "Nhà hàng", en: "Restaurants" },
	hotel: { vi: "Khách sạn", en: "Hotels" },
	school: { vi: "Trường học", en: "Schools" },
	tourism: { vi: "Du lịch", en: "Tourism" },
};

export function industryLabel(key: string, locale: Locale): string {
	return industryLabels[key as IndustryKey]?.[locale] ?? key;
}

export function isIndustryKey(value: string): value is IndustryKey {
	return industryKeys.includes(value as IndustryKey);
}

/** A non-empty industry, i.e. one that can name a competitor set. */
export function isIndustry(value: string): value is Industry {
	return industries.includes(value as Industry);
}

/**
 * Competitor rule, in one place: a key that names a market category matches
 * through the shared taxonomy, any other key must equal the OSM kind code.
 * Point names are never read, so "Cà phê …" labelled as a fuel station is not a
 * café competitor.
 */
export function matchesIndustry(
	feature: GeoJSON.Feature,
	industry: IndustryKey,
): boolean {
	const kind = pointProperties(feature).kind;
	if (!kind) return false;
	if (industry === "") return true;
	if (marketCategoryById(industry))
		return matchesMarketCategory(kind, [industry]);
	return kind === industry;
}

/**
 * Filters the POI layer only; every other dataset is carried over untouched.
 * The page applies it before the ward scope, so the map, the heat layer and the
 * readouts all read the same competitor set.
 */
export function filterIndustry(data: Data, industry: string): Data {
	if (!industry.trim() || !data.pois) return data;
	return {
		...data,
		pois: {
			...data.pois,
			features: data.pois.features.filter((feature) =>
				matchesIndustry(feature, industry as IndustryKey),
			),
		},
	};
}

export type IndustryCount = { key: IndustryKey; count: number };

/** One pass over the POIs, then the documented rule per key; zero is kept. */
export function industryCounts(data: Data): IndustryCount[] {
	const kinds = new Map<string, number>();
	const categories = new Map<string, number>();
	let total = 0;
	for (const feature of data.pois?.features ?? []) {
		const kind = pointProperties(feature).kind;
		if (!kind) continue;
		total += 1;
		kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
		const category = marketCategoryOf(kind);
		if (category) categories.set(category, (categories.get(category) ?? 0) + 1);
	}
	return industryKeys.map((key) => ({
		key,
		count:
			key === ""
				? total
				: marketCategoryById(key)
					? (categories.get(key) ?? 0)
					: (kinds.get(key) ?? 0),
	}));
}

/* ------------------------------------------------------------------ circles */

/** Below this many recorded competitors the readout says "sparse data". */
export const competitorSampleMinimum = 10;

function positiveKm(radiusKm: number): number {
	return Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : 0;
}

/** Area of the survey circle in km²; a zero or broken radius measures 0. */
export function circleAreaKm2(radiusKm: number): number {
	const radius = positiveKm(radiusKm);
	return Math.PI * radius * radius;
}

export type Competitor = {
	id: string;
	name: string;
	kind: string;
	ward: string;
	distanceKm: number;
	feature: GeoJSON.Feature;
};

/** Competitors of one industry inside the circle, nearest first. */
export function competitorsWithin(
	data: Data,
	industry: IndustryKey,
	center: Coordinates,
	radiusKm: number,
): Competitor[] {
	const radius = positiveKm(radiusKm);
	if (!radius) return [];
	const found: Competitor[] = [];
	for (const feature of data.pois?.features ?? []) {
		if (!matchesIndustry(feature, industry)) continue;
		const coordinates = coordinatesOf(feature);
		if (!coordinates) continue;
		const metres = distanceKm(center, coordinates);
		if (!(metres <= radius)) continue;
		const props = pointProperties(feature);
		found.push({
			id: props.id,
			name: props.name,
			kind: props.kind,
			ward: props.ward,
			distanceKm: metres,
			feature,
		});
	}
	return found.sort(
		(a, b) => a.distanceKm - b.distanceKm || a.id.localeCompare(b.id),
	);
}

/** Supporting services read the POI groups, never a name or a guess. */
export type SupportCounts = {
	education: number;
	lodging: number;
	tourism: number;
};

const supportGroups = ["education", "lodging", "tourism"] as const;

export function supportWithin(
	raw: Data,
	center: Coordinates,
	radiusKm: number,
): SupportCounts {
	const radius = positiveKm(radiusKm);
	const counts: SupportCounts = { education: 0, lodging: 0, tourism: 0 };
	if (!radius) return counts;
	for (const feature of raw.pois?.features ?? []) {
		const coordinates = coordinatesOf(feature);
		if (!coordinates) continue;
		if (!(distanceKm(center, coordinates) <= radius)) continue;
		const kind = pointProperties(feature).kind;
		const group = matchesMarketCategory(kind, ["tourism"])
			? "tourism"
			: poiGroup(kind);
		if ((supportGroups as readonly string[]).includes(group))
			counts[group as keyof SupportCounts] += 1;
	}
	return counts;
}

/* -------------------------------------------------------------------- roads */

/** The map's thoroughfare classes: what "a main road" means in this readout. */
export const majorRoadKinds: readonly string[] = [
	"motorway",
	"motorway_link",
	"trunk",
	"trunk_link",
	"primary",
	"primary_link",
	"secondary",
	"secondary_link",
];

export type MajorRoad = {
	id: string;
	name: string;
	kind: string;
	meters: number;
};

/** Nearest main roads by distance to the centre line, closest first. */
export function majorRoadsWithin(
	raw: Data,
	center: Coordinates,
	radiusKm: number,
	limit = 3,
): MajorRoad[] {
	const radius = positiveKm(radiusKm);
	if (!radius || limit <= 0) return [];
	const metres = radius * 1000;
	const point: [number, number] = [center.lon, center.lat];
	const found: MajorRoad[] = [];
	for (const feature of raw.roads?.features ?? []) {
		if (!majorRoadKinds.includes(String(feature.properties?.kind ?? "").trim()))
			continue;
		const props = roadProperties(feature);
		const distance = pointToRoadMetres(point, feature);
		if (!(distance <= metres)) continue;
		found.push({
			id: props.id,
			name: props.name,
			kind: props.kind,
			meters: distance,
		});
	}
	return found
		.sort((a, b) => a.meters - b.meters || a.id.localeCompare(b.id))
		.slice(0, limit);
}

/* --------------------------------------------------------------- boundaries */

type Position = [number, number];

const MERIDIAN_M = 110574;
const EQUATOR_M = 111320;

function positionsOf(value: unknown): Position[] {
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

/** Outer rings of the city polygon(s); holes are ignored, as Huế has none. */
export function territoryRings(data: Data): Position[][] {
	const rings: Position[][] = [];
	for (const feature of data.city?.features ?? []) {
		const geometry = feature.geometry;
		if (!geometry) continue;
		const polygons =
			geometry.type === "Polygon"
				? [geometry.coordinates]
				: geometry.type === "MultiPolygon"
					? geometry.coordinates
					: [];
		for (const polygon of polygons) {
			const ring = positionsOf(polygon[0]);
			if (ring.length >= 3) rings.push(ring);
		}
	}
	return rings;
}

/** Ray casting on one outer ring; points on an edge may fall either way. */
export function ringContains(ring: Position[], point: Coordinates): boolean {
	let inside = false;
	for (let index = 0, previous = ring.length - 1; index < ring.length; ) {
		const [x, y] = ring[index];
		const [px, py] = ring[previous];
		if (
			y > point.lat !== py > point.lat &&
			point.lon < ((px - x) * (point.lat - y)) / (py - y) + x
		)
			inside = !inside;
		previous = index;
		index += 1;
	}
	return inside;
}

/** null means the page holds no city polygon, so nothing can be claimed. */
export function insideTerritory(
	data: Data,
	point: Coordinates,
): boolean | null {
	const rings = territoryRings(data);
	if (!rings.length) return null;
	return rings.some((ring) => ringContains(ring, point));
}

/** Local equirectangular metres from a point to one segment. */
function pointToSegmentMetres(
	point: Position,
	a: Position,
	b: Position,
): number {
	const scaleX = EQUATOR_M * Math.cos((point[1] * Math.PI) / 180);
	const ax = (a[0] - point[0]) * scaleX;
	const ay = (a[1] - point[1]) * MERIDIAN_M;
	const bx = (b[0] - point[0]) * scaleX;
	const by = (b[1] - point[1]) * MERIDIAN_M;
	const dx = bx - ax;
	const dy = by - ay;
	const squared = dx * dx + dy * dy;
	const t =
		squared === 0
			? 0
			: Math.max(0, Math.min(1, -(ax * dx + ay * dy) / squared));
	return Math.hypot(ax + t * dx, ay + t * dy);
}

/** Shortest distance from the point to the city outline, in km; null if none. */
export function territoryClearanceKm(
	data: Data,
	point: Coordinates,
): number | null {
	const rings = territoryRings(data);
	if (!rings.length) return null;
	const position: Position = [point.lon, point.lat];
	let shortest = Number.POSITIVE_INFINITY;
	for (const ring of rings) {
		for (let index = 1; index < ring.length; index += 1) {
			shortest = Math.min(
				shortest,
				pointToSegmentMetres(position, ring[index - 1], ring[index]),
			);
		}
		shortest = Math.min(
			shortest,
			pointToSegmentMetres(position, ring[ring.length - 1], ring[0]),
		);
	}
	return Number.isFinite(shortest) ? shortest / 1000 : null;
}

/* ----------------------------------------------------------------- readouts */

export type SurveyCenterAnalysis = {
	center: Coordinates;
	radiusKm: number;
	areaKm2: number;
	competitors: Competitor[];
	nearest: Competitor | null;
	/** Recorded points per km² of the full circle, not a market estimate. */
	densityPerKm2: number;
	support: SupportCounts;
	roads: MajorRoad[];
	sparse: boolean;
	insideTerritory: boolean | null;
	clearanceKm: number | null;
	extendsBeyondTerritory: boolean;
};

/**
 * Use the filtered layer for selectable competitors, but retain the full
 * territorial dataset for supporting services, roads and boundary checks.
 */
export function analyzeSurveyCenter(
	raw: Data,
	industry: Industry,
	center: Coordinates,
	radiusKm: number,
	filtered: Data = raw,
): SurveyCenterAnalysis {
	const radius = positiveKm(radiusKm);
	const areaKm2 = circleAreaKm2(radius);
	const competitors = competitorsWithin(filtered, industry, center, radius);
	const clearanceKm = territoryClearanceKm(raw, center);
	return {
		center,
		radiusKm: radius,
		areaKm2,
		competitors,
		nearest: competitors[0] ?? null,
		densityPerKm2: areaKm2 > 0 ? competitors.length / areaKm2 : 0,
		support: supportWithin(raw, center, radius),
		roads: majorRoadsWithin(raw, center, radius),
		sparse: competitors.length < competitorSampleMinimum,
		insideTerritory: insideTerritory(raw, center),
		clearanceKm,
		extendsBeyondTerritory: clearanceKm !== null && radius > clearanceKm,
	};
}

/* --------------------------------------------------------------- heat layer */

export const marketHeatLayerId = "hue-market-heat";
/**
 * Heat sits under the labels, above the ward fill: the density wash stays
 * readable without hiding a road, a name or a company pin.
 */
export const marketHeatBeforeLayer = "hue-roads-thoroughfare";

export type HeatSettings = {
	radius: number;
	intensity: number;
	opacity: number;
};

export const heatDefaults: HeatSettings = {
	radius: 28,
	intensity: 1,
	opacity: 0.7,
};

export const heatLimits = {
	radius: { min: 6, max: 60, step: 1 },
	intensity: { min: 0.2, max: 3, step: 0.1 },
	opacity: { min: 0.15, max: 1, step: 0.05 },
} as const;

function clamp(
	value: number,
	min: number,
	max: number,
	fallback: number,
): number {
	if (!Number.isFinite(value)) return fallback;
	return Math.min(max, Math.max(min, value));
}

export function clampHeatSettings(value: Partial<HeatSettings>): HeatSettings {
	return {
		radius: clamp(
			value.radius ?? heatDefaults.radius,
			heatLimits.radius.min,
			heatLimits.radius.max,
			heatDefaults.radius,
		),
		intensity: clamp(
			value.intensity ?? heatDefaults.intensity,
			heatLimits.intensity.min,
			heatLimits.intensity.max,
			heatDefaults.intensity,
		),
		opacity: clamp(
			value.opacity ?? heatDefaults.opacity,
			heatLimits.opacity.min,
			heatLimits.opacity.max,
			heatDefaults.opacity,
		),
	};
}

/** Cold to warm over the SDK's own density field; transparent at zero. */
export function marketHeatColor(): unknown[] {
	return [
		"interpolate",
		["linear"],
		["heatmap-density"],
		0,
		"rgba(23, 95, 193, 0)",
		0.15,
		"rgba(23, 95, 193, 0.35)",
		0.4,
		"rgba(31, 122, 107, 0.6)",
		0.7,
		"rgba(180, 69, 31, 0.8)",
		1,
		"rgba(194, 46, 98, 0.92)",
	];
}

/**
 * One heat layer over the POI source the map already keeps for dots and
 * clusters, so it can never paint a collection the filters did not produce and
 * the company sample can never enter it.
 */
export function marketHeatLayer(
	settings: HeatSettings,
): Record<string, unknown> {
	const heat = clampHeatSettings(settings);
	return {
		id: marketHeatLayerId,
		type: "heatmap",
		source: wemapSourceIds().pois,
		layout: { visibility: "none" },
		paint: {
			"heatmap-weight": 1,
			"heatmap-intensity": heat.intensity,
			"heatmap-color": marketHeatColor(),
			"heatmap-radius": heat.radius,
			"heatmap-opacity": heat.opacity,
		},
	};
}

type LayerSpec = Parameters<WemapMap["addLayer"]>[0];

/** Adds the layer once, then only moves its paint. True when it is on the map. */
export function applyMarketHeat(
	map: WemapMap | null,
	settings: HeatSettings,
): boolean {
	if (!map) return false;
	const heat = clampHeatSettings(settings);
	try {
		if (!map.getLayer(marketHeatLayerId)) {
			if (!map.getSource(wemapSourceIds().pois)) return false;
			// SAFETY: the spec follows the documented heatmap schema; the SDK keeps
			// its matching layer types private inside the bundled declaration file.
			const layer = marketHeatLayer(heat) as unknown as LayerSpec;
			if (map.getLayer(marketHeatBeforeLayer))
				map.addLayer(layer, marketHeatBeforeLayer);
			else map.addLayer(layer);
		}
		map.setPaintProperty(marketHeatLayerId, "heatmap-radius", heat.radius);
		map.setPaintProperty(
			marketHeatLayerId,
			"heatmap-intensity",
			heat.intensity,
		);
		map.setPaintProperty(marketHeatLayerId, "heatmap-opacity", heat.opacity);
		return true;
	} catch {
		// A disposed or partially built map is not an error for a panel render.
		return false;
	}
}

export function setMarketHeatVisible(
	map: WemapMap | null,
	shown: boolean,
): void {
	if (!map) return;
	try {
		if (!map.getLayer(marketHeatLayerId)) return;
		map.setLayoutProperty(
			marketHeatLayerId,
			"visibility",
			shown ? "visible" : "none",
		);
	} catch {
		// Same as above: nothing to show on a map that is already gone.
	}
}

/** Drops the layer only; the POI source belongs to `HueMap`, never to us. */
export function removeMarketHeat(map: WemapMap | null): void {
	if (!map) return;
	try {
		if (map.getLayer(marketHeatLayerId)) map.removeLayer(marketHeatLayerId);
	} catch {
		// The style went with the disposed map, layer included.
	}
}
