import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildCompareAnalysis } from "../../src/features/hue/compare-analysis";
import {
	applyFloodDisruption,
	channelFinanceReadout,
	financeReadout,
} from "../../src/features/hue/compare-finance";
import masterCaseRaw from "../../src/features/hue/demo-cases/master-hue-cafe-market-research.json";
import {
	type HueDemoPageId,
	masterCaseToPageCase,
	parseMasterDemoCaseJson,
} from "../../src/features/hue/demo-cases/schema";
import type { Data } from "../../src/features/hue/model";
import {
	allSources,
	centerCensus,
} from "../../src/features/hue/studies/customers-analysis";
import { computeFieldworkCatchment } from "../../src/features/hue/studies/fieldwork-catchment";
import { fieldCorridors } from "../../src/features/hue/studies/fieldwork-corridor";
import { missingFieldTasks } from "../../src/features/hue/studies/fieldwork-plan";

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

describe("System-wide Master Demo Case (page: 'all')", () => {
	test("parses strictly, contains all 5 pages, zero 2025 labels, and converts to per-page cases", () => {
		const raw = JSON.stringify(masterCaseRaw);
		expect(raw).not.toContain("2025");

		const parsed = parseMasterDemoCaseJson(raw);
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;

		const { master } = parsed;
		expect(master.page).toBe("all");
		expect(master.schemaVersion).toBe(1);

		const pages: HueDemoPageId[] = [
			"hue",
			"atlas",
			"customers",
			"compare",
			"fieldwork",
		];
		for (const page of pages) {
			const slice = masterCaseToPageCase(master, page);
			expect(slice.id).toBe(master.id);
			expect(slice.page).toBe(page);
			expect(slice.question.vi.length).toBeGreaterThan(0);
			expect(slice.expectedTakeaway.vi.length).toBeGreaterThan(0);
		}
	});

	test("all 5 slices match real public/hue/*.geojson calculations", () => {
		const data = loadRealHueData();
		const parsed = parseMasterDemoCaseJson(JSON.stringify(masterCaseRaw));
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;
		const { master } = parsed;

		const wardCodes = new Set(
			(data.wards?.features ?? []).map((f) =>
				String(f.properties?.code ?? f.properties?.id ?? ""),
			),
		);
		for (const code of master.pages.atlas.scope?.wards ?? []) {
			expect(wardCodes.has(code)).toBe(true);
		}
		for (const code of master.pages.hue.compare ?? []) {
			expect(wardCodes.has(code)).toBe(true);
		}

		// Customers A (Thuận Hóa 500 m)
		const cust = master.pages.customers;
		const cenA = centerCensus(
			data,
			cust.scope.industry,
			cust.scope.centers[0]!,
			cust.scope.radiusKm,
			allSources,
		);
		expect(cenA.counts.industry).toBe(41);
		expect(cenA.total).toBe(152);

		// Compare 500 m GIS 40/35/25: C 61.84 > A 59.87 > B 53.29
		const cmp = master.pages.compare;
		const analysis = buildCompareAnalysis({
			data,
			sites: cmp.scope.centers.map((c, i) => ({
				letter: (["A", "B", "C"] as const)[i]!,
				name: ["Mọt", "Highlands", "Lam Cafè"][i]!,
				lon: c.lon,
				lat: c.lat,
			})),
			industry: cmp.scope.industry,
			radiusKm: cmp.scope.radiusKm,
			weights: cmp.weights,
		});
		const scores = analysis.sites.map(
			(s) => s.scoreResult.scoreRaw ?? s.scoreResult.score ?? 0,
		);
		expect(Math.abs(scores[2]! - 61.84)).toBeLessThan(0.05);
		expect(Math.abs(scores[0]! - 59.87)).toBeLessThan(0.05);
		expect(Math.abs(scores[1]! - 53.29)).toBeLessThan(0.05);

		// Compare finance (C) + 30% online + 7 flood days
		const finC = cmp.finance![2]!;
		expect(financeReadout(finC).breakEvenPerDay).toBe(70);
		expect(financeReadout(finC).surplusMonth).toBe(21_000_000);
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
		expect(
			Math.round(
				channelFinanceReadout(hybridInput).monthlyOperatingProfit ?? 0,
			),
		).toBe(10_425_000);
		const flooded = applyFloodDisruption(hybridInput, {
			disruptionDays: 7,
			orderDeltaPct: 0,
		});
		expect(flooded.openDays).toBe(23);
		expect(flooded.monthlyRent).toBe(finC.rent);

		// Fieldwork F05 Lam Cafè + Trường Tiền corridor + complete stop 1
		const fw = master.pages.fieldwork;
		const walk = computeFieldworkCatchment(
			data,
			fw.activeAnchor!.coordinates,
			fw.scope.industry,
		);
		expect(walk.total15.competitors).toBe(67);
		expect(walk.total15.schools).toBe(4);
		expect(walk.total15.companies).toBe(115);
		expect(fieldCorridors(data).some((c) => c.name === "Cầu Trường Tiền")).toBe(
			true,
		);
		expect(missingFieldTasks(fw.stops![0]!)).toHaveLength(0);
	});

	test("rejects invalid JSON, wrong page, wrong schemaVersion, or missing page", () => {
		expect(parseMasterDemoCaseJson("{bad").ok).toBe(false);
		expect(
			parseMasterDemoCaseJson(
				JSON.stringify({ ...masterCaseRaw, page: "atlas" }),
			).ok,
		).toBe(false);
		expect(
			parseMasterDemoCaseJson(
				JSON.stringify({ ...masterCaseRaw, schemaVersion: 2 }),
			).ok,
		).toBe(false);
		const missingCompare = {
			...masterCaseRaw,
			pages: { ...masterCaseRaw.pages },
		} as Record<string, unknown>;
		delete (missingCompare.pages as Record<string, unknown>).compare;
		expect(parseMasterDemoCaseJson(JSON.stringify(missingCompare)).ok).toBe(
			false,
		);
	});
});
