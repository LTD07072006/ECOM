import { describe, expect, test } from "bun:test";
import type { StyleSpecification } from "maplibre-gl";
import {
	type HueBasemapStyle,
	hueBasemapPalettes,
	hueBuildingExtrusionLayer,
	hueModeStyle,
} from "../../src/features/hue/hue-basemap";
import { colors, type Layer } from "../../src/features/hue/model";
import {
	wemapHitLayers,
	wemapLabelZoom,
	wemapLayerDatasets,
	wemapLayers,
	wemapLayerVisibility,
	wemapRoadInk,
} from "../../src/features/hue/wemap-map";

/**
 * Street hierarchy, ward boundaries and label legibility of the `/hue` data
 * layers. The basemap is drawn *under* the ward choropleth, so the data network
 * is the only thing that separates two streets at core zoom: these tests pin the
 * weight ladder, the casing under the thoroughfares, the ward rim and the point
 * label ink that makes the core readable.
 */

type LayerSpec = {
	id: string;
	type: string;
	source?: string;
	minzoom?: number;
	filter?: unknown;
	layout?: Record<string, unknown>;
	paint?: Record<string, unknown>;
};

const allVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

const layer = (id: string): LayerSpec | undefined =>
	wemapLayers().find((item) => item.id === id) as LayerSpec | undefined;

/** Sum of the RGB channels, the cheap "is this lighter" reading used below. */
const luminance = (hex: string) => {
	const value = hex.replace("#", "");
	const full =
		value.length === 3
			? value
					.split("")
					.map((part) => part + part)
					.join("")
			: value;
	return (
		Number.parseInt(full.slice(0, 2), 16) +
		Number.parseInt(full.slice(2, 4), 16) +
		Number.parseInt(full.slice(4, 6), 16)
	);
};

/** Every zoom stop of an `interpolate` width/size expression, ascending. */
function zoomStops(expression: unknown): number[] {
	if (!Array.isArray(expression)) return [];
	const [operator, ...args] = expression as unknown[];
	if (operator !== "interpolate") return [];
	const stops: number[] = [];
	for (let index = 2; index < args.length; index += 2)
		stops.push(args[index] as number);
	return stops;
}

/**
 * The value of the width/size expressions the road and label layers use, at one
 * zoom. Only the literals in this file's specs are evaluated: `interpolate`,
 * `+` and `*`, so an expression the specs never build throws instead of
 * silently reading as zero.
 */
function valueAt(expression: unknown, zoom: number): number {
	if (typeof expression === "number") return expression;
	if (!Array.isArray(expression))
		throw new Error(`not a numeric expression: ${JSON.stringify(expression)}`);
	const [operator, ...args] = expression as unknown[];
	if (operator === "+")
		return args.reduce<number>((total, item) => total + valueAt(item, zoom), 0);
	if (operator === "*")
		return args.reduce<number>((total, item) => total * valueAt(item, zoom), 1);
	if (operator === "interpolate") {
		const stops: Array<[number, number]> = [];
		for (let index = 2; index < args.length; index += 2)
			stops.push([args[index] as number, valueAt(args[index + 1], zoom)]);
		if (!stops.length) throw new Error("interpolate without stops");
		if (zoom <= stops[0][0]) return stops[0][1];
		for (let index = 1; index < stops.length; index += 1) {
			const [from, fromValue] = stops[index - 1];
			const [to, toValue] = stops[index];
			if (zoom > to) continue;
			const ratio = to === from ? 0 : (zoom - from) / (to - from);
			return fromValue + ratio * (toValue - fromValue);
		}
		return stops[stops.length - 1][1];
	}
	throw new Error(`unsupported expression: ${JSON.stringify(operator)}`);
}

const widthAt = (id: string, zoom: number) => {
	const spec = layer(id);
	if (!spec) throw new Error(`missing layer ${id}`);
	return valueAt(spec.paint?.["line-width"], zoom);
};

