import { describe, expect, test } from "bun:test";
import type { StyleSpecification } from "maplibre-gl";
import {
	type HueBasemapStyle,
	hueBasemapAttributionFor,
	hueBasemapMaxZoom,
	hueBasemapPalettes,
	hueBasemapSources,
	hueBuildingExtrusionLayer,
	hueBuildingExtrusionMinZoom,
	hueMapModes,
	hueModeCamera,
	hueModeStyle,
	hueWardExtrusionLayer,
	hueWardExtrusionMaxZoom,
	hueWardExtrusionMinZoom,
} from "../../src/features/hue/hue-basemap";
import {
	hueWardExtrusionFeatures,
	hueWardExtrusionHeight,
	hueWardExtrusions,
} from "../../src/features/hue/hue-map-modes";
import {
	hueAtlasInkPalette,
	hueHuongGiangPalette,
} from "../../src/features/hue/hue-map-palette";
import type { Data } from "../../src/features/hue/model";
import { wardRecords } from "../../src/features/hue/wards";

type LayerSpec = {
	id: string;
	type: string;
	source?: string;
	"source-layer"?: string;
	minzoom?: number;
	maxzoom?: number;
	paint?: Record<string, unknown>;
	layout?: Record<string, unknown>;
};

// A trimmed copy of the proxied WeMap style: the layer ids, sources and paint
// keys the modes have to remap, including a legacy zoom-stop colour object.
const wemapStyle = {
	version: 8,
	sources: {
		openmaptiles: {
			type: "vector",
			tiles: ["/api/site-visit/wemap/data/vietnam/{z}/{x}/{y}.pbf"],
			minzoom: 0,
			maxzoom: 14,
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
		{
			id: "background",
			type: "background",
			paint: { "background-color": "#f0ebe2" },
		},
		{
			id: "ne-ocean",
			type: "fill",
			source: "natural-earth",
			"source-layer": "ocean",
			paint: { "fill-color": "hsl(210, 67%, 85%)", "fill-antialias": false },
		},
		{
			id: "water",
			type: "fill",
			source: "openmaptiles",
			"source-layer": "water",
			paint: { "fill-color": "hsl(210, 67%, 85%)" },
		},
		{
			id: "waterway-river",
			type: "line",
			source: "openmaptiles",
			"source-layer": "waterway",
			paint: { "line-color": "#a0c8f0" },
		},
		{
			id: "landcover-grass-park",
			type: "fill",
			source: "openmaptiles",
			"source-layer": "park",
			paint: { "fill-color": "#d8e8c8", "fill-opacity": 0.8 },
		},
		{
			id: "landcover-sand",
			type: "fill",
			source: "openmaptiles",
			"source-layer": "landcover",
			paint: { "fill-color": "rgba(245, 238, 188, 1)", "fill-opacity": 1 },
		},
		{
			id: "building",
			type: "fill",
			source: "openmaptiles",
			"source-layer": "building",
			paint: {
				"fill-antialias": true,
				"fill-color": {
					base: 1,
					stops: [
						[15.5, "#f2eae2"],
						[16, "#dfdbd7"],
					],
				},
			},
		},
		{
			id: "highway-primary",
			type: "line",
			source: "openmaptiles",
			"source-layer": "transportation",
			paint: { "line-color": "#fea" },
		},
		{
			id: "highway-primary-casing",
			type: "line",
			source: "openmaptiles",
			"source-layer": "transportation",
			paint: { "line-color": "#e9ac77" },
		},
		{
			id: "highway-minor",
			type: "line",
			source: "openmaptiles",
			"source-layer": "transportation",
			paint: { "line-color": "#fff" },
		},
		{
			id: "boundary-land-level-4",
			type: "line",
			source: "openmaptiles",
			"source-layer": "boundary",
			paint: { "line-color": "#9e9cab" },
		},
		{
			id: "place-city",
			type: "symbol",
			source: "openmaptiles",
			"source-layer": "place",
		},
	],
} as unknown as StyleSpecification;

const basemap: HueBasemapStyle = {
	sources: hueBasemapSources(wemapStyle),
	layers: wemapStyle.layers.filter(
		(layer) => layer.type !== "symbol" && layer.type !== "background",
	),
};

const paintOf = (layers: unknown[], id: string) =>
	(layers.find((layer) => (layer as LayerSpec).id === id) as LayerSpec).paint;

const layerOf = (layers: unknown[], id: string) =>
	layers.find((layer) => (layer as LayerSpec).id === id) as LayerSpec;

const ward = (
	code: string,
	name: string,
	population: number | undefined,
	areaKm2: number,
	pois: number,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: {
		type: "Polygon",
		coordinates: [
			[
				[107.5, 16.4],
				[107.51, 16.4],
				[107.51, 16.41],
				[107.5, 16.41],
				[107.5, 16.4],
			],
		],
	},
	properties: {
		id: code,
		code,
		name,
		areaKm2,
		pois,
		...(population === undefined ? {} : { population }),
	},
});

