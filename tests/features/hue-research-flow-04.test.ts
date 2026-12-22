import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	checkCapacityFeasibility,
	computeTamSamSom,
	summarizeCompetitorBreakdown,
	summarizeStabilityFromMatrix,
	type TamSamSomInput,
} from "../../src/features/hue/research-flow/analysis-extension";
import { MarketDepthPanel } from "../../src/features/hue/research-flow/MarketDepthPanel";

const assumptions = {
	totalTargetCustomers: 1_000,
	serviceableTargetCustomers: 400,
	monthlyFrequency: 2,
	avgTicketVnd: 30_000,
	expectedShareRatio: 0.25,
	maxOrdersPerDay: 20,
	openDaysPerMonth: 25,
} satisfies TamSamSomInput;

describe("monthly market sizing", () => {
	test("uses the same frequency and price throughout and caps SOM by capacity", () => {
		const result = computeTamSamSom(assumptions);
		expect(result).toMatchObject({
			status: "ok",
			unit: "VND/month",
			tamVnd: 60_000_000,
			samVnd: 24_000_000,
			somVnd: 6_000_000,
			capacityLimited: false,
			ratiosOfTam: { tam: 1, sam: 0.4, som: 0.1 },
		});
		expect(
			computeTamSamSom({ ...assumptions, maxOrdersPerDay: 4 }),
		).toMatchObject({
			status: "ok",
			somVnd: 3_000_000,
			capacityLimited: true,
			ratiosOfTam: { som: 0.05 },
		});
	});

	test("rejects inconsistent populations, share outside 0–1 and invalid amounts", () => {
		const cases = [
			[
				{ serviceableTargetCustomers: 1_001 },
				"sam_exceeds_tam",
				"serviceableTargetCustomers",
			],
			[{ expectedShareRatio: 1.1 }, "share_exceeds_one", "expectedShareRatio"],
			[{ avgTicketVnd: -1 }, "nonnegative_finite_required", "avgTicketVnd"],
			[
				{ monthlyFrequency: Number.NaN },
				"nonnegative_finite_required",
				"monthlyFrequency",
			],
			[{ monthlyFrequency: Number.MAX_VALUE }, "nonfinite_result", undefined],
			[{ maxOrdersPerDay: 2.5 }, "invalid_order_capacity", "maxOrdersPerDay"],
			[{ openDaysPerMonth: 32 }, "invalid_open_days", "openDaysPerMonth"],
		] as const;
		for (const [override, reason, field] of cases) {
			const res = computeTamSamSom({ ...assumptions, ...override });
			expect(res).toMatchObject({
				status: "invalid_assumptions",
				reason,
			});
			if (field !== undefined) {
				expect(res).toMatchObject({ field });
			}
		}
	});

	test("keeps missing values separate from explicit zero", () => {
		expect(computeTamSamSom({ ...assumptions, maxOrdersPerDay: null })).toEqual(
			{
				status: "incomplete",
				missing: ["maxOrdersPerDay"],
			},
		);
		expect(
			computeTamSamSom({ ...assumptions, maxOrdersPerDay: 0 }),
		).toMatchObject({
			status: "ok",
			somVnd: 0,
			capacityLimited: true,
		});
		expect(
			computeTamSamSom({
				...assumptions,
				totalTargetCustomers: 0,
				serviceableTargetCustomers: 0,
			}),
		).toMatchObject({ status: "ok", ratiosOfTam: { tam: 0, sam: 0, som: 0 } });
	});
});

describe("competitor breakdown", () => {
	const areaA = {
		areaId: "a",
		customersFourGroupPoi: ["poi-1"],
		compareAllGroupPoi: ["poi-1", "poi-2"],
		sameIndustry: ["poi-1"],
		checkedCompetitors: [],
	};
	const areaB = {
		areaId: "b",
		customersFourGroupPoi: ["poi-1", "poi-3"],
		compareAllGroupPoi: ["poi-1", "poi-3", "poi-4"],
		sameIndustry: ["poi-1", "poi-3"],
		checkedCompetitors: ["poi-1"],
	};

	test("refuses to aggregate overlapping counts without point IDs", () => {
		expect(
			summarizeCompetitorBreakdown({
				areas: [areaA, { ...areaB, compareAllGroupPoi: 3 }],
				overlap: "overlap",
			}),
		).toMatchObject({
			status: "deduplication_required",
			totals: null,
			areas: [{ compareAllGroupPoi: 2 }, { compareAllGroupPoi: 3 }],
		});
	});

	test("deduplicates within each metric and keeps metric families separate", () => {
		expect(
			summarizeCompetitorBreakdown({
				areas: [areaA, areaB],
				overlap: "overlap",
			}),
		).toMatchObject({
			status: "ok",
			totals: {
				customersFourGroupPoi: 2,
				compareAllGroupPoi: 4,
				sameIndustry: 2,
				checkedCompetitors: 1,
			},
		});
		expect(
			summarizeCompetitorBreakdown({
				areas: [
					{
						areaId: "trim-a",
						customersFourGroupPoi: [" poi-1 ", "poi-1"],
						compareAllGroupPoi: ["poi-1"],
						sameIndustry: [" poi-1 "],
						checkedCompetitors: ["poi-1"],
					},
					{
						areaId: "trim-b",
						customersFourGroupPoi: ["poi-1"],
						compareAllGroupPoi: [" poi-1 "],
						sameIndustry: ["poi-1"],
						checkedCompetitors: [" poi-1 "],
					},
				],
				overlap: "overlap",
			}),
		).toMatchObject({
			status: "ok",
			areas: [
				{ areaId: "trim-a", customersFourGroupPoi: 1 },
				{ areaId: "trim-b", customersFourGroupPoi: 1 },
			],
			totals: {
				customersFourGroupPoi: 1,
				compareAllGroupPoi: 1,
				sameIndustry: 1,
				checkedCompetitors: 1,
			},
		});
		expect(
			summarizeCompetitorBreakdown({
				areas: [{ ...areaA, checkedCompetitors: null }],
			}),
		).toMatchObject({
			status: "ok",
			totals: { checkedCompetitors: null },
		});
	});

	test("requires IDs for unknown overlap and can sum verified disjoint counts", () => {
		const areas = [1, 2].map((count) => ({
			areaId: String(count),
			customersFourGroupPoi: count,
			compareAllGroupPoi: count,
			sameIndustry: count,
			checkedCompetitors: count,
		}));
		expect(summarizeCompetitorBreakdown({ areas }).status).toBe(
			"deduplication_required",
		);
		expect(
			summarizeCompetitorBreakdown({ areas, overlap: "disjoint" }),
		).toMatchObject({ status: "ok", totals: { sameIndustry: 3 } });
	});
});

