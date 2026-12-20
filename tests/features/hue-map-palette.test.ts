import { describe, expect, test } from "bun:test";
import type { StyleSpecification } from "maplibre-gl";
import {
	applyImperialHueStyle,
	IMPERIAL_HUE_PALETTE,
} from "../../src/features/hue/engines/imperial-hue-style";
import {
	type HueBasemapStyle,
	hueBasemapPalettes,
	hueModeStyle,
} from "../../src/features/hue/hue-basemap";
import {
	hueAtlasInkPalette,
	hueCoDoPalette,
	hueHuongGiangPalette,
} from "../../src/features/hue/hue-map-palette";
import {
	hueLocalContextLayerIds,
	hueLocalContextLayers,
	hueLocalContextPaint,
} from "../../src/features/hue/local-context";
import type { WemapMap } from "../../src/features/hue/wemap-map";
import {
	hueBackdropColor,
	hueDarkOverviewPaint,
	wemapCityLineColor,
	wemapFillColorExpression,
	wemapRoadInk,
	wemapWardLabelPaint,
} from "../../src/features/hue/wemap-map";

/**
 * Integrated real-map palette: Hương Giang light (jade water + subtle violet),
 * Huế Atlas ink dark hierarchy, and Cố đô paper/son/gold on Heritage in 2D and
 * 3D without fabricated ward extrusions. Provider colours on unmapped roles and
 * the analytical pages' own colour model stay untouched.
 */

type LayerSpec = {
	id: string;
	type?: string;
	source?: string;
	"source-layer"?: string;
	paint?: Record<string, unknown>;
	layout?: Record<string, unknown>;
};

const luminance = (hex: string): number => {
	const value = hex.replace("#", "");
	const [r, g, b] = [0, 2, 4].map((offset) =>
		Number.parseInt(value.slice(offset, offset + 2), 16),
	);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const providerStyle = {
	version: 8,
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
			paint: { "fill-color": "#a0c8f0" },
		},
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
		{
			id: "landcover-sand",
			type: "fill",
			source: "openmaptiles",
			"source-layer": "landcover",
			paint: { "fill-color": "rgba(245, 238, 188, 1)" },
		},
		{
			id: "boundary-land-level-4",
			type: "line",
			source: "openmaptiles",
			"source-layer": "boundary",
			paint: { "line-color": "#9e9cab" },
		},
	],
} as unknown as StyleSpecification;

const providerBasemap: HueBasemapStyle = {
	sources: providerStyle.sources as HueBasemapStyle["sources"],
	layers: providerStyle.layers,
};

const paintOf = (style: HueBasemapStyle, id: string) =>
	(style.layers.find((layer) => layer.id === id) as LayerSpec | undefined)
		?.paint;

function colorAt(paint: unknown, zoom: number): string | undefined {
	if (typeof paint === "string") return paint;
	if (!Array.isArray(paint)) return undefined;
	const [operator, , input, ...rest] = paint as unknown[];
	if (
		operator !== "interpolate" ||
		!Array.isArray(input) ||
		input[0] !== "zoom"
	)
		return undefined;
	for (let index = 0; index < rest.length; index += 2)
		if (rest[index] === zoom) return rest[index + 1] as string;
	return undefined;
}

type FakeMap = WemapMap & {
	layers: Map<string, LayerSpec>;
	sources: Map<string, { data?: unknown; setData?: unknown }>;
	paintCalls: { id: string; prop: string; value: unknown }[];
	layoutCalls: { id: string; prop: string; value: unknown }[];
	addedLayers: LayerSpec[];
	easeCalls: Record<string, unknown>[];
};

function fakeMap(): FakeMap {
	const layers = new Map<string, LayerSpec>();
	const sources = new Map<string, { data?: unknown; setData?: unknown }>();
	for (const id of [
		"hue-background",
		"hue-local-water-fill",
		"hue-local-waterway-line",
		"hue-local-water-name",
		"hue-local-building-fill",
		"hue-local-street-name",
		"hue-local-alley-name",
		"hue-wards-line",
		"hue-city-line",
		"hue-wards-label",
		"hue-roads-thoroughfare",
		"hue-roads-street",
		"hue-roads-casing",
		"hue-roads-alley",
	])
		layers.set(id, { id, type: "background", paint: {} });
	sources.set("hue-wards", {
		data: { type: "FeatureCollection", features: [] },
	});
	const map = {
		layers,
		sources,
		paintCalls: [] as FakeMap["paintCalls"],
		layoutCalls: [] as FakeMap["layoutCalls"],
		addedLayers: [] as LayerSpec[],
		easeCalls: [] as Record<string, unknown>[],
		getLayer: (id: string) => layers.get(id),
		getSource: (id: string) => sources.get(id),
		addSource: (id: string, source: { data?: unknown }) => {
			sources.set(id, { data: source.data, setData: () => {} });
		},
		addLayer: (spec: LayerSpec, before?: string) => {
			void before;
			map.addedLayers.push(spec);
			layers.set(spec.id, spec);
		},
		setPaintProperty: (id: string, prop: string, value: unknown) => {
			map.paintCalls.push({ id, prop, value });
		},
		setLayoutProperty: (id: string, prop: string, value: unknown) => {
			map.layoutCalls.push({ id, prop, value });
		},
		easeTo: (options: Record<string, unknown>) => {
			map.easeCalls.push(options);
		},
	};
	return map as unknown as FakeMap;
}

