import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { nudgeCoordinates as nudgeWgs84 } from "../../src/features/hue/coordinates";
import {
	convertFieldworkZoom,
	FIELDWORK_WEMAP_MOUNT_TIMEOUT_MS,
	leafletBoundsOfCamera,
	normalizeFieldworkCamera,
	normalizeFieldworkMapCoordinates,
	wemapBoundsOfCamera,
} from "../../src/features/hue/engines/fieldwork-map-engine";
import {
	FIELDWORK_WEMAP_OVERLAY_LAYERS,
	FIELDWORK_WEMAP_OVERLAY_SOURCE,
	fieldworkOverlayCollection,
} from "../../src/features/hue/engines/fieldwork-wemap-overlays";
import { LeafletFieldworkMap } from "../../src/features/hue/engines/LeafletFieldworkMap";
import type { Data } from "../../src/features/hue/model";
import { Fieldwork } from "../../src/features/hue/studies/Fieldwork";
import type { StudyProps } from "../../src/features/hue/studies/study";

const root = join(import.meta.dir, "../..");

const data: Data = {
	city: { type: "FeatureCollection", features: [] },
	wards: { type: "FeatureCollection", features: [] },
	roads: { type: "FeatureCollection", features: [] },
	pois: { type: "FeatureCollection", features: [] },
	companies: { type: "FeatureCollection", features: [] },
};

const siteA = { lat: 16.4539007, lon: 107.5616013 };
const siteB = { lat: 16.4695754, lon: 107.5983449 };

function renderLeaflet(
	locale: "vi" | "en",
	wemapAvailable: boolean,
	extra: Record<string, unknown> = {},
) {
	return renderToStaticMarkup(
		createElement(LeafletFieldworkMap, {
			locale,
			data,
			wemapAvailable,
			selection: null,
			onSelect: () => {},
			fieldPin: siteA,
			onFieldPinChange: () => {},
			gps: { status: "idle" },
			onGpsChange: () => {},
			label: "Bản đồ thực địa Huế",
			...extra,
		}),
	);
}

