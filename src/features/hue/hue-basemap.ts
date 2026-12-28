/**
 * Huế basemap: the WeMap bright style read through the existing same-origin
 * proxy at /api/site-visit/wemap, so no token or third-party host reaches the
 * browser. Only geometry layers are kept; see `hueBasemapLayers`.
 */
import type { StyleSpecification } from "maplibre-gl";
import { loadWemapStyle } from "../map/wemap-basemap";
import { googleMapsCredits } from "./google-maps";
import { NEUTRAL_RASTER_PAINT } from "./hue-display-policy";
import { hueAtlasInkPalette, hueHuongGiangPalette } from "./hue-map-palette";
import type { MapEngine } from "./model";
import { hueBuildingsAttribution } from "./pmtiles-buildings";

/**
 * The proxy rejects vector tiles above z14, so every source stops there:
 * asking for z15 would only produce 404s and blank streets.
 */
export const hueBasemapMaxZoom = 14;

export const hueBasemapAttribution = {
	href: "https://docs.wemap.asia/web-sdk",
	vi: "Nền: WeMap · © OpenStreetMap contributors",
	en: "Basemap: WeMap · © OpenStreetMap contributors",
} as const;

export const vietmapBasemapAttribution = {
	href: "https://maps.vietmap.vn/",
	vi: "Nền: VIETMAP · dữ liệu bản đồ Việt Nam",
	en: "Basemap: VIETMAP · Vietnam map data",
} as const;

/** Everything the map page footer has to credit, with where it can be read. */
export type HueMapCredit = { label: string; href: string };

export type HueMapCreditsOptions = {
	locale: "vi" | "en";
	/** Which renderer drew the canvas: MapLibre or the WeMap SDK. */
	engine: MapEngine;
	/** True only while the proxied WeMap basemap tiles are actually drawn. */
	wemapBasemap?: boolean;
	/** True only while the proxied VIETMAP basemap tiles are actually drawn. */
	vietmapBasemap?: boolean;
	/** True only while an optional Microsoft Buildings PMTiles layer is mounted. */
	pmtilesBuildings?: boolean;
	/** True only while the opt-in Google canvas draws beneath the data layers. */
	googleMaps?: boolean;
};

/**
 * The credit these two extracts require, ODbL 1.0. Wire it beside the basemap
 * credit so the local layers are attributed wherever they are drawn.
 */
export const hueLocalContextAttribution = {
	href: "https://www.openstreetmap.org/copyright",
	vi: "Nền địa phương: © OpenStreetMap contributors · ODbL 1.0",
	en: "Local context: © OpenStreetMap contributors · ODbL 1.0",
} as const;

const hueCreditHrefs = {
	overture: "/hue/CDLA-Permissive-2.0.txt",
	osm: "https://www.openstreetmap.org/copyright",
	boundaries: "https://data.humdata.org/dataset/cod-ab-vnm",
	population: "https://sapnhap.bando.com.vn/",
	maplibre: "https://maplibre.org/",
} as const;

/**
 * The footer credit list. Sources are always named; a renderer is named only
 * when it actually drew something, so a plain local basemap never credits a
 * vendor whose tiles are absent.
 */
export function hueMapCredits({
	locale,
	engine,
	wemapBasemap = false,
	vietmapBasemap = false,
	pmtilesBuildings = false,
	googleMaps = false,
}: HueMapCreditsOptions): HueMapCredit[] {
	const credits: HueMapCredit[] = [
		{
			label:
				engine === "maplibre"
					? hueLocalContextAttribution[locale]
					: "© OpenStreetMap contributors · ODbL 1.0",
			href: hueCreditHrefs.osm,
		},
		{
			label: "Overture Places · CDLA-Permissive-2.0",
			href: hueCreditHrefs.overture,
		},
		{
			label:
				locale === "vi"
					? "Ranh giới: OCHA HDX · CC BY 3.0 IGO"
					: "Boundaries: OCHA HDX · CC BY 3.0 IGO",
			href: hueCreditHrefs.boundaries,
		},
		{
			label:
				locale === "vi"
					? "Dân số: hồ sơ sắp xếp"
					: "Population: arrangement profiles",
			href: hueCreditHrefs.population,
		},
	];
	if (engine === "maplibre")
		credits.push({
			label: "MapLibre GL · BSD 3-Clause",
			href: hueCreditHrefs.maplibre,
		});
	if (wemapBasemap)
		credits.push({
			label: hueBasemapAttribution[locale],
			href: hueBasemapAttribution.href,
		});
	if (vietmapBasemap)
		credits.push({
			label: vietmapBasemapAttribution[locale],
			href: vietmapBasemapAttribution.href,
		});
	if (pmtilesBuildings)
		credits.push({
			label: hueBuildingsAttribution[locale],
			href: hueBuildingsAttribution.href,
		});
	// The API draws Google's own logo inside its canvas; this is the page's credit.
	if (googleMaps) credits.push(googleMapsCredits(locale));
	return credits;
}

