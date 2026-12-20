/**
 * Study-tab geography — the selected point written out on all five pages.
 *
 * The five secondary pages draw a map, but a map alone never says which
 * coordinate the frame is centred on or which published ward holds it. These
 * tests pin the two spellings of a coordinate, the point-in-polygon ward, the
 * four-ward bank proxy (null outside it, never a guess) and the fact that the
 * readout reaches every page, both compare panes included, without turning a
 * point into a link, a request or a stored value.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Data } from "../../src/features/hue/model";
import type { Coordinates } from "../../src/features/hue/points";
import { Atlas } from "../../src/features/hue/studies/Atlas";
import { Compare } from "../../src/features/hue/studies/Compare";
import { Customers } from "../../src/features/hue/studies/Customers";
import { Fieldwork } from "../../src/features/hue/studies/Fieldwork";
import { Heritage } from "../../src/features/hue/studies/Heritage";
import {
	boundsCenter,
	formatPointDD,
	formatPointDDCompact,
	formatPointDMS,
	formatPointGeoJson,
	formatPointLatLngDot,
	formatPointUTM48N,
	placeDetail,
	pointGeography,
	pointGeographyText,
} from "../../src/features/hue/studies/point-readout";
import { StudyPointReadout } from "../../src/features/hue/studies/StudyPointReadout";
import type { StudyScope } from "../../src/features/hue/studies/study";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const read = (path: string) =>
	readFileSync(join(import.meta.dir, "../../src", path), "utf8");

/* --------------------------------------------------------------- fixtures */

const inside: Coordinates = { lon: 107.57525, lat: 16.46419 };
const outside: Coordinates = { lon: 107.9, lat: 16.1 };

/** A square ward around `inside`, carrying the published property names. */
function ward(
	code: string,
	name: string,
	centre: Coordinates,
	extra: Record<string, unknown> = {},
): GeoJSON.Feature {
	const d = 0.01;
	return {
		type: "Feature",
		properties: { code, id: code, name, ...extra },
		geometry: {
			type: "Polygon",
			coordinates: [
				[
					[centre.lon - d, centre.lat - d],
					[centre.lon + d, centre.lat - d],
					[centre.lon + d, centre.lat + d],
					[centre.lon - d, centre.lat + d],
					[centre.lon - d, centre.lat - d],
				],
			],
		},
	};
}

const empty: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};

const poi = (id: string, at: Coordinates): GeoJSON.Feature => ({
	type: "Feature",
	properties: { id, name: id, kind: "cafe", ward: "19753" },
	geometry: { type: "Point", coordinates: [at.lon, at.lat] },
});

const data: Data = {
	city: empty,
	pois: {
		type: "FeatureCollection",
		features: [
			poi("cafe-inside", inside),
			poi("cafe-north", { lon: 107.578, lat: 16.468 }),
		],
	},
	companies: empty,
	wards: {
		type: "FeatureCollection",
		features: [
			// Cầu Trường Tiền's ward: inside the four-ward bank proxy.
			ward("19753", "Phường Phú Xuân", inside, {
				areaKm2: 10.38,
				population: 130247,
			}),
			// A published ward that is deliberately outside that proxy.
			ward(
				"19813",
				"Phường Thủy Xuân",
				{ lon: 107.62, lat: 16.44 },
				{
					areaKm2: 37.03,
					population: 43373,
				},
			),
		],
	},
};

const scope: StudyScope = {
	wards: ["19753"],
	centers: [inside],
	industry: "cafe",
	radiusKm: 0.5,
};

function page(
	screen: (props: never) => unknown,
	scopeOverride: StudyScope = scope,
): string {
	return renderToStaticMarkup(
		createElement(
			LocaleProvider,
			{ locale: "vi" } as never,
			createElement(
				screen as never,
				{
					locale: "vi",
					onlineBasemap: false,
					data,
					scope: scopeOverride,
					update: () => {},
					loadRoads: () => {},
				} as never,
			),
		),
	);
}

