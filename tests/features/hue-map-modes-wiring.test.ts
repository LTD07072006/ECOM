import { describe, expect, test } from "bun:test";
import {
	type HueBasemapStyle,
	hueBasemapPalettes,
	hueBuildingExtrusionMinZoom,
	hueWardExtrusionMaxZoom,
	hueWardExtrusionMinZoom,
} from "../../src/features/hue/hue-basemap";
import {
	hueBasemapPlan,
	hueLandmarkBuildingFilter,
	hueBuildingSourceId,
	hueWardExtrusionSourceId,
	hueWardHeightExpression,
	wemapLayers,
} from "../../src/features/hue/wemap-map";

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

/** A trimmed proxied style: the geometry layers a mode repaints, plus buildings. */
const base = {
	sources: {
		openmaptiles: {
			type: "vector",
			tiles: ["/api/site-visit/wemap/data/vietnam/{z}/{x}/{y}.pbf"],
		},
	},
	layers: [
		{
			id: "water",
			type: "fill",
			source: "openmaptiles",
			"source-layer": "water",
			paint: { "fill-color": "#9ecae1" },
		},
		{
			id: "park",
			type: "fill",
			source: "openmaptiles",
			"source-layer": "park",
			paint: { "fill-color": "#d9ead3" },
		},
		{
			id: "transportation",
			type: "line",
			source: "openmaptiles",
			"source-layer": "transportation",
			paint: { "line-color": "#ffffff" },
		},
		{
			id: "building",
			type: "fill",
			source: "openmaptiles",
			"source-layer": "building",
			paint: { "fill-color": "#d9d0c9" },
		},
	],
} as unknown as HueBasemapStyle;

const layerOf = (layers: HueBasemapStyle["layers"], id: string) =>
	layers.find((layer) => layer.id === id) as unknown as LayerSpec | undefined;

const paintOf = (layers: HueBasemapStyle["layers"], id: string) =>
	layerOf(layers, id)?.paint;

describe("basemap mode plan", () => {
	test("light keeps every geometry layer and stays flat", () => {
		const plan = hueBasemapPlan("wemap", "light", base);
		expect(plan.layers).toHaveLength(base.layers.length);
		expect(paintOf(plan.layers, "water")?.["fill-color"]).toBe(
			hueBasemapPalettes.light.water,
		);
		expect(paintOf(plan.layers, "transportation")?.["line-color"]).toBe(
			hueBasemapPalettes.light.road,
		);
		expect(plan.extrusions).toHaveLength(0);
		expect(plan.camera).toEqual({ pitch: 0, bearing: 0 });
	});

	test("dark repaints the same layers and invents no source", () => {
		const plan = hueBasemapPlan("wemap", "dark", base);
		expect(plan.layers).toHaveLength(base.layers.length);
		expect(paintOf(plan.layers, "water")?.["fill-color"]).toBe(
			hueBasemapPalettes.dark.water,
		);
		expect(paintOf(plan.layers, "building")?.["fill-color"]).toBe(
			hueBasemapPalettes.dark.building,
		);
		expect(plan.extrusions).toHaveLength(0);
		expect(plan.camera).toEqual({ pitch: 0, bearing: 0 });
	});

	test("3d stands the ward blocks on the local source and tilts the camera", () => {
		const plan = hueBasemapPlan("wemap", "3d", base);
		expect(plan.camera).toEqual({ pitch: 60, bearing: -18 });
		const wards = plan.extrusions[0] as unknown as LayerSpec;
		expect(wards.id).toBe("hue-wards-extrusion");
		// Local GeoJSON, so the blocks survive a basemap failure.
		expect(wards.source).toBe(hueWardExtrusionSourceId);
		expect(wards.minzoom).toBe(hueWardExtrusionMinZoom);
		expect(wards.maxzoom).toBe(hueWardExtrusionMaxZoom);
		expect(JSON.stringify(wards.paint)).toContain("hueHeight");
		const buildings = plan.extrusions[1] as unknown as LayerSpec;
		expect(buildings.id).toBe("hue-buildings-extrusion");
		// The proxied tile the source already fetched, overscaled above its maxzoom.
		expect(buildings.source).toBe("openmaptiles");
		expect(buildings["source-layer"]).toBe("building");
		expect(buildings.minzoom).toBe(hueBuildingExtrusionMinZoom);
		expect(buildings.maxzoom).toBeUndefined();
		expect(JSON.stringify(buildings.paint)).toContain("render_height");
	});

	test("the gate replaces overlapping buildings on both basemaps", () => {
		for (const field of ["render_height", "levels"] as const) {
			expect(hueLandmarkBuildingFilter(field)).toEqual([
				"all",
				[">", ["to-number", ["get", field], 0], 0],
				[
					">",
					[
						"distance",
						{ type: "Point", coordinates: [107.5791654, 16.4677071] },
					],
					12,
				],
			]);
		}
	});

	test("an unavailable basemap still draws the local ward blocks", () => {
		for (const kind of ["wemap", "local"] as const) {
			const plan = hueBasemapPlan(kind, "3d", null);
			expect(plan.layers).toHaveLength(0);
			expect(plan.extrusions.map((layer) => layer.id)).toEqual([
				"hue-wards-extrusion",
			]);
			expect(plan.camera.pitch).toBe(60);
		}
	});

	test("the plain local basemap draws nothing and rests the camera", () => {
		for (const mode of ["light", "dark", "minimal"] as const) {
			const plan = hueBasemapPlan("local", mode, base);
			expect(plan.layers).toHaveLength(0);
			expect(plan.extrusions).toHaveLength(0);
			expect(plan.camera).toEqual({ pitch: 0, bearing: 0 });
		}
	});

	test("a mode never reuses a data layer id", () => {
		const dataIds = new Set(wemapLayers().map((layer) => layer.id));
		for (const mode of ["light", "dark", "3d", "minimal"] as const) {
			const plan = hueBasemapPlan("wemap", mode, base);
			const ids = [...plan.layers, ...plan.extrusions].map((layer) => layer.id);
			expect(new Set(ids).size).toBe(ids.length);
			for (const id of ids) expect(dataIds.has(id)).toBe(false);
		}
	});
});

