import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GET as getIsochrone } from "../../src/app/api/hue/isochrone/route";
import {
	buildImperialLandmarksCollection,
	createImperialBaseStyle,
	IMPERIAL_HUE_PALETTE,
	IMPERIAL_LAYER_IDS,
	imperialBuildingExtrusionLayer,
	imperialLandmarkHaloLayers,
} from "../../src/features/hue/engines/imperial-hue-style";
import {
	createLocalMapLibreFallbackStyle,
	extractOpenFreeMapOverlay,
	loadOpenFreeMapStyle,
	OPENFREEMAP_BRIGHT_STYLE_URL,
	OPENFREEMAP_LAYER_PREFIX,
	OPENFREEMAP_SOURCE_PREFIX,
} from "../../src/features/hue/engines/openfreemap-style";
import {
	buildFallbackIsochrones,
	countPointsInIsochrones,
	fallbackContourRadiusKm,
	fetchHueIsochrones,
	geometryContainsPoint,
	HUE_FALLBACK_SPEED_KMH,
} from "../../src/features/hue/engines/valhalla-hue";
import type { Data } from "../../src/features/hue/model";
import { sights } from "../../src/features/hue/sights-data";
import { Customers } from "../../src/features/hue/studies/Customers";
import { Heritage } from "../../src/features/hue/studies/Heritage";
import type { StudyScope } from "../../src/features/hue/studies/study";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const HUE_CENTER = { lon: 107.5909, lat: 16.4637 } as const;
const root = join(import.meta.dir, "../..");

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
	children?: ReactElement;
}) => ReactElement;

/* ----------------------------------------------------- /api/hue/isochrone */

