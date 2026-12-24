import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	formatCoordinatePair,
	formatDecimal,
} from "../../src/features/hue/coordinates";
import { HueDetailPanel } from "../../src/features/hue/hue-detail-panel";
import { hueRouteExternalUrl } from "../../src/features/hue/hue-routing";
import type { Data, Layer, Selection } from "../../src/features/hue/model";
import { coordinatesOf, coordinatesText } from "../../src/features/hue/points";
import {
	nearestRoadMaxMeters,
	nearestRoadWithin,
} from "../../src/features/hue/site-score";
import { formatPointDD } from "../../src/features/hue/studies/point-readout";
import { StudyPointReadout } from "../../src/features/hue/studies/StudyPointReadout";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/**
 * A published company chosen on the main map and carried to a study tab.
 *
 * The card and the study readout are the same selection read twice, so both
 * keep every published digit, the route action leaves with those digits, and
 * the card names the nearest published street centre line — never a house
 * number, a gate or an entrance the data does not carry.
 */

const published = JSON.parse(
	readFileSync(
		new URL("../../public/hue/companies.geojson", import.meta.url),
		"utf8",
	),
) as GeoJSON.FeatureCollection;

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

const empty = collection([]);

const company = (
	id: string,
	name: string,
	coordinates: [number, number],
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Point", coordinates },
	properties: {
		id,
		name,
		kind: "electronics_store",
		ward: "19753",
		sample: true,
		verification: "unverified",
		siteType: "osm-company",
	},
});

/** A settlement-side pair that already carries seven published digits. */
const seven = company(
	"node/14305374224",
	"Công ty Bảy Chữ Số",
	[107.7267017, 16.3698093],
);

const street = (
	id: string,
	name: string,
	kind: string,
	lat: number,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: {
		type: "LineString",
		coordinates: [
			[107.59, lat],
			[107.61, lat],
		],
	},
	properties: { id, name, kind, alley: kind === "residential" && !name },
});

const at: [number, number] = [107.601205, 16.471517];
const nearest = street("way/1", "", "residential", 16.4716);
const named = street("way/2", "Đường Nguyễn Huệ", "secondary", 16.4725);
const beyond = street("way/3", "Xa Hơn", "residential", 16.48);

const visible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

const wardFilters = {
	admin: "all",
	codes: [],
	bins: [],
	metric: "population",
	binMode: "equal",
	binCount: 4,
	opacity: 0.35,
} as never;

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => React.ReactElement;

const render = (locale: Locale, node: React.ReactElement): string =>
	renderToStaticMarkup(createElement(Provider, { locale }, node));

function renderCard(locale: Locale, selection: Selection, data: Data): string {
	return render(
		locale,
		createElement(HueDetailPanel, {
			selection,
			visible,
			collections: data,
			raw: data,
			points: data,
			wardFilters,
			sheet: "half",
			onSheet: () => undefined,
			onClear: () => undefined,
		}),
	);
}

/* ------------------------------------------------------- published digits */

describe("a selected company keeps every published digit", () => {
	test("seven digits survive the directions link, the card and the study tab", () => {
		const point = coordinatesOf(seven);
		if (!point) throw new Error("the fixture carries no point");
		expect(String(point.lat).split(".")[1]?.length).toBe(7);

		// The link the card opens leaves with the published pair, not a rounded one.
		const url = new URL(hueRouteExternalUrl([point.lon, point.lat]));
		expect(url.searchParams.get("destination")).toBe("16.3698093,107.7267017");

		// The same pair on a study tab, under the same latitude-first reading.
		expect(formatPointDD(point)).toBe("16.3698093° N, 107.7267017° E");
		const html = render(
			"vi",
			createElement(StudyPointReadout, {
				locale: "vi",
				point,
				data: { wards: empty },
			}),
		);
		expect(html).toContain("16.3698093° N, 107.7267017° E");
		// A study tab still prints a coordinate and nothing linkable.
		expect(html).not.toContain("href");
	});

	test("a short pair is padded to six places, never left shorter", () => {
		expect(formatPointDD({ lon: 107.57525, lat: 16.46419 })).toBe(
			"16.464190° N, 107.575250° E",
		);
		expect(formatCoordinatePair(107.59, 16.47, 6)).toBe("16.470000,107.590000");
		expect(hueRouteExternalUrl([107.59, 16.47])).toContain(
			"destination=16.470000%2C107.590000",
		);
		expect(formatDecimal(107.59, 6)).toBe("107.590000");
	});

	test("every published company row is printed with its own digits", () => {
		expect(published.features.length).toBe(881);
		let sevenDigit = 0;
		for (const row of published.features) {
			const point = coordinatesOf(row);
			if (!point) throw new Error(`no point: ${row.properties?.id}`);
			const text = formatPointDD(point);
			// The card's pair and the study tab's pair read the same digits.
			expect(text, String(row.properties?.id)).toContain(String(point.lat));
			expect(text, String(row.properties?.id)).toContain(String(point.lon));
			expect(coordinatesText(row)).toBe(`${point.lat}, ${point.lon}`);
			if (String(point.lat).split(".")[1]?.length === 7) sevenDigit += 1;
		}
		expect(sevenDigit).toBeGreaterThan(0);
	});
});

/* --------------------------------------------------------- nearest street */

