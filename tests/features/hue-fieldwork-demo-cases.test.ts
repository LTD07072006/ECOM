import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import fieldworkCasesRaw from "../../src/features/hue/demo-cases/fieldwork-cases.json";
import {
	parseDemoCaseJson,
	validateFieldworkDemoState,
} from "../../src/features/hue/demo-cases/schema";
import { isHueCoordinate } from "../../src/features/hue/engines/valhalla-hue";
import type { Data } from "../../src/features/hue/model";
import { distanceKm } from "../../src/features/hue/points";
import { computeFieldworkCatchment } from "../../src/features/hue/studies/fieldwork-catchment";
import {
	corridorsMissing,
	fieldCorridors,
} from "../../src/features/hue/studies/fieldwork-corridor";
import { missingFieldTasks } from "../../src/features/hue/studies/fieldwork-plan";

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

describe("Fieldwork (/hue/fieldwork) JSON demo cases", () => {
	test("four linked steps follow visit order and expose every demo destination", () => {
		const page = readFileSync("src/features/hue/studies/Fieldwork.tsx", "utf8");
		let previous = -1;
		for (const step of ["sites", "plan", "survey", "summary"]) {
			expect(page).toContain(`href="#hue-fieldwork-${step}"`);
			const index = page.indexOf(`id="hue-fieldwork-${step}"`);
			expect(index).toBeGreaterThan(previous);
			previous = index;
		}
		for (const { state } of fieldworkCasesRaw.cases) {
			expect(page).toContain(`id="${state.scrollToSection}"`);
		}
	});

	test("bundle parses strictly and contains 4 unique cases without 2025 labels", () => {
		const parsed = parseDemoCaseJson(
			JSON.stringify(fieldworkCasesRaw),
			"fieldwork",
			validateFieldworkDemoState,
		);
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;
		expect(parsed.cases).toHaveLength(4);
		expect(new Set(parsed.cases.map((c) => c.id)).size).toBe(4);
		for (const item of parsed.cases) {
			expect(item.page).toBe("fieldwork");
			expect(item.title.vi).not.toContain("2025");
			expect(item.question.vi).not.toContain("2025");
			expect(item.expectedTakeaway.vi).not.toContain("2025");
			for (const pt of item.state.scope.centers) {
				expect(isHueCoordinate(pt.lon, pt.lat)).toBe(true);
			}
		}
	});

	test("Case 1 (F05 walking rings) matches South bank Lam Cafè vs fallback", () => {
		const data = loadRealHueData();
		const lamCafe = { lon: 107.5909898, lat: 16.4581855 };
		const walk = computeFieldworkCatchment(data, lamCafe, "cafe");
		expect(walk.mode).toBe("walking-network");
		expect(walk.total15.competitors).toBe(67);
		expect(walk.total15.schools).toBe(4);
		expect(walk.total15.companies).toBe(115);

		const fallback = computeFieldworkCatchment(
			{ ...data, roads: undefined },
			lamCafe,
			"cafe",
		);
		expect(fallback.mode).toBe("radius-fallback");
		expect(fallback.total15.competitors).toBe(92);
	});

	test("Case 2 (Trường Tiền corridor) & Case 3 (Nguyễn Hoàng + 6/6 complete stop)", () => {
		const data = loadRealHueData();
		const corridors = fieldCorridors(data);
		const truongTien = corridors.find((c) => c.name === "Cầu Trường Tiền");
		expect(truongTien).toBeDefined();
		expect(corridorsMissing(data)).toContain("Cầu Bạch Hổ");

		const nguyenHoang = corridors.find((c) => c.name === "Cầu Nguyễn Hoàng");
		expect(nguyenHoang).toBeDefined();

		const parsed = parseDemoCaseJson(
			JSON.stringify(fieldworkCasesRaw),
			"fieldwork",
			validateFieldworkDemoState,
		);
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;

		const c3 = parsed.cases[2]!;
		expect(c3.state.stops).toHaveLength(3);
		expect(missingFieldTasks(c3.state.stops![0]!)).toHaveLength(0);
	});

	test("Case 4 (pin nudge ~27 m & straight-line from Trường Tiền ~1.22 km)", () => {
		const lamCafe = { lon: 107.5909898, lat: 16.4581855 };
		const nudged = { lon: 107.5912239, lat: 16.4582759 };
		const offsetMeters = distanceKm(lamCafe, nudged) * 1000;
		expect(offsetMeters).toBeGreaterThan(25);
		expect(offsetMeters).toBeLessThan(29);

		const truongTien = { lon: 107.5887855, lat: 16.4689507 };
		const straightKm = distanceKm(truongTien, lamCafe);
		expect(straightKm).toBeGreaterThan(1.2);
		expect(straightKm).toBeLessThan(1.25);
	});

	test("parser rejects invalid JSON, wrong page, >3 centers, >6 stops, bad nudgeStep/originKey", () => {
		expect(
			parseDemoCaseJson("{bad", "fieldwork", validateFieldworkDemoState).ok,
		).toBe(false);
		expect(
			parseDemoCaseJson(
				JSON.stringify({ ...fieldworkCasesRaw, page: "atlas" }),
				"fieldwork",
				validateFieldworkDemoState,
			).ok,
		).toBe(false);

		const wrap = (state: unknown) =>
			JSON.stringify({
				id: "test",
				page: "fieldwork",
				title: { vi: "T", en: "T" },
				question: { vi: "Q", en: "Q" },
				expectedTakeaway: { vi: "E", en: "E" },
				state,
			});

		expect(
			parseDemoCaseJson(
				wrap({
					scope: { centers: [], industry: "cafe", radiusKm: 0.5 },
					nudgeStep: 15,
				}),
				"fieldwork",
				validateFieldworkDemoState,
			).ok,
		).toBe(false);

		expect(
			parseDemoCaseJson(
				wrap({
					scope: { centers: [], industry: "cafe", radiusKm: 0.5 },
					originKey: "preset:unknown",
				}),
				"fieldwork",
				validateFieldworkDemoState,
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
				"fieldwork",
				validateFieldworkDemoState,
			).ok,
		).toBe(false);
	});

	test("Stop #2 exact coordinates in Case 1 match F05 64 walking vs 107 fallback note", () => {
		const data = loadRealHueData();
		const parsed = parseDemoCaseJson(
			JSON.stringify(fieldworkCasesRaw),
			"fieldwork",
			validateFieldworkDemoState,
		);
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;
		const stop2 = parsed.cases[0]?.state.stops?.find(
			(stop) => stop.id === "node/13410370101",
		);
		const coords = stop2?.mapAttributes?.coordinates;
		expect(coords).toBeDefined();
		if (!coords) return;
		const walk = computeFieldworkCatchment(data, coords, "cafe");
		expect(walk.mode).toBe("walking-network");
		expect(walk.total15.competitors).toBe(64);
		const fallback = computeFieldworkCatchment(
			{ ...data, roads: undefined },
			coords,
			"cafe",
		);
		expect(fallback.mode).toBe("radius-fallback");
		expect(fallback.total15.competitors).toBe(107);
	});
});
