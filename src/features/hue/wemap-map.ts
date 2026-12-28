"use client";

import type { BBox, Feature, FeatureCollection, Geometry } from "geojson";
import {
	type HueBasemapStyle,
	type HueMapMode,
	hueBasemapPalettes,
	hueBuildingExtrusionLayer,
	hueModeCamera,
	hueModeStyle,
	hueWardExtrusionLayer,
	hueWardExtrusionMaxZoom,
	hueWardExtrusionMinZoom,
	loadHueBasemap,
	loadVietmapBasemap,
} from "./hue-basemap";
import {
	type BasemapSource,
	type HueDisplayPolicyResult,
	LEGACY_SELECTION_OUTLINE_COLOR,
	LEGACY_SELECTION_OUTLINE_WIDTH,
} from "./hue-display-policy";
import {
	HUE_ICON_SPECS,
	type HueSvgImageTarget,
	mapCategoryToIconKey,
	registerHueMapIcons,
} from "./hue-map-icons";
import { hueWardExtrusionFeatures } from "./hue-map-modes";
import {
	hueAtlasInkPalette,
	hueCoDoPalette,
	hueHuongGiangPalette,
} from "./hue-map-palette";
import {
	applyLocalContextDisplayPolicy,
	hueLocalContextLayerIds,
	installLocalContext,
	type LocalContextPolicyMapTarget,
} from "./local-context";
import {
	featuredLandmarkIds,
	featuredSealExpression,
	mapCompanyIconExpression,
	mapIconExpression,
	mapPoiKinds,
	registerMapIcons,
} from "./map-icons";
import {
	type Basemap,
	bands,
	colors,
	type Data,
	type Dataset,
	type Layer,
	type MapEngine,
	type PointMode,
	type Selection,
} from "./model";
import {
	applyPmtilesDisplayPolicy,
	extractHouseNumberFeatureCollection,
	hueDetailLayerIds,
	hueHouseNumberLayerSpec,
	hueHouseNumberPaint,
	hueHouseNumberSourceId,
	huePmtilesSourceId,
	installPmtilesBuildings,
	registerPmtilesProtocol,
	removePmtilesBuildings,
} from "./pmtiles-buildings";
import { kindLabel, type Locale, siteTypeLabel } from "./points";
import {
	alleyZoom,
	groupRoutes,
	type RoadRoute,
	routeOf,
	streetZoom,
} from "./roads";
import { SIGHT_SEAL_PALETTE } from "./sight-seal-art";
import { sightById } from "./sights-data";

// The whole renderer works from a local style: no WeMap style URL, no access
// token, no tiles. Only the GeoJSON in `data` reaches the canvas.
const wemapBackground = "#edf3f6";
export const wemapSelectionPaint = colors.alley;
export const wemapDefaultCenter: [number, number] = [107.5909, 16.4637];
const datasets: Dataset[] = ["city", "wards", "roads", "pois", "companies"];
const selectionSource = "hue-selection";
const hoverSource = "hue-hover";
/** Basemap layers are inserted under this one, i.e. under every data layer. */
const basemapAnchor = "hue-wards-fill";
/**
 * The local GeoJSON copy behind the 3D ward blocks. It keeps the real ward
 * heights, so the blocks draw with no tile and survive a failed basemap.
 */
export const hueWardExtrusionSourceId = "hue-wards-extrusion";
const emptyCollection: FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};

/** The thoroughfare ladder, shared by its stroke and the casing under it. */
const thoroughfareWidths: [number, number][] = [
	[8, 0.8],
	[12, 1.8],
	[16, 4],
];
const thoroughfareScale = 1.4;
/** Pixels of rim the casing shows around a thoroughfare. */
const wemapRoadCasingPad = 2.4;

const thoroughfares = [
	"motorway",
	"motorway_link",
	"trunk",
	"trunk_link",
	"primary",
	"primary_link",
	"secondary",
	"secondary_link",
];
/** A style expression array as the renderer accepts it. */
export type WemapExpression = readonly unknown[];

/** Ward fill by population, using the shared bands so the legend matches. */
export function wemapPopulationExpression(): WemapExpression {
	const step: unknown[] = [
		"step",
		["coalesce", ["get", "population"], 0],
		bands[0].color,
	];
	for (const band of bands.slice(1)) step.push(band.min, band.color);
	return step;
}

export const wemapDefaultFillOpacity = 0.82;

/**
 * A legend metric decorates each ward with `properties.fillColor` (CSS hex).
 * When present it wins; otherwise the population bands still paint the fill.
 * Contract: an invalid colour here is an SDK style error, so decorators must
 * hand over a hex string.
 */
export function wemapFillColorExpression(
	mode: HueMapMode = "light",
): WemapExpression {
	return [
		"coalesce",
		["get", "fillColor"],
		mode === "dark"
			? hueAtlasInkPalette.wardFallback
			: wemapPopulationExpression(),
	];
}

/** Clamps the optional opacity prop; a missing or non-finite value is ignored. */
export function wemapFillOpacity(value?: number): number {
	if (typeof value !== "number" || !Number.isFinite(value))
		return wemapDefaultFillOpacity;
	return Math.min(1, Math.max(0, value));
}

/**
 * What a dark basemap keeps of the choropleth: the ward outline and its label
 * carry the reading, so the population fill drops to a faint wash instead of
 * painting bright bands over the dark canvas.
 */
export const wemapDarkFillOpacity = 0.075;

/** The ward fill a mode actually paints, from the opacity the page asked for. */
export function wemapWardFillOpacity(
	opacity: number | undefined,
	mode: HueMapMode,
): number {
	const fill = wemapFillOpacity(opacity);
	return mode === "dark" ? Math.min(fill, wemapDarkFillOpacity) : fill;
}

/** Ward label colours per mode: a dark canvas needs a light label. */
export function wemapWardLabelPaint(mode: HueMapMode): {
	"text-color": string;
	"text-halo-color": string;
} {
	if (mode === "dark")
		return {
			"text-color": hueAtlasInkPalette.wardLabel,
			"text-halo-color": hueAtlasInkPalette.wardLabelHalo,
		};
	if (mode === "minimal")
		return { "text-color": "#0f2f45", "text-halo-color": "#ffffff" };
	return {
		"text-color": hueHuongGiangPalette.wardLabel,
		"text-halo-color": hueHuongGiangPalette.wardLabelHalo,
	};
}

/**
 * The ink of one road class per mode. The basemap is drawn under the ward
 * choropleth, so this network is the only thing that separates two streets at
 * core zoom: the classes need their own tone, not the same grey three times.
 */
export type WemapRoadInk = {
	/** The primary stroke, and the legend colour in the bright mode. */
	thoroughfare: string;
	/** The residential stroke under it. */
	street: string;
	/** The dashed kiệt and ngõ stroke. */
	alley: string;
	/** The rim drawn under a thoroughfare, darker than its own stroke. */
	casing: string;
};

/** §2.3: one ink per mode, so a mode switch is a repaint, not a new style. */
export function wemapRoadInk(mode: HueMapMode): WemapRoadInk {
	return mode === "dark"
		? {
				thoroughfare: hueAtlasInkPalette.road,
				// Not the ward rim and not the ward wash: a street has to be its own
				// class against both on the ink ground.
				street: hueAtlasInkPalette.street,
				alley: hueAtlasInkPalette.alley,
				casing: hueAtlasInkPalette.roadCasing,
			}
		: {
				thoroughfare: colors.roads,
				street: colors.roads,
				alley: colors.alley,
				casing: "#7a4a1c",
			};
}

/**
 * QA-03.2: the dark city overview. Across z8–11.5 the ward rims, the city outline
 * and the thoroughfares all sat within a few tones of the dark canvas, so the
 * whole province read as one black field with nothing to orient by. Each boundary
 * keeps a lifted tone over that band and hands back to the core ink by z13.
 */
export const hueDarkOverviewZoom = { from: 8, to: 11.5, core: 13 } as const;

/** The overview tones, pinned so one reading of the dark map matches another. */
export const hueDarkOverviewPaint = {
	/** Lighter than the core rim `hueBasemapPalettes.dark.boundary`. */
	wardLine: hueAtlasInkPalette.overviewWardLine,
	wardLineWidth: 1.25,
	cityLine: hueAtlasInkPalette.overviewCityLine,
	cityLineOpacity: 0.7,
	/** Between the casing and the rim: a street still reads as its own class. */
	thoroughfare: hueAtlasInkPalette.overviewThoroughfare,
} as const;

/** The overview tone across the band, then the core tone from z13 on. */
function overviewLadder<T>(core: T, overview: T): unknown[] {
	return [
		"interpolate",
		["linear"],
		["zoom"],
		hueDarkOverviewZoom.from,
		overview,
		hueDarkOverviewZoom.to,
		overview,
		hueDarkOverviewZoom.core,
		core,
	];
}

/** Ward rim ink: the dark mode lifts it over the overview, bright modes are flat. */
export function wemapWardLineColor(mode: HueMapMode): string | WemapExpression {
	return mode === "dark"
		? overviewLadder(
				hueBasemapPalettes.dark.boundary,
				hueDarkOverviewPaint.wardLine,
			)
		: colors.wards;
}

/** The overview rim is heavier, so 40 boundaries survive the zoomed-out canvas. */
export function wemapWardLineWidth(mode: HueMapMode): WemapExpression {
	const core = widthByZoom(
		[
			[9, 0.6],
			[14, 1.8],
		],
		1,
	);
	if (mode !== "dark") return core;
	return [
		"interpolate",
		["linear"],
		["zoom"],
		hueDarkOverviewZoom.from,
		hueDarkOverviewPaint.wardLineWidth,
		hueDarkOverviewZoom.to,
		hueDarkOverviewPaint.wardLineWidth,
		// The core ladder the bright mode ships, so the rim keeps one weight there.
		14,
		1.8,
	];
}

/** The city outline keeps a cool blue over the overview and its ink at the core. */
export function wemapCityLineColor(mode: HueMapMode): string | WemapExpression {
	return mode === "dark"
		? overviewLadder(hueAtlasInkPalette.cityLine, hueDarkOverviewPaint.cityLine)
		: colors.city;
}

/** Opacity that matches the outline it carries: visible, never opaque. */
export function wemapCityLineOpacity(
	mode: HueMapMode,
): number | WemapExpression {
	return mode === "dark"
		? overviewLadder(0.95, hueDarkOverviewPaint.cityLineOpacity)
		: 0.95;
}

/** A thoroughfare keeps its own tone between the dark casing and the ward rim. */
export function wemapThoroughfareColor(
	mode: HueMapMode,
): string | WemapExpression {
	return mode === "dark"
		? overviewLadder(
				wemapRoadInk("dark").thoroughfare,
				hueDarkOverviewPaint.thoroughfare,
			)
		: colors.roads;
}

/**
 * §2.3.3 ward block heights on screen. The source carries the real density
 * height (0–80 m), which is under a pixel across the city, so the drawn height is
 * scaled for reading. Ground metres per pixel halve with every zoom level, so the
 * factor halves with it (an exponential ramp): a ward block keeps one legible
 * screen height instead of becoming a wall at street zoom or vanishing citywide.
 * The factor is a display choice only: `hueHeight`, and the density ranking it
 * encodes, stay untouched. `zoom` has to be the top-level interpolation input,
 * which is why the factor multiplies inside each stop.
 */
export function hueWardHeightExpression(): WemapExpression {
	const height = ["coalesce", ["to-number", ["get", "hueHeight"]], 0];
	return [
		"interpolate",
		["exponential", 0.5],
		["zoom"],
		hueWardExtrusionMinZoom,
		["*", height, 55 * 2 ** (9 - hueWardExtrusionMinZoom)],
		hueWardExtrusionMaxZoom,
		["*", height, 55 * 2 ** (9 - hueWardExtrusionMaxZoom)],
	];
}

/** The basemap source that carries the WeMap `building` layer, if proxied. */
export function hueBuildingSourceId(
	style: HueBasemapStyle | null,
): string | undefined {
	if (!style) return undefined;
	for (const layer of style.layers) {
		const spec = layer as { source?: unknown; "source-layer"?: string };
		if (spec["source-layer"] !== "building") continue;
		const id = typeof spec.source === "string" ? spec.source : null;
		if (id && Object.hasOwn(style.sources, id)) return id;
	}
	return undefined;
}

/** Basemap choices rendered on the Huế map: local, proxied WeMap, or optional proxied VIETMAP. */
export type HueBasemapKind = Basemap | "vietmap";

/** The local and vector footprints both cover the modelled gate. */
export function hueLandmarkBuildingFilter(field: "levels" | "render_height") {
	return [
		"all",
		[">", ["to-number", ["get", field], 0], 0],
		[
			">",
			["distance", { type: "Point", coordinates: [107.5791654, 16.4677071] }],
			12,
		],
	];
}

export type HueBasemapPlan = {
	/** Basemap layers, drawn in order under every data layer. */
	layers: HueBasemapStyle["layers"];
	/** 3D blocks, above the basemap and the flat choropleth, under the streets. */
	extrusions: HueBasemapStyle["layers"];
	camera: { pitch: number; bearing: number };
};

/**
 * What a (basemap kind, mode) pair draws. Kept pure so a mode switch, a failed
 * style and the offline local basemap are all one plan, in one layer order.
 */
export function hueBasemapPlan(
	kind: HueBasemapKind,
	mode: HueMapMode,
	style: HueBasemapStyle | null,
): HueBasemapPlan {
	const online = kind === "wemap" || kind === "vietmap";
	const layers = online && style ? hueModeStyle(style, mode).layers : [];
	const extrusions: HueBasemapStyle["layers"] = [];
	if (mode === "3d") {
		extrusions.push(hueWardExtrusionLayer(hueWardExtrusionSourceId));
		const buildings = hueBuildingExtrusionLayer(
			online ? hueBuildingSourceId(style) : undefined,
		);
		if (buildings) extrusions.push(buildings);
	}
	return { layers, extrusions, camera: hueModeCamera(mode) };
}

/**
 * The canvas fill. Transparent only while another basemap (the opt-in Google
 * canvas) is mounted behind this one, so its tiles show through the data layers
 * instead of being covered by the mode's own colour.
 */
export function hueBackdropColor(
	mode: HueMapMode,
	transparent = false,
): string {
	if (transparent) return "rgba(0,0,0,0)";
	return hueBasemapPalettes[mode].background ?? wemapBackground;
}

/** First zoom at which each dataset is worth naming. */
export const wemapLabelZoom = {
	wards: 8,
	points: 13,
	/**
	 * A company name is a near-in detail. It also waits until every badge is a
	 * badge again, so a counted bubble is never given a site's name.
	 */
	companies: 15.5,
	streets: 15,
} as const;

/**
 * QA-03.3: a secondary POI name waits half a zoom past its pin, so at z13 it no
 * longer grazes the counted bubble it belongs to. The photographed sights are
 * the exception and keep their names from `wemapLabelZoom.points`.
 */
export const wemapSecondaryLabelZoom = wemapLabelZoom.points + 0.5;

/**
 * The 934 sample sites are one purple blanket over the city core, so the source
 * clusters them from `wemapCompanyClusterZoom` and only draws a badge of its own
 * once the camera can separate two sites.
 */
export const wemapCompanyPinZoom = 14.5;

/** The zoom at which the sample sites start folding into counted bubbles. */
export const wemapCompanyClusterZoom = 13;

/** Pixels within which the SDK folds the sample sites into one counted bubble. */
export const wemapCompanyClusterRadius = 42;

/**
 * Above this zoom each sample site is a badge again. The badges start at
 * `wemapCompanyPinZoom`, so the bubbles hand over without leaving a gap.
 */
export const wemapCompanyClusterMaxZoom = 14;

/**
 * Pins start here. Above it the map names wards and shows the photographed
 * sights only, so the city overview reads as a city, not a storm of dots.
 */
export const wemapPinZoom = 12;

/** The published photographed sights are the only pins drawn over the whole city. */
export const wemapFeaturedPinZoom = wemapLabelZoom.wards;

/** Screen pixels within which nearby landmark seals fold into one counted bubble. */
export const wemapFeaturedClusterRadius = 48;

/**
 * Above this zoom every seal stands alone. At z15 the nearest pair (Ngọ Môn and
 * Điện Thái Hòa, ~61 px) is already clear of the 44 px seal and its padding.
 */
export const wemapFeaturedClusterMaxZoom = 14;

/** A selected point wears a ring this wide: findable from the city overview. */
export const wemapSelectedHaloRadius = 18;

/** One fixed screen size; the sprite is already drawn at its CSS pixels. */
const pinIconSize = 1;

/** Only a named, identified point gets a pin: a nameless pin is noise. */
export const wemapPinNamedFilter: WemapExpression = [
	"all",
	["!=", ["get", "name"], ""],
	["!=", ["get", "id"], ""],
];

/** Only the published sight anchors, by id, never guessed from a kind. */
export function wemapFeaturedFilter(): WemapExpression {
	return [
		"all",
		wemapPinNamedFilter,
		["in", ["get", "id"], ["literal", [...featuredLandmarkIds]]],
	];
}

/** Every named point that is not a featured sight, so one place draws one pin. */
export function wemapPinFilter(): WemapExpression {
	return [
		"all",
		wemapPinNamedFilter,
		["!", ["in", ["get", "id"], ["literal", [...featuredLandmarkIds]]]],
	];
}

/**
 * The featured seals as a collection of their own, so the SDK can cluster them
 * by screen distance without changing the published point source. The selected
 * sight is left out: it is drawn on top of every cluster instead.
 */
export function wemapFeaturedCollection(
	pois: FeatureCollection | undefined,
	excludeId = "",
): FeatureCollection {
	const ids = new Set<string>(featuredLandmarkIds);
	const exclude = excludeId.trim();
	return {
		type: "FeatureCollection",
		features: (pois?.features ?? []).filter((feature) => {
			const id = String(feature.properties?.id ?? "");
			return id !== exclude && ids.has(id);
		}),
	};
}

/** Collision priority: heritage first, shops last, so the landmark wins. */
export function wemapPinSortKey(): WemapExpression {
	const rank: Record<string, number> = {
		place_of_worship: 0,
		monastery: 0,
		attraction: 1,
		museum: 1,
		hotel: 2,
		restaurant: 2,
	};
	const expression: unknown[] = ["match", ["get", "kind"]];
	for (const [kind, value] of Object.entries(rank))
		expression.push(kind, value);
	expression.push(9);
	return expression;
}

/** Pixels within which the SDK folds points into one counted cluster. */
export const wemapClusterRadius = 48;
/** The SDK stops clustering at the zoom that names points, so nothing hides. */
export const wemapClusterMaxZoom = wemapLabelZoom.points;

/** Which library draws the map: the general page's MapLibre, or the SDK. */
export function hueMapEngine(
	hybrid: boolean | undefined,
	basemap: HueBasemapKind,
): MapEngine {
	// The WeMap basemap is the SDK's own tile: only the SDK may draw it, so the
	// existing toggle hands the canvas over instead of feeding tiles to MapLibre.
	// Optional proxied VIETMAP tiles and local basemaps render on MapLibre GL.
	if (hybrid !== true || basemap === "wemap") return "wemap";
	return "maplibre";
}

/**
 * §5.1: the basemap a map opens on. A server token means the genuine WeMap SDK
 * draws the first frame of every page, the general one included; without one the
 * general page opens on its local MapLibre basemap and a study tab on the SDK's
 * plain background.
 */
export function hueInitialBasemap(online: boolean): Basemap {
	return online ? "wemap" : "local";
}

export type HueDefaultPage = "map" | "atlas" | "customers";

/**
 * §3.1: the page's own starting source, kept apart from whether WeMap is
 * available. Only the map and Atlas open on WeMap when the server has a token;
 * Customers and the other optional pages always open on their original engine
 * and treat WeMap as a deliberate in-page choice.
 */
export function hueDefaultBasemap(
	_page: HueDefaultPage,
	online: boolean,
): Basemap {
	return online ? "wemap" : "local";
}

/**
 * §5.1: where the canvas goes when the WeMap SDK cannot draw — an import or load
 * failure, a missing token, a dead proxy. The general page hands it to the local
 * MapLibre engine, which needs no token, style or foreign host. A study tab keeps
 * the genuine SDK and reports the error, and a browser without WebGL gains
 * nothing from a second WebGL engine, so neither falls back.
 */
export function hueEngineFallback(options: {
	hybrid: boolean | undefined;
	engine: MapEngine;
	unsupported?: boolean;
}): Basemap | null {
	if (options.hybrid !== true || options.unsupported) return null;
	return options.engine === "wemap" ? "local" : null;
}

/**
 * Critique 4.4: the one state line a degraded canvas shows. A canvas that never
 * drew cannot also be loading a basemap, so the WeMap line waits until the map
 * is drawing; the WebGL and failure lines carry a retry and point at the point
 * table, which reads the same layers without WebGL.
 */
export type HueCanvasStatus = "loading" | "ready" | "unsupported" | "error";
export type HueBasemapStatus = "idle" | "loading" | "failed";

