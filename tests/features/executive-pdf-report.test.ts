import { describe, expect, test } from "bun:test";
import { buildStpStrategyFallback } from "../../src/features/decision/ExecutivePdfReport";
import type { ProvinceWhitespaceRow } from "../../src/features/decision/market-whitespace";

const sampleRows: ProvinceWhitespaceRow[] = [
	{
		id: "p-bn",
		code: "27",
		name: "Bắc Ninh",
		demandScore: 78,
		competitionDensity: 41,
		whitespaceScore: 71,
		tier: "blue_ocean",
		onlinePenetrationPct: 64.5,
		fulfillmentDensity: 5.8,
		deliverySlaHours: 18,
		slaTier: "24h",
		popDensity: 1850,
		retailPerCapita: 86.8,
		grdpPc: 158,
		grdpGrowth: 10.5,
		retailPilotCount: 0,
		verifiedActorCount: 0,
		rationaleVi: "Khoảng trống vàng",
		rationaleEn: "Blue ocean",
	},
	{
		id: "p-dn",
		code: "48",
		name: "Đà Nẵng",
		demandScore: 74,
		competitionDensity: 59,
		whitespaceScore: 62,
		tier: "contested_core",
		onlinePenetrationPct: 71.2,
		fulfillmentDensity: 9.4,
		deliverySlaHours: 16,
		slaTier: "24h",
		popDensity: 1020,
		retailPerCapita: 91.2,
		grdpPc: 121,
		grdpGrowth: 8.2,
		retailPilotCount: 0,
		verifiedActorCount: 1,
		rationaleVi: "Thị trường lõi",
		rationaleEn: "Contested core",
	},
];

describe("ExecutivePdfReport STP helper", () => {
	test("builds grounded Vietnamese & English STP strategies and fallback checklist", () => {
		const vi = buildStpStrategyFallback(sampleRows, "retail", "Gen Z", "vi");
		expect(vi.segmentation).toContain("Bắc Ninh");
		expect(vi.targeting).toContain("71/100");
		expect(vi.positioning).toContain("16h");
		expect(vi.actionChecklist.length).toBeGreaterThanOrEqual(3);

		const en = buildStpStrategyFallback(
			[sampleRows[0]],
			"logistics",
			"B2B",
			"en",
		);
		expect(en.targeting).toContain("Bắc Ninh");
		expect(en.actionChecklist.length).toBeGreaterThanOrEqual(3);

		const empty = buildStpStrategyFallback([], "retail", "", "vi");
		expect(empty.actionChecklist.length).toBeGreaterThanOrEqual(3);
	});
});
