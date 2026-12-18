/**
 * Pure display-policy resolver for the Huế map workspace.
 *
 * Explicitly separates four independent concepts so basemap source, renderer
 * engine, visual style, and VIETMAP display purpose never leak into each other:
 * - `BasemapSource`: actual tile source (`"vietmap" | "wemap" | "local"`)
 * - `MapRendererEngine`: canvas library (`"maplibre" | "wemap-sdk"`)
 * - `MapDisplayStyle`: visual theme / camera (`"light" | "dark" | "minimal" | "3d"`)
 * - `VietmapPurpose`: VIETMAP overlay density (`"original" | "explore" | "analysis"`)
 *
 * Pure module: no React or MapLibre runtime imports, safe for unit tests and SSR.
 */

import type { Layer } from "./model";

export const BASEMAP_SOURCES = ["vietmap", "wemap", "local"] as const;
export type BasemapSource = (typeof BASEMAP_SOURCES)[number];

export const MAP_RENDERER_ENGINES = ["maplibre", "wemap-sdk"] as const;
export type MapRendererEngine = (typeof MAP_RENDERER_ENGINES)[number];

export const MAP_DISPLAY_STYLES = ["light", "dark", "minimal", "3d"] as const;
export type MapDisplayStyle = (typeof MAP_DISPLAY_STYLES)[number];

export const VIETMAP_PURPOSES = ["original", "explore", "analysis"] as const;
export type VietmapPurpose = (typeof VIETMAP_PURPOSES)[number];

export type HueFieldMode = "map" | "sites" | "discover";

export const HUE_POLICY_LAYERS = [
	"city",
	"wards",
	"roads",
	"pois",
	"population",
	"companies",
] as const satisfies readonly Layer[];

export type PoiZoomTier =
	| "overview"
	| "clusters-landmarks"
	| "filtered-clusters"
	| "street-selective"
	| "detail";

export type HiddenLayerReason =
	| "mode-original"
	| "vietmap-explore-default"
	| "user-off"
	| "zoom-threshold"
	| "data-loading";

/**
 * Explicit neutral raster paint applied to VIETMAP raster layers in light and
 * original modes so returning from dark/minimal always clears every paint
 * override cleanly.
 */
export const NEUTRAL_RASTER_PAINT = {
	"raster-opacity": 1,
	"raster-saturation": 0,
	"raster-contrast": 0,
	"raster-brightness-min": 0,
	"raster-brightness-max": 1,
	"raster-resampling": "linear",
	"raster-fade-duration": 150,
} as const;

export type NeutralRasterPaint = typeof NEUTRAL_RASTER_PAINT;

export const LEGACY_SELECTION_FILL_OPACITY = 0.16;
export const LEGACY_SELECTION_OUTLINE_COLOR = "#c22e62";
export const LEGACY_SELECTION_OUTLINE_WIDTH = 2.2;

export const VIETMAP_SELECTION_OUTLINE_COLOR = "#0D9488";
export const VIETMAP_SELECTION_OUTLINE_WIDTH = 2.5;
export const VIETMAP_ANALYSIS_SELECTION_FILL_OPACITY = 0.08;
export const VIETMAP_ANALYSIS_DEFAULT_POPULATION_OPACITY = 0.3;

const VIETMAP_AUTO_POPULATION_OPACITY_STOPS: readonly (readonly [
	number,
	number,
])[] = [
	[10, 0.25],
	[11, 0.15],
	[12, 0.15],
	[13, 0.08],
	[14, 0.08],
	[15, 0.03],
	[16, 0.03],
	[17, 0],
];

const VIETMAP_SELECTION_FILL_OPACITY_STOPS: readonly (readonly [
	number,
	number,
])[] = [
	[10, 0.08],
	[11, 0.07],
	[12, 0.07],
	[13, 0.05],
	[14, 0.05],
	[15, 0.03],
	[16, 0.03],
	[17, 0.02],
];

function roundOpacity(value: number): number {
	return Math.round(value * 1_000_000) / 1_000_000;
}

function clampUnitOpacity(value: number, fallback = 0): number {
	if (!Number.isFinite(value)) return fallback;
	return Math.min(1, Math.max(0, value));
}

function interpolateStops(
	zoom: number,
	stops: readonly (readonly [number, number])[],
	nanFallback: number,
): number {
	if (Number.isNaN(zoom)) return nanFallback;
	if (zoom <= stops[0][0]) return stops[0][1];
	const last = stops[stops.length - 1];
	if (zoom >= last[0]) return last[1];
	for (let i = 0; i < stops.length - 1; i += 1) {
		const [z0, v0] = stops[i];
		const [z1, v1] = stops[i + 1];
		if (zoom >= z0 && zoom <= z1) {
			if (z1 === z0 || v1 === v0) return v0;
			const ratio = (zoom - z0) / (z1 - z0);
			return roundOpacity(v0 + (v1 - v0) * ratio);
		}
	}
	return last[1];
}

