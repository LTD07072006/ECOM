import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildCompareAnalysis } from "../../src/features/hue/compare-analysis";
import {
	applyFloodDisruption,
	channelFinanceReadout,
	financeReadout,
} from "../../src/features/hue/compare-finance";
import compareCasesRaw from "../../src/features/hue/demo-cases/compare-cases.json";
import {
	parseDemoCaseJson,
	validateCompareDemoState,
} from "../../src/features/hue/demo-cases/schema";
import { isHueCoordinate } from "../../src/features/hue/engines/valhalla-hue";
import type { Data } from "../../src/features/hue/model";

const publicHue = (file: string) =>
	JSON.parse(
		readFileSync(join(import.meta.dir, "../../public/hue", file), "utf8"),
	) as GeoJSON.FeatureCollection;

function loadRealHueData(): Data {
	return {
		city: publicHue("city.geojson"),
		wards: publicHue("wards.geojson"),
		pois: publicHue("pois.geojson"),
		companies: publicHue("companies.geojson"),
		roads: publicHue("roads.geojson"),
	};
}

describe("Compare (/hue/compare) JSON demo cases", () => {
	test("bundle parses strictly and contains 4 unique cases without 2025 labels", () => {
		const parsed = parseDemoCaseJson(
			JSON.stringify(compareCasesRaw),
			"compare",
			validateCompareDemoState,
		);
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;
		expect(parsed.cases).toHaveLength(4);
		expect(new Set(parsed.cases.map((c) => c.id)).size).toBe(4);
		for (const item of parsed.cases) {
			expect(item.page).toBe("compare");
			expect(item.title.vi).not.toContain("2025");
			expect(item.question.vi).not.toContain("2025");
			expect(item.expectedTakeaway.vi).not.toContain("2025");
			for (const pt of item.state.scope.centers) {
				expect(isHueCoordinate(pt.lon, pt.lat)).toBe(true);
			}
		}
	});

	test("Case 1 (500 m) and Case 2 (1 km) match real GIS scores and rank reversal (< 1 pt margin)", () => {
		const data = loadRealHueData();
		const parsed = parseDemoCaseJson(
			JSON.stringify(compareCasesRaw),
			"compare",
			validateCompareDemoState,
		);
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;

		const c1 = parsed.cases[0]!;
		const a500 = buildCompareAnalysis({
			data,
			sites: c1.state.scope.centers.map((c, i) => ({
				letter: (["A", "B", "C"] as const)[i]!,
				name: ["Mọt", "Highlands", "Lam Cafè"][i]!,
				lon: c.lon,
				lat: c.lat,
			})),
			industry: c1.state.scope.industry,
			radiusKm: c1.state.scope.radiusKm,
			weights: c1.state.weights,
		});
		const scores500 = a500.sites.map(
			(s) => s.scoreResult.scoreRaw ?? s.scoreResult.score ?? 0,
		);
		expect(Math.abs(scores500[2]! - 61.84)).toBeLessThan(0.05);
		expect(Math.abs(scores500[0]! - 59.87)).toBeLessThan(0.05);
		expect(Math.abs(scores500[1]! - 53.29)).toBeLessThan(0.05);
		expect(scores500[2]!).toBeGreaterThan(scores500[0]!);
		expect(scores500[0]!).toBeGreaterThan(scores500[1]!);

		const c2 = parsed.cases[1]!;
		const a1000 = buildCompareAnalysis({
			data,
			sites: c2.state.scope.centers.map((c, i) => ({
				letter: (["A", "B", "C"] as const)[i]!,
				name: ["Mọt", "Highlands", "Lam Cafè"][i]!,
				lon: c.lon,
				lat: c.lat,
			})),
			industry: c2.state.scope.industry,
			radiusKm: c2.state.scope.radiusKm,
			weights: c2.state.weights,
		});
		const scores1000 = a1000.sites.map(
			(s) => s.scoreResult.scoreRaw ?? s.scoreResult.score ?? 0,
		);
		expect(Math.abs(scores1000[0]! - 63.16)).toBeLessThan(0.05);
		expect(Math.abs(scores1000[1]! - 62.7)).toBeLessThan(0.05);
		expect(Math.abs(scores1000[2]! - 62.5)).toBeLessThan(0.05);
		expect(Math.max(...scores1000) - Math.min(...scores1000)).toBeLessThan(1.0);
	});

	test("Case 3 finance, 30% online channel, and 30→23 flood disruption match verified figures", () => {
		const parsed = parseDemoCaseJson(
			JSON.stringify(compareCasesRaw),
			"compare",
			validateCompareDemoState,
		);
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;

		const c3 = parsed.cases[2]!;
		const finC = c3.state.finance![2]!;
		const base = financeReadout(finC);
		expect(base.breakEvenPerDay).toBe(70);
		expect(base.surplusMonth).toBe(21_000_000);

		const hybridInput = {
			channel: "hybrid" as const,
			onlineShare: 0.3,
			platformFeeRate: 0.25,
			packagingCostPerOrder: 3000,
			fitOut: finC.fitOut,
			price: finC.price,
			baseVariableCost: finC.variableCost,
			monthlyFixedCost:
				finC.rent + finC.payroll + finC.utilities + finC.operations,
			monthlyRent: finC.rent,
			openDays: finC.days,
			dailyOrders: finC.orders,
			maxOrdersPerDay: 130,
		};
		const hybrid = channelFinanceReadout(hybridInput);
		expect(Math.round(hybrid.monthlyOperatingProfit ?? 0)).toBe(10_425_000);
		expect(hybrid.breakEvenDailyOrders).toBe(83);

		const flooded = applyFloodDisruption(hybridInput, {
			disruptionDays: 7,
			orderDeltaPct: 0,
		});
		expect(flooded.monthlyRent).toBe(finC.rent);
		expect(flooded.openDays).toBe(23);
	});

	test("Case 4 flags A (Cà phê Chân Cầu) as thinSample while B (Mọt) has dense sample", () => {
		const data = loadRealHueData();
		const parsed = parseDemoCaseJson(
			JSON.stringify(compareCasesRaw),
			"compare",
			validateCompareDemoState,
		);
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;

		const c4 = parsed.cases[3]!;
		const analysis = buildCompareAnalysis({
			data,
			sites: c4.state.scope.centers.map((c, i) => ({
				letter: (["A", "B"] as const)[i]!,
				name: ["Cà phê Chân Cầu", "Mọt"][i]!,
				lon: c.lon,
				lat: c.lat,
			})),
			industry: c4.state.scope.industry,
			radiusKm: c4.state.scope.radiusKm,
			weights: c4.state.weights,
		});
		expect(analysis.sites[0]?.scoreResult.competitors).toBe(1);
		expect(analysis.sites[0]?.scoreResult.thinSample).toBe(true);
		expect(analysis.sites[1]?.scoreResult.competitors).toBe(41);
		expect(analysis.sites[1]?.scoreResult.thinSample).toBe(false);
	});

	test("parser rejects invalid JSON, wrong page, weights!=100, >3 sites, bad horizon/tab", () => {
		expect(
			parseDemoCaseJson("{bad", "compare", validateCompareDemoState).ok,
		).toBe(false);
		expect(
			parseDemoCaseJson(
				JSON.stringify({ ...compareCasesRaw, page: "atlas" }),
				"compare",
				validateCompareDemoState,
			).ok,
		).toBe(false);

		const wrap = (state: unknown) =>
			JSON.stringify({
				id: "test",
				page: "compare",
				title: { vi: "T", en: "T" },
				question: { vi: "Q", en: "Q" },
				expectedTakeaway: { vi: "E", en: "E" },
				state,
			});

		expect(
			parseDemoCaseJson(
				wrap({
					scope: { centers: [], industry: "cafe", radiusKm: 0.5 },
					weights: { demand: 50, competition: 50, access: 10 },
				}),
				"compare",
				validateCompareDemoState,
			).ok,
		).toBe(false);

		expect(
			parseDemoCaseJson(
				wrap({
					scope: {
						centers: [
							{ lon: 107.59, lat: 16.46 },
							{ lon: 107.58, lat: 16.47 },
							{ lon: 107.6, lat: 16.45 },
							{ lon: 107.57, lat: 16.46 },
						],
						industry: "cafe",
						radiusKm: 0.5,
					},
				}),
				"compare",
				validateCompareDemoState,
			).ok,
		).toBe(false);

		expect(
			parseDemoCaseJson(
				wrap({
					scope: { centers: [], industry: "cafe", radiusKm: 0.5 },
					cashFlowHorizon: 18,
				}),
				"compare",
				validateCompareDemoState,
			).ok,
		).toBe(false);

		expect(
			parseDemoCaseJson(
				wrap({
					scope: { centers: [], industry: "cafe", radiusKm: 0.5 },
					activeTab: "nope",
				}),
				"compare",
				validateCompareDemoState,
			).ok,
		).toBe(false);
	});
});