describe("FLD-01/02 · WeMap fieldwork engine, camera and overlays", () => {
	test("defaults to WeMap when a token is available and falls back to Leaflet + OSM without one", () => {
		const withToken = renderLeaflet("vi", true);
		expect(withToken).toContain('aria-pressed="true">Tập trung điểm</button>');
		expect(withToken).toContain(">Tất cả</button>");
		expect(withToken).toContain('data-map-engine="wemap"');
		expect(withToken).toContain('data-map-basemap="wemap"');
		expect(withToken).not.toContain('data-map-engine="leaflet"');
		expect(withToken).not.toMatch(/<button[^>]*disabled[^>]*>WeMap<\/button>/);
		expect(withToken).toContain(">WeMap</button>");

		const withoutToken = renderLeaflet("vi", false);
		expect(withoutToken).toContain('data-map-engine="leaflet"');
		expect(withoutToken).toContain('data-map-basemap="osm"');
	});

	test("shows a disabled WeMap option with a localized reason when no token is configured", () => {
		const vi = renderLeaflet("vi", false);
		expect(vi).toMatch(
			/<button[^>]*disabled[^>]*title="[^"]*"|<button[^>]*disabled[^>]*aria-describedby="[^"]*"/,
		);
		expect(vi).toContain("WeMap");
		expect(vi).toContain("thiếu khóa");
		expect(vi).toMatch(/data-wemap-disabled="true"/);

		const en = renderLeaflet("en", false);
		expect(en).toContain(">Focus point</button>");
		expect(en).toContain("WeMap");
		expect(en.toLowerCase()).toContain("unavailable");
		expect(en).toMatch(/data-wemap-disabled="true"/);
	});

	test("Fieldwork passes token availability only and keeps routing independent of the basemap", () => {
		const props: StudyProps = {
			locale: "vi",
			onlineBasemap: true,
			onlineRouting: false,
			data,
			scope: {
				wards: [],
				centers: [siteA, siteB],
				industry: "cafe",
				radiusKm: 0.5,
			},
			update: () => {},
			loadRoads: () => {},
		};
		const html = renderToStaticMarkup(createElement(Fieldwork, props));
		expect(html).toContain('data-map-engine="wemap"');
		expect(html).toContain('data-map-basemap="wemap"');
		expect(html).toContain(">WeMap</button>");
		expect(html).toContain("Chưa bật dịch vụ định tuyến trực tuyến");

		const fieldworkSource = readFileSync(
			join(root, "src/features/hue/studies/Fieldwork.tsx"),
			"utf8",
		);
		expect(fieldworkSource).toContain("wemapAvailable={onlineBasemap}");
		expect(fieldworkSource).not.toContain("onlineRouting = onlineBasemap");
	});

	test("converts camera scale and bounds between Leaflet and the WeMap SDK", () => {
		expect(convertFieldworkZoom("leaflet", "wemap", 13)).toBe(12);
		expect(convertFieldworkZoom("wemap", "leaflet", 12)).toBe(13);
		expect(convertFieldworkZoom("leaflet", "leaflet", 13)).toBe(13);

		const camera = normalizeFieldworkCamera({
			source: "leaflet",
			center: [107.5886, 16.469],
			zoom: 13,
			bounds: { west: 107.578, south: 16.46, east: 107.599, north: 16.478 },
		});
		expect(camera).not.toBeNull();
		if (!camera) throw new Error("expected camera");
		expect(leafletBoundsOfCamera(camera)).toEqual([
			[16.46, 107.578],
			[16.478, 107.599],
		]);
		expect(wemapBoundsOfCamera(camera)).toEqual([
			[107.578, 16.46],
			[107.599, 16.478],
		]);
		expect(
			normalizeFieldworkCamera({
				source: "leaflet",
				center: [Number.NaN, 16.469],
				zoom: 13,
				bounds: null,
			}),
		).toBeNull();
		expect(
			normalizeFieldworkCamera({
				source: "wemap",
				center: [107.5886, 16.469],
				zoom: 12,
				bounds: { west: 108, south: 16, east: 107, north: 17 },
			}),
		).toBeNull();
	});

	test("FLD-01 north/east nudges keep 7-decimal WeMap drag/click precision", () => {
		const base = { lat: siteB.lat, lon: siteB.lon };
		const [eastLon, eastLat] = nudgeWgs84(base.lon, base.lat, 0, 10);
		const east = normalizeFieldworkMapCoordinates(eastLon, eastLat);
		expect(east.lat).toBe(16.4695754);
		expect(east.lon).toBe(107.5984385);

		const [westLon, westLat] = nudgeWgs84(east.lon, east.lat, 0, -10);
		const west = normalizeFieldworkMapCoordinates(westLon, westLat);
		expect(west.lat).toBe(16.4695754);
		expect(west.lon).toBe(107.5983449);
	});

	test("builds WeMap overlay features for centers, corridor, route and GPS", () => {
		const collection = fieldworkOverlayCollection({
			corridorFeatures: [
				{
					type: "Feature",
					properties: { id: "way/1" },
					geometry: {
						type: "LineString",
						coordinates: [
							[107.5799, 16.4699],
							[107.5801, 16.4701],
						],
					},
				},
			],
			centers: [siteA, siteB],
			radiusKm: 0.5,
			route: {
				mode: "estimate",
				destinationId: "node/1",
				originId: "truong-tien",
				origin: [107.5787, 16.4638],
				destination: [107.58005, 16.47005],
				distanceMeters: 712,
				durationSeconds: null,
				geometry: {
					type: "LineString",
					coordinates: [
						[107.5787, 16.4638],
						[107.58005, 16.47005],
					],
				},
				estimate: true,
				provider: "straight-line",
				externalUrl: "",
			},
			gps: {
				status: "active",
				coords: [16.469, 107.5886],
				accuracyMeters: 12,
			},
		});
		const roles = collection.features.map(
			(feature) => feature.properties?.role as string,
		);
		expect(roles).toContain("corridor");
		expect(roles.filter((role) => role === "center")).toHaveLength(2);
		expect(roles).toContain("route");
		expect(roles).toContain("gps-accuracy");
		expect(roles).toContain("gps-point");
		expect(FIELDWORK_WEMAP_OVERLAY_SOURCE).toBe("fieldwork-overlays");
		expect(
			FIELDWORK_WEMAP_OVERLAY_LAYERS.some((layer) =>
				layer.id.includes("route"),
			),
		).toBe(true);
	});

	test("fieldwork pin instruction is engine-neutral in both locales", () => {
		const props: StudyProps = {
			locale: "vi",
			onlineBasemap: true,
			onlineRouting: false,
			data,
			scope: {
				wards: [],
				centers: [siteA, siteB],
				industry: "cafe",
				radiusKm: 0.5,
			},
			update: () => {},
			loadRoads: () => {},
		};
		const vi = renderToStaticMarkup(createElement(Fieldwork, props));
		expect(vi).toContain("fieldwork-pin-card");
		expect(vi).not.toContain("trên bản đồ Leaflet");
		const en = renderToStaticMarkup(
			createElement(Fieldwork, { ...props, locale: "en" }),
		);
		expect(en).toContain("fieldwork-pin-card");
		expect(en).not.toContain("on the Leaflet map");
	});

	test("line layers keep line-cap and line-join only in layout, never in paint", () => {
		for (const layer of FIELDWORK_WEMAP_OVERLAY_LAYERS) {
			expect(layer.paint).not.toHaveProperty("line-cap");
			expect(layer.paint).not.toHaveProperty("line-join");
			if (
				[
					"fieldwork-overlay-corridor-line",
					"fieldwork-overlay-route-estimate",
					"fieldwork-overlay-route-live",
				].includes(layer.id)
			) {
				expect(layer.layout?.["line-cap"]).toBe("round");
				expect(layer.layout?.["line-join"]).toBe("round");
			}
		}
	});

	test("WeMap SDK and CSS stay lazy and the canvas owns the real draggable SDK marker", () => {
		const fieldworkSource = readFileSync(
			join(root, "src/features/hue/studies/Fieldwork.tsx"),
			"utf8",
		);
		const leafletSource = readFileSync(
			join(root, "src/features/hue/engines/LeafletFieldworkMap.tsx"),
			"utf8",
		);
		const canvasSource = readFileSync(
			join(root, "src/features/hue/engines/WeMapFieldworkCanvas.tsx"),
			"utf8",
		);
		for (const source of [fieldworkSource, leafletSource]) {
			expect(source).not.toMatch(/^\s*import\s+["']wemap-gl-js\//m);
			expect(source).not.toMatch(
				/^\s*import\s+(?!type\b)[^;]*from\s+["']wemap-gl-js\//m,
			);
		}
		expect(canvasSource).not.toMatch(/^\s*import\s+["']wemap-gl-js\//m);
		expect(canvasSource).not.toMatch(
			/^\s*import\s+(?!type\b)[^;]*from\s+["']wemap-gl-js\//m,
		);
		expect(canvasSource).toContain('import("wemap-gl-js/esm")');
		expect(canvasSource).toContain('import("wemap-gl-js/wemap-gl.css")');
		expect(canvasSource).toContain("createWemapRenderer");
		expect(canvasSource).toContain("draggable: true");
		expect(canvasSource).toContain('on("dragend"');
		expect(canvasSource).toContain("onFieldPinChange");
		expect(canvasSource).toContain("cancelled: () => stopped");
		expect(canvasSource).toContain("dispose()");
		expect(canvasSource).toContain('setBasemap("wemap")');
		expect(FIELDWORK_WEMAP_MOUNT_TIMEOUT_MS).toBeGreaterThan(0);
		expect(leafletSource).toContain("data-wemap-error");
		expect(leafletSource).toContain("gpsPannedRef={gpsPannedRef}");
		expect(canvasSource).not.toContain("const gpsPannedRef = useRef(false)");
		expect(leafletSource).toContain("retryWemap");
		expect(leafletSource).toContain("wemapUnavailable");
		expect(leafletSource).toContain("wemapLoading");
		expect(leafletSource).toContain("data-wemap-disabled");
	});
});
