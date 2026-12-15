import { describe, expect, test } from "bun:test";
import type { StyleSpecification } from "maplibre-gl";
import {
	hueBasemapAttribution,
	hueBasemapLayers,
	hueBasemapMaxZoom,
	hueBasemapSources,
} from "../../src/features/hue/hue-basemap";
import type { Layer } from "../../src/features/hue/model";
import {
	sameWardPaint,
	wemapCategoryColorExpression,
	wemapCompanyPinZoom,
	wemapDefaultFillOpacity,
	wemapFillColorExpression,
	wemapFillOpacity,
	wemapHitLayers,
	wemapLabelZoom,
	wemapLayerDatasets,
	wemapLayers,
	wemapLayerVisibility,
	wemapMinVisibleZoom,
	wemapMultiSelectFilter,
	wemapPickHit,
	wemapPinRadius,
} from "../../src/features/hue/wemap-map";

const allVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

type LayerSpec = {
	id: string;
	type: string;
	source?: string;
	minzoom?: number;
	filter?: unknown;
	layout?: Record<string, unknown>;
	paint?: Record<string, unknown>;
};

const layer = (id: string): LayerSpec | undefined =>
	wemapLayers().find((item) => item.id === id) as LayerSpec | undefined;

const basemapStyle = {
	version: 8,
	sources: {
		openmaptiles: {
			type: "vector",
			tiles: ["/api/site-visit/wemap/data/vietnam/{z}/{x}/{y}.pbf"],
			minzoom: 0,
			maxzoom: 16,
			bounds: [102, 8, 110, 24],
		},
		"natural-earth": {
			type: "vector",
			tiles: ["/api/site-visit/wemap/data/natural-earth/{z}/{x}/{y}.pbf"],
		},
		hillshade: {
			type: "raster",
			tiles: ["https://example.test/{z}/{x}/{y}.png"],
		},
	},
	layers: [
		{ id: "background", type: "background", paint: {} },
		{ id: "water", type: "fill", source: "openmaptiles" },
		{ id: "road-label", type: "symbol", source: "openmaptiles" },
	],
} as unknown as StyleSpecification;

describe("ward fill metric", () => {
	test("a road-only filter does not retile unchanged ward polygons", () => {
		const ward = {
			type: "Feature" as const,
			geometry: { type: "Polygon" as const, coordinates: [] },
			properties: { id: "19753", fillColor: "#001122", fillOpacity: 0.8 },
		};
		const data = { type: "FeatureCollection" as const, features: [ward] };
		const repaint = (color: string) => ({
			...data,
			features: [
				{ ...ward, properties: { ...ward.properties, fillColor: color } },
			],
		});
		expect(sameWardPaint(data, repaint("#001122"))).toBe(true);
		expect(sameWardPaint(data, repaint("#003344"))).toBe(false);
		expect(sameWardPaint(data, structuredClone(data))).toBe(false);
		expect(sameWardPaint(data, { ...data, features: [] })).toBe(false);
	});
	test("a decorated legend colour wins over the population bands", () => {
		const expression = wemapFillColorExpression() as unknown[];
		expect(expression[0]).toBe("coalesce");
		expect(expression[1]).toEqual(["get", "fillColor"]);
		expect((expression[2] as unknown[])[0]).toBe("step");
	});

	test("opacity falls back to the default and is clamped", () => {
		expect(wemapFillOpacity()).toBe(wemapDefaultFillOpacity);
		expect(wemapFillOpacity(Number.NaN)).toBe(wemapDefaultFillOpacity);
		expect(wemapFillOpacity(2)).toBe(1);
		expect(wemapFillOpacity(-1)).toBe(0);
		expect(wemapFillOpacity(0.4)).toBe(0.4);
	});
});

