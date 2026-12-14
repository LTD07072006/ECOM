import { afterEach, expect, spyOn, test } from "bun:test";
import type { Map as MapView, StyleSpecification } from "maplibre-gl";
import {
	loadBasemap,
	loadWemapStyle,
	manageBasemap,
	osmAttribution,
	wemapAttribution,
} from "../../src/features/map/wemap-basemap";

type Call = string;

const realFetch = globalThis.fetch;
const calls: Call[] = [];
const globals = globalThis as { window?: unknown };

function useWindow(origin = "https://ecom.test") {
	globals.window = { location: { origin } };
}

function stubFetch(handler: (url: string) => Response | undefined) {
	globalThis.fetch = (async (input: Parameters<typeof fetch>[0]) => {
		const url = String(input);
		calls.push(url);
		const response = handler(url);
		if (!response) throw new Error(`unexpected fetch ${url}`);
		return response;
	}) as typeof fetch;
}

function styleFixture() {
	return {
		version: 8,
		sprite: "/api/site-visit/wemap/sprite",
		glyphs: "/api/site-visit/wemap/fonts/{fontstack}/{range}.pbf",
		sources: {
			openmaptiles: {
				type: "vector",
				url: "/api/site-visit/wemap/data/vietnam.json",
			},
			"natural-earth": {
				type: "vector",
				url: "/api/site-visit/wemap/data/natural-earth.json",
			},
		},
		layers: [{ id: "land", type: "background" }],
	};
}

function tileJson() {
	return {
		tilejson: "2.2.0",
		bounds: [102, 8, 110, 24],
		minzoom: 0,
		maxzoom: 14,
		vector_layers: [{ id: "land" }],
		tiles: ["/api/site-visit/wemap/data/vietnam/{z}/{x}/{y}.pbf"],
	};
}

function rasterFallback() {
	return {
		version: 8 as const,
		sources: {},
		layers: [{ id: "osm", type: "raster" as const, source: "osm" }],
	};
}

afterEach(() => {
	globalThis.fetch = realFetch;
	delete globals.window;
	calls.length = 0;
});

test("WeMap style resolves through the same-origin proxy with absolute tile metadata", async () => {
	useWindow();
	stubFetch((url) => {
		if (url === "/api/site-visit/wemap/style.json")
			return Response.json(styleFixture());
		if (url === "/api/site-visit/wemap/data/vietnam.json")
			return Response.json(tileJson());
		if (url === "/api/site-visit/wemap/data/natural-earth.json")
			return Response.json({
				...tileJson(),
				tiles: ["/api/site-visit/wemap/data/natural-earth/{z}/{x}/{y}.pbf"],
			});
	});
	const style = await loadWemapStyle(new AbortController().signal);
	expect(style.sprite).toBe("https://ecom.test/api/site-visit/wemap/sprite");
	expect(style.glyphs).toBe(
		"https://ecom.test/api/site-visit/wemap/fonts/{fontstack}/{range}.pbf",
	);
	expect(style.layers).toEqual([{ id: "land", type: "background" }]);
	expect(style.sources.openmaptiles).toMatchObject({
		type: "vector",
		bounds: [102, 8, 110, 24],
		maxzoom: 14,
		attribution: wemapAttribution,
		tiles: [
			"https://ecom.test/api/site-visit/wemap/data/vietnam/{z}/{x}/{y}.pbf",
		],
	});
	expect(style.sources["natural-earth"]).toMatchObject({
		tiles: [
			"https://ecom.test/api/site-visit/wemap/data/natural-earth/{z}/{x}/{y}.pbf",
		],
	});
	expect(wemapAttribution).toContain("OpenStreetMap");
});

test("malformed WeMap styles and tile metadata are rejected", async () => {
	useWindow();
	stubFetch((url) =>
		url.endsWith("style.json")
			? Response.json({ version: 8, layers: [], sources: {} })
			: undefined,
	);
	await expect(loadWemapStyle(new AbortController().signal)).rejects.toThrow(
		"Invalid WeMap basemap style",
	);

	calls.length = 0;
	stubFetch((url) => {
		if (url.endsWith("style.json")) return Response.json(styleFixture());
		if (url.includes("/data/"))
			return Response.json({ ...tileJson(), tiles: [] });
	});
	await expect(loadWemapStyle(new AbortController().signal)).rejects.toThrow(
		"Invalid WeMap tile metadata",
	);
});

test("unavailable WeMap config falls back to OpenStreetMap with truthful attribution", async () => {
	useWindow();
	stubFetch(() => new Response(null, { status: 503 }));
	const fallback = rasterFallback();
	const basemap = await loadBasemap(
		new AbortController().signal,
		() => fallback,
	);
	expect(basemap.provider).toBe("openstreetmap");
	expect(basemap.style).toBe(fallback);
	expect(calls).toEqual([
		"/api/site-visit/wemap/style.json",
		"https://tiles.openfreemap.org/styles/bright",
	]);
	expect(osmAttribution).toContain("openstreetmap.org/copyright");
});