const poi = (id: string, wardCode: string): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Point", coordinates: [107.58, 16.47] },
	properties: { id, name: "", kind: "cafe", ward: wardCode },
});

const wardData: Data = {
	wards: {
		type: "FeatureCollection",
		features: [
			ward("19774", "Phường Kim Long", 60_000, 6, 80),
			ward("19753", "Phường Phú Xuân", 130_000, 10, 300),
			ward("19755", "Xã Phong Điền", undefined, 100, 12),
		],
	},
	pois: {
		type: "FeatureCollection",
		features: Array.from({ length: 12 }, (_, index) =>
			poi(`node/${index}`, "19755"),
		),
	},
};

describe("basemap modes", () => {
	test("offers the four layers-switcher modes of the spec", () => {
		expect([...hueMapModes]).toEqual(["light", "dark", "3d", "minimal"]);
		for (const mode of hueMapModes)
			expect(Object.hasOwn(hueBasemapPalettes, mode)).toBe(true);
	});

	test("the dark palette uses the spec colours and stays darker than light", () => {
		expect(hueBasemapPalettes.dark.background).toBe(hueAtlasInkPalette.paper);
		expect(hueBasemapPalettes.dark.water).toBe(hueAtlasInkPalette.water);
		expect(hueBasemapPalettes.dark.road).toBe(hueAtlasInkPalette.road);
		expect(hueBasemapPalettes.light.water).toBe(hueHuongGiangPalette.water);
		expect(hueBasemapPalettes.light.park).toBe(hueHuongGiangPalette.park);
		expect(hueBasemapPalettes.light.road).toBe(hueHuongGiangPalette.road);
		expect(hueBasemapPalettes.light.roadCasing).toBe(
			hueHuongGiangPalette.roadCasing,
		);
		const luminance = (hex: string) =>
			Number.parseInt(hex.slice(1, 3), 16) +
			Number.parseInt(hex.slice(3, 5), 16) +
			Number.parseInt(hex.slice(5, 7), 16);
		expect(luminance(hueBasemapPalettes.dark.background)).toBeLessThan(
			luminance(hueBasemapPalettes.minimal.background),
		);
	});

	test("dark mode remaps proxied vector paint without new sources", () => {
		const style = hueModeStyle(basemap, "dark");
		expect(style.sources).toEqual(basemap.sources);
		expect(Object.keys(style.sources).sort()).toEqual(
			Object.keys(basemap.sources).sort(),
		);
		const serialized = JSON.stringify(style);
		expect(serialized).not.toContain("https://example.test");
		expect(serialized).not.toContain("style.json");
		for (const id of Object.keys(style.sources)) {
			expect(
				(style.sources[id] as { maxzoom?: number }).maxzoom ?? 0,
			).toBeLessThanOrEqual(hueBasemapMaxZoom);
		}
		expect(paintOf(style.layers, "water")?.["fill-color"]).toBe(
			hueBasemapPalettes.dark.water,
		);
		expect(paintOf(style.layers, "waterway-river")?.["line-color"]).toBe(
			hueBasemapPalettes.dark.water,
		);
		expect(paintOf(style.layers, "highway-primary")?.["line-color"]).toBe(
			hueBasemapPalettes.dark.road,
		);
		// A legacy zoom-stop colour object is flattened to one dark tone.
		expect(paintOf(style.layers, "building")?.["fill-color"]).toBe(
			hueBasemapPalettes.dark.building,
		);
		expect(paintOf(style.layers, "landcover-grass-park")?.["fill-color"]).toBe(
			hueBasemapPalettes.dark.park,
		);
	});

	test("light mode only lifts river, park and thoroughfare contrast", () => {
		const style = hueModeStyle(basemap, "light");
		expect(paintOf(style.layers, "water")?.["fill-color"]).toBe(
			hueHuongGiangPalette.water,
		);
		expect(paintOf(style.layers, "landcover-grass-park")?.["fill-color"]).toBe(
			hueHuongGiangPalette.park,
		);
		expect(paintOf(style.layers, "highway-primary")?.["line-color"]).toBe(
			hueHuongGiangPalette.road,
		);
		expect(
			paintOf(style.layers, "highway-primary-casing")?.["line-color"],
		).toBe(hueHuongGiangPalette.roadCasing);
		// Layers the spec does not name keep the vendor's own paint.
		expect(paintOf(style.layers, "landcover-sand")?.["fill-color"]).toBe(
			"rgba(245, 238, 188, 1)",
		);
		expect(paintOf(style.layers, "ne-ocean")?.["fill-color"]).toBe(
			hueHuongGiangPalette.water,
		);
		expect(basemap.layers).not.toBe(style.layers);
		expect(basemap.layers.length).toBe(style.layers.length);
	});

	test("minimal mode greys the basemap out for the choropleth", () => {
		const style = hueModeStyle(basemap, "minimal");
		expect(paintOf(style.layers, "water")?.["fill-color"]).toBe(
			hueBasemapPalettes.minimal.water,
		);
		expect(paintOf(style.layers, "highway-primary")?.["line-color"]).toBe(
			hueBasemapPalettes.minimal.road,
		);
		expect(
			String(paintOf(style.layers, "highway-primary")?.["line-color"]),
		).not.toBe(
			String(
				paintOf(hueModeStyle(basemap, "light").layers, "highway-primary")?.[
					"line-color"
				],
			),
		);
	});

	test("3D keeps the bright basemap and tilts the camera", () => {
		const three = hueModeStyle(basemap, "3d");
		expect(paintOf(three.layers, "water")?.["fill-color"]).toBe(
			hueBasemapPalettes["3d"].water,
		);
		expect(hueBasemapPalettes["3d"].water).not.toBe(
			hueBasemapPalettes.light.water,
		);
		expect(hueModeCamera("3d")).toEqual({ pitch: 60, bearing: -18 });
		for (const mode of ["light", "dark", "minimal"] as const)
			expect(hueModeCamera(mode)).toEqual({ pitch: 0, bearing: 0 });
	});

	test("every mode keeps WeMap and OpenStreetMap attribution", () => {
		for (const mode of hueMapModes) {
			const credit = hueBasemapAttributionFor(mode);
			expect(credit.href).toStartWith("https://");
			expect(credit.vi).toContain("WeMap");
			expect(credit.vi).toContain("OpenStreetMap");
			expect(credit.en).toContain("WeMap");
			expect(credit.en).toContain("OpenStreetMap");
		}
		expect(hueBasemapAttributionFor("dark").vi).not.toBe(
			hueBasemapAttributionFor("light").vi,
		);
	});
});