describe("Hương Giang light palette", () => {
	test("uses jade water and subtle violet for the light hierarchy", () => {
		expect(hueBasemapPalettes.light.water).toBe(hueHuongGiangPalette.water);
		expect(hueBasemapPalettes.light.water).not.toBe("#9ecae1");
		expect(hueLocalContextPaint("light").water).toBe(
			hueHuongGiangPalette.water,
		);
		expect(hueLocalContextPaint("light").alley).toBe(
			hueHuongGiangPalette.alley,
		);
		expect(hueLocalContextPaint("light").alley).not.toBe("#8a2f5b");
		expect(hueLocalContextPaint("light").street).toBe(
			hueHuongGiangPalette.street,
		);
		const alley = hueLocalContextLayers("light", {
			roadsSource: "hue-roads",
		}).find(
			(layer) => (layer as LayerSpec).id === hueLocalContextLayerIds.alleyLabel,
		) as LayerSpec | undefined;
		expect(alley?.paint?.["text-color"]).toBe(hueHuongGiangPalette.alley);
	});

	test("recolours the jade water on provider tiles while preserving the vendor roles", () => {
		const style = hueModeStyle(providerBasemap, "light");
		expect(paintOf(style, "water")?.["fill-color"]).toBe(
			hueHuongGiangPalette.water,
		);
		// Null roles keep the provider's own paint, never a blanket overlay.
		expect(paintOf(style, "building")?.["fill-color"]).toBe("#d9d0c9");
		expect(paintOf(style, "building-outline")?.["line-color"]).toBe("#c0b7ae");
		expect(paintOf(style, "landcover-sand")?.["fill-color"]).toBe(
			"rgba(245, 238, 188, 1)",
		);
		expect(paintOf(style, "boundary-land-level-4")?.["line-color"]).toBe(
			"#9e9cab",
		);
	});

	test("keeps analytical road colours and the minimal basemap untouched", () => {
		for (const mode of ["light", "minimal"] as const) {
			const style = hueModeStyle(providerBasemap, mode);
			if (mode === "minimal") {
				expect(paintOf(style, "water")?.["fill-color"]).toBe(
					hueBasemapPalettes.minimal.water,
				);
				expect(paintOf(style, "building")?.["fill-color"]).toBe(
					hueBasemapPalettes.minimal.building,
				);
			}
		}
		expect(wemapRoadInk("light").thoroughfare).toBe("#a36126");
		expect(wemapRoadInk("light").alley).toBe("#c22e62");
	});
});

