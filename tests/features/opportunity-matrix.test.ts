import { describe, expect, test } from "bun:test";
import type { Profile } from "../../src/features/geography/types";
import { buildOpportunityMatrixPoints } from "../../src/features/decision/MarketOpportunityMatrix";

const profile = (
	id: string,
	retail: number,
	population: number,
	grdpPerCapita: number | null,
	growth: number,
): Profile =>
	({
		id,
		code: id,
		name: id,
		displayName: id,
		normalizedName: id,
		level: "province",
		parentId: null,
		parentName: null,
		geographyVersion: "test",
		longitude: null,
		latitude: null,
		geometryStatus: "not_available",
		observations: [
			{ indicator: "RETAIL_TOTAL", value: retail },
			{ indicator: "POP_AVG", value: population },
			{ indicator: "GRDP_PC", value: grdpPerCapita },
			{ indicator: "GRDP_GROWTH", value: growth },
		] as Profile["observations"],
	}) as Profile;

describe("opportunity matrix", () => {
	const profiles = [
		profile("p1", 1, 10, 5, 1),
		profile("p2", 2, 20, 1, 2),
		profile("p3", 3, 30, 3, 3),
		profile("p4", 4, 40, 2, 4),
		profile("p5", 5, 50, 4, 5),
		profile("invalid", 6, 60, null, 6),
	];

	test("skips profiles without a positive GRDP per capita and assigns quadrants", () => {
		const result = buildOpportunityMatrixPoints(profiles, "retail");

		expect(result.points).toHaveLength(5);
		expect(result.points.map((point) => point.id)).not.toContain("invalid");
		expect(result.medianX).toBe(3);
		expect(result.medianY).toBe(3);

		const quadrants = new Map(
			result.points.map((point) => [point.id, point.quadrant]),
		);
		expect(quadrants.get("p1")).toBe("premium_niche");
		expect(quadrants.get("p2")).toBe("explore_further");
		expect(quadrants.get("p3")).toBe("priority_entry");
		expect(quadrants.get("p4")).toBe("growth_scale");
		expect(quadrants.get("p5")).toBe("priority_entry");
	});

	test("uses population as X when the population metric is selected", () => {
		const result = buildOpportunityMatrixPoints(profiles, "population");

		expect(result.points).toHaveLength(5);
		expect(result.medianX).toBe(30);
		expect(result.medianY).toBe(3);
		expect(result.points.map((point) => point.xValue)).toEqual([
			10, 20, 30, 40, 50,
		]);
		expect(result.points.map((point) => point.population)).toEqual([
			10, 20, 30, 40, 50,
		]);
		expect(result.points.map((point) => point.growthRate)).toEqual([
			1, 2, 3, 4, 5,
		]);
	});

	test("does not include non-positive X values", () => {
		const result = buildOpportunityMatrixPoints(
			[...profiles, profile("zero", 0, 0, 10, 1)],
			"retail",
		);

		expect(result.points.map((point) => point.id)).not.toContain("zero");
	});
});