describe("3D block heights", () => {
	test("the real density height is scaled, never replaced", () => {
		const expression = hueWardHeightExpression();
		// The SDK rejects `zoom` anywhere but the top-level interpolation input.
		expect(expression[0]).toBe("interpolate");
		// Exponential base ½: the factor halves per zoom level, so a block keeps one
		// screen height instead of becoming a wall at street zoom.
		expect(expression[1]).toEqual(["exponential", 0.5]);
		expect(expression[2]).toEqual(["zoom"]);
		expect(JSON.stringify(expression).match(/"zoom"/g)).toHaveLength(1);
		expect(expression[3]).toBe(hueWardExtrusionMinZoom);
		expect(expression[5]).toBe(hueWardExtrusionMaxZoom);
		const cityStop = expression[4] as unknown[];
		const streetStop = expression[6] as unknown[];
		expect(cityStop[0]).toBe("*");
		expect(streetStop[0]).toBe("*");
		for (const stop of [cityStop, streetStop])
			expect(JSON.stringify(stop[1])).toContain("hueHeight");
		const cityFactor = Number(cityStop[2]);
		const streetFactor = Number(streetStop[2]);
		// Halving per level over the block range is what keeps the screen height.
		const levels = hueWardExtrusionMaxZoom - hueWardExtrusionMinZoom;
		expect(cityFactor / streetFactor).toBeCloseTo(2 ** levels);
		const progress = (0.5 - 1) / (0.5 ** levels - 1);
		expect(cityFactor + progress * (streetFactor - cityFactor)).toBeCloseTo(
			cityFactor / 2,
		);
		expect(cityFactor).toBeGreaterThan(1);
	});

	test("a missing height draws flat instead of guessing one", () => {
		const coalesce = (
			hueWardHeightExpression()[4] as unknown[]
		)[1] as unknown[];
		expect(coalesce[0]).toBe("coalesce");
		expect(coalesce.at(-1)).toBe(0);
	});
});

describe("3D building source", () => {
	test("names the proxied vector source that carries buildings", () => {
		expect(hueBuildingSourceId(base)).toBe("openmaptiles");
	});

	test("refuses a style that is absent or references a missing source", () => {
		expect(hueBuildingSourceId(null)).toBeUndefined();
		const orphan = {
			sources: {},
			layers: [
				{
					id: "building",
					type: "fill",
					source: "openmaptiles",
					"source-layer": "building",
				},
			],
		} as unknown as HueBasemapStyle;
		expect(hueBuildingSourceId(orphan)).toBeUndefined();
	});
});
