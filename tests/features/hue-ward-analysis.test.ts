import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Data } from "../../src/features/hue/model";
import { filterPoints, initialPoints } from "../../src/features/hue/points";
import {
	WardAnalysis,
	type WardAnalysisProps,
} from "../../src/features/hue/WardAnalysis";
import {
	addCode,
	alleyByWard,
	canAddCode,
	compareCodes,
	compareCsv,
	compareLimit,
	comparePerTable,
	compareWards,
	formatFigure,
	rankWards,
	removeCode,
	swapCode,
	wardSelection,
} from "../../src/features/hue/ward-analysis";
import { wardMetric, wardRecords } from "../../src/features/hue/wards";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

const ward = (
	code: string,
	name: string,
	population?: number,
	areaKm2?: number,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Polygon", coordinates: [] },
	properties: {
		id: `w/${code}`,
		name,
		code,
		...(population === undefined ? {} : { population }),
		...(areaKm2 === undefined ? {} : { areaKm2 }),
	},
});

const point = (id: string, wardCode: string, kind = ""): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Point", coordinates: [107.58, 16.47] },
	properties: { id, name: "", ward: wardCode, kind },
});

const line = (
	id: string,
	wardMeters: Record<string, number>,
	alley = false,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "LineString", coordinates: [] },
	properties: { id, name: "", kind: "residential", alley, wardMeters },
});

const data: Data = {
	wards: collection([
		ward("90001", "Phường Một", 10_000, 5),
		ward("90002", "Phường Hai", 20_000, 10),
		ward("90003", "Phường Ba", 0, 0),
		ward("90004", "Xã Bốn"),
	]),
	pois: collection([
		point("node/1", "90001", "cafe"),
		point("node/2", "90001", "restaurant"),
		point("node/3", "90002", "school"),
		point("node/4", "90002", "school"),
	]),
	companies: collection([point("node/9", "90002", "trade")]),
	roads: collection([
		// One alley crossing two wards: each ward keeps only its own clipped metres.
		line("way/1", { "90001": 1000, "90002": 3000 }, true),
		line("way/2", { "90001": 500 }),
	]),
};

describe("compare selection", () => {
	test("caps the comparison at five and keeps the given order", () => {
		expect(compareLimit).toBe(5);
		expect(comparePerTable).toBe(3);
		let codes: string[] = [];
		for (const code of ["a", "b", "c", "d", "e"]) codes = addCode(codes, code);
		expect(codes).toEqual(["a", "b", "c", "d", "e"]);
		// A sixth ward is refused while five slots are taken.
		expect(addCode(codes, "f")).toEqual(["a", "b", "c", "d", "e"]);
		expect(canAddCode(codes)).toBe(false);
		// The same ward is never added twice, and whitespace is trimmed.
		expect(addCode(["a"], " a ")).toEqual(["a"]);
		expect(compareCodes(["", " b ", "b"])).toEqual(["b"]);
	});

	test("removes any ward at the limit, including one a filter dropped", () => {
		const full = ["a", "b", "c", "d", "e"];
		// "z" is no longer in the effective scope, yet it must still come out.
		expect(removeCode(["z", "a"], "z")).toEqual(["a"]);
		expect(removeCode(full, "c")).toEqual(["a", "b", "d", "e"]);
		expect(removeCode(full, "missing")).toEqual(full);
	});

	test("swaps one slot without duplicating the replacement", () => {
		expect(swapCode(["a", "b", "c"], 1, "d")).toEqual(["a", "d", "c"]);
		// A ward already compared elsewhere moves into the slot instead of twice.
		expect(swapCode(["a", "b", "c"], 0, "c")).toEqual(["c", "b"]);
		expect(swapCode(["a", "b", "c"], 2, "a")).toEqual(["b", "c", "a"]);
		// Out-of-range slots and empty input leave the list alone.
		expect(swapCode(["a", "b"], 5, "c")).toEqual(["a", "b"]);
		expect(swapCode(["a", "b"], 0, "  ")).toEqual(["a", "b"]);
		expect(swapCode(["a", "b"], 0, "a")).toEqual(["a", "b"]);
	});
});

