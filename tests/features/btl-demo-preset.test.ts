import { expect, test } from "bun:test";
import { demoCatalog } from "../../src/db/seed-data";
import {
	BTL_DEMO_PROVINCE_CODES,
	buildBtlDemoPreset,
} from "../../src/features/decision/btl-demo-preset";
import { sectorScenarios } from "../../src/features/decision/model";
import { getProfile } from "../../src/features/geography/domain";

test("buildBtlDemoPreset selects retail and prioritizes Ha Noi, HCMC, Da Nang", () => {
	const profiles = demoCatalog.geographies
		.filter((geo) => geo.level === "province")
		.map((geo) => getProfile(demoCatalog, geo.id))
		.filter((item): item is NonNullable<typeof item> => item !== null);

	const presetVi = buildBtlDemoPreset(profiles, "vi");
	expect(presetVi.sector).toBe("retail");
	expect(presetVi.weights).toEqual([...sectorScenarios.retail.defaultWeights]);
	expect(presetVi.minimums).toEqual(["", ""]);
	expect(presetVi.targetSegment.length).toBeGreaterThan(10);
	expect(presetVi.hypotheses.length).toBeGreaterThan(20);
	expect(presetVi.aiDemoPrompt).toContain("342/2026/NĐ-CP");
	expect(presetVi.walkthroughSteps.map((s) => s.code)).toEqual([
		"T01",
		"T02–T03",
		"T04–T05",
		"What-if",
		"AI Copilot",
		"T06",
	]);

	// In demoCatalog, check fallback or exact code resolution
	const matchedCodes = presetVi.selectedGeoIds
		.map((id) => profiles.find((p) => p.id === id)?.code)
		.filter((code): code is string => Boolean(code));
	const expectedAvailable = BTL_DEMO_PROVINCE_CODES.filter((code) =>
		profiles.some((p) => p.code === code),
	);
	if (expectedAvailable.length >= 2) {
		expect(matchedCodes).toEqual(expectedAvailable);
	} else {
		expect(presetVi.selectedGeoIds.length).toBeLessThanOrEqual(3);
	}

	const presetEn = buildBtlDemoPreset(profiles, "en");
	expect(presetEn.targetSegment).toContain("B2C");
	expect(presetEn.aiDemoPrompt).toContain("Decree 342/2026/ND-CP");
});
