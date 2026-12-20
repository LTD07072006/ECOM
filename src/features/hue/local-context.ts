/**
 * Local context — the city's own cartography, drawn beside the study.
 *
 * Three things a Huế map needs before any analysis reads: the real water, the
 * building footprints of the core, and street names down to the kiệt/ngõ. They
 * live on their own sources and layers, so switching a study layer off (wards,
 * roads, POIs, companies) never takes the geography with it, and the local
 * basemap has water and blocks at all.
 *
 * Data: HOT Raw Data API OSM layers, snapshot 03/12/2026, ODbL 1.0, ©
 * OpenStreetMap contributors — see `public/hue/local/SOURCES.md`. Two clipped,
 * simplified extracts ship in `public/hue/local/`; nothing is requested from a
 * third-party host and no geometry or height is synthesised here.
 *
 * Cost: the extracts are fetched only once the camera reaches their zoom, then
 * applied once per map. A repeated install for the same map is a repaint.
 */
import { type HueMapMode, hueBasemapPalettes } from "./hue-basemap";
import type { HueDisplayPolicyResult } from "./hue-display-policy";
import {
	hueAtlasInkPalette,
	hueCoDoPalette,
	hueHuongGiangPalette,
} from "./hue-map-palette";
import type { WemapMap } from "./wemap-map";

/** Own sources: the study layers keep their five published files untouched. */
export const hueLocalContextSourceIds = {
	/** Water polygons and waterway lines, one source, two layers. */
	water: "hue-local-water",
	/** Core building footprints, one source, flat fill plus 3D blocks. */
	buildings: "hue-local-buildings",
} as const;

export const hueLocalContextLayerIds = {
	water: "hue-local-water-fill",
	waterway: "hue-local-waterway-line",
	building: "hue-local-building-fill",
	buildingExtrusion: "hue-local-building-extrusion",
	waterLabel: "hue-local-water-name",
	streetLabel: "hue-local-street-name",
	alleyLabel: "hue-local-alley-name",
} as const;

/**
 * Where each extract lives and when it is worth its bytes. Water reads from the
 * city overview on, footprints only once a block is wider than a pixel.
 */
export const hueLocalContextAssets = {
	water: { url: "/hue/local/water.geojson", minzoom: 10.5 },
	buildings: { url: "/hue/local/buildings.geojson", minzoom: 15 },
} as const;

export type HueLocalContextAsset = keyof typeof hueLocalContextAssets;

/**
 * One zoom per drawing, all above the analytical layers' own thresholds so the
 * context never arrives as a surprise at the wrong scale.
 */
export const hueLocalContextZoom = {
	water: hueLocalContextAssets.water.minzoom,
	buildings: hueLocalContextAssets.buildings.minzoom,
	/** Neighbourhood zoom: street names start here, below the study's z15. */
	streets: 13,
	/** Kiệt, ngõ, ngách: only once the alleys are wider than their label. */
	alleys: 14,
} as const;

/**
 * The source's `building_levels` is a floor count, not a height. One storey is
 * taken at 3.2 m — the usual Vietnamese townhouse floor-to-floor — so the only
 * footprints drawn in 3D are the 59 the snapshot actually measured. A footprint
 * without the tag stays flat: a guessed height would be invented data.
 */
export const hueLocalContextFloorMetres = 3.2;

export { hueLocalContextAttribution } from "./hue-basemap";

/** Only a named feature gets a name label; the extract keeps unnamed ways. */
export const hueLocalContextNameFilter = [
	"all",
	["has", "name"],
	["!=", ["get", "name"], ""],
] as const;

/**
 * Waterways the snapshot marks as a line are drawn as a stroke, everything else
 * as a fill: the extract stores the form, so no geometry is re-derived here.
 */
export function hueLocalContextFormFilter(
	form: "water" | "waterway",
): unknown[] {
	return ["==", ["get", "form"], form];
}

export type HueLocalContextPaint = {
	water: string;
	waterway: string;
	building: string;
	buildingEdge: string;
	street: string;
	streetHalo: string;
	alley: string;
	alleyHalo: string;
};

/**
 * Mode tones, taken from the basemap palette where it names the role and kept
 * literal where it does not, so a local layer never sits on a vendor colour
 * from the other mode.
 */