describe("rankWards", () => {
	test("ranks descending by default and ascending on request", () => {
		const records = wardRecords(data);
		const desc = rankWards(records, "population");
		expect(desc.map((entry) => entry.code)).toEqual([
			"90002",
			"90001",
			"90003",
			"90004",
		]);
		expect(desc.map((entry) => entry.rank)).toEqual([1, 2, 3, null]);
		const asc = rankWards(records, "population", "asc");
		expect(asc.map((entry) => entry.code)).toEqual([
			"90003",
			"90001",
			"90002",
			"90004",
		]);
	});

	test("shares a rank on equal values and skips the next one", () => {
		const records = wardRecords({
			...data,
			wards: collection([
				ward("a", "Phường A", 100, 1),
				ward("b", "Phường B", 200, 1),
				ward("c", "Phường C", 200, 1),
				ward("d", "Phường D", 50, 1),
			]),
		});
		const ranked = rankWards(records, "population");
		// 200, 200, 100, 50: the tied pair shares rank 1 and rank 3 comes next.
		expect(ranked.map((entry) => entry.rank)).toEqual([1, 1, 3, 4]);
	});

	test("keeps a missing figure out of the ranks and after every value", () => {
		const ranked = rankWards(wardRecords(data), "population");
		const last = ranked[ranked.length - 1];
		expect(last.code).toBe("90004");
		expect(last.value).toBeNull();
		expect(last.rank).toBeNull();
		// A measured zero is a value, not a missing figure.
		expect(ranked.find((entry) => entry.code === "90003")?.value).toBe(0);
		expect(ranked.find((entry) => entry.code === "90003")?.rank).toBe(3);
	});
});

describe("compareWards", () => {
	test("reports grouped POI, coverage and a measured zero apart from missing", () => {
		const rows = compareWards(data, ["90002", "90001"], "pois");
		const [second, first] = rows;
		expect(second.name).toBe("Phường Hai");
		expect(second.inScope).toBe(true);
		expect(second.pois).toBe(2);
		// Two education points: one group out of the published 13.
		expect(
			second.groups?.find((group) => group.id === "education")?.count,
		).toBe(2);
		expect(second.groups?.reduce((sum, group) => sum + group.count, 0)).toBe(2);
		expect(second.coverage).toBeCloseTo((1 / 13) * 100, 6);
		expect(first.pois).toBe(2);
		expect(first.companies).toBe(0);
		// A comparison row keeps its slot when a filter dropped the ward.
		const dropped = compareWards(
			data,
			["90002", "99999"],
			"pois",
			new Map([["99999", "Phường ngoài vùng"]]),
		);
		expect(dropped[1].name).toBe("Phường ngoài vùng");
		expect(dropped[1].inScope).toBe(false);
		expect(compareWards(data, ["99999"], "pois")[0].name).toBe("99999");
		expect(dropped[1].pois).toBeNull();
		expect(dropped[1].value).toBeNull();
	});

	test("counts clipped kiệt metres per ward, never the whole segment twice", () => {
		const rows = compareWards(data, ["90001", "90002"], "population");
		expect(rows[0].alleySegments).toBe(1);
		expect(rows[0].alleyKm).toBeCloseTo(1, 6);
		expect(rows[1].alleySegments).toBe(1);
		expect(rows[1].alleyKm).toBeCloseTo(3, 6);
		// A ward without any alley is a measured zero once the layer is loaded.
		const third = compareWards(data, ["90003"], "population")[0];
		expect(third.alleySegments).toBe(0);
		expect(third.alleyKm).toBe(0);
		expect(alleyByWard(undefined)).toBeNull();
	});

	test("leaves a group table and coverage unknown when the POI layer is absent", () => {
		const rows = compareWards(
			{ wards: data.wards, companies: data.companies, roads: data.roads },
			["90002"],
			"pois",
		);
		expect(rows[0].pois).toBeNull();
		expect(rows[0].groups).toBeNull();
		expect(rows[0].coverage).toBeNull();
		// Company points still load on their own.
		expect(rows[0].companies).toBe(1);
	});

	test("locates the ward feature, or nothing when it is out of scope", () => {
		const found = wardSelection(data, "90002");
		expect(found?.dataset).toBe("wards");
		expect(found?.feature.properties?.name).toBe("Phường Hai");
		expect(wardSelection(data, "99999")).toBeNull();
	});
});

