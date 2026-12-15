/**
 * HUE-22 — coffee-shop location score.
 *
 * Snapshot figures (40 wards, 2,936 POIs, 318 cafés, the 25 ranked units) belong
 * to the OSM snapshot of 03/12/2026 and the 2025 arrangement records. A new
 * snapshot updates this block; the arithmetic rules are tested separately.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CoffeeScore } from "../../src/features/hue/CoffeeScore";
import {
	type CoffeeWeights,
	coffeeAssessment,
	coffeeCriteria,
	coffeeDefaultWeights,
	coffeeWeightsTotal,
	validCoffeeWeights,
} from "../../src/features/hue/coffee-score";
import type { Data } from "../../src/features/hue/model";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const ward = (
	code: string,
	name: string,
	population?: number,
	areaKm2?: number,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Polygon", coordinates: [] },
	properties: {
		id: code,
		code,
		name,
		...(population === undefined ? {} : { population }),
		...(areaKm2 === undefined ? {} : { areaKm2 }),
	},
});

const point = (
	id: string,
	kind: string,
	wardCode: string,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Point", coordinates: [107.58, 16.47] },
	properties: { id, name: "", kind, ward: wardCode },
});

const line = (
	id: string,
	wardMeters: Record<string, number>,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "LineString", coordinates: [] },
	properties: { id, name: "", kind: "residential", alley: false, wardMeters },
});

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

/**
 * Two rankable wards plus one commune with no recorded café.
 * A: 1 café, 2 schools, 1 tourism, 2 shops, 1 km road on 10 km², 100 people/km²
 * B: 5 cafés, 0 schools, 3 tourism, 6 shops, 3 km road on 10 km², 200 people/km²
 */
const fixture = (): Data => ({
	wards: collection([
		ward("11111", "Phường A", 1000, 10),
		ward("22222", "Phường B", 2000, 10),
		ward("33333", "Xã C", 500, 10),
	]),
	pois: collection([
		point("p1", "cafe", "11111"),
		point("p2", "school", "11111"),
		point("p3", "school", "11111"),
		point("p4", "attraction", "11111"),
		point("p5", "convenience", "11111"),
		point("p6", "bakery", "11111"),
		point("p7", "cafe", "22222"),
		point("p8", "cafe", "22222"),
		point("p9", "cafe", "22222"),
		point("p10", "cafe", "22222"),
		point("p11", "cafe", "22222"),
		point("p12", "attraction", "22222"),
		point("p13", "viewpoint", "22222"),
		point("p14", "museum", "22222"),
		...[
			"convenience",
			"supermarket",
			"bakery",
			"marketplace",
			"kiosk",
			"gift",
		].map((kind, index) => point(`s${index}`, kind, "22222")),
	]),
	roads: collection([line("r1", { "11111": 1000, "22222": 3000 })]),
});

function ranked(data: Data, weights?: CoffeeWeights) {
	const result = coffeeAssessment(data, weights ?? coffeeDefaultWeights);
	if (result.status !== "ok")
		throw new Error(`weights rejected: ${result.total}`);
	return result;
}

describe("HUE-22 default weights", () => {
	test("six illustrated weights add to exactly 100", () => {
		expect(coffeeCriteria).toHaveLength(6);
		expect(coffeeDefaultWeights).toEqual({
			density: 25,
			schools: 20,
			competition: 20,
			transport: 15,
			tourism: 10,
			support: 10,
		});
		expect(coffeeWeightsTotal(coffeeDefaultWeights)).toBe(100);
		expect(validCoffeeWeights(coffeeDefaultWeights)).toBe(true);
	});

	test("competition is the only negative direction and is documented", () => {
		const negatives = coffeeCriteria.filter(
			(criterion) => criterion.direction === "negative",
		);
		expect(negatives.map((criterion) => criterion.key)).toEqual([
			"competition",
		]);
		for (const criterion of coffeeCriteria) {
			expect(criterion.method.vi.length).toBeGreaterThan(10);
			expect(criterion.method.en.length).toBeGreaterThan(10);
			expect(criterion.unit.vi.length).toBeGreaterThan(0);
			expect(criterion.unit.en.length).toBeGreaterThan(0);
		}
	});

	test("every criterion is an areal density so the weights stay comparable", () => {
		for (const criterion of coffeeCriteria) {
			expect(criterion.unit.vi).toContain("/km²");
			expect(criterion.unit.en).toContain("/km²");
		}
	});
});

