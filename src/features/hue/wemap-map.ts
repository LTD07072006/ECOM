"use client";

import type { BBox, Feature, FeatureCollection, Geometry } from "geojson";
import { loadHueBasemap } from "./hue-basemap";
import { marketCategories } from "./market-categories";
import {
	type Basemap,
	bands,
	colors,
	type Data,
	type Dataset,
	type Layer,
	type PointMode,
	type Selection,
} from "./model";
import {
	alleyZoom,
	groupRoutes,
	type RoadRoute,
	routeOf,
	streetZoom,
} from "./roads";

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
	/** Company names are a near-in detail, never a label over the whole city. */
	companies: 14,
	streets: 15,
} as const;

/**
 * The 968 purple sites cover the city, so their rings start one step before
 * their names: at the overview they would hide every POI dot and label.
 */
export const wemapCompanyPinZoom = 13;

/**
 * One screen size for every POI pin, at every zoom. A fixed pixel radius keeps a
 * category a readable shape instead of a blob that grows with the camera.
 */
export const wemapPinRadius = 5;

/** Companies stay a small ring so a POI dot at the same place stays visible. */
export const wemapCompanyPinRadius = 6;

export const wemapCompanyPinStroke = 2;

/**
 * POI fill by market category, from the explicit kind lists in
 * `market-categories.ts` so the dots cannot drift from the legend beside them.
 * A kind outside the four categories keeps the neutral POI dot.
 */
export function wemapCategoryColorExpression(): WemapExpression {
	const expression: unknown[] = ["match", ["get", "kind"]];
	for (const category of marketCategories)
		for (const kind of category.kinds) expression.push(kind, category.color);
	expression.push(colors.pois);
	return expression;
}

/** Pixels within which the SDK folds points into one counted cluster. */
export const wemapClusterRadius = 48;
/** The SDK stops clustering at the zoom that names points, so nothing hides. */
export const wemapClusterMaxZoom = wemapLabelZoom.points;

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

export function wemapSourceIds(): Record<
	Dataset | "selection" | "poisCluster",
	string
> {
	return {
		city: "hue-city",
		wards: "hue-wards",
		roads: "hue-roads",
		pois: "hue-pois",
		companies: "hue-companies",
		poisCluster: "hue-pois-cluster",
		selection: selectionSource,
	};
}

/**
 * The SDK clusters the collection the filters already produced, so a cluster's
 * count and the dots beside it add up to the same filtered total. No coordinate
 * is moved or invented: overlapping facilities stay where the source put them.
 */