type StyleLayer = StyleSpecification["layers"][number];
type StyleSource = Record<string, unknown>;

/** Vector sources only, capped at the proxy's tile zoom limit. */
export function hueBasemapSources(
	style: StyleSpecification,
): Record<string, StyleSource> {
	const sources: Record<string, StyleSource> = {};
	for (const [id, source] of Object.entries(
		style.sources as Record<string, StyleSource>,
	)) {
		if (
			source.type !== "vector" ||
			source.url ||
			!Array.isArray(source.tiles) ||
			!source.tiles.length
		)
			continue;
		const origin = typeof window === "undefined" ? "" : window.location.origin;
		if (
			!source.tiles.every(
				(tile: unknown) =>
					typeof tile === "string" &&
					/^\/api\/site-visit\/wemap\/data\/(vietnam|natural-earth)\/\{z\}\/\{x\}\/\{y\}\.pbf$/.test(
						origin && tile.startsWith(origin)
							? tile.slice(origin.length)
							: tile,
					),
			)
		)
			continue;
		const maxzoom =
			typeof source.maxzoom === "number" ? source.maxzoom : hueBasemapMaxZoom;
		sources[id] = {
			// The SDK treats a present but undefined bounds property as an invalid tile extent.
			...Object.fromEntries(
				Object.entries(source).filter(([, value]) => value !== undefined),
			),
			maxzoom: Math.min(hueBasemapMaxZoom, maxzoom),
		};
	}
	return sources;
}

/**
 * Street geometry only: the bright style's own labels are dropped so ward,
 * street, POI and company labels never appear twice on the same map, and a
 * symbol-free basemap needs no sprite sheet.
 */
export function hueBasemapLayers(style: StyleSpecification): StyleLayer[] {
	return style.layers.filter(
		(layer) => layer.type !== "symbol" && layer.type !== "background",
	);
}

export type HueBasemapStyle = {
	sources: Record<string, StyleSource>;
	layers: StyleLayer[];
};

/** The basemap modes of the layers switcher (§2.3). */
export const hueMapModes = ["light", "dark", "3d", "minimal"] as const;
export type HueMapMode = (typeof hueMapModes)[number];

/**
 * One colour per basemap role. A null role keeps the vendor's own paint, so
 * the bright mode only lifts the river, the parks and the thoroughfares.
 */
export type HueBasemapPalette = {
	background: string | null;
	water: string | null;
	park: string | null;
	road: string | null;
	roadCasing: string | null;
	building: string | null;
	buildingOutline: string | null;
	land: string | null;
	boundary: string | null;
};

/** §2.3.1: Hương Giang light — jade water, quiet streets, provider land untouched. */
const hueLightPalette: HueBasemapPalette = {
	background: null,
	water: hueHuongGiangPalette.water,
	park: hueHuongGiangPalette.park,
	road: hueHuongGiangPalette.road,
	roadCasing: hueHuongGiangPalette.roadCasing,
	building: null,
	buildingOutline: null,
	land: null,
	boundary: null,
};