describe("HUE-22 weight gate", () => {
	test("rejects any total other than 100 and reports the sum", () => {
		const off = { ...coffeeDefaultWeights, density: 24 };
		const result = coffeeAssessment(fixture(), off);
		expect(result.status).toBe("invalid-weights");
		if (result.status !== "invalid-weights") throw new Error("unexpected");
		expect(result.total).toBe(99);
		// The raw inputs are still returned, but nothing is ranked.
		expect(result.wards).toHaveLength(3);
	});

	test("rejects weights over 100, negative weights and non-numeric weights", () => {
		expect(validCoffeeWeights({ ...coffeeDefaultWeights, density: 26 })).toBe(
			false,
		);
		expect(
			validCoffeeWeights({ ...coffeeDefaultWeights, density: -5, support: 25 }),
		).toBe(false);
		expect(
			validCoffeeWeights({
				...coffeeDefaultWeights,
				density: Number.NaN,
			}),
		).toBe(false);
	});

	test("accepts decimal weights that total exactly 100", () => {
		const decimals: CoffeeWeights = {
			density: 33.3,
			schools: 33.3,
			competition: 33.4,
			transport: 0,
			tourism: 0,
			support: 0,
		};
		expect(coffeeWeightsTotal(decimals)).toBeCloseTo(100, 10);
		expect(validCoffeeWeights(decimals)).toBe(true);
		expect(ranked(fixture(), decimals).status).toBe("ok");
	});

	test("rescaling weights to 100 is the caller's job, not silent", () => {
		const half = coffeeAssessment(fixture(), {
			density: 12.5,
			schools: 10,
			competition: 10,
			transport: 7.5,
			tourism: 5,
			support: 5,
		});
		expect(half.status).toBe("invalid-weights");
	});
});

describe("HUE-22 ward arithmetic", () => {
	test("scores are the weighted sum of the six components", () => {
		const result = ranked(fixture());
		expect(result.ranked.map((row) => [row.name, row.score])).toEqual([
			["Phường B", 60],
			["Phường A", 40],
		]);
		for (const row of result.ranked) {
			expect(row.contributions).toHaveLength(6);
			const sum = row.contributions.reduce(
				(total, entry) => total + (entry.points ?? 0),
				0,
			);
			expect(sum).toBeCloseTo(row.score ?? 0, 6);
		}
	});

	test("each component carries its direction, weight and measured value", () => {
		const result = ranked(fixture());
		const rowA = result.ranked.find((row) => row.name === "Phường A");
		if (!rowA) throw new Error("missing ward A");
		expect(rowA.values.density).toBeCloseTo(100, 10);
		expect(rowA.values.competition).toBeCloseTo(0.1, 10);
		expect(rowA.values.transport).toBeCloseTo(0.1, 10);
		const competition = rowA.contributions.find(
			(entry) => entry.key === "competition",
		);
		expect(competition?.direction).toBe("negative");
		expect(competition?.weight).toBe(20);
		// A has the lowest café density, so the inverse scale gives it 100.
		expect(competition?.component).toBeCloseTo(100, 6);
	});

	test("the observed minimum and maximum set the ends of each scale", () => {
		const result = ranked(fixture());
		const density = result.ranked.map(
			(row) =>
				row.contributions.find((entry) => entry.key === "density")?.component,
		);
		expect(density).toEqual([100, 0]);
	});
});