export function wemapClusterSpec(
	collection: FeatureCollection,
): Record<string, unknown> {
	return {
		type: "geojson",
		data: collection,
		cluster: true,
		clusterRadius: wemapClusterRadius,
		clusterMaxZoom: wemapClusterMaxZoom,
		clusterMinPoints: 2,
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

function pointNameFilter(
	excludeId = "",
	clustered = false,
): Parameters<WemapMap["setFilter"]>[1] {
	const named = [
		"all",
		["!=", ["get", "name"], ""],
		["!=", ["get", "id"], excludeId],
	];
	// A counted cluster carries no name, so leaves are the only named rows.
	const filter = clustered
		? ["all", ["!", ["has", "point_count"]], named]
		: named;
	// SAFETY: setFilter takes a style expression; its type is the SDK's private
	// expression union, while this is the same literal shape built above.
	return filter as unknown as Parameters<WemapMap["setFilter"]>[1];
}

function pointName(
	dataset: "pois" | "companies",
	source: string,
	options: { id?: string; clustered?: boolean } = {},
) {
	// Companies get their name from the overview zoom: the pin is the evidence.
	const company = dataset === "companies";
	return {
		id: options.id ?? `hue-${dataset}-name`,
		type: "symbol",
		source,
		minzoom: company ? wemapLabelZoom.companies : wemapLabelZoom.points,
		filter: pointNameFilter("", options.clustered === true),
		layout: {
			"text-field": ["get", "name"],
			"text-font": ["Arial Bold"],
			"text-size": company
				? ["interpolate", ["linear"], ["zoom"], 8, 12, 13, 15]
				: 13,
			"text-max-width": 12,
			"text-allow-overlap": false,
			"text-variable-anchor": ["top", "bottom", "left", "right"],
			"text-radial-offset": company ? 1.1 : 0.85,
			"text-padding": company ? 10 : 4,
		},
		paint: {
			"text-color": company ? "#571276" : "#103663",
			"text-halo-color": "#fff",
			"text-halo-width": 2,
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
			minzoom: streetZoom,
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
			minzoom: alleyZoom,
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
		// One dot per point, drawn from the unclustered source. The same source
		// feeds a heat layer later, which is why the points never leave it. Its
		// fill is the market category, at one fixed screen size.
		{
			id: "hue-pois-dot",
			type: "circle",
			source: sources.pois,
			paint: {
				"circle-color": wemapCategoryColorExpression(),
				"circle-radius": wemapPinRadius,
				"circle-stroke-color": "#ffffff",
				"circle-stroke-width": 1,
			},
		},
		// Clustering is the SDK's own: a counted bubble replaces the dots it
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
			},
			paint: { "text-color": "#ffffff" },
		},
		{
			id: "hue-pois-cluster-dot",
			type: "circle",
			source: sources.poisCluster,
			filter: wemapClusterLeafFilter(),
			paint: {
				"circle-color": wemapCategoryColorExpression(),
				"circle-radius": wemapPinRadius,
				"circle-stroke-color": "#ffffff",
				"circle-stroke-width": 1,
			},
		},
		// A company is a hollow ring, not another filled dot: the sample
		// sites stay readable inside a POI cloud and keep their own click target.
		// They only appear near, so the overview stays a POI map.
		{
			id: "hue-companies-dot",
			type: "circle",
			source: sources.companies,
			minzoom: wemapCompanyPinZoom,
			paint: {
				"circle-color": "rgba(0, 0, 0, 0)",
				"circle-radius": wemapCompanyPinRadius,
				"circle-stroke-color": [
					"match",
					["get", "siteType"],
					"overture-place",
					colors.establishments,
					colors.companies,
				],
				"circle-stroke-width": wemapCompanyPinStroke,
			},
		},
		wardLabel(sources.wards),
		pointName("pois", sources.pois),
		pointName("pois", sources.poisCluster, {
			id: "hue-pois-cluster-name",
			clustered: true,
		}),
		pointName("companies", sources.companies),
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
			paint: {
				"fill-color": wemapSelectionPaint,
				"fill-opacity": wemapSelectionFillOpacity,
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
		"hue-pois-cluster-circle": "pois",
		"hue-pois-cluster-count": "pois",
		"hue-pois-cluster-dot": "pois",
		"hue-pois-cluster-name": "pois",
		"hue-companies-name": "companies",
	};
}

/** Draw order decides ties: company pins sit over POI dots, points over wards. */
const pickRank: Record<Dataset, number> = {
	companies: 0,
	pois: 1,
	roads: 2,
	city: 3,
	wards: 4,
};

/**
 * A point or line under the cursor beats the ward it sits in, whatever order
 * the renderer reports: clicking a POI inside a ward selects the POI. A company
 * pin wins over a POI dot at the same place, and a label counts as its point.
 */
export function wemapPickHit(layerIds: (string | undefined)[]): string | null {
	const byLayer = wemapLayerDatasets();
	let picked: string | null = null;
	let rank = Number.POSITIVE_INFINITY;
	for (const id of layerIds) {
		if (id === undefined) continue;
		const next = pickRank[byLayer[id] ?? "wards"];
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
		"hue-companies-dot",
		"hue-pois-dot",
		"hue-pois-cluster-circle",
		"hue-pois-cluster-dot",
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
	// Heat leaves the dots to the parent's heat layer; the unclustered POI source
	// stays loaded for it. Company pins are sample evidence, not heat input, so
	// they keep their own switch in every mode.
	const dots = visible.pois && pointMode !== "heat";
	const clustered = dots && pointMode === "clusters";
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
		"hue-pois-dot": dots && !clustered,
		"hue-pois-name": dots && !clustered && labelsOn,
		"hue-pois-cluster-circle": clustered,
		"hue-pois-cluster-count": clustered,
		"hue-pois-cluster-dot": clustered,
		"hue-pois-cluster-name": clustered && labelsOn,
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
export class WemapUnsupportedError extends Error {
	constructor() {
		super("This browser cannot draw WebGL maps");
		this.name = "WemapUnsupportedError";
	}
}

export type WemapHit = { dataset: Dataset; id: string };

export type WemapRenderer = {
	/** The live SDK map, for tools that live outside this component. */
	map: WemapMap;
	setData(data: Data): void;
	setVisible(visible: Record<Layer, boolean>): void;
	setLabels(labelsOn: boolean): void;
	setOpacity(opacity?: number): void;
	setSelectedCodes(codes?: string[]): void;
	setSelection(selection: Selection | null): void;
	setPointMode(mode: PointMode): void;
	/** Text for a point whose source has no name, e.g. after a locale switch. */
	setUnnamedPoint(text: string): void;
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
		/** Several visible points share the clicked place: let the user choose. */
		onOverlap?: (hits: WemapHit[]) => void;
		pointMode?: PointMode;
		/** Fallback name for a point the source left unnamed, in the UI locale. */
		unnamedPoint?: string;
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
	let currentPointMode: PointMode = options.pointMode ?? "points";
	let unnamedPoint = options.unnamedPoint ?? "";
	let currentSelection: Selection | null = null;
	/** Connected same-name segments, built once per road collection on demand. */
	let routes: RoadRoute[] | null = null;
	const routesFor = () => {
		if (!routes) routes = groupRoutes(current);
		return routes;
	};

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
	// SAFETY: the clustered source is a GeoJSON source with the SDK's own cluster
	// options; it holds the filtered POIs only while the cluster mode is on.
	map.addSource(
		sources.poisCluster,
		wemapClusterSpec(emptyCollection) as unknown as WemapSourceSpec,
	);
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

	const expandCluster = (feature: Feature) => {
		const source = map.getSource(sources.poisCluster) as
			| {
					getClusterExpansionZoom?: (
						id: number,
						callback: (error: unknown, zoom: number) => void,
					) => void;
			  }
			| undefined;
		const clusterId = Number(feature.properties?.cluster_id);
		if (!source?.getClusterExpansionZoom || !Number.isFinite(clusterId)) return;
		const geometry = feature.geometry;
		const center =
			geometry?.type === "Point"
				? (geometry.coordinates as [number, number])
				: null;
		source.getClusterExpansionZoom(clusterId, (error, zoom) => {
			if (disposed || error) return;
			// The cluster's own expansion zoom is what separates its points; a
			// degenerate answer still moves one step closer instead of doing nothing.
			const next =
				Number.isFinite(zoom) && zoom > map.getZoom()
					? zoom
					: map.getZoom() + 2;
			map.easeTo({
				...(center ? { center } : {}),
				zoom: next,
				duration: 450,
			} as never);
		});
	};

	const click = (x: number, y: number) => {
		const queryable = wemapHitLayers(
			currentVisible,
			currentPointMode,
			labelsOn,
		);
		if (!queryable.length) {
			options.onHit({ dataset: "wards", id: "" });
			return;
		}
		const hits = map.queryRenderedFeatures([x, y], { layers: queryable });
		// A counted cluster is a zoom target, not a selectable feature.
		const cluster = hits.find((hit) => hit.properties?.cluster === true);
		if (
			cluster &&
			!hits.some((item) => layerDatasets[item.layer?.id ?? ""] === "companies")
		) {
			expandCluster(cluster as Feature);
			return;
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
		// Co-located points land on one pixel; offer every choice rather than
		// guessing, and leave the source coordinates untouched.
		const choices = hit.id
			? wemapCoincidentHits(current, currentVisible, hit)
			: [hit];
		if (choices.length > 1 && options.onOverlap) options.onOverlap(choices);
		else options.onHit(hit);
	};
	map.on("click", (event: { point: { x: number; y: number } }) => {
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
		const wardLayers = wemapHitLayers(currentVisible).filter(
			(id) => layerDatasets[id] === "wards",
		);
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
	const pointAt = (x: number, y: number): boolean => {
		const shown = wemapLayerVisibility(
			currentVisible,
			labelsOn,
			currentPointMode,
		);
		const marks = wemapPointHitLayers().filter((id) => shown[id] === true);
		if (!marks.length) return false;
		return map.queryRenderedFeatures([x, y], { layers: marks }).length > 0;
	};
	map.on("mousemove", (event: { point: { x: number; y: number } }) => {
		const { x, y } = event.point;
		const id = wardAt(x, y);
		if (id !== hovered) {
			hovered = id;
			setHovered(id ? wemapFindFeature(current, "wards", id) : null);
			options.onHover?.(id ? { dataset: "wards", id } : null);
		}
		// A point mark is clickable too, so the cursor has to say so.
		const cursor = id || pointAt(x, y) ? "pointer" : "";
		if (map.getCanvas().style.cursor !== cursor)
			map.getCanvas().style.cursor = cursor;
	});
	map.on("mouseleave", clearHover);

	const applyVisible = (visible: Record<Layer, boolean>) => {
		for (const [id, shown] of Object.entries(
			wemapLayerVisibility(visible, labelsOn, currentPointMode),
		)) {
			map.setLayoutProperty(id, "visibility", shown ? "visible" : "none");
		}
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
		{ id: "hue-pois-cluster-name", dataset: "pois" },
		{ id: "hue-companies-name", dataset: "companies" },
	];
	const applySelection = (selection: Selection | null) => {
		popup.remove();
		currentSelection = selection;
		for (const layer of nameLayers) {
			const exclude =
				selection?.dataset === layer.dataset
					? String(selection.feature.properties?.id ?? "")
					: "";
			map.setFilter(
				layer.id,
				pointNameFilter(exclude, layer.id.includes("cluster")),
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
						: properties?.name || unnamedPoint,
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
	// A map that starts in cluster mode needs its clustered source filled.
	applyClusters();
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
		map,
		setData(data: Data) {
			if (disposed) return;
			const needsFit =
				!current.city && !current.wards && (data.city || data.wards);
			for (const dataset of datasets) {
				if (current[dataset] === data[dataset]) continue;
				if (dataset === "wards" && sameWardPaint(current.wards, data.wards))
					continue;
				const source = map.getSource(sources[dataset]) as
					| { setData?: (data: FeatureCollection) => void }
					| undefined;
				source?.setData?.(wemapDataCollection(data, dataset));
			}
			const roadsChanged = current.roads !== data.roads;
			const pointsChanged = current.pois !== data.pois;
			current = data;
			// Routes and clusters belong to the collection they were built from.
			if (roadsChanged) routes = null;
			if (pointsChanged) applyClusters();
			if (needsFit) fit(current);
			// A hovered ward that left the scope must not keep an outline.
			if (hovered && !wemapFindFeature(current, "wards", hovered)) clearHover();
		},
		setVisible(visible: Record<Layer, boolean>) {
			if (disposed) return;
			currentVisible = visible;
			applyVisible(visible);
			// A hovered outline must not outlive the layer it describes.
			if (!visible.wards) clearHover();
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
				features: wemapSelectionFeatures(
					selection,
					selection.dataset === "roads" ? routesFor() : [],
				),
			});
			if (!bounds) return;
			const minZoom = wemapMinVisibleZoom(selection.dataset, selection.feature);
			// A feature whose own layer starts above the fit zoom (an alley, a long
			// route) is settled in one synchronous move about its own centre: an
			// animated fit would still be travelling when the zoom is corrected.
			const canvas = map.getCanvas();
			const sheet = canvas
				.closest(".hue-stage")
				?.querySelector('.hue-detail[data-filled="true"]');
			const phone = sheet && getComputedStyle(sheet).position === "fixed";
			if (phone)
				canvas
					.closest(".hue-map")
					?.scrollIntoView({ block: "start", behavior: "instant" });
			const rect = canvas.getBoundingClientRect();
			const covered = phone
				? Math.max(
						0,
						Math.min(
							rect.height - 130,
							rect.bottom - sheet.getBoundingClientRect().top,
						),
					)
				: 0;
			const offset: [number, number] = [0, -covered / 2];
			const camera = map.cameraForBounds(
				wemapFitOptions(bounds, 48).bounds as never,
				{ padding: 48, maxZoom: 16.5, offset } as never,
			);
			const fitted = camera?.zoom ?? minZoom;
			if (camera?.center && fitted < minZoom) {
				map.jumpTo({ center: camera.center, zoom: minZoom } as never);
				return;
			}
			map.fitBounds(
				wemapFitOptions(bounds, 48).bounds as never,
				{
					padding: 48,
					offset,
					duration: 0,
					maxZoom: 16.5,
				} as never,
			);
		},
		setPointMode(mode: PointMode) {
			if (disposed || mode === currentPointMode) return;
			currentPointMode = mode;
			applyVisible(currentVisible);
			applyClusters();
			clearHover();
		},
		setUnnamedPoint(text: string) {
			if (disposed) return;
			unnamedPoint = text;
			const feature = currentSelection?.feature;
			if (!feature || feature.geometry.type !== "Point") return;
			if (feature.properties?.name) return;
			popup.setText(text);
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
			map.off("moveend", fitLabel);
			map.off("idle", fitLabel);
			popup.remove();
			map.remove();
		},
	};
}