test("OpenFreeMap keeps streets available when the WeMap style is absent", async () => {
	stubFetch((url) =>
		url.endsWith("style.json")
			? new Response(null, { status: 204 })
			: Response.json({
					version: 8,
					sources: {},
					layers: [{ id: "water", type: "background" }],
					center: [0, 0],
					zoom: 6,
				}),
	);
	const result = await loadBasemap(
		new AbortController().signal,
		rasterFallback,
	);
	expect(result.provider).toBe("openfreemap");
	expect(result.style).not.toHaveProperty("center");
	expect(result.style).not.toHaveProperty("zoom");
});

test("a broken tile metadata request also falls back instead of leaving a blank map", async () => {
	useWindow();
	stubFetch((url) => {
		if (url.endsWith("style.json")) return Response.json(styleFixture());
		return new Response(null, { status: 502 });
	});
	const fallback = rasterFallback();
	const basemap = await loadBasemap(
		new AbortController().signal,
		() => fallback,
	);
	expect(basemap.provider).toBe("openstreetmap");
	expect(basemap.style).toBe(fallback);
});

test("a reachable WeMap proxy keeps the WeMap basemap", async () => {
	useWindow();
	stubFetch((url) => {
		if (url.endsWith("style.json")) return Response.json(styleFixture());
		return Response.json(tileJson());
	});
	const basemap = await loadBasemap(
		new AbortController().signal,
		rasterFallback,
		2_000,
	);
	expect(basemap.provider).toBe("wemap");
	expect(
		(basemap.style as { sources: Record<string, { tiles?: string[] }> }).sources
			.openmaptiles.tiles,
	).toEqual([
		"https://ecom.test/api/site-visit/wemap/data/vietnam/{z}/{x}/{y}.pbf",
	]);
	expect(calls[0]).toBe("/api/site-visit/wemap/style.json");
	for (const call of calls) expect(call).not.toContain("key=");
});

test("59 failed raster tiles cause one fallback, retain overlays and allow retry", () => {
	const layers = ["osm", "route", "pin"];
	const sources = new Set(["osm", "user-data"]);
	let emit: ((e: { error: Error }) => void) | undefined;
	let remove: (() => void) | undefined;
	const map = {
		on: (type: string, handler: typeof emit) => {
			if (type === "error") emit = handler;
		},
		off: (type: string, handler: typeof emit) => {
			if (type === "error" && emit === handler) emit = undefined;
		},
		once: (type: string, handler: typeof remove) => {
			if (type === "remove") remove = handler;
		},
		getLayer: (id: string) => layers.includes(id),
		removeLayer: (id: string) => layers.splice(layers.indexOf(id), 1),
		getSource: (id: string) => sources.has(id),
		removeSource: (id: string) => sources.delete(id),
		getStyle: () => ({ layers: layers.map((id) => ({ id })) }),
		addSource: (id: string) => sources.add(id),
		addLayer: ({ id }: { id: string }, before: string) =>
			layers.splice(layers.indexOf(before), 0, id),
	} as unknown as MapView;
	const style = (): StyleSpecification => ({
		...rasterFallback(),
		sources: {
			osm: {
				type: "raster",
				tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
			},
		},
	});
	const changes: string[] = [];
	const retry = manageBasemap(
		map,
		{ provider: "openstreetmap", style: style() },
		style,
		(p) => changes.push(p),
	);
	const log = spyOn(console, "error").mockImplementation(() => {});
	try {
		const fail = (error: Error) => emit?.({ error });
		fail(Object.assign(new Error("cancelled"), { name: "AbortError" }));
		fail(new Error("https://tiles.openfreemap.org/stale.pbf"));
		expect(changes).toEqual([]);
		for (let x = 0; x < 59; x++)
			fail(
				new Error(
					`AJAXError: Failed to fetch (0): https://tile.openstreetmap.org/7/${x}/56.png`,
				),
			);
		expect(changes).toEqual(["local"]);
		expect(layers).toEqual(["local-background", "route", "pin"]);
		expect([...sources]).toEqual(["user-data"]);
		expect(log).not.toHaveBeenCalled();
		const invalid = new Error("invalid feature expression");
		fail(invalid);
		expect(log).toHaveBeenCalledWith(invalid);
		retry();
		expect(layers).toEqual(["osm", "route", "pin"]);
		expect(sources.has("osm")).toBe(true);
		expect(changes).toEqual(["local", "openstreetmap"]);
		remove?.();
		expect(emit).toBeUndefined();
		retry();
		expect(changes).toHaveLength(2);
	} finally {
		log.mockRestore();
	}
});
