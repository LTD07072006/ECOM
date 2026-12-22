import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	buildFieldworkMarkerGroups,
	buildGoogleMapsDirectionsUrl,
	buildGoogleMapsPlaceUrl,
	FIELDWORK_MARKER_STOP_EVENTS,
	formatUtm48N,
	LEAFLET_TILE_ERROR_THRESHOLD,
	LeafletFieldworkMap,
	mapGeolocationError,
	nextLeafletBasemap,
	nudgeCoordinates,
	renderFieldworkMarkerButtonHtml,
} from "../../src/features/hue/engines/LeafletFieldworkMap";
import type { Data } from "../../src/features/hue/model";
import type { FieldPlanRow } from "../../src/features/hue/studies/fieldwork-plan";
import { Fieldwork } from "../../src/features/hue/studies/Fieldwork";
import type { StudyProps } from "../../src/features/hue/studies/study";

const root = join(import.meta.dir, "../..");

describe("Leaflet fieldwork GPS error mapping", () => {
	test("maps permission denied, position unavailable, timeout, and unknown errors in VI and EN", () => {
		const viDenied = mapGeolocationError(1, "vi");
		expect(viDenied.status).toBe("denied");
		expect(viDenied.message).toContain("GPS");

		const enDenied = mapGeolocationError(1, "en");
		expect(enDenied.status).toBe("denied");
		expect(enDenied.message.toLowerCase()).toContain("denied");

		const viUnavailable = mapGeolocationError(2, "vi");
		expect(viUnavailable.status).toBe("unavailable");
		expect(viUnavailable.message.length).toBeGreaterThan(10);

		const enUnavailable = mapGeolocationError(2, "en");
		expect(enUnavailable.status).toBe("unavailable");
		expect(enUnavailable.message.toLowerCase()).toContain("unavailable");

		const viTimeout = mapGeolocationError(3, "vi");
		expect(viTimeout.status).toBe("error");
		expect(viTimeout.message).toContain("Hết thời gian");

		const enTimeout = mapGeolocationError(3, "en");
		expect(enTimeout.status).toBe("error");
		expect(enTimeout.message.toLowerCase()).toContain("timed out");

		expect(mapGeolocationError(99, "vi").status).toBe("error");
		expect(mapGeolocationError(99, "en").status).toBe("error");
	});
});

describe("key-free Google Maps URL deep links", () => {
	test("builds a search place URL with and without a label, never using an API key", () => {
		const bare = buildGoogleMapsPlaceUrl(16.469, 107.5886);
		expect(bare).toStartWith("https://www.google.com/maps/search/?");
		const bareUrl = new URL(bare);
		expect(bareUrl.searchParams.get("api")).toBe("1");
		expect(bareUrl.searchParams.get("query")).toBe("16.469000,107.588600");
		expect(bareUrl.searchParams.get("key")).toBeNull();
		expect(bare).not.toContain("maps.googleapis.com");

		const labeled = buildGoogleMapsPlaceUrl(
			16.4690123,
			107.5886456,
			"Cầu Trường Tiền",
		);
		const labeledUrl = new URL(labeled);
		expect(labeledUrl.searchParams.get("query")).toBe(
			"16.4690123,107.5886456 (Cầu Trường Tiền)",
		);
		expect(labeledUrl.searchParams.get("key")).toBeNull();
	});

	test("builds directions URLs with and without origin, driving and walking, never using an API key", () => {
		const noOrigin = buildGoogleMapsDirectionsUrl([16.47005, 107.58005]);
		expect(noOrigin).toStartWith("https://www.google.com/maps/dir/?");
		const u1 = new URL(noOrigin);
		expect(u1.searchParams.get("api")).toBe("1");
		expect(u1.searchParams.get("origin")).toBeNull();
		expect(u1.searchParams.get("destination")).toBe("16.470050,107.580050");
		expect(u1.searchParams.get("travelmode")).toBe("driving");
		expect(u1.searchParams.get("key")).toBeNull();

		const withOriginWalking = buildGoogleMapsDirectionsUrl(
			[16.47005, 107.58005],
			[16.4638, 107.5787],
			"walking",
		);
		const u2 = new URL(withOriginWalking);
		expect(u2.searchParams.get("origin")).toBe("16.463800,107.578700");
		expect(u2.searchParams.get("destination")).toBe("16.470050,107.580050");
		expect(u2.searchParams.get("travelmode")).toBe("walking");
		expect(u2.searchParams.get("key")).toBeNull();
		expect(withOriginWalking).not.toContain("maps.googleapis.com");

		// GeoJSON [lon, lat] Huế inputs normalize cleanly into lat,lon parameters.
		const geoJsonInput = buildGoogleMapsDirectionsUrl(
			[107.58005, 16.47005],
			[107.5787, 16.4638],
			"driving",
		);
		const u3 = new URL(geoJsonInput);
		expect(u3.searchParams.get("origin")).toBe("16.463800,107.578700");
		expect(u3.searchParams.get("destination")).toBe("16.470050,107.580050");
	});
});