describe("HUE-22 missing and zero data", () => {
	test("a ward with no recorded café is unrankable, never the best", () => {
		const result = ranked(fixture());
		const commune = result.wards.find((row) => row.name === "Xã C");
		if (!commune) throw new Error("missing commune C");
		expect(commune.blockers).toEqual(["zero-competition"]);
		expect(commune.score).toBeNull();
		expect(commune.rank).toBeNull();
		expect(commune.confidence).toBe("insufficient");
		expect(result.unrankable.map((row) => row.name)).toEqual(["Xã C"]);
		// A zero would otherwise earn full marks on an inverse scale.
		expect(
			commune.contributions.every((entry) => entry.component === null),
		).toBe(true);
	});

	test("an unrankable ward does not stretch the scale it is excluded from", () => {
		const base = ranked(fixture());
		const withOutlier = fixture();
		withOutlier.wards?.features.push(ward("44444", "Xã D", 10000, 1));
		const stretched = ranked(withOutlier);
		expect(stretched.ranked.map((row) => [row.name, row.score])).toEqual(
			base.ranked.map((row) => [row.name, row.score]),
		);
	});

	test("missing population or area blocks the density criterion", () => {
		const data = fixture();
		data.wards = collection([
			ward("11111", "Phường A"),
			ward("22222", "Phường B", 2000, 10),
		]);
		const result = ranked(data);
		const rowA = result.wards.find((row) => row.name === "Phường A");
		expect(rowA?.blockers).toContain("missing-density");
		expect(rowA?.values.density).toBeNull();
		expect(rowA?.score).toBeNull();
	});

	test("a missing point layer is unknown, not zero", () => {
		const data = fixture();
		data.pois = undefined;
		const result = ranked(data);
		for (const row of result.wards) {
			expect(row.blockers).toContain("missing-points");
			expect(row.values.competition).toBeNull();
			expect(row.values.schools).toBeNull();
			expect(row.score).toBeNull();
		}
		expect(result.ranked).toHaveLength(0);
		expect(result.coverage.cafes).toBe(0);
	});

	test("roads without clipped lengths leave transport missing", () => {
		const data = fixture();
		data.roads = collection([
			{
				type: "Feature",
				geometry: { type: "LineString", coordinates: [] },
				properties: { id: "r1", name: "", kind: "residential" },
			},
		]);
		const result = ranked(data);
		for (const row of result.wards) {
			expect(row.blockers).toContain("missing-roads");
			expect(row.values.transport).toBeNull();
			expect(row.score).toBeNull();
		}
	});

	test("a measured zero school or tourism count earns no points but stays valid", () => {
		const result = ranked(fixture());
		const rowB = result.ranked.find((row) => row.name === "Phường B");
		if (!rowB) throw new Error("missing ward B");
		expect(rowB.values.schools).toBe(0);
		expect(rowB.blockers).toEqual([]);
		expect(
			rowB.contributions.find((entry) => entry.key === "schools")?.component,
		).toBe(0);
	});

	test("a zero area is missing data, never Infinity", () => {
		const data = fixture();
		data.wards = collection([
			ward("11111", "Phường A", 1000, 0),
			ward("22222", "Phường B", 2000, 10),
		]);
		const result = ranked(data);
		const rowA = result.wards.find((row) => row.name === "Phường A");
		expect(rowA?.values.density).toBeNull();
		expect(JSON.stringify(result)).not.toContain("Infinity");
		expect(JSON.stringify(result)).not.toContain("NaN");
	});
});

