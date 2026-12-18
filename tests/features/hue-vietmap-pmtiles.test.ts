import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { FeatureCollection } from "geojson";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GET as getVietmapAsset } from "../../src/app/api/hue/vietmap/[...asset]/route";
import {
	type HueBasemapStyle,
	hueMapCredits,
	hueModeStyle,
	vietmapBasemapSources,
} from "../../src/features/hue/hue-basemap";
import type { Data } from "../../src/features/hue/model";
import {
	extractHouseNumber,
	extractHouseNumberFeatureCollection,
	hueLocalBuildingsAssetUrl,
	normalizePmtilesUrl,
	registerPmtilesProtocol,
	resolveHueBuildingsConfig,
} from "../../src/features/hue/pmtiles-buildings";
import { Atlas } from "../../src/features/hue/studies/Atlas";
import type { StudyScope } from "../../src/features/hue/studies/study";
import {
	requestVietmapRoute,
	resolveVietmapAsset,
	rewriteVietmapStyle,
	VIETMAP_UPSTREAM_ORIGIN,
	vietmapClientAvailability,
	vietmapRoutingConfig,
	vietmapTilemapConfig,
	vietmapUpstreamUrl,
} from "../../src/features/hue/vietmap";
import {
	evaluateBasemapError,
	hueBasemapMaxConsecutiveTileErrors,
	hueLocalSurfaceFillsVisible,
	hueMapEngine,
	isFatalBasemapError,
	wemapBasemapKind,
} from "../../src/features/hue/wemap-map";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const pois = (await Bun.file(
	"public/hue/pois.geojson",
).json()) as FeatureCollection;
const companies = (await Bun.file(
	"public/hue/companies.geojson",
).json()) as FeatureCollection;

const envKeys = [
	"VIETMAP_ENABLED",
	"VIETMAP_TILEMAP_KEY",
	"VIETMAP_ROUTING_ENABLED",
	"VIETMAP_SERVICES_KEY",
	"NEXT_PUBLIC_HUE_PMTILES_URL",
] as const;

const savedEnv = Object.fromEntries(
	envKeys.map((key) => [key, process.env[key]]),
) as Record<(typeof envKeys)[number], string | undefined>;

beforeEach(() => {
	for (const key of envKeys) delete process.env[key];
});

