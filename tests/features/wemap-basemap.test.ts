import { afterEach, expect, test } from "bun:test";
import {
	loadBasemap,
	loadWemapStyle,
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
	expect(calls).toEqual(["/api/site-visit/wemap/style.json"]);
	expect(osmAttribution).toContain("openstreetmap.org/copyright");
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