export function hueLocalContextPaint(
	mode: HueMapMode,
	heritageTheme = false,
): HueLocalContextPaint {
	if (heritageTheme)
		return {
			water: hueCoDoPalette.riverJade,
			waterway: hueCoDoPalette.riverJadeDeep,
			building: hueCoDoPalette.buildingFill,
			buildingEdge: hueCoDoPalette.buildingEdge,
			street: hueCoDoPalette.ink,
			streetHalo: hueCoDoPalette.paper,
			alley: hueCoDoPalette.son,
			alleyHalo: hueCoDoPalette.paper,
		};
	const palette = hueBasemapPalettes[mode];
	if (mode === "dark")
		return {
			water: palette.water ?? hueAtlasInkPalette.water,
			waterway: hueAtlasInkPalette.waterway,
			building: palette.building ?? hueAtlasInkPalette.building,
			buildingEdge:
				palette.buildingOutline ?? hueAtlasInkPalette.buildingOutline,
			street: hueAtlasInkPalette.ink,
			streetHalo: hueAtlasInkPalette.paper,
			alley: hueAtlasInkPalette.alleyLabel,
			alleyHalo: hueAtlasInkPalette.paper,
		};
	if (mode === "minimal")
		return {
			water: palette.water ?? "#e8eef3",
			waterway: "#cdd9e3",
			building: palette.building ?? "#f0f0ec",
			buildingEdge: palette.buildingOutline ?? "#e2e3dd",
			street: "#6b6b63",
			streetHalo: "#fbfbf9",
			alley: "#814d64",
			alleyHalo: "#fbfbf9",
		};
	// 3D is a camera mode, so it wears the Hương Giang light tones.
	return {
		water: palette.water ?? hueHuongGiangPalette.water,
		waterway: hueHuongGiangPalette.waterway,
		building: palette.building ?? "#e6e2da",
		buildingEdge: palette.buildingOutline ?? "#cfc9bd",
		street: hueHuongGiangPalette.street,
		streetHalo: hueHuongGiangPalette.streetHalo,
		alley: hueHuongGiangPalette.alley,
		alleyHalo: hueHuongGiangPalette.alleyHalo,
	};
}

/**
 * Anchor candidates, top to bottom: our geometry goes under the study's roads
 * and our names under its pins, so a mode switch or a relayout keeps one order.
 */
export const hueLocalContextAnchors = {
	/** First of these wins; the blocks stand under the road network. */
	geometry: [
		"hue-roads-casing",
		"hue-roads-thoroughfare",
		"hue-roads-street",
		"hue-roads-alley",
		"hue-roads-label",
	],
	/** Names sit over roads, under the pins and the ward labels. */
	labels: [
		"hue-companies-pin",
		"hue-pois-pin",
		"hue-companies-cluster",
		"hue-pois-cluster",
	],
} as const;

/** Road classes that are not a street name anyone reads at z13. */
const hueLocalContextUnnamedClasses = [
	"service",
	"footway",
	"path",
	"steps",
	"track",
	"cycleway",
	"construction",
	"proposed",
] as const;

/**
 * Declutter order: a trunk's name outranks a residential way's, and among
 * equals the shorter name wins, so "Lê Lợi" keeps its slot before a long
 * commune road. Collision stays MapLibre's, across every layer.
 */
export const hueLocalContextStreetSortKey = [
	"match",
	["get", "kind"],
	["trunk", "trunk_link", "primary", "primary_link"],
	0,
	["secondary", "secondary_link", "tertiary", "tertiary_link"],
	1,
	2,
] as const;

export const hueLocalContextAlleySortKey = ["length", ["get", "name"]] as const;

