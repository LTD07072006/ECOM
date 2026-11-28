import { expect, test } from "bun:test";
import {
	canonicalInvestmentOpportunities,
	canTransitionOpportunityStatus,
	filterOpportunities,
} from "../../src/features/decision/investment-opportunities";

test("filters public opportunities by sector, province, and readiness status", () => {
	const result = filterOpportunities(canonicalInvestmentOpportunities, {
		sector: "manufacturing",
		provinceCodes: ["31", "24"],
		readinessStatuses: ["available"],
	});

	expect(result.length).toBeGreaterThan(0);
	for (const item of result) {
		expect(item.sector).toBe("manufacturing");
		expect(["31", "24"]).toContain(item.provinceCode);
		expect(item.readinessStatus).toBe("available");
	}
});

test("does not mix closed or early-stage opportunities into available results", () => {
	const result = filterOpportunities(canonicalInvestmentOpportunities, {
		sector: "logistics",
		readinessStatuses: ["available"],
	});
	expect(result.length).toBe(1);
	expect(result.every((item) => item.readinessStatus === "available")).toBe(
		true,
	);
});

test("keeps opportunity publication workflow separate from readiness status", () => {
	expect(canTransitionOpportunityStatus("draft", "review")).toBe(true);
	expect(canTransitionOpportunityStatus("review", "published")).toBe(true);
	expect(canTransitionOpportunityStatus("published", "expired")).toBe(true);
	expect(canTransitionOpportunityStatus("draft", "published")).toBe(false);
});