describe("street hierarchy", () => {
	test("the class ladder keeps a thoroughfare above a street above an alley", () => {
		// An alley has no width below its own minzoom, so the three-way ladder only
		// means something from the street level up.
		for (const zoom of [14, 16]) {
			const thoroughfare = widthAt("hue-roads-thoroughfare", zoom);
			const street = widthAt("hue-roads-street", zoom);
			const alley = widthAt("hue-roads-alley", zoom);
			expect(thoroughfare).toBeGreaterThan(street);
			expect(street).toBeGreaterThan(alley);
		}
		// At the overview a thoroughfare still outranks the residential grid.
		expect(widthAt("hue-roads-thoroughfare", 12)).toBeGreaterThan(
			widthAt("hue-roads-street", 12),
		);
	});

	test("a street still reads over the ward fill it crosses", () => {
		// 0.65 opacity over a saturated 0.82 fill washed the grid out at core zoom.
		expect(
			Number(layer("hue-roads-street")?.paint?.["line-opacity"]),
		).toBeGreaterThanOrEqual(0.8);
		// ... and a residential street is not a one-pixel hairline at z14.
		expect(widthAt("hue-roads-street", 14)).toBeGreaterThanOrEqual(1);
	});

	test("the thoroughfares carry a casing, drawn under them", () => {
		const casing = layer("hue-roads-casing");
		expect(casing?.type).toBe("line");
		expect(casing?.source).toBe("hue-roads");
		// The SDK rejects zoom beneath an arithmetic operator.
		expect(zoomStops(casing?.paint?.["line-width"])).toEqual(
			zoomStops(layer("hue-roads-thoroughfare")?.paint?.["line-width"]),
		);
		// The same kinds the thoroughfare stroke draws, so the rim hugs its line.
		expect(JSON.stringify(casing?.filter)).toBe(
			JSON.stringify(layer("hue-roads-thoroughfare")?.filter),
		);
		const ids = wemapLayers().map((item) => item.id);
		expect(ids.indexOf("hue-roads-casing")).toBe(
			ids.indexOf("hue-roads-thoroughfare") - 1,
		);
		// Wider than the carriageway at every zoom, so a rim stays visible.
		for (const zoom of [8, 12, 16])
			expect(widthAt("hue-roads-casing", zoom)).toBeGreaterThanOrEqual(
				widthAt("hue-roads-thoroughfare", zoom) + 1.5,
			);
	});

	test("the casing follows the roads switch and never answers a click", () => {
		const off = wemapLayerVisibility({ ...allVisible, roads: false });
		expect(off["hue-roads-casing"]).toBe(false);
		expect(wemapLayerVisibility(allVisible)["hue-roads-casing"]).toBe(true);
		// A rim is paint, not data: it is not in the pick map and not queryable.
		expect(wemapLayerDatasets()).not.toHaveProperty("hue-roads-casing");
		expect(wemapHitLayers(allVisible)).not.toContain("hue-roads-casing");
	});
});

describe("road ink per basemap mode", () => {
	test("the bright mode keeps the legend colours", () => {
		const ink = wemapRoadInk("light");
		expect(ink.thoroughfare).toBe(colors.roads);
		expect(ink.alley).toBe(colors.alley);
		// A casing is the dark rim of its line, never lighter than it.
		expect(luminance(ink.casing)).toBeLessThan(luminance(ink.thoroughfare));
	});

	test("the dark mode separates the classes instead of one flat tone", () => {
		const ink = wemapRoadInk("dark");
		const tones = [ink.thoroughfare, ink.street, ink.alley];
		expect(new Set(tones).size).toBe(tones.length);
		// The street tone is not the ward wash the choropleth paints in this mode,
		// which erased the class difference over the washing fill.
		expect(ink.street).not.toBe(hueBasemapPalettes.dark.boundary);
		expect(ink.street).not.toBe("#334155");
		expect(ink.street).not.toBe(hueBasemapPalettes.dark.land);
		// Every road tone stays above the dark canvas, so none disappears in it.
		const canvas = luminance(hueBasemapPalettes.dark.background ?? "#000000");
		for (const tone of tones) expect(luminance(tone)).toBeGreaterThan(canvas);
	});

	test("the spec ships the bright ink and the casing keeps its own tone", () => {
		expect(layer("hue-roads-thoroughfare")?.paint?.["line-color"]).toBe(
			wemapRoadInk("light").thoroughfare,
		);
		expect(layer("hue-roads-casing")?.paint?.["line-color"]).toBe(
			wemapRoadInk("light").casing,
		);
	});
});

