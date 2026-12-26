import { describe, expect, test } from "bun:test";
import { type ComponentProps, createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CoordinateBadge } from "../../src/features/hue/CoordinateBadge";
import {
	formatDms,
	formatLatLng,
	formatUtm,
	formatWgs84,
	fromUtm48N,
	nudgeCoordinates,
	parseCoordinates,
	toUtm48N,
} from "../../src/features/hue/coordinates";
import {
	HueMapReadout,
	hueReadoutFormats,
	hueReadoutText,
} from "../../src/features/hue/HueMapReadout";
import { HueSearch } from "../../src/features/hue/HueSearch";
import { coordinateJump } from "../../src/features/hue/hue-coordinate-jump";
import {
	createDraggableJumpPin,
	type JumpPinMarker,
	type JumpPinMarkerSdk,
} from "../../src/features/hue/hue-jump-pin";
import type { Data, Layer } from "../../src/features/hue/model";
import { distanceKm } from "../../src/features/hue/points";
import {
	formatPointUTM,
	formatPointWGS84,
} from "../../src/features/hue/studies/point-readout";
import { StudyPointReadout } from "../../src/features/hue/studies/StudyPointReadout";
import type { WemapMap } from "../../src/features/hue/wemap-map";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const render = (locale: Locale, node: ReactElement): string =>
	renderToStaticMarkup(
		createElement(
			LocaleProvider,
			{ locale } as ComponentProps<typeof LocaleProvider>,
			node,
		),
	);

