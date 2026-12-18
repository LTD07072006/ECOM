/**
 * Imperial Huế Atlas / Cố đô Huế custom MapLibre GL style helper.
 *
 * Defines the cohesive imperial cartographic palette (warm parchment ground,
 * Hương River jade, citadel vermilion & royal gold accents), real published
 * landmark halo markers from `sights-data.ts`, and 3D extruded heritage ward
 * plinths + core building volumes from `/hue/local/buildings.geojson`.
 *
 * Zero external requests, zero `/hue/fonts/` requests, zero fabricated data.
 */
import type { StyleSpecification } from "maplibre-gl";
import {
	hueLocalContextFloorMetres,
	hueLocalContextLayerIds,
} from "../local-context";
import { sights } from "../sights-data";
import type { WemapMap } from "../wemap-map";

/* ---------------------------------------------------------------- palette */

export const IMPERIAL_HUE_PALETTE = {
	parchment: "#f6ecd6",
	parchmentDeep: "#ebdcba",
	riverJade: "#5ea49e",
	riverJadeDeep: "#3d7f79",
	citadelVermilion: "#9e2a2b",
	royalGold: "#b58938",
	royalGoldSoft: "#d8b467",
	imperialInk: "#3a251c",
	wardLine: "#9c7c4c",
	cityLine: "#7a2324",
	roadMain: "#8d5830",
	roadCasing: "#f4e6c8",
	roadAlley: "#9e2a2b",
	buildingFill: "#e4d2ad",
	buildingEdge: "#b8965d",
	buildingExtrusionBase: "#d8be8a",
	heritageWardExtrusion: "#b58938",
} as const;

export const IMPERIAL_3D_CAMERA = {
	pitch: 50,
	bearing: -16,
} as const;

export const IMPERIAL_2D_CAMERA = {
	pitch: 0,
	bearing: 0,
} as const;

/** Heritage core wards: Phú Xuân (Citadel), Kim Long, Thủy Xuân, Thuận Hóa. */
export const IMPERIAL_HERITAGE_WARD_CODES = [
	"19753",
	"19774",
	"19813",
	"19789",
] as const;

export const IMPERIAL_SOURCE_IDS = {
	landmarks: "hue-imperial-landmarks",
	buildings: "hue-imperial-buildings",
} as const;

export const IMPERIAL_LAYER_IDS = {
	heritageWardsExtrusion: "hue-imperial-wards-extrusion",
	buildingExtrusion: "hue-imperial-building-extrusion",
	landmarkHalo: "hue-imperial-landmark-halo",
	landmarkCore: "hue-imperial-landmark-core",
} as const;

export const IMPERIAL_BUILDINGS_ASSET_URL = "/hue/local/buildings.geojson";

/* ----------------------------------------------------------- pure builders */

/**
 * Minimal standalone MapLibre v8 base style in the Imperial Huế parchment tone.
 * Declares no `glyphs` URL so MapLibre never requests `/hue/fonts/`.
 */
export function createImperialBaseStyle(): StyleSpecification {
	return {
		version: 8,
		sources: {},
		layers: [
			{
				id: "hue-background",
				type: "background",
				paint: { "background-color": IMPERIAL_HUE_PALETTE.parchment },
			},
		],
	};
}

/**
 * GeoJSON FeatureCollection of real published Huế heritage sights from
 * `sights-data.ts`. Coordinates are never invented.
 */
export function buildImperialLandmarksCollection(): GeoJSON.FeatureCollection<GeoJSON.Point> {
	return {
		type: "FeatureCollection",
		features: sights.map((sight) => ({
			type: "Feature",
			properties: {
				id: sight.id,
				nameVi: sight.name.vi,
				nameEn: sight.name.en,
				kind: sight.kind,
				ward: sight.ward,
				inPois: sight.anchor.inPois,
			},
			geometry: {
				type: "Point",
				coordinates: [sight.lon, sight.lat],
			},
		})),
	};
}

/**
 * 3D building extrusion layer over `/hue/local/buildings.geojson`.
 * Only footprints with a measured `levels > 0` or `height > 0` tag are
 * extruded in 3D (`levels * 3.2 m` or measured `height`), preserving the
 * academic honesty invariant: unmeasured footprints remain flat 2D polygons
 * and are never given a fabricated height.
 */