export function hueMapNotice(options: {
	status: HueCanvasStatus;
	basemap: HueBasemapKind;
	basemapStatus: HueBasemapStatus;
	fellBack: boolean;
}): {
	canvas: Exclude<HueCanvasStatus, "ready"> | null;
	basemap: "loading" | "failed" | "fallback" | null;
	/** A mount that can be re-run without leaving the page. */
	retry: boolean;
	/** The point table below the canvas still reads the loaded layers. */
	table: boolean;
} {
	const quiet = {
		canvas: null,
		basemap: null,
		retry: false,
		table: false,
	} as const;
	if (options.status !== "ready")
		return {
			canvas: options.status,
			basemap: null,
			retry: options.status !== "loading",
			table: options.status !== "loading",
		};
	if (options.fellBack) return { ...quiet, basemap: "fallback" as const };
	if (
		(options.basemap !== "wemap" && options.basemap !== "vietmap") ||
		options.basemapStatus === "idle"
	)
		return quiet;
	return {
		...quiet,
		basemap:
			options.basemapStatus === "failed"
				? ("failed" as const)
				: ("loading" as const),
	};
}

/**
 * Repainting an already active provider does not need a switching notice.
 */
export function basemapSwitchPending(options: {
	basemap: HueBasemapKind;
	activeBasemap: BasemapSource;
	basemapStatus: HueBasemapStatus;
}): boolean {
	const { basemap, activeBasemap, basemapStatus } = options;
	// The plain background arrives at once, and a failed basemap has nothing to keep.
	if (basemap === "local" || basemapStatus === "failed") return false;
	// A repaint of the provider already drawn is no switch: its picture stays valid.
	return basemap !== activeBasemap;
}

/**
 * The camera a renderer hands to its replacement, read whole so a basemap or
 * engine switch lands on the same ward, centre and zoom. A half-built map
 * reports a non-finite zoom, which is no camera at all.
 */
export function readMapCamera(source: {
	getCenter: () => { lng: number; lat: number };
	getZoom: () => number;
	getPitch: () => number;
	getBearing: () => number;
}): {
	center: [number, number];
	zoom: number;
	pitch: number;
	bearing: number;
} | null {
	const { lng, lat } = source.getCenter();
	const zoom = source.getZoom();
	if (!Number.isFinite(zoom) || !Number.isFinite(lng) || !Number.isFinite(lat))
		return null;
	return {
		center: [lng, lat],
		zoom,
		pitch: source.getPitch(),
		bearing: source.getBearing(),
	};
}

/**
 * §5.1: which detailed place names draw, on either engine. The local context's
 * street and alley names start earlier and cover the kiệt/ngõ, so they replace
 * the single `hue-roads-label` instead of doubling it — the SDK basemap drops
 * the vendor's own symbol layers, so these are its geography too.
 */
export function hueRoadLabelVisibility(
	visible: Record<Layer, boolean>,
	labelsOn: boolean,
): { roadLabel: boolean; street: boolean; alley: boolean } {
	const shown = visible.roads && labelsOn;
	return { roadLabel: false, street: shown, alley: shown };
}

/** MapLibre never loads the proxied WeMap style or its tiles; WeMap never loads VIETMAP. */
export function wemapBasemapKind(
	engine: MapEngine,
	kind: HueBasemapKind,
): HueBasemapKind {
	if (engine === "maplibre") return kind === "vietmap" ? "vietmap" : "local";
	return kind === "vietmap" ? "local" : kind;
}

/**
 * Consecutive non-fatal tile failures required before tearing down an active
 * basemap and falling back. Single transient tile errors must not nuke a live
 * basemap.
 */
export const hueBasemapMaxConsecutiveTileErrors = 3;

export type HueBasemapErrorState = {
	tilesLoaded: boolean;
	consecutiveTileErrors: number;
};

export type HueBasemapErrorInfo = {
	message?: string;
	name?: string;
	url?: string;
	status?: number;
};

/**
 * Fatal style, protobuf/tile-parse, or auth errors warrant immediate fallback
 * instead of tolerating repeated broken tiles.
 */
export function isFatalBasemapError(error?: HueBasemapErrorInfo): boolean {
	if (!error) return false;
	if (error.status === 401 || error.status === 403) return true;
	const message = error.message ?? "";
	if (
		/unable to parse|unimplemented type|invalid style|parse error|syntaxerror|corrupt|not a valid|failed to parse|style\.json/i.test(
			message,
		)
	) {
		return true;
	}
	if (error.url && /\/style\.json(?:\?|$)/i.test(error.url)) {
		return true;
	}
	return false;
}

/**
 * Evaluates a basemap `error` event and decides whether the active basemap
 * should be torn down (`tearDown: true`).
 * - Fatal style/parse/auth errors tear down immediately.
 * - Non-fatal tile errors require >= 3 consecutive failures before teardown;
 *   any tile finishing cleanly resets `consecutiveTileErrors` to 0.
 */
export function evaluateBasemapError(
	state: HueBasemapErrorState,
	error?: HueBasemapErrorInfo,
): { nextState: HueBasemapErrorState; tearDown: boolean } {
	// HTTP 204 No Content is a normal empty tile outside coverage, never a failure.
	if (error?.status === 204) {
		return { nextState: state, tearDown: false };
	}
	if (isFatalBasemapError(error)) {
		return {
			nextState: { tilesLoaded: false, consecutiveTileErrors: 0 },
			tearDown: true,
		};
	}
	const consecutiveTileErrors = state.consecutiveTileErrors + 1;
	const tearDown = consecutiveTileErrors >= hueBasemapMaxConsecutiveTileErrors;
	return {
		nextState: tearDown
			? { tilesLoaded: false, consecutiveTileErrors: 0 }
			: { tilesLoaded: state.tilesLoaded, consecutiveTileErrors },
		tearDown,
	};
}

/**
 * Flat local water/building fills supply cartography for the offline MapLibre
 * canvas; when VIETMAP's rendered raster basemap is active, hiding only those
 * flat fills avoids overdrawing VIETMAP tiles while keeping street/alley labels
 * and 3D ward/building extrusions working.
 */
export function hueLocalSurfaceFillsVisible(
	kind: HueBasemapKind,
	hasBasemapStyle: boolean,
): boolean {
	return !(kind === "vietmap" && hasBasemapStyle);
}

/**
 * Inline style: light solid background and nothing that leaves the page. The
 * WeMap SDK refuses a style without a glyphs template even when every glyph is
 * drawn locally, while MapLibre 6 draws them all itself once none is declared.
 */
export function wemapStyle({
	glyphs = true,
}: {
	glyphs?: boolean;
} = {}): Record<string, unknown> {
	return {
		version: 8,
		...(glyphs ? { glyphs: "/hue/fonts/{fontstack}/{range}.pbf" } : {}),
		sources: {},
		layers: [
			{
				id: "hue-background",
				type: "background",
				paint: { "background-color": wemapBackground },
			},
		],
	};
}

/**
 * Constructor options for one engine, without the container. MapLibre draws
 * every glyph from the local font family and shows its own mark, which is what
 * makes its canvas attributable without a glyph or style host; the SDK keeps
 * `localFontFamily` for the same job under its own option name.
 */
export function wemapMapOptions(engine: MapEngine): Record<string, unknown> {
	return {
		style: wemapStyle({ glyphs: engine === "wemap" }),
		center: wemapDefaultCenter,
		zoom: 10,
		attributionControl: false,
		dragRotate: false,
		pitchWithRotate: false,
		renderWorldCopies: false,
		...(engine === "maplibre"
			? {
					maplibreLogo: true,
					// The coordinate readout occupies the lower right.
					logoPosition: "bottom-left",
					localIdeographFontFamily: "Arial, sans-serif",
				}
			: { localFontFamily: "Arial, sans-serif" }),
	};
}

export function wemapSourceIds(): Record<
	| Dataset
	| "selection"
	| "poisCluster"
	| "companiesCluster"
	| "featuredCluster",
	string
> {
	return {
		city: "hue-city",
		wards: "hue-wards",
		roads: "hue-roads",
		pois: "hue-pois",
		companies: "hue-companies",
		poisCluster: "hue-pois-cluster",
		companiesCluster: "hue-companies-cluster",
		featuredCluster: "hue-featured-cluster",
		selection: selectionSource,
	};
}

/** The clustered source a rendered cluster layer belongs to, if any. */
export function wemapClusterSourceForLayer(
	layerId: string | undefined,
	sourceIds = wemapSourceIds(),
): string | null {
	if (!layerId) return null;
	for (const id of [
		sourceIds.companiesCluster,
		sourceIds.featuredCluster,
		sourceIds.poisCluster,
	]) {
		if (layerId.startsWith(id)) return id;
	}
	return null;
}

/**
 * The SDK clusters the collection the filters already produced, so a cluster's
 * count and the dots beside it add up to the same filtered total. No coordinate
 * is moved or invented: overlapping facilities stay where the source put them.
 */
export function wemapClusterSpec(
	collection: FeatureCollection,
	options: { radius?: number; maxZoom?: number } = {},
): Record<string, unknown> {
	return {
		type: "geojson",
		data: collection,
		cluster: true,
		clusterRadius: options.radius ?? wemapClusterRadius,
		clusterMaxZoom: options.maxZoom ?? wemapClusterMaxZoom,
		clusterMinPoints: 2,
	};
}

function widthByZoom(
	zoomStops: [number, number][],
	kindScale: number,
	pad = 0,
): WemapExpression {
	const expression: unknown[] = ["interpolate", ["linear"], ["zoom"]];
	for (const [zoom, width] of zoomStops)
		expression.push(zoom, width * kindScale + pad);
	return expression;
}

function lineLayer(
	id: string,
	source: string,
	options: {
		minzoom?: number;
		filter?: unknown;
		lineColor: string;
		lineWidth: WemapExpression | number;
		dasharray?: number[];
		opacity?: number;
	},
): Record<string, unknown> {
	const paint: Record<string, unknown> = {
		"line-color": options.lineColor,
		"line-width": options.lineWidth,
		"line-opacity": options.opacity ?? 0.9,
	};
	if (options.dasharray) paint["line-dasharray"] = options.dasharray;
	const layer: Record<string, unknown> = {
		id,
		type: "line",
		source,
		layout: { "line-cap": "round", "line-join": "round" },
		paint,
	};
	if (options.minzoom !== undefined) layer.minzoom = options.minzoom;
	if (options.filter) layer.filter = options.filter;
	return layer;
}

type PointNameFilterOptions = {
	excludeId?: string;
	clustered?: boolean;
	/** `true` only the photographed sights, `false` only every other point. */
	featured?: boolean;
};

function pointNameFilter(
	options: PointNameFilterOptions = {},
): Parameters<WemapMap["setFilter"]>[1] {
	const named: unknown[] = [
		"all",
		["!=", ["get", "name"], ""],
		["!=", ["get", "id"], options.excludeId ?? ""],
	];
	// A counted cluster carries no name, so leaves are the only named rows.
	const conditions = clusteredConditions(named, options.clustered === true);
	// One place draws one name: the two halves of the point catalogue never share
	// a row, so a photographed sight is never labelled twice.
	if (options.featured !== undefined) {
		const featured: unknown[] = [
			"in",
			["get", "id"],
			["literal", [...featuredLandmarkIds]],
		];
		conditions.splice(1, 0, options.featured ? featured : ["!", featured]);
	}
	// SAFETY: setFilter takes a style expression; its type is the SDK's private
	// expression union, while this is the same literal shape built above.
	return conditions as unknown as Parameters<WemapMap["setFilter"]>[1];
}

/** A counted cluster keeps its own rows only when a leaf is the named one. */
function clusteredConditions(
	named: readonly unknown[],
	clustered: boolean,
): unknown[] {
	return clustered
		? ["all", ["!", ["has", "point_count"]], named]
		: ["all", ...named.slice(1)];
}

export function wemapSelectionLabelFilter(id: string, excludeId: string) {
	return pointNameFilter(
		id === "hue-companies-name"
			? { excludeId }
			: {
					excludeId,
					clustered: id.includes("cluster"),
					featured: id.includes("featured"),
				},
	);
}

function pointName(
	dataset: "pois" | "companies",
	source: string,
	options: {
		id?: string;
		clustered?: boolean;
		featured?: boolean;
		minzoom?: number;
	} = {},
) {
	// Companies get their name from the overview zoom: the pin is the evidence.
	const company = dataset === "companies";
	const featured = company ? undefined : options.featured;
	return {
		id: options.id ?? `hue-${dataset}-name`,
		type: "symbol",
		source,
		minzoom:
			options.minzoom ??
			(company ? wemapLabelZoom.companies : wemapLabelZoom.points),
		filter: pointNameFilter(
			featured === undefined
				? { clustered: options.clustered === true }
				: { clustered: options.clustered === true, featured },
		),
		layout: {
			"text-field": ["get", "name"],
			"text-font": ["Arial Bold"],
			// The ramp has to start where the layer does: stops below the company
			// label's own minzoom pinned every name to its largest step.
			"text-size": company
				? [
						"interpolate",
						["linear"],
						["zoom"],
						wemapLabelZoom.companies,
						12.5,
						18,
						14,
					]
				: 13,
			"text-max-width": 12,
			"text-allow-overlap": false,
			"text-variable-anchor": ["right", "left", "top", "bottom"],
			"text-radial-offset": company ? 1.1 : 0.9,
			// QA-03.3: 9 px sat inside the cluster ring the core labels grazed.
			"text-padding": company ? 10 : 12,
			"symbol-sort-key": wemapLabelSortKey(dataset),
		},
		paint: {
			"text-color": company ? "#571276" : "#103663",
			"text-halo-color": "#fff",
			// A 2px halo disappeared into the busy brown-and-teal core.
			"text-halo-width": 2.4,
		},
	};
}

/** One selection wash plus one outline per shape family, nothing heavier. */
export const wemapSelectionFillOpacity = 0.16;
export const wemapSelectedLineWidth = 4.5;
export const wemapSelectedWardLineWidth = 2.5;

const geometryFamilies: Record<string, string[]> = {
	Polygon: ["Polygon", "MultiPolygon"],
	LineString: ["LineString", "MultiLineString"],
	Point: ["Point", "MultiPoint"],
};

/**
 * Selection marks are split by geometry type, so selecting a polygon cannot
 * spill point or line marks along its boundary or at every vertex.
 */
export function wemapGeometryFilter(type: string): WemapExpression {
	return ["in", ["geometry-type"], ["literal", geometryFamilies[type] ?? []]];
}

/**
 * Collision priority for names: a photographed sight keeps its label, a service
 * point comes next and a sample site last, whatever order the layers draw in.
 */
export function wemapLabelSortKey(
	dataset: "pois" | "companies",
): WemapExpression {
	if (dataset === "companies") return ["literal", 3];
	return [
		"case",
		["in", ["get", "id"], ["literal", [...featuredLandmarkIds]]],
		1,
		2,
	];
}

/** A counted cluster bubble; the SDK writes `point_count` on it. */
export function wemapClusterCountFilter(): WemapExpression {
	return ["has", "point_count"];
}

/** A point the clustering kept whole, i.e. a dot with its own identity. */
export function wemapClusterLeafFilter(): WemapExpression {
	return ["!", ["has", "point_count"]];
}

/**
 * One label per ward, placed by the SDK at the polygon's interior point, so it
 * never hangs outside the boundary. Collision is left on: two labels cannot
 * stack, and the larger population wins the overlap.
 */
function wardLabel(source: string) {
	return {
		id: "hue-wards-label",
		type: "symbol",
		source,
		minzoom: wemapLabelZoom.wards,
		filter: ["!=", ["get", "name"], ""],
		layout: {
			"text-field": ["get", "name"],
			"text-font": ["Arial Bold"],
			"text-size": ["interpolate", ["linear"], ["zoom"], 8, 11, 11, 13, 14, 15],
			"text-max-width": 9,
			"text-padding": 6,
			"text-allow-overlap": false,
			"symbol-sort-key": ["-", 0, ["coalesce", ["get", "population"], 0]],
		},
		paint: {
			...wemapWardLabelPaint("light"),
			"text-halo-width": 1.8,
		},
	};
}

/** Street names along the line itself, only once the grid is legible. */
function roadLabel(source: string) {
	return {
		id: "hue-roads-label",
		type: "symbol",
		source,
		minzoom: wemapLabelZoom.streets,
		filter: ["!=", ["get", "name"], ""],
		layout: {
			"text-field": ["get", "name"],
			"text-font": ["Arial"],
			"text-size": 11,
			"symbol-placement": "line",
			"text-max-angle": 35,
			"text-padding": 2,
			"text-allow-overlap": false,
		},
		paint: {
			"text-color": hueHuongGiangPalette.street,
			"text-halo-color": hueHuongGiangPalette.streetHalo,
			"text-halo-width": 2,
		},
	};
}

/**
 * One industry pin layer. The sprite carries the size and the colour, so the
 * layer only chooses which image each point gets; collision stays the SDK's.
 * Featured leaves sit above labels so text cannot displace their seals.
 */
function pinLayer(
	id: string,
	source: string,
	options: {
		iconImage: unknown;
		filter?: WemapExpression;
		minzoom?: number;
		allowOverlap?: boolean;
		/** Room a placed icon keeps from its neighbours, in screen pixels. */
		iconPadding?: number;
		sortKey?: WemapExpression;
	},
): Record<string, unknown> {
	const overlap = options.allowOverlap === true;
	const layout: Record<string, unknown> = {
		"icon-image": options.iconImage,
		"icon-size": pinIconSize,
		"icon-allow-overlap": overlap,
		"icon-ignore-placement": overlap,
		"icon-padding": overlap ? 0 : (options.iconPadding ?? 2),
	};
	if (options.sortKey) layout["symbol-sort-key"] = options.sortKey;
	const layer: Record<string, unknown> = {
		id,
		type: "symbol",
		source,
		layout,
	};
	if (options.minzoom !== undefined) layer.minzoom = options.minzoom;
	if (options.filter) layer.filter = options.filter;
	return layer;
}

/**
 * Layer stack in draw order. Roads open up by zoom and alleys only appear once
 * the street grid is legible, so a small map does not become a moiré of lanes.
 * `kinds` is the point file's own vocabulary: every loaded kind gets its pin
 * without the style inventing a kind the data does not carry.
 */