describe("HUE-22 ties, confidence and repeatability", () => {
	const tieFixture = (): Data => ({
		wards: collection([
			ward("11111", "Phường A", 1000, 10),
			ward("22222", "Phường B", 1000, 10),
			ward("33333", "Xã C", 3000, 10),
		]),
		pois: collection([
			point("a1", "cafe", "11111"),
			point("a2", "cafe", "11111"),
			point("a3", "school", "11111"),
			point("a4", "school", "11111"),
			point("b1", "cafe", "22222"),
			point("b2", "cafe", "22222"),
			point("b3", "school", "22222"),
			point("b4", "school", "22222"),
			...["c1", "c2", "c3", "c4"].map((id) => point(id, "cafe", "33333")),
		]),
		roads: collection([
			line("r1", { "11111": 1000, "22222": 1000, "33333": 1000 }),
		]),
	});

	test("equal scores share a rank and the next rank skips", () => {
		const result = ranked(tieFixture());
		expect(result.ranked.map((row) => [row.name, row.rank])).toEqual([
			["Phường A", 1],
			["Phường B", 1],
			["Xã C", 3],
		]);
		expect(result.ranked[0].score).toBe(result.ranked[1].score);
		expect(result.ranked[2].score).toBeLessThan(result.ranked[0].score ?? 0);
	});

	test("one identical value for every ward scores the neutral midpoint", () => {
		const result = ranked(tieFixture());
		for (const row of result.ranked) {
			const transport = row.contributions.find(
				(entry) => entry.key === "transport",
			);
			expect(transport?.component).toBe(50);
		}
	});

	test("confidence follows the sample size behind the ward", () => {
		const result = ranked(fixture());
		// A has 6 POIs, B has 14, both under the 20-point high threshold.
		expect(result.ranked.map((row) => row.confidence)).toEqual([
			"medium",
			"medium",
		]);
		const many = fixture();
		for (let index = 0; index < 30; index += 1) {
			many.pois?.features.push(point(`x${index}`, "convenience", "11111"));
		}
		const higher = ranked(many);
		expect(
			higher.ranked.find((row) => row.name === "Phường A")?.confidence,
		).toBe("high");
	});

	test("the same data and weights always produce the same result", () => {
		const first = ranked(fixture());
		const second = ranked(fixture());
		expect(JSON.stringify(second)).toBe(JSON.stringify(first));
	});

	test("reordering the ward layer does not change any score or rank", () => {
		const forward = ranked(fixture());
		const reversed = fixture();
		reversed.wards?.features.reverse();
		const backward = ranked(reversed);
		const key = (row: {
			name: string;
			score: number | null;
			rank: number | null;
		}) => `${row.name}:${row.score}:${row.rank}`;
		expect(backward.wards.map(key).sort()).toEqual(
			forward.wards.map(key).sort(),
		);
	});
});

/* --------------------------------------------------------- published layers */

const dir = join(import.meta.dir, "../../public/hue");
const load = (name: string): GeoJSON.FeatureCollection =>
	JSON.parse(
		readFileSync(join(dir, name), "utf8"),
	) as GeoJSON.FeatureCollection;

const published: Data = {
	wards: load("wards.geojson"),
	pois: load("pois.geojson"),
	roads: load("roads.geojson"),
};
const publishedResult = ranked(published);

describe("HUE-22 measurement over the published 40 wards", () => {
	test("scores 25 of 40 wards and keeps 15 unrankable", () => {
		expect(publishedResult.coverage).toEqual({
			wards: 40,
			ranked: 25,
			unrankable: 15,
			pois: 2936,
			cafes: 318,
		});
	});

	test("keeps the published order with the default weights", () => {
		expect(
			publishedResult.ranked.map((row) => [row.rank, row.score, row.name]),
		).toEqual([
			[1, 78.32, "Phường Thuận Hóa"],
			[2, 75.23, "Phường Phú Xuân"],
			[3, 51.87, "Phường Vỹ Dạ"],
			[4, 36.11, "Phường An Cựu"],
			[5, 28.03, "Phường Mỹ Thượng"],
			[6, 27.93, "Phường Thủy Xuân"],
			[7, 26.74, "Phường Thanh Thủy"],
			[8, 26.17, "Phường Thuận An"],
			[9, 24.91, "Phường Hương Thủy"],
			[10, 23.98, "Xã Phú Vinh"],
			[11, 23.37, "Phường Kim Long"],
			[12, 23.31, "Xã Đan Điền"],
			[13, 23.11, "Phường Phong Quảng"],
			[14, 22.9, "Phường Phong Phú"],
			[15, 22.33, "Phường Hương Trà"],
			[16, 22.3, "Phường Phong Dinh"],
			[17, 22.27, "Xã Hưng Lộc"],
			[18, 21.34, "Phường Phong Thái"],
			[19, 21.29, "Xã A Lưới 2"],
			[20, 21.28, "Xã Chân Mây - Lăng Cô"],
			[21, 20.93, "Xã Lộc An"],
			[22, 20.6, "Phường Phú Bài"],
			[23, 20.33, "Phường Phong Điền"],
			[23, 20.33, "Xã A Lưới 3"],
			[25, 20.04, "Xã Bình Điền"],
		]);
	});

	test("measured units are densities per km² and contributions add up", () => {
		const top = publishedResult.ranked[0];
		expect(top.name).toBe("Phường Thuận Hóa");
		expect(top.values.density).toBeCloseTo(98923 / 7.57, 6);
		expect(top.values.competition).toBeCloseTo(139 / 7.57, 6);
		expect(top.counts).toEqual({
			cafes: 139,
			schools: 25,
			tourism: 37,
			support: 102,
		});
		for (const row of publishedResult.ranked) {
			const sum = row.contributions.reduce(
				(total, entry) => total + (entry.points ?? 0),
				0,
			);
			// The displayed score is that sum rounded to two decimals.
			expect(Math.abs(sum - (row.score ?? 0))).toBeLessThanOrEqual(0.005);
		}
	});

	test("the 15 unrankable wards are all unrecorded for competition", () => {
		expect([
			...new Set(publishedResult.unrankable.flatMap((row) => row.blockers)),
		]).toEqual(["zero-competition"]);
		expect(publishedResult.unrankable.map((row) => row.name)).toEqual([
			"Phường Dương Nỗ",
			"Phường Hóa Châu",
			"Phường Hương An",
			"Phường Kim Trà",
			"Xã A Lưới 1",
			"Xã A Lưới 4",
			"Xã A Lưới 5",
			"Xã Khe Tre",
			"Xã Long Quảng",
			"Xã Nam Đông",
			"Xã Phú Hồ",
			"Xã Phú Lộc",
			"Xã Phú Vang",
			"Xã Quảng Điền",
			"Xã Vinh Lộc",
		]);
		for (const row of publishedResult.unrankable) {
			expect(row.score).toBeNull();
			expect(row.rank).toBeNull();
		}
	});
});