/**
 * Smooth zoom-progressive auto opacity for the ward population choropleth on
 * VIETMAP when the user has not manually set the opacity slider:
 * - z <= 10: 0.25
 * - z 11..12: 0.15
 * - z 13..14: 0.08
 * - z 15..16: 0.03
 * - z >= 17: 0
 */
export function interpolateVietmapAutoPopulationOpacity(zoom: number): number {
	return interpolateStops(zoom, VIETMAP_AUTO_POPULATION_OPACITY_STOPS, 0.08);
}

/**
 * Smooth zoom-progressive fill opacity for a selected ward/polygon on VIETMAP
 * so street names and house details stay readable underneath:
 * - z <= 10: 0.08
 * - z 11..12: 0.07
 * - z 13..14: 0.05
 * - z 15..16: 0.03 (0.03 at z=15.2, strictly <= 0.05)
 * - z >= 17: 0.02
 */
export function interpolateVietmapSelectionFillOpacity(zoom: number): number {
	return interpolateStops(zoom, VIETMAP_SELECTION_FILL_OPACITY_STOPS, 0.05);
}

/** Zoom-progressive POI rendering tier on VIETMAP. */
export function resolvePoiZoomTier(zoom: number): PoiZoomTier {
	const z = Number.isFinite(zoom) ? zoom : 12;
	if (z < 11) return "overview";
	if (z < 13) return "clusters-landmarks";
	if (z < 15) return "filtered-clusters";
	if (z < 17) return "street-selective";
	return "detail";
}

export type HueDisplayPolicyInput = {
	/** Actual rendering source (NOT merely requested intent). */
	activeBasemap: BasemapSource;
	/** Optional requested basemap before fallback resolution. */
	requestedBasemap?: BasemapSource;
	/** Active renderer engine. */
	renderer?: MapRendererEngine;
	/** Selected visual style / camera mode. */
	style: MapDisplayStyle;
	/** VIETMAP purpose mode. */
	purpose: VietmapPurpose;
	/** Current camera zoom. */
	zoom: number;
	/** User-facing visibility toggles for all 6 layers. */
	userVisible: Record<Layer, boolean>;
	/** Explicit manual layer toggles made in the current mode. */
	userLayerOverrides?: Partial<Record<Layer, boolean>>;
	/** Ward fill opacity in 0..1. */
	wardOpacity: number;
	/** True when the user explicitly adjusted ward opacity (including real 0). */
	wardOpacityManual: boolean;
	/** Whether extra road/address labels are enabled. */
	extraLabelsEnabled: boolean;
	/** Whether a map feature is currently selected. */
	hasSelectedFeature: boolean;
	/** Dataset of the currently selected feature, if any. */
	selectedDataset?: Layer | null;
	/** Whether an industry/category filter is actively narrowed. */
	hasActiveIndustryFilter: boolean;
	/** Whether a search query is actively filtering points. */
	hasActiveSearchQuery: boolean;
	/** If true, NEVER apply VIETMAP /hue overrides (preserve study tabs 100%). */
	isStudyTab?: boolean;
	/** Active workspace field mode. */
	fieldMode?: HueFieldMode;
	/** True when site-gap choropleth is active in sites mode. */
	gapActive?: boolean;
	/** Optional per-layer data readiness flags. */
	dataReady?: Partial<Record<Layer, boolean>>;
};

export type HueDisplayPolicyResult = {
	/** True only when `activeBasemap === "vietmap" && !isStudyTab`. */
	policyActive: boolean;
	activeBasemap: BasemapSource;
	requestedBasemap: BasemapSource;
	renderer: MapRendererEngine;
	purpose: VietmapPurpose;
	/** Effective display style (`"light"` while VIETMAP `original` is active). */
	effectiveStyle: MapDisplayStyle;
	/** True when `original` temporarily forced `"light"` over another style. */
	temporaryLightOverride: boolean;
	/** True when the user explicitly turned on at least one layer in `original`. */
	customInOriginal: boolean;
	/** Effective visibility for each of the 6 layers. */
	effectiveVisible: Record<Layer, boolean>;
	/** Effective ward choropleth fill opacity (0..1). */
	wardFillOpacity: number;
	/** Effective selection polygon fill opacity (0..1). */
	selectionFillOpacity: number;
	/** Effective selection outline stroke color. */
	selectionOutlineColor: string;
	/** Effective selection outline stroke width. */
	selectionOutlineWidth: number;
	/** Whether full OSM road overlay lines should render. */
	showOsmRoads: boolean;
	/** Whether internal OSM street/alley labels should render. */
	showInternalRoadLabels: boolean;
	/** Whether extracted house-number labels should render. */
	showHouseNumbers: boolean;
	/** Whether POI pins/clusters should render. */
	showPois: boolean;
	/** Whether company pins/clusters should render. */
	showCompanies: boolean;
	/** Single-road selection highlight works independently of OSM road toggle. */
	highlightSelectedRoad: boolean;
	/** Zoom-progressive POI rendering tier. */
	poiZoomTier: PoiZoomTier;
	/** Explicit neutral raster paint when VIETMAP renders in light/original/3d. */
	rasterPaint: NeutralRasterPaint | null;
	/** Explanation per hidden/loading/faded layer for honest UI feedback. */
	hiddenReasons: Partial<Record<Layer, HiddenLayerReason>>;
	/** Honest count of currently visible layers (`on` out of 6). */
	effectiveLayersCount: { on: number; total: number };
	/**
	 * Always true when wards data exists (even when `wardFillOpacity === 0` or
	 * `population === false`) so ward click/hover hit testing never dies.
	 */
	wardHitLayerInteractive: boolean;
};