describe("the nearest published street is measured, not guessed", () => {
	test("the closest centre line wins, named or not", () => {
		const data: Data = {
			roads: collection([named, nearest, beyond]),
		};
		const found = nearestRoadWithin(data, { lon: at[0], lat: at[1] });
		expect(found?.feature.properties?.id).toBe("way/1");
		expect(found?.meters).toBeGreaterThan(0);
		expect(found?.meters).toBeLessThan(20);
		// An unnamed street keeps the unnamed name; it is never promoted.
		expect(found?.feature.properties?.name).toBe("");
	});

	test("a named road is named by its source, and nothing past the radius", () => {
		const namedOnly = nearestRoadWithin(
			{ roads: collection([named]) },
			{ lon: at[0], lat: at[1] },
		);
		expect(namedOnly?.feature.properties?.name).toBe("Đường Nguyễn Huệ");
		expect(
			nearestRoadWithin(
				{ roads: collection([beyond]) },
				{ lon: at[0], lat: at[1] },
			),
		).toBeNull();
	});

	test("a missing, empty or broken layer answers null instead of crashing", () => {
		expect(nearestRoadWithin({}, { lon: at[0], lat: at[1] })).toBeNull();
		expect(
			nearestRoadWithin({ roads: empty }, { lon: at[0], lat: at[1] }),
		).toBeNull();
		expect(
			nearestRoadWithin(
				{ roads: collection([nearest]) },
				{ lon: Number.NaN, lat: at[1] },
			),
		).toBeNull();
		expect(
			nearestRoadWithin(
				{ roads: collection([nearest]) },
				{ lon: at[0], lat: at[1] },
				0,
			),
		).toBeNull();
	});

	test("equal distances name one street, the same one every time", () => {
		const twinA = street("way/a", "A", "residential", 16.4716);
		const twinB = street("way/b", "B", "residential", 16.4716);
		for (const roads of [
			[twinA, twinB],
			[twinB, twinA],
		]) {
			expect(
				nearestRoadWithin(
					{ roads: collection(roads) },
					{
						lon: at[0],
						lat: at[1],
					},
				)?.feature.properties?.id,
			).toBe("way/a");
		}
	});
});

/* ------------------------------------------------------------- card markup */

describe("the company card states the street honestly", () => {
	/** A published pair beside the fixture roads, seven digits on both axes. */
	const nearby = company(
		"overture/nearby",
		"Công ty Gần Đường",
		[107.6012051, 16.4715173],
	);
	const data: Data = {
		companies: collection([nearby, company("node/2", "Công ty Gần", at)]),
		roads: collection([nearest, named]),
	};

	test("the row names the centre line and refuses address or entrance", () => {
		const card = renderCard(
			"vi",
			{
				dataset: "companies",
				feature: nearby,
			} as Selection,
			data,
		);
		expect(card).toContain("Đường công bố gần nhất");
		expect(card).toContain("Đường không tên");
		expect(card).toContain("tới tim đường đã công bố");
		expect(card).toContain("không phải số nhà, cổng hay lối vào");
		// The published digits and the copy action ride with the same card.
		expect(card).toContain("16.4715173, 107.6012051");
		expect(card).toContain("Sao chép tọa độ");
		expect(card).toContain("destination=16.4715173%2C107.6012051");
	});

	test("a coincident pin reads the same street as its neighbour", () => {
		const twin = company(
			"overture/nearby-b",
			"Công ty Trùng Vị Trí",
			[107.6012051, 16.4715173],
		);
		const same = renderCard(
			"vi",
			{ dataset: "companies", feature: twin } as Selection,
			data,
		);
		const first = renderCard(
			"vi",
			{ dataset: "companies", feature: nearby } as Selection,
			data,
		);
		const row = (html: string) =>
			html.slice(
				html.indexOf("<dt>Đường công bố gần nhất</dt>"),
				html.indexOf("</dd>", html.indexOf("<dt>Đường công bố gần nhất</dt>")),
			);
		expect(row(same)).toBe(row(first));
		expect(row(same)).toContain("Đường không tên");
	});

	test("a road layer that never loaded says so, and the card still works", () => {
		const card = renderCard(
			"vi",
			{ dataset: "companies", feature: nearby } as Selection,
			{ companies: collection([nearby]) },
		);
		expect(card).toContain("Chưa tải lớp đường");
		expect(card).toContain("Sao chép tọa độ");
		expect(card).toContain("destination=16.4715173%2C107.6012051");
	});

	test("no street inside the stated distance is an absence, not a guess", () => {
		const card = renderCard(
			"vi",
			{ dataset: "companies", feature: nearby } as Selection,
			{ companies: collection([nearby]), roads: collection([beyond]) },
		);
		expect(card).toContain(
			`Không có đường công bố nào trong ${nearestRoadMaxMeters} m`,
		);
		expect(card).not.toContain("tới tim đường");
	});
});

/* --------------------------------------------------- thumb and keyboard */

describe("the card's actions stay reachable by thumb and keyboard", () => {
	test("the phone lifts route and lookup actions to 44 px", () => {
		const css = readFileSync(
			new URL("../../src/app/styles/hue-place-card.css", import.meta.url),
			"utf8",
		);
		const mobile = css.slice(css.indexOf("@media (max-width: 63.999rem)"));
		expect(mobile).toContain(".hue-place-action");
		expect(mobile).toContain(".hue-place-lookup-link");
		expect(mobile).toMatch(/min-block-size:\s*2\.75rem/);
	});

	test("copy and directions are real controls, never spans", () => {
		const nearby = company(
			"overture/keys",
			"Công ty Gần Đường",
			[107.6012051, 16.4715173],
		);
		const card = renderCard(
			"vi",
			{ dataset: "companies", feature: nearby } as Selection,
			{
				companies: collection([nearby]),
				roads: collection([nearest, named]),
			},
		);
		expect(card).toMatch(/<button[^>]*type="button"[^>]*>Sao chép tọa độ/);
		expect(card).toMatch(
			/<a[^>]*href="https:\/\/www\.google\.com\/maps\/dir\/[^>]*>Chỉ đường/,
		);
	});
});