/* ------------------------------------------------------------------- render */

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

function render(locale: Locale, data: Data = fixture()): string {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale },
			createElement(CoffeeScore, { data, onSelect: () => undefined }),
		),
	);
}

describe("HUE-22 CoffeeScore rendering", () => {
	test("the board shows the precision used for ranking", () => {
		const html = render("vi", published);
		for (const value of ["22,33", "22,27", "21,34", "21,29", "21,28"])
			expect(html).toContain(`>${value}</td>`);
	});
	test("Vietnamese copy renders the gate total, board and method", () => {
		const html = render("vi");
		expect(html).toContain("Đánh giá vị trí kinh doanh · quán cà phê");
		expect(html).toContain("Tổng trọng số: 100%");
		expect(html).toContain('data-valid="true"');
		expect(html).toContain("Phường B");
		expect(html).toContain("Chưa đủ dữ liệu để xếp hạng");
		expect(html).toContain("Chưa ghi nhận quán cà phê nào trong mẫu.");
		expect(html).toContain("không phải dự báo doanh thu");
		for (const criterion of coffeeCriteria) {
			expect(html).toContain(`id="hue-coffee-weight-${criterion.key}"`);
		}
		expect(html).toContain('role="status"');
		expect(html).toContain('aria-live="polite"');
	});

	test("English copy keeps the same numbers and accessible structure", () => {
		const html = render("en");
		expect(html).toContain("Business location score · coffee shop");
		expect(html).toContain("Weight total: 100%");
		expect(html).toContain("Not enough data to rank");
		expect(html).toContain("No café is recorded in the sample for this unit.");
		expect(html).toContain("not a forecast of revenue");
		expect(html).toContain("<caption");
		expect(html).toContain('scope="col"');
	});

	test("missing layers render an empty board without NaN or Infinity", () => {
		const data: Data = { wards: collection([ward("11111", "Phường A")]) };
		const html = render("vi", data);
		expect(html).toContain("Chưa có địa bàn nào đủ sáu tiêu chí");
		expect(html).not.toContain("NaN");
		expect(html).not.toContain("Infinity");
	});

	test("scoped stylesheet is imported by the component and prefixed", () => {
		const component = readFileSync(
			join(import.meta.dir, "../../src/features/hue/CoffeeScore.tsx"),
			"utf8",
		);
		expect(component).toContain('import "../../app/styles/hue-score.css";');
		// The gate copy ships in both locales; the module test proves the gate.
		expect(component).toContain("Chênh lệch so với 100% phải bằng 0");
		expect(component).toContain("The difference from 100% must be zero");
		const css = readFileSync(
			join(import.meta.dir, "../../src/app/styles/hue-score.css"),
			"utf8",
		);
		expect(css).toContain(".hue-score {");
		expect(css).not.toContain(".hue-panel {");
	});
});