/** Splits one CSV line on commas outside quoted cells. */
const csvCells = (line: string): string[] =>
	line
		.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
		.map((cell) => cell.replace(/^"|"$/g, "").replace(/""/g, '"'));

describe("compareCsv", () => {
	const metric = wardMetric("pois");

	test("does not tally a whole road layer without comparison rows", () => {
		const fixture = {
			get roads(): GeoJSON.FeatureCollection {
				throw new Error("unexpected road scan");
			},
		};
		expect(compareWards(fixture, [], "population")).toEqual([]);
	});
	test("keeps numbers machine-readable with the unit and period in the header", () => {
		const csv = compareCsv(
			compareWards(data, ["90002", "90001"], "pois"),
			metric,
			"vi",
			{ filterLabel: "40 địa bàn trong phạm vi lọc hiện tại" },
		);
		const lines = csv.split("\n");
		expect(lines).toHaveLength(3);
		const headers = csvCells(lines[0]);
		const row = csvCells(lines[1]);
		expect(headers).toHaveLength(row.length);
		expect(headers[0]).toBe("Mã");
		expect(headers).toContain("POI (điểm)");
		expect(headers).toContain("Kỳ dữ liệu — Điểm dịch vụ (POI)");
		expect(headers).toContain("Phạm vi lọc");
		expect(lines[1]).toContain("2025");
		expect(lines[1]).toContain("03/12/2026");
		// Group columns sit between coverage and the period.
		expect(headers).toContain("Giáo dục (điểm)");
		// Header and values carry no grouping separators or locale commas.
		expect(row[0]).toBe("90002");
		expect(row[6]).toBe("2");
		expect(row[headers.indexOf("Giáo dục (điểm)")]).toBe("2");
		expect(row[headers.length - 1]).toBe(
			"40 địa bàn trong phạm vi lọc hiện tại",
		);
	});

	test("neutralises a value a spreadsheet would run as a formula", () => {
		const hostile: Data = {
			...data,
			wards: collection([ward("90007", "=HYPERLINK(1)", 5, 1)]),
		};
		const csv = compareCsv(
			compareWards(hostile, ["90007"], "pois"),
			metric,
			"en",
			{ filterLabel: "+1 day" },
		);
		const row = csvCells(csv.split("\n")[1]);
		expect(row[1]).toBe("'=HYPERLINK(1)");
		// The scope label is guarded the same way.
		expect(row[row.length - 1]).toBe("'+1 day");
		// Quoted text cells survive commas and quotes.
		const comma: Data = {
			...data,
			wards: collection([ward("90008", 'Phường "A", B', 5, 1)]),
		};
		const quoted = csvCells(
			compareCsv(compareWards(comma, ["90008"], "pois"), metric, "vi", {
				filterLabel: "x",
			}).split("\n")[1],
		);
		expect(quoted[1]).toBe('Phường "A", B');
	});

	test("uses the same English alley labels in the export and comparison", () => {
		const csv = compareCsv([], metric, "en", { filterLabel: "all" });
		expect(csvCells(csv).slice(10, 12)).toEqual([
			"Alley segments",
			"Alleys (km)",
		]);
	});

	test("marks a row that a filter dropped from the scope", () => {
		const csv = compareCsv(
			compareWards(data, ["99999"], "pois"),
			metric,
			"vi",
			{ filterLabel: "x" },
		);
		const row = csvCells(csv.split("\n")[1]);
		expect(row[0]).toBe("99999");
		expect(row[2]).toBe("Không");
		expect(row.slice(3, 13).every((cell) => cell === "")).toBe(true);
	});

	test("formats a figure with the metric unit and an em dash for a gap", () => {
		expect(formatFigure(37.47, 2, "vi")).toBe("37,47");
		expect(formatFigure(37.47, 2, "en")).toBe("37.47");
		expect(formatFigure(null, 2, "vi")).toBe("—");
	});
});