const blank = (value: string) => value.replace(/\s+/g, " ");
/** Server-rendered markup escapes quotes and apostrophes; read the text back. */
const text = (value: string) =>
	value
		.replace(/&#x27;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/&amp;/g, "&");

/* --------------------------------------------------------- the two spellings */

describe("a point has two spellings and both name the hemisphere", () => {
	test("decimal degrees keep six places and a hemisphere letter", () => {
		expect(formatPointDD(inside)).toBe("16.464190° N, 107.575250° E");
		expect(formatPointDD({ lon: -107.57525, lat: -16.46419 })).toBe(
			"16.464190° S, 107.575250° W",
		);
	});

	test("DMS rounds to a tenth of a second", () => {
		expect(formatPointDMS(inside)).toBe(`16°27'51.1"N 107°34'30.9"E`);
	});

	test("a second field never prints sixty", () => {
		// 0.99999° is 59.9964″ — a naive round would write 60.0″.
		const text = formatPointDMS({ lon: 107.57525, lat: 16.99999 });
		expect(text).not.toContain("60.0");
		expect(text.startsWith("17°00'00.0\"N")).toBe(true);
	});
});

/* ------------------------------------------------------- the ward it falls in */

describe("the ward comes from the polygon, not from the nearest name", () => {
	test("a point inside a published ward carries its name, code and figures", () => {
		expect(pointGeography(data, inside)).toEqual({
			code: "19753",
			name: "Phường Phú Xuân",
			bank: "north",
			areaKm2: 10.38,
			population: 130247,
		});
	});

	test("a ward outside the four-ward proxy reports no bank at all", () => {
		const geography = pointGeography(data, { lon: 107.62, lat: 16.44 });
		expect(geography?.code).toBe("19813");
		expect(geography?.bank).toBeNull();
	});

	test("a point in no published unit says so instead of borrowing one", () => {
		expect(pointGeography(data, outside)).toBeNull();
		expect(blank(pointGeographyText("vi", null))).toContain(
			"Ngoài 40 đơn vị hành chính",
		);
	});

	test("the line carries the ward, the bank, the area and the people", () => {
		const text = blank(pointGeographyText("vi", pointGeography(data, inside)));
		expect(text).toBe(
			"Phường Phú Xuân (19753) · Bờ Bắc · 10,38 km² · 130.247 người",
		);
		expect(
			blank(pointGeographyText("en", pointGeography(data, inside))),
		).toContain("130,247 people");
	});

	test("a ward missing a figure leaves it out instead of printing zero", () => {
		const bare: Data = {
			wards: {
				type: "FeatureCollection",
				features: [ward("19753", "Phường Phú Xuân", inside)],
			},
		};
		expect(blank(pointGeographyText("vi", pointGeography(bare, inside)))).toBe(
			"Phường Phú Xuân (19753) · Bờ Bắc",
		);
	});
});

/* ----------------------------------------------------------- the frame label */

describe("a map label names the place, the ward and the coordinate", () => {
	test("place, geography and point are joined in that order", () => {
		const label = placeDetail("vi", "Điểm A · Vị trí", inside, data);
		expect(label).toContain("Điểm A · Vị trí");
		expect(label).toContain("Phường Phú Xuân (19753) · Bờ Bắc");
		expect(label).toContain("16.464190° N, 107.575250° E");
	});

	test("a frame with no point keeps the label it already had", () => {
		expect(placeDetail("vi", "Bản đồ", null, data)).toBe("Bản đồ");
	});
});

test("a selection frame reports the centre of the boundary box", () => {
	const feature = ward("19753", "Phường Phú Xuân", inside);
	expect(boundsCenter(feature)).toEqual({ lon: inside.lon, lat: inside.lat });
	expect(
		boundsCenter({
			type: "Feature",
			properties: {},
			geometry: null as unknown as GeoJSON.Geometry,
		}),
	).toBe(null);
});

/* ------------------------------------------------------------- the readout */

describe("the readout prints a point and nothing else", () => {
	test("both spellings, the ward and the shared label reach the markup", () => {
		const html = renderToStaticMarkup(
			createElement(StudyPointReadout, { locale: "vi", point: inside, data }),
		);
		expect(html).toContain("16.464190° N, 107.575250° E");
		expect(text(html)).toContain(`16°27'51.1"N 107°34'30.9"E`);
		expect(html).toContain("Phường Phú Xuân (19753)");
		// No link, no query string, no hidden coordinate attribute: a point is
		// never something this page can send or store.
		expect(html).not.toContain("href");
		expect(html).not.toContain("lat=");
	});

	test("a pin letter is decoration, not the coordinate", () => {
		const html = renderToStaticMarkup(
			createElement(StudyPointReadout, {
				locale: "en",
				point: inside,
				data,
				pin: "B",
			}),
		);
		expect(html).toContain('aria-hidden="true"');
		expect(html).toContain("North bank");
	});

	test("compact mode renders site name, ward, one clean DD N/E line, direct dot-decimal copy, and collapsible copy menu", () => {
		const siteA: Coordinates = { lon: 107.5616013, lat: 16.4539007 };
		const siteB: Coordinates = { lon: 107.5983449, lat: 16.4695754 };

		expect(formatPointDDCompact(siteA)).toBe("16.45390° N · 107.56160° E");
		expect(formatPointDDCompact(siteB)).toBe("16.46958° N · 107.59834° E");
		expect(formatPointLatLngDot(siteA)).toBe("16.4539007, 107.5616013");
		expect(formatPointGeoJson(siteA)).toBe("[107.5616013, 16.4539007]");
		expect(formatPointUTM48N(siteA)).toStartWith("UTM 48N ");

		const viHtml = text(
			renderToStaticMarkup(
				createElement(StudyPointReadout, {
					locale: "vi",
					point: siteA,
					data,
					pin: "A",
					place: "Cà phê Chân Cầu",
					compact: true,
					onChange: () => undefined,
				}),
			),
		);
		expect(viHtml).toContain('data-compact="true"');
		expect(viHtml).toContain("Cà phê Chân Cầu");
		expect(viHtml).toContain("16.45390° N · 107.56160° E");
		expect(viHtml).toContain("Sao chép lat, lon");
		expect(viHtml).toContain("Sao chép tọa độ");
		expect(viHtml).toContain("study-point-copy-menu");
		expect(viHtml).toContain("16.4539007, 107.5616013");
		expect(viHtml).toContain("UTM 48N (WGS84)");
		expect(viHtml).toContain("[107.5616013, 16.4539007]");
		expect(viHtml).toContain("5m");
		expect(viHtml).toContain("20m");
		expect(viHtml).toContain("50m");
		expect(viHtml).toContain("100m");
		expect(viHtml).not.toContain("study-point-dms");
		expect(viHtml).not.toContain("href");
		expect(viHtml).not.toContain("lat=");

		const enHtml = text(
			renderToStaticMarkup(
				createElement(StudyPointReadout, {
					locale: "en",
					point: siteB,
					data,
					pin: "B",
					place: "Mọt",
					compact: true,
				}),
			),
		);
		expect(enHtml).toContain("Mọt");
		expect(enHtml).toContain("16.46958° N · 107.59834° E");
		expect(enHtml).toContain("Copy lat, lon");
		expect(enHtml).toContain("Copy coordinates");
		expect(enHtml).toContain("16.4695754, 107.5983449");
		expect(enHtml).toContain("[107.5983449, 16.4695754]");
		expect(enHtml).not.toContain("href");
		expect(enHtml).not.toContain("lat=");
	});
});

/* ------------------------------------------------- the five pages carry it */

describe("every secondary study page states its selected point", () => {
	const expected = "16.464190° N, 107.575250° E";

	test("atlas prints the picked ward, city-wide rank, viewing-ward label, and compact bbox center", () => {
		const html = blank(page(Atlas));
		expect(html).toContain("Phường Phú Xuân (19753)");
		expect(html).toContain("Hạng toàn thành phố");
		expect(html).toContain("Đang xem 1 địa bàn");
		const ddMatch = /class="study-point-dd"[^>]*>([^<]+)</.exec(html);
		expect(ddMatch?.[1]).toBe("16.46419° N · 107.57525° E");
		expect(html).toContain('title="16.46419, 107.57525"');
	});

	test("displayPrecision rounds only the visible DD text and keeps full precision in title", () => {
		const siteB: Coordinates = { lon: 107.5983449, lat: 16.4695754 };
		const html = renderToStaticMarkup(
			createElement(StudyPointReadout, {
				locale: "vi",
				point: siteB,
				data,
				displayPrecision: 5,
			}),
		);
		expect(html).toContain("16.46958° N · 107.59834° E");
		expect(html).toContain('title="16.4695754, 107.5983449"');
	});

	test("survey maps print their points; Heritage ignores survey coordinates", () => {
		for (const screen of [Customers, Fieldwork])
			expect(blank(page(screen))).toContain(expected);
		expect(blank(page(Heritage))).not.toContain(expected);
	});

	test("compare prints a coordinate under BOTH panes or says why it cannot", () => {
		const html = blank(page(Compare));
		// One centre is supplied, so pane A prints it and pane B asks for a spot.
		expect(html).toContain(expected);
		expect(html).toContain("Chưa có điểm thứ hai");
	});

	test("compare prints A and B in their own pane, A first", () => {
		const second: Coordinates = { lon: 107.62, lat: 16.44 };
		const html = text(
			blank(
				page(Compare, {
					...scope,
					centers: [inside, second],
				}),
			),
		);
		const a = html.indexOf("16.464190° N, 107.575250° E");
		const b = html.indexOf("16.440000° N, 107.620000° E");
		expect(a).toBeGreaterThan(-1);
		expect(b).toBeGreaterThan(a);
		// Each pane reports the ward that pane's pin sits in.
		expect(html).toContain("Phường Thủy Xuân (19813)");
	});
});

/* ----------------------------------------------------------- the sheet rules */

describe("the readout is one wrapping row on a phone frame", () => {
	test("the row wraps, the numbers keep their own column", () => {
		const css = read("features/hue/studies/study.css");
		const start = css.indexOf(".study-point {");
		const rule = css.slice(start, css.indexOf("}", start));
		expect(rule).toMatch(/display:\s*flex/);
		expect(rule).toMatch(/flex-wrap:\s*wrap/);
		const numbers = css.slice(css.indexOf(".study-point-dd,"));
		expect(numbers.slice(0, numbers.indexOf("}"))).toMatch(
			/white-space:\s*nowrap/,
		);
	});
});