export function imperialBuildingExtrusionLayer(
	sourceId: string = IMPERIAL_SOURCE_IDS.buildings,
	visible = true,
): Record<string, unknown> {
	return {
		id: IMPERIAL_LAYER_IDS.buildingExtrusion,
		type: "fill-extrusion",
		source: sourceId,
		minzoom: 13,
		filter: [
			"any",
			[">", ["coalesce", ["to-number", ["get", "levels"], 0], 0], 0],
			[">", ["coalesce", ["to-number", ["get", "height"], 0], 0], 0],
		],
		layout: { visibility: visible ? "visible" : "none" },
		paint: {
			"fill-extrusion-color": [
				"interpolate",
				["linear"],
				["coalesce", ["to-number", ["get", "levels"], 1], 1],
				1,
				IMPERIAL_HUE_PALETTE.buildingExtrusionBase,
				4,
				IMPERIAL_HUE_PALETTE.royalGold,
				8,
				IMPERIAL_HUE_PALETTE.citadelVermilion,
			],
			"fill-extrusion-height": [
				"case",
				[">", ["coalesce", ["to-number", ["get", "height"], 0], 0], 0],
				["to-number", ["get", "height"], 0],
				[
					"*",
					["coalesce", ["to-number", ["get", "levels"], 0], 0],
					hueLocalContextFloorMetres,
				],
			],
			"fill-extrusion-base": 0,
			"fill-extrusion-opacity": 0.86,
		},
	};
}

/**
 * Subtle 3D relief highlighting the Imperial Citadel ward (`19753`, vermilion)
 * and surrounding heritage wards (`19774`, `19813`, `19789`, royal gold) when
 * 3D mode is active.
 */
export function imperialHeritageWardExtrusionLayer(
	sourceId = "hue-wards",
	visible = true,
): Record<string, unknown> {
	return {
		id: IMPERIAL_LAYER_IDS.heritageWardsExtrusion,
		type: "fill-extrusion",
		source: sourceId,
		minzoom: 8,
		maxzoom: 14.5,
		filter: [
			"in",
			["coalesce", ["get", "code"], ["get", "id"]],
			["literal", [...IMPERIAL_HERITAGE_WARD_CODES]],
		],
		layout: { visibility: visible ? "visible" : "none" },
		paint: {
			"fill-extrusion-color": [
				"case",
				["==", ["coalesce", ["get", "code"], ["get", "id"]], "19753"],
				IMPERIAL_HUE_PALETTE.citadelVermilion,
				IMPERIAL_HUE_PALETTE.heritageWardExtrusion,
			],
			"fill-extrusion-height": [
				"interpolate",
				["linear"],
				["zoom"],
				8,
				210,
				12,
				75,
				14.5,
				14,
			],
			"fill-extrusion-base": 0,
			"fill-extrusion-opacity": 0.24,
		},
	};
}

/**
 * Royal gold halo + vermilion core markers for the published Huế heritage
 * landmarks.
 */
export function imperialLandmarkHaloLayers(
	sourceId: string = IMPERIAL_SOURCE_IDS.landmarks,
): Record<string, unknown>[] {
	return [
		{
			id: IMPERIAL_LAYER_IDS.landmarkHalo,
			type: "circle",
			source: sourceId,
			minzoom: 8,
			paint: {
				"circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 8, 15, 15],
				"circle-color": IMPERIAL_HUE_PALETTE.royalGold,
				"circle-opacity": 0.28,
				"circle-stroke-color": IMPERIAL_HUE_PALETTE.citadelVermilion,
				"circle-stroke-width": 1.4,
				"circle-stroke-opacity": 0.85,
			},
		},
		{
			id: IMPERIAL_LAYER_IDS.landmarkCore,
			type: "circle",
			source: sourceId,
			minzoom: 8,
			paint: {
				"circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 3.5, 15, 6],
				"circle-color": IMPERIAL_HUE_PALETTE.citadelVermilion,
				"circle-stroke-color": IMPERIAL_HUE_PALETTE.parchment,
				"circle-stroke-width": 1.6,
			},
		},
	];
}

/* ----------------------------------------------------- live maplibre apply */

const EMPTY_COLLECTION: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};

let cachedBuildings: GeoJSON.FeatureCollection | null = null;
const buildingsLoadedForMap = new WeakSet<WemapMap>();