describe("3D ward and building extrusions", () => {
	test("ward blocks read the precomputed hueHeight, buildings appear above z14.5", () => {
		const wards = hueWardExtrusionLayer("hue-wards-data");
		const spec = wards as unknown as LayerSpec;
		expect(spec.type).toBe("fill-extrusion");
		expect(spec.source).toBe("hue-wards-data");
		expect(spec.minzoom).toBe(hueWardExtrusionMinZoom);
		expect(spec.maxzoom).toBe(hueWardExtrusionMaxZoom);
		expect(JSON.stringify(spec.paint)).toContain('"hueHeight"');
		expect(hueWardExtrusionMaxZoom).toBeLessThanOrEqual(
			hueBuildingExtrusionMinZoom,
		);
	});

	test("the building extrusion reuses the proxied vector tile above z14.5", () => {
		const building = hueBuildingExtrusionLayer(
			"openmaptiles",
		) as unknown as LayerSpec | null;
		expect(building).not.toBeNull();
		expect(building?.type).toBe("fill-extrusion");
		expect(building?.source).toBe("openmaptiles");
		expect(building?.["source-layer"]).toBe("building");
		expect(building?.minzoom).toBe(hueBuildingExtrusionMinZoom);
		// The proxy still stops at z14; the layer overscales that tile at z15–19.
		expect(hueBuildingExtrusionMinZoom).toBeGreaterThan(hueBasemapMaxZoom);
		expect(building?.maxzoom).toBeUndefined();
		const height = JSON.stringify(building?.paint);
		expect(height).toContain("render_height");
		expect(height).toContain("render_min_height");
	});

	test("no building extrusion without a proxied vector source", () => {
		expect(hueBuildingExtrusionLayer(undefined)).toBeNull();
		expect(hueBuildingExtrusionLayer("")).toBeNull();
	});

	test("ward heights follow the real population density, then POI density", () => {
		const records = wardRecords(wardData);
		const extrusions = hueWardExtrusions(records);
		const byCode = new Map(extrusions.map((item) => [item.code, item]));
		// 130.000 people over 10 km² is the densest unit of the fixture.
		expect(byCode.get("19753")?.density).toBeCloseTo(13_000, 6);
		expect(byCode.get("19753")?.metric).toBe("density");
		expect(byCode.get("19774")?.density).toBeCloseTo(10_000, 6);
		expect(byCode.get("19753")?.height).toBeGreaterThan(
			byCode.get("19774")?.height ?? 0,
		);
		// No population: fall back to POI per km², never to a guessed figure.
		expect(byCode.get("19755")?.metric).toBe("poiDensity");
		expect(byCode.get("19755")?.density).toBeCloseTo(0.12, 6);
		expect(byCode.get("19755")?.height).toBeGreaterThan(0);
		expect(hueWardExtrusionHeight(null)).toBe(0);
		expect(hueWardExtrusionHeight(0)).toBe(0);
	});

	test("extrusion features carry hueHeight and never mutate the input wards", () => {
		const features = hueWardExtrusionFeatures(wardData);
		expect(features?.type).toBe("FeatureCollection");
		const heights = features?.features.map(
			(feature) => feature.properties?.hueHeight as number,
		);
		expect(heights).toHaveLength(3);
		expect(new Set(heights).size).toBe(3);
		for (const height of heights ?? []) expect(height).toBeGreaterThan(0);
		const original = wardData.wards?.features[0]?.properties as Record<
			string,
			unknown
		>;
		expect(Object.hasOwn(original, "hueHeight")).toBe(false);
		expect(hueWardExtrusionFeatures({})).toBeUndefined();
	});

	test("flat maps skip the second copy of ward polygons", () => {
		expect(hueWardExtrusionFeatures(wardData, "light")).toBeUndefined();
		expect(hueWardExtrusionFeatures(wardData, "dark")).toBeUndefined();
		expect(hueWardExtrusionFeatures(wardData, "3d")).toEqual(
			hueWardExtrusionFeatures(wardData),
		);
	});
});

describe("basemap layer helpers keep the proxy contract", () => {
	test("the mode style only reuses proxied sources at z14", () => {
		const base = {
			sources: hueBasemapSources(wemapStyle),
			layers: basemap.layers,
		};
		expect(layerOf(base.layers, "water")["source-layer"]).toBe("water");
		for (const value of Object.values(hueModeStyle(base, "dark").sources)) {
			const tiles = (value as { tiles: string[] }).tiles;
			for (const tile of tiles)
				expect(tile).toMatch(
					/^\/api\/site-visit\/wemap\/data\/(vietnam|natural-earth)\/\{z\}\/\{x\}\/\{y\}\.pbf$/,
				);
		}
	});
});