describe("Huế Atlas ink dark hierarchy", () => {
	test("uses the ink atlas ground, pale ink labels and cyan river", () => {
		expect(hueAtlasInkPalette.paper).toBe("#102632");
		expect(hueBasemapPalettes.dark.background).toBe(hueAtlasInkPalette.paper);
		expect(hueBasemapPalettes.dark.water).toBe(hueAtlasInkPalette.water);
		expect(hueBackdropColor("dark")).toBe(hueAtlasInkPalette.paper);
		expect(wemapWardLabelPaint("dark")).toEqual({
			"text-color": hueAtlasInkPalette.ink,
			"text-halo-color": hueAtlasInkPalette.paper,
		});
		expect(hueLocalContextPaint("dark").street).toBe(hueAtlasInkPalette.ink);
		expect(hueLocalContextPaint("dark").alley).toBe(
			hueAtlasInkPalette.alleyLabel,
		);
	});

	test("keeps a distinct, readable street hierarchy above the ink canvas", () => {
		const ink = wemapRoadInk("dark");
		expect(new Set([ink.thoroughfare, ink.street, ink.alley]).size).toBe(3);
		const canvas = luminance(hueAtlasInkPalette.paper);
		for (const tone of [ink.thoroughfare, ink.street, ink.alley])
			expect(luminance(tone)).toBeGreaterThan(canvas);
		expect(luminance(ink.thoroughfare)).toBeGreaterThan(luminance(ink.street));
		expect(luminance(ink.thoroughfare)).toBeGreaterThan(luminance(ink.casing));
		expect(ink.street).not.toBe(hueBasemapPalettes.dark.boundary);
		expect(ink.street).not.toBe(hueBasemapPalettes.dark.land);
		expect(hueDarkOverviewPaint.wardLine).toBe(
			hueAtlasInkPalette.overviewWardLine,
		);
		expect(hueDarkOverviewPaint.thoroughfare).toBe(
			hueAtlasInkPalette.overviewThoroughfare,
		);
		expect(colorAt(wemapCityLineColor("dark"), 8)).toBe(
			hueAtlasInkPalette.overviewCityLine,
		);
		expect(colorAt(wemapCityLineColor("dark"), 13)).toBe(
			hueAtlasInkPalette.cityLine,
		);
		expect(wemapFillColorExpression("dark")).toEqual([
			"coalesce",
			["get", "fillColor"],
			hueAtlasInkPalette.wardFallback,
		]);
	});

	test("keeps the provider style roles and dark fallback deterministic", () => {
		const style = hueModeStyle(providerBasemap, "dark");
		expect(paintOf(style, "water")?.["fill-color"]).toBe(
			hueBasemapPalettes.dark.water,
		);
		expect(paintOf(style, "building")?.["fill-color"]).toBe(
			hueBasemapPalettes.dark.building,
		);
		expect(JSON.stringify(style)).not.toContain("https://");
	});
});

describe("Cố đô Heritage palette in 2D and 3D", () => {
	test("local context wears paper/son/gold and jade river in 3D too", () => {
		const paint = hueLocalContextPaint("3d", true);
		expect(paint.water).toBe(hueCoDoPalette.riverJade);
		expect(paint.waterway).toBe(hueCoDoPalette.riverJadeDeep);
		expect(paint.alley).toBe(hueCoDoPalette.son);
		expect(paint.street).toBe(hueCoDoPalette.ink);
		const layers = hueLocalContextLayers("3d", {
			roadsSource: "hue-roads",
			heritageTheme: true,
		}) as LayerSpec[];
		expect(
			layers.find((layer) => layer.id === hueLocalContextLayerIds.water)
				?.paint?.["fill-color"],
		).toBe(hueCoDoPalette.riverJade);
		expect(
			layers.find((layer) => layer.id === hueLocalContextLayerIds.building)
				?.paint?.["fill-color"],
		).toBe(hueCoDoPalette.buildingFill);
	});

	test("applies the Cố đô palette and real building geometry even in 3D, with no fabricated ward volume", async () => {
		const map = fakeMap();
		const originalFetch = globalThis.fetch;
		globalThis.fetch = (async () =>
			new Response(
				JSON.stringify({ type: "FeatureCollection", features: [] }),
				{
					status: 200,
					headers: { "Content-Type": "application/json" },
				},
			)) as unknown as typeof fetch;
		try {
			const cleanup = applyImperialHueStyle(map, { is3d: true });
			expect(map.easeCalls).toEqual([]);
			await Bun.sleep(5);
			cleanup();
			const latest = (id: string, prop: string) =>
				[...map.paintCalls]
					.reverse()
					.find((call) => call.id === id && call.prop === prop)?.value;
			expect(latest("hue-background", "background-color")).toBe(
				IMPERIAL_HUE_PALETTE.parchment,
			);
			expect(latest(hueLocalContextLayerIds.water, "fill-color")).toBe(
				IMPERIAL_HUE_PALETTE.riverJade,
			);
			expect(latest(hueLocalContextLayerIds.building, "fill-color")).toBe(
				IMPERIAL_HUE_PALETTE.buildingFill,
			);
			expect(latest("hue-roads-alley", "line-color")).toBe(
				IMPERIAL_HUE_PALETTE.roadAlley,
			);
			// No fabricated ward volumes or boundaries: only real measured building footprints.
			const addedIds = map.addedLayers.map((layer) => layer.id);
			expect(addedIds).not.toContain("hue-imperial-wards-extrusion");
			expect(
				map.addedLayers.some(
					(layer) =>
						layer.type === "fill-extrusion" && layer.source === "hue-wards",
				),
			).toBe(false);
			const building = map.addedLayers.find(
				(layer) => layer.type === "fill-extrusion",
			);
			expect(building?.source).toBe("hue-imperial-buildings");
			expect(
				JSON.stringify(building?.paint?.["fill-extrusion-height"]),
			).toContain("levels");
		} finally {
			globalThis.fetch = originalFetch;
		}
	});
});