describe("ward fill and boundary", () => {
	test("the ward rim is heavier than the wash it encloses", () => {
		const line = layer("hue-wards-line");
		expect(Number(line?.paint?.["line-opacity"])).toBeGreaterThanOrEqual(0.75);
		expect(widthAt("hue-wards-line", 14)).toBeGreaterThanOrEqual(1.6);
		// Still a boundary, not a route: the selected outline stays the heavier mark.
		expect(widthAt("hue-wards-line", 14)).toBeLessThan(
			widthAt("hue-selected-wards-line", 14),
		);
	});

	test("the fill keeps the population contract it is read through", () => {
		const fill = layer("hue-wards-fill");
		expect(fill?.paint?.["fill-opacity"]).toBeGreaterThan(0);
		expect(JSON.stringify(fill?.paint?.["fill-color"])).toContain("fillColor");
	});
});

describe("label legibility", () => {
	test("a company name is sized inside the zoom range it is drawn over", () => {
		// The layer starts at 15.5, so a ramp that stops at 13 pinned every name
		// to its largest step: the biggest label at the zoom with the most names.
		const stops = zoomStops(layer("hue-companies-name")?.layout?.["text-size"]);
		expect(stops.length).toBeGreaterThanOrEqual(2);
		for (const stop of stops)
			expect(stop).toBeGreaterThanOrEqual(wemapLabelZoom.companies);
		const size = layer("hue-companies-name")?.layout?.["text-size"];
		expect(valueAt(size, wemapLabelZoom.companies)).toBeLessThan(
			valueAt(size, wemapLabelZoom.companies + 2),
		);
	});

	test("a point name keeps a halo wide enough for the busy core", () => {
		for (const id of ["hue-pois-name", "hue-companies-name"]) {
			const paint = layer(id)?.paint ?? {};
			expect(Number(paint["text-halo-width"])).toBeGreaterThanOrEqual(2);
			expect(String(paint["text-halo-color"])).not.toBe("");
		}
	});

	test("street names stay legible over the fill", () => {
		const paint = layer("hue-roads-label")?.paint ?? {};
		expect(Number(paint["text-halo-width"])).toBeGreaterThanOrEqual(1.6);
		expect(Number(layer("hue-roads-label")?.minzoom)).toBe(
			wemapLabelZoom.streets,
		);
	});
});

describe("3D blocks read as depth", () => {
	test("a building block is tinted by its own height, never one flat tone", () => {
		const spec = hueBuildingExtrusionLayer(
			"openmaptiles",
		) as unknown as LayerSpec;
		const color = spec.paint?.["fill-extrusion-color"];
		expect(Array.isArray(color)).toBe(true);
		expect(JSON.stringify(color)).toContain("render_height");
		// Taller blocks catch more light, so the massing reads without labels.
		const stops = (color as unknown[])
			.filter((item): item is string => typeof item === "string")
			.filter((item) => item.startsWith("#"));
		expect(stops.length).toBeGreaterThanOrEqual(2);
		expect(luminance(stops[stops.length - 1])).toBeGreaterThan(
			luminance(stops[0]),
		);
	});
});

describe("a dark basemap never paints a building edge as a roof", () => {
	/** A proxied style with one building fill and one building outline stroke. */
	const style = {
		version: 8,
		sources: {
			openmaptiles: {
				type: "vector",
				tiles: ["/api/site-visit/wemap/data/vietnam/{z}/{x}/{y}.pbf"],
			},
		},
		layers: [
			{
				id: "building",
				type: "fill",
				source: "openmaptiles",
				"source-layer": "building",
				paint: { "fill-color": "#d9d0c9" },
			},
			{
				id: "building-outline",
				type: "line",
				source: "openmaptiles",
				"source-layer": "building",
				paint: { "line-color": "#c0b7ae" },
			},
		],
	} as unknown as StyleSpecification;

	const proxied: HueBasemapStyle = {
		sources: { openmaptiles: style.sources.openmaptiles },
		layers: style.layers,
	};

	const paintOf = (layers: unknown[], id: string) =>
		(layers.find((item) => (item as LayerSpec).id === id) as LayerSpec).paint;

	test("the dark mode gives the stroke the building outline role", () => {
		const dark = hueModeStyle(proxied, "dark");
		expect(paintOf(dark.layers, "building")?.["fill-color"]).toBe(
			hueBasemapPalettes.dark.building,
		);
		expect(paintOf(dark.layers, "building-outline")?.["line-color"]).toBe(
			hueBasemapPalettes.dark.buildingOutline,
		);
	});

	test("the minimal mode follows the same roles", () => {
		const minimal = hueModeStyle(proxied, "minimal");
		expect(paintOf(minimal.layers, "building-outline")?.["line-color"]).toBe(
			hueBasemapPalettes.minimal.buildingOutline,
		);
	});
});