/* ------------------------------------------------------- published dataset */

const read = (name: string): GeoJSON.FeatureCollection =>
	JSON.parse(
		readFileSync(join(import.meta.dir, "../../public/hue", name), "utf8"),
	) as GeoJSON.FeatureCollection;

const published: Data = {
	wards: read("wards.geojson"),
	pois: read("pois.geojson"),
	companies: read("companies.geojson"),
	roads: read("roads.geojson"),
};

const shortName = (name: string) => name.replace(/^(Phường|Xã)\s+/i, "");

describe("published Huế dataset", () => {
	// Measured on all 40 published units, ordered descending, unit per the metric.
	const records = wardRecords(published);
	const top = (key: string, count: number) =>
		rankWards(records, key)
			.filter((entry) => entry.rank !== null)
			.slice(0, count)
			.map((entry) => `${shortName(entry.name)}·${entry.value}`);

	test("ranks all 40 units on both published top-five lists", () => {
		expect(records).toHaveLength(40);
		expect(
			rankWards(records, "population").filter((entry) => entry.rank !== null),
		).toHaveLength(40);
		expect(top("population", 5)).toEqual([
			"Phú Xuân·130247",
			"Thuận Hóa·98923",
			"An Cựu·55305",
			"Thuận An·54846",
			"Chân Mây - Lăng Cô·50831",
		]);
		expect(top("pois", 5)).toEqual([
			"Thuận Hóa·977",
			"Phú Xuân·488",
			"Thủy Xuân·222",
			"Vỹ Dạ·181",
			"Kim Long·162",
		]);
	});

	test("re-ranks POI by kind when a cafe filter is on", () => {
		const filtered = filterPoints(published, {
			...initialPoints,
			kinds: ["cafe"],
		});
		const cafe = rankWards(wardRecords(filtered), "pois");
		expect(cafe.filter((entry) => entry.rank !== null).slice(0, 5)).toEqual([
			{ code: "19789", name: "Phường Thuận Hóa", value: 139, rank: 1 },
			{ code: "19753", name: "Phường Phú Xuân", value: 80, rank: 2 },
			{ code: "19777", name: "Phường Vỹ Dạ", value: 24, rank: 3 },
			{ code: "19813", name: "Phường Thủy Xuân", value: 18, rank: 4 },
			{ code: "19815", name: "Phường An Cựu", value: 10, rank: 5 },
		]);
		// The filter also reaches the map layers, so wards are untouched.
		expect(filtered.wards?.features).toHaveLength(40);
	});

	test("recomputes the comparison table from the source layers", () => {
		const rows = compareWards(published, ["19753", "19789", "19777"], "pois");
		const [phuXuan, thuanHoa, vyDa] = rows;
		const summary = (row: (typeof rows)[number]) => [
			shortName(row.name),
			row.record?.population ?? -1,
			row.pois ?? -1,
			row.companies ?? -1,
		];
		expect(summary(phuXuan)).toEqual(["Phú Xuân", 130_247, 488, 149]);
		expect(summary(thuanHoa)).toEqual(["Thuận Hóa", 98_923, 977, 231]);
		expect(summary(vyDa)).toEqual(["Vỹ Dạ", 49_684, 181, 122]);
		// POI per 10,000 people, computed from the published figures.
		expect(phuXuan.poiPer10k).toBeCloseTo(37.47, 2);
		expect(thuanHoa.poiPer10k).toBeCloseTo(98.76, 2);
		expect(vyDa.poiPer10k).toBeCloseTo(36.43, 2);
		// POI figures keep their unit at the metric's precision.
		expect(formatFigure(phuXuan.poiPer10k, 2, "vi")).toBe("37,47");
		expect(formatFigure(thuanHoa.poiPer10k, 2, "vi")).toBe("98,76");
	});

	test("splits the POI total across the published groups", () => {
		const row = compareWards(published, ["19789"], "pois")[0];
		const groups = row.groups ?? [];
		expect(groups.length).toBeGreaterThan(0);
		const summed = groups.reduce((sum, group) => sum + group.count, 0);
		expect(summed).toBe(row.pois ?? -1);
		expect(row.coverage).toBeGreaterThan(90);
		// Clipped kiệt metres are finite and inside the published road network.
		const alley = compareWards(published, ["19789"], "roadsKm")[0];
		expect(alley.alleySegments).toBeGreaterThan(0);
		expect(alley.alleyKm).toBeLessThan(20);
	});
});