export function wemapLayers(
	options: {
		kinds?: readonly string[];
		initialDisplayPolicy?: HueDisplayPolicyResult | null;
	} = {},
): Record<string, unknown>[] {
	const sources = wemapSourceIds();
	const iconImage = mapIconExpression(options.kinds ?? []);
	const ink = wemapRoadInk("light");
	const initPolicy = options.initialDisplayPolicy ?? null;
	const initialWardFillOpacity = initPolicy
		? initPolicy.effectiveVisible.population
			? initPolicy.wardFillOpacity
			: 0
		: wemapDefaultFillOpacity;
	const initialWardFillVisible = initPolicy
		? initPolicy.effectiveVisible.population && initPolicy.wardFillOpacity > 0
		: true;
	const initialSelectionFillOpacity = initPolicy
		? initPolicy.selectionFillOpacity
		: wemapSelectionFillOpacity;
	return [
		{
			id: "hue-wards-fill",
			type: "fill",
			source: sources.wards,
			...(initPolicy
				? {
						layout: {
							visibility: initialWardFillVisible ? "visible" : "none",
						},
					}
				: {}),
			paint: {
				"fill-color": wemapFillColorExpression(),
				"fill-opacity": initialWardFillOpacity,
			},
		},
		// Transparent hit target: ward interiors stay selectable while the fill
		// is off and only the outlines are drawn.
		{
			id: "hue-wards-hit",
			type: "fill",
			source: sources.wards,
			paint: { "fill-color": "#000000", "fill-opacity": 0 },
		},
		lineLayer("hue-city-line", sources.city, {
			lineColor: colors.city,
			lineWidth: widthByZoom(
				[
					[9, 1],
					[14, 3],
				],
				1,
			),
			opacity: 0.95,
		}),
		lineLayer("hue-wards-line", sources.wards, {
			lineColor: colors.wards,
			// A 0.5px rim vanished under the 0.82 wash: the 40 boundaries read as
			// one green field with only the selection marked.
			lineWidth: widthByZoom(
				[
					[9, 0.6],
					[14, 1.8],
				],
				1,
			),
			opacity: 0.8,
		}),
		// The casing is paint, never data: it carries no dataset, so it answers no
		// click and only separates a thoroughfare from the wash it crosses.
		lineLayer("hue-roads-casing", sources.roads, {
			filter: ["in", ["get", "kind"], ["literal", thoroughfares]],
			lineColor: ink.casing,
			lineWidth: widthByZoom(
				thoroughfareWidths,
				thoroughfareScale,
				wemapRoadCasingPad,
			),
			opacity: 0.5,
		}),
		lineLayer("hue-roads-thoroughfare", sources.roads, {
			filter: ["in", ["get", "kind"], ["literal", thoroughfares]],
			lineColor: ink.thoroughfare,
			lineWidth: widthByZoom(thoroughfareWidths, thoroughfareScale),
			opacity: 0.95,
		}),
		lineLayer("hue-roads-street", sources.roads, {
			minzoom: streetZoom,
			filter: ["!", ["in", ["get", "kind"], ["literal", thoroughfares]]],
			lineColor: ink.street,
			lineWidth: widthByZoom(
				[
					[12, 0.6],
					[16, 2.2],
				],
				1,
			),
			// 0.65 over a saturated fill left the residential grid unreadable.
			opacity: 0.85,
		}),
		lineLayer("hue-roads-alley", sources.roads, {
			minzoom: alleyZoom,
			filter: ["==", ["get", "alley"], true],
			lineColor: ink.alley,
			lineWidth: widthByZoom(
				[
					[14, 0.8],
					[17, 2.2],
				],
				1,
			),
			dasharray: [2, 1.2],
			opacity: 0.95,
		}),
		roadLabel(sources.roads),
		// One sprite pin per named point, from the unclustered source the heat layer
		// also reads. The pin is a fixed-size image, so a category keeps its shape
		// instead of growing into a blob with the camera.
		pinLayer("hue-pois-pin", sources.pois, {
			iconImage,
			filter: wemapPinFilter(),
			minzoom: wemapPinZoom,
			sortKey: wemapPinSortKey(),
		}),
		// Nearby seals fold into one vermilion bubble by screen distance; letting
		// them overlap hid which landmark sat on top and made picking a guess.
		{
			id: "hue-featured-cluster-circle",
			type: "circle",
			source: sources.featuredCluster,
			filter: wemapClusterCountFilter(),
			minzoom: wemapFeaturedPinZoom,
			paint: {
				"circle-color": SIGHT_SEAL_PALETTE.vermilion,
				"circle-opacity": 0.95,
				"circle-radius": [
					"interpolate",
					["linear"],
					["zoom"],
					wemapFeaturedPinZoom,
					11,
					wemapFeaturedClusterMaxZoom,
					18,
				],
				"circle-stroke-color": SIGHT_SEAL_PALETTE.goldSoft,
				"circle-stroke-width": 2,
			},
		},
		// Clustering is the SDK's own: a counted bubble replaces the pins it
		// folded, so no extra geometry is generated and no coordinate moves.
		{
			id: "hue-pois-cluster-circle",
			type: "circle",
			source: sources.poisCluster,
			filter: wemapClusterCountFilter(),
			paint: {
				"circle-color": colors.pois,
				"circle-opacity": 0.88,
				"circle-radius": [
					"interpolate",
					["linear"],
					["zoom"],
					8,
					10,
					12,
					13,
					16,
					18,
				],
				"circle-stroke-color": "#ffffff",
				"circle-stroke-width": 1.5,
			},
		},
		// A leaf the clustering left whole is the same place, so it keeps the same
		// industry pin; only the counted bubble above it is a different object.
		pinLayer("hue-pois-cluster-pin", sources.poisCluster, {
			// A fully expanded cluster must still expose co-located leaves to the picker.
			allowOverlap: true,
			iconImage,
			filter: ["all", wemapClusterLeafFilter(), wemapPinFilter()],
			minzoom: wemapPinZoom,
			sortKey: wemapPinSortKey(),
		}),
		// The 934 sample sites are one purple blanket over the core, so the SDK
		// folds them into counted bubbles first: a bubble is a zoom target, never a
		// place with a name. Only a camera that separates two sites draws badges.
		{
			id: "hue-companies-cluster-circle",
			type: "circle",
			source: sources.companiesCluster,
			filter: wemapClusterCountFilter(),
			minzoom: wemapCompanyClusterZoom,
			paint: {
				"circle-color": colors.companies,
				"circle-opacity": 0.9,
				"circle-radius": [
					"interpolate",
					["linear"],
					["zoom"],
					wemapCompanyClusterZoom,
					10,
					wemapCompanyClusterMaxZoom,
					15,
				],
				"circle-stroke-color": "#ffffff",
				"circle-stroke-width": 1.5,
			},
		},
		// A company is a round badge, not another teardrop: the sample sites stay
		// readable inside a POI cloud and keep their own click target. It collides
		// like every other label, so two names never stack on one place.
		pinLayer("hue-companies-pin", sources.companiesCluster, {
			iconImage: mapCompanyIconExpression(),
			filter: wemapClusterLeafFilter(),
			iconPadding: 4,
			minzoom: wemapCompanyPinZoom,
		}),
		wardLabel(sources.wards),
		// QA-03.3: the photographed sights keep the earlier name zoom; every other
		// point name waits until the bubble under it is a badge again.
		pointName("pois", sources.pois, {
			minzoom: wemapSecondaryLabelZoom,
			featured: false,
		}),
		pointName("pois", sources.pois, {
			id: "hue-pois-featured-name",
			featured: true,
		}),
		pointName("pois", sources.poisCluster, {
			id: "hue-pois-cluster-name",
			clustered: true,
			minzoom: wemapSecondaryLabelZoom,
			featured: false,
		}),
		pointName("pois", sources.poisCluster, {
			id: "hue-pois-featured-cluster-name",
			clustered: true,
			featured: true,
		}),
		pointName("companies", sources.companies),
		// WeMap places symbols in reverse layer order. Reserve the bubble radius
		// before fitting nearby names, not just the width of its digits.
		{
			id: "hue-featured-cluster-count",
			type: "symbol",
			source: sources.featuredCluster,
			filter: wemapClusterCountFilter(),
			minzoom: wemapFeaturedPinZoom,
			layout: {
				"text-field": ["get", "point_count_abbreviated"],
				"text-font": ["Arial Bold"],
				"text-size": 12,
				"text-allow-overlap": true,
				"text-padding": 12,
			},
			paint: { "text-color": "#ffffff" },
		},
		{
			id: "hue-pois-cluster-count",
			type: "symbol",
			source: sources.poisCluster,
			filter: wemapClusterCountFilter(),
			layout: {
				"text-field": ["get", "point_count_abbreviated"],
				"text-font": ["Arial Bold"],
				"text-size": 12,
				"text-allow-overlap": true,
				"text-padding": 12,
			},
			paint: { "text-color": "#ffffff" },
		},
		{
			id: "hue-companies-cluster-count",
			type: "symbol",
			source: sources.companiesCluster,
			filter: wemapClusterCountFilter(),
			minzoom: wemapCompanyClusterZoom,
			layout: {
				"text-field": ["get", "point_count_abbreviated"],
				"text-font": ["Arial Bold"],
				"text-size": 11,
				"text-allow-overlap": true,
				"text-padding": 12,
			},
			paint: { "text-color": "#ffffff" },
		},

		// The published sights keep their large seal sprite as individual leaves,
		// drawn once the cluster has opened enough to separate them.
		pinLayer("hue-pois-pin-featured", sources.featuredCluster, {
			iconImage: featuredSealExpression,
			filter: ["all", wemapClusterLeafFilter(), wemapFeaturedFilter()],
			minzoom: wemapFeaturedPinZoom,
		}),
		lineLayer("hue-selected-wards-line", sources.wards, {
			filter: wemapMultiSelectFilter([]),
			lineColor: wemapSelectionPaint,
			lineWidth: wemapSelectedWardLineWidth,
			opacity: 1,
		}),
		// Hover is a thin outline only, never the selection's heavy overlay.
		lineLayer("hue-hover-line", hoverSource, {
			lineColor: colors.wards,
			lineWidth: 1.5,
			opacity: 1,
		}),
		// Each shape keeps its own mark: a 10–20% wash under a thin outline for a
		// polygon, a thicker line for a route, a ring for a point. Filtering by
		// geometry type is what stops a polygon from drawing a circle per vertex.
		{
			id: "hue-selected-fill",
			type: "fill",
			source: selectionSource,
			filter: wemapGeometryFilter("Polygon"),
			...(initPolicy
				? {
						layout: {
							visibility: initialSelectionFillOpacity > 0 ? "visible" : "none",
						},
					}
				: {}),
			paint: {
				"fill-color": wemapSelectionPaint,
				"fill-opacity": initialSelectionFillOpacity,
			},
		},
		lineLayer("hue-selected-outline", selectionSource, {
			filter: wemapGeometryFilter("Polygon"),
			lineColor: wemapSelectionPaint,
			lineWidth: wemapSelectedWardLineWidth,
			opacity: 1,
		}),
		lineLayer("hue-selected-line", selectionSource, {
			filter: wemapGeometryFilter("LineString"),
			lineColor: wemapSelectionPaint,
			lineWidth: wemapSelectedLineWidth,
			opacity: 1,
		}),
		// A selected point wears a halo wide enough to find from the overview, then
		// the core ring. Only points take it: a line or a ward keeps its own mark.
		{
			id: "hue-selected-halo",
			type: "circle",
			source: selectionSource,
			filter: wemapGeometryFilter("Point"),
			paint: {
				"circle-color": wemapSelectionPaint,
				"circle-radius": wemapSelectedHaloRadius,
				"circle-opacity": 0.22,
				"circle-stroke-color": wemapSelectionPaint,
				"circle-stroke-width": 2,
				"circle-stroke-opacity": 0.85,
			},
		},
		{
			id: "hue-selected-point",
			type: "circle",
			source: selectionSource,
			filter: wemapGeometryFilter("Point"),
			paint: {
				"circle-color": wemapSelectionPaint,
				"circle-radius": 9,
				"circle-opacity": 0.5,
				"circle-stroke-color": wemapSelectionPaint,
				"circle-stroke-width": 2,
			},
		},
		// §4.2 standardized 38×38 selected teardrop pin for VIETMAP display policy;
		// hidden by default so WeMap/Local/study tabs keep the legacy circle + halo.
		{
			id: "hue-selected-point-pin",
			type: "symbol",
			source: selectionSource,
			filter: wemapGeometryFilter("Point"),
			layout: {
				visibility: "none",
				"icon-image": HUE_ICON_SPECS["map-pin"].id,
				"icon-size": 1,
				"icon-anchor": "bottom",
				"icon-allow-overlap": true,
				"icon-ignore-placement": true,
				"symbol-sort-key": 1,
			},
		},
		// A selected landmark keeps its own seal above every cluster and pin, even
		// when the rest of the citadel is still folded into one bubble.
		{
			id: "hue-selected-seal",
			type: "symbol",
			source: selectionSource,
			filter: wemapSelectedSealFilter(),
			layout: {
				"icon-image": featuredSealExpression,
				"icon-size": pinIconSize,
				"icon-anchor": "center",
				"icon-allow-overlap": true,
				"icon-ignore-placement": true,
				"symbol-sort-key": 0,
			},
		},
	];
}

/** A selected landmark wears its own seal, not the generic selected point. */
export function wemapSelectedSealFilter(): WemapExpression {
	return [
		"all",
		wemapGeometryFilter("Point"),
		["in", ["get", "id"], ["literal", [...featuredLandmarkIds]]],
	];
}

/** Which source a rendered layer belongs to, for click resolution. */
export function wemapLayerDatasets(): Record<string, Dataset> {
	return {
		"hue-wards-fill": "wards",
		"hue-wards-hit": "wards",
		"hue-city-line": "city",
		"hue-wards-line": "wards",
		"hue-roads-thoroughfare": "roads",
		"hue-roads-street": "roads",
		"hue-roads-alley": "roads",
		"hue-companies-cluster-circle": "companies",
		"hue-companies-cluster-count": "companies",
		"hue-companies-pin": "companies",
		"hue-pois-pin": "pois",
		"hue-pois-pin-featured": "pois",
		"hue-featured-cluster-circle": "pois",
		"hue-featured-cluster-count": "pois",
		"hue-selected-seal": "pois",
		"hue-pois-name": "pois",
		"hue-pois-featured-name": "pois",
		"hue-pois-cluster-circle": "pois",
		"hue-pois-cluster-count": "pois",
		"hue-pois-cluster-pin": "pois",
		"hue-pois-cluster-name": "pois",
		"hue-pois-featured-cluster-name": "pois",
		"hue-companies-name": "companies",
	};
}

/** Draw order decides ties: company pins over POI pins, points over wards. */
const pickRank: Record<Dataset, number> = {
	companies: 0,
	pois: 2,
	roads: 3,
	city: 4,
	wards: 5,
};

/** A featured sight is the one pin drawn above the city, so it owns its place. */
const layerPickRank: Record<string, number> = {
	"hue-selected-seal": -1,
	"hue-pois-pin-featured": 1,
	"hue-featured-cluster-circle": 1,
	"hue-featured-cluster-count": 1,
};

/**
 * A point or line under the cursor beats the ward it sits in, whatever order
 * the renderer reports: clicking a POI inside a ward selects the POI. A company
 * badge wins over a POI pin at the same place, a featured sight pin over the
 * plain one, and a label counts as its point.
 */
export function wemapPickHit(layerIds: (string | undefined)[]): string | null {
	const byLayer = wemapLayerDatasets();
	let picked: string | null = null;
	let rank = Number.POSITIVE_INFINITY;
	for (const id of layerIds) {
		if (id === undefined) continue;
		const next = layerPickRank[id] ?? pickRank[byLayer[id] ?? "wards"];
		if (next < rank) {
			picked = id;
			rank = next;
		}
	}
	return picked;
}

/** Layers that carry a clickable point mark rather than a label or a fill. */
export function wemapPointHitLayers(): string[] {
	return [
		"hue-selected-seal",
		"hue-companies-pin",
		"hue-pois-pin-featured",
		"hue-featured-cluster-circle",
		"hue-pois-pin",
		"hue-pois-cluster-circle",
		"hue-pois-cluster-pin",
	];
}

/**
 * Queryable layers for the layers that are currently on: the SDK still returns
 * features of a hidden layer, so the switcher is applied before querying.
 */
export function wemapHitLayers(
	visible: Record<Layer, boolean>,
	pointMode: PointMode = "points",
	labelsOn = true,
): string[] {
	const shown = wemapLayerVisibility(visible, labelsOn, pointMode);
	return Object.keys(wemapLayerDatasets()).filter((id) => shown[id] === true);
}

/** Two coordinates are the same place when they agree to about a decimetre. */
function pointPlace(feature: Feature): string {
	const geometry = feature.geometry;
	if (geometry?.type !== "Point") return "";
	const [lng, lat] = geometry.coordinates;
	if (!Number.isFinite(lng) || !Number.isFinite(lat)) return "";
	return `${lng.toFixed(6)},${lat.toFixed(6)}`;
}

/**
 * Every visible point a click could mean. Co-located facilities keep their own
 * source coordinates and their own entry, so each one stays selectable without
 * moving anything on the map. A single point resolves to itself.
 */
export function wemapCoincidentHits(
	data: Data,
	visible: Record<Layer, boolean>,
	hit: WemapHit,
): WemapHit[] {
	if (hit.dataset !== "pois" && hit.dataset !== "companies") return [hit];
	const clicked = wemapFindFeature(data, hit.dataset, hit.id);
	const place = clicked ? pointPlace(clicked) : "";
	if (!place) return [hit];
	const order: Dataset[] = [
		hit.dataset,
		hit.dataset === "pois" ? "companies" : "pois",
	];
	const hits: WemapHit[] = [];
	for (const dataset of order) {
		if (dataset === "pois" ? !visible.pois : !visible.companies) continue;
		for (const feature of data[dataset]?.features ?? []) {
			if (pointPlace(feature) !== place) continue;
			const id = String(feature.properties?.id ?? "");
			if (id) hits.push({ dataset, id });
		}
	}
	return hits.length > 1 ? hits : [hit];
}

/**
 * What a selection paints: one feature, or every connected same-name segment
 * when a road belongs to a route, so the whole street reads as selected.
 */
export function wemapSelectionFeatures(
	selection: Selection,
	routes: readonly RoadRoute[],
): Feature[] {
	if (selection.dataset !== "roads") return [selection.feature];
	const route = routeOf(routes, selection.feature);
	return route && route.segments.length > 1
		? [...route.segments]
		: [selection.feature];
}

/** Outline filter for a set of ward codes or ids; an empty set matches none. */
export function wemapMultiSelectFilter(
	codes: readonly string[],
): Parameters<WemapMap["setFilter"]>[1] {
	return [
		"any",
		["in", ["get", "code"], ["literal", [...codes]]],
		["in", ["get", "id"], ["literal", [...codes]]],
	];
}

/**
 * The zoom at which a selected feature is actually drawn: a searched alley is
 * invisible below 14, so fitting must not settle lower than that.
 */
export function wemapMinVisibleZoom(
	dataset: Dataset,
	feature?: Feature,
): number {
	switch (dataset) {
		case "roads":
			return feature?.properties?.alley === true ? alleyZoom : streetZoom + 1;
		case "pois":
			return wemapLabelZoom.points;
		case "companies":
			return 12;
		case "wards":
			return 10;
		default:
			return 9;
	}
}

/** Visibility rules: population is the ward fill, ward lines stay independent. */
export function wemapLayerVisibility(
	visible: Record<Layer, boolean>,
	labelsOn = true,
	pointMode: PointMode = "points",
): Record<string, boolean> {
	// Heat leaves the pins to the parent's heat layer; the unclustered POI source
	// stays loaded for it. Company badges are sample evidence, not heat input, so
	// they keep their own switch in every mode. The nine photographed sights stay
	// pinned whenever the point layer is on, so the overview never loses them.
	const dots = visible.pois && pointMode !== "heat";
	const clustered = dots && pointMode === "clusters";
	return {
		"hue-wards-fill": visible.population,
		"hue-wards-hit": visible.wards || visible.population,
		"hue-wards-line": visible.wards,
		"hue-wards-label": visible.wards && labelsOn,
		"hue-city-line": visible.city,
		"hue-roads-casing": visible.roads,
		"hue-roads-thoroughfare": visible.roads,
		"hue-roads-street": visible.roads,
		"hue-roads-alley": visible.roads,
		"hue-roads-label": visible.roads && labelsOn,
		"hue-pois-pin": dots && !clustered,
		"hue-pois-pin-featured": dots,
		"hue-featured-cluster-circle": dots && !clustered,
		"hue-featured-cluster-count": dots && !clustered,
		"hue-selected-seal": true,
		"hue-pois-name": dots && !clustered && labelsOn,
		"hue-pois-featured-name": dots && !clustered && labelsOn,
		"hue-pois-cluster-circle": clustered,
		"hue-pois-cluster-count": clustered,
		"hue-pois-cluster-pin": clustered,
		"hue-pois-cluster-name": clustered && labelsOn,
		"hue-pois-featured-cluster-name": clustered && labelsOn,
		"hue-companies-name": visible.companies && labelsOn,
		"hue-companies-cluster-circle": visible.companies,
		"hue-companies-cluster-count": visible.companies && labelsOn,
		"hue-companies-pin": visible.companies,
		"hue-selected-wards-line": visible.wards,
	};
}

/* ------------------------------------------- VIETMAP Display Policy (§2-4) */

/** Regular font stack used on VIETMAP light/explore for clean Vietnamese diacritics. */
export const HUE_VIETMAP_LABEL_FONT = ["Arial"] as const;
/** Legacy bold font stack restored on WeMap / Local / study tabs. */
export const HUE_LEGACY_LABEL_FONT = ["Arial Bold"] as const;

export const HUE_VIETMAP_LABEL_HALO_WIDTH = 1.2;
export const HUE_LEGACY_LABEL_HALO_WIDTH = 2.4;
export const HUE_VIETMAP_LABEL_COLOR = "#334155";
export const HUE_VIETMAP_DARK_LABEL_COLOR = "#e2e8f0";
export const HUE_VIETMAP_DARK_HALO_COLOR = "#0f172a";
export const HUE_VIETMAP_LABEL_MAX_WIDTH = 10;

/**
 * MapLibre GL `symbol-sort-key` ordering: LOWER values render FIRST and win
 * collision detection over higher values.
 */
export const HUE_SYMBOL_SORT_PRIORITY = {
	selected: 1,
	searchMatch: 2,
	featuredLandmark: 3,
	matchingIndustry: 4,
	otherPoi: 5,
	sampleCompany: 6,
} as const;

/** Baseline OSM kinds mapped to §4.2 circular SVG category icons on VIETMAP. */
const VIETMAP_BASE_ICON_KINDS: readonly string[] = [
	// Coffee
	"cafe",
	"coffee",
	"tea",
	"coffee_shop",
	"bubble_tea",
	// Restaurant / Food
	"restaurant",
	"fast_food",
	"food_court",
	"bar",
	"pub",
	"biergarten",
	"bakery",
	"ice_cream",
	"beverages",
	"confectionery",
	"pastry",
	// Hotel / Lodging
	"hotel",
	"guest_house",
	"hostel",
	"motel",
	"resort",
	"apartment",
	"chalet",
	"homestay",
	// Heritage / Tourism / Culture
	"attraction",
	"viewpoint",
	"view",
	"information",
	"ticket",
	"artwork",
	"travel_agency",
	"lighthouse",
	"museum",
	"gallery",
	"theatre",
	"arts_centre",
	"memorial",
	"monument",
	"ceremonial_gate",
	"obelisk",
	"stupa",
	"place_of_worship",
	"monastery",
	"grave_yard",
	"shrine",
	"temple",
	"pagoda",
	"palace",
	"citadel",
	"tomb",
	"historic",
	// Education
	"school",
	"university",
	"college",
	"kindergarten",
	"library",
	"language_school",
	"driver_training",
	"research_institute",
	"academy",
	// Health
	"hospital",
	"pharmacy",
	"clinic",
	"doctors",
	"dentist",
	"veterinary",
	"herbalist",
	"medical",
];

/**
 * Safely registers all §4.2 standardized SVG map icons on a MapLibre/WeMap
 * instance. Idempotent and guarded against missing/headless DOM in unit tests.
 */
