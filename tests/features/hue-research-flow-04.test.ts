import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	checkCapacityFeasibility,
	competitorMeasure,
	competitorOverlap,
	computeLowBaseHighScenarios,
	computeMarketAndBreakEven,
	computeTamSamSom,
	evaluatePeriodTrend,
	normalizeSharePercentToRatio,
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

	test("checks every pair including shared boundaries before allowing count-only totals", () => {
		const pairs = [1.2, 1.5, 0.9].map((distanceKm) => ({ distanceKm }));
		expect(competitorOverlap(3, pairs, 0.4)).toBe("disjoint");
		expect(competitorOverlap(3, pairs, 0.45)).toBe("overlap");
		expect(competitorOverlap(3, pairs, 0.5)).toBe("overlap");
		expect(competitorOverlap(3, pairs.slice(1), 0.4)).toBe("unknown");
		expect(competitorOverlap(2, [{ distanceKm: NaN }], 0.4)).toBe("unknown");
	});
	test("shared POIs and field checks count once, incomplete IDs preserve site counts", () => {
		const areas = ["A", "B"].map((areaId) => ({
			areaId,
			customersFourGroupPoi: competitorMeasure(1, ["shared"]),
			compareAllGroupPoi: competitorMeasure(2, [areaId, "shared"]),
			sameIndustry: competitorMeasure(1, ["shared"]),
			checkedCompetitors: ["poi::shared"],
		}));
		const overlap = competitorOverlap(2, [{ distanceKm: 0.8 }], 0.5);
		expect(summarizeCompetitorBreakdown({ areas, overlap })).toMatchObject({
			status: "ok",
			totals: {
				customersFourGroupPoi: 1,
				compareAllGroupPoi: 3,
				sameIndustry: 1,
				checkedCompetitors: 1,
			},
		});
		for (const ids of [["shared"], ["shared", " "], ["shared", "shared"]]) {
			const partial = [
				areas[0],
				{ ...areas[1], compareAllGroupPoi: competitorMeasure(2, ids) },
			];
			const result = summarizeCompetitorBreakdown({ areas: partial, overlap });
			expect(result.status).toBe("deduplication_required");
			expect(result.areas[1].compareAllGroupPoi).toBe(2);
			expect(
				summarizeCompetitorBreakdown({ areas: partial, overlap: "disjoint" })
					.totals?.compareAllGroupPoi,
			).toBe(4);
		}
		expect(competitorMeasure(null, [])).toBeNull();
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

describe("TC4 market sizing + break-even linkage (B05)", () => {
	const b05Base = {
		totalTargetCustomers: 10_000,
		serviceableTargetCustomers: 2_000,
		monthlyFrequency: 2,
		avgTicketVnd: 35_000,
		expectedShareRatio: 0.05,
		maxOrdersPerDay: 40,
		openDaysPerMonth: 30,
		fixedCostVnd: 30_000_000,
		fixedCostIncludesRent: true,
		variableCostPerOrderVnd: 15_000,
	};

	test("normalizes percent to ratio once and rejects out-of-range values", () => {
		expect(normalizeSharePercentToRatio(5)).toBe(0.05);
		expect(normalizeSharePercentToRatio(50)).toBe(0.5);
		expect(normalizeSharePercentToRatio(0)).toBe(0);
		expect(normalizeSharePercentToRatio(100)).toBe(1);
		expect(normalizeSharePercentToRatio(-1)).toBeNull();
		expect(normalizeSharePercentToRatio(101)).toBeNull();
		expect(normalizeSharePercentToRatio(Number.NaN)).toBeNull();
	});

	test("B05 exact arithmetic: 5% share, 40/day capacity", () => {
		const res = computeMarketAndBreakEven(b05Base);
		expect(res).toMatchObject({
			status: "ok",
			tamVnd: 700_000_000,
			samVnd: 140_000_000,
			somVnd: 7_000_000,
			shareLimitedVnd: 7_000_000,
			capacityVnd: 42_000_000,
			demandOrdersPerMonth: 200,
			capacityOrdersPerMonth: 1_200,
			limitingFactor: "share",
			totalFixedCostVnd: 30_000_000,
			contributionPerOrderVnd: 20_000,
			breakEvenOrdersPerMonth: 1_500,
			breakEvenOrdersPerDay: 50,
			demandShortfallOrdersPerMonth: 1_300,
			capacityMeetsBreakEven: false,
			demandMeetsBreakEven: false,
			netMonthlySurplusVnd: -26_000_000,
			commerciallyFeasible: false,
		});
		if (res.status === "ok") {
			expect(res.capacityWarning).not.toBeNull();
			expect(res.demandWarning).not.toBeNull();
		}
	});

	test("B05 sub-case 2: capacity 60/day passes capacity but demand still fails break-even", () => {
		const res = computeMarketAndBreakEven({
			...b05Base,
			maxOrdersPerDay: 60,
		});
		expect(res).toMatchObject({
			status: "ok",
			capacityOrdersPerMonth: 1_800,
			capacityMeetsBreakEven: true,
			demandMeetsBreakEven: false,
			commerciallyFeasible: false,
			capacityWarning: null,
		});
		if (res.status === "ok") {
			expect(res.demandWarning).not.toBeNull();
		}
	});

	test("B05 sub-case 3: share 50% + capacity 40/day is capacity-limited", () => {
		const res = computeMarketAndBreakEven({
			...b05Base,
			expectedShareRatio: 0.5,
			maxOrdersPerDay: 40,
		});
		expect(res).toMatchObject({
			status: "ok",
			shareLimitedVnd: 70_000_000,
			capacityVnd: 42_000_000,
			somVnd: 42_000_000,
			limitingFactor: "capacity",
		});
	});

	test("avoids double-counting rent when fixedCostVnd already includes rent", () => {
		const combined = computeMarketAndBreakEven({
			...b05Base,
			rentVndMonth: 10_000_000,
			fixedCostVnd: 30_000_000,
			fixedCostIncludesRent: true,
		});
		expect(combined).toMatchObject({
			status: "ok",
			totalFixedCostVnd: 30_000_000,
		});
		const split = computeMarketAndBreakEven({
			...b05Base,
			fixedCostVnd: null,
			rentVndMonth: 10_000_000,
			otherFixedCostVndMonth: 20_000_000,
		});
		expect(split).toMatchObject({
			status: "ok",
			totalFixedCostVnd: 30_000_000,
			fixedCostIncludesRent: true,
		});
	});

	test("low/base/high scenarios require an ordered range and reject invalid ranges", () => {
		expect(
			computeLowBaseHighScenarios(b05Base, {
				lowShareRatio: 0.2,
				baseShareRatio: 0.1,
				highShareRatio: 0.3,
			}).status,
		).toBe("invalid_range");

		const ok = computeLowBaseHighScenarios(b05Base, {
			lowShareRatio: 0.05,
			baseShareRatio: 0.1,
			highShareRatio: 0.2,
		});
		expect(ok.status).toBe("ok");
		if (ok.status === "ok") {
			expect(ok.low.somVnd).toBe(7_000_000);
			expect(ok.base.somVnd).toBe(14_000_000);
			expect(ok.high.somVnd).toBe(28_000_000);
			expect(ok.disclaimer).toContain("không phải khoảng tin cậy");
		}
	});

	test("trend guard rejects weight-change entries and 2-period changes as sustained trends", () => {
		expect(
			evaluatePeriodTrend([
				{ period: "run-1", value: 70, isWeightChange: true },
				{ period: "run-2", value: 85, isWeightChange: true },
			]).status,
		).toBe("not_market_trend");

		expect(
			evaluatePeriodTrend([{ period: "2026-01", value: 100 }]).status,
		).toBe("insufficient_periods");

		const two = evaluatePeriodTrend([
			{ period: "2026-01", value: 100 },
			{ period: "2026-02", value: 120 },
		]);
		expect(two).toMatchObject({
			status: "two_period_change",
			delta: 20,
			percentChange: 20,
			isSustainedTrend: false,
		});

		const three = evaluatePeriodTrend([
			{ period: "2026-01", value: 100 },
			{ period: "2026-02", value: 110 },
			{ period: "2026-03", value: 130 },
		]);
		expect(three).toMatchObject({
			status: "multi_period_observed",
			comparablePeriods: 3,
			delta: 30,
			isSustainedTrend: true,
		});
	});
});

test("panel renders customer segments and unique shop count when supplied", () => {
	const html = renderToStaticMarkup(
		createElement(MarketDepthPanel, {
			locale: "vi",
			scopeKey: "scope-seg",
			customerSegments: [{ label: "Sinh viên", count: 120 }],
			priceGroup: {
				itemName: "Cà phê sữa",
				servingSize: "M",
				channel: "in_store",
				observationCount: 8,
				uniqueShopCount: 5,
				medianRegularPriceVnd: 25_000,
			},
		}),
	);
	expect(html).toContain("Sinh viên");
	expect(html).toContain("120");
	expect(html).toContain("5 quán duy nhất");
});