test("capacity distinguishes margin, missing data, headroom and shortfall", () => {
	expect(checkCapacityFeasibility(null, 20, 0).status).toBe(
		"nonpositive_contribution",
	);
	expect(checkCapacityFeasibility(null, 20, -1).status).toBe(
		"nonpositive_contribution",
	);
	expect(checkCapacityFeasibility(null, 20).status).toBe("incomplete");
	expect(checkCapacityFeasibility(10, null, 20).status).toBe("incomplete");
	expect(checkCapacityFeasibility(10, 10, null).status).toBe("incomplete");
	expect(checkCapacityFeasibility(10, 12, 20)).toMatchObject({
		status: "feasible",
		headroomOrdersPerDay: 2,
	});
	expect(checkCapacityFeasibility(10, 10).status).toBe("feasible");
	expect(checkCapacityFeasibility(10, 8, 20)).toMatchObject({
		status: "insufficient_capacity",
		headroomOrdersPerDay: -2,
	});
});

test("matrix counts strict leads and ties and lists reversals against the active lead", () => {
	const result = summarizeStabilityFromMatrix({
		cells: [
			{
				status: "lead",
				leader: { letter: "A" },
				radiusKm: 0.5,
				weightsLabel: "Balanced",
				presetIndex: 0,
				isActive: true,
			},
			{
				status: "lead",
				leader: { letter: "A" },
				radiusKm: 1,
				weightsLabel: "Balanced",
				presetIndex: 0,
			},
			{
				status: "lead",
				leader: { letter: "B" },
				radiusKm: 1,
				weightsLabel: "Customers",
				presetIndex: 1,
			},
			{
				status: "tie",
				leader: null,
				radiusKm: 1,
				weightsLabel: "Stable",
				presetIndex: 2,
			},
			{
				status: "uncomparable",
				leader: null,
				radiusKm: 2,
				weightsLabel: "Stable",
				presetIndex: 2,
			},
			{
				status: "missing",
				leader: null,
				radiusKm: 2,
				weightsLabel: "Customers",
				presetIndex: 1,
			},
		],
	});
	expect(result).toMatchObject({
		wins: 2,
		winsBySite: { A: 2, B: 1, C: 0 },
		ties: 1,
		validConfigs: 4,
		baselineLeader: "A",
		flips: [{ leader: "B", presetIndex: 1, radiusKm: 1 }],
		text: {
			vi: "A dẫn đầu ở 2/4 cấu hình hợp lệ, 1 cấu hình hòa",
			en: "A leads in 2/4 valid configurations, 1 tied configuration",
		},
	});
	expect(result.note.vi).toContain("xác suất");
});

test("an active tie counts toward valid configurations without creating a baseline for flips", () => {
	const result = summarizeStabilityFromMatrix({
		cells: [
			{
				status: "tie",
				leader: null,
				radiusKm: 0.5,
				weightsLabel: "Balanced",
				presetIndex: 0,
				isActive: true,
			},
			{
				status: "lead",
				leader: { letter: "B" },
				radiusKm: 0.5,
				weightsLabel: "Customers",
				presetIndex: 1,
			},
		],
	});
	expect(result).toMatchObject({
		validConfigs: 2,
		ties: 1,
		baselineLeader: null,
		flips: [],
	});
});

test("the panel renders four VI/EN sections and seven empty scenario fields", () => {
	for (const [locale, headings, label] of [
		[
			"vi",
			[
				"Khách mục tiêu",
				"Đối thủ và giá",
				"Độ ổn định ma trận",
				"Vận hành và trần công suất",
			],
			"Kịch bản giả định",
		],
		[
			"en",
			[
				"Target customers",
				"Competitors and pricing",
				"Matrix stability",
				"Operations and capacity",
			],
			"Scenario assumption",
		],
	] as const) {
		const html = renderToStaticMarkup(
			createElement(MarketDepthPanel, { locale, scopeKey: "scope" }),
		);
		for (const heading of headings) expect(html).toContain(heading);
		expect(html.split(label).length - 1).toBe(7);
		expect((html.match(/value=""/g) ?? []).length).toBe(7);
		expect(html).not.toContain("<meter");
	}
});