export async function registerHueMapIconsSafe(
	map: Partial<HueSvgImageTarget> | null | undefined,
): Promise<number> {
	if (!map || typeof map.addImage !== "function") return 0;
	if (typeof Image === "undefined") return 0;
	try {
		return await registerHueMapIcons(map as HueSvgImageTarget);
	} catch {
		return 0;
	}
}

/**
 * MapLibre `icon-image` expression mapping OSM POI / company kinds to the 7
 * standardized §4.2 circular 24×24 SVG icons (`hue-icon-*`), with
 * `hue-icon-building-2` as the fallback.
 */
export function hueVietmapIconExpression(
	kinds: readonly string[] = [],
	dataset: "pois" | "companies" = "pois",
): WemapExpression {
	const fallback = HUE_ICON_SPECS["building-2"].id;
	const pairs = new Map<string, string>();
	for (const kind of VIETMAP_BASE_ICON_KINDS) {
		const key = mapCategoryToIconKey(kind, dataset);
		const iconId = HUE_ICON_SPECS[key].id;
		if (iconId !== fallback) pairs.set(kind, iconId);
	}
	for (const raw of kinds) {
		const kind = raw.trim();
		if (!kind) continue;
		const key = mapCategoryToIconKey(kind, dataset);
		const iconId = HUE_ICON_SPECS[key].id;
		if (iconId !== fallback) pairs.set(kind, iconId);
	}
	if (pairs.size === 0) return ["literal", fallback];
	const expression: unknown[] = ["match", ["get", "kind"]];
	for (const [kind, iconId] of pairs) expression.push(kind, iconId);
	expression.push(fallback);
	return expression;
}

/**
 * MapLibre `symbol-sort-key` priority expression for VIETMAP (lower = higher
 * priority):
 * 1. Selected feature
 * 2. Search match
 * 3. Major landmark / featured
 * 4. Matching industry filter
 * 5. Other POI
 * 6. Sample company
 */
export function hueVietmapSymbolSortKey(
	dataset: "pois" | "companies",
	options: {
		selectedId?: string | null;
		selectedDataset?: Dataset | null;
		searchMatchIds?: readonly string[];
		filteredIndustryKinds?: readonly string[];
	} = {},
): WemapExpression {
	const branches: unknown[] = ["case"];
	const selectedId = (options.selectedId ?? "").trim();
	if (
		selectedId &&
		(!options.selectedDataset || options.selectedDataset === dataset)
	) {
		branches.push(
			["==", ["get", "id"], selectedId],
			HUE_SYMBOL_SORT_PRIORITY.selected,
		);
	}
	const searchIds = (options.searchMatchIds ?? []).filter(Boolean);
	if (searchIds.length > 0) {
		branches.push(
			["in", ["get", "id"], ["literal", searchIds]],
			HUE_SYMBOL_SORT_PRIORITY.searchMatch,
		);
	}
	if (dataset === "pois") {
		branches.push(
			["in", ["get", "id"], ["literal", [...featuredLandmarkIds]]],
			HUE_SYMBOL_SORT_PRIORITY.featuredLandmark,
		);
		const industryKinds = (options.filteredIndustryKinds ?? []).filter(Boolean);
		if (industryKinds.length > 0) {
			branches.push(
				["in", ["get", "kind"], ["literal", industryKinds]],
				HUE_SYMBOL_SORT_PRIORITY.matchingIndustry,
			);
		}
		branches.push(HUE_SYMBOL_SORT_PRIORITY.otherPoi);
	} else {
		const industryKinds = (options.filteredIndustryKinds ?? []).filter(Boolean);
		if (industryKinds.length > 0) {
			branches.push(
				["in", ["get", "kind"], ["literal", industryKinds]],
				HUE_SYMBOL_SORT_PRIORITY.matchingIndustry,
			);
		}
		branches.push(HUE_SYMBOL_SORT_PRIORITY.sampleCompany);
	}
	// MapLibre rejects a `case` expression with zero condition pairs.
	if (branches.length === 2) {
		return ["literal", branches[1]];
	}
	return branches;
}

/** Excludes a currently selected POI ID from the base POI pin layer (zero duplicate marker). */
export function wemapPinFilterWithExclude(
	excludeId?: string | null,
): WemapExpression {
	const id = (excludeId ?? "").trim();
	const base = wemapPinFilter();
	if (!id) return base;
	return [...base, ["!=", ["get", "id"], id]];
}

/** Excludes a currently selected POI ID from the featured landmark pin layer. */
export function wemapFeaturedFilterWithExclude(
	excludeId?: string | null,
): WemapExpression {
	const id = (excludeId ?? "").trim();
	const base = ["all", wemapClusterLeafFilter(), wemapFeaturedFilter()];
	if (!id) return base as WemapExpression;
	return [...base, ["!=", ["get", "id"], id]];
}

/** Excludes a currently selected POI ID from the clustered POI leaf pin layer. */
export function wemapClusterPinFilterWithExclude(
	excludeId?: string | null,
): WemapExpression {
	return [
		"all",
		wemapClusterLeafFilter(),
		wemapPinFilterWithExclude(excludeId),
	];
}

/** Excludes a currently selected company ID from the company pin layer. */
export function wemapCompanyPinFilterWithExclude(
	excludeId?: string | null,
): WemapExpression {
	const id = (excludeId ?? "").trim();
	const leaf = wemapClusterLeafFilter();
	if (!id) return leaf;
	return ["all", leaf, ["!=", ["get", "id"], id]];
}

/** A style layer or source spec as the policy reads it: presence and named keys. */
export type HueDisplayPolicyMapValue = Record<string, unknown>;

/** Minimal MapLibre-compatible target for `applyHueDisplayPolicy` (works with real maps & mocks). */
export type HueDisplayPolicyMapTarget = {
	getLayer?(id: string): HueDisplayPolicyMapValue | null | undefined;
	getSource?(id: string): HueDisplayPolicyMapValue | null | undefined;
	getZoom?(): number;
	hasImage?(id: string): boolean;
	addImage?(
		id: string,
		image: HTMLImageElement,
		options?: { pixelRatio?: number },
	): void;
	setLayoutProperty(layerId: string, name: string, value: unknown): void;
	setPaintProperty(layerId: string, name: string, value: unknown): void;
	setFilter(layerId: string, filter?: unknown): void;
};

export type ApplyHueDisplayPolicyOptions = {
	/** Active point mode (`"points" | "clusters" | "heat"`). Defaults to `"points"`. */
	pointMode?: PointMode;
	/** Global labels toggle. Defaults to `true`. */
	labelsOn?: boolean;
	/** Currently selected feature ID (deduplicated from base pin/label layers). */
	selectedId?: string | null;
	/** Dataset of the currently selected feature. */
	selectedDataset?: Dataset | null;
	/** Currently selected road ID (highlighted even when OSM roads layer is off). */
	selectedRoadId?: string | null;
	/** Convenience flag when dark style is active (overridden by `basemapMode`). */
	dark?: boolean;
	/** Feature IDs matching an active search query (priority tier 2). */
	searchMatchIds?: readonly string[];
	/** OSM kinds matching an active industry filter (priority tier 4). */
	filteredIndustryKinds?: readonly string[];
	/** Loaded POI OSM kinds for `icon-image` match expressions. */
	poiKinds?: readonly string[];
	/** True when an industry/category filter is actively narrowed. */
	hasActiveIndustryFilter?: boolean;
	/** True when a search query is actively filtering points. */
	hasActiveSearchQuery?: boolean;
	/** Explicit basemap mode override when restoring legacy styles. */
	basemapMode?: HueMapMode;
	/** Whether an online basemap style (WeMap/VIETMAP) is currently mounted. */
	hasBasemapStyle?: boolean;
	/** Raster layer IDs to reset with `policy.rasterPaint` when neutral. */
	rasterLayerIds?: readonly string[];
	/** Requested ward opacity used when restoring non-VIETMAP legacy paint. */
	legacyWardOpacity?: number;
};

/**
 * Pure zoom-progressive layer visibility map for VIETMAP (§4.1), driven by
 * `policy.poiZoomTier` without mutating any analytical counts in `data`.
 */
export function hueVietmapLayerVisibility(
	policy: HueDisplayPolicyResult,
	options: {
		pointMode?: PointMode;
		labelsOn?: boolean;
		hasActiveSearchQuery?: boolean;
		hasActiveIndustryFilter?: boolean;
		selectedDataset?: Dataset | null;
	} = {},
): Record<string, boolean> {
	const pointMode = options.pointMode ?? "points";
	const labelsOn = options.labelsOn ?? true;
	const prioritized =
		Boolean(options.hasActiveSearchQuery) ||
		Boolean(options.hasActiveIndustryFilter);
	const tier = policy.poiZoomTier;

	const dots = policy.showPois && pointMode !== "heat";
	const clustered = dots && pointMode === "clusters";
	const unclustered = dots && !clustered;
	const showCompanies = policy.showCompanies;

	// Zoom-progressive gates (§4.1):
	// - overview (z8-10): only major landmarks / selected
	// - clusters-landmarks (z11-12): clusters + major landmarks
	// - filtered-clusters (z13-14): filtered clusters, prioritizing searched/filtered group
	// - street-selective (z15-16): street clarity first, selective icons, suppress generic company labels
	// - detail (z17-18): nearby/selected labels + verified details
	const showSecondaryPoiPins =
		unclustered &&
		(tier === "filtered-clusters" ||
			tier === "street-selective" ||
			tier === "detail" ||
			(tier === "clusters-landmarks" && prioritized));
	const showPoiClusterBubbles = clustered && tier !== "overview";
	const showPoiClusterLeaves =
		clustered &&
		(tier === "filtered-clusters" ||
			tier === "street-selective" ||
			tier === "detail");
	const showFeaturedLabels =
		dots &&
		labelsOn &&
		(tier === "filtered-clusters" ||
			tier === "street-selective" ||
			tier === "detail");
	const showSecondaryLabels =
		dots &&
		labelsOn &&
		(tier === "street-selective" ||
			tier === "detail" ||
			(tier === "filtered-clusters" && prioritized));

	const showCompanyClusters =
		showCompanies &&
		(tier === "filtered-clusters" ||
			tier === "street-selective" ||
			tier === "detail");
	const showCompanyPins =
		showCompanies &&
		(tier === "street-selective" ||
			tier === "detail" ||
			(tier === "filtered-clusters" && prioritized));
	const showCompanyLabels =
		showCompanies &&
		labelsOn &&
		(tier === "detail" ||
			(tier === "street-selective" &&
				(prioritized || options.selectedDataset === "companies")));

	const showWardFill =
		policy.effectiveVisible.population && policy.wardFillOpacity > 0;
	const showWardLine = policy.effectiveVisible.wards;
	const showWardLabel = policy.effectiveVisible.wards && labelsOn;

	return {
		"hue-wards-fill": showWardFill,
		// Always stays interactive when wards data exists so clicking a ward works
		// even when wardFillOpacity === 0 or in original mode.
		"hue-wards-hit": policy.wardHitLayerInteractive,
		"hue-wards-line": showWardLine,
		"hue-wards-label": showWardLabel,
		"hue-city-line": policy.effectiveVisible.city,
		"hue-roads-casing": policy.showOsmRoads,
		"hue-roads-thoroughfare": policy.showOsmRoads,
		"hue-roads-street": policy.showOsmRoads,
		"hue-roads-alley": policy.showOsmRoads,
		"hue-roads-label": false,
		"hue-pois-pin": showSecondaryPoiPins,
		"hue-pois-pin-featured": dots,
		"hue-featured-cluster-circle": dots && !clustered,
		"hue-featured-cluster-count": dots && !clustered,
		"hue-selected-seal": true,
		"hue-pois-name": unclustered && showSecondaryLabels,
		"hue-pois-featured-name": unclustered && showFeaturedLabels,
		"hue-pois-cluster-circle": showPoiClusterBubbles,
		"hue-pois-cluster-count": showPoiClusterBubbles,
		"hue-pois-cluster-pin": showPoiClusterLeaves,
		"hue-pois-cluster-name": clustered && showSecondaryLabels,
		"hue-pois-featured-cluster-name": clustered && showFeaturedLabels,
		"hue-companies-cluster-circle": showCompanyClusters,
		"hue-companies-cluster-count": showCompanyClusters && labelsOn,
		"hue-companies-pin": showCompanyPins,
		"hue-companies-name": showCompanyLabels,
		"hue-selected-wards-line": showWardLine,
	};
}

/** Queryable hit layers aligned with the active display policy. */
export function huePolicyHitLayers(
	policy: HueDisplayPolicyResult,
	pointMode: PointMode = "points",
	labelsOn = true,
	options: {
		hasActiveSearchQuery?: boolean;
		hasActiveIndustryFilter?: boolean;
		selectedDataset?: Dataset | null;
	} = {},
): string[] {
	const shown = policy.policyActive
		? hueVietmapLayerVisibility(policy, {
				pointMode,
				labelsOn,
				...options,
			})
		: wemapLayerVisibility(policy.effectiveVisible, labelsOn, pointMode);
	return Object.keys(wemapLayerDatasets()).filter((id) => shown[id] === true);
}

/**
 * Applies a resolved `HueDisplayPolicyResult` in-place to existing MapLibre
 * layers using `setLayoutProperty`, `setPaintProperty`, and `setFilter` —
 * NEVER recreating the map.
 *
 * Handles both `policy.policyActive === true` (VIETMAP on `/hue`) and
 * `policy.policyActive === false` (WeMap / Local / study tabs, cleanly
 * restoring all legacy colors, opacities, typography, sprites, roads, and
 * labels with zero leftover VIETMAP overrides).
 */