function countVisibleLayers(visible: Record<Layer, boolean>): {
	on: number;
	total: number;
} {
	let on = 0;
	for (const layer of HUE_POLICY_LAYERS) {
		if (visible[layer]) on += 1;
	}
	return { on, total: HUE_POLICY_LAYERS.length };
}

function defaultRendererFor(basemap: BasemapSource): MapRendererEngine {
	return basemap === "wemap" ? "wemap-sdk" : "maplibre";
}

/**
 * Single source of truth for layer visibility, ward opacity, selection tint,
 * road/label suppression, and POI zoom tiers across WeMap, Local, and VIETMAP.
 */
export function resolveHueDisplayPolicy(
	input: HueDisplayPolicyInput,
): HueDisplayPolicyResult {
	const requestedBasemap = input.requestedBasemap ?? input.activeBasemap;
	const renderer = input.renderer ?? defaultRendererFor(input.activeBasemap);
	const zoom = Number.isFinite(input.zoom) ? input.zoom : 12;
	const poiZoomTier = resolvePoiZoomTier(zoom);
	const highlightSelectedRoad = input.selectedDataset === "roads";
	const wardHitLayerInteractive = input.dataReady?.wards !== false;

	// Legacy path: non-VIETMAP basemaps and all study tabs preserve exact
	// historical behavior without any VIETMAP overrides.
	if (input.activeBasemap !== "vietmap" || input.isStudyTab) {
		const effectiveVisible: Record<Layer, boolean> = {
			city: Boolean(input.userVisible.city),
			wards: Boolean(input.userVisible.wards),
			roads: Boolean(input.userVisible.roads),
			pois: Boolean(input.userVisible.pois),
			population: Boolean(input.userVisible.population),
			companies: Boolean(input.userVisible.companies),
		};
		const hiddenReasons: Partial<Record<Layer, HiddenLayerReason>> = {};
		for (const layer of HUE_POLICY_LAYERS) {
			if (input.dataReady?.[layer] === false) {
				hiddenReasons[layer] = "data-loading";
			} else if (!effectiveVisible[layer]) {
				hiddenReasons[layer] = "user-off";
			}
		}
		return {
			policyActive: false,
			activeBasemap: input.activeBasemap,
			requestedBasemap,
			renderer,
			purpose: input.purpose,
			effectiveStyle: input.style,
			temporaryLightOverride: false,
			customInOriginal: false,
			effectiveVisible,
			wardFillOpacity: clampUnitOpacity(input.wardOpacity, 0.82),
			selectionFillOpacity: LEGACY_SELECTION_FILL_OPACITY,
			selectionOutlineColor: LEGACY_SELECTION_OUTLINE_COLOR,
			selectionOutlineWidth: LEGACY_SELECTION_OUTLINE_WIDTH,
			showOsmRoads: effectiveVisible.roads,
			showInternalRoadLabels:
				Boolean(input.extraLabelsEnabled) && effectiveVisible.roads,
			showHouseNumbers: Boolean(input.extraLabelsEnabled),
			showPois: effectiveVisible.pois,
			showCompanies: effectiveVisible.companies,
			highlightSelectedRoad,
			poiZoomTier,
			rasterPaint: null,
			hiddenReasons,
			effectiveLayersCount: countVisibleLayers(effectiveVisible),
			wardHitLayerInteractive,
		};
	}

	// VIETMAP policy active (`activeBasemap === "vietmap" && !isStudyTab`)
	const overrides = input.userLayerOverrides ?? {};
	const effectiveStyle: MapDisplayStyle =
		input.purpose === "original" ? "light" : input.style;
	const temporaryLightOverride =
		input.purpose === "original" && input.style !== "light";
	const rasterPaint: NeutralRasterPaint | null =
		effectiveStyle === "light" || effectiveStyle === "3d"
			? NEUTRAL_RASTER_PAINT
			: null;

	const hiddenReasons: Partial<Record<Layer, HiddenLayerReason>> = {};

	if (input.purpose === "original") {
		const effectiveVisible: Record<Layer, boolean> = {
			city: overrides.city === true,
			wards: overrides.wards === true,
			roads: overrides.roads === true,
			pois: overrides.pois === true,
			population: overrides.population === true,
			companies: overrides.companies === true,
		};
		const customInOriginal = HUE_POLICY_LAYERS.some(
			(layer) => overrides[layer] === true,
		);
		const wardFillOpacity = !effectiveVisible.population
			? 0
			: input.wardOpacityManual
				? clampUnitOpacity(input.wardOpacity, 0)
				: interpolateVietmapAutoPopulationOpacity(zoom);

		for (const layer of HUE_POLICY_LAYERS) {
			if (input.dataReady?.[layer] === false) {
				hiddenReasons[layer] = "data-loading";
			} else if (!effectiveVisible[layer]) {
				hiddenReasons[layer] =
					overrides[layer] === false ? "user-off" : "mode-original";
			}
		}
		if (
			effectiveVisible.population &&
			!input.wardOpacityManual &&
			wardFillOpacity === 0 &&
			!hiddenReasons.population
		) {
			hiddenReasons.population = "zoom-threshold";
		}

		return {
			policyActive: true,
			activeBasemap: input.activeBasemap,
			requestedBasemap,
			renderer,
			purpose: "original",
			effectiveStyle,
			temporaryLightOverride,
			customInOriginal,
			effectiveVisible,
			wardFillOpacity,
			selectionFillOpacity: 0,
			selectionOutlineColor: VIETMAP_SELECTION_OUTLINE_COLOR,
			selectionOutlineWidth: VIETMAP_SELECTION_OUTLINE_WIDTH,
			showOsmRoads: effectiveVisible.roads,
			showInternalRoadLabels:
				effectiveVisible.roads && Boolean(input.extraLabelsEnabled),
			showHouseNumbers:
				effectiveVisible.roads &&
				Boolean(input.extraLabelsEnabled) &&
				zoom >= 17,
			showPois: effectiveVisible.pois,
			showCompanies: effectiveVisible.companies,
			highlightSelectedRoad,
			poiZoomTier,
			rasterPaint: NEUTRAL_RASTER_PAINT,
			hiddenReasons,
			effectiveLayersCount: countVisibleLayers(effectiveVisible),
			wardHitLayerInteractive,
		};
	}

	if (input.purpose === "analysis") {
		const effectiveVisible: Record<Layer, boolean> = {
			city: overrides.city ?? true,
			wards: overrides.wards ?? true,
			population: overrides.population ?? true,
			roads: overrides.roads ?? false,
			pois: overrides.pois ?? true,
			companies: overrides.companies ?? true,
		};
		const wardFillOpacity = !effectiveVisible.population
			? 0
			: input.wardOpacityManual
				? clampUnitOpacity(input.wardOpacity, 0)
				: VIETMAP_ANALYSIS_DEFAULT_POPULATION_OPACITY;

		for (const layer of HUE_POLICY_LAYERS) {
			if (input.dataReady?.[layer] === false) {
				hiddenReasons[layer] = "data-loading";
			} else if (!effectiveVisible[layer]) {
				hiddenReasons[layer] =
					overrides[layer] === false ? "user-off" : "vietmap-explore-default";
			}
		}

		return {
			policyActive: true,
			activeBasemap: input.activeBasemap,
			requestedBasemap,
			renderer,
			purpose: "analysis",
			effectiveStyle,
			temporaryLightOverride: false,
			customInOriginal: false,
			effectiveVisible,
			wardFillOpacity,
			selectionFillOpacity: VIETMAP_ANALYSIS_SELECTION_FILL_OPACITY,
			selectionOutlineColor: VIETMAP_SELECTION_OUTLINE_COLOR,
			selectionOutlineWidth: VIETMAP_SELECTION_OUTLINE_WIDTH,
			showOsmRoads: effectiveVisible.roads,
			showInternalRoadLabels:
				effectiveVisible.roads && Boolean(input.extraLabelsEnabled),
			showHouseNumbers:
				effectiveVisible.roads &&
				Boolean(input.extraLabelsEnabled) &&
				zoom >= 17,
			showPois: effectiveVisible.pois,
			showCompanies: effectiveVisible.companies,
			highlightSelectedRoad,
			poiZoomTier,
			rasterPaint,
			hiddenReasons,
			effectiveLayersCount: countVisibleLayers(effectiveVisible),
			wardHitLayerInteractive,
		};
	}

	// Default VIETMAP purpose: "explore"
	const sitesGapRequiresPopulation =
		input.fieldMode === "sites" && Boolean(input.gapActive);
	const companiesContextualOn =
		input.hasActiveIndustryFilter ||
		input.hasActiveSearchQuery ||
		input.selectedDataset === "companies";

	const effectiveVisible: Record<Layer, boolean> = {
		city: overrides.city ?? Boolean(input.userVisible.city),
		wards: overrides.wards ?? Boolean(input.userVisible.wards),
		population: overrides.population ?? sitesGapRequiresPopulation,
		roads: overrides.roads ?? false,
		pois: overrides.pois ?? Boolean(input.userVisible.pois),
		companies: overrides.companies ?? companiesContextualOn,
	};

	const wardFillOpacity = !effectiveVisible.population
		? 0
		: input.wardOpacityManual
			? clampUnitOpacity(input.wardOpacity, 0)
			: interpolateVietmapAutoPopulationOpacity(zoom);

	for (const layer of HUE_POLICY_LAYERS) {
		if (input.dataReady?.[layer] === false) {
			hiddenReasons[layer] = "data-loading";
		} else if (!effectiveVisible[layer]) {
			if (overrides[layer] === false) {
				hiddenReasons[layer] = "user-off";
			} else if (
				layer === "population" ||
				layer === "roads" ||
				layer === "companies"
			) {
				hiddenReasons[layer] = "vietmap-explore-default";
			} else {
				hiddenReasons[layer] = "user-off";
			}
		}
	}
	if (
		effectiveVisible.population &&
		!input.wardOpacityManual &&
		wardFillOpacity === 0 &&
		!hiddenReasons.population
	) {
		hiddenReasons.population = "zoom-threshold";
	}

	return {
		policyActive: true,
		activeBasemap: input.activeBasemap,
		requestedBasemap,
		renderer,
		purpose: "explore",
		effectiveStyle,
		temporaryLightOverride: false,
		customInOriginal: false,
		effectiveVisible,
		wardFillOpacity,
		selectionFillOpacity: interpolateVietmapSelectionFillOpacity(zoom),
		selectionOutlineColor: VIETMAP_SELECTION_OUTLINE_COLOR,
		selectionOutlineWidth: VIETMAP_SELECTION_OUTLINE_WIDTH,
		showOsmRoads: effectiveVisible.roads,
		showInternalRoadLabels:
			effectiveVisible.roads && Boolean(input.extraLabelsEnabled),
		showHouseNumbers:
			effectiveVisible.roads && Boolean(input.extraLabelsEnabled) && zoom >= 17,
		showPois: effectiveVisible.pois,
		showCompanies: effectiveVisible.companies,
		highlightSelectedRoad,
		poiZoomTier,
		rasterPaint,
		hiddenReasons,
		effectiveLayersCount: countVisibleLayers(effectiveVisible),
		wardHitLayerInteractive,
	};
}

