import { describe, expect, test } from "bun:test";
import { bands, type Data, type Layer } from "../../src/features/hue/model";
import {
	wemapBounds,
	wemapCityBounds,
	wemapFindFeature,
	wemapFitOptions,
	wemapLayers,
	wemapLayerVisibility,
	wemapPopulationExpression,
	wemapStyle,
} from "../../src/features/hue/wemap-map";

const wardShape = {
	type: "Polygon" as const,
	coordinates: [
		[
			[107.55, 16.42],
			[107.6, 16.42],
			[107.6, 16.48],
			[107.55, 16.42],
		],
	],
};

const data: Data = {
	city: {
		type: "FeatureCollection",
		features: [
			{
				type: "Feature",
				properties: { id: "city-46", name: "Huế" },
				geometry: wardShape,
			},
		],
	},
	wards: {
		type: "FeatureCollection",
		features: [
			{
				type: "Feature",
				properties: {
					id: "ward-1",
					name: "Phú Hội",
					code: "11953",
					population: 42310,
					areaKm2: 1.32,
					pcode: "VNM.011.11953",
				},
				geometry: wardShape,
			},
		],
	},
	pois: {
		type: "FeatureCollection",
		features: [
			{
				type: "Feature",
				properties: {
					id: "osm-node/1",
					name: "Chợ Đông Ba",
					kind: "market",
					ward: "11953",
				},
				geometry: { type: "Point", coordinates: [107.58, 16.47] },
			},
		],
	},
};

const allVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

describe("hue wemap renderer", () => {
	test("style draws a local background and no tile or style server", () => {
		const style = wemapStyle();
		const sources = style.sources as Record<string, unknown>;
		const layers = style.layers as { type: string }[];
		expect(Object.keys(sources)).toHaveLength(0);
		expect(layers.map((layer) => layer.type)).toEqual(["background"]);
		expect(JSON.stringify(style)).not.toContain("http");
	});

	test("point labels follow their layers and companies draw over POIs", () => {
		const layers = wemapLayers();
		const ids = layers.map((layer) => layer.id);
		expect(ids.indexOf("hue-companies-pin")).toBeGreaterThan(
			ids.indexOf("hue-pois-pin"),
		);
		for (const dataset of ["companies", "pois"] as const) {
			const id = `hue-${dataset}-name`;
			expect(layers.find((layer) => layer.id === id)).toMatchObject({
				type: "symbol",
				source: `hue-${dataset}`,
				layout: { "text-field": ["get", "name"] },
			});
			expect(
				wemapLayerVisibility({ ...allVisible, [dataset]: false })[id],
			).toBe(false);
		}
	});

	test("population fill uses the shared bands", () => {
		const expression = wemapPopulationExpression() as unknown[];
		expect(expression[0]).toBe("step");
		expect(
			expression.slice(2).filter((_step, index) => index % 2 === 0),
		).toEqual(bands.map((band) => band.color));
	});

	test("population fill and ward lines switch independently", () => {
		const hiddenFill = wemapLayerVisibility({
			...allVisible,
			population: false,
		});
		expect(hiddenFill["hue-wards-fill"]).toBe(false);
		expect(hiddenFill["hue-wards-line"]).toBe(true);
		const hiddenLines = wemapLayerVisibility({ ...allVisible, wards: false });
		expect(hiddenLines["hue-wards-line"]).toBe(false);
		expect(hiddenLines["hue-wards-fill"]).toBe(true);
	});

	test("roads detail by zoom and alleys only appear at street level", () => {
		const layers = wemapLayers();
		const alley = layers.find((layer) => layer.id === "hue-roads-alley");
		const street = layers.find((layer) => layer.id === "hue-roads-street");
		expect(alley?.minzoom).toBe(14);
		expect(street?.minzoom).toBe(12);
		expect(JSON.stringify(alley?.filter)).toContain("alley");
	});

	test("bounds cover the city and fall back to wards", () => {
		expect(wemapBounds(data.city)).toEqual([107.55, 16.42, 107.6, 16.48]);
		expect(wemapCityBounds({ wards: data.wards })).toEqual([
			107.55, 16.42, 107.6, 16.48,
		]);
		expect(wemapBounds(undefined)).toBeNull();
		expect(wemapFitOptions([107.55, 16.42, 107.6, 16.48]).bounds).toEqual([
			[107.55, 16.42],
			[107.6, 16.48],
		]);
	});

	test("clicks resolve the original feature by properties.id", () => {
		const found = wemapFindFeature(data, "pois", "osm-node/1");
		expect(found?.properties?.name).toBe("Chợ Đông Ba");
		expect(wemapFindFeature(data, "pois", "missing")).toBeNull();
	});
});