describe("zoom-aware labels", () => {
	test("ward names stay above dense dots but below company names", () => {
		const ids = wemapLayers().map((layer) => layer.id);
		const label = ids.indexOf("hue-wards-label");
		for (const id of [
			"hue-pois-dot",
			"hue-pois-cluster-dot",
			"hue-roads-thoroughfare",
		])
			expect(label).toBeGreaterThan(ids.indexOf(id));
		expect(label).toBeLessThan(ids.indexOf("hue-companies-name"));
	});
	test("wards are labelled inside the polygon from the overview zoom", () => {
		const ward = layer("hue-wards-label");
		expect(ward).toMatchObject({
			type: "symbol",
			source: "hue-wards",
			minzoom: wemapLabelZoom.wards,
			layout: { "text-field": ["get", "name"], "text-allow-overlap": false },
		});
		// The SDK places a point-placed polygon label at its interior point.
		expect(ward?.layout).not.toHaveProperty("symbol-placement");
		expect(ward?.layout?.["symbol-sort-key"]).toEqual([
			"-",
			0,
			["coalesce", ["get", "population"], 0],
		]);
	});

	test("street names appear later and follow the line", () => {
		const roads = layer("hue-roads-label");
		expect(roads).toMatchObject({
			type: "symbol",
			source: "hue-roads",
			minzoom: wemapLabelZoom.streets,
			layout: { "symbol-placement": "line", "text-allow-overlap": false },
		});
		expect(wemapLabelZoom.streets).toBeGreaterThan(wemapLabelZoom.wards);
	});

	test("the label switch hides names but keeps the marks", () => {
		const off = wemapLayerVisibility(allVisible, false);
		for (const id of [
			"hue-wards-label",
			"hue-roads-label",
			"hue-pois-name",
			"hue-companies-name",
		])
			expect(off[id]).toBe(false);
		expect(off["hue-pois-dot"]).toBe(true);
		expect(off["hue-companies-dot"]).toBe(true);
	});
});

describe("market pins", () => {
	test("a POI pin keeps one screen size and the colour of its category", () => {
		const expression = wemapCategoryColorExpression();
		for (const id of ["hue-pois-dot", "hue-pois-cluster-dot"])
			expect(layer(id)?.paint).toMatchObject({
				"circle-color": expression,
				"circle-radius": wemapPinRadius,
			});
		// Fixed pixels at every zoom, so a pin never turns into a blob.
		expect(typeof wemapPinRadius).toBe("number");
		expect(typeof layer("hue-pois-dot")?.paint?.["circle-radius"]).toBe(
			"number",
		);
	});

	test("the counted cluster bubble stays a zoom-scaled target", () => {
		const bubble = layer("hue-pois-cluster-circle");
		expect(Array.isArray(bubble?.paint?.["circle-radius"])).toBe(true);
		// Clustering itself is untouched: the cluster still folds the same points.
		expect(bubble?.filter).toEqual(["has", "point_count"]);
	});

	test("company names and pins appear only near, never at full extent", () => {
		// Above the overview zoom, so 968 rings never blanket the city map.
		expect(wemapCompanyPinZoom).toBeGreaterThan(wemapLabelZoom.wards);
		expect(wemapLabelZoom.companies).toBeGreaterThan(wemapCompanyPinZoom);
		expect(layer("hue-companies-name")?.minzoom).toBe(wemapLabelZoom.companies);
		expect(layer("hue-companies-dot")?.minzoom).toBe(wemapCompanyPinZoom);
		expect(
			layer("hue-companies-dot")?.paint?.["circle-stroke-color"],
		).toContain("overture-place");
		// The 968 purple sites stay a small ring, so a POI dot stays readable.
		expect(typeof layer("hue-companies-dot")?.paint?.["circle-radius"]).toBe(
			"number",
		);
		expect(
			Number(layer("hue-companies-dot")?.paint?.["circle-stroke-width"]),
		).toBeLessThan(3);
	});
});