/* ----------------------------------------------------- Mode state & transitions */

export type VietmapPurposeSnapshot = {
	style: MapDisplayStyle;
	userLayerOverrides: Partial<Record<Layer, boolean>>;
	wardOpacity: number;
	wardOpacityManual: boolean;
	extraLabelsEnabled: boolean;
};

export type VietmapModeState = {
	purpose: VietmapPurpose;
	style: MapDisplayStyle;
	userLayerOverrides: Partial<Record<Layer, boolean>>;
	wardOpacity: number;
	wardOpacityManual: boolean;
	extraLabelsEnabled: boolean;
	/**
	 * Prior purpose and snapshot recorded immediately before entering `original`
	 * so leaving `original` restores exact mode, style, filters, and opacity.
	 */
	returnFromOriginal?: {
		purpose: Exclude<VietmapPurpose, "original">;
		snapshot: VietmapPurposeSnapshot;
	} | null;
	/** Per-purpose remembered state for lossless round-trip transitions. */
	purposeSnapshots?: Partial<Record<VietmapPurpose, VietmapPurposeSnapshot>>;
};

function cloneSnapshot(
	snapshot: VietmapPurposeSnapshot,
): VietmapPurposeSnapshot {
	return {
		style: snapshot.style,
		userLayerOverrides: { ...snapshot.userLayerOverrides },
		wardOpacity: clampUnitOpacity(snapshot.wardOpacity, 0.82),
		wardOpacityManual: Boolean(snapshot.wardOpacityManual),
		extraLabelsEnabled: Boolean(snapshot.extraLabelsEnabled),
	};
}