describe("Leaflet basemap fallback and coordinate precision helpers", () => {
	test("steps down cleanly from osm -> satellite -> local on tile errors", () => {
		expect(LEAFLET_TILE_ERROR_THRESHOLD).toBe(3);
		expect(nextLeafletBasemap("osm")).toBe("satellite");
		expect(nextLeafletBasemap("satellite")).toBe("local");
		expect(nextLeafletBasemap("local")).toBe("local");
	});

	test("projects Huế WGS84 coordinates to UTM 48N and handles invalid values safely", () => {
		const utm = formatUtm48N(107.5886, 16.469);
		expect(utm).toMatch(/^48N 77\d{4}E 182\d{4}N$/);
		expect(formatUtm48N(Number.NaN, 16.469)).toBe("—");
	});

	test("nudges coordinates accurately by north/south/east/west metres", () => {
		const base = { lat: 16.469, lon: 107.5886 };
		const north = nudgeCoordinates(base, 10, 0);
		expect(north.lat).toBeGreaterThan(base.lat);
		expect(north.lon).toBe(base.lon);

		const south = nudgeCoordinates(base, -10, 0);
		expect(south.lat).toBeLessThan(base.lat);
		expect(south.lon).toBe(base.lon);

		const east = nudgeCoordinates(base, 0, 25);
		expect(east.lon).toBeGreaterThan(base.lon);
		expect(east.lat).toBe(base.lat);

		const west = nudgeCoordinates(base, 0, -25);
		expect(west.lon).toBeLessThan(base.lon);
		expect(west.lat).toBe(base.lat);
	});
});