describe("GET /api/hue/isochrone + valhalla-hue engine", () => {
	test("returns deterministic 5/10/15-min fallback GeoJSON polygons for valid Huế coords", async () => {
		const prevValhalla = process.env.ECOM_VALHALLA_URL;
		const prevIso = process.env.ISOCHRONE_URL;
		delete process.env.ECOM_VALHALLA_URL;
		delete process.env.ISOCHRONE_URL;

		try {
			const req1 = new Request(
				`http://localhost:3000/api/hue/isochrone?lon=${HUE_CENTER.lon}&lat=${HUE_CENTER.lat}&costing=auto&contours=5,10,15`,
			);
			const res1 = await getIsochrone(req1);
			expect(res1.status).toBe(200);
			expect(res1.headers.get("X-Content-Type-Options")).toBe("nosniff");
			expect(res1.headers.get("X-Api-Provider")).toBeNull();
			expect(res1.headers.get("X-Api-Fallback")).toBeNull();
			const body1 = await res1.json();

			const req2 = new Request(
				`http://localhost:3000/api/hue/isochrone?lon=${HUE_CENTER.lon}&lat=${HUE_CENTER.lat}&costing=auto&contours=5,10,15`,
			);
			const res2 = await getIsochrone(req2);
			const body2 = await res2.json();

			// Deterministic polygons across identical calls.
			expect(body1).toEqual(body2);
			expect(body1.provider).toBe("fallback");
			expect(body1.costing).toBe("auto");
			expect(body1.contours).toEqual([5, 10, 15]);
			expect(body1.note.vi.length).toBeGreaterThan(10);
			expect(body1.note.en.length).toBeGreaterThan(10);
			expect(body1.geojson.type).toBe("FeatureCollection");
			expect(body1.geojson.features).toHaveLength(3);
			// Largest contour first for layered MapLibre rendering.
			expect(
				body1.geojson.features.map(
					(f: { properties: { minutes: number } }) => f.properties.minutes,
				),
			).toEqual([15, 10, 5]);
			for (const feature of body1.geojson.features) {
				expect(feature.geometry.type).toBe("Polygon");
				const ring = feature.geometry.coordinates[0];
				expect(ring.length).toBeGreaterThanOrEqual(64);
				expect(ring[0]).toEqual(ring[ring.length - 1]);
				expect(geometryContainsPoint(feature.geometry, HUE_CENTER)).toBe(true);
			}
		} finally {
			if (prevValhalla !== undefined)
				process.env.ECOM_VALHALLA_URL = prevValhalla;
			if (prevIso !== undefined) process.env.ISOCHRONE_URL = prevIso;
		}
	});

	test("rejects coordinates outside Huế bounding box with HTTP 400", async () => {
		const hanoi = await getIsochrone(
			new Request(
				"http://localhost:3000/api/hue/isochrone?lon=105.85&lat=21.03&costing=auto",
			),
		);
		expect(hanoi.status).toBe(400);

		const missing = await getIsochrone(
			new Request("http://localhost:3000/api/hue/isochrone?costing=auto"),
		);
		expect(missing.status).toBe(400);

		const nanCoord = await getIsochrone(
			new Request("http://localhost:3000/api/hue/isochrone?lon=abc&lat=16.46"),
		);
		expect(nanCoord.status).toBe(400);
	});

	test("rejects invalid costing and invalid contours with HTTP 400", async () => {
		const badCosting = await getIsochrone(
			new Request(
				`http://localhost:3000/api/hue/isochrone?lon=${HUE_CENTER.lon}&lat=${HUE_CENTER.lat}&costing=helicopter`,
			),
		);
		expect(badCosting.status).toBe(400);

		const tooManyContours = await getIsochrone(
			new Request(
				`http://localhost:3000/api/hue/isochrone?lon=${HUE_CENTER.lon}&lat=${HUE_CENTER.lat}&contours=5,10,15,20`,
			),
		);
		expect(tooManyContours.status).toBe(400);

		const outOfRangeContour = await getIsochrone(
			new Request(
				`http://localhost:3000/api/hue/isochrone?lon=${HUE_CENTER.lon}&lat=${HUE_CENTER.lat}&contours=5,45`,
			),
		);
		expect(outOfRangeContour.status).toBe(400);
	});

	test("scales fallback radii strictly by urban Huế travel speeds", () => {
		expect(HUE_FALLBACK_SPEED_KMH).toEqual({
			auto: 24,
			bicycle: 12,
			pedestrian: 4.5,
		});
		const auto10 = fallbackContourRadiusKm("auto", 10);
		const bike10 = fallbackContourRadiusKm("bicycle", 10);
		const walk10 = fallbackContourRadiusKm("pedestrian", 10);
		expect(auto10).toBeGreaterThan(bike10);
		expect(bike10).toBeGreaterThan(walk10);
		expect(walk10).toBeGreaterThan(0);
	});

	test("overlapping catchment fills stay light while edges remain distinct", () => {
		const fallback = buildFallbackIsochrones({
			origin: HUE_CENTER,
			costing: "auto",
			contours: [5, 10, 15],
		});
		const opacities = fallback.geojson.features.map(
			(feature) => feature.properties.fillOpacity,
		);
		expect(opacities.every((value) => value > 0 && value <= 0.1)).toBe(true);
		expect(
			new Set(fallback.geojson.features.map((f) => f.properties.color)).size,
		).toBe(3);
		// Innermost composite stays below a third opacity instead of hiding lanes.
		const stacked =
			1 -
			fallback.geojson.features.reduce(
				(clear, feature) => clear * (1 - feature.properties.fillOpacity),
				1,
			);
		expect(stacked).toBeLessThan(0.25);
	});

	test("falls back cleanly when configured Valhalla fails or times out", async () => {
		const failingFetch = (async () => {
			throw new Error("ECONNREFUSED");
		}) as unknown as typeof fetch;

		const result = await fetchHueIsochrones(
			{
				origin: HUE_CENTER,
				costing: "bicycle",
				contours: [5, 10, 15],
			},
			{
				env: { ECOM_VALHALLA_URL: "https://valhalla.example.test" },
				fetchImpl: failingFetch,
				timeoutMs: 250,
			},
		);

		expect(result.provider).toBe("fallback");
		expect(result.costing).toBe("bicycle");
		expect(result.geojson.features).toHaveLength(3);
	});

	test("countPointsInIsochrones counts real POIs and sample businesses per ring", () => {
		const fallback = buildFallbackIsochrones({
			origin: HUE_CENTER,
			costing: "pedestrian",
			contours: [5, 10, 15],
		});
		// Pedestrian 5 min radius ≈ 0.30 km, 10 min ≈ 0.60 km, 15 min ≈ 0.90 km.
		const kmPerLat = 111.195;
		const pois: GeoJSON.FeatureCollection = {
			type: "FeatureCollection",
			features: [
				{
					type: "Feature",
					properties: { id: "p1", name: "Cà phê Gần", kind: "cafe" },
					geometry: {
						type: "Point",
						coordinates: [HUE_CENTER.lon, HUE_CENTER.lat + 0.05 / kmPerLat],
					},
				},
				{
					type: "Feature",
					properties: { id: "p2", name: "", kind: "cafe" },
					geometry: {
						type: "Point",
						coordinates: [HUE_CENTER.lon, HUE_CENTER.lat + 0.45 / kmPerLat],
					},
				},
				{
					type: "Feature",
					properties: { id: "p3", name: "Quán Xa", kind: "restaurant" },
					geometry: {
						type: "Point",
						coordinates: [HUE_CENTER.lon, HUE_CENTER.lat + 2.5 / kmPerLat],
					},
				},
			],
		};
		const companies: GeoJSON.FeatureCollection = {
			type: "FeatureCollection",
			features: [
				{
					type: "Feature",
					properties: { id: "c1", name: "Công ty Mẫu", sample: true },
					geometry: {
						type: "Point",
						coordinates: [HUE_CENTER.lon, HUE_CENTER.lat + 0.08 / kmPerLat],
					},
				},
				{
					type: "Feature",
					properties: { id: "c2", name: "Hồ sơ rà soát", sample: false },
					geometry: {
						type: "Point",
						coordinates: [HUE_CENTER.lon, HUE_CENTER.lat + 0.08 / kmPerLat],
					},
				},
			],
		};

		const counts = countPointsInIsochrones(fallback, pois, companies);
		expect(counts).toEqual([
			{ minutes: 5, pois: 1, namedPois: 1, companies: 1 },
			{ minutes: 10, pois: 2, namedPois: 1, companies: 1 },
			{ minutes: 15, pois: 2, namedPois: 1, companies: 1 },
		]);
	});
});