function snapshotFromState(state: VietmapModeState): VietmapPurposeSnapshot {
	return {
		style: state.style,
		userLayerOverrides: { ...state.userLayerOverrides },
		wardOpacity: clampUnitOpacity(state.wardOpacity, 0.82),
		wardOpacityManual: Boolean(state.wardOpacityManual),
		extraLabelsEnabled: Boolean(state.extraLabelsEnabled),
	};
}

export function createInitialVietmapModeState(
	partial: Partial<VietmapModeState> = {},
): VietmapModeState {
	const purposeSnapshots: Partial<
		Record<VietmapPurpose, VietmapPurposeSnapshot>
	> = {};
	if (partial.purposeSnapshots) {
		for (const purpose of VIETMAP_PURPOSES) {
			const snap = partial.purposeSnapshots[purpose];
			if (snap) purposeSnapshots[purpose] = cloneSnapshot(snap);
		}
	}
	return {
		purpose: partial.purpose ?? "explore",
		style: partial.style ?? "light",
		userLayerOverrides: { ...(partial.userLayerOverrides ?? {}) },
		wardOpacity: clampUnitOpacity(partial.wardOpacity ?? 0.82, 0.82),
		wardOpacityManual: Boolean(partial.wardOpacityManual),
		extraLabelsEnabled: Boolean(partial.extraLabelsEnabled),
		returnFromOriginal: partial.returnFromOriginal
			? {
					purpose: partial.returnFromOriginal.purpose,
					snapshot: cloneSnapshot(partial.returnFromOriginal.snapshot),
				}
			: null,
		purposeSnapshots,
	};
}

