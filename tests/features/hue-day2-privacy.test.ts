import { describe, expect, test } from "bun:test";
import type { EvidenceSummary } from "../../src/features/hue/research-flow/evidence";
import { buildResearchReportAddon } from "../../src/features/hue/research-flow/report-addon";

describe("D16 privacy projection", () => {
	test("excludes assumed prices, costs, capacity and private notes when finance is off, without mutating inputs", () => {
		const summary = {
			sites: {
				A: {
					siteId: "A",
					rows: [
						{
							code: "price_observed",
							group: "competitor_price",
							siteId: "A",
							label: "Observed",
							value: 25000,
							unit: "VND",
							source: "Public menu",
							sourceDate: null,
							evidenceKind: "observed",
							sampleSize: null,
							status: "ok",
							caveat: null,
						},
						{
							code: "price_assumed",
							group: "competitor_price",
							siteId: "A",
							label: "Expected",
							value: 37891,
							unit: "VND",
							source: "Private scenario",
							sourceDate: null,
							evidenceKind: "assumed",
							sampleSize: null,
							status: "scenario",
							caveat: null,
						},
						{
							code: "op_rent",
							group: "site_operations",
							siteId: "A",
							label: "Rent",
							value: 30123456,
							unit: "VND",
							source: "User",
							sourceDate: null,
							evidenceKind: "assumed",
							sampleSize: null,
							status: "scenario",
							caveat: null,
						},
						{
							code: "op_capacity",
							group: "site_operations",
							siteId: "A",
							label: "Capacity",
							value: 40,
							unit: "orders/day",
							source: "User",
							sourceDate: null,
							evidenceKind: "assumed",
							sampleSize: null,
							status: "scenario",
							caveat: null,
						},
					],
				},
			},
		} as unknown as EvidenceSummary;
		const rawQuestion = "Giá dự kiến 37.891; ghi chú QA riêng: blue-mango";
		const addon = buildResearchReportAddon({
			evidenceSummary: summary,
			includeFinance: false,
			sixQuestions: {
				"Mức giá nào?": rawQuestion,
				"Rủi ro nào?": "Với định phí 30.123.456 đồng, rủi ro cao",
			},
			financeSummary: { fixedCostVnd: 30123456 },
		});
		const serialized = JSON.stringify(addon);
		expect(addon.evidenceTable.map((row) => row.code)).toEqual([
			"price_observed",
		]);
		expect(serialized).toContain("25000");
		for (const secret of ["37891", "30123456", "blue-mango", "40"])
			expect(serialized).not.toContain(secret);
		expect(summary.sites.A.rows).toHaveLength(4);
	});

	test("one unassessed site is not a decision to defer all and private fields stay private", () => {
		const candidate = {
			siteId: "A",
			label: "A",
			gisScoreRaw: null,
			feasibilityStatus: "undetermined",
			recommendation: "undetermined",
			nextAction: "Check",
			reasonCodes: [],
			ownerAlias: "private-alias",
			todoStatus: "pending",
			reconsiderCondition: "private-note",
		} as const;
		for (const includeFinance of [true, false]) {
			const addon = buildResearchReportAddon({
				includeFinance,
				currentCandidates: [{ ...candidate, todoStatus: "todo" }],
				evidenceSummary: {
					sites: {
						A: {
							siteId: "A",
							rows: [
								{
									code: "price_observed",
									value: 37891,
									source: "private-source",
									label: "Market",
									unit: "VND",
									group: "competitor_price",
									status: "ok",
								},
							],
						},
					},
				} as unknown as EvidenceSummary,
			});
			expect(addon.shortlistSummary.deferAll).toBe(false);
			expect(JSON.stringify(addon)).not.toContain("private-");
			expect(addon.evidenceTable[0]?.value).toBe(37891);
		}
	});
	test("includes consented financial rows and questions", () => {
		const addon = buildResearchReportAddon({
			includeFinance: true,
			sixQuestions: { "Mức giá nào?": "Giá dự kiến 37.891" },
		});
		expect(addon.sixQuestions["Mức giá nào?"]).toContain("37.891");
		expect(addon.sixQuestions["Phục vụ ai?"]).toBe("Chưa có dữ liệu");
	});
});
