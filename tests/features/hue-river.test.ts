import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Data, Selection } from "../../src/features/hue/model";
import { RiverStudy } from "../../src/features/hue/RiverStudy";
import {
	bankComparison,
	bankPois,
	bankWardCodes,
	bridgeCandidateNames,
	bridgeheadPois,
	bridgeheads,
	bridgeSpans,
	crossBankReach,
	missingBridges,
} from "../../src/features/hue/river";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/* --------------------------------------------------------------- fixtures */

type Collection = GeoJSON.FeatureCollection;

const wards = (entries: [string, string, number, number][]): Collection => ({
	type: "FeatureCollection",
	features: entries.map(([code, name, population, areaKm2]) => ({
		type: "Feature" as const,
		properties: { code, id: code, name, population, areaKm2 },
		geometry: { type: "Point", coordinates: [0, 0] },
	})),
});

const poi = (
	id: string,
	name: string,
	kind: string,
	ward: string,
	lon: number,
	lat: number,
): GeoJSON.Feature => ({
	type: "Feature",
	properties: { id, name, kind, ward },
	geometry: { type: "Point", coordinates: [lon, lat] },
});

const collection = (features: GeoJSON.Feature[]): Collection => ({
	type: "FeatureCollection",
	features,
});

const road = (
	name: string,
	coordinates: [number, number][],
): GeoJSON.Feature => ({
	type: "Feature",
	properties: { name, kind: "secondary" },
	geometry: { type: "LineString", coordinates },
});

const fourBanks = wards([
	["19753", "Phường Phú Xuân", 1000, 10],
	["19774", "Phường Kim Long", 2000, 20],
	["19777", "Phường Vỹ Dạ", 500, 5],
	["19789", "Phường Thuận Hóa", 1500, 7.5],
	["19815", "Phường An Cựu", 5000, 10],
]);

const bankPoints = collection([
	poi("node/1", "Một", "cafe", "19753", 107.58, 16.461),
	poi("node/2", "Hai", "restaurant", "19774", 107.5703, 16.4611),
	poi("node/3", "Ba", "museum", "19789", 107.584, 16.465),
	poi("node/4", "Bốn", "restaurant", "19815", 107.6, 16.5),
]);

const bridgeRoads = collection([
	road("Cầu Trường Tiền", [
		[107.58, 16.46],
		[107.582, 16.462],
	]),
	road("Cầu Trường Tiền", [
		[107.582, 16.462],
		[107.584, 16.464],
	]),
]);

const data: Data = {
	wards: fourBanks,
	pois: bankPoints,
	roads: bridgeRoads,
};

/* ------------------------------------------------------------------- banks */

describe("ward-level bank proxy", () => {
	test("sums each bank's published records and divides by its own area", () => {
		const [north, south] = bankComparison(data);
		expect(north.wards.map((ward) => ward.code)).toEqual(
			bankWardCodes.north.slice(),
		);
		expect(north.population).toBe(3000);
		expect(north.areaKm2).toBe(30);
		expect(north.density).toBe(100);
		expect(south.population).toBe(2000);
		expect(south.areaKm2).toBe(12.5);
		expect(south.density).toBe(160);
	});

	test("reports a missing ward instead of a partial sum", () => {
		const partial: Data = {
			...data,
			wards: wards([
				["19753", "Phường Phú Xuân", 1000, 10],
				["19777", "Phường Vỹ Dạ", 500, 5],
				["19789", "Phường Thuận Hóa", 1500, 7.5],
			]),
		};
		const [north] = bankComparison(partial);
		expect(north.missing).toEqual(["19774"]);
		expect(north.pois).toBeNull();
		expect(north.companies).toBeNull();
		expect(north.population).toBeNull();
		expect(north.areaKm2).toBeNull();
		expect(north.density).toBeNull();
	});

	test("counts POI categories only inside the grouped wards", () => {
		const [north, south] = bankComparison(data);
		expect(north.poiGroups).toEqual([{ id: "food", count: 2 }]);
		expect(south.poiGroups).toEqual([{ id: "culture", count: 1 }]);
		expect(north.pois).toBe(2);
		expect(south.pois).toBe(1);
		// An Cựu lies outside both groups, so it never reaches a bank column.
		expect(bankPois(data, "north").map((entry) => entry.name)).toEqual([
			"Một",
			"Hai",
		]);
	});

	test("an unloaded POI layer is not a zero count", () => {
		const layers: Data = { wards: fourBanks };
		const [north] = bankComparison(layers);
		expect(north.pois).toBeNull();
		expect(north.companies).toBeNull();
		expect(north.poiGroups).toEqual([]);
	});
});