describe("SSR safety and zero Google billing wiring on /hue/fieldwork", () => {
	const data: Data = {
		city: { type: "FeatureCollection", features: [] },
		wards: { type: "FeatureCollection", features: [] },
		roads: { type: "FeatureCollection", features: [] },
		pois: { type: "FeatureCollection", features: [] },
		companies: { type: "FeatureCollection", features: [] },
	};

	test("LeafletFieldworkMap renders cleanly on the server without touching window", () => {
		const html = renderToStaticMarkup(
			createElement(LeafletFieldworkMap, {
				locale: "vi",
				data,
				selection: null,
				onSelect: () => {},
				fieldPin: { lat: 16.469, lon: 107.5886 },
				onFieldPinChange: () => {},
				gps: { status: "idle" },
				onGpsChange: () => {},
				label: "Bản đồ thực địa Huế",
			}),
		);
		expect(html).toContain('data-map-engine="leaflet"');
		expect(html).toContain('data-map-basemap="osm"');
		expect(html).toContain('data-basemap-status="loading"');
		expect(html).not.toContain("hue-map-credits");
		expect(html).not.toContain("<details");
		expect(html).toContain('data-testid="hue-map-attribution"');
		expect(html).toContain('data-basemap="osm"');
		expect(html).toContain('href="https://www.openstreetmap.org/copyright"');
		expect(html).toContain("© OpenStreetMap contributors");
		expect(html).toContain("Định vị GPS");
	});

	test("BUG-10: fresh Fieldwork selects OSM and exposes explicit Satellite/Local switches without WeMap", () => {
		const html = renderToStaticMarkup(
			createElement(LeafletFieldworkMap, {
				locale: "vi",
				data,
				selection: null,
				onSelect: () => {},
				fieldPin: { lat: 16.469, lon: 107.5886 },
				onFieldPinChange: () => {},
				gps: { status: "idle" },
				onGpsChange: () => {},
				label: "Bản đồ thực địa Huế",
			}),
		);
		expect(html).toContain('data-map-engine="leaflet"');
		expect(html).toContain('data-map-basemap="osm"');
		expect(html).not.toContain('data-map-engine="wemap"');
		expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>OSM<\/button>/);
		expect(html).toMatch(
			/<button[^>]*aria-pressed="false"[^>]*>Vệ tinh<\/button>/,
		);
		expect(html).toMatch(
			/<button[^>]*aria-pressed="false"[^>]*>Nền cục bộ<\/button>/,
		);
		expect(html).not.toMatch(
			/<button[^>]*aria-pressed="true"[^>]*>WeMap<\/button>/,
		);
		expect(html).not.toContain("data-basemap-error");
	});

	test("BUG-10: tile failures keep the selected source, show a source error with retry, and never auto-switch providers", () => {
		const leafletSource = readFileSync(
			join(root, "src/features/hue/engines/LeafletFieldworkMap.tsx"),
			"utf8",
		);
		const tileErrorStart = leafletSource.indexOf('layer.on("tileerror"');
		const tileErrorEnd = leafletSource.indexOf(
			"layer.addTo(map)",
			tileErrorStart,
		);
		expect(tileErrorStart).toBeGreaterThan(-1);
		const tileErrorHandler = leafletSource.slice(tileErrorStart, tileErrorEnd);
		expect(tileErrorHandler).toContain('setBasemapStatus("fallback")');
		expect(tileErrorHandler).not.toContain("setBasemap(");
		expect(leafletSource).not.toContain('setBasemap("local")');
		const retryStart = leafletSource.indexOf(
			"const retryOnlineTiles = () => {",
		);
		const retryEnd = leafletSource.indexOf("\t};", retryStart);
		expect(retryStart).toBeGreaterThan(-1);
		const retryHandler = leafletSource.slice(retryStart, retryEnd);
		expect(retryHandler).not.toContain('setBasemap("osm")');
		expect(retryHandler).toContain("setRetryNonce");
		expect(leafletSource).toContain("data-basemap-error");
		expect(leafletSource).toContain("{t.sourceError}");
		expect(leafletSource).not.toContain("đang hiển thị nền vector cục bộ");
	});

	test("Fieldwork mounts Leaflet as primary engine with nudge controls and Google Maps URL links", () => {
		const props: StudyProps = {
			locale: "en",
			onlineBasemap: false,
			data,
			scope: {
				wards: [],
				centers: [{ lat: 16.46419, lon: 107.57525 }],
				industry: "cafe",
				radiusKm: 0.5,
			},
			update: () => {},
			loadRoads: () => {},
		};
		const html = renderToStaticMarkup(createElement(Fieldwork, props));
		expect(html).toContain('data-map-engine="leaflet"');
		expect(html).toContain("16.464190° N, 107.575250° E");
		expect(html).toContain("UTM 48N:");
		expect(html).toContain("https://www.google.com/maps/search/?api=1");
		expect(html).toContain("https://www.google.com/maps/dir/?api=1");
	});

	test("Fieldwork.tsx and LeafletFieldworkMap.tsx never import HueGoogleBasemap or Google Maps JS API", () => {
		const fieldworkSource = readFileSync(
			join(root, "src/features/hue/studies/Fieldwork.tsx"),
			"utf8",
		);
		const leafletSource = readFileSync(
			join(root, "src/features/hue/engines/LeafletFieldworkMap.tsx"),
			"utf8",
		);
		for (const text of [fieldworkSource, leafletSource]) {
			expect(text).not.toContain("HueGoogleBasemap");
			expect(text).not.toContain("google-maps");
			expect(text).not.toContain("maps.googleapis.com/maps/api/js");
		}
	});
});