export function applyHueDisplayPolicy(
	map: HueDisplayPolicyMapTarget,
	policy: HueDisplayPolicyResult,
	options: ApplyHueDisplayPolicyOptions = {},
): void {
	const pointMode = options.pointMode ?? "points";
	const labelsOn = options.labelsOn ?? true;
	const mode =
		options.basemapMode ??
		(options.dark === true ? "dark" : policy.effectiveStyle);
	const selectedId = (options.selectedId ?? "").trim();
	const selectedDataset = options.selectedDataset ?? null;
	const hasSelection = Boolean(selectedId) || selectedDataset !== null;
	const poiKinds = options.poiKinds ?? [];
	const excludePoiId = selectedDataset === "pois" ? selectedId : "";
	const excludeCompanyId = selectedDataset === "companies" ? selectedId : "";
	const hasActiveIndustryFilter =
		options.hasActiveIndustryFilter ??
		(options.filteredIndustryKinds?.length ?? 0) > 0;
	const hasActiveSearchQuery =
		options.hasActiveSearchQuery ?? (options.searchMatchIds?.length ?? 0) > 0;

	const hasLayer = (id: string): boolean =>
		typeof map.getLayer === "function" ? Boolean(map.getLayer(id)) : true;
	const setLayout = (id: string, prop: string, value: unknown) => {
		if (hasLayer(id)) map.setLayoutProperty(id, prop, value);
	};
	const setPaint = (id: string, prop: string, value: unknown) => {
		if (hasLayer(id)) map.setPaintProperty(id, prop, value);
	};
	const setFilter = (id: string, filter: unknown) => {
		if (hasLayer(id)) map.setFilter(id, filter);
	};

	// Always propagate policy to local context & PMTiles modules so late-loading
	// layers never pop back visible on VIETMAP and cleanly restore on Local/WeMap.
	const surfaceFillsVisible = policy.policyActive
		? false
		: hueLocalSurfaceFillsVisible(
				policy.activeBasemap,
				options.hasBasemapStyle ?? policy.activeBasemap !== "local",
			);
	// SAFETY: the SDK map exposes the three paint/layout mutators this
	// structural policy target names.
	applyLocalContextDisplayPolicy(
		map as unknown as LocalContextPolicyMapTarget,
		policy,
		{
			labelsOn,
			surfaceFillsVisible,
		},
	);
	applyPmtilesDisplayPolicy(map, policy, {
		labelsOn,
		surfaceFillsVisible,
	});

	// Apply explicit neutral raster paint when VIETMAP is in light/original/3d.
	if (policy.policyActive && policy.rasterPaint && options.rasterLayerIds) {
		for (const rasterId of options.rasterLayerIds) {
			for (const [prop, val] of Object.entries(policy.rasterPaint)) {
				setPaint(rasterId, prop, val);
			}
		}
	}

	// Ensure §4.2 SVG icons are registered when VIETMAP policy is active (guarded
	// cleanly against headless/node runtimes where Image is unavailable).
	if (policy.policyActive && !map.hasImage?.(HUE_ICON_SPECS["map-pin"].id)) {
		void registerHueMapIconsSafe(map);
	}

	// Pin & label deduplication: selected POI/company ID is excluded from base
	// pin and label layers so `hue-selected-point-pin` / popup never doubles it.
	setFilter("hue-pois-pin", wemapPinFilterWithExclude(excludePoiId));
	setFilter(
		"hue-pois-pin-featured",
		wemapFeaturedFilterWithExclude(excludePoiId),
	);
	setFilter(
		"hue-pois-cluster-pin",
		wemapClusterPinFilterWithExclude(excludePoiId),
	);
	setFilter(
		"hue-companies-pin",
		wemapCompanyPinFilterWithExclude(excludeCompanyId),
	);
	for (const id of [
		"hue-pois-name",
		"hue-pois-featured-name",
		"hue-pois-cluster-name",
		"hue-pois-featured-cluster-name",
	]) {
		setFilter(id, wemapSelectionLabelFilter(id, excludePoiId));
	}
	setFilter(
		"hue-companies-name",
		wemapSelectionLabelFilter("hue-companies-name", excludeCompanyId),
	);

	if (policy.policyActive) {
		const isDark = mode === "dark";
		const labelColor = isDark
			? HUE_VIETMAP_DARK_LABEL_COLOR
			: HUE_VIETMAP_LABEL_COLOR;
		const haloColor = isDark ? HUE_VIETMAP_DARK_HALO_COLOR : "#ffffff";

		const visibility = hueVietmapLayerVisibility(policy, {
			pointMode,
			labelsOn,
			hasActiveSearchQuery,
			hasActiveIndustryFilter,
			selectedDataset,
		});
		for (const [id, shown] of Object.entries(visibility)) {
			setLayout(id, "visibility", shown ? "visible" : "none");
		}
		const showWardExtrusion =
			policy.effectiveVisible.population &&
			policy.wardFillOpacity > 0 &&
			policy.effectiveStyle === "3d";
		setLayout(
			"hue-wards-extrusion",
			"visibility",
			showWardExtrusion ? "visible" : "none",
		);

		// Ward fill & hit target (§2.3)
		setPaint("hue-wards-fill", "fill-color", wemapFillColorExpression(mode));
		setPaint("hue-wards-fill", "fill-opacity", policy.wardFillOpacity);
		setPaint("hue-wards-hit", "fill-opacity", 0);

		// Ward & city boundaries (§2.3)
		const subtleWardOutline =
			(policy.purpose === "explore" || policy.purpose === "original") &&
			mode !== "dark";
		setPaint("hue-wards-line", "line-color", wemapWardLineColor(mode));
		setPaint("hue-wards-line", "line-opacity", subtleWardOutline ? 0.45 : 0.8);
		setPaint(
			"hue-wards-line",
			"line-width",
			subtleWardOutline ? 1 : wemapWardLineWidth(mode),
		);
		setPaint("hue-city-line", "line-color", wemapCityLineColor(mode));
		setPaint("hue-city-line", "line-opacity", wemapCityLineOpacity(mode));

		// Selection highlight (§2.2–2.3)
		setPaint("hue-selected-fill", "fill-color", policy.selectionOutlineColor);
		setPaint("hue-selected-fill", "fill-opacity", policy.selectionFillOpacity);
		setLayout(
			"hue-selected-fill",
			"visibility",
			policy.selectionFillOpacity > 0 ? "visible" : "none",
		);
		const showSelectionOutline = policy.purpose !== "original" || hasSelection;
		setPaint(
			"hue-selected-outline",
			"line-color",
			policy.selectionOutlineColor,
		);
		setPaint(
			"hue-selected-outline",
			"line-width",
			policy.selectionOutlineWidth,
		);
		setLayout(
			"hue-selected-outline",
			"visibility",
			showSelectionOutline ? "visible" : "none",
		);
		setPaint(
			"hue-selected-wards-line",
			"line-color",
			policy.selectionOutlineColor,
		);
		setPaint(
			"hue-selected-wards-line",
			"line-width",
			policy.selectionOutlineWidth,
		);
		setLayout(
			"hue-selected-wards-line",
			"visibility",
			policy.effectiveVisible.wards ||
				(policy.purpose === "original" && selectedDataset === "wards")
				? "visible"
				: "none",
		);
		// Selected road stays highlighted even when OSM road overlay is off!
		const showSelectedRoadLine =
			policy.highlightSelectedRoad ||
			selectedDataset === "roads" ||
			Boolean(options.selectedRoadId) ||
			policy.purpose !== "original";
		setPaint("hue-selected-line", "line-color", policy.selectionOutlineColor);
		setPaint("hue-selected-line", "line-width", wemapSelectedLineWidth);
		setLayout(
			"hue-selected-line",
			"visibility",
			showSelectedRoadLine ? "visible" : "none",
		);

		// A selected landmark keeps its seal (rendered above); every other point
		// wears the standardized 38×38 `#0F766E` teardrop pin (§4.2).
		const selectedFeaturedSeal =
			selectedDataset === "pois" && featuredLandmarkIds.includes(selectedId);
		setLayout(
			"hue-selected-point-pin",
			"visibility",
			showSelectionOutline && !selectedFeaturedSeal ? "visible" : "none",
		);
		setLayout(
			"hue-selected-point-pin",
			"icon-image",
			HUE_ICON_SPECS["map-pin"].id,
		);
		setLayout("hue-selected-point-pin", "icon-anchor", "bottom");
		setLayout("hue-selected-point-pin", "icon-size", 1);
		setLayout(
			"hue-selected-point-pin",
			"symbol-sort-key",
			HUE_SYMBOL_SORT_PRIORITY.selected,
		);
		setLayout("hue-selected-point", "visibility", "none");
		setLayout("hue-selected-halo", "visibility", "none");
		setPaint(
			"hue-selected-point",
			"circle-color",
			policy.selectionOutlineColor,
		);
		setPaint(
			"hue-selected-point",
			"circle-stroke-color",
			policy.selectionOutlineColor,
		);
		setPaint("hue-selected-halo", "circle-color", policy.selectionOutlineColor);
		setPaint(
			"hue-selected-halo",
			"circle-stroke-color",
			policy.selectionOutlineColor,
		);

		// Standardized §4.2 circular 24×24 SVG category icons on POI/company layers
		const poiIconExpr = hueVietmapIconExpression(poiKinds, "pois");
		const companyIconExpr = hueVietmapIconExpression(poiKinds, "companies");
		const poiSortKey = hueVietmapSymbolSortKey("pois", {
			selectedId,
			selectedDataset,
			searchMatchIds: options.searchMatchIds,
			filteredIndustryKinds: options.filteredIndustryKinds,
		});
		const companySortKey = hueVietmapSymbolSortKey("companies", {
			selectedId,
			selectedDataset,
			searchMatchIds: options.searchMatchIds,
			filteredIndustryKinds: options.filteredIndustryKinds,
		});
		const poiIconPad = policy.poiZoomTier === "street-selective" ? 6 : 3;

		setLayout("hue-pois-pin", "icon-image", poiIconExpr);
		setLayout("hue-pois-pin", "icon-size", 1);
		setLayout("hue-pois-pin", "icon-padding", poiIconPad);
		setLayout("hue-pois-pin", "symbol-sort-key", poiSortKey);

		setLayout("hue-pois-pin-featured", "icon-image", featuredSealExpression);
		setLayout("hue-pois-pin-featured", "icon-size", pinIconSize);
		setLayout("hue-pois-pin-featured", "icon-padding", 2);
		setLayout("hue-pois-pin-featured", "symbol-sort-key", poiSortKey);

		setLayout("hue-pois-cluster-pin", "icon-image", poiIconExpr);
		setLayout("hue-pois-cluster-pin", "icon-size", 1);
		setLayout("hue-pois-cluster-pin", "symbol-sort-key", poiSortKey);

		setLayout("hue-companies-pin", "icon-image", companyIconExpr);
		setLayout("hue-companies-pin", "icon-size", 0.9);
		setLayout("hue-companies-pin", "icon-padding", 5);
		setLayout("hue-companies-pin", "symbol-sort-key", companySortKey);

		// Typography & label refinement on VIETMAP (§3.1)
		const secondaryPadding =
			policy.poiZoomTier === "street-selective" ? 14 : 12;
		for (const id of ["hue-pois-name", "hue-pois-cluster-name"]) {
			setLayout(id, "text-font", [...HUE_VIETMAP_LABEL_FONT]);
			setLayout(id, "text-size", 11.5);
			setLayout(id, "text-max-width", HUE_VIETMAP_LABEL_MAX_WIDTH);
			setLayout(id, "text-allow-overlap", false);
			setLayout(id, "text-padding", secondaryPadding);
			setLayout(id, "text-variable-anchor", ["right", "left", "top", "bottom"]);
			setLayout(id, "symbol-sort-key", poiSortKey);
			setPaint(id, "text-color", labelColor);
			setPaint(id, "text-halo-color", haloColor);
			setPaint(id, "text-halo-width", HUE_VIETMAP_LABEL_HALO_WIDTH);
		}
		for (const id of [
			"hue-pois-featured-name",
			"hue-pois-featured-cluster-name",
		]) {
			setLayout(id, "text-font", [...HUE_VIETMAP_LABEL_FONT]);
			setLayout(id, "text-size", 13.5);
			setLayout(id, "text-max-width", HUE_VIETMAP_LABEL_MAX_WIDTH);
			setLayout(id, "text-allow-overlap", false);
			setLayout(id, "text-padding", 12);
			setLayout(id, "text-variable-anchor", ["right", "left", "top", "bottom"]);
			setLayout(id, "symbol-sort-key", poiSortKey);
			setPaint(id, "text-color", labelColor);
			setPaint(id, "text-halo-color", haloColor);
			setPaint(id, "text-halo-width", HUE_VIETMAP_LABEL_HALO_WIDTH);
		}
		setLayout("hue-companies-name", "text-font", [...HUE_VIETMAP_LABEL_FONT]);
		setLayout("hue-companies-name", "text-size", 11);
		setLayout(
			"hue-companies-name",
			"text-max-width",
			HUE_VIETMAP_LABEL_MAX_WIDTH,
		);
		setLayout("hue-companies-name", "text-allow-overlap", false);
		setLayout("hue-companies-name", "text-padding", 10);
		setLayout("hue-companies-name", "text-variable-anchor", [
			"right",
			"left",
			"top",
			"bottom",
		]);
		setLayout("hue-companies-name", "symbol-sort-key", companySortKey);
		setPaint("hue-companies-name", "text-color", labelColor);
		setPaint("hue-companies-name", "text-halo-color", haloColor);
		setPaint(
			"hue-companies-name",
			"text-halo-width",
			HUE_VIETMAP_LABEL_HALO_WIDTH,
		);

		setLayout("hue-wards-label", "text-font", [...HUE_VIETMAP_LABEL_FONT]);
		setLayout("hue-wards-label", "text-size", [
			"interpolate",
			["linear"],
			["zoom"],
			8,
			11,
			12,
			12.5,
			15,
			13.5,
		]);
		setLayout("hue-wards-label", "text-max-width", HUE_VIETMAP_LABEL_MAX_WIDTH);
		setLayout("hue-wards-label", "text-allow-overlap", false);
		setPaint("hue-wards-label", "text-color", labelColor);
		setPaint("hue-wards-label", "text-halo-color", haloColor);
		setPaint(
			"hue-wards-label",
			"text-halo-width",
			HUE_VIETMAP_LABEL_HALO_WIDTH,
		);

		setLayout("hue-pois-cluster-count", "text-font", [
			...HUE_VIETMAP_LABEL_FONT,
		]);
		setLayout("hue-companies-cluster-count", "text-font", [
			...HUE_VIETMAP_LABEL_FONT,
		]);
		return;
	}

	/* ---- Legacy / Non-VIETMAP restoration (WeMap / Local / study tabs) ---- */
	const legacyVis = wemapLayerVisibility(
		policy.effectiveVisible,
		labelsOn,
		pointMode,
	);
	for (const [id, shown] of Object.entries(legacyVis)) {
		setLayout(id, "visibility", shown ? "visible" : "none");
	}
	const legacyWardFillOpacity = wemapWardFillOpacity(
		options.legacyWardOpacity ?? policy.wardFillOpacity,
		mode,
	);
	const showLegacyWardExtrusion =
		policy.effectiveVisible.population &&
		legacyWardFillOpacity > 0 &&
		mode === "3d";
	setLayout(
		"hue-wards-extrusion",
		"visibility",
		showLegacyWardExtrusion ? "visible" : "none",
	);
	// Detailed street/alley names replace `hue-roads-label` in legacy mode too.
	setLayout("hue-roads-label", "visibility", "none");

	// Restore ward fill, hit, boundaries, city line, and road inks
	setPaint("hue-wards-fill", "fill-color", wemapFillColorExpression(mode));
	setPaint("hue-wards-fill", "fill-opacity", legacyWardFillOpacity);
	setPaint("hue-wards-hit", "fill-opacity", 0);
	setPaint("hue-wards-line", "line-color", wemapWardLineColor(mode));
	setPaint("hue-wards-line", "line-width", wemapWardLineWidth(mode));
	setPaint("hue-wards-line", "line-opacity", 0.8);
	setPaint("hue-city-line", "line-color", wemapCityLineColor(mode));
	setPaint("hue-city-line", "line-opacity", wemapCityLineOpacity(mode));

	const ink = wemapRoadInk(mode);
	setPaint("hue-roads-casing", "line-color", ink.casing);
	setPaint(
		"hue-roads-thoroughfare",
		"line-color",
		wemapThoroughfareColor(mode),
	);
	setPaint("hue-roads-street", "line-color", ink.street);
	setPaint("hue-roads-alley", "line-color", ink.alley);

	// Restore legacy selection highlight (`#c22e62`, policy fill opacity, circle + halo)
	setLayout(
		"hue-selected-fill",
		"visibility",
		policy.selectionFillOpacity > 0 ? "visible" : "none",
	);
	setPaint("hue-selected-fill", "fill-color", LEGACY_SELECTION_OUTLINE_COLOR);
	setPaint("hue-selected-fill", "fill-opacity", policy.selectionFillOpacity);

	setLayout("hue-selected-outline", "visibility", "visible");
	setPaint(
		"hue-selected-outline",
		"line-color",
		LEGACY_SELECTION_OUTLINE_COLOR,
	);
	setPaint(
		"hue-selected-outline",
		"line-width",
		LEGACY_SELECTION_OUTLINE_WIDTH,
	);

	setPaint(
		"hue-selected-wards-line",
		"line-color",
		LEGACY_SELECTION_OUTLINE_COLOR,
	);
	setPaint("hue-selected-wards-line", "line-width", wemapSelectedWardLineWidth);

	setLayout("hue-selected-line", "visibility", "visible");
	setPaint("hue-selected-line", "line-color", LEGACY_SELECTION_OUTLINE_COLOR);
	setPaint("hue-selected-line", "line-width", wemapSelectedLineWidth);

	setLayout("hue-selected-point-pin", "visibility", "none");
	setLayout("hue-selected-point", "visibility", "visible");
	setPaint(
		"hue-selected-point",
		"circle-color",
		LEGACY_SELECTION_OUTLINE_COLOR,
	);
	setPaint(
		"hue-selected-point",
		"circle-stroke-color",
		LEGACY_SELECTION_OUTLINE_COLOR,
	);
	setLayout("hue-selected-halo", "visibility", "visible");
	setPaint("hue-selected-halo", "circle-color", LEGACY_SELECTION_OUTLINE_COLOR);
	setPaint(
		"hue-selected-halo",
		"circle-stroke-color",
		LEGACY_SELECTION_OUTLINE_COLOR,
	);
	setPaint("hue-selected-halo", "circle-opacity", 0.22);

	// Restore legacy Canvas2D sprites & sort keys
	const legacyPoiIcons = mapIconExpression(poiKinds);
	setLayout("hue-pois-pin", "icon-image", legacyPoiIcons);
	setLayout("hue-pois-pin", "icon-size", pinIconSize);
	setLayout("hue-pois-pin", "icon-padding", 2);
	setLayout("hue-pois-pin", "symbol-sort-key", wemapPinSortKey());

	setLayout("hue-pois-pin-featured", "icon-image", featuredSealExpression);
	setLayout("hue-pois-pin-featured", "icon-size", pinIconSize);

	setLayout("hue-pois-cluster-pin", "icon-image", legacyPoiIcons);
	setLayout("hue-pois-cluster-pin", "icon-size", pinIconSize);
	setLayout("hue-pois-cluster-pin", "symbol-sort-key", wemapPinSortKey());

	setLayout("hue-companies-pin", "icon-image", mapCompanyIconExpression());
	setLayout("hue-companies-pin", "icon-size", pinIconSize);
	setLayout("hue-companies-pin", "icon-padding", 4);

	// Restore legacy typography (`Arial Bold`, `2.4px` halo, legacy colors/sizes)
	for (const id of [
		"hue-pois-name",
		"hue-pois-featured-name",
		"hue-pois-cluster-name",
		"hue-pois-featured-cluster-name",
	]) {
		setLayout(id, "text-font", [...HUE_LEGACY_LABEL_FONT]);
		setLayout(id, "text-size", 13);
		setLayout(id, "text-max-width", 12);
		setLayout(id, "text-allow-overlap", false);
		setLayout(id, "text-padding", 12);
		setLayout(id, "text-variable-anchor", ["right", "left", "top", "bottom"]);
		setLayout(id, "symbol-sort-key", wemapLabelSortKey("pois"));
		setPaint(id, "text-color", "#103663");
		setPaint(id, "text-halo-color", "#fff");
		setPaint(id, "text-halo-width", HUE_LEGACY_LABEL_HALO_WIDTH);
	}
	setLayout("hue-companies-name", "text-font", [...HUE_LEGACY_LABEL_FONT]);
	setLayout("hue-companies-name", "text-size", [
		"interpolate",
		["linear"],
		["zoom"],
		wemapLabelZoom.companies,
		12.5,
		18,
		14,
	]);
	setLayout("hue-companies-name", "text-max-width", 12);
	setLayout("hue-companies-name", "text-allow-overlap", false);
	setLayout("hue-companies-name", "text-padding", 10);
	setLayout("hue-companies-name", "text-variable-anchor", [
		"right",
		"left",
		"top",
		"bottom",
	]);
	setLayout(
		"hue-companies-name",
		"symbol-sort-key",
		wemapLabelSortKey("companies"),
	);
	setPaint("hue-companies-name", "text-color", "#571276");
	setPaint("hue-companies-name", "text-halo-color", "#fff");
	setPaint(
		"hue-companies-name",
		"text-halo-width",
		HUE_LEGACY_LABEL_HALO_WIDTH,
	);

	const wardLabelInk = wemapWardLabelPaint(mode);
	setLayout("hue-wards-label", "text-font", [...HUE_LEGACY_LABEL_FONT]);
	setLayout("hue-wards-label", "text-size", [
		"interpolate",
		["linear"],
		["zoom"],
		8,
		11,
		11,
		13,
		14,
		15,
	]);
	setLayout("hue-wards-label", "text-max-width", 9);
	setLayout("hue-wards-label", "text-allow-overlap", false);
	setPaint("hue-wards-label", "text-color", wardLabelInk["text-color"]);
	setPaint(
		"hue-wards-label",
		"text-halo-color",
		wardLabelInk["text-halo-color"],
	);
	setPaint("hue-wards-label", "text-halo-width", 1.8);

	setLayout("hue-pois-cluster-count", "text-font", [...HUE_LEGACY_LABEL_FONT]);
	setLayout("hue-companies-cluster-count", "text-font", [
		...HUE_LEGACY_LABEL_FONT,
	]);
}

/* ------------------------------- Co-located Click & Camera Padding (§3) */

/** Screen-pixel radius around a click used to gather co-located establishments. */
export const HUE_CLICK_TOLERANCE_PX = 6;

export type QueryableRenderedFeature = {
	layer?: { id?: string };
	properties?: Record<string, unknown> | null;
	geometry?: Geometry | null;
	dataset?: Dataset;
};

export type ColocatedEstablishment = {
	dataset: "pois" | "companies";
	id: string;
	name: string;
	kind?: string;
	layerId?: string;
};

/**
 * Pure helper (§3.1) that takes rendered features queried within a small click
 * tolerance (`~6px`), filters out clusters and non-establishment layers, and
 * deduplicates by `(dataset, id)` so `HueMap.tsx` can offer a clean selection
 * list whenever >1 distinct POI/company shares coordinates.
 */
export function collectColocatedFeatures(
	features: readonly QueryableRenderedFeature[],
): ColocatedEstablishment[] {
	const layerDatasets = wemapLayerDatasets();
	const seen = new Set<string>();
	const result: ColocatedEstablishment[] = [];
	for (const feature of features) {
		const props = feature.properties ?? {};
		if (props.cluster === true || props.point_count != null) continue;
		const layerId = feature.layer?.id;
		const rawDataset =
			feature.dataset ??
			(layerId ? layerDatasets[layerId] : undefined) ??
			(typeof props.dataset === "string"
				? (props.dataset as Dataset)
				: undefined);
		if (rawDataset !== "pois" && rawDataset !== "companies") continue;
		const id = String(props.id ?? "").trim();
		if (!id) continue;
		const key = `${rawDataset}:${id}`;
		if (seen.has(key)) continue;
		seen.add(key);
		const name = typeof props.name === "string" ? props.name.trim() : "";
		const kind = typeof props.kind === "string" ? props.kind.trim() : undefined;
		result.push({
			dataset: rawDataset,
			id,
			name,
			...(kind ? { kind } : {}),
			...(layerId ? { layerId } : {}),
		});
	}
	return result;
}

export const HUE_DESKTOP_BREAKPOINT_PX = 768;
export const HUE_DESKTOP_PANEL_WIDTH_PX = 360;
export const HUE_DEFAULT_TOOLBAR_TOP_PX = 72;
export const HUE_FOCUS_BASE_PADDING_PX = 40;

export type HueFocusPadding = {
	top: number;
	right: number;
	bottom: number;
	left: number;
};

/**
 * Computes MapLibre camera padding (§3.2) so focusing on Phú Xuân or any
 * POI/ward accounts for the open 360px left detail panel on desktop and the
 * top toolbar without shifting any real GeoJSON coordinates.
 */
export function computeFocusPadding(
	viewportWidth: number,
	panelOpen: boolean,
	toolbarTopPx = HUE_DEFAULT_TOOLBAR_TOP_PX,
): HueFocusPadding {
	const safeWidth =
		Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1280;
	const safeToolbar =
		Number.isFinite(toolbarTopPx) && toolbarTopPx >= 0
			? toolbarTopPx
			: HUE_DEFAULT_TOOLBAR_TOP_PX;
	const isDesktop = safeWidth >= HUE_DESKTOP_BREAKPOINT_PX;
	const panelInset =
		panelOpen && isDesktop
			? Math.min(HUE_DESKTOP_PANEL_WIDTH_PX, Math.max(0, safeWidth - 240))
			: 0;
	const base = isDesktop ? HUE_FOCUS_BASE_PADDING_PX : 24;
	return {
		top: Math.round(safeToolbar + 16),
		right: base,
		bottom: base,
		left: Math.round(panelInset + base),
	};
}

/** WGS84 bbox of a collection, or null when it has no coordinates. */
export function wemapBounds(
	collection: FeatureCollection | undefined,
): BBox | null {
	let west = Number.POSITIVE_INFINITY;
	let south = Number.POSITIVE_INFINITY;
	let east = Number.NEGATIVE_INFINITY;
	let north = Number.NEGATIVE_INFINITY;
	const visit = (coordinates: unknown) => {
		if (!Array.isArray(coordinates)) return;
		if (
			typeof coordinates[0] === "number" &&
			typeof coordinates[1] === "number"
		) {
			const [lng, lat] = coordinates as [number, number];
			if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
			west = Math.min(west, lng);
			east = Math.max(east, lng);
			south = Math.min(south, lat);
			north = Math.max(north, lat);
			return;
		}
		for (const child of coordinates) visit(child);
	};
	const visitGeometry = (geometry: Geometry | null | undefined) => {
		if (!geometry) return;
		if (geometry.type === "GeometryCollection") {
			for (const child of geometry.geometries) visitGeometry(child);
			return;
		}
		visit(geometry.coordinates);
	};
	for (const feature of collection?.features ?? [])
		visitGeometry(feature.geometry);
	if (!(west <= east && south <= north)) return null;
	return [west, south, east, north];
}

/** City extent for the reset action, falling back to the ward union. */
export function wemapCityBounds(data: Data): BBox | null {
	return wemapBounds(data.city) ?? wemapBounds(data.wards);
}

/**
 * Options for `fitBounds`: `fitBounds` wants SW/NE corners, so keep the bbox in
 * lon/lat order and let the caller pass the padding it has room for.
 */
export function wemapFitOptions(
	bounds: BBox,
	padding = 32,
): {
	bounds: [[number, number], [number, number]];
	padding: number;
	maxZoom: number;
} {
	return {
		bounds: [
			[bounds[0], bounds[1]],
			[bounds[2], bounds[3]],
		],
		padding,
		maxZoom: 15.5,
	};
}

/** A box in viewport pixels: the whole canvas, or the part of it nothing covers. */
export type WemapFrame = {
	x: number;
	y: number;
	width: number;
	height: number;
};

/**
 * Overlays sitting on the canvas, in viewport pixels: the sticky header above it,
 * the phone sheet pinned over its bottom, the desktop place card on its left.
 * Each is `null` when that overlay is not on the map at all.
 */
export type WemapOverlays = {
	headerBottom?: number | null;
	sheetTop?: number | null;
	cardRight?: number | null;
};

/**
 * Canvas pixels an overlay hides, one figure per edge. In Huế only the top (the
 * sticky header), the bottom (a phone sheet) and the left (the place card) are ever
 * taken; `right` stays for symmetry, so a plan is a plain box inset.
 */
export type WemapInsets = {
	top: number;
	right: number;
	bottom: number;
	left: number;
};