describe("ward interaction", () => {
	test("hidden point labels never absorb clicks over wards", () => {
		for (const mode of ["clusters", "points"] as const) {
			const layers = wemapHitLayers(allVisible, mode, false);
			expect(layers).not.toContain("hue-companies-name");
			expect(layers.some((layer) => layer.endsWith("-name"))).toBeFalse();
			expect(layers).toContain("hue-companies-dot");
		}
	});
	test("interiors stay selectable while either ward layer is on", () => {
		expect(wemapLayerDatasets()["hue-wards-hit"]).toBe("wards");
		const linesOnly = wemapLayerVisibility({
			...allVisible,
			population: false,
		});
		expect(linesOnly["hue-wards-hit"]).toBe(true);
		expect(linesOnly["hue-wards-fill"]).toBe(false);
		const outlineOff = wemapLayerVisibility({
			...allVisible,
			wards: false,
		});
		expect(outlineOff["hue-wards-hit"]).toBe(true);
		const both = wemapLayerVisibility({
			...allVisible,
			wards: false,
			population: false,
		});
		expect(both["hue-wards-hit"]).toBe(false);
	});

	test("a hover outline is thin and takes no fill", () => {
		const hover = layer("hue-hover-line");
		expect(hover).toMatchObject({ type: "line" });
		expect(hover?.paint?.["line-width"]).toBe(1.5);
		expect(wemapLayers().some((item) => item.id === "hue-hover-fill")).toBe(
			false,
		);
	});

	test("a point or line under the cursor beats the ward fill", () => {
		expect(wemapPickHit(["hue-wards-hit", "hue-pois-dot"])).toBe(
			"hue-pois-dot",
		);
		expect(wemapPickHit(["hue-wards-hit"])).toBe("hue-wards-hit");
		expect(wemapPickHit([undefined, "hue-roads-alley"])).toBe(
			"hue-roads-alley",
		);
		expect(wemapPickHit([])).toBeNull();
	});

	test("hit queries follow the layer switches, not the SDK's hidden layers", () => {
		expect(wemapHitLayers(allVisible)).toContain("hue-roads-alley");
		expect(wemapHitLayers(allVisible)).toContain("hue-wards-hit");
		const slow = wemapHitLayers({
			...allVisible,
			roads: false,
			companies: false,
		});
		expect(slow.some((id) => id.startsWith("hue-roads"))).toBe(false);
		expect(slow).not.toContain("hue-companies-dot");
		expect(slow).toContain("hue-wards-hit");
		// With both ward layers off there is no ward to hit at all.
		expect(
			wemapHitLayers({ ...allVisible, wards: false, population: false }).filter(
				(id) => wemapLayerDatasets()[id] === "wards",
			),
		).toEqual([]);
	});

	test("multi-select outlines match a ward code or id, and nothing when empty", () => {
		const filter = wemapMultiSelectFilter(["19753"]) as unknown[];
		expect(filter[0]).toBe("any");
		expect(JSON.stringify(filter)).toContain('"code"');
		expect(JSON.stringify(filter)).toContain('"19753"');
		const empty = wemapMultiSelectFilter([]) as unknown[];
		expect(JSON.stringify(empty)).toContain("[]");
	});
});

describe("selection zoom", () => {
	test("an alley is fitted at a zoom its layer is drawn at", () => {
		const alley = {
			type: "Feature" as const,
			properties: { id: "way/1", name: "Kiệt 27", alley: true },
			geometry: { type: "LineString" as const, coordinates: [] },
		};
		expect(wemapMinVisibleZoom("roads", alley)).toBe(14);
		expect(
			wemapMinVisibleZoom("roads", { ...alley, properties: { alley: false } }),
		).toBe(13);
		expect(wemapMinVisibleZoom("pois")).toBe(wemapLabelZoom.points);
		expect(wemapMinVisibleZoom("wards")).toBe(10);
		expect(wemapMinVisibleZoom("city")).toBe(9);
	});
});

describe("opt-in WeMap basemap", () => {
	test("vector sources stop at the proxy's z14 tile limit", () => {
		const sources = hueBasemapSources(basemapStyle);
		expect(Object.keys(sources)).toEqual(["openmaptiles", "natural-earth"]);
		expect(sources.openmaptiles?.maxzoom).toBe(hueBasemapMaxZoom);
		// No upstream maxzoom published: still capped at the proxy's limit.
		expect(sources["natural-earth"]?.maxzoom).toBe(hueBasemapMaxZoom);
		expect(hueBasemapMaxZoom).toBe(14);
	});

	test("rejects external vector sources and unresolved style URLs", () => {
		const invalid = hueBasemapSources({
			...basemapStyle,
			sources: {
				bad: {
					type: "vector",
					tiles: [
						"https://example.test/api/site-visit/wemap/data/vietnam/{z}/{x}/{y}.pbf",
					],
				},
				unresolved: { type: "vector", url: "https://example.test/tile.json" },
			},
		});
		expect(invalid).toEqual({});
	});
	test("only same-origin proxied tiles are kept", () => {
		const serialized = JSON.stringify(hueBasemapSources(basemapStyle));
		expect(serialized).toContain("/api/site-visit/wemap/");
		expect(serialized).not.toContain("example.test");
	});

	test("labels are left to this map so none appear twice", () => {
		const layers = hueBasemapLayers(basemapStyle);
		expect(layers.map((item) => item.id)).toEqual(["water"]);
		expect(layers.some((item) => item.type === "symbol")).toBe(false);
	});

	test("attribution names WeMap in both content locales", () => {
		expect(hueBasemapAttribution.vi).toContain("WeMap");
		expect(hueBasemapAttribution.en).toContain("WeMap");
		expect(hueBasemapAttribution.href).toStartWith("https://");
	});
});