/* ----------------------------------------------------- openfreemap-style */

describe("openfreemap-style loader and automatic local fallback", () => {
	test("falls back to local MapLibre style on network error without glyphs", async () => {
		const networkError = (async () => {
			throw new TypeError("fetch failed");
		}) as unknown as typeof fetch;

		const result = await loadOpenFreeMapStyle({ fetchImpl: networkError });
		expect(result.status).toBe("fallback");
		expect(result.basemapLayers).toEqual([]);
		expect(result.style.version).toBe(8);
		expect("glyphs" in result.style).toBe(false);
		expect(JSON.stringify(result.style)).not.toContain("/hue/fonts/");
	});

	test("falls back automatically when request times out", async () => {
		const hangingFetch = ((_input: unknown, init?: RequestInit) =>
			new Promise((_resolve, reject) => {
				init?.signal?.addEventListener("abort", () => {
					reject(new DOMException("Aborted", "AbortError"));
				});
			})) as unknown as typeof fetch;

		const result = await loadOpenFreeMapStyle({
			fetchImpl: hangingFetch,
			timeoutMs: 30,
		});
		expect(result.status).toBe("fallback");
		expect(result.reason).toBe("timeout");
		expect("glyphs" in result.style).toBe(false);
	});

	test("reports caller cancellation distinctly from a timeout", async () => {
		const parent = new AbortController();
		const hangingFetch = ((_input: unknown, init?: RequestInit) =>
			new Promise((_resolve, reject) => {
				init?.signal?.addEventListener("abort", () => {
					reject(new DOMException("Aborted", "AbortError"));
				});
			})) as unknown as typeof fetch;
		const pending = loadOpenFreeMapStyle({
			fetchImpl: hangingFetch,
			signal: parent.signal,
			timeoutMs: 1_000,
		});
		parent.abort(new Error("switch_source"));
		const result = await pending;
		expect(result.status).toBe("fallback");
		expect(result.reason).toBe("aborted");
		expect("glyphs" in result.style).toBe(false);
	});

	test("retries cleanly after a provider failure", async () => {
		const validStyle = {
			version: 8 as const,
			sources: {
				openmaptiles: {
					type: "vector",
					url: "https://tiles.openfreemap.org/planet",
				},
			},
			layers: [
				{
					id: "water",
					type: "fill",
					source: "openmaptiles",
					"source-layer": "water",
				},
			],
		};
		let calls = 0;
		const flakyFetch = (async () => {
			calls += 1;
			if (calls === 1) throw new TypeError("fetch failed");
			return new Response(JSON.stringify(validStyle), {
				status: 200,
				headers: { "Content-Type": "application/json" },
			});
		}) as unknown as typeof fetch;
		const first = await loadOpenFreeMapStyle({ fetchImpl: flakyFetch });
		expect(first.status).toBe("fallback");
		const second = await loadOpenFreeMapStyle({ fetchImpl: flakyFetch });
		expect(second.status).toBe("openfreemap");
		expect(calls).toBe(2);
	});

	test("Customers exposes a manual OpenFreeMap retry without a page reload", () => {
		const customers = readFileSync(
			join(root, "src/features/hue/studies/Customers.tsx"),
			"utf8",
		);
		const studyMap = readFileSync(
			join(root, "src/features/hue/studies/StudyMap.tsx"),
			"utf8",
		);
		expect(customers).toContain("styleRetryKey");
		expect(customers).toContain("setStyleRetry");
		expect(customers).toMatch(/onClick=\{\(\) => setStyleRetry/);
		expect(studyMap).toContain("styleRetryKey?: number");
		expect(studyMap).toMatch(/\[map, engine, stylePreset, styleRetryKey\]/);
	});

	test("extracts geometry-only OpenFreeMap overlay layers and strips symbol/pattern refs", async () => {
		const validStyle = {
			version: 8 as const,
			name: "Bright",
			sources: {
				openmaptiles: {
					type: "vector",
					url: "https://tiles.openfreemap.org/planet",
				},
			},
			layers: [
				{
					id: "background",
					type: "background",
					paint: { "background-color": "#f8f4f0" },
				},
				{
					id: "water",
					type: "fill",
					source: "openmaptiles",
					"source-layer": "water",
					paint: { "fill-color": "#80deea", "fill-pattern": "water-sprite" },
				},
				{
					id: "place-label",
					type: "symbol",
					source: "openmaptiles",
					"source-layer": "place",
					layout: { "text-field": "{name}" },
				},
			],
		};

		const okFetch = (async () =>
			new Response(JSON.stringify(validStyle), {
				status: 200,
				headers: { "Content-Type": "application/json" },
			})) as unknown as typeof fetch;

		const loaded = await loadOpenFreeMapStyle({
			url: OPENFREEMAP_BRIGHT_STYLE_URL,
			fetchImpl: okFetch,
		});
		expect(loaded.status).toBe("openfreemap");
		expect(Object.keys(loaded.basemapSources)).toEqual([
			`${OPENFREEMAP_SOURCE_PREFIX}openmaptiles`,
		]);
		expect(loaded.basemapLayers).toHaveLength(1);
		expect(loaded.basemapLayers[0]?.id).toBe(
			`${OPENFREEMAP_LAYER_PREFIX}water`,
		);
		expect(
			(loaded.basemapLayers[0]?.paint as Record<string, unknown>)?.[
				"fill-pattern"
			],
		).toBeUndefined();

		const extracted = extractOpenFreeMapOverlay(validStyle as never);
		expect(extracted.basemapLayers).toHaveLength(1);
		expect(createLocalMapLibreFallbackStyle().glyphs).toBeUndefined();
	});
});

/* ----------------------------------------------------- imperial-hue-style */

describe("imperial-hue-style palette and 3D extrusion config", () => {
	test("defines cohesive Imperial Huế palette", () => {
		expect(IMPERIAL_HUE_PALETTE.parchment).toBe("#f6ecd6");
		expect(IMPERIAL_HUE_PALETTE.riverJade).toBe("#5ea49e");
		expect(IMPERIAL_HUE_PALETTE.citadelVermilion).toBe("#9e2a2b");
		expect(IMPERIAL_HUE_PALETTE.royalGold).toBe("#b58938");
	});

	test("declares standalone base style with zero /hue/fonts/ requests", () => {
		const style = createImperialBaseStyle();
		expect(style.version).toBe(8);
		expect("glyphs" in style).toBe(false);
		expect(JSON.stringify(style)).not.toContain("/hue/fonts/");
	});

	test("builds measured 3D building extrusion and real landmark halos without invented ward relief", () => {
		const buildings = imperialBuildingExtrusionLayer();
		expect(buildings.id).toBe(IMPERIAL_LAYER_IDS.buildingExtrusion);
		expect(buildings.type).toBe("fill-extrusion");
		expect((buildings.layout as { visibility: string }).visibility).toBe(
			"visible",
		);
		expect(
			(buildings.paint as Record<string, unknown>)["fill-extrusion-height"],
		).toBeDefined();

		const hidden = imperialBuildingExtrusionLayer(undefined, false);
		expect((hidden.layout as { visibility: string }).visibility).toBe("none");

		const halos = imperialLandmarkHaloLayers();
		expect(halos.map((l) => l.id)).toEqual([
			IMPERIAL_LAYER_IDS.landmarkHalo,
			IMPERIAL_LAYER_IDS.landmarkCore,
		]);

		const landmarks = buildImperialLandmarksCollection();
		expect(landmarks.features).toHaveLength(sights.length);
	});
});

/* ------------------------------------------- Wikimedia Commons & SSR wiring */

describe("Wikimedia Commons metadata integrity and page wiring", () => {
	const publicDir = join(import.meta.dir, "../../public");
	const sightCredits = JSON.parse(
		readFileSync(join(publicDir, "hue/sights/credits.json"), "utf8"),
	) as Array<{
		file: string;
		commons: string;
		page: string;
		author: string;
		license: string;
		licenseUrl: string;
	}>;
	const mediaCreditsJson = JSON.parse(
		readFileSync(join(publicDir, "hue/media/credits.json"), "utf8"),
	) as Array<{
		file: string;
		commons: string;
		page: string;
		author: string;
		license: string;
		licenseUrl: string;
	}>;
	const manifestByFile = new Map(
		[...sightCredits, ...mediaCreditsJson].map(
			(entry) => [entry.file, entry] as const,
		),
	);

	test("every displayed heritage photo matches a shipped file and verified Wikimedia Commons credit", () => {
		expect(sights).toHaveLength(20);
		for (const item of sights) {
			const credit = manifestByFile.get(item.photo.file);
			expect(
				credit,
				`missing manifest entry for ${item.photo.file}`,
			).toBeDefined();
			if (!credit) throw new Error(`missing credit for ${item.photo.file}`);
			expect(item.photo.file.startsWith("/hue/")).toBe(true);
			expect(existsSync(join(publicDir, item.photo.file.slice(1)))).toBe(true);
			expect(item.photo.author).toBe(credit.author);
			expect(item.photo.license).toBe(credit.license);
			expect(item.photo.licenseUrl).toBe(credit.licenseUrl);
			expect(item.photo.page).toBe(credit.page);
			expect(
				item.photo.page.startsWith("https://commons.wikimedia.org/wiki/File:"),
			).toBe(true);
			expect(item.photo.license.length).toBeGreaterThan(0);
		}
	});

	test("/hue/customers renders MapLibre + OpenFreeMap preset + Heatmap + Valhalla panel without Google Maps", () => {
		const data: Data = {
			pois: { type: "FeatureCollection", features: [] },
			wards: { type: "FeatureCollection", features: [] },
			city: { type: "FeatureCollection", features: [] },
		};
		const scope: StudyScope = {
			wards: [],
			centers: [HUE_CENTER],
			industry: "cafe",
			radiusKm: 1,
		};
		const html = renderToStaticMarkup(
			createElement(
				Provider,
				{ locale: "vi" },
				createElement(Customers, {
					locale: "vi",
					onlineBasemap: false,
					data,
					scope,
					update: () => {},
					loadRoads: () => {},
				}),
			),
		);
		expect(html).toContain('data-map-engine="maplibre"');
		expect(html).toContain('data-style-preset="openfreemap"');
		expect(html).toContain("Valhalla");
		expect(html).toContain("Ô tô");
		expect(html).toContain("Xe đạp");
		expect(html).toContain("Đi bộ");
		expect(html).not.toContain("HueGoogleBasemap");
		expect(html).not.toContain("maps.googleapis.com");
	});

	test("/hue/heritage starts with map controls and no showcase or survey", () => {
		const html = renderToStaticMarkup(
			createElement(
				Provider,
				{ locale: "vi" },
				createElement(Heritage, { locale: "vi", onlineBasemap: false }),
			),
		);
		expect(html).toContain("Tìm địa danh Huế");
		expect(html).toContain("Khám phá");
		expect(html).toContain("Khám phá (20 mốc)");
		expect(html).toContain("Kinh thành (6)");
		expect(html).toContain("Công cụ");
		expect(html).not.toContain("heritage-showcase");
		expect(html).not.toContain("study-ai");
		expect(html).not.toContain("HueGoogleBasemap");
		expect(html).not.toContain("maps.googleapis.com");
	});
});