function hueLocalContextLabel(
	id: string,
	source: string,
	options: {
		minzoom: number;
		filter: unknown;
		ink: string;
		halo: string;
		font: string;
		size: number;
		sortKey: unknown;
		letterSpacing?: number;
	},
): Record<string, unknown> {
	return {
		id,
		type: "symbol",
		source,
		minzoom: options.minzoom,
		filter: options.filter,
		layout: {
			"text-field":
				id === hueLocalContextLayerIds.waterLabel
					? [
							"match",
							["get", "name"],
							"Song Huong",
							"Sông Hương",
							"Song An Cuu",
							"Sông An Cựu",
							"Song Nhu Y",
							"Sông Như Ý",
							"Song Dong Ba",
							"Sông Đông Ba",
							"Song Bach Yen",
							"Sông Bạch Yến",
							"Song Ke Van",
							"Sông Kẻ Vạn",
							"Song Loi Nong",
							"Sông Lợi Nông",
							"Bo River",
							"Sông Bồ",
							["get", "name"],
						]
					: ["get", "name"],
			"text-font": [options.font],
			"text-size": options.size,
			"text-max-width": 7,
			"text-letter-spacing": options.letterSpacing ?? 0,
			// A name that does not fit is dropped, never overprinted: the study's
			// labels already share this collision field, so a duplicate loses.
			"text-allow-overlap": false,
			"text-ignore-placement": false,
			"text-padding": 3,
			"symbol-placement": "line",
			"text-max-angle": 35,
			"text-rotation-alignment": "map",
			"symbol-sort-key": options.sortKey,
		},
		paint: {
			"text-color": options.ink,
			"text-halo-color": options.halo,
			"text-halo-width": id === hueLocalContextLayerIds.waterLabel ? 1.6 : 2,
		},
	};
}

/**
 * The seven layers this module owns, in draw order. Pure: the installer adds
 * exactly these, and the tests pin the order, the filters and the zoom gates.
 */