function firstExistingLayer(
	map: WemapMap,
	candidates: readonly string[],
): string | undefined {
	for (const id of candidates) {
		if (map.getLayer(id)) return id;
	}
	return undefined;
}

function setPaintSafe(
	map: WemapMap,
	layerId: string,
	property: Parameters<WemapMap["setPaintProperty"]>[1],
	value: unknown,
) {
	try {
		if (map.getLayer(layerId)) {
			map.setPaintProperty(layerId, property, value as never);
		}
	} catch {
		// Layer or map unavailable.
	}
}

function setVisibilitySafe(map: WemapMap, layerId: string, visible: boolean) {
	try {
		if (map.getLayer(layerId)) {
			map.setLayoutProperty(
				layerId,
				"visibility",
				visible ? "visible" : "none",
			);
		}
	} catch {
		// Layer or map unavailable.
	}
}

export type ApplyImperialStyleOptions = {
	is3d: boolean;
	moveCamera?: boolean;
};

/**
 * Applies the Imperial Huế custom palette, landmark halo markers, and 3D
 * heritage/building extrusion layers to a live MapLibre GL instance.
 *
 * Idempotent: safe to call repeatedly on mode toggles. Returns a cleanup
 * callback that aborts any in-flight local `buildings.geojson` fetch.
 */
