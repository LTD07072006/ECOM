import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type ComponentProps, createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CoordinateBadge } from "../../src/features/hue/CoordinateBadge";
import {
	formatDms,
	formatGeoJson,
	formatLatLng,
	parseCoordinates,
} from "../../src/features/hue/coordinates";
import { HueMapReadout } from "../../src/features/hue/HueMapReadout";
import {
	IndustryIllustration,
	warmSectorHue,
} from "../../src/features/hue/IndustryArt";
import type { Data } from "../../src/features/hue/model";
import { PointDetail } from "../../src/features/hue/PointControls";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/**
 * HUE §4.1 / §4.2 — the live coordinate HUD and the place card's coordinate
 * block.
 *
 * What these tests pin: one parser reads a pasted decimal-degree or DMS pair
 * (global, never clipped to Huế here — the jump form checks the city bounds);
 * one printer keeps the digits the data file published, prints the same pair in
 * DMS and in GeoJSON order; the card states where the number came from and how
 * far it is from the published bridge; and the two cold Overture sector cards
 * warm up to the saturation of the trade card.
 */

const source = (path: string) =>
	readFileSync(join(import.meta.dir, `../../src/features/hue/${path}`), "utf8");

/** `renderToStaticMarkup` escapes the DMS marks; read the text, not entities. */
const text = (html: string) =>
	html
		.replace(/&#x27;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/&amp;/g, "&");

const readoutSource = source("HueMapReadout.tsx");
const artSource = source("IndustryArt.tsx");

const render = (locale: Locale, node: ReactElement): string =>
	renderToStaticMarkup(
		createElement(
			LocaleProvider,
			{ locale } as ComponentProps<typeof LocaleProvider>,
			node,
		),
	);

/** Huong Giang Tourist JSC: the company the review opened on the card. */
const huongGiang: GeoJSON.Feature = {
	type: "Feature",
	geometry: { type: "Point", coordinates: [107.57525, 16.46419] },
	properties: {
		id: "overture/2332cccb-ae4c-41c8-9333-da0057e96c20",
		name: "Huong Giang Tourist JSC",
		kind: "professional_service",
		ward: "19753",
		source: "overture",
		sourceDate: "2026-11-18",
		confidence: 0.755,
		verification: "unverified",
	},
};

/** A published POI carrying the file's own seven decimals. */
const poi: GeoJSON.Feature = {
	type: "Feature",
	geometry: { type: "Point", coordinates: [107.5790797, 16.4676837] },
	properties: {
		id: "way/172657562",
		name: "Ngọ Môn",
		kind: "attraction",
		ward: "19753",
		verification: "representative",
	},
};

const data: Data = {
	pois: { type: "FeatureCollection", features: [poi] },
	companies: { type: "FeatureCollection", features: [huongGiang] },
};

/* ------------------------------------------------------------- the parser */

describe("§4.1/§4.4 · one parser reads a pasted coordinate pair", () => {
	test("reads decimal degrees latitude first, as GeoJSON order out", () => {
		expect(parseCoordinates("16.46419, 107.57525")).toEqual([
			107.57525, 16.46419,
		]);
		expect(parseCoordinates("  16.46419   107.57525 ")).toEqual([
			107.57525, 16.46419,
		]);
		// The pair typed with its hemispheres is the same place.
		expect(parseCoordinates("16.46419° N, 107.57525° E")).toEqual([
			107.57525, 16.46419,
		]);
		expect(parseCoordinates("16.46419N 107.57525E")).toEqual([
			107.57525, 16.46419,
		]);
	});

	test("reads a DMS pair, with either prime or the ASCII marks", () => {
		const [lng, lat] = parseCoordinates(`16°27'51.1"N, 107°34'30.9"E`) as [
			number,
			number,
		];
		expect(lat).toBeCloseTo(16.464194, 5);
		expect(lng).toBeCloseTo(107.57525, 5);
		// Copy-pasted from a page that uses the typographic primes.
		expect(parseCoordinates("16°27′51.1″N 107°34′30.9″E")).toEqual([lng, lat]);
		// Degrees and decimal minutes, no seconds, is still a DMS pair.
		const [m1, m2] = parseCoordinates(`16°27.85'N 107°34.5'E`) as [
			number,
			number,
		];
		expect(m1).toBeCloseTo(107.575, 4);
		expect(m2).toBeCloseTo(16.464166, 5);
	});

	test("keeps the axis right when the pair arrives in GeoJSON order", () => {
		expect(parseCoordinates("107.57525, 16.46419")).toEqual([
			107.57525, 16.46419,
		]);
		const [lng, lat] = parseCoordinates(`107°34'30.9"E 16°27'51.1"N`) as [
			number,
			number,
		];
		expect(lng).toBeCloseTo(107.57525, 5);
		expect(lat).toBeCloseTo(16.464194, 5);
	});

	test("accepts anywhere on Earth: the city bounds are the jump form's", () => {
		expect(parseCoordinates("48.8584, 2.2945")).toEqual([2.2945, 48.8584]);
		expect(parseCoordinates("90, 180")).toEqual([180, 90]);
	});

	test("refuses what is not one valid pair", () => {
		for (const text of [
			"",
			"   ",
			"Huế",
			"16.46419",
			"16.46419, 107.57525, 1",
			"91, 107.5",
			"16.4, 181",
			`16°61'00"N, 107°34'30"E`,
			`16°27'51.1"N, 107°34'61.1"E`,
			"16.46419, 107.57525 Huế",
		])
			expect(parseCoordinates(text), text).toBeNull();
	});
});

describe("§4.2 · one printer keeps the digits the file published", () => {
	test("prints latitude first with the source precision, never five places", () => {
		expect(formatLatLng(107.57525, 16.46419)).toBe("16.46419, 107.57525");
		// The POI file keeps seven decimals; the card must not round them away.
		expect(formatLatLng(107.5790797, 16.4676837)).toBe(
			"16.4676837, 107.5790797",
		);
		expect(formatLatLng(107, 16)).toBe("16, 107");
	});

	test("prints the same pair as DMS and as a GeoJSON pair", () => {
		expect(formatDms(107.57525, 16.46419)).toBe(`16°27'51.1"N, 107°34'30.9"E`);
		expect(formatDms(-43.1729, -22.9068)).toBe(`22°54'24.5"S, 43°10'22.4"W`);
		// A carry past sixty seconds rolls the minute, never 16°60'.
		expect(formatDms(107.57525, 16.99999)).toBe(`17°00'00.0"N, 107°34'30.9"E`);
		expect(formatDms(107.57525, 16)).toBe(`16°00'00.0"N, 107°34'30.9"E`);
		expect(formatGeoJson(107.57525, 16.46419)).toBe("[107.57525, 16.46419]");
	});

	test("round-trips its own output", () => {
		for (const [lng, lat] of [
			[107.57525, 16.46419],
			[107.0625276, 16.3935078],
		] as const) {
			expect(parseCoordinates(formatLatLng(lng, lat))).toEqual([lng, lat]);
			const [readLng, readLat] = parseCoordinates(formatDms(lng, lat)) as [
				number,
				number,
			];
			expect(readLat).toBeCloseTo(lat, 4);
			expect(readLng).toBeCloseTo(lng, 4);
		}
	});
});

/* -------------------------------------------------------------- the card */

describe("§4.2 · the place card states its coordinates in full", () => {
	const card = (locale: Locale, feature: GeoJSON.Feature = huongGiang) =>
		render(
			locale,
			createElement(CoordinateBadge, {
				feature,
				wardName: "Phường Phú Xuân",
			}),
		);

	test("prints lat/lng, DMS and the GeoJSON pair, each with its own copy", () => {
		const vi = text(card("vi"));
		expect(vi).toContain("Tọa độ WGS84 (vĩ độ, kinh độ)");
		expect(vi).toContain("16.464190, 107.575250");
		expect(vi).toContain(`16°27'51.1"N, 107°34'30.9"E`);
		expect(vi).toContain("[107.575250, 16.464190]");
		expect(vi).toContain("Sao chép tọa độ");
		expect(vi).toContain("Sao chép [Lng, Lat]");
		// The axis order is spelled out, so the pair cannot be read backwards.
		expect(vi).toContain("GeoJSON ghi kinh độ trước");

		const en = text(card("en"));
		expect(en).toContain("WGS84 coordinates (latitude, longitude)");
		expect(en).toContain("Copy coordinates");
		expect(en).toContain("Copy [Lng, Lat]");
		expect(en).toContain("GeoJSON keeps longitude before latitude");
	});

	test("names the ward, the published bridge and the coordinate source", () => {
		const vi = card("vi");
		expect(vi).toContain("Phường Phú Xuân (mã 19753)");
		expect(vi).toContain("Cầu Trường Tiền");
		expect(vi).toContain("1,54 km");
		expect(vi).toContain("Overture Maps Places");
		expect(vi).toContain("76%");
		expect(vi).toContain("18/11/2026");

		// An OSM point states its own node, and invents no confidence.
		const osm = render(
			"vi",
			createElement(CoordinateBadge, {
				feature: poi,
				wardName: "Phường Phú Xuân",
			}),
		);
		expect(osm).toContain("OpenStreetMap");
		expect(osm).toContain("way/172657562");
		expect(osm).not.toContain("Overture Maps Places");
		expect(osm).toContain("16.4676837, 107.5790797");
	});

	test("renders nothing for a feature with no point geometry", () => {
		const line: GeoJSON.Feature = {
			type: "Feature",
			geometry: {
				type: "LineString",
				coordinates: [
					[107.5, 16.4],
					[107.6, 16.5],
				],
			},
			properties: { id: "way/1", name: "Đường" },
		};
		expect(card("vi", line)).toBe("");
	});

	test("is the coordinate block of the POI and company point detail", () => {
		for (const feature of [huongGiang, poi]) {
			const html = text(
				render(
					"vi",
					createElement(PointDetail, {
						selection: { dataset: "companies", feature },
						data,
						embedded: true,
					}),
				),
			);
			const [lon, lat] = (feature.geometry as GeoJSON.Point).coordinates as [
				number,
				number,
			];
			expect(html).toContain("hue-coord");
			expect(html).toContain(formatDms(lon, lat));
			// One pair on the card, not the same number twice.
			expect(html.match(/WGS84 \(vĩ độ, kinh độ\)/g)?.length).toBe(1);
		}
	});
});

/* -------------------------------------------------------------- the HUD */

describe("§4.1 · the live HUD switches format in one tap", () => {
	test("offers a DD ↔ DMS switch beside the pair it copies", () => {
		const html = render(
			"vi",
			createElement(HueMapReadout, { map: null, locale: "vi" }),
		);
		expect(html).toContain("hue-readout");
		expect(html).toContain("hue-readout-mode");
		expect(html).toContain("DMS");
		expect(html).toContain("Sao chép");
	});

	test("prints the live point in the chosen format and reads the zoom", () => {
		expect(readoutSource).toContain("formatDms");
		expect(readoutSource).toContain("formatHuePoint");
		expect(readoutSource).toContain("getZoom");
		expect(readoutSource).toContain("hue-readout-zoom");
	});
});

/* ------------------------------------------------------- the warm sector */

describe("§5.5 · the two cold Overture cards warm up", () => {
	test("gives technology and professional a warm hue on the plate", () => {
		const technology = render(
			"vi",
			createElement(IndustryIllustration, {
				kind: "electronics_store",
				locale: "vi",
			}),
		);
		const professional = render(
			"vi",
			createElement(IndustryIllustration, {
				kind: "professional_service",
				locale: "vi",
			}),
		);
		expect(technology).toContain(`--hue-art-hue:${warmSectorHue.technology}`);
		expect(professional).toContain(
			`--hue-art-hue:${warmSectorHue.professional}`,
		);
		// Every other sector keeps the stylesheet's own palette.
		const other = render(
			"vi",
			createElement(IndustryIllustration, {
				kind: "restaurant",
				locale: "vi",
			}),
		);
		expect(other).not.toContain("--hue-art-hue");
	});

	test("the warm hues stay Overture-only, warm, and off the trade card", () => {
		expect(Object.keys(warmSectorHue).sort()).toEqual([
			"professional",
			"technology",
		]);
		// A warm hue is more red than blue, which is what the trade card shows.
		const warmth = (hex: string) =>
			Number.parseInt(hex.slice(1, 3), 16) -
			Number.parseInt(hex.slice(5, 7), 16);
		for (const hue of Object.values(warmSectorHue))
			expect(warmth(hue)).toBeGreaterThan(80);
		expect(artSource).toContain("warmSectorHue");
	});
});
