import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { HueMapMode } from "../../src/features/hue/hue-basemap";
import { hueBasemapPalettes } from "../../src/features/hue/hue-basemap";
import {
	hueLocalContextAssetPrefix,
	hueLocalContextAssets,
	hueLocalContextAttribution,
	hueLocalContextFloorMetres,
	hueLocalContextLayerIds,
	hueLocalContextLayers,
	hueLocalContextPaint,
	hueLocalContextSourceIds,
	hueLocalContextZoom,
	installLocalContext,
} from "../../src/features/hue/local-context";
import { huePmtilesBuildingLayers } from "../../src/features/hue/pmtiles-buildings";
import type { WemapMap } from "../../src/features/hue/wemap-map";

/**
 * HUE-48 local context: real OSM water, building footprints and street names as
 * base cartography, on their own sources and layers so no analytical toggle can
 * remove them. The two assets are checked against the file on disk, the layer
 * specs against the declutter and height rules, and the installer against the
 * idempotency the renderer relies on.
 */

const dir = join(import.meta.dir, "../../public/hue/local");

type Collection = {
	type: string;
	features: {
		properties: Record<string, unknown>;
		geometry: { type: string; coordinates: unknown };
	}[];
};

function load(name: string): Collection {
	return JSON.parse(readFileSync(join(dir, name), "utf8")) as Collection;
}

function positions(geometry: { type: string; coordinates: unknown }) {
	if (geometry.type === "Polygon")
		return (geometry.coordinates as [number, number][][]).flat();
	if (geometry.type === "MultiPolygon")
		return (geometry.coordinates as [number, number][][][]).flat(2);
	return geometry.coordinates as [number, number][];
}

type LayerSpec = {
	id: string;
	type: string;
	source?: string;
	minzoom?: number;
	filter?: unknown;
	layout?: Record<string, unknown>;
	paint?: Record<string, unknown>;
};

const layers = (mode: HueMapMode = "light", roads = "hue-roads") =>
	hueLocalContextLayers(mode, { roadsSource: roads }) as LayerSpec[];
const layer = (id: string, mode: HueMapMode = "light") =>
	layers(mode).find((item) => item.id === id);

/* ------------------------------------------------------------------ assets */

describe("local context assets", () => {
	test("water carries both river polygons and waterway lines inside the window", () => {
		const water = load("water.geojson");
		expect(water.type).toBe("FeatureCollection");
		// Snapshot 03/12/2026, urban window 107.45–107.75 E, 16.35–16.60 N.
		expect(water.features.length).toBe(515);
		const polygons = water.features.filter(
			(feature) => feature.properties.form === "water",
		);
		const lines = water.features.filter(
			(feature) => feature.properties.form === "waterway",
		);
		expect(polygons.length).toBe(307);
		expect(lines.length).toBe(208);
		for (const feature of water.features) {
			expect(["water", "waterway"]).toContain(
				feature.properties.form as string,
			);
			expect(typeof feature.properties.kind).toBe("string");
			expect(typeof feature.properties.name).toBe("string");
			for (const [lon, lat] of positions(feature.geometry)) {
				expect(lon).toBeGreaterThanOrEqual(107.4);
				expect(lon).toBeLessThanOrEqual(107.8);
				expect(lat).toBeGreaterThanOrEqual(16.3);
				expect(lat).toBeLessThanOrEqual(16.65);
			}
		}
		// Real OSM names only, never a label the extract invented.
		const named = water.features.filter(
			(feature) => feature.properties.name !== "",
		);
		expect(named.length).toBe(71);
	});

	test("building footprints carry source levels or an honest null", () => {
		const buildings = load("buildings.geojson");
		expect(buildings.features.length).toBe(6037);
		let levelled = 0;
		for (const feature of buildings.features) {
			const levels = feature.properties.levels;
			expect(["Polygon", "MultiPolygon"]).toContain(feature.geometry.type);
			if (levels === null) continue;
			levelled++;
			expect(Number.isInteger(levels)).toBe(true);
			expect(levels as number).toBeGreaterThan(0);
		}
		// Only the source's own building_levels are kept: no height is derived.
		expect(levelled).toBe(59);
		for (const [lon, lat] of positions(buildings.features[0].geometry)) {
			expect(lon).toBeGreaterThan(107.5);
			expect(lat).toBeGreaterThan(16.4);
		}
	});
});

/* ------------------------------------------------------------------- paint */