/* ----------------------------------------------------------------- bridges */

describe("named bridge roads", () => {
	test("spans the two farthest vertices and reports a name with no geometry", () => {
		const spans = bridgeSpans(data);
		expect(spans).toHaveLength(1);
		const [span] = spans;
		expect(span.name).toBe("Cầu Trường Tiền");
		expect(span.segments).toBe(2);
		expect(span.vertices).toBe(4);
		// 0.004° of latitude plus 0.004° of longitude at 16.47°N.
		expect(span.spanKm).toBeGreaterThan(0.5);
		expect(span.spanKm).toBeLessThan(0.7);
		expect(missingBridges(data)).toEqual(
			bridgeCandidateNames.filter((name) => name !== "Cầu Trường Tiền"),
		);
	});

	test("counts each bridgehead inside the radius, one column per end", () => {
		const spans = bridgeSpans(data);
		const [head] = bridgeheads(data, spans, 0.15);
		// The north end is the vertex with the larger latitude.
		expect(head.north).toBe(1);
		expect(head.south).toBe(1);
		expect(head.gap).toBe(0);
		const [wide] = bridgeheads(data, spans, 0.5);
		expect(wide.north).toBe(1);
		expect(wide.south).toBe(1);
	});

	test("lists the features behind each bridgehead for highlighting", () => {
		const [span] = bridgeSpans(data);
		const ends = bridgeheadPois(data, span, 0.15);
		expect(ends.north).toHaveLength(1);
		expect(ends.south).toHaveLength(1);
		const idOf = (feature: GeoJSON.Feature) =>
			(feature.properties as { id: string }).id;
		expect(idOf(ends.north[0])).toBe("node/3");
		expect(idOf(ends.south[0])).toBe("node/1");
	});

	test("reads straight distance to both ends with the nearer side", () => {
		const spans = bridgeSpans(data);
		const reach = crossBankReach(spans, { lon: 107.58, lat: 16.461 });
		expect(reach).toHaveLength(1);
		expect(reach[0].nearSide).toBe("south");
		expect(reach[0].nearKm).toBeLessThan(reach[0].farKm);
	});
});

/* ------------------------------------------------------------ real snapshot */

const snapshot = (key: string): Collection =>
	JSON.parse(
		readFileSync(
			new URL(`../../public/hue/${key}.geojson`, import.meta.url),
			"utf8",
		),
	) as Collection;

describe("the 03/12/2026 snapshot", () => {
	const real: Data = {
		wards: snapshot("wards"),
		pois: snapshot("pois"),
		roads: snapshot("roads"),
	};

	test("measures the named Hương bridges from their own road geometry", () => {
		const spans = bridgeSpans(real);
		const names = spans.map((span) => span.name);
		for (const name of [
			"Cầu Trường Tiền",
			"Cầu Phú Xuân",
			"Cầu Dã Viên",
			"Cầu Nguyễn Hoàng",
		])
			expect(names).toContain(name);
		for (const span of spans) {
			expect(span.spanKm).toBeGreaterThan(0.05);
			expect(span.spanKm).toBeLessThan(1.5);
		}
		// Bạch Hổ is named in the spec but has no road feature, so it stays unmeasured.
		expect(missingBridges(real)).toContain("Cầu Bạch Hổ");
	});

	test("compares two banks from the real ward records and point layer", () => {
		const [north, south] = bankComparison(real);
		expect(north.missing).toEqual([]);
		expect(south.missing).toEqual([]);
		expect(north.wards).toHaveLength(2);
		expect(south.wards).toHaveLength(2);
		for (const bank of [north, south]) {
			expect(bank.population).toBeGreaterThan(0);
			expect(bank.areaKm2).toBeGreaterThan(0);
			const expected = (bank.population as number) / (bank.areaKm2 as number);
			expect(bank.density).toBeCloseTo(expected, 6);
			expect(bank.pois).toBeGreaterThan(0);
			expect(bank.poiGroups.length).toBeGreaterThan(0);
		}
	});

	test("counts real bridgehead points on the filtered layer", () => {
		const spans = bridgeSpans(real);
		const heads = bridgeheads(real, spans);
		expect(heads.length).toBe(spans.length);
		const measured = heads.filter((head) => head.north + head.south > 0);
		expect(measured.length).toBeGreaterThan(0);
	});
});

