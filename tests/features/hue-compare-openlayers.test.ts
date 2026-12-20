import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import proj4 from "proj4";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { nudgeCoordinates, toUtm48N } from "../../src/features/hue/coordinates";
import {
	CLUSTER_ZOOM_THRESHOLD,
	canDragPin,
	canPlacePinOnClick,
	computeOverlayVisibility,
	ESRI_WORLD_IMAGERY_URL,
	filterFeaturesInActiveRegion,
	formatMeasureArea,
	formatMeasureDistance,
	MEASURE_END_CLICK_GUARD_MS,
	measureKindForMode,
	nextBasemapOnTileError,
	nudgeByMeters,
	OpenLayersCompareMap,
	OSM_TILE_URL,
	pointInIsochroneGeometry,
	projectToUtm48N,
	resolveSiteLabel,
	SITE_MARKER_STYLES,
	shouldClusterAtZoom,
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

	test("nudgeByMeters shifts a site accurately in metres and matches coordinates.ts identically across 5/20/50/100 m", () => {
		const sampleSites: Coordinates[] = [
			{ lon: 107.5616013, lat: 16.4539007 }, // A · Cà phê Chân Cầu
			{ lon: 107.5983449, lat: 16.4695754 }, // B · Mọt
		];
		for (const start of sampleSites) {
			// UTM parity with coordinates.ts
			const olUtm = projectToUtm48N(start.lon, start.lat);
			const coordUtm = toUtm48N(start.lon, start.lat);
			expect(olUtm).not.toBeNull();
			expect(coordUtm).not.toBeNull();
			expect(olUtm?.easting).toBe(coordUtm?.easting);
			expect(olUtm?.northing).toBe(coordUtm?.northing);

			for (const step of [5, 20, 50, 100]) {
				const north = nudgeByMeters(start, 0, step);
				const [expectedNLon, expectedNLat] = nudgeCoordinates(
					start.lon,
					start.lat,
					step,
					0,
				);
				expect(north).toEqual({ lon: expectedNLon, lat: expectedNLat });
				expect(distanceKm(start, north) * 1000).toBeCloseTo(step, 0);

				const east = nudgeByMeters(start, step, 0);
				const [expectedELon, expectedELat] = nudgeCoordinates(
					start.lon,
					start.lat,
					0,
					step,
				);
				expect(east).toEqual({ lon: expectedELon, lat: expectedELat });
				expect(distanceKm(start, east) * 1000).toBeCloseTo(step, 0);
			}
		}
	});
});