describe("P0.2 · merged A/B + stop markers, keyboard accessibility, and propagation guards", () => {
	const makeRow = (
		id: string,
		name: string,
		slot: "A" | "B" | "C",
		coordinates: { lat: number; lon: number },
	): FieldPlanRow => ({
		dataset: "pois",
		id,
		access: false,
		parking: false,
		delivery: "",
		rent: "",
		frontage: null,
		footfall: { morning: null, midday: null, evening: null },
		notes: "",
		name,
		kind: "cafe",
		ward: "19789",
		wardName: "Thuận Hóa",
		coordinates,
		isCustom: false,
		mapSource: {
			source: "map",
			slot,
			poiId: id,
			name,
			coordinates,
		},
		fieldSource: {
			source: "field",
			approachDirection: "",
			surveyedAt: "",
			floodStatus: "",
		},
	});

	test("groups colocated centers and stops by source coordinates (<= 2 m) into A·1 and B·2 merged pins", () => {
		const siteA = { lat: 16.46419, lon: 107.57525 };
		const siteB = { lat: 16.4695754, lon: 107.5983449 };
		const siteBFar = { lat: 16.46962, lon: 107.5983449 }; // ~5 m away -> separate

		const groups = buildFieldworkMarkerGroups({
			centers: [siteA, siteB],
			stops: [
				makeRow("node/a", "Cà phê Chân Cầu", "A", {
					lat: 16.4641905,
					lon: 107.5752502,
				}),
				makeRow("node/b", "Cà phê Mọt", "B", siteB),
			],
			targetStopId: "node/b",
			activeAnchorId: "node/b",
			locale: "vi",
		});

		expect(groups).toHaveLength(2);
		expect(groups[0]?.kind).toBe("merged");
		expect(groups[0]?.badge).toBe("A·1");
		expect(groups[0]?.anchor.coordinates).toEqual({
			lat: 16.4641905,
			lon: 107.5752502,
		});
		expect(groups[0]?.ariaLabel).toContain("Điểm A");
		expect(groups[0]?.ariaLabel).toContain("Dừng 1");
		expect(groups[0]?.ariaLabel).toContain("Cà phê Chân Cầu");

		expect(groups[1]?.kind).toBe("merged");
		expect(groups[1]?.badge).toBe("B·2");
		expect(groups[1]?.isTarget).toBe(true);
		expect(groups[1]?.isActive).toBe(true);
		expect(groups[1]?.anchor.coordinates).toEqual(siteB);

		const groupB = groups[1];
		if (!groupB) throw new Error("expected merged group B");
		const html = renderFieldworkMarkerButtonHtml(groupB);
		expect(html).toContain('<button type="button"');
		expect(html).toContain("is-merged");
		expect(html).toContain("is-target");
		expect(html).toContain("is-active");
		expect(html).toContain('aria-pressed="true"');
		expect(html).toContain("B·2");

		// Points > 2 m apart stay separate standalone markers
		const separate = buildFieldworkMarkerGroups({
			centers: [siteB],
			stops: [makeRow("node/far", "Điểm xa hơn 2m", "A", siteBFar)],
			locale: "en",
		});
		expect(separate).toHaveLength(2);
		expect(separate[0]?.kind).toBe("center");
		expect(separate[0]?.badge).toBe("A");
		expect(separate[1]?.kind).toBe("stop");
		expect(separate[1]?.badge).toBe("1");
		const sepCenter = separate[0];
		if (!sepCenter) throw new Error("expected separate center");
		expect(renderFieldworkMarkerButtonHtml(sepCenter)).toContain(
			'<button type="button"',
		);
	});

	test("stops mouse and pointer propagation, wires keyboard handlers, styles .is-active, and uses WGS84 nudge in Fieldwork.tsx", () => {
		expect(FIELDWORK_MARKER_STOP_EVENTS).toEqual([
			"click",
			"mousedown",
			"dblclick",
			"pointerdown",
		]);
		const leafletSource = readFileSync(
			join(root, "src/features/hue/engines/LeafletFieldworkMap.tsx"),
			"utf8",
		);
		expect(leafletSource).toContain("L.DomEvent.disableClickPropagation");
		expect(leafletSource).toContain("L.DomEvent.stopPropagation");
		expect(leafletSource).toContain(
			'event.key === "Enter" || event.key === " "',
		);

		const cssSource = readFileSync(
			join(root, "src/features/hue/studies/fieldwork.css"),
			"utf8",
		);
		expect(cssSource).toContain(".is-active");

		const fieldworkSource = readFileSync(
			join(root, "src/features/hue/studies/Fieldwork.tsx"),
			"utf8",
		);
		expect(fieldworkSource).toContain('from "../coordinates"');
		expect(fieldworkSource).toContain("Hoàn tác dịch chuyển");
		expect(fieldworkSource).toContain("Về tọa độ gốc");
		expect(fieldworkSource).toContain("Gợi ý khảo sát");
		expect(fieldworkSource).toContain("Các điểm này đã có trong phiếu");
	});
});
