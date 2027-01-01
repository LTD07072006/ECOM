import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import customersCasesRaw from "../../src/features/hue/demo-cases/customers-cases.json";
import {
	parseDemoCaseJson,
	validateCustomersDemoState,
} from "../../src/features/hue/demo-cases/schema";
import { isHueCoordinate } from "../../src/features/hue/engines/valhalla-hue";
import type { Data } from "../../src/features/hue/model";
import { Customers } from "../../src/features/hue/studies/Customers";
import {
	allSources,
	centerCensus,
	nearestCompetitors,
} from "../../src/features/hue/studies/customers-analysis";
import { buildMarketGapAnalysis } from "../../src/features/hue/studies/market-gaps";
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
	};
}

describe("Customers (/hue/customers) JSON demo cases", () => {
	test("bundle parses strictly and contains 4 unique cases without 2025 labels", () => {
		const parsed = parseDemoCaseJson(
			JSON.stringify(customersCasesRaw),
			"customers",
			validateCustomersDemoState,
		);
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;
		expect(parsed.cases).toHaveLength(4);
		expect(new Set(parsed.cases.map((c) => c.id)).size).toBe(4);
		for (const item of parsed.cases) {
			expect(item.page).toBe("customers");
			expect(item.title.vi).not.toContain("2025");
			expect(item.question.vi).not.toContain("2025");
			expect(item.expectedTakeaway.vi).not.toContain("2025");
			for (const pt of item.state.scope.centers) {
				expect(isHueCoordinate(pt.lon, pt.lat)).toBe(true);
			}
		}
	});

	test("all ward codes exist and verified counts match real public/hue/*.geojson", () => {
		const data = loadRealHueData();
		const wardCodes = new Set(
			(data.wards?.features ?? []).map((f) =>
				String(f.properties?.code ?? f.properties?.id ?? ""),
			),
		);
		const parsed = parseDemoCaseJson(
			JSON.stringify(customersCasesRaw),
			"customers",
			validateCustomersDemoState,
		);
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;

		for (const item of parsed.cases) {
			for (const code of item.state.scope.wards ?? []) {
				expect(wardCodes.has(code)).toBe(true);
			}
		}

		// Case 1: Centre A (Thuận Hóa) 500 m café census + nearest 5
		const c1 = parsed.cases[0]!;
		const cen1A = centerCensus(
			data,
			c1.state.scope.industry,
			c1.state.scope.centers[0]!,
			c1.state.scope.radiusKm,
			allSources,
		);
		expect(cen1A.counts.industry).toBe(41);
		expect(cen1A.total).toBe(152);
		const near1A = nearestCompetitors({
			data,
			industry: c1.state.scope.industry,
			center: c1.state.scope.centers[0]!,
			radiusKm: c1.state.scope.radiusKm,
			limit: 5,
		});
		expect(near1A.items.length).toBe(5);
		expect(near1A.items[0]?.name).toBe("Hanok Cafe");

		// Case 2: Restaurant F06 high-demand-low-competition = 4 wards
		const restGaps = buildMarketGapAnalysis({ data, industry: "restaurant" });
		const restOpp = restGaps.wards.filter(
			(r) => r.group === "high-demand-low-competition",
		);
		expect(restOpp.length).toBe(4);

		// Case 3: Hotel 1 km around Centre A = 101 hotels + 46 other lodging
		const c3 = parsed.cases[2]!;
		const cen3A = centerCensus(
			data,
			c3.state.scope.industry,
			c3.state.scope.centers[0]!,
			c3.state.scope.radiusKm,
			allSources,
		);
		expect(cen3A.counts.industry).toBe(101);
		expect(cen3A.counts.lodging).toBe(46);

		// Case 4: Café F06 needs-verification = 28 wards
		const cafeGaps = buildMarketGapAnalysis({ data, industry: "cafe" });
		const cafeVerify = cafeGaps.wards.filter(
			(r) => r.group === "needs-verification",
		);
		expect(cafeVerify.length).toBe(28);
	});

	test("parser rejects invalid JSON, wrong page, out-of-Huế coordinates, >2 centres, bad costing/gapGroup", () => {
		expect(
			parseDemoCaseJson("{bad", "customers", validateCustomersDemoState).ok,
		).toBe(false);
		expect(
			parseDemoCaseJson(
				JSON.stringify({ ...customersCasesRaw, page: "atlas" }),
				"customers",
				validateCustomersDemoState,
			).ok,
		).toBe(false);

		const wrap = (state: unknown) =>
			JSON.stringify({
				id: "test",
				page: "customers",
				title: { vi: "T", en: "T" },
				question: { vi: "Q", en: "Q" },
				expectedTakeaway: { vi: "E", en: "E" },
				state,
			});

		expect(
			parseDemoCaseJson(
				wrap({
					scope: {
						centers: [{ lon: 105.8, lat: 21.0 }],
						industry: "cafe",
						radiusKm: 1,
					},
				}),
				"customers",
				validateCustomersDemoState,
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
						],
						industry: "cafe",
						radiusKm: 1,
					},
				}),
				"customers",
				validateCustomersDemoState,
			).ok,
		).toBe(false);

		expect(
			parseDemoCaseJson(
				wrap({
					scope: { centers: [], industry: "cafe", radiusKm: 1 },
					costing: "rocket",
				}),
				"customers",
				validateCustomersDemoState,
			).ok,
		).toBe(false);

		expect(
			parseDemoCaseJson(
				wrap({
					scope: { centers: [], industry: "cafe", radiusKm: 1 },
					gapGroupFilter: "not-a-group",
				}),
				"customers",
				validateCustomersDemoState,
			).ok,
		).toBe(false);
	});

	test("Customers SSR renders compact Kịch bản button closed by default", () => {
		const data = loadRealHueData();
		const html = renderToStaticMarkup(
			createElement(
				LocaleProvider,
				{ locale: "vi" } as never,
				createElement(Customers, {
					locale: "vi",
					onlineBasemap: false,
					data,
					scope: { wards: [], centers: [], industry: "cafe", radiusKm: 0.5 },
					update: () => {},
					loadRoads: () => {},
				}),
			),
		);
		for (const label of ["Nên mở gì?", "Đối thủ", "Du lịch", "Khảo sát"]) {
			expect(html).toContain(`>${label}</button>`);
		}
		expect(html.match(/role="tabpanel"/g)?.length).toBe(4);
		expect(html.match(/role="tabpanel"[^>]*hidden/g)?.length).toBe(3);
		expect(html).toContain('data-demo-page="customers"');
		expect(html).toContain('class="hue-demo-bar-trigger"');
		expect(html).toContain('aria-expanded="false"');
		expect(html).toContain(">Kịch bản<");
		expect(html).not.toContain('role="dialog"');
	});
});
