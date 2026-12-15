"use client";

import type { BBox, Feature, FeatureCollection, Geometry } from "geojson";
import { loadHueBasemap } from "./hue-basemap";
import {
	type Basemap,
	bands,
	colors,
	type Data,
	type Dataset,
	type Layer,
	type Selection,
} from "./model";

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
const emptyCollection: FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};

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
export function wemapFillColorExpression(): WemapExpression {
	return ["coalesce", ["get", "fillColor"], wemapPopulationExpression()];
}

/** Clamps the optional opacity prop; a missing or non-finite value is ignored. */
export function wemapFillOpacity(value?: number): number {
	if (typeof value !== "number" || !Number.isFinite(value))
		return wemapDefaultFillOpacity;
	return Math.min(1, Math.max(0, value));
}

/** First zoom at which each dataset is worth naming. */
export const wemapLabelZoom = {
	wards: 8,
	points: 13,
	streets: 15,
} as const;

/** Inline style: light solid background and nothing that leaves the page. */
export function wemapStyle(): Record<string, unknown> {
	return {
		version: 8,
		// SDK validation requires a template even when localFontFamily draws every glyph.
		glyphs: "/hue/fonts/{fontstack}/{range}.pbf",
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

export function wemapSourceIds(): Record<Dataset | "selection", string> {
	return {
		city: "hue-city",
		wards: "hue-wards",
		roads: "hue-roads",
		pois: "hue-pois",
		companies: "hue-companies",
		selection: selectionSource,
	};
}

function widthByZoom(
	zoomStops: [number, number][],
	kindScale: number,
): WemapExpression {
	const expression: unknown[] = ["interpolate", ["linear"], ["zoom"]];
	for (const [zoom, width] of zoomStops)
		expression.push(zoom, width * kindScale);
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

function pointNameFilter(excludeId = ""): Parameters<WemapMap["setFilter"]>[1] {
	return ["all", ["!=", ["get", "name"], ""], ["!=", ["get", "id"], excludeId]];
}

function pointName(dataset: "pois" | "companies", source: string) {
	const company = dataset === "companies";
	return {
		id: `hue-${dataset}-name`,
		type: "symbol",
		source,
		minzoom: company ? 0 : wemapLabelZoom.points,
		filter: pointNameFilter(),
		layout: {
			"text-field": ["get", "name"],
			"text-font": ["Arial Bold"],
			"text-size": company ? 14 : 13,
			"text-max-width": 12,
			"text-variable-anchor": ["top", "bottom", "left", "right"],
			"text-radial-offset": 0.85,
			"text-padding": 4,
		},
		paint: {
			"text-color": company ? "#571276" : "#103663",
			"text-halo-color": "#fff",
			"text-halo-width": 2,
		},
	};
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
			"text-color": "#0f2f45",
			"text-halo-color": "#ffffff",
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
			"text-color": "#5a3a1c",
			"text-halo-color": "#ffffff",
			"text-halo-width": 1.6,
		},
	};
}

/**
 * Layer stack in draw order. Roads open up by zoom and alleys only appear once
 * the street grid is legible, so a small map does not become a moiré of lanes.
 */
export function wemapLayers(): Record<string, unknown>[] {
	const sources = wemapSourceIds();
	return [
		{
			id: "hue-wards-fill",
			type: "fill",
			source: sources.wards,
			paint: {
				"fill-color": wemapFillColorExpression(),
				"fill-opacity": wemapDefaultFillOpacity,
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
			lineWidth: widthByZoom(
				[
					[9, 0.5],
					[14, 1.4],
				],
				1,
			),
			opacity: 0.7,
		}),
		wardLabel(sources.wards),
		lineLayer("hue-roads-thoroughfare", sources.roads, {
			filter: ["in", ["get", "kind"], ["literal", thoroughfares]],
			lineColor: colors.roads,
			lineWidth: widthByZoom(
				[
					[8, 0.8],
					[12, 1.8],
					[16, 4],
				],
				1.4,
			),
			opacity: 0.95,
		}),
		lineLayer("hue-roads-street", sources.roads, {
			minzoom: 12,
			filter: ["!", ["in", ["get", "kind"], ["literal", thoroughfares]]],
			lineColor: colors.roads,
			lineWidth: widthByZoom(
				[
					[12, 0.5],
					[16, 1.8],
				],
				1,
			),
			opacity: 0.65,
		}),
		lineLayer("hue-roads-alley", sources.roads, {
			minzoom: 14,
			filter: ["==", ["get", "alley"], true],
			lineColor: colors.alley,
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
		{
			id: "hue-pois-dot",
			type: "circle",
			source: sources.pois,
			paint: {
				"circle-color": colors.pois,
				"circle-radius": [
					"interpolate",
					["linear"],
					["zoom"],
					8,
					1,
					12,
					3,
					16,
					6,
				],
				"circle-stroke-color": "#ffffff",
				"circle-stroke-width": 1,
			},
		},
		{
			id: "hue-companies-dot",
			type: "circle",
			source: sources.companies,
			paint: {
				"circle-color": colors.companies,
				"circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 5, 16, 8],
				"circle-stroke-color": "#ffffff",
				"circle-stroke-width": 1,
			},
		},
		pointName("pois", sources.pois),
		pointName("companies", sources.companies),
		lineLayer("hue-selected-wards-line", sources.wards, {
			filter: wemapMultiSelectFilter([]),
			lineColor: wemapSelectionPaint,
			lineWidth: 2.5,
			opacity: 1,
		}),
		// Hover is a thin outline only, never the selection's heavy overlay.
		lineLayer("hue-hover-line", hoverSource, {
			lineColor: colors.wards,
			lineWidth: 1.5,
			opacity: 1,
		}),
		{
			id: "hue-selected-fill",
			type: "fill",
			source: selectionSource,
			paint: { "fill-color": wemapSelectionPaint, "fill-opacity": 0.28 },
		},
		lineLayer("hue-selected-line", selectionSource, {
			lineColor: wemapSelectionPaint,
			lineWidth: 3.5,
			opacity: 1,
		}),
		{
			id: "hue-selected-point",
			type: "circle",
			source: selectionSource,
			paint: {
				"circle-color": wemapSelectionPaint,
				"circle-radius": 9,
				"circle-opacity": 0.5,
				"circle-stroke-color": wemapSelectionPaint,
				"circle-stroke-width": 2,
			},
		},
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
		"hue-companies-dot": "companies",
		"hue-pois-dot": "pois",
		"hue-pois-name": "pois",
		"hue-companies-name": "companies",
	};
}

/**
 * A point or line under the cursor beats the ward it sits in, whatever order
 * the renderer reports: clicking a POI inside a ward selects the POI.
 */
export function wemapPickHit(layerIds: (string | undefined)[]): string | null {
	const byLayer = wemapLayerDatasets();
	const specific = layerIds.find(
		(id) => id !== undefined && (byLayer[id] ?? "wards") !== "wards",
	);
	return specific ?? layerIds[0] ?? null;
}

/**
 * Queryable layers for the layers that are currently on: the SDK still returns
 * features of a hidden layer, so the switcher is applied before querying.
 */
export function wemapHitLayers(visible: Record<Layer, boolean>): string[] {
	const shown = wemapLayerVisibility(visible);
	return Object.keys(wemapLayerDatasets()).filter((id) => shown[id] === true);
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
			return feature?.properties?.alley === true ? 14 : 13;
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
): Record<string, boolean> {
	return {
		"hue-wards-fill": visible.population,
		"hue-wards-hit": visible.wards || visible.population,
		"hue-wards-line": visible.wards,
		"hue-wards-label": visible.wards && labelsOn,
		"hue-city-line": visible.city,
		"hue-roads-thoroughfare": visible.roads,
		"hue-roads-street": visible.roads,
		"hue-roads-alley": visible.roads,
		"hue-roads-label": visible.roads && labelsOn,
		"hue-pois-dot": visible.pois,
		"hue-pois-name": visible.pois && labelsOn,
		"hue-companies-name": visible.companies && labelsOn,
		"hue-companies-dot": visible.companies,
		"hue-selected-wards-line": visible.wards,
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
export class WemapUnsupportedError extends Error {
	constructor() {
		super("This browser cannot draw WebGL maps");
		this.name = "WemapUnsupportedError";
	}
}

export type WemapHit = { dataset: Dataset; id: string };

export type WemapRenderer = {
	setData(data: Data): void;
	setVisible(visible: Record<Layer, boolean>): void;
	setLabels(labelsOn: boolean): void;
	setOpacity(opacity?: number): void;
	setSelectedCodes(codes?: string[]): void;
	setSelection(selection: Selection | null): void;
	/** Resolves once the basemap is drawn; rejects when it cannot be loaded. */
	setBasemap(kind: Basemap): Promise<void>;
	fitCity(): void;
	zoomBy(delta: number): void;
	resize(): void;
	dispose(): void;
};

const loadTimeoutMs = 10_000;

function waitForLoad(map: WemapMap): Promise<void> {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(
			() => reject(new Error("The map took too long to start")),
			loadTimeoutMs,
		);
		map.on("load", () => {
			clearTimeout(timer);
			resolve();
		});
	});
}

/**
 * Builds the imperatively driven map over local GeoJSON. The style is inline, so
 * the renderer never asks a tile or style server for anything.
 */
export async function createWemapRenderer(
	container: HTMLElement,
	options: {
		data: Data;
		visible: Record<Layer, boolean>;
		cancelled: () => boolean;
		onHit: (hit: WemapHit) => void;
		onHover?: (hit: WemapHit | null) => void;
		onBasemapError?: () => void;
	},
): Promise<WemapRenderer> {
	// SAFETY: the SDK's style/option types are structural overloads of the plain
	// literals below; the values themselves are checked by the SDK at runtime.
	const mapOptions = {
		container,
		style: wemapStyle(),
		localFontFamily: "Arial, sans-serif",
		center: wemapDefaultCenter,
		zoom: 10,
		attributionControl: false,
		dragRotate: false,
		pitchWithRotate: false,
		renderWorldCopies: false,
	} as unknown as WemapMapOptions;
	const sdk = await import("wemap-gl-js/esm");
	if (options.cancelled()) throw new Error("Map unmounted");
	let map: WemapMap;
	try {
		map = new sdk.Map(mapOptions);
	} catch {
		throw new WemapUnsupportedError();
	}
	try {
		await waitForLoad(map);
	} catch (error) {
		map.remove();
		throw error;
	}
	let current = options.data;
	let currentVisible = options.visible;
	let labelsOn = true;

	const sources = wemapSourceIds();
	// SAFETY: GeoJSON sources and the layer spec literals below match the SDK
	// schema; the SDK keeps its types private in the bundled d.ts.
	for (const dataset of datasets) {
		// SAFETY: a GeoJSON source is exactly what the SDK's addSource takes.
		map.addSource(sources[dataset], {
			type: "geojson",
			data: wemapDataCollection(options.data, dataset),
		} as unknown as WemapSourceSpec);
	}
	// SAFETY: same GeoJSON source shape, holding at most one selection feature.
	map.addSource(selectionSource, {
		type: "geojson",
		data: emptyCollection,
	} as unknown as WemapSourceSpec);
	// SAFETY: one hovered ward polygon, drawn as a thin outline.
	map.addSource(hoverSource, {
		type: "geojson",
		data: emptyCollection,
	} as unknown as WemapSourceSpec);
	for (const layer of wemapLayers()) {
		// SAFETY: each spec follows the documented layer schema; the SDK keeps the
		// matching types private inside its bundled declaration file.
		map.addLayer(layer as unknown as WemapLayerSpec);
	}

	const layerDatasets = wemapLayerDatasets();
	// Resolve a screen point to one feature, preferring a point or line over the
	// ward fill it sits on.
	const resolve = (x: number, y: number): WemapHit | null => {
		const queryable = wemapHitLayers(currentVisible);
		if (!queryable.length) return null;
		const hits = map.queryRenderedFeatures([x, y], { layers: queryable });
		const layerId = wemapPickHit(hits.map((hit) => hit.layer?.id));
		if (!layerId) return null;
		const feature = hits.find((hit) => hit.layer?.id === layerId);
		return {
			dataset: layerDatasets[layerId] ?? "wards",
			id: String(feature?.properties?.id ?? ""),
		};
	};
	map.on("click", (event: { point: { x: number; y: number } }) => {
		options.onHit(
			resolve(event.point.x, event.point.y) ?? { dataset: "wards", id: "" },
		);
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
		const wardLayers = wemapHitLayers(currentVisible).filter(
			(id) => layerDatasets[id] === "wards",
		);
		if (!wardLayers.length) return "";
		const [hit] = map.queryRenderedFeatures([x, y], { layers: wardLayers });
		return hit ? String(hit.properties?.id ?? "") : "";
	};
	let hovered = "";
	const clearHover = () => {
		if (!hovered) return;
		hovered = "";
		map.getCanvas().style.cursor = "";
		setHovered(null);
		options.onHover?.(null);
	};
	map.on("mousemove", (event: { point: { x: number; y: number } }) => {
		const id = wardAt(event.point.x, event.point.y);
		if (id === hovered) return;
		hovered = id;
		map.getCanvas().style.cursor = id ? "pointer" : "";
		setHovered(id ? wemapFindFeature(current, "wards", id) : null);
		options.onHover?.(id ? { dataset: "wards", id } : null);
	});
	map.on("mouseleave", clearHover);

	const applyVisible = (visible: Record<Layer, boolean>) => {
		for (const [id, shown] of Object.entries(
			wemapLayerVisibility(visible, labelsOn),
		)) {
			map.setLayoutProperty(id, "visibility", shown ? "visible" : "none");
		}
	};

	const popup = new sdk.Popup({
		closeButton: false,
		closeOnClick: false,
		focusAfterOpen: false,
		offset: 14,
		className: "hue-point-name",
		maxWidth: "min(15rem, 65vw)",
	});
	const applySelection = (selection: Selection | null) => {
		popup.remove();
		for (const dataset of ["pois", "companies"]) {
			const exclude =
				selection?.dataset === dataset ? selection.feature.properties?.id : "";
			map.setFilter(`hue-${dataset}-name`, pointNameFilter(exclude));
		}
		if (selection?.feature.geometry.type === "Point") {
			const { geometry, properties } = selection.feature;
			const [lng, lat] = geometry.coordinates;
			popup
				.setLngLat([lng, lat])
				.setText(properties?.name || "Địa điểm chưa có tên trên OSM")
				.addTo(map);
		}
		const source = map.getSource(selectionSource);
		if (!source) return;
		(source as { setData?: (data: FeatureCollection) => void }).setData?.(
			selection
				? {
						type: "FeatureCollection",
						features: [selection.feature],
					}
				: emptyCollection,
		);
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

	applyVisible(options.visible);
	fit(options.data);

	let disposed = false;
	let basemapLayers: string[] = [];
	let basemapSources: string[] = [];
	let basemapRequest = 0;
	let basemapAbort: AbortController | undefined;
	const clearBasemap = () => {
		for (const id of [...basemapLayers].reverse()) {
			if (map.getLayer(id)) map.removeLayer(id);
		}
		for (const id of basemapSources) {
			if (map.getSource(id)) map.removeSource(id);
		}
		basemapLayers = [];
		basemapSources = [];
	};
	map.on("error", (event) => {
		if (disposed || !basemapSources.length) return;
		const { sourceId, error } = event as {
			sourceId?: string;
			error?: { message?: string; name?: string; url?: string };
		};
		if (error?.name === "AbortError") return;
		if (
			!basemapSources.includes(sourceId ?? "") &&
			![error?.message, error?.url].some((value) =>
				value?.includes("/api/site-visit/wemap/"),
			)
		)
			return;
		clearBasemap();
		options.onBasemapError?.();
	});

	return {
		setData(data: Data) {
			if (disposed) return;
			const needsFit =
				!current.city && !current.wards && (data.city || data.wards);
			for (const dataset of datasets) {
				if (current[dataset] === data[dataset]) continue;
				const source = map.getSource(sources[dataset]) as
					| { setData?: (data: FeatureCollection) => void }
					| undefined;
				source?.setData?.(wemapDataCollection(data, dataset));
			}
			current = data;
			if (needsFit) fit(current);
		},
		setVisible(visible: Record<Layer, boolean>) {
			if (disposed) return;
			currentVisible = visible;
			applyVisible(visible);
		},
		setLabels(next: boolean) {
			if (disposed) return;
			labelsOn = next;
			applyVisible(currentVisible);
		},
		setOpacity(opacity?: number) {
			if (!disposed)
				map.setPaintProperty(
					"hue-wards-fill",
					"fill-opacity",
					wemapFillOpacity(opacity),
				);
		},
		setSelectedCodes(codes?: string[]) {
			if (disposed) return;
			map.setFilter(
				"hue-selected-wards-line",
				wemapMultiSelectFilter(codes ?? []),
			);
		},
		setSelection(selection: Selection | null) {
			if (disposed) return;
			applySelection(selection);
			// Clearing a selection leaves the camera where the user put it.
			if (!selection) return;
			const bounds = wemapBounds({
				type: "FeatureCollection",
				features: [selection.feature],
			});
			if (!bounds) return;
			map.fitBounds(
				wemapFitOptions(bounds, 48).bounds as never,
				{
					padding: 48,
					maxZoom: 16.5,
				} as never,
			);
			// A long alley fits below the zoom its own layer starts at.
			const minZoom = wemapMinVisibleZoom(selection.dataset, selection.feature);
			if (map.getZoom() < minZoom) map.jumpTo({ zoom: minZoom });
		},
		async setBasemap(kind: Basemap) {
			if (disposed) return;
			const request = ++basemapRequest;
			basemapAbort?.abort();
			clearBasemap();
			if (kind === "local") return;
			basemapAbort = new AbortController();
			const { sources: styleSources, layers } = await loadHueBasemap(
				basemapAbort.signal,
			).catch((error) => {
				if (disposed || request !== basemapRequest)
					return { sources: {}, layers: [] };
				throw error;
			});
			if (disposed || request !== basemapRequest) return;
			try {
				for (const [id, source] of Object.entries(styleSources)) {
					// SAFETY: the proxy's style loader hands back resolved vector sources, the
					// same shape the SDK's addSource takes; the SDK keeps its types private.
					map.addSource(id, source as unknown as WemapSourceSpec);
					basemapSources.push(id);
				}
				for (const layer of layers) {
					// SAFETY: geometry-only style layers from the same style document, so
					// their fields are exactly the SDK's layer schema.
					map.addLayer(layer as unknown as WemapLayerSpec, basemapAnchor);
					basemapLayers.push(layer.id);
				}
			} catch (error) {
				clearBasemap();
				throw error;
			}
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
			popup.remove();
			map.remove();
		},
	};
}