export const hueBasemapPalettes = {
	light: hueLightPalette,
	"3d": { ...hueLightPalette, water: "#61b4b2" },
	// §2.3.2: Huế Atlas ink — ink ground, pale ink, cyan river, no extra style URL.
	dark: {
		background: hueAtlasInkPalette.paper,
		water: hueAtlasInkPalette.water,
		park: hueAtlasInkPalette.park,
		road: hueAtlasInkPalette.road,
		roadCasing: hueAtlasInkPalette.roadCasing,
		building: hueAtlasInkPalette.building,
		buildingOutline: hueAtlasInkPalette.buildingOutline,
		land: hueAtlasInkPalette.land,
		boundary: hueAtlasInkPalette.boundary,
	},
	// §2.3.4: the analysis basemap, desaturated so the 40-unit choropleth wins.
	minimal: {
		background: "#fbfbf9",
		water: "#e8eef3",
		park: "#eef1e9",
		road: "#efefea",
		roadCasing: "#dcded8",
		building: "#f0f0ec",
		buildingOutline: "#e2e3dd",
		land: "#f5f5f1",
		boundary: "#c8c9c4",
	},
} as const satisfies Record<HueMapMode, HueBasemapPalette>;

/** §2.3.3: only the 3D mode tilts the camera; every other mode stays flat. */
export function hueModeCamera(mode: HueMapMode): {
	pitch: number;
	bearing: number;
} {
	return mode === "3d" ? { pitch: 52, bearing: -18 } : { pitch: 0, bearing: 0 };
}

/** The basemap credit for a mode: the tiles are the same proxied WeMap ones. */
export function hueBasemapAttributionFor(mode: HueMapMode): {
	href: string;
	vi: string;
	en: string;
} {
	const scale = {
		light: "Nền",
		dark: "Nền tối",
		"3d": "Nền 3D",
		minimal: "Nền tối giản",
	}[mode];
	const label = {
		light: "Basemap",
		dark: "Dark basemap",
		"3d": "3D basemap",
		minimal: "Minimal basemap",
	}[mode];
	return {
		href: hueBasemapAttribution.href,
		vi: `${scale}: WeMap · © OpenStreetMap contributors`,
		en: `${label}: WeMap · © OpenStreetMap contributors`,
	};
}

/** A paint value: a colour literal, an expression array, or legacy stops. */
type HuePaintValue =
	| string
	| number
	| boolean
	| null
	| readonly HuePaintValue[]
	| { readonly [key: string]: HuePaintValue };

/**
 * What a dark basemap paints a layer it has no role for. The proxied style names
 * dozens of fill and line layers; the ones outside the six roles kept their own
 * bright colour and left a pale patch on the dark canvas at mid zoom.
 */
export const hueDarkFallbackPaint = {
	fill: hueAtlasInkPalette.fallbackFill,
	line: hueAtlasInkPalette.fallbackLine,
} as const;

const hueWaterSourceLayers = new Set(["water", "waterway", "ocean", "lakes"]);
const hueLandSourceLayers = new Set(["landuse", "landcover", "land"]);
const hueRoadSourceLayers = new Set(["transportation", "aeroway"]);

type HueBasemapGroup =
	| "background"
	| "water"
	| "park"
	| "building"
	| "boundary"
	| "road"
	| "land";

function hueLayerSource(layer: StyleLayer): string {
	return (layer as { "source-layer"?: string })["source-layer"] ?? "";
}

function hueLayerGroup(layer: StyleLayer): HueBasemapGroup | null {
	if (layer.type === "background") return "background";
	const sourceLayer = hueLayerSource(layer);
	const id = layer.id;
	if (id.includes("water") || hueWaterSourceLayers.has(sourceLayer))
		return "water";
	if (id.includes("park") || sourceLayer === "park") return "park";
	if (sourceLayer === "building" || id.startsWith("building"))
		return "building";
	if (sourceLayer === "boundary" || id.startsWith("boundary"))
		return "boundary";
	if (
		hueRoadSourceLayers.has(sourceLayer) ||
		id.startsWith("highway-") ||
		id.includes("railway")
	)
		return "road";
	if (hueLandSourceLayers.has(sourceLayer)) return "land";
	return null;
}

/** The casing and footpath strokes sit behind the carriageway colours. */
function hueIsRoadCasing(layer: StyleLayer): boolean {
	return /cas(?:ing)?|-path-|-hatching/.test(layer.id);
}

/**
 * Which palette role a proxied layer paints, read from the WeMap style's own
 * ids and `source-layer`s. An unrecognised layer keeps its vendor colour.
 */
