import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import atlasCasesRaw from "../../src/features/hue/demo-cases/atlas-cases.json";
import { DemoCaseBar } from "../../src/features/hue/demo-cases/DemoCaseBar";
import {
	type HueDemoPageId,
	parseDemoCaseJson,
	validateAtlasDemoState,
	validateGenericDemoState,
} from "../../src/features/hue/demo-cases/schema";
import type { Data } from "../../src/features/hue/model";
import { Atlas } from "../../src/features/hue/studies/Atlas";
import {
	applyExclusions,
	atlasGroupCoverage,
	atlasRows,
	noExclusions,
} from "../../src/features/hue/studies/atlas-data";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const publicHue = (file: string) =>
	JSON.parse(
		readFileSync(join(import.meta.dir, "../../public/hue", file), "utf8"),
	) as GeoJSON.FeatureCollection;

function loadRealHueData(): Data {
	return {
		wards: publicHue("wards.geojson"),
		pois: publicHue("pois.geojson"),
		companies: publicHue("companies.geojson"),
		roads: publicHue("roads.geojson"),
	};
}

describe("Atlas JSON demo cases", () => {
	test("bundle parses strictly and contains 4 unique Atlas cases", () => {
		const parsed = parseDemoCaseJson(
			JSON.stringify(atlasCasesRaw),
			"atlas",
			validateAtlasDemoState,
		);
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;
		expect(parsed.cases).toHaveLength(4);
		const ids = new Set(parsed.cases.map((item) => item.id));
		expect(ids.size).toBe(4);
		for (const item of parsed.cases) {
			expect(item.page).toBe("atlas");
			expect(item.title.vi.length).toBeGreaterThan(0);
			expect(item.title.en.length).toBeGreaterThan(0);
			expect(item.title.vi).not.toContain("2025");
			expect(item.question.vi).not.toContain("2025");
			expect(item.expectedTakeaway.vi).not.toContain("2025");
		}
	});

	test("all referenced ward codes exist in real public/hue/wards.geojson", () => {
		const data = loadRealHueData();
		const rows = atlasRows(data);
		const known = new Set(rows.map((row) => row.code));
		const parsed = parseDemoCaseJson(
			JSON.stringify(atlasCasesRaw),
			"atlas",
			validateAtlasDemoState,
		);
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;

		for (const demoCase of parsed.cases) {
			for (const code of demoCase.state.scope?.wards ?? []) {
				expect(known.has(code)).toBe(true);
			}
			if (demoCase.state.picked) {
				expect(known.has(demoCase.state.picked)).toBe(true);
			}
			for (const entry of demoCase.state.shortlist ?? []) {
				expect(known.has(entry.code)).toBe(true);
				expect(entry.reason.trim().length).toBeGreaterThan(0);
			}
		}
	});

	test("inner-city screening case keeps exactly 6 wards and excludes 34 units", () => {
		const data = loadRealHueData();
		const rows = atlasRows(data);
		const parsed = parseDemoCaseJson(
			JSON.stringify(atlasCasesRaw),
			"atlas",
			validateAtlasDemoState,
		);
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;

		const screenCase = parsed.cases.find(
			(item) => item.id === "atlas-inner-city-fb-screen",
		);
		expect(screenCase).toBeDefined();
		if (!screenCase) return;

		const { kept, excluded } = applyExclusions(
			rows,
			screenCase.state.rules ?? noExclusions,
			screenCase.state.metric,
		);
		expect(kept).toHaveLength(6);
		expect(excluded).toHaveLength(34);
		expect(kept.map((row) => row.code).sort()).toEqual([
			"19753",
			"19777",
			"19789",
			"19813",
			"19815",
			"19900",
		]);
	});

	test("coverage gap audit case matches Long Quảng (0 POI) and A Lưới 4 (10 missing groups)", () => {
		const data = loadRealHueData();
		const rows = atlasRows(data);
		const longQuang = rows.find((row) => row.code === "20182");
		const aLuoi4 = rows.find((row) => row.code === "20101");
		expect(longQuang?.gaps?.length).toBe(13);
		expect(longQuang?.pois).toBe(0);
		expect(aLuoi4?.gaps?.length).toBe(10);
		expect(aLuoi4?.pois).toBe(6);
		const coverage = atlasGroupCoverage(rows);
		expect(coverage).not.toBeNull();
		expect(coverage?.length).toBe(13);
	});

	test("parser rejects invalid JSON, wrong page, bad metric, and >3 scope wards", () => {
		expect(
			parseDemoCaseJson("{broken", "atlas", validateAtlasDemoState).ok,
		).toBe(false);
		expect(
			parseDemoCaseJson(
				JSON.stringify({ ...atlasCasesRaw, page: "compare" }),
				"atlas",
				validateAtlasDemoState,
			).ok,
		).toBe(false);
		expect(
			parseDemoCaseJson(
				JSON.stringify({
					id: "bad-metric",
					page: "atlas",
					title: { vi: "A", en: "A" },
					question: { vi: "Q", en: "Q" },
					expectedTakeaway: { vi: "T", en: "T" },
					state: { metric: "notARealMetric" },
				}),
				"atlas",
				validateAtlasDemoState,
			).ok,
		).toBe(false);
		expect(
			parseDemoCaseJson(
				JSON.stringify({
					id: "too-many-wards",
					page: "atlas",
					title: { vi: "A", en: "A" },
					question: { vi: "Q", en: "Q" },
					expectedTakeaway: { vi: "T", en: "T" },
					state: {
						metric: "density",
						scope: { wards: ["19789", "19753", "19815", "19777"] },
					},
				}),
				"atlas",
				validateAtlasDemoState,
			).ok,
		).toBe(false);
	});

	test("Atlas SSR renders compact Kịch bản button closed by default before KPIs", () => {
		const data: Data = {
			wards: publicHue("wards.geojson"),
			pois: publicHue("pois.geojson"),
			companies: publicHue("companies.geojson"),
		};
		const html = renderToStaticMarkup(
			createElement(
				LocaleProvider,
				{ locale: "vi" } as never,
				createElement(Atlas, {
					locale: "vi",
					onlineBasemap: false,
					data,
					scope: { wards: [], centers: [], industry: "cafe", radiusKm: 0.5 },
					update: () => {},
					loadRoads: () => {},
				}),
			),
		);
		const barIndex = html.indexOf('class="hue-demo-bar"');
		const kpiIndex = html.indexOf('class="hue-atlas-kpis"');
		expect(barIndex).toBeGreaterThan(-1);
		expect(kpiIndex).toBeGreaterThan(barIndex);
		expect(html).toContain('class="hue-demo-bar-trigger"');
		expect(html).toContain('aria-expanded="false"');
		expect(html).toContain(">Kịch bản<");
		expect(html).not.toContain("Nạp case mẫu");
		expect(html).not.toContain("4 kịch bản JSON");
		expect(html).not.toContain('role="dialog"');
	});

	test("DemoCaseBar renders compact Kịch bản trigger for all 5 pages", () => {
		const pages: HueDemoPageId[] = [
			"hue",
			"atlas",
			"customers",
			"compare",
			"fieldwork",
		];
		for (const page of pages) {
			const html = renderToStaticMarkup(
				createElement(DemoCaseBar<Record<string, unknown>>, {
					locale: "vi",
					page,
					cases: [],
					validateState: validateGenericDemoState,
					onApplyCase: () => {},
					getCurrentState: () => ({}),
					onReset: () => {},
				}),
			);
			expect(html).toContain(`data-demo-page="${page}"`);
			expect(html).toContain('class="hue-demo-bar-trigger"');
			expect(html).toContain('aria-expanded="false"');
			expect(html).toContain(">Kịch bản<");
			expect(html).not.toContain('role="dialog"');
		}
	});

	test("atlasRows excludes review rows so Atlas matches /hue sample company counts (772)", () => {
		const rows = atlasRows(loadRealHueData());
		const byCode = new Map(rows.map((row) => [row.code, row.companies]));
		expect(byCode.get("19789")).toBe(189);
		expect(byCode.get("19753")).toBe(121);
		expect(byCode.get("19815")).toBe(110);
		expect(byCode.get("19777")).toBe(99);
		const total = rows.reduce((sum, row) => sum + (row.companies ?? 0), 0);
		expect(total).toBe(772);
	});
});