/**
 * Least canvas a fit will aim at. Only a pathological overlay — a sheet dragged
 * over the whole map — reaches it; the figure exists so a fully covered canvas
 * zooms to the region instead of to the world.
 */
export const wemapVisibleFloor = 48;

function clampSpan(value: number, room: number): number {
	if (!Number.isFinite(value) || value <= 0) return 0;
	return Math.max(0, Math.min(value, room));
}

/**
 * What each overlay hides of the canvas. A phone sheet hides the canvas bottom,
 * the desktop card its left edge, and the sticky header the top once the map has
 * scrolled up behind it. No edge gives up the whole map: the floor stays.
 */
export function wemapFrameInsets(
	frame: { x: number; y: number; width: number; height: number },
	overlays: WemapOverlays,
): WemapInsets {
	const height = Math.max(0, frame.height);
	const width = Math.max(0, frame.width);
	const top = clampSpan(
		overlays.headerBottom == null ? 0 : overlays.headerBottom - frame.y,
		height - wemapVisibleFloor,
	);
	const bottom = clampSpan(
		overlays.sheetTop == null ? 0 : frame.y + height - overlays.sheetTop,
		height - top - wemapVisibleFloor,
	);
	const left = clampSpan(
		overlays.cardRight == null ? 0 : overlays.cardRight - frame.x,
		width - wemapVisibleFloor,
	);
	return { top, right: 0, bottom, left };
}

/**
 * The insets and the screen point a fit has to aim at: the middle of the part of
 * the canvas no overlay covers, minus the padding a fit keeps from its edge.
 */
export function wemapFramePlan(
	box: { width: number; height: number },
	frame: { width: number; height: number },
	insets: WemapInsets,
	padding: number,
): { zoomDelta: number; target: { x: number; y: number } } {
	const roomWidth = Math.max(0, frame.width - insets.left - insets.right);
	const roomHeight = Math.max(0, frame.height - insets.top - insets.bottom);
	// A thin strip still has to hold the box: the padding gives way to a sixth of
	// the room it has, so a sheet over most of the map leaves a circle, not a dot,
	// while a full canvas keeps the figure the caller asked for.
	const pad = Math.max(
		8,
		Math.min(padding, Math.min(roomWidth, roomHeight) / 6),
	);
	const available = {
		width: Math.max(1, roomWidth - 2 * pad),
		height: Math.max(1, roomHeight - 2 * pad),
	};
	let scale = Number.POSITIVE_INFINITY;
	const width = Number.isFinite(box.width) ? Math.max(0, box.width) : 0;
	const height = Number.isFinite(box.height) ? Math.max(0, box.height) : 0;
	if (width > 0) scale = Math.min(scale, available.width / width);
	if (height > 0) scale = Math.min(scale, available.height / height);
	return {
		zoomDelta: Math.log2(scale),
		target: {
			x: insets.left + pad + available.width / 2,
			y: insets.top + pad + available.height / 2,
		},
	};
}

/**
 * The overlays in place over the canvas, measured. A phone sheet is fixed to the
 * viewport, the desktop place card floats inside the stage; both are found from
 * the canvas itself, so no caller has to pass them down.
 */
export function wemapOverlays(canvas: HTMLElement): WemapOverlays {
	const overlays: WemapOverlays = {};
	const header = canvas.ownerDocument.querySelector("header.site-header");
	if (header) overlays.headerBottom = header.getBoundingClientRect().bottom;
	const panel = canvas
		.closest(".hue-stage")
		?.querySelector<HTMLElement>('.hue-detail[data-filled="true"]');
	if (!panel) return overlays;
	const position = getComputedStyle(panel).position;
	const rect = panel.getBoundingClientRect();
	if (position === "fixed") {
		overlays.sheetTop = rect.top;
		const search = canvas
			.closest(".hue-map")
			?.querySelector(".hue-search-pill");
		if (search)
			overlays.headerBottom = Math.max(
				overlays.headerBottom ?? 0,
				search.getBoundingClientRect().bottom,
			);
	} else if (position === "absolute") overlays.cardRight = rect.right;
	return overlays;
}

/**
 * Where a fit has to aim: the canvas box and what its overlays hide. A fixed
 * sheet is read in viewport pixels, so the map is scrolled clear of the sticky
 * header first — the same rule the map's own scroll margin states in CSS.
 */
export function wemapFraming(
	map: WemapMap,
): { frame: WemapFrame; insets: WemapInsets } | null {
	try {
		const canvas = map.getCanvas();
		const panel = canvas
			.closest(".hue-stage")
			?.querySelector('.hue-detail[data-filled="true"]');
		if (panel && getComputedStyle(panel).position === "fixed")
			canvas
				.closest(".hue-map")
				?.scrollIntoView({ block: "start", behavior: "instant" });
		const frame = canvas.getBoundingClientRect();
		return { frame, insets: wemapFrameInsets(frame, wemapOverlays(canvas)) };
	} catch {
		return null;
	}
}

/**
 * Canvas a point's name bubble needs below it: its own height plus the offset the
 * popup keeps from the point. Measured, so a longer place name reserves more.
 */
function wemapLabelRoom(map: WemapMap): number {
	try {
		const label = map
			.getContainer()
			.querySelector<HTMLElement>(".hue-point-name");
		return label ? label.getBoundingClientRect().height + 14 : 96;
	} catch {
		return 96;
	}
}

/**
 * Frame `bounds` in the part of the canvas nothing covers. `fitBounds` cannot do
 * that: it centres the box in a symmetrically padded canvas, so an overlay on one
 * edge only arrives as an offset, and its zoom can leave the box short of the room
 * it was handed. Projecting the box once and aiming the camera at the middle of the
 * visible part is exact — and because the selection fit and the radius fit both
 * come through here, neither can shift a camera the other has just placed.
 *
 * `labelRoom` is the canvas a selected point's name bubble takes below it: the SDK
 * hangs the bubble under a point near the canvas top, so a short visible strip has
 * to reserve that half of it or the bubble lands under the phone sheet.
 */
export function wemapFitVisible(
	map: WemapMap,
	bounds: BBox,
	framing: { frame: WemapFrame; insets: WemapInsets },
	options: {
		padding?: number;
		minZoom?: number;
		maxZoom?: number;
		labelRoom?: number;
	} = {},
): boolean {
	try {
		const corners = [bounds[0], bounds[2]].flatMap((lon) =>
			[bounds[1], bounds[3]].map((lat) => map.project([lon, lat] as never)),
		);
		const span = (axis: "x" | "y") => {
			const values = corners.map((p) => p[axis]);
			return Math.max(...values) - Math.min(...values);
		};
		const plan = wemapFramePlan(
			{ width: span("x"), height: span("y") },
			framing.frame,
			framing.insets,
			options.padding ?? 48,
		);
		const zoom = Math.max(
			options.minZoom ?? 0,
			Math.min(options.maxZoom ?? 16, map.getZoom() + plan.zoomDelta),
		);
		const target = {
			x: plan.target.x,
			y: Math.max(
				framing.insets.top + 8,
				plan.target.y - (options.labelRoom ?? 0) / 2,
			),
		};
		const center: [number, number] = [
			(bounds[0] + bounds[2]) / 2,
			(bounds[1] + bounds[3]) / 2,
		];
		map.jumpTo({ center, zoom } as never);
		// The box now hangs at the canvas middle. Moving the camera to the point that
		// currently sits opposite the visible middle puts the box on that middle.
		const middle = map.project(map.getCenter() as never);
		const aim = map.unproject([
			2 * middle.x - target.x,
			2 * middle.y - target.y,
		] as never);
		map.jumpTo({ center: [aim.lng, aim.lat], zoom } as never);
		return true;
	} catch {
		return false;
	}
}

/** Resolve the original feature behind a click, by matching `properties.id`. */
export function wemapFindFeature(
	data: Data,
	dataset: Dataset,
	id: string,
): Feature | null {
	const features: Feature[] = data[dataset]?.features ?? [];
	return (
		features.find((feature) => String(feature.properties?.id ?? "") === id) ??
		null
	);
}

/** What a hovered pin says about itself: a title and one short line. */
export type WemapHoverCard = { title: string; meta: string };

/**
 * Name, kind and ward of the pin under the cursor, from the source feature only.
 * The card adds nothing the file does not say, and an unnamed point falls back
 * to the page's own wording instead of a blank bubble.
 */
export function wemapHoverCard(
	feature: Feature,
	options: { locale: Locale; wardName: string; unnamed: string },
): WemapHoverCard {
	const properties = (feature.properties ?? {}) as Record<string, unknown>;
	const text = (value: unknown): string =>
		typeof value === "string" ? value.trim() : "";
	const siteType = text(properties.siteType);
	const kind = text(properties.kind);
	// A company source is the more precise fact; a kind is the fallback.
	let type = "";
	if (siteType) type = siteTypeLabel(siteType, options.locale);
	else if (kind) type = kindLabel(kind, options.locale);
	return {
		title: text(properties.name) || options.unnamed,
		meta: [type, options.wardName, text(properties.address)]
			.filter(Boolean)
			.join(" · "),
	};
}

/** wardView shares the source geometry but decorates fresh properties per filter. */
export function sameWardPaint(
	before?: FeatureCollection,
	after?: FeatureCollection,
): boolean {
	return (
		!!before &&
		!!after &&
		before.features.length === after.features.length &&
		before.features.every((ward, i) => {
			const next = after.features[i];
			return (
				ward.geometry === next.geometry &&
				ward.properties?.id === next.properties?.id &&
				ward.properties?.fillColor === next.properties?.fillColor &&
				ward.properties?.hueHeight === next.properties?.hueHeight &&
				ward.properties?.fillOpacity === next.properties?.fillOpacity
			);
		})
	);
}

export function wemapDataCollection(
	data: Data,
	dataset: Dataset,
): FeatureCollection {
	return data[dataset] ?? emptyCollection;
}

type WemapModule = typeof import("wemap-gl-js/esm");
export type WemapMap = InstanceType<WemapModule["Map"]>;
type WemapMapOptions = ConstructorParameters<WemapModule["Map"]>[0];
type WemapLayerSpec = Parameters<WemapMap["addLayer"]>[0];
type WemapSourceSpec = Parameters<WemapMap["addSource"]>[1];

/**
 * The camera a remount has to resume from, so handing the canvas to the other
 * engine never moves the map the user was reading.
 */
export type WemapCamera = {
	center: [number, number];
	zoom: number;
	pitch?: number;
	bearing?: number;
};

async function loadSdk(engine: MapEngine): Promise<WemapModule> {
	if (engine === "wemap") {
		const [sdk, wemapCss] = await Promise.all([
			import("wemap-gl-js/esm"),
			import("./hue-wemap-css"),
		]);
		await wemapCss.waitForWemapCss();
		return sdk;
	}
	const [sdk] = await Promise.all([
		import("maplibre-gl"),
		import("./hue-maplibre-css"),
	]);
	// Idempotently register `pmtiles://` on MapLibre GL (`wemap-gl-js` lacks `addProtocol`).
	registerPmtilesProtocol(sdk);
	// Let wards render while a different worker indexes the 30k-road layer.
	if (navigator.hardwareConcurrency >= 6) sdk.setWorkerCount(3);
	// Webpack must see the literal URL and import.meta.url together to emit the worker.
	sdk.setWorkerUrl(
		new URL(
			"maplibre-gl/dist/maplibre-gl-worker.mjs",
			import.meta.url,
		).toString(),
	);
	// SAFETY: the shared GL surface is adapted for engine-specific options and cluster APIs.
	return sdk as unknown as WemapModule;
}

/** The callback shape both libraries use for a cluster answer. */
type WemapClusterCallback = (error: Error | null, zoom?: number) => void;

/** One clustered GeoJSON source, as either library exposes it. */
export type WemapClusterSource = {
	getClusterExpansionZoom(
		clusterId: number,
		callback?: WemapClusterCallback,
	): Promise<number> | WemapClusterSource;
};

/**
 * The expansion zoom of a cluster. MapLibre 6 returns a promise and no longer
 * calls a callback, the WeMap SDK calls back and returns the source, so asking
 * the wrong shape silently does nothing. Null means no expansion could be read.
 */
export async function wemapClusterExpansionZoom(
	engine: MapEngine,
	source: WemapClusterSource,
	clusterId: number,
): Promise<number | null> {
	const read = (zoom: unknown): number | null =>
		typeof zoom === "number" && Number.isFinite(zoom) ? zoom : null;
	if (engine === "maplibre") {
		try {
			return read(await source.getClusterExpansionZoom(clusterId));
		} catch {
			return null;
		}
	}
	return new Promise<number | null>((resolve) => {
		source.getClusterExpansionZoom(clusterId, (error, zoom) =>
			resolve(error ? null : read(zoom)),
		);
	});
}
export class WemapUnsupportedError extends Error {
	constructor() {
		super("This browser cannot draw WebGL maps");
		this.name = "WemapUnsupportedError";
	}
}

export type WemapHit = { dataset: Dataset; id: string };

/**
 * The hover mini-card: one absolutely placed node, written with `textContent` so
 * a place name can never reach the page as HTML. Position is a transform only,
 * so a pointer move never reflows the map, and the card takes no pointer events.
 */
function createHoverCard(
	container: HTMLElement,
	content: (feature: Feature) => WemapHoverCard,
): {
	show(feature: Feature, x: number, y: number): void;
	hide(): void;
	dispose(): void;
} {
	const card = document.createElement("div");
	card.className = "hue-hover-card";
	card.setAttribute("aria-hidden", "true");
	card.hidden = true;
	const title = document.createElement("strong");
	const meta = document.createElement("span");
	card.append(title, meta);
	container.append(card);
	let filled = "";
	let size = { width: 0, height: 0 };
	return {
		show(feature: Feature, x: number, y: number) {
			const id = String(feature.properties?.id ?? "");
			if (id !== filled) {
				const text = content(feature);
				title.textContent = text.title;
				meta.textContent = text.meta;
				meta.hidden = !text.meta;
				card.hidden = false;
				filled = id;
				// Measured once per card; a plain move only writes the transform.
				size = { width: card.offsetWidth, height: card.offsetHeight };
			}
			const left = Math.min(
				Math.max(4, x + 16),
				Math.max(4, container.clientWidth - size.width - 8),
			);
			const top = Math.min(
				Math.max(4, y + 16),
				Math.max(4, container.clientHeight - size.height - 8),
			);
			card.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
		},
		hide() {
			if (card.hidden) return;
			card.hidden = true;
			filled = "";
		},
		dispose() {
			card.remove();
		},
	};
}

export type WemapRenderer = {
	/** The live SDK map, for tools that live outside this component. */
	map: WemapMap;
	setData(data: Data): void;
	setVisible(visible: Record<Layer, boolean>): void;
	setLabels(labelsOn: boolean): void;
	setOpacity(opacity?: number): void;
	setSelectedCodes(codes?: string[]): void;
	setSelection(
		selection: Selection | null,
		fitCamera?: boolean,
		focusPadding?: HueFocusPadding,
	): void;
	setPointMode(mode: PointMode): void;
	/** Text for a point whose source has no name, e.g. after a locale switch. */
	setUnnamedPoint(text: string): void;
	/** Language of the hover card, so a locale switch reaches the canvas. */
	setLocale(locale: Locale): void;
	/** Resolves once the basemap is drawn; rejects when it cannot be loaded. */
	setBasemap(kind: HueBasemapKind, mode?: HueMapMode): Promise<void>;
	/**
	 * Draws the data layers over whatever is behind the canvas instead of the
	 * mode's own fill. The opt-in Google canvas is that backdrop.
	 */
	setBackdrop(transparent: boolean): void;
	/** Applies a resolved VIETMAP/legacy display policy in-place without recreating the map. */
	setDisplayPolicy(
		policy: HueDisplayPolicyResult,
		options?: ApplyHueDisplayPolicyOptions,
	): void;
	fitCity(): void;
	zoomBy(delta: number): void;
	resize(): void;
	dispose(): void;
};

const loadTimeoutMs = 10_000;

function waitForLoad(
	map: WemapMap,
	options: { cancelled?: () => boolean; signal?: AbortSignal } = {},
): Promise<void> {
	return new Promise((resolve, reject) => {
		const settle = (error?: Error) => {
			clearTimeout(timer);
			map.off("load", onLoad);
			options.signal?.removeEventListener("abort", onAbort);
			if (error) reject(error);
			else resolve();
		};
		const onLoad = () =>
			options.cancelled?.() ? settle(new Error("Map unmounted")) : settle();
		const onAbort = () => settle(new Error("Map unmounted"));
		const timer = setTimeout(
			() => settle(new Error("The map took too long to start")),
			loadTimeoutMs,
		);
		map.on("load", onLoad);
		if (options.signal?.aborted) {
			settle(new Error("Map unmounted"));
			return;
		}
		options.signal?.addEventListener("abort", onAbort, { once: true });
	});
}

/**
 * Builds the imperatively driven map over local GeoJSON. The style is inline, so
 * the renderer never asks a tile or style server for anything.
 */