describe("P1.2 strict interaction mode separation, clustering, and isochrone filtering", () => {
	test("strictly separates pan, pin, distance, and area modes so clicks/measure-end never move the pin", () => {
		// Pan mode: clicking or dragging never moves the pin
		expect(canPlacePinOnClick("pan", false, true)).toBe(false);
		expect(canDragPin("pan", true)).toBe(false);
		expect(measureKindForMode("pan")).toBe("none");

		// Measure modes: clicking or finishing drawend never moves or drags the pin
		expect(canPlacePinOnClick("measure-distance", false, true)).toBe(false);
		expect(canPlacePinOnClick("measure-area", false, true)).toBe(false);
		expect(canDragPin("measure-distance", true)).toBe(false);
		expect(canDragPin("measure-area", true)).toBe(false);
		expect(measureKindForMode("measure-distance")).toBe("distance");
		expect(measureKindForMode("measure-area")).toBe("area");

		// Pin mode: allowed when not dragging and outside measure-end click guard
		expect(canPlacePinOnClick("pin", false, true)).toBe(true);
		expect(canPlacePinOnClick("pin", true, true)).toBe(false);
		expect(canPlacePinOnClick("pin", false, false)).toBe(false);
		expect(
			canPlacePinOnClick("pin", false, true, MEASURE_END_CLICK_GUARD_MS - 50),
		).toBe(false);
		expect(
			canPlacePinOnClick("pin", false, true, MEASURE_END_CLICK_GUARD_MS),
		).toBe(true);
		expect(canDragPin("pin", true)).toBe(true);
		expect(canDragPin("pin", false)).toBe(false);
		expect(measureKindForMode("pin")).toBe("none");
	});

	test("zoom clustering activates below 15.5 for point mode only and never for heat mode", () => {
		expect(CLUSTER_ZOOM_THRESHOLD).toBe(15.5);
		expect(shouldClusterAtZoom(14, "points")).toBe(true);
		expect(shouldClusterAtZoom(15.4, "points")).toBe(true);
		expect(shouldClusterAtZoom(15.5, "points")).toBe(false);
		expect(shouldClusterAtZoom(17, "points")).toBe(false);
		expect(shouldClusterAtZoom(13, "heat")).toBe(false);
	});

	test("isochrone geometry filtering respects Polygon holes, MultiPolygon islands, and radius fallback", () => {
		const polygonWithHole: GeoJSON.Polygon = {
			type: "Polygon",
			coordinates: [
				[
					[107.55, 16.44],
					[107.58, 16.44],
					[107.58, 16.47],
					[107.55, 16.47],
					[107.55, 16.44],
				],
				// Hole in the middle around [107.565, 16.455]
				[
					[107.56, 16.45],
					[107.57, 16.45],
					[107.57, 16.46],
					[107.56, 16.46],
					[107.56, 16.45],
				],
			],
		};

		const multiPolygon: GeoJSON.MultiPolygon = {
			type: "MultiPolygon",
			coordinates: [
				polygonWithHole.coordinates,
				[
					[
						[107.595, 16.465],
						[107.605, 16.465],
						[107.605, 16.475],
						[107.595, 16.475],
						[107.595, 16.465],
					],
				],
			],
		};

		const insideOuter: GeoJSON.Feature = {
			type: "Feature",
			properties: { id: "in-outer" },
			geometry: { type: "Point", coordinates: [107.555, 16.455] },
		};
		const insideHole: GeoJSON.Feature = {
			type: "Feature",
			properties: { id: "in-hole" },
			geometry: { type: "Point", coordinates: [107.565, 16.455] },
		};
		const insideIsland: GeoJSON.Feature = {
			type: "Feature",
			properties: { id: "in-island" },
			geometry: { type: "Point", coordinates: [107.5983449, 16.4695754] },
		};
		const farOutside: GeoJSON.Feature = {
			type: "Feature",
			properties: { id: "far" },
			geometry: { type: "Point", coordinates: [107.7, 16.6] },
		};

		expect(
			pointInIsochroneGeometry({ lon: 107.555, lat: 16.455 }, polygonWithHole),
		).toBe(true);
		expect(
			pointInIsochroneGeometry({ lon: 107.565, lat: 16.455 }, polygonWithHole),
		).toBe(false);
		expect(
			pointInIsochroneGeometry(
				{ lon: 107.5983449, lat: 16.4695754 },
				multiPolygon,
			),
		).toBe(true);

		const filteredByIso = filterFeaturesInActiveRegion(
			[insideOuter, insideHole, insideIsland, farOutside],
			{
				centers: [{ lon: 107.5616013, lat: 16.4539007 }],
				radiusKm: 0.5,
				isochroneGeometry: multiPolygon,
			},
		);
		expect(filteredByIso.map((f) => f.properties?.id)).toEqual([
			"in-outer",
			"in-island",
		]);

		const filteredByRadius = filterFeaturesInActiveRegion(
			[insideOuter, insideHole, insideIsland, farOutside],
			{
				centers: [{ lon: 107.5616013, lat: 16.4539007 }],
				radiusKm: 0.5,
				isochroneGeometry: null,
			},
		);
		expect(filteredByRadius.map((f) => f.properties?.id)).toEqual(["in-hole"]);
	});

	test("basemap-only visibility hides overlays on satellite/osm while preserving local base vectors", () => {
		expect(
			computeOverlayVisibility({
				basemap: "satellite",
				basemapOnly: true,
				showWards: true,
				showCity: true,
				showRoads: true,
				hasIsochrone: true,
			}),
		).toEqual({
			wards: false,
			city: false,
			roads: false,
			radius: false,
			isochrone: false,
			points: false,
			measure: false,
			pins: false,
			otherPins: false,
		});

		const localOnly = computeOverlayVisibility({
			basemap: "local",
			basemapOnly: true,
			showWards: true,
			showCity: true,
			showRoads: true,
			hasIsochrone: false,
		});
		expect(localOnly.wards).toBe(true);
		expect(localOnly.city).toBe(true);
		expect(localOnly.points).toBe(false);
		expect(localOnly.pins).toBe(false);
	});

	test("assigns distinct accessible site colors and letters for A, B, and C", () => {
		expect(resolveSiteLabel("C", 0, 0)).toBe("C");
		expect(resolveSiteLabel(undefined, 0, 0)).toBe("A");
		expect(resolveSiteLabel(undefined, 0, 1)).toBe("B");
		expect(resolveSiteLabel(undefined, 0, 2)).toBe("C");
		const fills = new Set([
			SITE_MARKER_STYLES.A.fill,
			SITE_MARKER_STYLES.B.fill,
			SITE_MARKER_STYLES.C.fill,
		]);
		expect(fills.size).toBe(3);
	});
});

