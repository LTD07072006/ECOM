import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { matchesIndustry } from "../../src/features/hue/competition";
import hueCasesRaw from "../../src/features/hue/demo-cases/hue-cases.json";
import {
	parseDemoCaseJson,
	validateHueMapDemoState,
} from "../../src/features/hue/demo-cases/schema";
import type { Data } from "../../src/features/hue/model";
import {
	coordinatesOf,
	distanceKm,
	namedMapPoints,
} from "../../src/features/hue/points";
import { scoreSites } from "../../src/features/hue/site-score";
import { roadsForDisplay } from "../../src/features/hue/workspace-search";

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

describe("Hue Map (/hue) JSON demo cases", () => {
	test("bundle parses strictly and contains 4 unique cases without 2025 labels", () => {
		const parsed = parseDemoCaseJson(
			JSON.stringify(hueCasesRaw),
			"hue",
			validateHueMapDemoState,
		);
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;
		expect(parsed.cases).toHaveLength(4);
		expect(new Set(parsed.cases.map((c) => c.id)).size).toBe(4);
		for (const item of parsed.cases) {
			expect(item.page).toBe("hue");
			expect(item.title.vi).not.toContain("2025");
			expect(item.question.vi).not.toContain("2025");
			expect(item.expectedTakeaway.vi).not.toContain("2025");
		}
	});

	test("all ward codes, selection IDs, and cafe/alley counts match real public/hue/*.geojson", () => {
		const data = loadRealHueData();
		const wardCodes = new Set(
			(data.wards?.features ?? []).map((f) =>
				String(f.properties?.code ?? f.properties?.id ?? ""),
			),
		);
		const parsed = parseDemoCaseJson(
			JSON.stringify(hueCasesRaw),
			"hue",
			validateHueMapDemoState,
		);
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;

		for (const item of parsed.cases) {
			for (const code of item.state.ward?.codes ?? []) {
				expect(wardCodes.has(code)).toBe(true);
			}
			for (const code of item.state.compare ?? []) {
				expect(wardCodes.has(code)).toBe(true);
			}
			if (item.state.selection) {
				const { dataset, id } = item.state.selection;
				const col = data[dataset];
				expect(col).toBeDefined();
				const found = col?.features.some((f) =>
					dataset === "wards"
						? String(f.properties?.code ?? f.properties?.id ?? "") === id
						: String(f.properties?.id ?? "") === id,
				);
				expect(found).toBe(true);
			}
		}

		const cafes = (data.pois?.features ?? []).filter((f) =>
			matchesIndustry(f, "cafe"),
		);
		const namedCafes = (namedMapPoints(data).pois?.features ?? []).filter((f) =>
			matchesIndustry(f, "cafe"),
		);
		expect(cafes.length).toBe(318);
		expect(namedCafes.length).toBe(235);

		const namedAlleys = roadsForDisplay(data, true).features;
		expect(namedAlleys.length).toBe(259);
	});

	test("Case 2 (Mọt vs Highlands 1 km café counts) and Case 4 (3-pin ranking) match real calculations", () => {
		const data = loadRealHueData();
		const mot = { lon: 107.5983449, lat: 16.4695754 };
		const highlands = { lon: 107.6041147, lat: 16.4607933 };
		const mrRado = { lon: 107.6100545, lat: 16.4682071 };

		const countCafesInKm = (center: { lon: number; lat: number }) =>
			(data.pois?.features ?? []).filter((f) => {
				if (!matchesIndustry(f, "cafe")) return false;
				const pt = coordinatesOf(f);
				return pt !== null && distanceKm(center, pt) <= 1;
			}).length;

		expect(countCafesInKm(mot)).toBe(81);
		expect(countCafesInKm(highlands)).toBe(27);

		const scored = scoreSites(
			data,
			[
				{ name: "Mọt", ...mot },
				{ name: "Highlands Coffee", ...highlands },
				{ name: "Mr. Rado", ...mrRado },
			],
			"food",
			1,
		);
		const ranked = [...scored].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
		expect(ranked.length).toBe(3);
		expect(ranked[0]?.pin.name).toBe("Highlands Coffee");
		expect(ranked[1]?.pin.name).toBe("Mọt");
		expect(ranked[2]?.pin.name).toBe("Mr. Rado");
	});

	test("parser rejects invalid JSON, wrong page, bad workMode/poiMode/sectionFilter, >2 centers, >3 pins", () => {
		expect(parseDemoCaseJson("{bad", "hue", validateHueMapDemoState).ok).toBe(
			false,
		);
		expect(
			parseDemoCaseJson(
				JSON.stringify({ ...hueCasesRaw, page: "atlas" }),
				"hue",
				validateHueMapDemoState,
			).ok,
		).toBe(false);

		const wrap = (state: unknown) =>
			JSON.stringify({
				id: "test",
				page: "hue",
				title: { vi: "T", en: "T" },
				question: { vi: "Q", en: "Q" },
				expectedTakeaway: { vi: "E", en: "E" },
				state,
			});

		expect(
			parseDemoCaseJson(
				wrap({ workMode: "invalid" }),
				"hue",
				validateHueMapDemoState,
			).ok,
		).toBe(false);
		expect(
			parseDemoCaseJson(
				wrap({ poiMode: "invalid" }),
				"hue",
				validateHueMapDemoState,
			).ok,
		).toBe(false);
		expect(
			parseDemoCaseJson(
				wrap({ sectionFilter: "nope" }),
				"hue",
				validateHueMapDemoState,
			).ok,
		).toBe(false);
		expect(
			parseDemoCaseJson(
				wrap({
					surveyCenters: [
						{ lon: 107.5, lat: 16.4 },
						{ lon: 107.6, lat: 16.4 },
						{ lon: 107.7, lat: 16.4 },
					],
				}),
				"hue",
				validateHueMapDemoState,
			).ok,
		).toBe(false);
		expect(
			parseDemoCaseJson(
				wrap({
					sites: {
						pins: [
							{ name: "A", lon: 107.5, lat: 16.4 },
							{ name: "B", lon: 107.6, lat: 16.4 },
							{ name: "C", lon: 107.7, lat: 16.4 },
							{ name: "D", lon: 107.8, lat: 16.4 },
						],
					},
				}),
				"hue",
				validateHueMapDemoState,
			).ok,
		).toBe(false);
	});
});