export async function createWemapRenderer(
	container: HTMLElement,
	options: {
		getData: () => Data;
		visible: Record<Layer, boolean>;
		cancelled: () => boolean;
		onHit: (hit: WemapHit) => void;
		/** Several visible points share the clicked place: let the user choose. */
		onOverlap?: (hits: WemapHit[]) => void;
		pointMode?: PointMode;
		/** Fallback name for a point the source left unnamed, in the UI locale. */
		unnamedPoint?: string;
		/** Page language of the hover card, until `setLocale` says otherwise. */
		locale?: Locale;
		onHover?: (hit: WemapHit | null) => void;
		onBasemapError?: () => void;
		onPmtilesStatus?: (status: "pmtiles" | "fallback") => void;
		/** Which library draws this canvas; defaults to the WeMap SDK. */
		engine?: MapEngine;
		/** Resume a camera the previous engine was showing, instead of fitting. */
		initialCamera?: WemapCamera;
		initialDisplayPolicy?: HueDisplayPolicyResult;
		heritageTheme?: boolean;
		/** Aborts a slow chunk or load so a superseded renderer never mounts. */
		signal?: AbortSignal;
	},
): Promise<WemapRenderer> {
	const engine = options.engine ?? "wemap";
	// SAFETY: the SDK's style/option types are structural overloads of the plain
	// literals below; the values themselves are checked by the SDK at runtime.
	const mapOptions = {
		container,
		...wemapMapOptions(engine),
	} as unknown as WemapMapOptions;
	const sdk = await loadSdk(engine);
	if (options.cancelled() || options.signal?.aborted)
		throw new Error("Map unmounted");
	let map: WemapMap;
	try {
		map = new sdk.Map(mapOptions);
	} catch {
		throw new WemapUnsupportedError();
	}
	if (options.cancelled() || options.signal?.aborted) {
		map.remove();
		throw new Error("Map unmounted");
	}
	try {
		await waitForLoad(map, {
			cancelled: options.cancelled,
			signal: options.signal,
		});
	} catch (error) {
		map.remove();
		throw error;
	}
	let current = options.getData();
	let currentVisible = options.visible;
	let labelsOn = true;
	let currentPointMode: PointMode = options.pointMode ?? "points";
	let unnamedPoint = options.unnamedPoint ?? "";
	/** Tools and hover text follow the page language without a remount. */
	let tooltipLocale: Locale = options.locale ?? "vi";
	let currentSelection: Selection | null = null;
	let currentDisplayPolicy: HueDisplayPolicyResult | null =
		options.initialDisplayPolicy ?? null;
	let currentPolicyOptions: ApplyHueDisplayPolicyOptions = {};
	/** Connected same-name segments, built once per road collection on demand. */
	let routes: RoadRoute[] | null = null;
	const routesFor = () => {
		if (!routes) routes = groupRoutes(current);
		return routes;
	};

	const sources = wemapSourceIds();
	// Sprites are generated locally before the first symbol layer is added, so the
	// first frame already carries industry pins and nothing asks a server.
	registerMapIcons(map);
	// Also register §4.2 standardized circular SVG icons (idempotent, DOM-guarded).
	// SAFETY: both engines implement the image target methods registerHueMapIconsSafe calls.
	void registerHueMapIconsSafe(map as unknown as HueSvgImageTarget);
	let reapplyPolicyOnStyleLoad: (() => void) | null = null;
	const onStyleLoad = () => {
		// SAFETY: same canvas instance as above; style.load only rebinds icon images.
		void registerHueMapIconsSafe(map as unknown as HueSvgImageTarget);
		reapplyPolicyOnStyleLoad?.();
	};
	const onStyleImageMissing = (event: unknown) => {
		const id = (event as { id?: string } | null)?.id;
		if (typeof id === "string" && id.startsWith("hue-icon-")) {
			// SAFETY: same canvas instance as above; missing icon re-registration.
			void registerHueMapIconsSafe(map as unknown as HueSvgImageTarget);
		}
	};
	map.on("style.load", onStyleLoad as never);
	map.on("styleimagemissing", onStyleImageMissing as never);
	// SAFETY: GeoJSON sources and the layer spec literals below match the SDK
	// schema; the SDK keeps its types private in the bundled d.ts.
	for (const dataset of datasets) {
		// SAFETY: a GeoJSON source is exactly what the SDK's addSource takes.
		map.addSource(sources[dataset], {
			type: "geojson",
			data: wemapDataCollection(current, dataset),
		} as unknown as WemapSourceSpec);
	}
	// SAFETY: same GeoJSON source shape, holding at most one selection feature.
	map.addSource(selectionSource, {
		type: "geojson",
		data: emptyCollection,
	} as unknown as WemapSourceSpec);
	// SAFETY: the clustered source is a GeoJSON source with the SDK's own cluster
	// options; it holds the filtered POIs only while the cluster mode is on.
	map.addSource(
		sources.poisCluster,
		wemapClusterSpec(emptyCollection) as unknown as WemapSourceSpec,
	);
	// SAFETY: featured landmarks use the same clustered GeoJSON schema as POIs.
	map.addSource(
		sources.featuredCluster,
		wemapClusterSpec(wemapFeaturedCollection(current.pois), {
			radius: wemapFeaturedClusterRadius,
			maxZoom: wemapFeaturedClusterMaxZoom,
		}) as unknown as WemapSourceSpec,
	);
	// SAFETY: the sample sites take a second clustered source with their own
	// radius and range, so folding 934 badges never touches the POI source.
	map.addSource(
		sources.companiesCluster,
		wemapClusterSpec(wemapDataCollection(current, "companies"), {
			radius: wemapCompanyClusterRadius,
			maxZoom: wemapCompanyClusterMaxZoom,
		}) as unknown as WemapSourceSpec,
	);
	// SAFETY: one hovered ward polygon, drawn as a thin outline.
	map.addSource(hoverSource, {
		type: "geojson",
		data: emptyCollection,
	} as unknown as WemapSourceSpec);
	// SAFETY: real house numbers extracted only from existing POI/company addresses (z16+).
	map.addSource(hueHouseNumberSourceId, {
		type: "geojson",
		data: extractHouseNumberFeatureCollection(current.pois, current.companies),
	} as unknown as WemapSourceSpec);
	for (const layer of wemapLayers({
		kinds: mapPoiKinds(current),
		initialDisplayPolicy: currentDisplayPolicy,
	})) {
		// SAFETY: each spec follows the documented layer schema; the SDK keeps the
		// matching types private inside its bundled declaration file.
		map.addLayer(layer as unknown as WemapLayerSpec);
	}
	// SAFETY: house-number spec follows the same layer schema as wemapLayers().
	map.addLayer(
		hueHouseNumberLayerSpec(
			"light",
			options.visible.roads && labelsOn,
		) as unknown as WemapLayerSpec,
		"hue-pois-pin",
	);

	const layerDatasets = wemapLayerDatasets();

	const expandCluster = (feature: Feature, sourceId: string) => {
		const source = map.getSource(sourceId) as WemapClusterSource | undefined;
		const clusterId = Number(feature.properties?.cluster_id);
		const geometry = feature.geometry;
		const center =
			geometry?.type === "Point"
				? (geometry.coordinates as [number, number])
				: null;
		const moveTo = (zoom: number | null) => {
			if (disposed) return;
			// The cluster's own expansion zoom is what separates its points; a
			// degenerate answer still moves one step closer instead of doing nothing.
			const next =
				zoom !== null && zoom > map.getZoom() ? zoom : map.getZoom() + 2;
			map.easeTo({
				...(center ? { center } : {}),
				zoom: next,
				duration: 450,
			} as never);
		};
		if (!source?.getClusterExpansionZoom || !Number.isFinite(clusterId)) {
			moveTo(null);
			return;
		}
		void wemapClusterExpansionZoom(engine, source, clusterId).then(moveTo);
	};

	const click = (x: number, y: number) => {
		const queryable = currentDisplayPolicy
			? huePolicyHitLayers(currentDisplayPolicy, currentPointMode, labelsOn, {
					hasActiveSearchQuery: currentPolicyOptions.hasActiveSearchQuery,
					hasActiveIndustryFilter: currentPolicyOptions.hasActiveIndustryFilter,
					selectedDataset: currentSelection?.dataset ?? null,
				})
			: wemapHitLayers(currentVisible, currentPointMode, labelsOn);
		if (!queryable.length) {
			options.onHit({ dataset: "wards", id: "" });
			return;
		}
		const pointLayerSet = new Set(wemapPointHitLayers());
		const pointLayers = queryable.filter(
			(id) =>
				pointLayerSet.has(id) || id.includes("-name") || id.includes("-count"),
		);
		const otherLayers = queryable.filter((id) => !pointLayers.includes(id));
		const tol = HUE_CLICK_TOLERANCE_PX;
		const pointHits = pointLayers.length
			? map.queryRenderedFeatures(
					[
						[x - tol, y - tol],
						[x + tol, y + tol],
					] as never,
					{ layers: pointLayers },
				)
			: [];
		const otherHits = otherLayers.length
			? map.queryRenderedFeatures([x, y], { layers: otherLayers })
			: [];
		const hits = [...pointHits, ...otherHits];
		// A counted cluster is a zoom target, not a selectable feature. Company and
		// landmark bubbles always expand; a plain POI bubble yields to a company
		// badge under the cursor, which keeps its own place.
		const clusters = hits.filter(
			(hit) =>
				hit.properties?.cluster === true &&
				wemapClusterSourceForLayer(hit.layer?.id, sources) !== null,
		);
		const clusterFor = (sourceId: string) =>
			clusters.find(
				(hit) =>
					wemapClusterSourceForLayer(hit.layer?.id, sources) === sourceId,
			);
		const companyCluster = clusterFor(sources.companiesCluster);
		const featuredCluster = clusterFor(sources.featuredCluster);
		const poiCluster = clusterFor(sources.poisCluster);
		const companyLeaf = hits.some(
			(item) => layerDatasets[item.layer?.id ?? ""] === "companies",
		);
		const chosenCluster =
			companyCluster ??
			featuredCluster ??
			(companyLeaf ? undefined : poiCluster);
		if (chosenCluster) {
			const sourceId = wemapClusterSourceForLayer(
				chosenCluster.layer?.id,
				sources,
			);
			if (sourceId) {
				expandCluster(chosenCluster as Feature, sourceId);
				return;
			}
		}
		const layerId = wemapPickHit(hits.map((hit) => hit.layer?.id));
		if (!layerId) {
			options.onHit({ dataset: "wards", id: "" });
			return;
		}
		const feature = hits.find((hit) => hit.layer?.id === layerId);
		const hit: WemapHit = {
			dataset: layerDatasets[layerId] ?? "wards",
			id: String(feature?.properties?.id ?? ""),
		};
		// Co-located establishments within click tolerance (~6px) or exact same
		// coordinates: deduplicate by (dataset, id) and offer a picker when >1.
		const effectiveVisible =
			currentDisplayPolicy?.effectiveVisible ?? currentVisible;
		const colocated =
			hit.dataset === "pois" || hit.dataset === "companies"
				? collectColocatedFeatures(pointHits as QueryableRenderedFeature[])
				: [];
		const coincident = hit.id
			? wemapCoincidentHits(current, effectiveVisible, hit)
			: [hit];
		const merged: WemapHit[] = [];
		const seenKeys = new Set<string>();
		const pushUnique = (entry: WemapHit) => {
			if (!entry.id) return;
			const key = `${entry.dataset}:${entry.id}`;
			if (seenKeys.has(key)) return;
			seenKeys.add(key);
			merged.push({ dataset: entry.dataset, id: entry.id });
		};
		if (hit.id) pushUnique(hit);
		for (const item of colocated) pushUnique(item);
		for (const item of coincident) pushUnique(item);
		const choices = merged.length > 0 ? merged : [hit];
		if (choices.length > 1 && options.onOverlap) options.onOverlap(choices);
		else options.onHit(hit);
	};
	map.on("click", (event: { point: { x: number; y: number } }) => {
		hideCard();
		click(event.point.x, event.point.y);
	});

	// Hover only outlines the ward under the cursor, so the card stays short.
	const setHovered = (feature: Feature | null) => {
		const source = map.getSource(hoverSource) as
			| { setData?: (data: FeatureCollection) => void }
			| undefined;
		const polygon =
			feature?.geometry.type === "Polygon" ||
			feature?.geometry.type === "MultiPolygon";
		source?.setData?.(
			feature && polygon
				? { type: "FeatureCollection", features: [feature] }
				: emptyCollection,
		);
	};
	const wardAt = (x: number, y: number): string => {
		// One fill layer, forty polygons: cheap enough to run on every pointer move.
		const hitLayers = currentDisplayPolicy
			? huePolicyHitLayers(currentDisplayPolicy, currentPointMode, labelsOn)
			: wemapHitLayers(currentVisible);
		const wardLayers = hitLayers.filter((id) => layerDatasets[id] === "wards");
		if (!wardLayers.length) return "";
		const [hit] = map.queryRenderedFeatures([x, y], { layers: wardLayers });
		return hit ? String(hit.properties?.id ?? "") : "";
	};
	let hovered = "";
	const clearHover = () => {
		const hadHover = hovered !== "";
		hovered = "";
		if (map.getCanvas().style.cursor) map.getCanvas().style.cursor = "";
		if (hadHover) setHovered(null);
		options.onHover?.(null);
	};
	const pointAt = (x: number, y: number): Feature | null => {
		const shown = currentDisplayPolicy?.policyActive
			? hueVietmapLayerVisibility(currentDisplayPolicy, {
					pointMode: currentPointMode,
					labelsOn,
					hasActiveSearchQuery: currentPolicyOptions.hasActiveSearchQuery,
					hasActiveIndustryFilter: currentPolicyOptions.hasActiveIndustryFilter,
					selectedDataset: currentSelection?.dataset ?? null,
				})
			: wemapLayerVisibility(currentVisible, labelsOn, currentPointMode);
		const marks = wemapPointHitLayers().filter((id) => shown[id] === true);
		if (!marks.length) return null;
		const hits = map.queryRenderedFeatures([x, y], { layers: marks });
		const layerId = wemapPickHit(hits.map((hit) => hit.layer?.id));
		if (!layerId) return null;
		return (hits.find((hit) => hit.layer?.id === layerId) as Feature) ?? null;
	};

	const wardNameOf = (code: unknown): string => {
		if (typeof code !== "string" || !code) return "";
		for (const ward of current.wards?.features ?? []) {
			const properties = ward.properties ?? {};
			if ((properties.code ?? properties.id) !== code) continue;
			return String(properties.name ?? "");
		}
		return "";
	};
	// One card for the whole session, filled from the feature under the cursor.
	const hoverCard = createHoverCard(container, (feature) =>
		wemapHoverCard(feature, {
			locale: tooltipLocale,
			wardName: wardNameOf(feature.properties?.ward),
			unnamed: unnamedPoint,
		}),
	);
	const hideCard = () => hoverCard.hide();
	map.on("mousemove", (event: { point: { x: number; y: number } }) => {
		const { x, y } = event.point;
		const id = wardAt(x, y);
		if (id !== hovered) {
			hovered = id;
			setHovered(id ? wemapFindFeature(current, "wards", id) : null);
			options.onHover?.(id ? { dataset: "wards", id } : null);
		}
		const point = pointAt(x, y);
		const hoveredPointId = point ? String(point.properties?.id ?? "") : "";
		const selectedPointId =
			currentSelection &&
			(currentSelection.dataset === "pois" ||
				currentSelection.dataset === "companies")
				? String(currentSelection.feature.properties?.id ?? "")
				: "";
		if (point && (!selectedPointId || hoveredPointId !== selectedPointId)) {
			hoverCard.show(point, x, y);
		} else {
			hideCard();
		}
		// A pin is clickable too, so the cursor has to say so.
		const cursor = id || point ? "pointer" : "";
		if (map.getCanvas().style.cursor !== cursor)
			map.getCanvas().style.cursor = cursor;
	});
	map.on("mouseleave", () => {
		hideCard();
		clearHover();
	});

	/** The proxied style as fetched; a mode switch reuses it and its tiles. */
	let basemapStyle: HueBasemapStyle | null = null;
	let basemapStyleKind: "wemap" | "vietmap" | null = null;
	let basemapKind: HueBasemapKind = "local";
	let basemapMode: HueMapMode = "light";
	let detachLandmarks: (() => void) | undefined;
	let detachTerrain: (() => void) | undefined;
	function clearScene() {
		if (detachLandmarks) {
			if (map.getLayer("hue-pois-pin-featured"))
				map.setLayoutProperty("hue-pois-pin-featured", "icon-offset", [0, 0]);
			const blocks = hueLocalContextLayerIds.buildingExtrusion;
			if (engine === "maplibre" && map.getLayer(blocks))
				map.setFilter(blocks, [
					">",
					["to-number", ["get", "levels"], 0],
					0,
				] as never);
			detachLandmarks();
		}
		detachTerrain?.();
		detachLandmarks = detachTerrain = undefined;
	}
	function uncoverGate() {
		if (!map.getLayer("hue-heritage-landmarks-3d")) return;
		for (const [id, field] of [
			[hueLocalContextLayerIds.buildingExtrusion, "levels"],
			["hue-buildings-extrusion", "render_height"],
		] as const) {
			if (map.getLayer(id))
				map.setFilter(id, hueLandmarkBuildingFilter(field) as never);
		}
	}
	function syncScene() {
		if (options.heritageTheme) return;
		if (basemapMode !== "3d") return clearScene();
		void import("./city-landmarks")
			.then(({ attachCityLandmarks }) => {
				if (!disposed && basemapMode === "3d") {
					detachLandmarks ??= attachCityLandmarks(map);
					if (!map.getLayer("hue-heritage-landmarks-3d")) return;
					uncoverGate();
					if (map.getLayer("hue-pois-pin-featured"))
						map.setLayoutProperty("hue-pois-pin-featured", "icon-offset", [
							"step",
							["zoom"],
							["literal", [0, 0]],
							16,
							[
								"match",
								["get", "id"],
								"way/172657562",
								["literal", [0, -46]],
								["literal", [0, 0]],
							],
							18,
							[
								"match",
								["get", "id"],
								"way/172657562",
								["literal", [0, -96]],
								["literal", [0, 0]],
							],
						] as never);
				}
			})
			.catch(() => {
				/* Offline: retain building extrusions. */
			});
		if (engine === "maplibre") {
			void import("./city-terrain")
				.then(({ attachCityTerrain }) => {
					if (!disposed && basemapMode === "3d")
						detachTerrain ??= attachCityTerrain(map);
				})
				.catch(() => {
					/* Terrain is optional. */
				});
		}
	}
	/** The opacity the page last asked for; the mode decides how much is painted. */
	let requestedOpacity: number | undefined;

	const applyRoadLabels = (visible: Record<Layer, boolean>) => {
		const names = hueRoadLabelVisibility(visible, labelsOn);
		const showLocalWaterLabel =
			labelsOn &&
			hueLocalSurfaceFillsVisible(basemapKind, basemapStyle !== null);
		for (const [id, shown] of [
			["hue-roads-label", names.roadLabel],
			[hueLocalContextLayerIds.waterLabel, showLocalWaterLabel],
			[hueLocalContextLayerIds.streetLabel, names.street],
			[hueLocalContextLayerIds.alleyLabel, names.alley],
			[hueDetailLayerIds.houseNumbers, names.street],
		] as const) {
			if (map.getLayer(id))
				map.setLayoutProperty(id, "visibility", shown ? "visible" : "none");
		}
	};
	const applyVisible = (visible: Record<Layer, boolean>) => {
		for (const [id, shown] of Object.entries(
			wemapLayerVisibility(visible, labelsOn, currentPointMode),
		)) {
			map.setLayoutProperty(id, "visibility", shown ? "visible" : "none");
		}
		if (map.getLayer("hue-wards-extrusion")) {
			const showWardFill =
				visible.population &&
				wemapWardFillOpacity(requestedOpacity, basemapMode) > 0 &&
				basemapMode === "3d";
			map.setLayoutProperty(
				"hue-wards-extrusion",
				"visibility",
				showWardFill ? "visible" : "none",
			);
		}
		// Last, so the detailed street names own the road label's slot on either engine.
		applyRoadLabels(visible);
	};

	/** Only the cluster mode needs a copy of the points; heat reads the other. */
	const applyClusters = () => {
		const source = map.getSource(sources.poisCluster) as
			| { setData?: (data: FeatureCollection) => void }
			| undefined;
		source?.setData?.(
			currentPointMode === "clusters"
				? wemapDataCollection(current, "pois")
				: emptyCollection,
		);
	};

	/** Featured seals cluster from a derived copy; the selected sight stays out. */
	const applyFeaturedCluster = () => {
		const source = map.getSource(sources.featuredCluster) as
			| { setData?: (data: FeatureCollection) => void }
			| undefined;
		const excludePoi =
			currentSelection?.dataset === "pois"
				? String(currentSelection.feature.properties?.id ?? "")
				: "";
		source?.setData?.(wemapFeaturedCollection(current.pois, excludePoi));
	};

	/** The sample sites own their clustered source, so no other layer is refilled. */
	const applyCompanyClusters = () => {
		const source = map.getSource(sources.companiesCluster) as
			| { setData?: (data: FeatureCollection) => void }
			| undefined;
		source?.setData?.(wemapDataCollection(current, "companies"));
	};

	const popup = new sdk.Popup({
		closeButton: false,
		closeOnClick: false,
		focusAfterOpen: false,
		offset: 14,
		className: "hue-point-name",
		maxWidth: "min(15rem, 65vw)",
	});
	// Keep the SDK's anchor transform intact when the label reaches the detail rail.
	const fitLabel = () => {
		const label = popup.getElement();
		if (!label || !popup.isOpen()) return;
		const frame = map.getCanvas().getBoundingClientRect();
		const rect = label.getBoundingClientRect();
		const left = rect.left - (Number.parseFloat(label.style.translate) || 0);
		const x = left + rect.width / 2;
		const shift =
			x < frame.left || x > frame.right
				? 0
				: Math.max(
						frame.left - left,
						Math.min(0, frame.right - left - rect.width),
					);
		label.style.translate = shift ? `${shift}px` : "";
	};
	map.on("moveend", fitLabel);
	map.on("idle", fitLabel);
	const nameLayers: { id: string; dataset: Dataset }[] = [
		{ id: "hue-pois-name", dataset: "pois" },
		{ id: "hue-pois-featured-name", dataset: "pois" },
		{ id: "hue-pois-cluster-name", dataset: "pois" },
		{
			id: "hue-pois-featured-cluster-name",
			dataset: "pois",
		},
		{ id: "hue-companies-name", dataset: "companies" },
	];
	const applySelection = (selection: Selection | null) => {
		popup.remove();
		hideCard();
		currentSelection = selection;
		applyFeaturedCluster();
		for (const layer of nameLayers) {
			const exclude =
				selection?.dataset === layer.dataset
					? String(selection.feature.properties?.id ?? "")
					: "";
			// The featured split is half of the filter, so clearing a selection keeps it.
			map.setFilter(layer.id, wemapSelectionLabelFilter(layer.id, exclude));
		}
		const excludePoi =
			selection?.dataset === "pois"
				? String(selection.feature.properties?.id ?? "")
				: "";
		const excludeCompany =
			selection?.dataset === "companies"
				? String(selection.feature.properties?.id ?? "")
				: "";
		if (map.getLayer("hue-pois-pin")) {
			map.setFilter(
				"hue-pois-pin",
				wemapPinFilterWithExclude(excludePoi) as never,
			);
		}
		if (map.getLayer("hue-pois-pin-featured")) {
			map.setFilter(
				"hue-pois-pin-featured",
				wemapFeaturedFilterWithExclude(excludePoi) as never,
			);
		}
		if (map.getLayer("hue-pois-cluster-pin")) {
			map.setFilter(
				"hue-pois-cluster-pin",
				wemapClusterPinFilterWithExclude(excludePoi) as never,
			);
		}
		if (map.getLayer("hue-companies-pin")) {
			map.setFilter(
				"hue-companies-pin",
				wemapCompanyPinFilterWithExclude(excludeCompany) as never,
			);
		}
		if (selection?.feature.geometry.type === "Point") {
			const { geometry, properties } = selection.feature;
			const [lng, lat] = geometry.coordinates;
			popup
				.setLngLat([lng, lat])
				.setText(
					selection.dataset === "companies"
						? `${properties?.name || unnamedPoint} · ${lat}, ${lng}`
						: sightById(properties?.id)?.name[tooltipLocale] ||
								properties?.name ||
								unnamedPoint,
				)
				.addTo(map);
		}
		const source = map.getSource(selectionSource);
		if (!source) return;
		(source as { setData?: (data: FeatureCollection) => void }).setData?.(
			selection
				? {
						type: "FeatureCollection",
						features: wemapSelectionFeatures(
							selection,
							selection.dataset === "roads" ? routesFor() : [],
						),
					}
				: emptyCollection,
		);
		if (currentDisplayPolicy) syncDisplayPolicy();
	};

	const fit = (data: Data) => {
		const bounds = wemapCityBounds(data);
		if (!bounds) return;
		map.fitBounds(wemapFitOptions(bounds).bounds as never, {
			padding: 24,
			maxZoom: 15.5,
			duration: 0,
		});
	};

	if (!currentDisplayPolicy) applyVisible(options.visible);
	// A map that starts in cluster mode needs its clustered source filled.
	applyClusters();
	// A remounted canvas resumes the camera it was handed; the first mount fits.
	if (options.initialCamera) map.jumpTo(options.initialCamera as never);
	else fit(current);

	let disposed = false;
	/** True once an optional PMTiles archive fails so local OSM GeoJSON takes over cleanly. */
	let pmtilesFailed = false;
	/** True while another basemap canvas is mounted behind this one. */
	let transparentBackdrop = false;
	/**
	 * The choropleth follows the mode: the dark basemap keeps the ward outline and
	 * a faint wash, the bright one keeps the population bands as the page set them.
	 */
	const applyWardPaint = () => {
		if (!currentDisplayPolicy?.policyActive) {
			map.setPaintProperty(
				"hue-wards-fill",
				"fill-opacity",
				wemapWardFillOpacity(requestedOpacity, basemapMode),
			);
		}
		const ink = wemapRoadInk(basemapMode);
		map.setPaintProperty(
			"hue-wards-line",
			"line-color",
			wemapWardLineColor(basemapMode) as never,
		);
		map.setPaintProperty(
			"hue-wards-line",
			"line-width",
			wemapWardLineWidth(basemapMode) as never,
		);
		if (basemapMode === "dark") {
			map.setPaintProperty("hue-wards-line", "line-opacity", 0.8 as never);
		} else if (currentDisplayPolicy) {
			const subtle =
				currentDisplayPolicy.purpose === "explore" ||
				currentDisplayPolicy.purpose === "original";
			map.setPaintProperty(
				"hue-wards-line",
				"line-opacity",
				(subtle ? 0.45 : 0.8) as never,
			);
		}
		// QA-03.2: the city outline and the thoroughfares keep an overview tone too,
		// so a citywide dark map still says where the province and its roads run.
		map.setPaintProperty(
			"hue-city-line",
			"line-color",
			wemapCityLineColor(basemapMode) as never,
		);
		map.setPaintProperty(
			"hue-city-line",
			"line-opacity",
			wemapCityLineOpacity(basemapMode) as never,
		);
		map.setPaintProperty(
			"hue-roads-thoroughfare",
			"line-color",
			wemapThoroughfareColor(basemapMode) as never,
		);
		map.setPaintProperty(
			"hue-wards-fill",
			"fill-color",
			wemapFillColorExpression(basemapMode) as never,
		);
		for (const [layer, color] of [
			["hue-roads-casing", ink.casing],
			["hue-roads-street", ink.street],
			["hue-roads-alley", ink.alley],
		] as const)
			map.setPaintProperty(layer, "line-color", color);
		const label = wemapWardLabelPaint(basemapMode);
		map.setPaintProperty("hue-wards-label", "text-color", label["text-color"]);
		map.setPaintProperty(
			"hue-wards-label",
			"text-halo-color",
			label["text-halo-color"],
		);
		if (map.getLayer(hueDetailLayerIds.houseNumbers)) {
			const housePaint = hueHouseNumberPaint(basemapMode);
			map.setPaintProperty(
				hueDetailLayerIds.houseNumbers,
				"text-color",
				housePaint["text-color"],
			);
			map.setPaintProperty(
				hueDetailLayerIds.houseNumbers,
				"text-halo-color",
				housePaint["text-halo-color"],
			);
		}
	};
	const basemapLayers: string[] = [];
	const basemapSources: string[] = [];
	const extrusionLayers: string[] = [];
	let basemapRequest = 0;
	let basemapAbort: AbortController | undefined;
	const syncDisplayPolicy = () => {
		if (!currentDisplayPolicy) return;
		const rasterLayerIds = basemapLayers.filter((id) => {
			const layer = map.getLayer(id) as { type?: string } | undefined;
			return layer?.type === "raster";
		});
		// SAFETY: both engines expose the subset of map methods HueDisplayPolicyMapTarget names.
		applyHueDisplayPolicy(
			map as unknown as HueDisplayPolicyMapTarget,
			currentDisplayPolicy,
			{
				pointMode: currentPointMode,
				labelsOn,
				selectedId: currentSelection
					? String(currentSelection.feature.properties?.id ?? "")
					: null,
				selectedDataset: currentSelection?.dataset ?? null,
				selectedRoadId:
					currentSelection?.dataset === "roads"
						? String(currentSelection.feature.properties?.id ?? "")
						: null,
				poiKinds: mapPoiKinds(current),
				basemapMode,
				hasBasemapStyle: basemapStyle !== null,
				rasterLayerIds,
				legacyWardOpacity: requestedOpacity,
				...currentPolicyOptions,
			},
		);
	};
	reapplyPolicyOnStyleLoad = syncDisplayPolicy;
	if (currentDisplayPolicy) syncDisplayPolicy();
	const dropLayers = (ids: string[]) => {
		for (const id of [...ids].reverse()) {
			if (map.getLayer(id)) map.removeLayer(id);
		}
		ids.length = 0;
	};
	const dropSources = (ids: string[]) => {
		for (const id of ids) {
			if (map.getSource(id)) map.removeSource(id);
		}
		ids.length = 0;
	};
	/**
	 * The blocks stand above the flat choropleth and under the street network, the
	 * labels and the pins. The 40 ward polygons tile the city, so a block field
	 * covers the whole viewport: anything drawn under it would disappear in 3D.
	 */
	const extrusionAnchor = () => {
		for (const id of [
			"hue-roads-casing",
			"hue-roads-thoroughfare",
			"hue-companies-pin",
			"hue-pois-pin",
		]) {
			if (map.getLayer(id)) return id;
		}
		return undefined;
	};
	/** Draws the planned basemap, then the blocks standing on it, then the camera. */
	const drawBasemap = () => {
		// Dependent layers first: a building block reads a basemap source.
		dropLayers(extrusionLayers);
		dropLayers(basemapLayers);
		// The city's own cartography draws under MapLibre, which has no basemap of
		// its own; the WeMap basemap brings its water and blocks and needs only the
		// detailed names its dropped symbol layers cannot draw.
		const showLocalSurfaceFills = hueLocalSurfaceFillsVisible(
			basemapKind,
			basemapStyle !== null,
		);
		const heritageTheme =
			options.heritageTheme === true && engine === "maplibre";
		installLocalContext(map, basemapMode, {
			geometry: engine === "maplibre",
			displayPolicy: currentDisplayPolicy,
			labelsOn,
			surfaceFillsVisible: showLocalSurfaceFills,
			heritageTheme,
		});
		if (engine === "maplibre" && !pmtilesFailed) {
			try {
				const active = installPmtilesBuildings(map, engine, basemapMode, {
					displayPolicy: currentDisplayPolicy,
					labelsOn,
					surfaceFillsVisible: showLocalSurfaceFills,
				});
				if (active) options.onPmtilesStatus?.("pmtiles");
			} catch {
				pmtilesFailed = true;
				removePmtilesBuildings(map);
				options.onPmtilesStatus?.("fallback");
			}
		}
		for (const id of [
			hueLocalContextLayerIds.water,
			hueLocalContextLayerIds.waterway,
			hueLocalContextLayerIds.building,
			hueDetailLayerIds.pmtilesBuildingFill,
		]) {
			if (map.getLayer(id)) {
				map.setLayoutProperty(
					id,
					"visibility",
					showLocalSurfaceFills ? "visible" : "none",
				);
			}
		}
		applyRoadLabels(currentVisible);
		const plan = hueBasemapPlan(basemapKind, basemapMode, basemapStyle);
		map.setPaintProperty(
			"hue-background",
			"background-color",
			heritageTheme
				? hueCoDoPalette.paper
				: hueBackdropColor(basemapMode, transparentBackdrop),
		);
		applyWardPaint();
		for (const layer of plan.layers) {
			// SAFETY: geometry-only layers of the proxied document are exactly the
			// SDK's layer schema; the SDK keeps its types private.
			map.addLayer(layer as unknown as WemapLayerSpec, basemapAnchor);
			basemapLayers.push(layer.id);
		}
		// The second polygon index is only needed in 3D. Build it from the latest scope.
		// Heritage 3D never draws invented ward volumes: only real building
		// footprints with measured heights are extruded there.
		const blocks = map.getSource(hueWardExtrusionSourceId);
		const showWardBlocks = basemapMode === "3d" && !heritageTheme;
		if (!showWardBlocks && blocks) map.removeSource(hueWardExtrusionSourceId);
		if (showWardBlocks && !blocks) {
			// SAFETY: a local FeatureCollection satisfies the SDK's private GeoJSON source spec.
			map.addSource(hueWardExtrusionSourceId, {
				type: "geojson",
				data: hueWardExtrusionFeatures(current, basemapMode) ?? emptyCollection,
			} as unknown as WemapSourceSpec);
		}
		const anchor = extrusionAnchor() ?? basemapAnchor;
		for (const layer of plan.extrusions) {
			if (heritageTheme && layer.id === "hue-wards-extrusion") continue;
			// SAFETY: same extrusion spec the SDK draws through its structural
			// overload; the layer ids are fixed by the plan.
			map.addLayer(layer as unknown as WemapLayerSpec, anchor);
			extrusionLayers.push(layer.id);
		}
		// The vector style can arrive after the lazy landmark module.
		if (detachLandmarks) uncoverGate();
		if (extrusionLayers.includes("hue-wards-extrusion")) {
			// The blocks carry the choropleth's own colours, so 3D keeps the reading
			// instead of covering the map with one flat tone.
			map.setPaintProperty(
				"hue-wards-extrusion",
				"fill-extrusion-color",
				wemapFillColorExpression() as never,
			);
			map.setPaintProperty(
				"hue-wards-extrusion",
				"fill-extrusion-height",
				hueWardHeightExpression() as never,
			);
			const showWardFill = currentDisplayPolicy
				? currentDisplayPolicy.effectiveVisible.population &&
					currentDisplayPolicy.wardFillOpacity > 0 &&
					basemapMode === "3d"
				: currentVisible.population &&
					wemapWardFillOpacity(requestedOpacity, basemapMode) > 0 &&
					basemapMode === "3d";
			map.setLayoutProperty(
				"hue-wards-extrusion",
				"visibility",
				showWardFill ? "visible" : "none",
			);
		}
		if (currentDisplayPolicy) syncDisplayPolicy();
	};
	let basemapErrorState: HueBasemapErrorState = {
		tilesLoaded: false,
		consecutiveTileErrors: 0,
	};
	const resetBasemapErrorState = () => {
		basemapErrorState = { tilesLoaded: false, consecutiveTileErrors: 0 };
	};
	const onSourceData = (event: unknown) => {
		if (disposed || !basemapSources.length) return;
		const data = event as {
			sourceId?: string;
			tile?: { state?: string };
		};
		if (!basemapSources.includes(data.sourceId ?? "")) return;
		if (data.tile?.state === "loaded") {
			basemapErrorState = {
				tilesLoaded: true,
				consecutiveTileErrors: 0,
			};
		}
	};
	map.on("sourcedata", onSourceData as never);
	map.on("error", (event) => {
		if (disposed) return;
		const { sourceId, error } = event as {
			sourceId?: string;
			error?: HueBasemapErrorInfo;
		};
		if (error?.name === "AbortError" || error?.status === 204) return;
		if (
			sourceId === huePmtilesSourceId ||
			error?.url?.includes(".pmtiles") ||
			error?.message?.includes("pmtiles")
		) {
			pmtilesFailed = true;
			removePmtilesBuildings(map);
			if (currentDisplayPolicy) syncDisplayPolicy();
			options.onPmtilesStatus?.("fallback");
			return;
		}
		if (!basemapSources.length) return;
		if (
			!basemapSources.includes(sourceId ?? "") &&
			![error?.message, error?.url].some(
				(value) =>
					value?.includes("/api/site-visit/wemap/") ||
					value?.includes("/api/hue/vietmap/"),
			)
		)
			return;
		const { nextState, tearDown } = evaluateBasemapError(
			basemapErrorState,
			error,
		);
		basemapErrorState = nextState;
		if (!tearDown) return;
		// A fatal style/parse error or sustained tile failures drop the basemap,
		// keep the local ward blocks, and let a retry refetch.
		dropLayers(extrusionLayers);
		dropLayers(basemapLayers);
		dropSources(basemapSources);
		basemapStyle = null;
		basemapStyleKind = null;
		drawBasemap();
		options.onBasemapError?.();
	});

	return {
		map,
		setData(data: Data) {
			if (disposed) return;
			const needsFit =
				!current.city && !current.wards && (data.city || data.wards);
			const wardsRetile =
				current.wards !== data.wards &&
				!sameWardPaint(current.wards, data.wards);
			for (const dataset of datasets) {
				if (current[dataset] === data[dataset]) continue;
				if (dataset === "wards" && !wardsRetile) continue;
				const source = map.getSource(sources[dataset]) as
					| { setData?: (data: FeatureCollection) => void }
					| undefined;
				source?.setData?.(wemapDataCollection(data, dataset));
			}
			if (
				wardsRetile ||
				current.pois !== data.pois ||
				current.companies !== data.companies
			) {
				const blocks = map.getSource(hueWardExtrusionSourceId) as
					| { setData: (data: FeatureCollection) => void }
					| undefined;
				blocks?.setData(hueWardExtrusionFeatures(data) ?? emptyCollection);
			}
			const roadsChanged = current.roads !== data.roads;
			const pointsChanged = current.pois !== data.pois;
			const companiesChanged = current.companies !== data.companies;
			current = data;
			// Routes and clusters belong to the collection they were built from.
			if (roadsChanged) routes = null;
			if (pointsChanged) {
				applyClusters();
				applyFeaturedCluster();
			}
			if (companiesChanged) applyCompanyClusters();
			if (pointsChanged || companiesChanged) {
				const houseSource = map.getSource(hueHouseNumberSourceId) as
					| { setData?: (data: FeatureCollection) => void }
					| undefined;
				houseSource?.setData?.(
					extractHouseNumberFeatureCollection(data.pois, data.companies),
				);
			}
			if (needsFit) fit(current);
			// A hovered ward that left the scope must not keep an outline.
			if (hovered && !wemapFindFeature(current, "wards", hovered)) clearHover();
		},
		setVisible(visible: Record<Layer, boolean>) {
			if (disposed) return;
			currentVisible = visible;
			if (currentDisplayPolicy) syncDisplayPolicy();
			else applyVisible(visible);
			// A hovered outline must not outlive the layer it describes.
			if (!visible.wards) clearHover();
			if (!visible.pois) hideCard();
		},
		setLabels(next: boolean) {
			if (disposed) return;
			labelsOn = next;
			if (currentDisplayPolicy) syncDisplayPolicy();
			else applyVisible(currentVisible);
		},
		setOpacity(opacity?: number) {
			if (disposed) return;
			requestedOpacity = opacity;
			if (currentDisplayPolicy) syncDisplayPolicy();
			else applyWardPaint();
		},
		setSelectedCodes(codes?: string[]) {
			if (disposed) return;
			map.setFilter(
				"hue-selected-wards-line",
				wemapMultiSelectFilter(codes ?? []),
			);
		},
		setSelection(
			selection: Selection | null,
			fitCamera = true,
			focusPadding?: HueFocusPadding,
		) {
			if (disposed) return;
			applySelection(selection);
			if (!fitCamera) return;
			// Clearing a selection leaves the camera where the user put it.
			if (!selection) return;
			const bounds = wemapBounds({
				type: "FeatureCollection",
				features: wemapSelectionFeatures(
					selection,
					selection.dataset === "roads" ? routesFor() : [],
				),
			});
			if (!bounds) return;
			const minZoom = wemapMinVisibleZoom(selection.dataset, selection.feature);
			// A feature whose own layer starts above the fit zoom (an alley, a long
			// route) settles in one synchronous move about its own centre: an animated
			// fit would still be travelling when the zoom is corrected. The same call
			// frames the unoccluded canvas, so a place card or a sheet never hides it.
			const framing = wemapFraming(map);
			if (framing) {
				const adjustedFraming = focusPadding
					? {
							frame: framing.frame,
							insets: {
								top: Math.max(
									framing.insets.top,
									Math.max(0, focusPadding.top - focusPadding.bottom),
								),
								right: framing.insets.right,
								bottom: framing.insets.bottom,
								left: Math.max(
									framing.insets.left,
									Math.max(0, focusPadding.left - focusPadding.right),
								),
							},
						}
					: framing;
				wemapFitVisible(map, bounds, adjustedFraming, {
					padding: focusPadding?.right ?? 48,
					minZoom,
					maxZoom: 16.5,
					labelRoom:
						selection.feature.geometry.type === "Point"
							? wemapLabelRoom(map)
							: 0,
				});
			}
		},
		setPointMode(mode: PointMode) {
			if (disposed || mode === currentPointMode) return;
			currentPointMode = mode;
			if (currentDisplayPolicy) syncDisplayPolicy();
			else applyVisible(currentVisible);
			applyClusters();
			clearHover();
			hideCard();
		},
		setUnnamedPoint(text: string) {
			if (disposed) return;
			unnamedPoint = text;
			const feature = currentSelection?.feature;
			if (!feature || feature.geometry.type !== "Point") return;
			if (feature.properties?.name) return;
			popup.setText(text);
		},
		setLocale(locale: Locale) {
			if (disposed) return;
			tooltipLocale = locale;
			// The card keeps text from the old language until the cursor moves again.
			hideCard();
		},
		async setBasemap(requested: HueBasemapKind, mode = basemapMode) {
			if (disposed) return;
			// MapLibre draws local or proxied VIETMAP; WeMap draws local or proxied WeMap.
			const kind = wemapBasemapKind(engine, requested);
			basemapKind = kind;
			// A late style response must not interrupt a tour flight.
			if (mode !== basemapMode) {
				basemapMode = mode;
				map.jumpTo(hueModeCamera(mode) as never);
				syncScene();
			}
			if (kind === "local") {
				basemapAbort?.abort();
				basemapRequest++;
				resetBasemapErrorState();
				dropLayers(extrusionLayers);
				dropLayers(basemapLayers);
				dropSources(basemapSources);
				basemapStyle = null;
				basemapStyleKind = null;
				drawBasemap();
				return;
			}
			// A loaded style of the same provider is reused as fetched: switching a
			// mode only repaints its layers, so no vector tile is requested twice.
			if (basemapStyle && basemapStyleKind === kind) {
				drawBasemap();
				return;
			}
			const request = ++basemapRequest;
			basemapAbort?.abort();
			basemapAbort = new AbortController();
			resetBasemapErrorState();
			dropLayers(extrusionLayers);
			dropLayers(basemapLayers);
			dropSources(basemapSources);
			basemapStyle = null;
			basemapStyleKind = null;
			const loader = kind === "vietmap" ? loadVietmapBasemap : loadHueBasemap;
			const style = await loader(basemapAbort.signal).catch((error) => {
				if (disposed || request !== basemapRequest) throw error;
				// No street style: still draw what needs no tile, so a 3D switch tilts
				// the camera over the local ward blocks instead of doing nothing.
				basemapStyle = null;
				basemapStyleKind = null;
				drawBasemap();
				throw error;
			});
			if (!style || disposed || request !== basemapRequest) return;
			try {
				for (const [id, source] of Object.entries(style.sources)) {
					// SAFETY: the proxy's style loader hands back resolved vector/raster
					// sources, the same shape the SDK's addSource takes.
					map.addSource(id, source as unknown as WemapSourceSpec);
					basemapSources.push(id);
				}
				basemapStyle = style;
				basemapStyleKind = kind;
				drawBasemap();
				// The style is only metadata. Wait for a painted frame, not just addLayer.
				const signal = basemapAbort.signal;
				await new Promise<void>((resolve) => {
					const done = () => {
						clearTimeout(timer);
						map.off("idle", done);
						signal.removeEventListener("abort", done);
						resolve();
					};
					const timer = setTimeout(done, 8000);
					map.on("idle", done);
					signal.addEventListener("abort", done, { once: true });
				});
			} catch (error) {
				// A style that cannot be added is never cached, so the retry refetches.
				dropLayers(extrusionLayers);
				dropLayers(basemapLayers);
				dropSources(basemapSources);
				basemapStyle = null;
				basemapStyleKind = null;
				throw error;
			}
		},
		setBackdrop(transparent: boolean) {
			if (disposed || transparent === transparentBackdrop) return;
			transparentBackdrop = transparent;
			map.setPaintProperty(
				"hue-background",
				"background-color",
				hueBackdropColor(basemapMode, transparent),
			);
		},
		setDisplayPolicy(
			policy: HueDisplayPolicyResult,
			policyOptions: ApplyHueDisplayPolicyOptions = {},
		) {
			if (disposed) return;
			currentDisplayPolicy = policy;
			currentPolicyOptions = policyOptions;
			syncDisplayPolicy();
		},
		fitCity() {
			if (!disposed) fit(current);
		},
		zoomBy(delta: number) {
			if (!disposed) map.zoomTo(map.getZoom() + delta);
		},
		resize() {
			// Resize redraws the canvas only; the camera stays where it is.
			if (!disposed) map.resize();
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			basemapAbort?.abort();
			map.off("moveend", fitLabel);
			map.off("idle", fitLabel);
			map.off("sourcedata", onSourceData as never);
			map.off("style.load", onStyleLoad as never);
			map.off("styleimagemissing", onStyleImageMissing as never);
			clearScene();
			hoverCard.dispose();
			popup.remove();
			map.remove();
		},
	};
}