afterEach(() => {
	for (const key of envKeys) {
		const value = savedEnv[key];
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
});

/* ----------------------------------------------------------- VIETMAP gates */

describe("VIETMAP server-only env gates", () => {
	test("tilemap is disabled when key is empty or flag is false/unset", () => {
		expect(vietmapTilemapConfig({})).toEqual({
			available: false,
			reason: "disabled",
		});
		expect(
			vietmapTilemapConfig({
				VIETMAP_ENABLED: "true",
				VIETMAP_TILEMAP_KEY: "",
			}),
		).toEqual({ available: false, reason: "unconfigured" });
		expect(
			vietmapTilemapConfig({
				VIETMAP_ENABLED: "true",
				VIETMAP_TILEMAP_KEY: "   ",
			}),
		).toEqual({ available: false, reason: "unconfigured" });
		expect(
			vietmapTilemapConfig({
				VIETMAP_ENABLED: "false",
				VIETMAP_TILEMAP_KEY: "secret-tile-key",
			}),
		).toEqual({ available: false, reason: "disabled" });
		expect(
			vietmapTilemapConfig({
				VIETMAP_TILEMAP_KEY: "secret-tile-key",
			}),
		).toEqual({ available: false, reason: "disabled" });
	});

	test("tilemap is enabled ONLY when both flag is truthy and key is non-empty", () => {
		expect(
			vietmapTilemapConfig({
				VIETMAP_ENABLED: "true",
				VIETMAP_TILEMAP_KEY: "  vm-tile-key  ",
			}),
		).toEqual({ available: true, apiKey: "vm-tile-key" });
		expect(
			vietmapTilemapConfig({
				VIETMAP_ENABLED: "1",
				VIETMAP_TILEMAP_KEY: "vm-tile-key",
			}).available,
		).toBe(true);
	});

	test("routing is enabled ONLY when VIETMAP_ROUTING_ENABLED is truthy and VIETMAP_SERVICES_KEY is non-empty", () => {
		expect(
			vietmapRoutingConfig({
				VIETMAP_ROUTING_ENABLED: "false",
				VIETMAP_SERVICES_KEY: "vm-svc-key",
			}),
		).toEqual({ available: false, reason: "disabled" });
		expect(
			vietmapRoutingConfig({
				VIETMAP_ROUTING_ENABLED: "true",
				VIETMAP_SERVICES_KEY: "",
			}),
		).toEqual({ available: false, reason: "unconfigured" });
		expect(
			vietmapRoutingConfig({
				VIETMAP_ROUTING_ENABLED: "true",
				VIETMAP_SERVICES_KEY: "vm-svc-key",
			}),
		).toEqual({ available: true, apiKey: "vm-svc-key" });
	});

	test("browser availability payload exposes booleans only and never leaks keys", () => {
		const availability = vietmapClientAvailability({
			VIETMAP_ENABLED: "true",
			VIETMAP_TILEMAP_KEY: "super-secret-tile-key",
			VIETMAP_ROUTING_ENABLED: "true",
			VIETMAP_SERVICES_KEY: "super-secret-svc-key",
		});
		expect(availability).toEqual({
			tilemapAvailable: true,
			routingAvailable: true,
		});
		const serialized = JSON.stringify(availability);
		expect(serialized).not.toContain("super-secret");
	});
});

/* ------------------------------------------------------ SSRF-safe allowlist */

describe("VIETMAP SSRF-safe asset validator & proxy", () => {
	test("accepts allowlisted style, vector tiles (z 0..18) and raster tiles (z 0..18)", () => {
		expect(resolveVietmapAsset(["style.json"])).toEqual({
			kind: "style",
			upstreamPath: "/maps/styles/tm/tiles.json",
			contentType: "application/json",
		});
		expect(resolveVietmapAsset(["tiles", "0", "0", "0.pbf"])).toEqual({
			kind: "vector-tile",
			z: 0,
			x: 0,
			y: 0,
			upstreamPath: "/maps/tiles/0/0/0.pbf",
			contentType: "application/x-protobuf",
		});
		expect(
			resolveVietmapAsset(["tiles", "14", "13085", "7442.pbf"])?.kind,
		).toBe("vector-tile");
		expect(
			resolveVietmapAsset(["tiles", "vlc-20261217", "14", "13088", "7457.pbf"]),
		).toEqual({
			kind: "vector-tile",
			z: 14,
			x: 13088,
			y: 7457,
			upstreamPath: "/maps/tiles/vlc-20261217/14/13088/7457.pbf",
			contentType: "application/x-protobuf",
		});
		expect(
			resolveVietmapAsset(["raster", "18", "209360", "119072.png"]),
		).toEqual({
			kind: "raster-tile",
			z: 18,
			x: 209360,
			y: 119072,
			upstreamPath: "/maps/tiles/tm/18/209360/119072@2x.png",
			contentType: "image/png",
		});
		expect(
			resolveVietmapAsset(["raster", "lm", "14", "13085", "7442.png"]),
		).toEqual({
			kind: "raster-tile",
			z: 14,
			x: 13085,
			y: 7442,
			upstreamPath: "/maps/tiles/lm/14/13085/7442@2x.png",
			contentType: "image/png",
		});
		expect(
			resolveVietmapAsset(["raster", "dm", "14", "13085", "7442.png"]),
		).toEqual({
			kind: "raster-tile",
			z: 14,
			x: 13085,
			y: 7442,
			upstreamPath: "/maps/tiles/dm/14/13085/7442@2x.png",
			contentType: "image/png",
		});
	});

	test("rejects out-of-bounds zoom/coords, traversal, external hostnames, and unknown paths", () => {
		const disallowed: string[][] = [
			[],
			["style.json", "extra"],
			["tiles", "19", "0", "0.pbf"],
			["raster", "19", "0", "0.png"],
			["raster", "unknown", "14", "13085", "7442.png"],
			["raster", "tm..dm", "14", "13085", "7442.png"],
			["tiles", "-1", "0", "0.pbf"],
			["tiles", "2", "4", "0.pbf"],
			["tiles", "2", "0", "4.pbf"],
			["tiles", "14", "1", "1.png"],
			["raster", "14", "1", "1.pbf"],
			["..", "etc", "passwd"],
			["tiles", "..", "1", "1.pbf"],
			["tiles", "a..b", "14", "13088", "7457.pbf"],
			["tiles", "bad/slug", "14", "13088", "7457.pbf"],
			["https://evil.test", "style.json"],
			["evil.test@maps.vietmap.vn", "style.json"],
			["style.json?apikey=injected"],
			["fonts", "Arial", "0-255.pbf"],
		];
		for (const parts of disallowed) {
			expect(resolveVietmapAsset(parts), JSON.stringify(parts)).toBeNull();
		}
	});

	test("upstream URL stays pinned to maps.vietmap.vn and style rewrite handles TileJSON and v8 styles without leaking hosts", () => {
		const asset = resolveVietmapAsset(["style.json"]);
		if (!asset) throw new Error("expected style asset");
		const url = vietmapUpstreamUrl(asset, "vm-test-key");
		expect(url.origin).toBe(VIETMAP_UPSTREAM_ORIGIN);
		expect(url.pathname).toBe("/maps/styles/tm/tiles.json");
		expect(url.searchParams.get("apikey")).toBe("vm-test-key");

		const fromTileJson = rewriteVietmapStyle({
			tilejson: "2.2.0",
			name: "Vietmap TM",
			tiles: [
				"https://maps.vietmap.vn/maps/tiles/tm/{z}/{x}/{y}@2x.png?apikey=leaked",
			],
			minzoom: 0,
			maxzoom: 20,
			bounds: [102.1, 8.1, 109.5, 23.4],
		});
		const tileJsonText = JSON.stringify(fromTileJson);
		expect(tileJsonText).not.toContain("maps.vietmap.vn");
		expect(tileJsonText).not.toContain("leaked");
		expect(fromTileJson).toEqual({
			version: 8,
			sources: {
				"vietmap-raster": {
					type: "raster",
					tiles: ["/api/hue/vietmap/raster/{z}/{x}/{y}.png"],
					tileSize: 256,
					minzoom: 0,
					maxzoom: 18,
					bounds: [102.1, 8.1, 109.5, 23.4],
				},
			},
			layers: [
				{
					id: "vietmap-raster",
					type: "raster",
					source: "vietmap-raster",
					paint: {
						"raster-opacity": 1,
					},
				},
			],
		});

		const fromDarkTileJson = rewriteVietmapStyle({
			tilejson: "2.2.0",
			tiles: [
				"https://maps.vietmap.vn/maps/tiles/dm/{z}/{x}/{y}@2x.png?apikey=leaked",
			],
		});
		expect(JSON.stringify(fromDarkTileJson)).toContain(
			"/api/hue/vietmap/raster/dm/{z}/{x}/{y}.png",
		);
		expect(() => rewriteVietmapStyle({ tiles: [] })).toThrow(
			"Invalid VIETMAP style",
		);

		const rewritten = rewriteVietmapStyle({
			version: 8,
			sprite: "https://maps.vietmap.vn/sprite?apikey=leaked",
			glyphs: "https://maps.vietmap.vn/fonts/{fontstack}/{range}.pbf",
			sources: {
				vm: {
					type: "vector",
					url: "https://maps.vietmap.vn/tiles.json?apikey=leaked",
					maxzoom: 22,
				},
			},
			layers: [
				{ id: "water", type: "fill", source: "vm", "source-layer": "water" },
				{ id: "labels", type: "symbol", source: "vm", "source-layer": "place" },
			],
		});
		const text = JSON.stringify(rewritten);
		expect(text).not.toContain("maps.vietmap.vn");
		expect(text).not.toContain("leaked");
		expect(text).toContain("/api/hue/vietmap/tiles/{z}/{x}/{y}.pbf");
		expect((rewritten.layers as unknown[]).length).toBe(1);

		const versioned = rewriteVietmapStyle({
			version: 8,
			sources: {
				openmaptiles: {
					type: "vector",
					tiles: [
						"https://maps.vietmap.vn/maps/tiles/vlc-20261217/{z}/{x}/{y}.pbf?apikey=leaked",
					],
					minzoom: 0,
					maxzoom: 15,
				},
			},
			layers: [
				{
					id: "roads",
					type: "line",
					source: "openmaptiles",
					"source-layer": "transportation",
				},
			],
		});
		const versionedText = JSON.stringify(versioned);
		expect(versionedText).not.toContain("maps.vietmap.vn");
		expect(versionedText).not.toContain("leaked");
		expect(versionedText).toContain(
			"/api/hue/vietmap/tiles/vlc-20261217/{z}/{x}/{y}.pbf",
		);
	});

	test("GET /api/hue/vietmap/[...asset] returns clean 503 when unconfigured and 404 for invalid assets or query strings", async () => {
		const unconfigured = await getVietmapAsset(
			new Request("http://localhost/api/hue/vietmap/style.json"),
			{ params: Promise.resolve({ asset: ["style.json"] }) },
		);
		expect(unconfigured.status).toBe(503);
		expect(await unconfigured.json()).toEqual({ error: "vietmap-unavailable" });

		const invalidPath = await getVietmapAsset(
			new Request("http://localhost/api/hue/vietmap/tiles/19/0/0.pbf"),
			{ params: Promise.resolve({ asset: ["tiles", "19", "0", "0.pbf"] }) },
		);
		expect(invalidPath.status).toBe(404);

		const withQuery = await getVietmapAsset(
			new Request("http://localhost/api/hue/vietmap/style.json?host=evil.test"),
			{ params: Promise.resolve({ asset: ["style.json"] }) },
		);
		expect(withQuery.status).toBe(404);
	});

	test("GET /api/hue/vietmap/[...asset] maps tile 404 to cached 204, validates PNG magic bytes, and keeps style/auth errors as 503", async () => {
		process.env.VIETMAP_ENABLED = "true";
		process.env.VIETMAP_TILEMAP_KEY = "vm-route-test-key";

		const validPng = new Uint8Array([
			0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
		]);
		const originalFetch = globalThis.fetch;
		const calls: string[] = [];
		let flakyAttempt = 0;

		globalThis.fetch = (async (input: RequestInfo | URL) => {
			const url = String(input);
			calls.push(url);
			if (url.includes("/maps/styles/tm/tiles.json")) {
				if (flakyAttempt === 0) {
					flakyAttempt++;
					return new Response("Not Found", { status: 404 });
				}
				return Response.json({
					tilejson: "2.2.0",
					tiles: [
						"https://maps.vietmap.vn/maps/tiles/tm/{z}/{x}/{y}@2x.png?apikey=vm-route-test-key",
					],
					minzoom: 0,
					maxzoom: 20,
				});
			}
			// Out-of-coverage ocean tile returns upstream 404 -> cached 204
			if (url.includes("/maps/tiles/tm/10/1/1@2x.png")) {
				return new Response("Not Found", { status: 404 });
			}
			// Auth error stays 503
			if (url.includes("/maps/tiles/tm/10/1/2@2x.png")) {
				return new Response("Forbidden", { status: 403 });
			}
			// HTML error with 200 is rejected (503) and NOT cached
			if (url.includes("/maps/tiles/tm/10/1/3@2x.png")) {
				if (calls.filter((u) => u.includes("/10/1/3@2x.png")).length === 1) {
					return new Response("<html>error</html>", {
						status: 200,
						headers: { "Content-Type": "text/html" },
					});
				}
				return new Response(validPng, {
					status: 200,
					headers: { "Content-Type": "image/png" },
				});
			}
			// Valid PNG tile succeeds and caches
			if (url.includes("/maps/tiles/tm/10/1/4@2x.png")) {
				return new Response(validPng, {
					status: 200,
					headers: { "Content-Type": "image/png" },
				});
			}
			return new Response("Server Error", { status: 500 });
		}) as typeof fetch;

		try {
			// Upstream 404 on style.json MUST stay 503 (never 204)
			const style404 = await getVietmapAsset(
				new Request("http://localhost/api/hue/vietmap/style.json"),
				{ params: Promise.resolve({ asset: ["style.json"] }) },
			);
			expect(style404.status).toBe(503);

			// Subsequent valid style.json converts TileJSON to MapLibre raster style
			const styleOk = await getVietmapAsset(
				new Request("http://localhost/api/hue/vietmap/style.json"),
				{ params: Promise.resolve({ asset: ["style.json"] }) },
			);
			expect(styleOk.status).toBe(200);
			const styleJson = (await styleOk.json()) as {
				version: number;
				sources: Record<string, { type: string; tiles: string[] }>;
				layers: Array<{ type: string; source: string }>;
			};
			expect(styleJson.version).toBe(8);
			expect(styleJson.sources["vietmap-raster"]?.type).toBe("raster");
			expect(styleJson.sources["vietmap-raster"]?.tiles).toEqual([
				"/api/hue/vietmap/raster/{z}/{x}/{y}.png",
			]);
			expect(JSON.stringify(styleJson)).not.toContain("vm-route-test-key");

			// Out-of-coverage tile 404 -> cached 204
			const tile404First = await getVietmapAsset(
				new Request("http://localhost/api/hue/vietmap/raster/10/1/1.png"),
				{ params: Promise.resolve({ asset: ["raster", "10", "1", "1.png"] }) },
			);
			expect(tile404First.status).toBe(204);
			const tile404Second = await getVietmapAsset(
				new Request("http://localhost/api/hue/vietmap/raster/10/1/1.png"),
				{ params: Promise.resolve({ asset: ["raster", "10", "1", "1.png"] }) },
			);
			expect(tile404Second.status).toBe(204);
			expect(calls.filter((u) => u.includes("/10/1/1@2x.png"))).toHaveLength(1);

			// 403 stays 503
			const tile403 = await getVietmapAsset(
				new Request("http://localhost/api/hue/vietmap/raster/10/1/2.png"),
				{ params: Promise.resolve({ asset: ["raster", "10", "1", "2.png"] }) },
			);
			expect(tile403.status).toBe(503);

			// 200 HTML page is rejected with 503 and NOT cached, so retry succeeds
			const html200 = await getVietmapAsset(
				new Request("http://localhost/api/hue/vietmap/raster/10/1/3.png"),
				{ params: Promise.resolve({ asset: ["raster", "10", "1", "3.png"] }) },
			);
			expect(html200.status).toBe(503);
			const retriedPng = await getVietmapAsset(
				new Request("http://localhost/api/hue/vietmap/raster/10/1/3.png"),
				{ params: Promise.resolve({ asset: ["raster", "10", "1", "3.png"] }) },
			);
			expect(retriedPng.status).toBe(200);
			expect(retriedPng.headers.get("content-type")).toBe("image/png");

			// Valid PNG tile returns 200 and caches
			const pngFirst = await getVietmapAsset(
				new Request("http://localhost/api/hue/vietmap/raster/10/1/4.png"),
				{ params: Promise.resolve({ asset: ["raster", "10", "1", "4.png"] }) },
			);
			expect(pngFirst.status).toBe(200);
			const pngBytes = new Uint8Array(await pngFirst.arrayBuffer());
			expect(pngBytes.slice(0, 4)).toEqual(
				new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
			);
			const pngSecond = await getVietmapAsset(
				new Request("http://localhost/api/hue/vietmap/raster/10/1/4.png"),
				{ params: Promise.resolve({ asset: ["raster", "10", "1", "4.png"] }) },
			);
			expect(pngSecond.status).toBe(200);
			expect(calls.filter((u) => u.includes("/10/1/4@2x.png"))).toHaveLength(1);
		} finally {
			globalThis.fetch = originalFetch;
		}
	});
});

/* --------------------------------------------------------- VIETMAP routing */

describe("VIETMAP optional routing provider", () => {
	test("refuses routing when disabled or unconfigured", async () => {
		await expect(
			requestVietmapRoute([107.5887, 16.4689], [107.5779, 16.4682], "car", {
				env: { VIETMAP_ROUTING_ENABLED: "false", VIETMAP_SERVICES_KEY: "k" },
			}),
		).rejects.toThrow("VIETMAP routing is unavailable");
	});

	test("normalizes valid VIETMAP route responses with provider='vietmap'", async () => {
		let requestedUrl = "";
		const route = await requestVietmapRoute(
			[107.5887, 16.4689],
			[107.5779, 16.4682],
			"car",
			{
				env: {
					VIETMAP_ROUTING_ENABLED: "true",
					VIETMAP_SERVICES_KEY: "vm-svc",
				},
				fetchImpl: (async (input: RequestInfo | URL) => {
					requestedUrl = String(input);
					return Response.json({
						paths: [
							{
								distance: 1450,
								time: 240_000,
								points: {
									type: "LineString",
									coordinates: [
										[107.5887, 16.4689],
										[107.5779, 16.4682],
									],
								},
							},
						],
					});
				}) as typeof fetch,
			},
		);
		expect(requestedUrl).toStartWith("https://maps.vietmap.vn/api/route?");
		expect(route.provider).toBe("vietmap");
		expect(route.distance).toBe(1450);
		expect(route.duration).toBe(240);
		expect(route.geometry.coordinates).toHaveLength(2);
	});
});

/* ------------------------------------------ PMTiles & Microsoft Buildings */

describe("PMTiles protocol & building footprints fallback", () => {
	test("registers pmtiles protocol idempotently on MapLibre and skips WeMap SDK", () => {
		// wemap-gl-js has no addProtocol method.
		expect(registerPmtilesProtocol({})).toBe(false);
		expect(registerPmtilesProtocol(null)).toBe(false);

		const registered: string[] = [];
		const fakeMaplibre = {
			addProtocol: (name: string) => {
				registered.push(name);
			},
		};
		expect(registerPmtilesProtocol(fakeMaplibre)).toBe(true);
		expect(registerPmtilesProtocol(fakeMaplibre)).toBe(true);
		expect(registered).toEqual(["pmtiles"]);
	});

	test("falls back to public/hue/local/buildings.geojson on WeMap or when PMTiles URL is absent/invalid", () => {
		expect(
			resolveHueBuildingsConfig({
				engine: "wemap",
				pmtilesUrl: "https://cdn.example.com/hue-buildings.pmtiles",
			}),
		).toMatchObject({
			kind: "geojson",
			url: hueLocalBuildingsAssetUrl,
		});

		expect(
			resolveHueBuildingsConfig({
				engine: "maplibre",
				pmtilesUrl: "",
			}),
		).toMatchObject({
			kind: "geojson",
			url: hueLocalBuildingsAssetUrl,
		});

		expect(normalizePmtilesUrl("http://insecure.test/b.pmtiles")).toBeNull();
		expect(normalizePmtilesUrl("javascript:alert(1)")).toBeNull();
		expect(normalizePmtilesUrl("/hue/local/../secret.pmtiles")).toBeNull();

		expect(
			resolveHueBuildingsConfig({
				engine: "maplibre",
				pmtilesUrl: "https://tiles.example.org/hue-buildings.pmtiles",
			}),
		).toMatchObject({
			kind: "pmtiles",
			url: "pmtiles://https://tiles.example.org/hue-buildings.pmtiles",
			fallbackUrl: hueLocalBuildingsAssetUrl,
		});

		expect(
			resolveHueBuildingsConfig({
				engine: "maplibre",
				localPmtilesAvailable: true,
			}),
		).toMatchObject({
			kind: "pmtiles",
			url: "pmtiles:///hue/local/hue-buildings.pmtiles",
			fallbackUrl: hueLocalBuildingsAssetUrl,
		});
	});
});

/* ------------------------------------------- Real house-number extraction */

describe("real house-number extraction from published Huế addresses", () => {
	test("extracts real leading house numbers and returns null when none exists", () => {
		expect(extractHouseNumber("02 Trần Quốc Tuấn")).toBe("02");
		expect(extractHouseNumber("15/3 Lê Lợi")).toBe("15/3");
		expect(extractHouseNumber("5/604 Bùi Thị Xuân")).toBe("5/604");
		expect(extractHouseNumber("245A Bùi Thị Xuân")).toBe("245A");
		expect(extractHouseNumber("Số 4 Kim Trà, P. Tứ Hạ, TX. Hương Trà")).toBe(
			"4",
		);
		expect(extractHouseNumber("12-14 Hùng Vương")).toBe("12-14");

		// Addresses without real leading house numbers must return null.
		expect(extractHouseNumber("Đường Hồ Chí Minh")).toBeNull();
		expect(
			extractHouseNumber("Thôn Thuận Lợi, X. Bình Tiến, TX. Hương Trà"),
		).toBeNull();
		expect(extractHouseNumber("Đường 23 Tháng 8")).toBeNull();
		expect(extractHouseNumber("Sông Bồ")).toBeNull();
		expect(extractHouseNumber("2025 Huế")).toBeNull();
		expect(extractHouseNumber("")).toBeNull();
		expect(extractHouseNumber(null)).toBeNull();
	});

	test("extracts only real addresses from public/hue/pois.geojson and companies.geojson without fabricating", () => {
		const collection = extractHouseNumberFeatureCollection(pois, companies);
		expect(collection.type).toBe("FeatureCollection");
		// Real published Huế addresses contain ~500 leading house numbers.
		expect(collection.features.length).toBeGreaterThan(400);
		expect(collection.features.length).toBeLessThanOrEqual(610);

		const reviewCompanyIds = new Set(
			companies.features
				.filter((f) => f.properties?.sample === false)
				.map((f) => String(f.properties?.address ?? "")),
		);
		for (const feature of collection.features) {
			const hn = String(feature.properties?.houseNumber ?? "");
			const addr = String(feature.properties?.address ?? "");
			expect(hn.length).toBeGreaterThan(0);
			expect(addr).toContain(hn);
			expect(reviewCompanyIds.has(addr)).toBe(false);
		}
	});
});

/* ------------------------------------------- Engine, credits & Atlas UI */

describe("VIETMAP basemap engine routing, credits and /hue/atlas UI", () => {
	test("hybrid maps route VIETMAP to MapLibre while preserving WeMap defaults", () => {
		expect(hueMapEngine(true, "vietmap")).toBe("maplibre");
		expect(hueMapEngine(false, "vietmap")).toBe("wemap");
		expect(hueMapEngine(undefined, "vietmap")).toBe("wemap");
		expect(wemapBasemapKind("maplibre", "vietmap")).toBe("vietmap");
		expect(wemapBasemapKind("wemap", "vietmap")).toBe("local");

		const vietmapCredits = hueMapCredits({
			locale: "vi",
			engine: "maplibre",
			vietmapBasemap: true,
		})
			.map((credit) => credit.label)
			.join(" · ");
		expect(vietmapCredits).toContain("Nền: VIETMAP");
		expect(vietmapCredits).not.toContain("Nền: WeMap");
	});

	test("vietmapBasemapSources normalizes relative tile URLs to same-origin absolute URLs and hueModeStyle tunes raster modes", () => {
		const prevWindow = (globalThis as { window?: unknown }).window;
		(globalThis as { window?: unknown }).window = {
			location: { origin: "http://127.0.0.1:3000" },
		};
		try {
			const sources = vietmapBasemapSources({
				version: 8,
				sources: {
					"vietmap-raster": {
						type: "raster",
						tiles: ["/api/hue/vietmap/raster/{z}/{x}/{y}.png"],
						tileSize: 256,
						maxzoom: 22,
					},
					"vietmap-dark": {
						type: "raster",
						tiles: ["/api/hue/vietmap/raster/dm/{z}/{x}/{y}.png"],
						tileSize: 256,
						maxzoom: 18,
					},
					evil: {
						type: "raster",
						tiles: ["https://evil.test/api/hue/vietmap/raster/{z}/{x}/{y}.png"],
					},
				},
				layers: [],
			} as never);
			expect(Object.keys(sources).sort()).toEqual([
				"vietmap-dark",
				"vietmap-raster",
			]);
			expect(sources["vietmap-raster"]?.tiles).toEqual([
				"http://127.0.0.1:3000/api/hue/vietmap/raster/{z}/{x}/{y}.png",
			]);
			expect(sources["vietmap-raster"]?.maxzoom).toBe(18);
			expect(sources["vietmap-dark"]?.tiles).toEqual([
				"http://127.0.0.1:3000/api/hue/vietmap/raster/dm/{z}/{x}/{y}.png",
			]);
		} finally {
			if (prevWindow === undefined) {
				delete (globalThis as { window?: unknown }).window;
			} else {
				(globalThis as { window?: unknown }).window = prevWindow;
			}
		}

		const rasterBase: HueBasemapStyle = {
			sources: {
				"vietmap-raster": {
					type: "raster",
					tiles: ["/api/hue/vietmap/raster/{z}/{x}/{y}.png"],
					tileSize: 256,
				},
			},
			layers: [
				{
					id: "vietmap-raster",
					type: "raster",
					source: "vietmap-raster",
					paint: { "raster-opacity": 1 },
				},
			],
		};

		const light = hueModeStyle(rasterBase, "light");
		const threeD = hueModeStyle(rasterBase, "3d");
		const minimal = hueModeStyle(rasterBase, "minimal");
		const dark = hueModeStyle(rasterBase, "dark");

		expect(light.layers).toEqual(rasterBase.layers);
		expect(threeD.layers).toEqual(light.layers);
		const minimalPaint = (
			minimal.layers[0] as { paint?: Record<string, unknown> }
		).paint;
		const darkPaint = (dark.layers[0] as { paint?: Record<string, unknown> })
			.paint;
		expect(minimalPaint?.["raster-saturation"]).toBeLessThan(0);
		expect(minimalPaint?.["raster-brightness-min"]).toBeGreaterThan(0);
		expect(darkPaint?.["raster-saturation"]).toBeLessThan(0);
		expect(darkPaint?.["raster-brightness-max"]).toBeLessThan(1);
	});

	test("basemap error evaluation tolerates transient tile failures and hides flat local fills only while VIETMAP raster is active", () => {
		expect(hueBasemapMaxConsecutiveTileErrors).toBe(3);

		// Fatal parse/auth/style errors tear down immediately
		expect(
			isFatalBasemapError({
				message: "Unable to parse the tile, got error: Unimplemented type: 4",
			}),
		).toBe(true);
		expect(isFatalBasemapError({ status: 403 })).toBe(true);
		expect(
			isFatalBasemapError({
				url: "http://localhost/api/hue/vietmap/style.json",
			}),
		).toBe(true);
		expect(
			evaluateBasemapError(
				{ tilesLoaded: true, consecutiveTileErrors: 0 },
				{ message: "Unable to parse the tile" },
			).tearDown,
		).toBe(true);

		// Transient tile errors once tiles have loaded require >= 3 consecutive failures
		const err1 = evaluateBasemapError(
			{ tilesLoaded: true, consecutiveTileErrors: 0 },
			{
				status: 503,
				url: "http://localhost/api/hue/vietmap/raster/10/1/1.png",
			},
		);
		expect(err1.tearDown).toBe(false);
		expect(err1.nextState.consecutiveTileErrors).toBe(1);

		const err2 = evaluateBasemapError(err1.nextState, {
			status: 503,
			url: "http://localhost/api/hue/vietmap/raster/10/1/2.png",
		});
		expect(err2.tearDown).toBe(false);
		expect(err2.nextState.consecutiveTileErrors).toBe(2);

		const err3 = evaluateBasemapError(err2.nextState, {
			status: 503,
			url: "http://localhost/api/hue/vietmap/raster/10/1/3.png",
		});
		expect(err3.tearDown).toBe(true);
		expect(err3.nextState.consecutiveTileErrors).toBe(0);

		// Flat local surface fills hide only while VIETMAP basemap style is active
		expect(hueLocalSurfaceFillsVisible("vietmap", true)).toBe(false);
		expect(hueLocalSurfaceFillsVisible("vietmap", false)).toBe(true);
		expect(hueLocalSurfaceFillsVisible("local", false)).toBe(true);
		expect(hueLocalSurfaceFillsVisible("wemap", true)).toBe(true);
	});

	test("/hue/atlas renders WeMap SDK primary / MapLibre fallback status and 2D/3D controls in VI & EN", () => {
		const Provider = LocaleProvider as unknown as (props: {
			locale: Locale;
			children?: ReactElement;
		}) => ReactElement;
		const data: Data = {
			wards: {
				type: "FeatureCollection",
				features: [
					{
						type: "Feature",
						properties: {
							code: "19789",
							id: "19789",
							name: "Phường Thuận Hóa",
							population: 98923,
							areaKm2: 7.57,
						},
						geometry: {
							type: "Polygon",
							coordinates: [
								[
									[107.58, 16.46],
									[107.6, 16.46],
									[107.6, 16.48],
									[107.58, 16.46],
								],
							],
						},
					},
				],
			},
		};
		const scope: StudyScope = {
			wards: [],
			centers: [],
			industry: "cafe",
			radiusKm: 0.5,
		};

		const renderAtlas = (locale: Locale, onlineBasemap: boolean) =>
			renderToStaticMarkup(
				createElement(
					Provider,
					{ locale },
					createElement(Atlas, {
						locale,
						onlineBasemap,
						data,
						scope,
						update: () => {},
						loadRoads: () => {},
					}),
				),
			);

		const viWemap = renderAtlas("vi", true);
		expect(viWemap).toContain('data-atlas-engine="wemap"');
		expect(viWemap).toContain("WeMap SDK");
		expect(viWemap).toContain("2D · Phẳng");
		expect(viWemap).toContain("3D · Khối phường &amp; toà nhà");

		const enFallback = renderAtlas("en", false);
		expect(enFallback).toContain('data-atlas-engine="maplibre"');
		expect(enFallback).toContain("MapLibre GL (automatic fallback");
		expect(enFallback).toContain("2D · Flat");
		expect(enFallback).toContain("3D · Extruded wards &amp; buildings");
	});
});