export function hueLocalContextLayers(
	mode: HueMapMode,
	options: {
		roadsSource?: string;
		displayPolicy?: HueDisplayPolicyResult | null;
		surfaceFillsVisible?: boolean;
		heritageTheme?: boolean;
	} = { roadsSource: "hue-roads" },
): Record<string, unknown>[] {
	const policy = options.displayPolicy ?? null;
	const effectiveMode = policy ? policy.effectiveStyle : mode;
	const heritageTheme = options.heritageTheme === true;
	const paint = hueLocalContextPaint(effectiveMode, heritageTheme);
	const waterLabelInk = heritageTheme
		? hueCoDoPalette.waterLabel
		: effectiveMode === "dark"
			? hueAtlasInkPalette.river
			: hueHuongGiangPalette.waterLabel;
	const waterLabelHalo = heritageTheme ? hueCoDoPalette.paper : paint.water;
	const visible = effectiveMode === "3d" ? "visible" : "none";
	const surfaceVisibility =
		options.surfaceFillsVisible === false || policy?.policyActive === true
			? "none"
			: undefined;
	const streetLabelVisibility =
		policy?.policyActive === true
			? policy.showInternalRoadLabels
				? "visible"
				: "none"
			: undefined;
	const specs: Record<string, unknown>[] = [
		{
			id: hueLocalContextLayerIds.water,
			type: "fill",
			source: hueLocalContextSourceIds.water,
			minzoom: hueLocalContextZoom.water,
			filter: hueLocalContextFormFilter("water"),
			...(surfaceVisibility
				? { layout: { visibility: surfaceVisibility } }
				: {}),
			paint: { "fill-color": paint.water, "fill-opacity": 1 },
		},
		{
			id: hueLocalContextLayerIds.waterway,
			type: "line",
			source: hueLocalContextSourceIds.water,
			minzoom: hueLocalContextZoom.water,
			filter: hueLocalContextFormFilter("waterway"),
			layout: {
				"line-cap": "round",
				"line-join": "round",
				...(surfaceVisibility ? { visibility: surfaceVisibility } : {}),
			},
			paint: {
				"line-color": paint.waterway,
				"line-width": ["interpolate", ["linear"], ["zoom"], 10.5, 0.8, 16, 3],
			},
		},
		{
			id: hueLocalContextLayerIds.building,
			type: "fill",
			source: hueLocalContextSourceIds.buildings,
			minzoom: hueLocalContextZoom.buildings,
			...(surfaceVisibility
				? { layout: { visibility: surfaceVisibility } }
				: {}),
			paint: {
				"fill-color": paint.building,
				"fill-outline-color": paint.buildingEdge,
				"fill-opacity": ["interpolate", ["linear"], ["zoom"], 15, 0.5, 16.5, 1],
			},
		},
		{
			id: hueLocalContextLayerIds.buildingExtrusion,
			type: "fill-extrusion",
			source: hueLocalContextSourceIds.buildings,
			minzoom: hueLocalContextZoom.buildings,
			// Only a footprint the snapshot measured is extruded.
			filter: [
				"all",
				["has", "levels"],
				[">", ["to-number", ["get", "levels"]], 0],
			],
			layout: { visibility: visible },
			paint: {
				"fill-extrusion-color": [
					"interpolate",
					["linear"],
					["zoom"],
					15,
					paint.buildingEdge,
					18,
					paint.building,
				],
				"fill-extrusion-height": [
					"*",
					["to-number", ["get", "levels"]],
					hueLocalContextFloorMetres,
				],
				"fill-extrusion-base": 0,
				"fill-extrusion-opacity": 0.9,
			},
		},
		hueLocalContextLabel(
			hueLocalContextLayerIds.waterLabel,
			hueLocalContextSourceIds.water,
			{
				minzoom: 11,
				filter: [
					"all",
					hueLocalContextFormFilter("waterway"),
					hueLocalContextNameFilter,
				],
				ink: waterLabelInk,
				halo: waterLabelHalo,
				font: "Arial",
				size: 12,
				letterSpacing: 0.08,
				sortKey: ["case", ["==", ["get", "name"], "Song Huong"], 0, 1],
			},
		),
	];
	if (surfaceVisibility) {
		const waterLabelSpec = specs[specs.length - 1];
		(waterLabelSpec.layout as Record<string, unknown>).visibility =
			surfaceVisibility;
	}
	const roads = options.roadsSource;
	if (roads) {
		const streetSpec = hueLocalContextLabel(
			hueLocalContextLayerIds.streetLabel,
			roads,
			{
				minzoom: hueLocalContextZoom.streets,
				filter: [
					"all",
					hueLocalContextNameFilter,
					["!=", ["get", "alley"], true],
					[
						"!",
						["in", ["get", "kind"], ["literal", hueLocalContextUnnamedClasses]],
					],
				],
				ink: paint.street,
				halo: paint.streetHalo,
				font: "Arial",
				size: 12,
				sortKey: hueLocalContextStreetSortKey,
			},
		);
		const alleySpec = hueLocalContextLabel(
			hueLocalContextLayerIds.alleyLabel,
			roads,
			{
				minzoom: hueLocalContextZoom.alleys,
				filter: [
					"all",
					hueLocalContextNameFilter,
					["==", ["get", "alley"], true],
				],
				ink: paint.alley,
				halo: paint.alleyHalo,
				font: "Arial",
				size: 12,
				letterSpacing: 0.02,
				sortKey: hueLocalContextAlleySortKey,
			},
		);
		if (streetLabelVisibility) {
			(streetSpec.layout as Record<string, unknown>).visibility =
				streetLabelVisibility;
			(alleySpec.layout as Record<string, unknown>).visibility =
				streetLabelVisibility;
		}
		specs.push(streetSpec, alleySpec);
	}
	return specs;
}

/** An empty collection: a source exists before its extract arrives. */
const emptyCollection: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};

type LocalContextState = {
	abort: AbortController;
	/** Assets already asked for, whether the answer arrived or not. */
	requested: Set<HueLocalContextAsset>;
};

const installed = new WeakMap<WemapMap, LocalContextState>();

export type LocalContextPolicyMapTarget = {
	getLayer?(id: string): boolean;
	setLayoutProperty(layerId: string, name: string, value: unknown): void;
	setPaintProperty(layerId: string, name: string, value: unknown): void;
};

type LocalContextPolicyRecord = {
	policy: HueDisplayPolicyResult;
	labelsOn: boolean;
	surfaceFillsVisible: boolean;
	heritageTheme: boolean;
};

const policyByMap = new WeakMap<object, LocalContextPolicyRecord>();

/**
 * Applies the active Hue display policy to all local-context layers (and
 * remembers it for the map instance so late-loading local context layers never
 * pop back visible on VIETMAP, and cleanly restore on Local/WeMap).
 */
