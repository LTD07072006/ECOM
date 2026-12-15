/**
 * Huế map tools (HUE-14) — pure geometry, unit and copy helpers for the map
 * toolbar, plus the overlay sync that draws them on the genuine WeMap instance.
 * No geolocation, no network, no token: every coordinate comes from a map event
 * or a typed value. GeoJSON keeps longitude first; copied text is labelled.
 */
import { type Coordinates, distanceKm, type Locale } from "./points";
import type { WemapMap } from "./wemap-map";

export type { Coordinates };

type FeatureCollection = GeoJSON.FeatureCollection;
type PolygonFeature = GeoJSON.Feature<GeoJSON.Polygon>;
type LineFeature = GeoJSON.Feature<GeoJSON.LineString>;
type Role = "measure" | "survey" | "radius" | "draft";

export const toolsSourceId = "hue-tools";
export const surveySourceId = "hue-survey";
const toolsPrefix = "hue-tools";
const surveyPrefix = "hue-survey";
const draftLayerId = "hue-tools-draft";

const toolColors = {
	measure: "#0b6e75",
	survey: "#b4451f",
	radius: "#175fc1",
	draft: "#c22e62",
} satisfies Record<Role, string>;

const earthRadiusKm = 6371;
const circleSegments = 72;
const emptyCollection: FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};

/* ---------------------------------------------------------------- geometry */

/** A finite WGS84 point; anything else never reaches the map. */
export function validCoordinates(
	value: Coordinates | null | undefined,
): value is Coordinates {
	return (
		value !== null &&
		value !== undefined &&
		Number.isFinite(value.lon) &&
		Number.isFinite(value.lat) &&
		value.lon >= -180 &&
		value.lon <= 180 &&
		value.lat >= -90 &&
		value.lat <= 90
	);
}

function wrapLongitude(lon: number): number {
	return ((((lon + 540) % 360) + 360) % 360) - 180;
}

/** Total path length in kilometres; one point or none measures 0 km. */
export function measureKm(points: readonly Coordinates[]): number {
	const valid = points.filter(validCoordinates);
	let total = 0;
	for (let index = 1; index < valid.length; index += 1)
		total += distanceKm(valid[index - 1], valid[index]);
	return total;
}

/** Open polyline for the measuring draft; fewer than two points draws nothing. */
export function measureLine(
	points: readonly Coordinates[],
): LineFeature | null {
	const valid = points.filter(validCoordinates);
	if (valid.length < 2) return null;
	return {
		type: "Feature",
		properties: { role: "measure" satisfies Role },
		geometry: {
			type: "LineString",
			coordinates: valid.map((point) => [point.lon, point.lat]),
		},
	};
}

/**
 * Survey polygon as a closed ring in GeoJSON order (longitude first). Fewer
 * than three points cannot enclose an area, so they draw nothing.
 */
export function surveyPolygon(
	points: readonly Coordinates[],
): PolygonFeature | null {
	const valid = points.filter(validCoordinates);
	if (valid.length < 3) return null;
	const ring: [number, number][] = valid.map((point) => [point.lon, point.lat]);
	ring.push([valid[0].lon, valid[0].lat]);
	return {
		type: "Feature",
		properties: { role: "survey" satisfies Role },
		geometry: { type: "Polygon", coordinates: [ring] },
	};
}

/**
 * Circle of `radiusKm` around one centre, drawn as a closed 72-vertex ring with
 * the great-circle destination formula. A zero, negative or non-finite radius
 * draws nothing rather than a degenerate ring.
 */