describe("Bạch Hổ geometry review", () => {
	const real: Data = { roads: snapshot("roads"), pois: snapshot("pois") };
	const road = (name: string): GeoJSON.Feature => ({
		type: "Feature",
		properties: { id: `way/${name}`, name },
		geometry: {
			type: "LineString",
			coordinates: [
				[107.58, 16.47],
				[107.581, 16.471],
			],
		},
	});

	test("a similarly named road never becomes the missing bridge", () => {
		// The snapshot carries Bạch Đằng, Cầu Bạch Yến and Trần Bạch Đằng. A
		// substring match would invent a Bạch Hổ span; exact names must not.
		const roadsOnly: Data = {
			roads: {
				type: "FeatureCollection",
				features: [
					road("Bạch Đằng"),
					road("Cầu Bạch Yến"),
					road("Đường Trần Bạch Đằng"),
				],
			},
		};
		expect(bridgeSpans(roadsOnly, ["Cầu Bạch Hổ"])).toEqual([]);
		expect(missingBridges(roadsOnly, ["Cầu Bạch Hổ"])).toEqual(["Cầu Bạch Hổ"]);
	});

	test("the snapshot still reports Bạch Hổ as unmeasured, with no span", () => {
		const names = bridgeSpans(real).map((span) => span.name);
		expect(names).not.toContain("Cầu Bạch Hổ");
		expect(missingBridges(real)).toContain("Cầu Bạch Hổ");
	});
});

/* ------------------------------------------------------------------ render */

const render = (
	locale: "vi" | "en",
	overrides: Partial<Data> = {},
	selection: Selection | null = null,
): string =>
	renderToStaticMarkup(
		createElement(
			LocaleProvider,
			{ locale } as ComponentProps<typeof LocaleProvider>,
			createElement(RiverStudy, {
				data: { ...data, ...overrides },
				selection,
				onSelect: () => undefined,
				onShow: () => undefined,
				onSave: () => undefined,
			}),
		),
	);

describe("RiverStudy block", () => {
	test("is a labelled full-width section with both banks and the bridges", () => {
		const html = render("vi");
		expect(html).toContain('aria-labelledby="');
		expect(html).toContain("Kinh tế hai bờ sông Hương");
		expect(html).toContain("Bờ Bắc");
		expect(html).toContain("Bờ Nam");
		expect(html).toContain("Phường Phú Xuân (19753)");
		expect(html).toContain("Cầu Trường Tiền");
		expect(html).toContain("Không có thời gian đi bộ");
		expect(html).not.toContain("<form");
	});

	test("switches every label to English", () => {
		const html = render("en");
		expect(html).toContain("Economy on the two banks of the Hương");
		expect(html).toContain("North bank");
		expect(html).not.toContain("Bờ Bắc");
	});

	test("says a missing layer is missing instead of drawing a zero", () => {
		expect(render("vi", { roads: undefined })).toContain(
			"Chưa tải lớp đường nên chưa đo được cầu",
		);
		expect(render("vi", { pois: undefined })).toContain("Chưa tải lớp POI");
	});

	test("explains the cross-bank reading of the selected point", () => {
		const selection: Selection = {
			dataset: "pois",
			feature: bankPoints.features[0],
		};
		expect(render("vi", {}, selection)).toContain("hơn");
		expect(render("en", {}, selection)).toContain("Nearer the south bank end");
	});
});