/* --------------------------------------------------------------- rendering */

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

function renderAnalysis(
	locale: Locale,
	props: Partial<WardAnalysisProps> = {},
): string {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale },
			createElement(WardAnalysis, {
				data,
				metric: "population",
				onMetric: () => undefined,
				codes: ["90001", "90002", "90003", "90004"],
				onCodes: () => undefined,
				onSelect: () => undefined,
				...props,
			}),
		),
	);
}

describe("WardAnalysis block", () => {
	test("renders bilingual headings, units and the current filter scope", () => {
		const vi = renderAnalysis("vi");
		expect(vi).toContain("So sánh và xếp hạng địa bàn");
		expect(vi).toContain("4 địa bàn trong phạm vi lọc hiện tại");
		expect(vi).toContain("Hồ sơ sắp xếp đơn vị hành chính 2025");
		const en = renderAnalysis("en");
		expect(en).toContain("Ward comparison and ranking");
		expect(en).toContain("4 units in the current filter scope");
		// The sample caveat travels with the block, not only the rail.
		expect(vi).toContain("không phải danh bạ doanh nghiệp");
		expect(en).toContain("not a business register");
	});

	test("splits four compared wards into a table of three and a table of one", () => {
		const html = renderAnalysis("vi");
		expect(html).toContain("So sánh 3 địa bàn");
		expect(html).toContain("So sánh 1 địa bàn");
		expect(html).toContain("Xếp hạng 4 địa bàn");
		expect(html).toContain("hue-compare-bar");
		// Bars and the metric row carry the active metric's unit.
		expect(html).toContain("Dân số hồ sơ (người)");
	});

	test("groups POI counts and marks a missing figure apart from zero", () => {
		const html = renderAnalysis("vi", { metric: "pois" });
		expect(html).toContain("Ăn uống");
		expect(html).toContain("Giáo dục");
		const population = renderAnalysis("vi", { metric: "population" });
		// 90004 has no population: one missing unit, kept out of the ranks.
		expect(population).toContain("1 địa bàn chưa có số liệu");
	});

	test("keeps a ward a filter dropped visible and removable", () => {
		const html = renderAnalysis("vi", { codes: ["90001", "99999"] });
		expect(html).toContain("Ngoài phạm vi lọc hiện tại");
		expect(html).toContain("Bỏ 99999 khỏi so sánh");
		// The swap control still offers the units that are in scope.
		expect(html).toContain("Đổi 99999 thành địa bàn khác");
	});
});

describe("WardAnalysis English terminology", () => {
	test("the filter hint keeps Vietnamese only for the word it cites", () => {
		const en = renderAnalysis("en");
		expect(en).toContain(
			"POI, business sites and alleys (kiệt) follow the active filters",
		);
		expect(en).not.toContain("business sites and kiệt follow");
		expect(en).toContain("Alley segments");
		expect(en).toContain("Alleys (km)");
		// Vietnamese copy is untouched.
		expect(renderAnalysis("vi")).toContain(
			"Số POI, cơ sở kinh doanh và kiệt đọc theo bộ lọc đang bật",
		);
	});
});
