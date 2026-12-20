import { describe, expect, test } from "bun:test";
import type { StyleSpecification } from "maplibre-gl";
import {
	type HueBasemapStyle,
	hueBasemapPalettes,
	hueDarkFallbackPaint,
	hueModeStyle,
} from "../../src/features/hue/hue-basemap";
import {
	hueAtlasInkPalette,
	hueHuongGiangPalette,
} from "../../src/features/hue/hue-map-palette";
import {
	wemapDarkFillOpacity,
	wemapDefaultFillOpacity,
	wemapFillColorExpression,
	wemapFillOpacity,
	wemapLayers,
	wemapWardFillOpacity,
	wemapWardLabelPaint,
} from "../../src/features/hue/wemap-map";

/**
 * FIX-04: the `Tối (Heatmap)` mode has to be dark at every zoom. Two things
 * kept it bright: a proxied layer the six roles did not name kept the vendor's
 * own fill, and the ward choropleth painted its population bands at 0.82 over
 * the dark canvas. Both are pinned here, on the style and on the layer.
 */

type LayerSpec = {
	id: string;
	type: string;
	source?: string;
	"source-layer"?: string;
	minzoom?: number;
	paint?: Record<string, unknown>;
};

/** A proxied style with two layers no role covers, plus one of each known role. */
const style = {
	version: 8,
	sources: {
		openmaptiles: {
			type: "vector",
			tiles: ["/api/site-visit/wemap/data/vietnam/{z}/{x}/{y}.pbf"],
			maxzoom: 14,
		},
	},
	layers: [
		{
			id: "water",
			type: "fill",
			source: "openmaptiles",
			"source-layer": "water",
			paint: { "fill-color": "hsl(210, 67%, 85%)" },
		},
		{
			id: "highway-primary",
			type: "line",
			source: "openmaptiles",
			"source-layer": "transportation",
			paint: { "line-color": "#ffffff" },
		},
		// Neither id nor source-layer is named by a role: the mid-zoom pale patch.
		{
			id: "aeroway-runway",
			type: "fill",
			source: "openmaptiles",
			"source-layer": "aeroway-apron",
			paint: { "fill-color": "#e8e4dc", "fill-opacity": 0.9 },
		},
		{
			id: "label-path",
			type: "line",
			source: "openmaptiles",
			"source-layer": "guideway",
			paint: { "line-color": "#cbd5e1" },
		},
	],
} as unknown as StyleSpecification;

const basemap: HueBasemapStyle = {
	sources: { openmaptiles: style.sources.openmaptiles },
	layers: style.layers,
};

const paintOf = (layers: unknown[], id: string) =>
	(layers.find((layer) => (layer as LayerSpec).id === id) as LayerSpec).paint;

const layerOf = (id: string): LayerSpec | undefined =>
	wemapLayers().find((item) => item.id === id) as LayerSpec | undefined;