export function applyImperialHueStyle(
	map: WemapMap,
	options: ApplyImperialStyleOptions,
): () => void {
	const abort = new AbortController();

	// 1. Imperial parchment ground, Hương River jade & warm gold/vermilion ink.
	setPaintSafe(
		map,
		"hue-background",
		"background-color",
		IMPERIAL_HUE_PALETTE.parchment,
	);
	setPaintSafe(
		map,
		hueLocalContextLayerIds.water,
		"fill-color",
		IMPERIAL_HUE_PALETTE.riverJade,
	);
	setPaintSafe(
		map,
		hueLocalContextLayerIds.waterway,
		"line-color",
		IMPERIAL_HUE_PALETTE.riverJadeDeep,
	);
	setPaintSafe(
		map,
		hueLocalContextLayerIds.waterLabel,
		"text-color",
		"#265955",
	);
	setPaintSafe(
		map,
		hueLocalContextLayerIds.waterLabel,
		"text-halo-color",
		IMPERIAL_HUE_PALETTE.parchment,
	);
	setPaintSafe(
		map,
		hueLocalContextLayerIds.building,
		"fill-color",
		IMPERIAL_HUE_PALETTE.buildingFill,
	);
	setPaintSafe(
		map,
		hueLocalContextLayerIds.building,
		"fill-outline-color",
		IMPERIAL_HUE_PALETTE.buildingEdge,
	);
	setPaintSafe(
		map,
		"hue-wards-line",
		"line-color",
		IMPERIAL_HUE_PALETTE.wardLine,
	);
	setPaintSafe(
		map,
		"hue-city-line",
		"line-color",
		IMPERIAL_HUE_PALETTE.cityLine,
	);
	setPaintSafe(
		map,
		"hue-wards-label",
		"text-color",
		IMPERIAL_HUE_PALETTE.imperialInk,
	);
	setPaintSafe(
		map,
		"hue-wards-label",
		"text-halo-color",
		IMPERIAL_HUE_PALETTE.parchment,
	);
	setPaintSafe(
		map,
		"hue-roads-thoroughfare",
		"line-color",
		IMPERIAL_HUE_PALETTE.roadMain,
	);
	setPaintSafe(
		map,
		"hue-roads-street",
		"line-color",
		IMPERIAL_HUE_PALETTE.roadMain,
	);
	setPaintSafe(
		map,
		"hue-roads-casing",
		"line-color",
		IMPERIAL_HUE_PALETTE.roadCasing,
	);
	setPaintSafe(
		map,
		"hue-roads-alley",
		"line-color",
		IMPERIAL_HUE_PALETTE.roadAlley,
	);

	// 2. Landmark halo markers (published sights).
	try {
		if (!map.getSource(IMPERIAL_SOURCE_IDS.landmarks)) {
			map.addSource(IMPERIAL_SOURCE_IDS.landmarks, {
				type: "geojson",
				data: buildImperialLandmarksCollection(),
			} as never);
		}
		const pinAnchor = firstExistingLayer(map, [
			"hue-pois-featured-pin",
			"hue-pois-pin",
			"hue-pois-cluster",
		]);
		for (const layer of imperialLandmarkHaloLayers()) {
			const id = String(layer.id);
			if (!map.getLayer(id)) {
				map.addLayer(layer as never, pinAnchor as never);
			}
		}
	} catch {
		// Ignore disposed map.
	}

	// 3. 3D heritage ward relief & building extrusion layers.
	try {
		const extrusionAnchor = firstExistingLayer(map, [
			"hue-roads-casing",
			"hue-roads-thoroughfare",
			IMPERIAL_LAYER_IDS.landmarkHalo,
			"hue-pois-pin",
		]);
		if (
			map.getSource("hue-wards") &&
			!map.getLayer(IMPERIAL_LAYER_IDS.heritageWardsExtrusion)
		) {
			map.addLayer(
				imperialHeritageWardExtrusionLayer("hue-wards", options.is3d) as never,
				extrusionAnchor as never,
			);
		}
		if (!map.getSource(IMPERIAL_SOURCE_IDS.buildings)) {
			map.addSource(IMPERIAL_SOURCE_IDS.buildings, {
				type: "geojson",
				data: cachedBuildings ?? EMPTY_COLLECTION,
			} as never);
			if (cachedBuildings) buildingsLoadedForMap.add(map);
		}
		if (!map.getLayer(IMPERIAL_LAYER_IDS.buildingExtrusion)) {
			map.addLayer(
				imperialBuildingExtrusionLayer(
					IMPERIAL_SOURCE_IDS.buildings,
					options.is3d,
				) as never,
				extrusionAnchor as never,
			);
		}
	} catch {
		// Ignore disposed map.
	}

	setVisibilitySafe(
		map,
		IMPERIAL_LAYER_IDS.heritageWardsExtrusion,
		options.is3d,
	);
	setVisibilitySafe(map, IMPERIAL_LAYER_IDS.buildingExtrusion, options.is3d);
	// Hide generic population ward towers in Imperial 3D view so the citadel
	// vermilion & royal gold heritage volumes read cleanly.
	if (options.is3d) {
		setVisibilitySafe(map, "hue-wards-extrusion", false);
		setVisibilitySafe(map, hueLocalContextLayerIds.buildingExtrusion, false);
	}

	// 4. Lazily load same-origin `/hue/local/buildings.geojson` once when 3D is active.
	if (
		options.is3d &&
		!buildingsLoadedForMap.has(map) &&
		typeof fetch === "function"
	) {
		if (cachedBuildings) {
			try {
				const source = map.getSource(IMPERIAL_SOURCE_IDS.buildings) as
					| { setData?: (data: GeoJSON.FeatureCollection) => void }
					| undefined;
				source?.setData?.(cachedBuildings);
				buildingsLoadedForMap.add(map);
			} catch {
				// Ignore disposed map.
			}
		} else {
			buildingsLoadedForMap.add(map);
			void fetch(IMPERIAL_BUILDINGS_ASSET_URL, { signal: abort.signal })
				.then((response) => {
					if (!response.ok) throw new Error(`HTTP ${response.status}`);
					return response.json() as Promise<GeoJSON.FeatureCollection>;
				})
				.then((collection) => {
					if (abort.signal.aborted) {
						buildingsLoadedForMap.delete(map);
						return;
					}
					if (
						collection?.type !== "FeatureCollection" ||
						!Array.isArray(collection.features)
					) {
						buildingsLoadedForMap.delete(map);
						return;
					}
					cachedBuildings = collection;
					const source = map.getSource(IMPERIAL_SOURCE_IDS.buildings) as
						| { setData?: (data: GeoJSON.FeatureCollection) => void }
						| undefined;
					source?.setData?.(collection);
				})
				.catch(() => {
					buildingsLoadedForMap.delete(map);
					// Optional local building detail never blocks the heritage map.
				});
		}
	}

	// 5. Camera pitch/bearing for 2D / 3D Imperial view.
	if (options.moveCamera !== false) {
		try {
			const target = options.is3d ? IMPERIAL_3D_CAMERA : IMPERIAL_2D_CAMERA;
			map.easeTo({
				pitch: target.pitch,
				bearing: target.bearing,
				duration: 420,
			} as never);
		} catch {
			// Ignore disposed map.
		}
	}

	return () => {
		abort.abort();
	};
}