export function applyLocalContextDisplayPolicy(
	map: LocalContextPolicyMapTarget,
	policy: HueDisplayPolicyResult,
	options: {
		labelsOn?: boolean;
		surfaceFillsVisible?: boolean;
		heritageTheme?: boolean;
	} = {},
): void {
	const labelsOn = options.labelsOn ?? true;
	const heritageTheme = options.heritageTheme ?? false;
	const surfaceFillsVisible = policy.policyActive
		? false
		: (options.surfaceFillsVisible ?? policy.activeBasemap === "local");
	policyByMap.set(map, {
		policy,
		labelsOn,
		surfaceFillsVisible,
		heritageTheme,
	});

	const hasLayer = (id: string) =>
		typeof map.getLayer === "function" ? Boolean(map.getLayer(id)) : true;
	const setVis = (id: string, visible: boolean) => {
		if (hasLayer(id)) {
			map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
		}
	};
	const setPaint = (id: string, prop: string, value: unknown) => {
		if (hasLayer(id)) map.setPaintProperty(id, prop, value);
	};

	const mode = policy.effectiveStyle;
	const paint = hueLocalContextPaint(mode, heritageTheme);

	for (const id of [
		hueLocalContextLayerIds.water,
		hueLocalContextLayerIds.waterway,
		hueLocalContextLayerIds.building,
	]) {
		setVis(id, surfaceFillsVisible);
	}
	setVis(hueLocalContextLayerIds.waterLabel, surfaceFillsVisible && labelsOn);
	setVis(hueLocalContextLayerIds.buildingExtrusion, mode === "3d");

	if (policy.policyActive) {
		const showRoadsLabels = policy.showInternalRoadLabels;
		setVis(hueLocalContextLayerIds.streetLabel, showRoadsLabels);
		setVis(hueLocalContextLayerIds.alleyLabel, showRoadsLabels);
		const isDark = mode === "dark";
		const ink = heritageTheme
			? hueCoDoPalette.ink
			: isDark
				? hueAtlasInkPalette.ink
				: hueHuongGiangPalette.ink;
		const halo = heritageTheme
			? hueCoDoPalette.paper
			: isDark
				? hueAtlasInkPalette.paper
				: hueHuongGiangPalette.paper;
		for (const id of [
			hueLocalContextLayerIds.streetLabel,
			hueLocalContextLayerIds.alleyLabel,
		]) {
			setPaint(id, "text-color", ink);
			setPaint(id, "text-halo-color", halo);
			setPaint(id, "text-halo-width", 1.2);
		}
	} else {
		const showRoadsLabels = policy.effectiveVisible.roads && labelsOn;
		setVis(hueLocalContextLayerIds.streetLabel, showRoadsLabels);
		setVis(hueLocalContextLayerIds.alleyLabel, showRoadsLabels);
		setPaint(hueLocalContextLayerIds.streetLabel, "text-color", paint.street);
		setPaint(
			hueLocalContextLayerIds.streetLabel,
			"text-halo-color",
			paint.streetHalo,
		);
		setPaint(hueLocalContextLayerIds.streetLabel, "text-halo-width", 2);
		setPaint(hueLocalContextLayerIds.alleyLabel, "text-color", paint.alley);
		setPaint(
			hueLocalContextLayerIds.alleyLabel,
			"text-halo-color",
			paint.alleyHalo,
		);
		setPaint(hueLocalContextLayerIds.alleyLabel, "text-halo-width", 2);
	}
}

/** The id of the first candidate layer that exists, so an insert can anchor to it. */
function hueLocalContextAnchor(
	map: WemapMap,
	candidates: readonly string[],
): string | undefined {
	for (const id of candidates) if (map.getLayer(id)) return id;
	return undefined;
}

/** The bottom-most drawn layer, so local water still sits under the basemap. */
function hueLocalContextBottomAnchor(map: WemapMap): string | undefined {
	const style = map.getStyle() as { layers?: { id: string }[] } | undefined;
	for (const layer of style?.layers ?? [])
		if (layer.id !== "hue-background") return layer.id;
	return undefined;
}

function hueLocalContextAdd(
	map: WemapMap,
	spec: Record<string, unknown>,
	before: string | undefined,
) {
	// SAFETY: these specs are the documented style schema; the SDK keeps its
	// layer types private inside its bundled declaration file.
	map.addLayer(spec as never, before as never);
}