/**
 * Transitions VIETMAP purpose while preserving exact per-purpose state:
 * - Entering `original` from `dark`/`minimal`/`3d` records the prior purpose
 *   and snapshot, then temporarily applies `"light"` with clean overlays.
 * - Leaving `original` restores the exact prior style/filters/opacity (even if
 *   switching directly to another purpose instead of the one saved).
 * - Round-tripping `explore -> analysis -> explore` restores each purpose's
 *   exact saved style, layer overrides, opacity, manual flag, and labels.
 */
export function transitionVietmapPurpose(
	state: VietmapModeState,
	nextPurpose: VietmapPurpose,
): VietmapModeState {
	if (state.purpose === nextPurpose) {
		return createInitialVietmapModeState(state);
	}

	const currentSnapshot = snapshotFromState(state);
	const nextSnapshots: Partial<Record<VietmapPurpose, VietmapPurposeSnapshot>> =
		{};
	if (state.purposeSnapshots) {
		for (const purpose of VIETMAP_PURPOSES) {
			const snap = state.purposeSnapshots[purpose];
			if (snap) nextSnapshots[purpose] = cloneSnapshot(snap);
		}
	}
	nextSnapshots[state.purpose] = currentSnapshot;

	// Entering `original`: remember exact prior purpose/style/filters/opacity
	// and switch temporarily to `"light"` with zero overlay overrides.
	if (nextPurpose === "original") {
		return {
			purpose: "original",
			style: "light",
			userLayerOverrides: {},
			wardOpacity: currentSnapshot.wardOpacity,
			wardOpacityManual: currentSnapshot.wardOpacityManual,
			extraLabelsEnabled: false,
			returnFromOriginal: {
				purpose: state.purpose as Exclude<VietmapPurpose, "original">,
				snapshot: currentSnapshot,
			},
			purposeSnapshots: nextSnapshots,
		};
	}

	// Leaving `original` back to the saved return purpose: restore exact snapshot.
	if (
		state.purpose === "original" &&
		state.returnFromOriginal &&
		state.returnFromOriginal.purpose === nextPurpose
	) {
		const restored = cloneSnapshot(state.returnFromOriginal.snapshot);
		return {
			purpose: nextPurpose,
			style: restored.style,
			userLayerOverrides: restored.userLayerOverrides,
			wardOpacity: restored.wardOpacity,
			wardOpacityManual: restored.wardOpacityManual,
			extraLabelsEnabled: restored.extraLabelsEnabled,
			returnFromOriginal: null,
			purposeSnapshots: nextSnapshots,
		};
	}

	// Restoring an already-visited target purpose (e.g. explore -> analysis -> explore).
	const savedTarget = nextSnapshots[nextPurpose];
	if (savedTarget) {
		const restored = cloneSnapshot(savedTarget);
		return {
			purpose: nextPurpose,
			style: restored.style,
			userLayerOverrides: restored.userLayerOverrides,
			wardOpacity: restored.wardOpacity,
			wardOpacityManual: restored.wardOpacityManual,
			extraLabelsEnabled: restored.extraLabelsEnabled,
			returnFromOriginal: null,
			purposeSnapshots: nextSnapshots,
		};
	}

	// First visit to `explore` or `analysis` (or jumping from `original` to the
	// other non-original purpose): preserve non-temporary style and start with
	// clean purpose defaults.
	const baseStyle: MapDisplayStyle =
		state.purpose === "original" && state.returnFromOriginal
			? state.returnFromOriginal.snapshot.style
			: state.style;

	return {
		purpose: nextPurpose,
		style: baseStyle,
		userLayerOverrides: {},
		wardOpacity:
			nextPurpose === "analysis"
				? VIETMAP_ANALYSIS_DEFAULT_POPULATION_OPACITY
				: 0.82,
		wardOpacityManual: false,
		extraLabelsEnabled: false,
		returnFromOriginal: null,
		purposeSnapshots: nextSnapshots,
	};
}

