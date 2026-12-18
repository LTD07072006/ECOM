import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import proj4 from "proj4";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	ESRI_WORLD_IMAGERY_URL,
	formatMeasureArea,
	formatMeasureDistance,
	nextBasemapOnTileError,
	nudgeByMeters,
	OSM_TILE_URL,
	OpenLayersCompareMap,
	projectToUtm48N,
	TILE_ERROR_FALLBACK_THRESHOLD,
	UTM_48N_CODE,
	UTM_48N_PROJ4,
} from "../../src/features/hue/engines/OpenLayersCompareMap";
import type { Data } from "../../src/features/hue/model";
import { type Coordinates, distanceKm } from "../../src/features/hue/points";
import { Compare } from "../../src/features/hue/studies/Compare";
import {
	demoCenters,
	type StudyScope,
} from "../../src/features/hue/studies/study";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const emptyCollection: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};

const minimalData: Data = {
	version: "test-ol-compare",
	city: emptyCollection,
	wards: emptyCollection,
	pois: emptyCollection,
	companies: emptyCollection,
};

const demoScope: StudyScope = {
	wards: [],
	centers: demoCenters,
	industry: "cafe",
	radiusKm: 0.5,
};

describe("UTM Zone 48N (EPSG:32648) projection accuracy", () => {
	proj4.defs(UTM_48N_CODE, UTM_48N_PROJ4);

	test("matches Proj4js to sub-centimetre precision across Huế demo sites", () => {
		const samples: Coordinates[] = [
			demoCenters[0],
			demoCenters[1],
			{ lon: 105.0, lat: 16.0 }, // Zone 48N central meridian -> 500,000 m E
			{ lon: 107.5847, lat: 16.4637 },
		];

		for (const point of samples) {
			const result = projectToUtm48N(point.lon, point.lat);
			expect(result).not.toBeNull();
			const [expectedE, expectedN] = proj4("EPSG:4326", UTM_48N_CODE, [
				point.lon,
				point.lat,
			]);
			expect(Math.abs((result?.easting ?? 0) - expectedE)).toBeLessThan(0.01);
			expect(Math.abs((result?.northing ?? 0) - expectedN)).toBeLessThan(0.01);
			expect(result?.formatted).toContain("48N ");
			expect(result?.formatted).toContain("E ");
			expect(result?.formatted).toContain("N");
		}
	});

	test("places the Zone 48N central meridian (105°E) at exactly 500,000 m Easting", () => {
		const meridian = projectToUtm48N(105.0, 16.46);
		expect(meridian).not.toBeNull();
		expect(meridian?.easting).toBeCloseTo(500_000, 3);
		expect(meridian?.northing).toBeGreaterThan(1_800_000);
	});

	test("rejects non-finite and out-of-range UTM coordinates", () => {
		expect(projectToUtm48N(Number.NaN, 16.46)).toBeNull();
		expect(projectToUtm48N(107.56, Number.POSITIVE_INFINITY)).toBeNull();
		expect(projectToUtm48N(181, 16.46)).toBeNull();
		expect(projectToUtm48N(107.56, 85)).toBeNull();
		expect(projectToUtm48N(107.56, -85)).toBeNull();
	});
});

describe("measurement distance and area formatting (VI / EN)", () => {
	test("formats distances in metres below 1 km and kilometres at/above 1 km", () => {
		expect(formatMeasureDistance(0, "vi")).toBe("0 m");
		expect(formatMeasureDistance(0, "en")).toBe("0 m");
		expect(formatMeasureDistance(5.4, "vi")).toBe("5,4 m");
		expect(formatMeasureDistance(5.4, "en")).toBe("5.4 m");
		expect(formatMeasureDistance(450, "vi")).toBe("450 m");
		expect(formatMeasureDistance(450, "en")).toBe("450 m");
		expect(formatMeasureDistance(1250, "vi")).toBe("1,25 km");
		expect(formatMeasureDistance(1250, "en")).toBe("1.25 km");
		expect(formatMeasureDistance(2500, "vi")).toBe("2,5 km");
		expect(formatMeasureDistance(2500, "en")).toBe("2.5 km");
	});

	test("formats areas across m², ha, and km² in VI and EN", () => {
		expect(formatMeasureArea(2500, "vi")).toBe("2.500 m²");
		expect(formatMeasureArea(2500, "en")).toBe("2,500 m²");
		expect(formatMeasureArea(25_000, "vi")).toBe("2,5 ha");
		expect(formatMeasureArea(25_000, "en")).toBe("2.5 ha");
		expect(formatMeasureArea(1_750_000, "vi")).toBe("1,75 km²");
		expect(formatMeasureArea(1_750_000, "en")).toBe("1.75 km²");
	});

	test("returns em-dash for invalid or negative measurements", () => {
		expect(formatMeasureDistance(-10, "vi")).toBe("—");
		expect(formatMeasureDistance(Number.NaN, "en")).toBe("—");
		expect(formatMeasureDistance(Number.POSITIVE_INFINITY, "en")).toBe("—");
		expect(formatMeasureArea(-1, "vi")).toBe("—");
		expect(formatMeasureArea(Number.NaN, "en")).toBe("—");
	});
});