const decodeText = (html: string) =>
	html
		.replace(/&#x27;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/&amp;/g, "&");

/** Published Huế landmarks spanning the historic core and suburbs. */
const landmarks = [
	{ name: "Huế City Centre", lon: 107.5909, lat: 16.4637 },
	{ name: "Cầu Trường Tiền", lon: 107.58895, lat: 16.46894 },
	{ name: "Ngọ Môn", lon: 107.5790797, lat: 16.4676837 },
	{ name: "Huong Giang Tourist JSC", lon: 107.57525, lat: 16.46419 },
	{ name: "Chùa Thiên Mụ", lon: 107.54494, lat: 16.45339 },
	{ name: "Lăng Tự Đức", lon: 107.56565, lat: 16.43235 },
] as const;

const allVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

const sampleData: Data = {
	wards: {
		type: "FeatureCollection",
		features: [
			{
				type: "Feature",
				geometry: {
					type: "Polygon",
					coordinates: [
						[
							[107.5, 16.4],
							[107.65, 16.4],
							[107.65, 16.52],
							[107.5, 16.52],
							[107.5, 16.4],
						],
					],
				},
				properties: {
					id: "19753",
					code: "19753",
					name: "Phường Phú Xuân",
					areaKm2: 10.38,
					population: 130_247,
				},
			},
		],
	},
	pois: {
		type: "FeatureCollection",
		features: [
			{
				type: "Feature",
				geometry: { type: "Point", coordinates: [107.5790797, 16.4676837] },
				properties: {
					id: "way/172657562",
					name: "Ngọ Môn",
					kind: "attraction",
					ward: "19753",
				},
			},
		],
	},
	companies: { type: "FeatureCollection", features: [] },
};

/* ----------------------------------------------------- UTM Zone 48N math */

describe("UTM Zone 48N (EPSG:32648) projection via proj4", () => {
	test("projects and inverse-projects Huế landmarks with < 0.1 m round-trip error", () => {
		for (const site of landmarks) {
			const utm = toUtm48N(site.lon, site.lat);
			expect(utm, site.name).not.toBeNull();
			if (!utm) continue;
			expect(utm.zone).toBe(48);
			expect(utm.hemisphere).toBe("N");
			expect(utm.epsg).toBe("EPSG:32648");
			expect(utm.easting).toBeGreaterThan(750_000);
			expect(utm.easting).toBeLessThan(800_000);
			expect(utm.northing).toBeGreaterThan(1_800_000);
			expect(utm.northing).toBeLessThan(1_850_000);

			const back = fromUtm48N(utm.easting, utm.northing);
			expect(back, site.name).not.toBeNull();
			if (!back) continue;
			const errorMeters =
				distanceKm(
					{ lon: site.lon, lat: site.lat },
					{ lon: back[0], lat: back[1] },
				) * 1000;
			expect(errorMeters).toBeLessThan(0.1);
		}
	});

	test("rejects out-of-range and non-finite inputs in toUtm48N and fromUtm48N", () => {
		expect(toUtm48N(Number.NaN, 16.46)).toBeNull();
		expect(toUtm48N(107.59, Number.POSITIVE_INFINITY)).toBeNull();
		expect(toUtm48N(107.59, -5)).toBeNull();
		expect(toUtm48N(107.59, 85)).toBeNull();
		expect(toUtm48N(200, 16.46)).toBeNull();
		// Far outside Zone 48N easting bounds (100000..900000).
		expect(toUtm48N(2.2945, 48.8584)).toBeNull();

		expect(fromUtm48N(99_999, 1_822_000)).toBeNull();
		expect(fromUtm48N(900_001, 1_822_000)).toBeNull();
		expect(fromUtm48N(775_000, -1)).toBeNull();
		expect(fromUtm48N(775_000, 10_000_001)).toBeNull();
		expect(fromUtm48N(Number.NaN, 1_822_000)).toBeNull();
	});
});

/* ----------------------------------------------------- formatUtm & formatWgs84 */

describe("formatUtm and formatWgs84", () => {
	test("formats UTM Zone 48N in ASCII digits and round-trips within 1 m", () => {
		const site = landmarks[0];
		const text = formatUtm(site.lon, site.lat);
		expect(text).toMatch(/^48N \d{6} E, \d{7} N$/);
		const parsed = parseCoordinates(text);
		expect(parsed).not.toBeNull();
		if (!parsed) return;
		const meters =
			distanceKm(
				{ lon: site.lon, lat: site.lat },
				{ lon: parsed[0], lat: parsed[1] },
			) * 1000;
		expect(meters).toBeLessThan(1);
		expect(formatUtm(Number.NaN, 16.46)).toBe("—");
	});

	test("formats WGS84 with explicit datum, preserving published decimal places", () => {
		expect(formatWgs84(107.5909, 16.4637)).toBe(
			"WGS84 16.463700°N, 107.590900°E",
		);
		// Seven-decimal published POI must keep all seven digits.
		expect(formatWgs84(107.5790797, 16.4676837)).toBe(
			"WGS84 16.4676837°N, 107.5790797°E",
		);
		expect(formatWgs84(-43.1729, -22.9068, 4)).toBe(
			"WGS84 22.9068°S, 43.1729°W",
		);
		expect(formatWgs84(190, 16.46)).toBe("—");
	});
});

/* --------------------------------------------- parseCoordinates UTM & WGS84 */

describe("parseCoordinates supports UTM 48N/48P, WGS84, DD and DMS", () => {
	test("parses UTM Zone 48N, 48P, UTM-prefixed and EPSG:32648 inputs", () => {
		const expected = fromUtm48N(775_000, 1_822_000);
		expect(expected).not.toBeNull();
		if (!expected) return;

		for (const input of [
			"48N 775000 1822000",
			"48P 775000 1822000",
			"48N 775000 E, 1822000 N",
			"UTM 48N 775000, 1822000",
			"UTM 48N 775000 E, 1822000 N",
			"48N 1822000 N, 775000 E",
			"48N 775000m E, 1822000m N",
			"EPSG:32648 775000, 1822000",
		]) {
			const parsed = parseCoordinates(input);
			expect(parsed, input).not.toBeNull();
			if (!parsed) continue;
			expect(parsed[0]).toBeCloseTo(expected[0], 6);
			expect(parsed[1]).toBeCloseTo(expected[1], 6);
		}
	});

	test("parses WGS84-prefixed DD and DMS coordinates", () => {
		expect(parseCoordinates("WGS84 16.4637, 107.5909")).toEqual([
			107.5909, 16.4637,
		]);
		expect(parseCoordinates("WGS84 16.4637°N, 107.5909°E")).toEqual([
			107.5909, 16.4637,
		]);
		expect(parseCoordinates("WGS84 16.463700°N, 107.590900°E")).toEqual([
			107.5909, 16.4637,
		]);
		expect(parseCoordinates("EPSG:4326 16.4637, 107.5909")).toEqual([
			107.5909, 16.4637,
		]);
		const dms = parseCoordinates(`WGS84 16°27'51.1"N, 107°34'30.9"E`);
		expect(dms).not.toBeNull();
		if (!dms) return;
		expect(dms[0]).toBeCloseTo(107.57525, 5);
		expect(dms[1]).toBeCloseTo(16.464194, 5);
	});

	test("rejects malformed UTM and WGS84 strings while keeping DD/DMS intact", () => {
		for (const bad of [
			"48N 50000 1822000",
			"48N 950000 1822000",
			"48N 775000 12000000",
			"48S 775000 1822000",
			"48N 775000 E, 1822000 E",
			"48N 775000 1822000 Huế",
			"WGS84",
			"WGS84 Huế",
		])
			expect(parseCoordinates(bad), bad).toBeNull();

		// Existing DD and DMS formats stay unchanged.
		expect(parseCoordinates("16.46419, 107.57525")).toEqual([
			107.57525, 16.46419,
		]);
		expect(parseCoordinates("48.8584, 2.2945")).toEqual([2.2945, 48.8584]);
		expect(parseCoordinates(formatDms(107.5909, 16.4637))).not.toBeNull();
	});

	test("feeds UTM 48N and WGS84 directly into coordinateJump", () => {
		const utmJump = coordinateJump(sampleData, "48N 775367 E, 1822427 N");
		expect(utmJump).not.toBeNull();
		expect(utmJump?.inside).toBe(true);
		expect(utmJump?.wardCode).toBe("19753");

		const wgsJump = coordinateJump(
			sampleData,
			"WGS84 16.463700°N, 107.590900°E",
		);
		expect(wgsJump).not.toBeNull();
		expect(wgsJump?.inside).toBe(true);
		expect(wgsJump?.wardCode).toBe("19753");
	});
});

/* ------------------------------------------------------- nudgeCoordinates */

describe("nudgeCoordinates meter offsets", () => {
	const origin = { lon: 107.5909, lat: 16.4637 };

	test("moves cleanly north, south, east, and west by requested metres", () => {
		const [nLon, nLat] = nudgeCoordinates(origin.lon, origin.lat, 100, 0);
		expect(nLon).toBe(origin.lon);
		expect(nLat).toBeGreaterThan(origin.lat);
		expect(distanceKm(origin, { lon: nLon, lat: nLat }) * 1000).toBeCloseTo(
			100,
			0,
		);

		const [sLon, sLat] = nudgeCoordinates(origin.lon, origin.lat, -20, 0);
		expect(sLon).toBe(origin.lon);
		expect(sLat).toBeLessThan(origin.lat);
		expect(distanceKm(origin, { lon: sLon, lat: sLat }) * 1000).toBeCloseTo(
			20,
			0,
		);

		const [eLon, eLat] = nudgeCoordinates(origin.lon, origin.lat, 0, 100);
		expect(eLat).toBe(origin.lat);
		expect(eLon).toBeGreaterThan(origin.lon);
		expect(distanceKm(origin, { lon: eLon, lat: eLat }) * 1000).toBeCloseTo(
			100,
			0,
		);

		const [wLon, wLat] = nudgeCoordinates(origin.lon, origin.lat, 0, -5);
		expect(wLat).toBe(origin.lat);
		expect(wLon).toBeLessThan(origin.lon);
		expect(distanceKm(origin, { lon: wLon, lat: wLat }) * 1000).toBeCloseTo(
			5,
			0,
		);
	});

	test("rounds cleanly to at most 7 decimal places and handles invalid inputs", () => {
		const [lon, lat] = nudgeCoordinates(origin.lon, origin.lat, 20, 20);
		const decimals = (v: number) => (String(v).split(".")[1] ?? "").length;
		expect(decimals(lon)).toBeLessThanOrEqual(7);
		expect(decimals(lat)).toBeLessThanOrEqual(7);
		expect(nudgeCoordinates(origin.lon, origin.lat, 0, 0)).toEqual([
			origin.lon,
			origin.lat,
		]);
		expect(nudgeCoordinates(origin.lon, origin.lat, Number.NaN, 10)).toEqual([
			origin.lon,
			origin.lat,
		]);
	});
});

/* ------------------------------------------------------- UI & marker tools */

describe("multi-format UI components and draggable jump pin", () => {
	test("CoordinateBadge renders DD, DMS, UTM 48N, WGS84 and GeoJSON with 5 copy buttons", () => {
		const feature = sampleData.pois?.features[0] as GeoJSON.Feature;
		const viHtml = decodeText(
			render(
				"vi",
				createElement(CoordinateBadge, {
					feature,
					wardName: "Phường Phú Xuân",
				}),
			),
		);
		expect(viHtml).toContain("16.4676837, 107.5790797");
		expect(viHtml).toContain(formatDms(107.5790797, 16.4676837));
		expect(viHtml).toContain(formatUtm(107.5790797, 16.4676837));
		expect(viHtml).toContain(formatWgs84(107.5790797, 16.4676837));
		expect(viHtml).toContain("[107.5790797, 16.4676837]");
		expect(viHtml).toContain("Sao chép DMS");
		expect(viHtml).toContain("Sao chép UTM");
		expect(viHtml).toContain("Sao chép WGS84");
		expect(viHtml.match(/class="hue-coord-copy"/g)).toHaveLength(5);

		const enHtml = decodeText(
			render(
				"en",
				createElement(CoordinateBadge, {
					feature,
					wardName: "Phường Phú Xuân",
				}),
			),
		);
		expect(enHtml).toContain("UTM (Zone 48N · EPSG:32648)");
		expect(enHtml).toContain("Copy UTM");
		expect(enHtml).toContain("Copy WGS84");
	});

	test("HueMapReadout formats DD, DMS, UTM 48N, and WGS84 while keeping DD default", () => {
		expect(hueReadoutFormats).toEqual(["dd", "dms", "utm", "wgs84"]);
		const pt = { lng: 107.5909, lat: 16.4637 };
		expect(hueReadoutText(pt, "dd")).toBe("16.46370, 107.59090");
		expect(hueReadoutText(pt, "dms")).toBe(formatDms(pt.lng, pt.lat));
		expect(hueReadoutText(pt, "utm")).toBe(formatUtm(pt.lng, pt.lat));
		expect(hueReadoutText(pt, "wgs84")).toBe(formatWgs84(pt.lng, pt.lat, 6));
		expect(hueReadoutText(null, "utm")).toBeNull();

		const html = render(
			"vi",
			createElement(HueMapReadout, { map: null, locale: "vi" }),
		);
		expect(html).toContain('data-format="dd"');
		expect(html).toContain("hue-readout-value");
	});

	test("StudyPointReadout renders UTM/WGS84, copy buttons, and optional fine-tune bar", () => {
		const point = { lon: 107.5909, lat: 16.4637 };
		expect(formatPointUTM(point)).toBe(formatUtm(point.lon, point.lat));
		expect(formatPointWGS84(point)).toBe(formatWgs84(point.lon, point.lat, 6));

		const readonlyHtml = renderToStaticMarkup(
			createElement(StudyPointReadout, {
				locale: "vi",
				point,
				data: sampleData,
			}),
		);
		expect(readonlyHtml).toContain(formatPointUTM(point));
		expect(readonlyHtml).toContain(formatPointWGS84(point));
		expect(readonlyHtml.match(/class="study-point-copy"/g)).toHaveLength(5);
		expect(readonlyHtml).not.toContain("study-point-finetune");
		expect(readonlyHtml).not.toContain("href");
		expect(readonlyHtml).not.toContain("lat=");

		const interactiveHtml = renderToStaticMarkup(
			createElement(StudyPointReadout, {
				locale: "en",
				point,
				data: sampleData,
				onChange: () => undefined,
				stepMeters: 5,
			}),
		);
		expect(interactiveHtml).toContain("study-point-finetune");
		expect(interactiveHtml).toContain("5m");
		expect(interactiveHtml).toContain("20m");
		expect(interactiveHtml).toContain("100m");
		expect(interactiveHtml).toContain("Nudge north 5 m");
		expect(interactiveHtml).toContain("study-point-input");
		expect(interactiveHtml).not.toContain("href");
		expect(interactiveHtml).not.toContain("lat=");
	});

	test("HueSearch jump panel displays UTM/WGS84 formats, copy buttons and nudges", () => {
		const html = decodeText(
			render(
				"vi",
				createElement(HueSearch, {
					data: sampleData,
					visible: allVisible,
					onSelect: () => undefined,
					onJump: () => undefined,
					initialQuery: "48N 776636 E, 1822002 N",
				}),
			),
		);
		expect(html).toContain("UTM 48N");
		expect(html).toContain("WGS84");
		expect(html.match(/class="hue-jump-copy"/g)).toHaveLength(4);
		expect(html).toContain("hue-jump-finetune");
		expect(html).toContain("5m");
		expect(html).toContain("20m");
		expect(html).toContain("100m");
		expect(html).toContain(formatLatLng(107.5909, 16.4637).slice(0, 6));
	});

	test("createDraggableJumpPin wires drag events, updates position, and cleans up safely", () => {
		const listeners = new Map<string, () => void>();
		let currentLngLat: [number, number] = [0, 0];
		let removed = false;
		const sources = new Map<string, { setData?: (d: unknown) => void }>();

		const fakeMap = {
			getSource: (id: string) => sources.get(id),
			addSource: (id: string) => {
				sources.set(id, { setData: () => undefined });
			},
			getLayer: () => undefined,
			addLayer: () => undefined,
		} as unknown as WemapMap;

		const fakeSdk: JumpPinMarkerSdk = {
			Marker: class FakeMarker implements JumpPinMarker {
				setLngLat(lngLat: [number, number]) {
					currentLngLat = lngLat;
					return this;
				}
				addTo() {
					return this;
				}
				getLngLat() {
					return { lng: currentLngLat[0], lat: currentLngLat[1] };
				}
				on(event: "drag" | "dragend", listener: () => void) {
					listeners.set(event, listener);
					return this;
				}
				off(event: "drag" | "dragend") {
					listeners.delete(event);
					return this;
				}
				remove() {
					removed = true;
				}
			},
		};

		const drags: [number, number][] = [];
		const dragEnds: [number, number][] = [];
		const handle = createDraggableJumpPin(
			fakeSdk,
			fakeMap,
			{ lon: 107.5909, lat: 16.4637 },
			(coords) => dragEnds.push(coords),
			(coords) => drags.push(coords),
		);
		expect(handle).not.toBeNull();
		expect(currentLngLat).toEqual([107.5909, 16.4637]);

		currentLngLat = [107.59123456, 16.46412346];
		listeners.get("drag")?.();
		listeners.get("dragend")?.();
		expect(drags).toEqual([[107.5912346, 16.4641235]]);
		expect(dragEnds).toEqual([[107.5912346, 16.4641235]]);

		handle?.setPoint({ lon: 107.58, lat: 16.47 });
		expect(currentLngLat).toEqual([107.58, 16.47]);

		handle?.remove();
		expect(removed).toBe(true);
		expect(listeners.size).toBe(0);

		expect(
			createDraggableJumpPin(
				null,
				fakeMap,
				{ lon: 107.59, lat: 16.46 },
				() => {},
			),
		).toBeNull();
		expect(
			createDraggableJumpPin(
				fakeSdk,
				fakeMap,
				{ lon: 300, lat: 16.46 },
				() => {},
			),
		).toBeNull();
	});
});
