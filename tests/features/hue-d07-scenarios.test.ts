import { expect, test } from "bun:test";
import { computeMarketAndBreakEven } from "../../src/features/hue/research-flow/analysis-extension";
import { createDefaultBrief } from "../../src/features/hue/research-flow/brief";
import { evaluateCandidate } from "../../src/features/hue/research-flow/evaluation";
import {
	resolveSiteScenario,
	scenarioSensitivity,
	productIdentity,
} from "../../src/features/hue/research-flow/scenario";

const market = {
	totalTargetCustomers: 10000,
	serviceableTargetCustomers: 2000,
	monthlyFrequency: 2,
	avgTicketVnd: 35000,
	expectedShareRatio: 0.05,
	maxOrdersPerDay: 60,
	openDaysPerMonth: 30,
};
const base = {
	...market,
	fixedCostVnd: 30000000,
	variableCostPerOrderVnd: 15000,
};

for (const [share, capacity, demand, sold, som, surplus] of [
	[0.05, 40, 200, 200, 7000000, -26000000],
	[0.05, 60, 200, 200, 7000000, -26000000],
	[0.5, 40, 2000, 1200, 42000000, -6000000],
	[0.5, 60, 2000, 1800, 63000000, 6000000],
	[0.375, 50, 1500, 1500, 52500000, 0],
]) {
	test(`D07 share ${share} at ${capacity} orders/day`, () => {
		const input = {
			...base,
			maxOrdersPerDay: capacity,
			expectedShareRatio: share,
		};
		const result = computeMarketAndBreakEven(input);
		expect(result).toMatchObject({
			status: "ok",
			tamVnd: 700000000,
			samVnd: 140000000,
			breakEvenOrdersPerMonth: 1500,
			breakEvenOrdersPerDay: 50,
			demandOrdersPerMonth: demand,
			sellableOrdersPerMonth: sold,
			somVnd: som,
			netMonthlySurplusVnd: surplus,
			demandMeetsBreakEven: demand >= 1500,
			capacityMeetsBreakEven: capacity >= 50,
		});
		const ev = evaluateCandidate({
			...input,
			siteId: "A",
			gisScoreRaw: 80,
			priceVnd: 35000,
			demandOrdersPerMonth: demand,
		});
		if (demand < 1500)
			expect(ev.reasonCodes).toContain("demand_below_break_even");
		if (capacity < 50) expect(ev.feasibilityStatus).toBe("deferred_capacity");
		if (capacity >= 50 && demand < 1500)
			expect(ev.feasibilityStatus).toBe("deferred_constraint");
	});
}
test("D07 fractional thresholds, no divide by zero, validity, negative rent ceiling", () => {
	expect(
		computeMarketAndBreakEven({ ...base, fixedCostVnd: 30000001 }),
	).toMatchObject({ breakEvenOrdersPerDay: 51, breakEvenOrdersPerMonth: 1501 });
	expect(
		computeMarketAndBreakEven({ ...base, expectedShareRatio: 0 }),
	).toMatchObject({ breakEvenPriceVnd: null, safetyMarginRatio: null });
	expect(
		computeMarketAndBreakEven({ ...base, rentVndMonth: 10000000 }),
	).toMatchObject({
		maxRentVnd: -16000000,
		breakEvenPriceVnd: 165000,
		safetyMarginRatio: -6.5,
	});
	for (const patch of [
		{ openDaysPerMonth: 0 },
		{ openDaysPerMonth: 1.5 },
		{ openDaysPerMonth: 32 },
		{ expectedShareRatio: 1.01 },
		{ serviceableTargetCustomers: 11000 },
		{ variableCostPerOrderVnd: -1 },
		{ fixedCostVnd: Infinity },
		{ variableCostPerOrderVnd: 35000 },
		{ variableCostPerOrderVnd: 40000 },
	]) {
		expect(computeMarketAndBreakEven({ ...base, ...patch }).status).toBe(
			"invalid_assumptions",
		);
	}
});
test("D07 site overrides survive reordering; no implicit price or basket substitution", () => {
	const brief = createDefaultBrief({
		industry: "cafe",
		wardCodes: [],
		centerIds: ["A", "B"],
		radiusKm: 0.5,
		datasetVersion: "v1",
	});
	brief.productSpec = {
		itemName: "Coffee",
		servingSize: "M",
		channel: "shop",
		expectedPriceVnd: 35000,
		observedPriceVnd: 25000,
	};
	brief.constraints = {
		fixedCostVnd: 30000000,
		variableCostPerOrderVnd: 15000,
		openDaysPerMonth: 30,
		maxOrdersPerDay: 60,
	};
	brief.siteScenarios = {
		A: { maxOrdersPerDay: 40, market },
		B: { maxOrdersPerDay: 60, market, linkedProduct: productIdentity(brief) },
	};
	expect(resolveSiteScenario(brief, "A")).toMatchObject({
		maxOrdersPerDay: 40,
		breakEvenOrdersPerDay: 50,
		demandOrdersPerMonth: null,
	});
	expect(resolveSiteScenario(brief, "B")).toMatchObject({
		maxOrdersPerDay: 60,
		breakEvenOrdersPerDay: 50,
		demandOrdersPerMonth: 200,
	});
	brief.siteScenarios.A.maxOrdersPerDay = 60;
	brief.siteScenarios.B.maxOrdersPerDay = 40;
	expect(
		["B", "A"].map((id) => resolveSiteScenario(brief, id).maxOrdersPerDay),
	).toEqual([40, 60]);
	brief.productSpec.scenarioPriceSource = "observed";
	expect(resolveSiteScenario(brief, "A").breakEvenOrdersPerDay).toBe(100);
	expect(resolveSiteScenario(brief, "B").demandOrdersPerMonth).toBeNull();
});
test("D07 sensitivity changes one input at a time; no compound demand and share", () => {
	const rows = scenarioSensitivity({ ...base, rentVndMonth: 10000000 }, 0.1);
	expect(rows.map((row) => row.field).sort()).toEqual([
		"cost",
		"orders",
		"price",
		"rent",
		"share",
	]);
	expect(rows.find((row) => row.field === "orders")?.upperDeltaVnd).toBeCloseTo(
		400000,
	);
	expect(rows.find((row) => row.field === "share")?.upperDeltaVnd).toBeCloseTo(
		400000,
	);
	expect(rows.find((row) => row.field === "rent")?.upperDeltaVnd).toBeCloseTo(
		-1000000,
	);
});