describe("tile-error fallback state machine and meter nudging", () => {
	test("transitions satellite -> osm -> local deterministically", () => {
		expect(nextBasemapOnTileError("satellite")).toBe("osm");
		expect(nextBasemapOnTileError("osm")).toBe("local");
		expect(nextBasemapOnTileError("local")).toBe("local");
		expect(TILE_ERROR_FALLBACK_THRESHOLD).toBeGreaterThanOrEqual(2);
	});

	test("uses key-free Esri World Imagery and OSM tile templates with zero Google hosts", () => {
		expect(ESRI_WORLD_IMAGERY_URL).toStartWith(
			"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/",
		);
		expect(ESRI_WORLD_IMAGERY_URL).not.toContain("key=");
		expect(OSM_TILE_URL).toBe("https://tile.openstreetmap.org/{z}/{x}/{y}.png");
		expect(ESRI_WORLD_IMAGERY_URL).not.toContain("googleapis.com");
		expect(OSM_TILE_URL).not.toContain("googleapis.com");
	});

	test("nudgeByMeters shifts a site accurately in metres", () => {
		const start = demoCenters[0];
		const north = nudgeByMeters(start, 0, 100);
		const east = nudgeByMeters(start, 100, 0);
		expect(north.lat).toBeGreaterThan(start.lat);
		expect(north.lon).toBeCloseTo(start.lon, 6);
		expect(distanceKm(start, north) * 1000).toBeCloseTo(100, 0);
		expect(east.lon).toBeGreaterThan(start.lon);
		expect(east.lat).toBeCloseTo(start.lat, 6);
		expect(distanceKm(start, east) * 1000).toBeCloseTo(100, 0);
	});
});

describe("OpenLayersCompareMap & Compare SSR integration and zero default Google billing", () => {
	test("OpenLayersCompareMap renders SSR-safely with required DOM attributes, controls, UTM 48N, and credits", () => {
		const htmlVi = renderToStaticMarkup(
			createElement(OpenLayersCompareMap, {
				locale: "vi",
				data: minimalData,
				centers: [demoCenters[0]],
				radiusKm: 0.5,
				focus: demoCenters[0],
				label: "Khung A",
			}),
		);
		expect(htmlVi).toContain('data-map-engine="openlayers"');
		expect(htmlVi).toContain('data-map-basemap="satellite"');
		expect(htmlVi).toContain('data-basemap-status="ok"');
		expect(htmlVi).toContain("Vệ tinh");
		expect(htmlVi).toContain("OSM");
		expect(htmlVi).toContain("Nội bộ");
		expect(htmlVi).toContain("Đo khoảng cách");
		expect(htmlVi).toContain("Đo diện tích");
		expect(htmlVi).toContain("Xóa đo");
		expect(htmlVi).toContain("UTM 48N");
		expect(htmlVi).toContain(
			"OpenLayers · Esri World Imagery / OpenStreetMap · UTM 48N (Proj4js)",
		);
		expect(htmlVi).not.toContain("maps.googleapis.com");

		const htmlEn = renderToStaticMarkup(
			createElement(OpenLayersCompareMap, {
				locale: "en",
				data: minimalData,
				centers: [demoCenters[1]],
				radiusKm: 0.5,
				focus: demoCenters[1],
				label: "Frame B",
			}),
		);
		expect(htmlEn).toContain("Satellite");
		expect(htmlEn).toContain("Measure distance");
		expect(htmlEn).toContain("Measure area");
		expect(htmlEn).toContain("Clear");
		expect(htmlEn).not.toContain("maps.googleapis.com");
	});

	test("Compare defaults both panes to OpenLayers satellite with per-pane engine toggles and zero default Google requests", () => {
		const html = renderToStaticMarkup(
			createElement(
				LocaleProvider,
				{ locale: "vi" } as never,
				createElement(Compare, {
					locale: "vi",
					onlineBasemap: false,
					googleMaps: { available: true, apiKey: "never-loaded-by-default" },
					data: minimalData,
					scope: demoScope,
					update: () => {},
					loadRoads: () => {},
				}),
			),
		);

		const openLayersPanes = html.match(/data-map-engine="openlayers"/g) ?? [];
		expect(openLayersPanes).toHaveLength(2);
		expect(html).toContain("OpenLayers Vệ tinh");
		expect(html).toContain("MapLibre / WeMap");
		expect(html).toContain("UTM 48N:");
		expect(html).toContain("20 m");
		expect(html).not.toContain("maps.googleapis.com");
		expect(html).not.toContain("never-loaded-by-default");
	});

	test("OpenLayersCompareMap code-splits ol and proj4 via dynamic imports only", () => {
		const source = readFileSync(
			join(
				import.meta.dir,
				"../../src/features/hue/engines/OpenLayersCompareMap.tsx",
			),
			"utf8",
		);
		// No top-level runtime imports of ol/* or proj4 (only `import type` and dynamic `import(...)`).
		expect(source).not.toMatch(/^import\s+(?!type\b).*["']ol\//m);
		expect(source).not.toMatch(/^import\s+(?!type\b).*["']proj4["']/m);
		expect(source).toContain('import("ol/Map")');
		expect(source).toContain('import("ol/proj/proj4")');
		expect(source).toContain('import("ol/ol.css")');
		expect(source).toContain('import("proj4")');
		expect(source).not.toContain("maps.googleapis.com");
	});
});