describe("FIX-04 an unnamed basemap layer turns dark too", () => {
	test("an unmatched fill and line take the dark tones, not the vendor colour", () => {
		const dark = hueModeStyle(basemap, "dark");
		expect(paintOf(dark.layers, "aeroway-runway")?.["fill-color"]).toBe(
			hueDarkFallbackPaint.fill,
		);
		expect(paintOf(dark.layers, "label-path")?.["line-color"]).toBe(
			hueDarkFallbackPaint.line,
		);
		// The fallback keeps everything else the layer said, e.g. its opacity.
		expect(paintOf(dark.layers, "aeroway-runway")?.["fill-opacity"]).toBe(0.9);
	});

	test("the named roles still win over the fallback", () => {
		const dark = hueModeStyle(basemap, "dark");
		expect(paintOf(dark.layers, "water")?.["fill-color"]).toBe(
			hueBasemapPalettes.dark.water,
		);
		expect(paintOf(dark.layers, "highway-primary")?.["line-color"]).toBe(
			hueBasemapPalettes.dark.road,
		);
	});

	test("the fallback is darkness, and the dark canvas stays the ink atlas ground", () => {
		const luminance = (hex: string) =>
			Number.parseInt(hex.slice(1, 3), 16) +
			Number.parseInt(hex.slice(3, 5), 16) +
			Number.parseInt(hex.slice(5, 7), 16);
		for (const tone of [hueDarkFallbackPaint.fill, hueDarkFallbackPaint.line])
			expect(luminance(tone)).toBeLessThan(300);
		expect(hueBasemapPalettes.dark.background).toBe(hueAtlasInkPalette.paper);
		expect(luminance(hueDarkFallbackPaint.fill)).toBeGreaterThan(
			luminance(hueBasemapPalettes.dark.background),
		);
	});

	test("the bright and minimal modes keep the vendor paint untouched", () => {
		for (const mode of ["light", "minimal"] as const) {
			const proxied = hueModeStyle(basemap, mode);
			expect(paintOf(proxied.layers, "label-path")?.["line-color"]).toBe(
				"#cbd5e1",
			);
		}
		expect(
			paintOf(hueModeStyle(basemap, "light").layers, "aeroway-runway"),
		).toEqual({ "fill-color": "#e8e4dc", "fill-opacity": 0.9 });
	});
});

describe("FIX-04 the choropleth yields to the dark canvas", () => {
	test("the ward fill drops to a faint wash in dark mode only", () => {
		expect(wemapDarkFillOpacity).toBeLessThanOrEqual(0.2);
		expect(wemapWardFillOpacity(undefined, "dark")).toBe(wemapDarkFillOpacity);
		// Opacity 1 from the ward controls cannot overrule the mode.
		expect(wemapWardFillOpacity(1, "dark")).toBe(wemapDarkFillOpacity);
		// The dark mode never raises a faint page opacity either.
		expect(wemapWardFillOpacity(0.05, "dark")).toBe(0.05);
	});

	test("every other mode keeps the opacity the page asked for", () => {
		for (const mode of ["light", "3d", "minimal"] as const) {
			expect(wemapWardFillOpacity(1, mode)).toBe(1);
			expect(wemapWardFillOpacity(0.25, mode)).toBe(0.25);
			expect(wemapWardFillOpacity(undefined, mode)).toBe(
				wemapDefaultFillOpacity,
			);
		}
		// The clamp still applies: a nonsense number is the default, not dark mode.
		expect(wemapWardFillOpacity(Number.NaN, "light")).toBe(wemapFillOpacity());
	});

	test("dark mode preserves the selected metric rather than flattening the atlas", () => {
		expect(wemapFillColorExpression("dark")).toEqual([
			"coalesce",
			["get", "fillColor"],
			hueAtlasInkPalette.wardFallback,
		]);
	});

	test("ward names turn light on a dark basemap, dark on a bright one", () => {
		expect(wemapWardLabelPaint("dark")).toEqual({
			"text-color": hueAtlasInkPalette.ink,
			"text-halo-color": hueAtlasInkPalette.paper,
		});
		for (const mode of ["light", "3d"] as const)
			expect(wemapWardLabelPaint(mode)).toEqual({
				"text-color": hueHuongGiangPalette.wardLabel,
				"text-halo-color": hueHuongGiangPalette.wardLabelHalo,
			});
		expect(wemapWardLabelPaint("minimal")).toEqual({
			"text-color": "#0f2f45",
			"text-halo-color": "#ffffff",
		});
	});

	test("the layer itself ships the bright paint the mode overrides", () => {
		const label = layerOf("hue-wards-label");
		expect(label?.paint?.["text-color"]).toBe(hueHuongGiangPalette.wardLabel);
		expect(label?.paint?.["text-halo-color"]).toBe(
			hueHuongGiangPalette.wardLabelHalo,
		);
		// The halo width stays, so a light label keeps its outline in either mode.
		expect(label?.paint?.["text-halo-width"]).toBe(1.8);
		const fill = layerOf("hue-wards-fill");
		expect(fill?.paint?.["fill-opacity"]).toBe(wemapDefaultFillOpacity);
	});
});