export function radiusCircle(
	center: Coordinates,
	radiusKm: number,
	segments = circleSegments,
): PolygonFeature | null {
	if (!validCoordinates(center)) return null;
	if (!Number.isFinite(radiusKm) || radiusKm <= 0) return null;
	const steps = Math.max(8, Math.round(segments));
	const angular = radiusKm / earthRadiusKm;
	const lat1 = (center.lat * Math.PI) / 180;
	const lon1 = (center.lon * Math.PI) / 180;
	const ring: [number, number][] = [];
	for (let index = 0; index <= steps; index += 1) {
		const bearing = (index / steps) * Math.PI * 2;
		const lat2 = Math.asin(
			Math.sin(lat1) * Math.cos(angular) +
				Math.cos(lat1) * Math.sin(angular) * Math.cos(bearing),
		);
		const lon2 =
			lon1 +
			Math.atan2(
				Math.sin(bearing) * Math.sin(angular) * Math.cos(lat1),
				Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2),
			);
		ring.push([wrapLongitude((lon2 * 180) / Math.PI), (lat2 * 180) / Math.PI]);
	}
	return {
		type: "Feature",
		properties: { role: "radius" satisfies Role },
		geometry: { type: "Polygon", coordinates: [ring] },
	};
}

/**
 * The two radius circles compared in the analysis screen: the first two centres
 * only, so a longer list cannot silently stack a third circle on the map.
 */
export function radiusCircles(
	centers: readonly Coordinates[],
	radiusKm: number,
): PolygonFeature[] {
	return centers
		.filter(validCoordinates)
		.slice(0, 2)
		.map((center) => radiusCircle(center, radiusKm))
		.filter((circle): circle is PolygonFeature => circle !== null);
}

/** Area of a survey polygon in km², projected at its mean latitude. */
export function polygonAreaKm2(points: readonly Coordinates[]): number {
	const valid = points.filter(validCoordinates);
	if (valid.length < 3) return 0;
	const meanLat =
		valid.reduce((sum, point) => sum + point.lat, 0) / valid.length;
	const lonKm = 111.32 * Math.cos((meanLat * Math.PI) / 180);
	const latKm = 110.574;
	let twice = 0;
	for (let index = 0; index < valid.length; index += 1) {
		const current = valid[index];
		const next = valid[(index + 1) % valid.length];
		twice +=
			current.lon * lonKm * (next.lat * latKm) -
			next.lon * lonKm * (current.lat * latKm);
	}
	return Math.abs(twice) / 2;
}

/* ------------------------------------------------------------------- copy */

const decimal = (locale: Locale, maximumFractionDigits: number) =>
	new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
		maximumFractionDigits,
	});

/** Distance with its unit: metres below 1 km, kilometres above. */
export function formatDistance(km: number, locale: Locale): string {
	if (!Number.isFinite(km) || km < 0) return "—";
	if (km < 1) return `${decimal(locale, 0).format(km * 1000)} m`;
	return `${decimal(locale, 2).format(km)} km`;
}

/** Survey area with its unit: square metres below 0.01 km², else km². */
export function formatArea(km2: number, locale: Locale): string {
	if (!Number.isFinite(km2) || km2 < 0) return "—";
	if (km2 < 0.01) return `${decimal(locale, 0).format(km2 * 1_000_000)} m²`;
	return `${decimal(locale, 2).format(km2)} km²`;
}

/**
 * Copied coordinates name each value, latitude first, with plain decimal points
 * so the text pastes into another tool. GeoJSON order is documented separately.
 */
export function coordinateLabel(
	coordinates: Coordinates,
	locale: Locale,
): string {
	const lat = coordinates.lat.toFixed(5);
	const lon = coordinates.lon.toFixed(5);
	return locale === "vi"
		? `Vĩ độ ${lat}, Kinh độ ${lon}`
		: `Latitude ${lat}, Longitude ${lon}`;
}

export const geojsonOrderNote = {
	vi: "GeoJSON ghi kinh độ trước, vĩ độ sau.",
	en: "GeoJSON keeps longitude before latitude.",
} satisfies Record<Locale, string>;

/** Parses one typed point; accepts a comma decimal and rejects out-of-range. */
export function parseCoordinate(
	lonText: string,
	latText: string,
): Coordinates | null {
	const read = (text: string) => Number(text.trim().replace(",", "."));
	const lon = read(lonText);
	const lat = read(latText);
	if (lonText.trim() === "" || latText.trim() === "") return null;
	const coordinates = { lon, lat };
	return validCoordinates(coordinates) ? coordinates : null;
}

/* ------------------------------------------------------------------ scale */

/** The projection calls the scale bar needs; a real WeMap instance has them. */
export type MapProjection = Pick<WemapMap, "unproject">;

