import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { Data } from "../../src/features/hue/model";
import { filterPoints, initialPoints } from "../../src/features/hue/points";
import { defaultShareState } from "../../src/features/hue/share-state";
import {
	initialWards,
	wardScopeCsv,
	wardView,
} from "../../src/features/hue/wards";
import {
	wemapDataCollection,
	wemapFindFeature,
} from "../../src/features/hue/wemap-map";
import {
	datasetOrder,
	wardDetail,
} from "../../src/features/hue/workspace-data";
import {
	buildHueIndex,
	roadsForDisplay,
	searchHue,
} from "../../src/features/hue/workspace-search";

const raw: Data = Object.fromEntries(
	datasetOrder.map((key) => [
		key,
		JSON.parse(
			readFileSync(
				new URL(`../../public/hue/${key}.geojson`, import.meta.url),
				"utf8",
			),
		),
	]),
);
const visible = defaultShareState().visible;
const sample = filterPoints(raw, initialPoints);

describe("Huế: map, search, detail and export on the 03/12/2026 snapshot", () => {
	test("every displayed reference company and café has a searchable, resolvable source ID", () => {
		const index = buildHueIndex(sample, visible);
		const companies = searchHue(index, "cong ty");
		expect(companies.total).toBe(71);
		const allSites = Array.from(
			{ length: searchHue(index, "", { scope: "companies" }).pages },
			(_, i) => searchHue(index, "", { scope: "companies", page: i + 1 }).rows,
		).flat();
		expect(allSites).toHaveLength(1009);
		const dongBa = searchHue(index, "dong ba");
		expect([...new Set(dongBa.groups.map((g) => g.role))]).toEqual([
			"pois",
			"roads",
			"companies",
		]);
		for (const query of ["dong ba", "xuan", "hue"]) {
			const r = searchHue(index, query);
			const scores = r.rows.map((row) => row.score);
			expect(scores).toEqual([...scores].sort((a, b) => a - b));
			expect(r.groups.flatMap((g) => g.rows)).toEqual(r.rows);
		}
		expect(dongBa.groups.flatMap((g) => g.rows)).toEqual(dongBa.rows);
		expect(searchHue(index, "company").rows).toEqual(companies.rows);
		for (const query of ["ca phe", "coffee", "cafe"]) {
			const first = searchHue(index, query);
			expect(first.rows).toHaveLength(30);
			const rows = Array.from(
				{ length: first.pages },
				(_, i) => searchHue(index, query, { page: i + 1 }).rows,
			).flat();
			const cafes = rows.filter((row) => row.entry.kind === "cafe");
			expect(cafes).toHaveLength(318);
			expect(cafes.filter((row) => !row.entry.name)).toHaveLength(83);
			for (const { entry } of [...allSites, ...cafes])
				expect(
					wemapFindFeature(sample, entry.dataset, entry.feature.properties?.id),
				).toBe(entry.feature);
		}
		const results = searchHue(index, "phu xuan").rows;
		expect(
			results.slice(0, 3).map((r) => [r.entry.role, r.entry.segments]),
		).toEqual([
			["wards", 0],
			["roads", 3],
			["pois", 0],
		]);
		expect(roadsForDisplay(sample, true).features).toHaveLength(259);
	});
	test("a two-ward café filter reconciles marker inputs, source IDs, cards, class totals and CSV", () => {
		const data = filterPoints(raw, { ...initialPoints, kinds: ["cafe"] });
		const view = wardView(data, {
			...initialWards,
			metric: "pois",
			codes: ["19753", "19789"],
			isolate: true,
		});
		const points = wemapDataCollection(view.data, "pois").features;
		expect(points).toHaveLength(219);
		expect(new Set(points.map((f) => f.properties?.id)).size).toBe(219);
		const [header, ...csv] = wardScopeCsv(view, "vi").split("\n");
		expect(header).toContain("Kỳ dữ liệu");
		expect(csv).toHaveLength(2);
		for (const feature of view.data.wards?.features ?? []) {
			const card = wardDetail(feature, view.data);
			const count = points.filter(
				(f) => f.properties?.ward === card.code,
			).length;
			expect(card.pois).toBe(count);
			expect(count).toBe(card.code === "19753" ? 80 : 139);
			expect(view.records.find((r) => r.code === card.code)?.pois).toBe(count);
			const row = csv.find((s) => s.startsWith(`"${card.code}"`));
			expect(Number(row?.split(",")[6])).toBe(count);
			expect(row).toContain("03/12/2026");
		}
	});
});