/** Every extract is served from this origin; a URL outside it is never fetched. */
export const hueLocalContextAssetPrefix = "/hue/local/";

/** Reads one extract once per map, then hands it to its own source. */
function hueLocalContextLoad(
	map: WemapMap,
	state: LocalContextState,
	key: HueLocalContextAsset,
) {
	const { signal } = state.abort;
	if (signal.aborted || state.requested.has(key)) return;
	state.requested.add(key);
	if (typeof fetch !== "function") return;

	const sourceId = hueLocalContextSourceIds[key];
	globalThis.setTimeout(() => {
		if (signal.aborted) return;
		const request =
			key === "water"
				? fetch("/hue/local/water.geojson", { signal })
				: fetch("/hue/local/buildings.geojson", { signal });
		void request
			.then((response) => {
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				return response.json() as Promise<GeoJSON.FeatureCollection>;
			})
			.then((body) => {
				if (signal.aborted) return;
				if (body?.type !== "FeatureCollection" || !Array.isArray(body.features))
					throw new Error("not a FeatureCollection");
				const source = map.getSource(sourceId) as
					| { setData?: (data: GeoJSON.FeatureCollection) => void }
					| undefined;
				return source?.setData?.(body);
			})
			.catch(() => {
				// Optional detail must not block the analytical layers.
			});
	});
}

function hueLocalContextMaybeLoad(map: WemapMap, state: LocalContextState) {
	const zoom = map.getZoom();
	for (const key of Object.keys(
		hueLocalContextAssets,
	) as HueLocalContextAsset[])
		if (zoom >= hueLocalContextAssets[key].minzoom)
			hueLocalContextLoad(map, state, key);
}

function hueLocalContextApply(
	map: WemapMap,
	mode: HueMapMode,
	heritageTheme = false,
) {
	const paint = hueLocalContextPaint(mode, heritageTheme);
	// The SDK's own paint-property union, so a renamed key fails the typecheck.
	type PaintKey = Parameters<WemapMap["setPaintProperty"]>[1];
	const set = (id: string, property: PaintKey, value: unknown) => {
		if (map.getLayer(id)) map.setPaintProperty(id, property, value as never);
	};
	set(hueLocalContextLayerIds.water, "fill-color", paint.water);
	set(hueLocalContextLayerIds.waterway, "line-color", paint.waterway);
	set(hueLocalContextLayerIds.building, "fill-color", paint.building);
	set(
		hueLocalContextLayerIds.building,
		"fill-outline-color",
		paint.buildingEdge,
	);
	set(hueLocalContextLayerIds.buildingExtrusion, "fill-extrusion-color", [
		"interpolate",
		["linear"],
		["zoom"],
		15,
		paint.buildingEdge,
		18,
		paint.building,
	]);
	set(
		hueLocalContextLayerIds.waterLabel,
		"text-color",
		heritageTheme
			? hueCoDoPalette.waterLabel
			: mode === "dark"
				? hueAtlasInkPalette.river
				: hueHuongGiangPalette.waterLabel,
	);
	set(
		hueLocalContextLayerIds.waterLabel,
		"text-halo-color",
		heritageTheme ? hueCoDoPalette.paper : paint.water,
	);
	set(hueLocalContextLayerIds.streetLabel, "text-color", paint.street);
	set(hueLocalContextLayerIds.streetLabel, "text-halo-color", paint.streetHalo);
	set(hueLocalContextLayerIds.alleyLabel, "text-color", paint.alley);
	set(hueLocalContextLayerIds.alleyLabel, "text-halo-color", paint.alleyHalo);
	if (map.getLayer(hueLocalContextLayerIds.buildingExtrusion))
		map.setLayoutProperty(
			hueLocalContextLayerIds.buildingExtrusion,
			"visibility",
			mode === "3d" ? "visible" : "none",
		);
}

/** The geometry layers, i.e. everything the names do not need. */
const hueLocalContextGeometryLayers = new Set<string>([
	hueLocalContextLayerIds.waterLabel,
	hueLocalContextLayerIds.water,
	hueLocalContextLayerIds.waterway,
	hueLocalContextLayerIds.building,
	hueLocalContextLayerIds.buildingExtrusion,
]);