describe("OpenLayersCompareMap & Compare SSR integration and zero default Google billing", () => {
	test("OpenLayersCompareMap renders SSR-safely with required DOM attributes, controls, readability toggles, HUD, UTM 48N, and credits", () => {
		const siteA: Coordinates = { lon: 107.5616013, lat: 16.4539007 };
		const siteB: Coordinates = { lon: 107.5983449, lat: 16.4695754 };
		const sampleIsochrone: GeoJSON.Polygon = {
			type: "Polygon",
			coordinates: [
				[
					[107.555, 16.449],
					[107.567, 16.449],
					[107.567, 16.459],
					[107.555, 16.459],
					[107.555, 16.449],
				],
			],
		};

		const htmlVi = renderToStaticMarkup(
			createElement(OpenLayersCompareMap, {
				locale: "vi",
				data: minimalData,
				centers: [siteA],
				radiusKm: 0.5,
				focus: siteA,
				label: "Khung A",
				siteLabel: "A",
				isochroneGeometry: sampleIsochrone,
				otherCenters: [
					{ label: "B", lat: siteB.lat, lon: siteB.lon, name: "Mọt" },
				],
			}),
		);
		expect(htmlVi).toContain('data-map-engine="openlayers"');
		expect(htmlVi).toContain('data-map-basemap="satellite"');
		expect(htmlVi).toContain('data-basemap-status="ok"');
		expect(htmlVi).toContain('data-map-mode="pan"');
		expect(htmlVi).toContain('data-site-label="A"');
		expect(htmlVi).toContain('data-isochrone="true"');
		expect(htmlVi).toContain("Vệ tinh");
		expect(htmlVi).toContain("OSM");
		expect(htmlVi).toContain("Nội bộ");
		expect(htmlVi).toContain("Di chuyển");
		expect(htmlVi).toContain("Đặt/Kéo ghim");
		expect(htmlVi).toContain("Đo khoảng cách");
		expect(htmlVi).toContain("Đo diện tích");
		expect(htmlVi).toContain("Xóa đo");
		expect(htmlVi).toContain("Chỉ nền gốc");
		expect(htmlVi).toContain("Chỉ POI trong vùng");
		expect(htmlVi).toContain("Dấu tâm");
		expect(htmlVi).toContain("Toàn màn hình");
		expect(htmlVi).toContain('data-testid="ol-center-crosshair"');
		expect(htmlVi).toContain("ol-compare-scaleline");
		expect(htmlVi).toContain("Ghim A: 16.45390° N · 107.56160° E");
		expect(htmlVi).toContain("Tâm nhìn: 16.45390° N · 107.56160° E");
		expect(htmlVi).toContain("Con trỏ:");
		expect(htmlVi).toContain("UTM 48N");
		expect(htmlVi).not.toContain("hue-map-credits");
		expect(htmlVi).not.toContain("<details");
		expect(htmlVi).toContain('class="ol-compare-bottom-dock"');
		expect(htmlVi).toContain('data-testid="hue-map-attribution"');
		expect(htmlVi).toContain('data-basemap="satellite"');
		expect(htmlVi).toContain(
			'href="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer"',
		);
		expect(htmlVi).toContain("Tiles © Esri · Maxar, Earthstar Geographics");
		expect(htmlVi).not.toContain("maps.googleapis.com");

		const htmlEn = renderToStaticMarkup(
			createElement(OpenLayersCompareMap, {
				locale: "en",
				data: minimalData,
				centers: [siteB],
				radiusKm: 0.5,
				focus: siteB,
				label: "Frame B",
				siteLabel: "B",
			}),
		);
		expect(htmlEn).toContain("Satellite");
		expect(htmlEn).toContain("Pan");
		expect(htmlEn).toContain("Place/Drag pin");
		expect(htmlEn).toContain("Measure distance");
		expect(htmlEn).toContain("Measure area");
		expect(htmlEn).toContain("Clear");
		expect(htmlEn).toContain("Basemap only");
		expect(htmlEn).toContain("In-radius POIs only");
		expect(htmlEn).toContain("Crosshair");
		expect(htmlEn).toContain("Fullscreen");
		expect(htmlEn).toContain("Pin B: 16.46958° N · 107.59834° E");
		expect(htmlEn).toContain("View center: 16.46958° N · 107.59834° E");
		expect(htmlEn).toContain("Cursor:");
		expect(htmlEn).not.toContain("hue-map-credits");
		expect(htmlEn).not.toContain("<details");
		expect(htmlEn).toContain('data-testid="hue-map-attribution"');
		expect(htmlEn).toContain('data-basemap="satellite"');
		expect(htmlEn).toContain("Tiles © Esri · Maxar, Earthstar Geographics");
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
		expect(html).toContain(">MapLibre<");
		expect(html).toContain(">WeMap<");
		expect(html).not.toContain("MapLibre / WeMap");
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
		expect(source).toContain('import("ol/source/Cluster")');
		expect(source).toContain('import("ol/control/ScaleLine")');
		expect(source).toContain('import("ol/proj/proj4")');
		expect(source).toContain('import("ol/ol.css")');
		expect(source).toContain('import("proj4")');
		expect(source).toContain(
			"Sources: Esri, Maxar, Earthstar Geographics, and the GIS User Community",
		);
		expect(source).not.toContain("maps.googleapis.com");
	});
});