const scaleSteps = [
	10, 20, 50, 100, 200, 500, 1_000, 2_000, 5_000, 10_000, 20_000, 50_000,
	100_000,
];

export type ScaleBar = { meters: number; widthPx: number; label: string };

/**
 * Round bar length read from the live projection, so it stays right at every
 * zoom. A disposed or unloaded map returns null instead of a wrong bar.
 */
export function scaleBar(
	map: MapProjection,
	maxPx: number,
	locale: Locale,
): ScaleBar | null {
	let metersPerPixel: number;
	try {
		const west = map.unproject([0, 0]);
		const east = map.unproject([100, 0]);
		const a = { lon: west.lng, lat: west.lat };
		const b = { lon: east.lng, lat: east.lat };
		if (!validCoordinates(a) || !validCoordinates(b)) return null;
		metersPerPixel = (distanceKm(a, b) * 1000) / 100;
	} catch {
		return null;
	}
	if (!Number.isFinite(metersPerPixel) || metersPerPixel <= 0) return null;
	const fitting = scaleSteps.filter(
		(meters) => meters / metersPerPixel <= maxPx,
	);
	const meters = fitting.at(-1) ?? scaleSteps[0];
	return {
		meters,
		widthPx: meters / metersPerPixel,
		label: formatDistance(meters / 1000, locale),
	};
}

/** Pointer position in WGS84; null when the map cannot project it. */
export function screenCoordinates(
	map: MapProjection,
	x: number,
	y: number,
): Coordinates | null {
	try {
		const point = map.unproject([x, y]);
		const coordinates = { lon: point.lng, lat: point.lat };
		return validCoordinates(coordinates) ? coordinates : null;
	} catch {
		return null;
	}
}

/* --------------------------------------------------------------- overlays */

/**
 * Props the Huế workspace hands to `HueTools`. Declared in this pure module so
 * the client entry file only exports the component.
 */
export type HueToolsProps = {
	/** The live WeMap instance from `HueMap`; null while it loads or fails. */
	map: WemapMap | null;
	/** Radius centre, or the first measured point, handed to the analysis. */
	onCenter: (center: Coordinates) => void;
	onClearCenters?: () => void;
	/** Finished survey polygon in GeoJSON order; empty after a cancel. */
	onPolygon: (points: Coordinates[]) => void;
	radiusKm: number;
	onRadius: (km: number) => void;
	locale: Locale;
};

export type ToolDraft = {
	measure?: readonly Coordinates[];
	/** Polygon still being drawn, drawn dashed. */
	polygon?: readonly Coordinates[];
	/** Finished survey polygon, drawn solid. */
	committedPolygon?: readonly Coordinates[] | null;
	radiusCenter?: Coordinates | null;
	radiusKm?: number;
};

/** Everything the toolbar draws, in one GeoJSON collection. */
export function toolCollection(draft: ToolDraft): FeatureCollection {
	const features: GeoJSON.Feature[] = [];
	const measure = measureLine(draft.measure ?? []);
	if (measure) features.push(measure);
	const committed = surveyPolygon(draft.committedPolygon ?? []);
	if (committed) features.push(committed);
	const drawing = surveyPolygon(draft.polygon ?? []);
	if (drawing)
		features.push({ ...drawing, properties: { role: "draft" satisfies Role } });
	const circle = draft.radiusCenter
		? radiusCircle(draft.radiusCenter, draft.radiusKm ?? 0)
		: null;
	if (circle) features.push(circle);
	return { type: "FeatureCollection", features };
}

export type SurveyOverlays = {
	polygon?: readonly Coordinates[] | null;
	centers?: readonly Coordinates[];
	radiusKm?: number;
};

/** A survey polygon plus up to two radius circles, for the analysis screens. */
export function surveyOverlays(options: SurveyOverlays): FeatureCollection {
	const features: GeoJSON.Feature[] = [];
	const polygon = surveyPolygon(options.polygon ?? []);
	if (polygon) features.push(polygon);
	for (const [index, circle] of radiusCircles(
		options.centers ?? [],
		options.radiusKm ?? 0,
	).entries())
		features.push({ ...circle, properties: { role: "radius", index } });
	return { type: "FeatureCollection", features };
}