/**
 * Adds (once) and repaints (every call) the local context on a drawn map.
 *
 * Idempotent per map: the first call creates two sources and seven layers, a later
 * call — a mode switch, a re-render — only repaints. Call it after the study
 * layers are installed, so the anchors find them, and again whenever the mode
 * changes. `geometry: false` installs the street and alley names alone: a WeMap
 * basemap already draws its own water and blocks, so it needs no fill and no
 * extract, only the geography its dropped symbol layers cannot name.
 */
export function installLocalContext(
	map: WemapMap,
	mode: HueMapMode,
	{
		geometry = true,
		displayPolicy,
		labelsOn,
		surfaceFillsVisible,
		heritageTheme = false,
	}: {
		geometry?: boolean;
		displayPolicy?: HueDisplayPolicyResult | null;
		labelsOn?: boolean;
		surfaceFillsVisible?: boolean;
		heritageTheme?: boolean;
	} = {},
): void {
	const recorded = policyByMap.get(map);
	const activePolicy =
		displayPolicy !== undefined ? displayPolicy : (recorded?.policy ?? null);
	const effectiveLabelsOn = labelsOn ?? recorded?.labelsOn ?? true;
	const effectiveSurfaceFills =
		surfaceFillsVisible ?? recorded?.surfaceFillsVisible;
	const existing = installed.get(map);
	// A style reload drops every layer; the sentinel turns the next call back into
	// an install instead of a repaint of nothing.
	if (existing && map.getLayer(hueLocalContextLayerIds.water)) {
		hueLocalContextApply(map, mode, heritageTheme);
		if (activePolicy) {
			// SAFETY: the SDK map exposes the three paint/layout mutators this
			// structural policy target names.
			applyLocalContextDisplayPolicy(
				map as unknown as LocalContextPolicyMapTarget,
				activePolicy,
				{
					labelsOn: effectiveLabelsOn,
					surfaceFillsVisible: effectiveSurfaceFills,
					heritageTheme,
				},
			);
		}
		hueLocalContextMaybeLoad(map, existing);
		return;
	}
	existing?.abort.abort();
	const state: LocalContextState = {
		abort: new AbortController(),
		requested: new Set(),
	};
	map.on("remove", () => state.abort.abort());
	installed.set(map, state);

	for (const id of Object.values(hueLocalContextSourceIds)) {
		if (!geometry || map.getSource(id)) continue;
		// SAFETY: a GeoJSON source is exactly what the SDK's addSource takes.
		map.addSource(
			id as never,
			{
				type: "geojson",
				data: emptyCollection,
			} as never,
		);
	}

	const geometryAnchor =
		hueLocalContextAnchor(map, hueLocalContextAnchors.geometry) ??
		hueLocalContextBottomAnchor(map);
	const labelAnchor =
		hueLocalContextAnchor(map, hueLocalContextAnchors.labels) ?? undefined;
	const roadsSource = map.getSource("hue-roads") ? "hue-roads" : undefined;
	const specs = hueLocalContextLayers(mode, {
		roadsSource,
		displayPolicy: activePolicy,
		surfaceFillsVisible: effectiveSurfaceFills,
		heritageTheme,
	}).filter(
		(spec) => geometry || !hueLocalContextGeometryLayers.has(spec.id as string),
	);
	for (const spec of specs) {
		if (map.getLayer(spec.id as string)) continue;
		const isLabel = spec.type === "symbol";
		hueLocalContextAdd(map, spec, isLabel ? labelAnchor : geometryAnchor);
	}

	hueLocalContextApply(map, mode, heritageTheme);
	if (activePolicy) {
		// SAFETY: the SDK map exposes the three paint/layout mutators this
		// structural policy target names.
		applyLocalContextDisplayPolicy(
			map as unknown as LocalContextPolicyMapTarget,
			activePolicy,
			{
				labelsOn: effectiveLabelsOn,
				surfaceFillsVisible: effectiveSurfaceFills,
				heritageTheme,
			},
		);
	}
	if (!geometry) return;
	hueLocalContextMaybeLoad(map, state);
	// A camera change is the only thing that can make a deferred extract due.
	map.on("moveend", () => hueLocalContextMaybeLoad(map, state));
}