/**
 * Convenience helper to leave `original` mode and return to the exact prior
 * purpose/style/filters/opacity (defaults to `"explore"` if none saved).
 */
export function exitVietmapOriginal(state: VietmapModeState): VietmapModeState {
	if (state.purpose !== "original") return createInitialVietmapModeState(state);
	return transitionVietmapPurpose(
		state,
		state.returnFromOriginal?.purpose ?? "explore",
	);
}

/* ----------------------------------------------------- Session persistence */

export const VIETMAP_SESSION_STORAGE_KEY = "hue:display-policy:v1";

export type VietmapSessionStorageLike = Pick<
	Storage,
	"getItem" | "setItem" | "removeItem"
>;

export type BasemapSessionEntry = {
	purpose?: VietmapPurpose;
	style?: MapDisplayStyle;
	byPurpose?: Partial<Record<VietmapPurpose, VietmapPurposeSnapshot>>;
};

export type VietmapSessionPrefs = {
	version: 1;
	byBasemap: Partial<Record<BasemapSource, BasemapSessionEntry>>;
};

function emptySessionPrefs(): VietmapSessionPrefs {
	return { version: 1, byBasemap: {} };
}

function resolveSessionStorage(
	explicit?: VietmapSessionStorageLike | null,
): VietmapSessionStorageLike | null {
	if (explicit !== undefined) return explicit;
	if (typeof window === "undefined") return null;
	try {
		return window.sessionStorage ?? null;
	} catch {
		return null;
	}
}

function isBasemapSource(value: unknown): value is BasemapSource {
	return (
		typeof value === "string" &&
		(BASEMAP_SOURCES as readonly string[]).includes(value)
	);
}

function isMapDisplayStyle(value: unknown): value is MapDisplayStyle {
	return (
		typeof value === "string" &&
		(MAP_DISPLAY_STYLES as readonly string[]).includes(value)
	);
}

function isVietmapPurpose(value: unknown): value is VietmapPurpose {
	return (
		typeof value === "string" &&
		(VIETMAP_PURPOSES as readonly string[]).includes(value)
	);
}

function sanitizeSnapshot(raw: unknown): VietmapPurposeSnapshot | null {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
	const candidate = raw as Record<string, unknown>;
	if (!isMapDisplayStyle(candidate.style)) return null;
	const wardOpacity =
		typeof candidate.wardOpacity === "number" &&
		Number.isFinite(candidate.wardOpacity)
			? clampUnitOpacity(candidate.wardOpacity, 0.82)
			: 0.82;
	const userLayerOverrides: Partial<Record<Layer, boolean>> = {};
	if (
		candidate.userLayerOverrides &&
		typeof candidate.userLayerOverrides === "object" &&
		!Array.isArray(candidate.userLayerOverrides)
	) {
		const rawOverrides = candidate.userLayerOverrides as Record<
			string,
			unknown
		>;
		for (const layer of HUE_POLICY_LAYERS) {
			if (typeof rawOverrides[layer] === "boolean") {
				userLayerOverrides[layer] = rawOverrides[layer];
			}
		}
	}
	return {
		style: candidate.style,
		userLayerOverrides,
		wardOpacity,
		wardOpacityManual: candidate.wardOpacityManual === true,
		extraLabelsEnabled: candidate.extraLabelsEnabled === true,
	};
}