type SourceSpec = Parameters<WemapMap["addSource"]>[1];
type LayerSpec = Parameters<WemapMap["addLayer"]>[0];

const lineColor: WemapExpression = [
	"match",
	["get", "role"],
	"measure",
	toolColors.measure,
	"radius",
	toolColors.radius,
	"draft",
	toolColors.draft,
	toolColors.survey,
];
const lineWidth: WemapExpression = [
	"match",
	["get", "role"],
	"measure",
	2.5,
	"radius",
	1.5,
	1.75,
];

type WemapExpression = readonly unknown[];

function lineLayer(
	id: string,
	source: string,
	filter: WemapExpression | null,
	dashed: boolean,
): LayerSpec {
	const paint: {
		"line-color": WemapExpression;
		"line-width": WemapExpression;
		"line-dasharray"?: number[];
	} = { "line-color": lineColor, "line-width": lineWidth };
	if (dashed) paint["line-dasharray"] = [2, 1.5];
	const layer: {
		id: string;
		type: string;
		source: string;
		layout: Record<string, string>;
		paint: typeof paint;
		filter?: WemapExpression;
	} = {
		id,
		type: "line",
		source,
		layout: { "line-join": "round", "line-cap": "round" },
		paint,
	};
	if (filter) layer.filter = filter;
	// SAFETY: the literal above is the documented line layer schema; the SDK keeps
	// its layer spec type private in the bundled declaration file.
	return layer as unknown as LayerSpec;
}

function fillLayer(id: string, source: string): LayerSpec {
	// SAFETY: a fill layer literal with the documented paint keys, which is what
	// the SDK accepts; its own layer type is not exported.
	return {
		id,
		type: "fill",
		source,
		filter: ["==", ["geometry-type"], "Polygon"],
		paint: {
			"fill-color": toolColors.survey,
			"fill-opacity": 0.14,
		},
	} as unknown as LayerSpec;
}

/** Adds the fill and outline layers once; a map that already has them is left alone. */
function ensureLayers(map: WemapMap, source: string, prefix: string): void {
	if (!map.getLayer(`${prefix}-fill`))
		map.addLayer(fillLayer(`${prefix}-fill`, source));
	if (!map.getLayer(`${prefix}-line`))
		map.addLayer(lineLayer(`${prefix}-line`, source, null, false));
	if (prefix === toolsPrefix && !map.getLayer(draftLayerId))
		map.addLayer(
			lineLayer(draftLayerId, source, ["==", ["get", "role"], "draft"], true),
		);
}

function writeCollection(
	map: WemapMap,
	source: string,
	prefix: string,
	collection: FeatureCollection,
): void {
	// A map that is loading or already disposed must not throw out of a tool click.
	try {
		const existing = map.getSource(source) as
			| { setData?: (data: FeatureCollection) => void }
			| undefined;
		if (existing) {
			existing.setData?.(collection);
			return;
		}
		// SAFETY: a GeoJSON source is exactly what the SDK's addSource takes; only
		// the SDK's matching type is private.
		map.addSource(source, {
			type: "geojson",
			data: collection,
		} as unknown as SourceSpec);
		ensureLayers(map, source, prefix);
	} catch {
		return;
	}
}

/** Draws the toolbar draft (measure, polygon, radius) on the live map. */
export function setToolCollection(
	map: WemapMap | null,
	collection: FeatureCollection,
): void {
	if (!map) return;
	writeCollection(map, toolsSourceId, toolsPrefix, collection);
}

/** Clears the toolbar overlay; layers stay so the next draw is instant. */
export function clearToolCollection(map: WemapMap | null): void {
	setToolCollection(map, emptyCollection);
}

/** Draws a survey polygon and its two radius circles for the analysis screens. */
export function drawSurvey(
	map: WemapMap | null,
	options: SurveyOverlays,
): void {
	if (!map) return;
	writeCollection(map, surveySourceId, surveyPrefix, surveyOverlays(options));
}

export function clearSurvey(map: WemapMap | null): void {
	if (!map) return;
	writeCollection(map, surveySourceId, surveyPrefix, emptyCollection);
}