function luminance(hex: string): number {
	const value = hex.replace("#", "");
	const [r, g, b] = [0, 2, 4].map((offset) =>
		Number.parseInt(value.slice(offset, offset + 2), 16),
	);
	return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

describe("local context paint", () => {
	test("each mode keeps water, blocks and names apart from its own canvas", () => {
		for (const mode of ["light", "dark", "minimal", "3d"] as HueMapMode[]) {
			const paint = hueLocalContextPaint(mode);
			expect(paint.water).not.toBe(paint.waterway);
			expect(paint.building).not.toBe(paint.buildingEdge);
			expect(paint.street).not.toBe(paint.streetHalo);
			expect(paint.alley).not.toBe(paint.street);
		}
		// Light and minimal stay darker than their canvas, dark lighter than its own.
		expect(luminance(hueLocalContextPaint("light").street)).toBeLessThan(0.5);
		expect(luminance(hueLocalContextPaint("dark").street)).toBeGreaterThan(0.6);
	});

	test("palette roles drive water and blocks where the basemap names them", () => {
		expect(hueLocalContextPaint("light").water).toBe(
			hueBasemapPalettes.light.water as string,
		);
		expect(hueLocalContextPaint("dark").water).toBe(
			hueBasemapPalettes.dark.water as string,
		);
		expect(hueLocalContextPaint("dark").building).toBe(
			hueBasemapPalettes.dark.building as string,
		);
		expect(hueLocalContextPaint("minimal").water).toBe(
			hueBasemapPalettes.minimal.water as string,
		);
	});

	test("3D deepens water and grades buildings by reported levels", () => {
		expect(hueLocalContextPaint("3d").water).not.toBe(
			hueLocalContextPaint("light").water,
		);
		const blocks = layer(
			hueLocalContextLayerIds.buildingExtrusion,
			"3d",
		)?.paint;
		expect(blocks?.["fill-extrusion-vertical-gradient"]).toBe(true);
		expect(JSON.stringify(blocks?.["fill-extrusion-color"])).toContain(
			'"levels"',
		);
	});
});

/* ------------------------------------------------------------------ layers */

describe("local context layers", () => {
	test("water sits on the local water source with one layer per form", () => {
		expect(layer(hueLocalContextLayerIds.water)?.source).toBe(
			hueLocalContextSourceIds.water,
		);
		expect(layer(hueLocalContextLayerIds.water)?.type).toBe("fill");
		expect(layer(hueLocalContextLayerIds.waterway)?.type).toBe("line");
		expect(layer(hueLocalContextLayerIds.waterway)?.source).toBe(
			hueLocalContextSourceIds.water,
		);
		expect(
			JSON.stringify(layer(hueLocalContextLayerIds.water)?.filter),
		).toContain('"water"');
		expect(
			JSON.stringify(layer(hueLocalContextLayerIds.waterway)?.filter),
		).toContain('"waterway"');
	});

	test("blocks are flat above 15 and extruded only where levels exist", () => {
		const flat = layer(hueLocalContextLayerIds.building);
		const blocks = layer(hueLocalContextLayerIds.buildingExtrusion);
		expect(flat?.type).toBe("fill");
		expect(flat?.minzoom).toBe(hueLocalContextZoom.buildings);
		expect(blocks?.type).toBe("fill-extrusion");
		expect(JSON.stringify(blocks?.filter)).toContain('"levels"');
		// A footprint without a level count is never given a guessed height.
		expect(JSON.stringify(blocks?.layout)).toContain('"none"');
		const height = JSON.stringify(blocks?.paint?.["fill-extrusion-height"]);
		expect(height).toContain(String(hueLocalContextFloorMetres));
		expect(height).toContain('"levels"');
		expect(hueLocalContextFloorMetres).toBe(3.2);
	});

	test("PMTiles distinguishes floor estimates from source heights and excludes unknowns", () => {
		const blocks = huePmtilesBuildingLayers("3d")[1] as LayerSpec;
		const height = ["to-number", ["get", "height"], 0];
		const levels = ["to-number", ["get", "levels"], 0];
		expect(blocks.filter).toEqual(["any", [">", height, 0], [">", levels, 0]]);
		const color = blocks.paint?.["fill-extrusion-color"] as unknown[];
		expect(color.slice(0, 2)).toEqual(["case", ["<=", height, 0]]);
		expect(color[2]).not.toEqual(color[3]);
	});

	test("3D mode shows the blocks, every other mode hides them", () => {
		expect(
			layer(hueLocalContextLayerIds.buildingExtrusion, "3d")?.layout
				?.visibility,
		).toBe("visible");
		for (const mode of ["light", "dark", "minimal"] as HueMapMode[])
			expect(
				layer(hueLocalContextLayerIds.buildingExtrusion, mode)?.layout
					?.visibility,
			).toBe("none");
	});

	test("street names appear at neighbourhood zoom and never take a label slot twice", () => {
		const streets = layer(hueLocalContextLayerIds.streetLabel);
		const alleys = layer(hueLocalContextLayerIds.alleyLabel);
		expect(streets?.source).toBe("hue-roads");
		expect(streets?.minzoom as number).toBeLessThanOrEqual(13);
		expect(alleys?.minzoom as number).toBeLessThanOrEqual(14);
		expect(alleys?.layout?.["text-size"]).toBe(12);
		for (const name of [streets, alleys])
			expect(Number(name?.paint?.["text-halo-width"])).toBeGreaterThanOrEqual(
				2,
			);
		expect(streets?.minzoom).toBe(hueLocalContextZoom.streets);
		expect(alleys?.minzoom).toBe(hueLocalContextZoom.alleys);
		expect(alleys?.minzoom as number).toBeGreaterThan(
			hueLocalContextZoom.streets,
		);
		for (const spec of [streets, alleys]) {
			expect(spec?.type).toBe("symbol");
			// Declutter: no overlap, no ignoring the neighbour, a real sort order.
			expect(spec?.layout?.["text-allow-overlap"]).toBe(false);
			expect(spec?.layout?.["text-ignore-placement"]).toBe(false);
			expect(spec?.layout?.["text-padding"] as number).toBeGreaterThan(0);
			expect(spec?.layout?.["symbol-sort-key"]).toBeDefined();
			expect(JSON.stringify(spec?.filter)).toContain('"name"');
		}
		// Alleys are the kiệt/ngõ class only; streets exclude it, so one name is one role.
		expect(JSON.stringify(streets?.filter)).toContain('"alley"');
		expect(JSON.stringify(alleys?.filter)).toContain('"alley"');
	});

	test("named waterways remain legible before the road source loads", () => {
		const rivers = layer(hueLocalContextLayerIds.waterLabel);
		expect(rivers?.source).toBe(hueLocalContextSourceIds.water);
		expect(rivers?.layout?.["symbol-placement"]).toBe("line");
		expect(rivers?.layout?.["text-allow-overlap"]).toBe(false);
		expect(JSON.stringify(rivers?.layout?.["text-field"])).toContain(
			"Sông Hương",
		);
		expect(JSON.stringify(rivers?.filter)).toContain('"waterway"');
		const without = hueLocalContextLayers("light", {}) as LayerSpec[];
		expect(without.map((spec) => spec.id)).not.toContain(
			hueLocalContextLayerIds.streetLabel,
		);
		expect(without.length).toBe(5);
	});

	test("no layer asks a third-party host and no asset leaves this origin", () => {
		for (const spec of layers()) expect(spec.source ?? "").not.toContain("://");
		for (const asset of Object.values(hueLocalContextAssets))
			expect(asset.url.startsWith(hueLocalContextAssetPrefix)).toBe(true);
	});

	test("the ODbL credit names the source and the licence in both locales", () => {
		expect(hueLocalContextAttribution.href).toContain("openstreetmap.org");
		for (const locale of ["vi", "en"] as const) {
			expect(hueLocalContextAttribution[locale]).toContain("OpenStreetMap");
			expect(hueLocalContextAttribution[locale]).toContain("ODbL 1.0");
		}
	});
});

/* --------------------------------------------------------------- installer */

type Source = { data?: GeoJSON.FeatureCollection; setData?: unknown };
type Call = { kind: string; id: string; before?: string };

function fakeMap(zoom = 9) {
	const sources = new Map<string, Source>();
	const layers = new Map<string, Record<string, unknown>>();
	const calls: Call[] = [];
	const listeners = new Map<string, (() => void)[]>();
	const map = {
		sources,
		layers,
		calls,
		listeners,
		zoom,
		getZoom: () => map.zoom,
		getSource: (id: string) => sources.get(id),
		addSource: (id: string, source: Source) => {
			calls.push({ kind: "addSource", id });
			sources.set(id, { data: source.data, setData: () => {} });
		},
		addLayer: (spec: { id: string }, before?: string) => {
			calls.push({ kind: "addLayer", id: spec.id, before });
			layers.set(spec.id, spec as unknown as Record<string, unknown>);
		},
		getLayer: (id: string) => layers.get(id),
		setPaintProperty: (id: string) => {
			calls.push({ kind: "setPaintProperty", id });
		},
		setLayoutProperty: (id: string) => {
			calls.push({ kind: "setLayoutProperty", id });
		},
		getStyle: () => ({ layers: [...layers.values()] }),
		on: (event: string, handler: () => void) => {
			listeners.set(event, [...(listeners.get(event) ?? []), handler]);
		},
		fire: (event: string) => {
			for (const handler of listeners.get(event) ?? []) handler();
		},
	};
	return map as unknown as WemapMap & typeof map;
}

function withRoads(map: ReturnType<typeof fakeMap>) {
	map.sources.set("hue-roads", {
		data: { type: "FeatureCollection", features: [] },
	});
	return map;
}

const adds = (map: ReturnType<typeof fakeMap>, kind: string) =>
	map.calls.filter((call) => call.kind === kind);

describe("installLocalContext", () => {
	test("installs its own sources and layers once, whatever the call count", () => {
		const map = withRoads(fakeMap());
		installLocalContext(map, "light");
		const sources = adds(map, "addSource").length;
		const added = adds(map, "addLayer").length;
		expect(sources).toBe(2);
		// Water, waterway, blocks, extrusion, river, street and alley names.
		expect(added).toBe(7);
		installLocalContext(map, "light");
		installLocalContext(map, "light");
		expect(adds(map, "addSource").length).toBe(sources);
		expect(adds(map, "addLayer").length).toBe(added);
	});

	test("removing a map cancels deferred detail", async () => {
		const map = withRoads(fakeMap(16));
		const original = globalThis.fetch;
		let calls = 0;
		globalThis.fetch = Object.assign(
			async () => {
				calls++;
				return new Response(null, { status: 404 });
			},
			{ preconnect: original.preconnect },
		);
		try {
			installLocalContext(map, "light");
			map.fire("remove");
			await Bun.sleep(10);
			expect(calls).toBe(0);
		} finally {
			globalThis.fetch = original;
		}
	});
	test("a mode change repaints without rebuilding anything", () => {
		const map = withRoads(fakeMap());
		installLocalContext(map, "light");
		const before = map.calls.length;
		installLocalContext(map, "dark");
		const after = map.calls.slice(before);
		expect(
			after.every(
				(call) =>
					call.kind === "setPaintProperty" || call.kind === "setLayoutProperty",
			),
		).toBe(true);
		expect(after.length).toBeGreaterThan(0);
		expect(adds(map, "addLayer").length).toBe(7);
		expect(adds(map, "addSource").length).toBe(2);
	});

	test("detail is deferred until its zoom, then fetched from this origin once", async () => {
		const map = withRoads(fakeMap(9));
		const fetched: string[] = [];
		const original = globalThis.fetch;
		globalThis.fetch = (async (input: RequestInfo | URL) => {
			fetched.push(String(input));
			return {
				ok: true,
				json: async () => ({ type: "FeatureCollection", features: [] }),
			};
		}) as unknown as typeof fetch;
		try {
			installLocalContext(map, "light");
			await Bun.sleep(5);
			expect(fetched).toEqual([]);
			map.zoom = hueLocalContextZoom.water + 1;
			map.fire("moveend");
			await Bun.sleep(5);
			expect(fetched).toEqual([hueLocalContextAssets.water.url]);
			map.zoom = hueLocalContextZoom.buildings + 1;
			map.fire("moveend");
			await Bun.sleep(5);
			expect(fetched).toEqual([
				hueLocalContextAssets.water.url,
				hueLocalContextAssets.buildings.url,
			]);
			map.fire("moveend");
			await Bun.sleep(5);
			expect(fetched.length).toBe(2);
		} finally {
			globalThis.fetch = original;
		}
	});

	test("a failed asset is not refetched on every pan and never throws", async () => {
		const map = withRoads(fakeMap(16));
		const fetched: string[] = [];
		const original = globalThis.fetch;
		globalThis.fetch = (async (input: RequestInfo | URL) => {
			fetched.push(String(input));
			throw new Error("offline");
		}) as unknown as typeof fetch;
		try {
			installLocalContext(map, "light");
			await Bun.sleep(5);
			map.fire("moveend");
			map.fire("moveend");
			await Bun.sleep(5);
			expect(fetched).toEqual([
				hueLocalContextAssets.water.url,
				hueLocalContextAssets.buildings.url,
			]);
		} finally {
			globalThis.fetch = original;
		}
	});

	test("a style reload is repaired by the next call, not by a repaint of nothing", () => {
		const map = withRoads(fakeMap());
		installLocalContext(map, "light");
		const added = adds(map, "addLayer").length;
		// What a setStyle leaves behind: every layer is gone, sources are re-added
		// by the renderer before it installs the context again.
		map.layers.clear();
		installLocalContext(map, "light");
		expect(adds(map, "addLayer").length).toBe(added * 2);
		expect(adds(map, "addSource").length).toBe(2);
	});

	test("street labels are only installed when the published road source is present", () => {
		const map = fakeMap();
		installLocalContext(map, "light");
		expect(adds(map, "addLayer").length).toBe(5);
	});

	test("names alone install no geometry and fetch no extract", () => {
		const map = withRoads(fakeMap(17));
		// §5.1: a WeMap basemap draws its own water and blocks, so only its names
		// are installed; nothing new is fetched for a canvas that needs no fill.
		installLocalContext(map, "light", { geometry: false });
		expect(adds(map, "addSource")).toEqual([]);
		expect(adds(map, "addLayer").map((call) => call.id)).toEqual([
			hueLocalContextLayerIds.streetLabel,
			hueLocalContextLayerIds.alleyLabel,
		]);
		expect(map.listeners.get("moveend")).toBeUndefined();
	});
});