function sanitizeSessionPrefs(raw: unknown): VietmapSessionPrefs {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
		return emptySessionPrefs();
	}
	const record = raw as Record<string, unknown>;
	if (record.version !== 1) return emptySessionPrefs();
	const rawByBasemap = record.byBasemap;
	if (
		!rawByBasemap ||
		typeof rawByBasemap !== "object" ||
		Array.isArray(rawByBasemap)
	) {
		return emptySessionPrefs();
	}
	const byBasemap: Partial<Record<BasemapSource, BasemapSessionEntry>> = {};
	for (const [key, value] of Object.entries(
		rawByBasemap as Record<string, unknown>,
	)) {
		if (
			!isBasemapSource(key) ||
			!value ||
			typeof value !== "object" ||
			Array.isArray(value)
		) {
			continue;
		}
		const entryRaw = value as Record<string, unknown>;
		const entry: BasemapSessionEntry = {};
		if (isVietmapPurpose(entryRaw.purpose)) entry.purpose = entryRaw.purpose;
		if (isMapDisplayStyle(entryRaw.style)) entry.style = entryRaw.style;
		if (
			entryRaw.byPurpose &&
			typeof entryRaw.byPurpose === "object" &&
			!Array.isArray(entryRaw.byPurpose)
		) {
			const byPurpose: Partial<Record<VietmapPurpose, VietmapPurposeSnapshot>> =
				{};
			for (const [pKey, pVal] of Object.entries(
				entryRaw.byPurpose as Record<string, unknown>,
			)) {
				if (!isVietmapPurpose(pKey)) continue;
				const snap = sanitizeSnapshot(pVal);
				if (snap) byPurpose[pKey] = snap;
			}
			if (Object.keys(byPurpose).length > 0) entry.byPurpose = byPurpose;
		}
		byBasemap[key] = entry;
	}
	return { version: 1, byBasemap };
}

/**
 * Loads per-basemap × per-purpose session preferences from `sessionStorage`.
 * Guarded for SSR, corrupted payloads, and storage security errors.
 */
export function loadVietmapSessionPrefs(
	storage?: VietmapSessionStorageLike | null,
): VietmapSessionPrefs {
	const store = resolveSessionStorage(storage);
	if (!store) return emptySessionPrefs();
	try {
		const raw = store.getItem(VIETMAP_SESSION_STORAGE_KEY);
		if (!raw) return emptySessionPrefs();
		return sanitizeSessionPrefs(JSON.parse(raw));
	} catch {
		return emptySessionPrefs();
	}
}

/**
 * Persists per-basemap × per-purpose session preferences to `sessionStorage`.
 * Returns `false` (never throws) on SSR or storage quota/security errors.
 */
export function saveVietmapSessionPrefs(
	prefs: VietmapSessionPrefs,
	storage?: VietmapSessionStorageLike | null,
): boolean {
	const store = resolveSessionStorage(storage);
	if (!store) return false;
	try {
		const clean = sanitizeSessionPrefs(prefs);
		store.setItem(VIETMAP_SESSION_STORAGE_KEY, JSON.stringify(clean));
		return true;
	} catch {
		return false;
	}
}

/**
 * Resets session preferences globally, for one basemap, or for one
 * `(basemap, purpose)` pair. Guarded for SSR and storage errors.
 */
export function resetVietmapSessionPrefs(
	options: {
		basemap?: BasemapSource;
		purpose?: VietmapPurpose;
		storage?: VietmapSessionStorageLike | null;
	} = {},
): VietmapSessionPrefs {
	const store = resolveSessionStorage(options.storage);
	if (!options.basemap) {
		if (store) {
			try {
				store.removeItem(VIETMAP_SESSION_STORAGE_KEY);
			} catch {
				// Ignore storage errors gracefully.
			}
		}
		return emptySessionPrefs();
	}

	const current = loadVietmapSessionPrefs(store);
	const nextByBasemap: Partial<Record<BasemapSource, BasemapSessionEntry>> = {
		...current.byBasemap,
	};

	if (!options.purpose) {
		delete nextByBasemap[options.basemap];
	} else {
		const existing = nextByBasemap[options.basemap];
		if (existing?.byPurpose) {
			const nextByPurpose = { ...existing.byPurpose };
			delete nextByPurpose[options.purpose];
			nextByBasemap[options.basemap] = {
				...existing,
				byPurpose:
					Object.keys(nextByPurpose).length > 0 ? nextByPurpose : undefined,
			};
		}
	}

	const updated: VietmapSessionPrefs = {
		version: 1,
		byBasemap: nextByBasemap,
	};
	saveVietmapSessionPrefs(updated, store);
	return updated;
}

/**
 * Immutably merges a `VietmapModeState` into a `VietmapSessionPrefs` bucket for
 * the specified basemap source.
 */
export function updateBasemapSessionPrefs(
	prefs: VietmapSessionPrefs,
	basemap: BasemapSource,
	state: VietmapModeState,
): VietmapSessionPrefs {
	const existing = prefs.byBasemap[basemap];
	const byPurpose: Partial<Record<VietmapPurpose, VietmapPurposeSnapshot>> = {
		...(existing?.byPurpose ?? {}),
	};
	if (state.purposeSnapshots) {
		for (const purpose of VIETMAP_PURPOSES) {
			const snap = state.purposeSnapshots[purpose];
			if (snap) byPurpose[purpose] = cloneSnapshot(snap);
		}
	}
	byPurpose[state.purpose] = snapshotFromState(state);
	return {
		version: 1,
		byBasemap: {
			...prefs.byBasemap,
			[basemap]: {
				purpose: state.purpose,
				style: state.style,
				byPurpose,
			},
		},
	};
}