function hueLayerRole(
	layer: StyleLayer,
	paintKey: string,
): keyof HueBasemapPalette | null {
	const group = hueLayerGroup(layer);
	if (group === null) return null;
	if (group === "road") return hueIsRoadCasing(layer) ? "roadCasing" : "road";
	if (group === "building")
		// A stroke is an edge, not a roof: a building's outline layer took the fill
		// role and painted its edges in the roof's tone on the dark canvas.
		return paintKey.includes("outline") || layer.type === "line"
			? "buildingOutline"
			: "building";
	return group;
}

/** A CSS colour literal: hex, rgb()/rgba(), hsl()/hsla() or `transparent`. */
function hueIsColor(value: string): boolean {
	return (
		/^#[0-9a-f]{3,8}$/i.test(value) ||
		/^(?:rgb|hsl)a?\(/i.test(value) ||
		value === "transparent"
	);
}

/** Recolours every colour literal in a paint value, keeping expressions intact. */
function hueRecolor(value: HuePaintValue, color: string): HuePaintValue {
	if (typeof value === "string") return hueIsColor(value) ? color : value;
	if (Array.isArray(value)) return value.map((item) => hueRecolor(item, color));
	if (value && typeof value === "object") {
		const recoloured: Record<string, HuePaintValue> = {};
		for (const [key, entry] of Object.entries(value))
			recoloured[key] = hueRecolor(entry, color);
		return recoloured;
	}
	return value;
}

/**
 * A legacy zoom-stop value is flattened to one tone, so a dark basemap does not
 * keep bright buildings at z16. Expressions keep their structure.
 */
function huePaintColor(value: HuePaintValue, color: string): HuePaintValue {
	if (
		value &&
		typeof value === "object" &&
		!Array.isArray(value) &&
		Array.isArray((value as { stops?: unknown }).stops)
	)
		return color;
	return hueRecolor(value, color);
}

/** The dark tone an unclassified layer takes, or null when it has no fill/line. */
function hueDarkFallback(type: string, paintKey: string): string | null {
	if (type === "fill" || paintKey.startsWith("fill-"))
		return hueDarkFallbackPaint.fill;
	if (type === "line" || paintKey.startsWith("line-"))
		return hueDarkFallbackPaint.line;
	return null;
}

const RASTER_PAINT_OVERRIDE_KEYS = [
	"raster-saturation",
	"raster-contrast",
	"raster-brightness-min",
	"raster-brightness-max",
	"raster-resampling",
	"raster-fade-duration",
] as const;

function hasRasterPaintOverrides(
	paint: Record<string, unknown> | undefined,
): boolean {
	if (!paint) return false;
	if (
		"raster-opacity" in paint &&
		paint["raster-opacity"] !== NEUTRAL_RASTER_PAINT["raster-opacity"]
	) {
		return true;
	}
	return RASTER_PAINT_OVERRIDE_KEYS.some((key) => key in paint);
}

/**
 * Recolours the proxied basemap for a mode. Sources are handed back untouched:
 * a mode never adds a style URL, a token or a third-party host.
 */
export function hueModeStyle(
	base: HueBasemapStyle,
	mode: HueMapMode | "original",
	options?: { explicitNeutralRaster?: boolean },
): HueBasemapStyle {
	const resolvedMode: HueMapMode = mode === "original" ? "light" : mode;
	const palette = hueBasemapPalettes[resolvedMode];
	return {
		sources: base.sources,
		layers: base.layers.map((layer) => {
			if (layer.type === "raster") {
				const paint = (layer as { paint?: Record<string, unknown> }).paint;
				if (resolvedMode === "minimal") {
					return {
						...layer,
						paint: {
							...paint,
							...NEUTRAL_RASTER_PAINT,
							"raster-saturation": -0.75,
							"raster-brightness-min": 0.12,
							"raster-contrast": -0.15,
							"raster-opacity": 0.88,
						},
					} as StyleLayer;
				}
				if (resolvedMode === "dark") {
					return {
						...layer,
						paint: {
							...paint,
							...NEUTRAL_RASTER_PAINT,
							"raster-saturation": -0.65,
							"raster-brightness-max": 0.45,
							"raster-contrast": 0.15,
							"raster-opacity": 0.85,
						},
					} as StyleLayer;
				}
				if (
					mode === "original" ||
					options?.explicitNeutralRaster ||
					hasRasterPaintOverrides(paint)
				) {
					return {
						...layer,
						paint: {
							...paint,
							...NEUTRAL_RASTER_PAINT,
						},
					} as StyleLayer;
				}
				return layer;
			}
			const paint = (layer as { paint?: Record<string, unknown> }).paint;
			if (!paint) return layer;
			let recoloured: Record<string, unknown> | null = null;
			for (const [key, value] of Object.entries(paint)) {
				if (!key.endsWith("-color")) continue;
				const role = hueLayerRole(layer, key);
				const color = role
					? palette[role]
					: resolvedMode === "dark"
						? hueDarkFallback(layer.type, key)
						: null;
				if (!color) continue;
				recoloured ??= { ...paint };
				recoloured[key] = huePaintColor(value as HuePaintValue, color);
			}
			return recoloured
				? ({ ...layer, paint: recoloured } as StyleLayer)
				: layer;
		}),
	};
}

/** Include the city overview, which fits below z9 on laptop screens. */
export const hueWardExtrusionMinZoom = 7;
export const hueWardExtrusionMaxZoom = 14.5;

/**
 * §2.3.3: above z14.5 the blocks come from the proxied WeMap `building` layer.
 * The proxy still stops at z14, so the SDK overscales that tile at z15–19; the
 * layer needs no `maxzoom` and the source needs no change.
 */
export const hueBuildingExtrusionMinZoom = 14.5;

/**
 * The 40 ward blocks, painted over the ward polygons. `hueHeight` is the real
 * density-derived height computed by `hueWardExtrusionFeatures`.
 */
export function hueWardExtrusionLayer(
	source: string,
	visible = true,
): StyleLayer {
	const spec = {
		id: "hue-wards-extrusion",
		type: "fill-extrusion",
		source,
		minzoom: hueWardExtrusionMinZoom,
		maxzoom: hueWardExtrusionMaxZoom,
		layout: { visibility: visible ? "visible" : "none" },
		paint: {
			"fill-extrusion-color": ["coalesce", ["get", "fillColor"], "#3f9e95"],
			"fill-extrusion-height": [
				"coalesce",
				["to-number", ["get", "hueHeight"]],
				0,
			],
			"fill-extrusion-base": 0,
			"fill-extrusion-opacity": 0.78,
		},
	};
	// SAFETY: the SDK's StyleLayer union omits fill-extrusion, so this is
	// MapLibre's documented extrusion spec under the SDK's structural overload.
	return spec as unknown as StyleLayer;
}

/** Cool source heights, warm illustrative storeys. Untagged footprints stay flat. */
export function hueBuildingRelief(
	height: unknown[],
	estimated: boolean | unknown[] = false,
) {
	const grade = (low: string, high: string) => [
		"interpolate",
		["linear"],
		height,
		0,
		low,
		32,
		high,
	];
	const source = grade("#97afc5", "#e0ebf5");
	const floors = grade("#c49c73", "#ffebc8");
	return {
		"fill-extrusion-color": Array.isArray(estimated)
			? ["case", estimated, floors, source]
			: estimated
				? floors
				: source,
		"fill-extrusion-height": height,
		"fill-extrusion-vertical-gradient": true,
		"fill-extrusion-opacity": 1,
	};
}

/**
 * 3D buildings straight from the proxied vector tile, using the `render_height`
 * and `render_min_height` its `building` layer carries. Null when no proxied
 * vector source is loaded, so an offline map keeps only the ward blocks.
 */
export function hueBuildingExtrusionLayer(
	source: string | undefined,
	visible = true,
): StyleLayer | null {
	if (!source) return null;
	const spec = {
		id: "hue-buildings-extrusion",
		filter: [">", ["to-number", ["get", "render_height"], 0], 0],
		type: "fill-extrusion",
		source,
		"source-layer": "building",
		minzoom: hueBuildingExtrusionMinZoom,
		layout: { visibility: visible ? "visible" : "none" },
		paint: {
			...hueBuildingRelief(["to-number", ["get", "render_height"], 0]),
			"fill-extrusion-base": [
				"max",
				0,
				["to-number", ["get", "render_min_height"], 0],
			],
		},
	};
	// SAFETY: same extrusion gap as the ward blocks; the source-layer and paint
	// keys are the ones the proxied WeMap building tile actually carries.
	return spec as unknown as StyleLayer;
}

/** Loads the proxied style and keeps only what the local data map can draw. */
export async function loadHueBasemap(
	signal?: AbortSignal,
): Promise<HueBasemapStyle> {
	const style = await loadWemapStyle(signal ?? new AbortController().signal);
	const sources = hueBasemapSources(style);
	const layers = hueBasemapLayers(style)
		.filter(
			(layer) =>
				"source" in layer &&
				typeof layer.source === "string" &&
				Object.hasOwn(sources, layer.source),
		)
		.map((layer) =>
			layer.type === "raster"
				? ({
						...layer,
						paint: {
							...(layer as { paint?: Record<string, unknown> }).paint,
							...NEUTRAL_RASTER_PAINT,
						},
					} as StyleLayer)
				: layer,
		);
	if (!layers.length) throw new Error("No proxied basemap layers");
	return { sources, layers };
}

const vietmapTilePathPattern =
	/^\/api\/hue\/vietmap\/(?:tiles\/(?:[a-z0-9][a-z0-9._-]{0,47}\/)?\{z\}\/\{x\}\/\{y\}\.pbf|raster\/(?:(?:tm|lm|dm)\/)?\{z\}\/\{x\}\/\{y\}\.png)$/i;

/** Validated same-origin VIETMAP vector/raster sources only (maxzoom <= 18). */
export function vietmapBasemapSources(
	style: StyleSpecification,
): Record<string, StyleSource> {
	const sources: Record<string, StyleSource> = {};
	const origin =
		typeof window === "undefined" || window.location.origin === "null"
			? ""
			: window.location.origin;
	for (const [id, source] of Object.entries(
		style.sources as Record<string, StyleSource>,
	)) {
		if (
			(source.type !== "vector" && source.type !== "raster") ||
			source.url ||
			!Array.isArray(source.tiles) ||
			!source.tiles.length
		)
			continue;
		const normalizedTiles: string[] = [];
		let valid = true;
		for (const tile of source.tiles) {
			if (typeof tile !== "string") {
				valid = false;
				break;
			}
			const path =
				origin && tile.startsWith(origin) ? tile.slice(origin.length) : tile;
			if (path.includes("..") || !vietmapTilePathPattern.test(path)) {
				valid = false;
				break;
			}
			normalizedTiles.push(origin ? `${origin}${path}` : path);
		}
		if (!valid) continue;
		const maxzoom = typeof source.maxzoom === "number" ? source.maxzoom : 18;
		sources[id] = {
			...Object.fromEntries(
				Object.entries(source).filter(([, value]) => value !== undefined),
			),
			tiles: normalizedTiles,
			maxzoom: Math.min(18, Math.max(0, maxzoom)),
		};
	}
	return sources;
}

/**
 * Loads the proxied VIETMAP style through `/api/hue/vietmap/style.json` so no
 * VIETMAP key or third-party host ever reaches the browser.
 */
export async function loadVietmapBasemap(
	signal?: AbortSignal,
): Promise<HueBasemapStyle> {
	const response = await fetch("/api/hue/vietmap/style.json", {
		signal: signal ?? AbortSignal.timeout(10_000),
		cache: "no-store",
	});
	if (!response.ok) throw new Error(`VIETMAP basemap HTTP ${response.status}`);
	const style = (await response.json()) as StyleSpecification;
	const sources = vietmapBasemapSources(style);
	const layers = hueBasemapLayers(style)
		.filter(
			(layer) =>
				"source" in layer &&
				typeof layer.source === "string" &&
				Object.hasOwn(sources, layer.source),
		)
		.map((layer) =>
			layer.type === "raster"
				? ({
						...layer,
						paint: {
							...(layer as { paint?: Record<string, unknown> }).paint,
							...NEUTRAL_RASTER_PAINT,
						},
					} as StyleLayer)
				: layer,
		);
	if (!layers.length) throw new Error("No proxied VIETMAP basemap layers");
	return { sources, layers };
}
