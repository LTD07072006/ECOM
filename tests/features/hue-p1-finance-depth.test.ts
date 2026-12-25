import { describe, expect, test } from "bun:test";
import { type ComponentProps, createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	buildCumulativeCashFlow,
	buildRentOrdersMatrix,
	type CompareFinance,
	compareFinanceSensitivity,
	computeInvestmentMetrics,
	HUE_DEFAULT_FLOOD_CLOSURE_DAYS,
	HUE_RAMP_UP_PRESET,
	HUE_SEASONALITY_NOTE,
	HUE_SEASONALITY_PRESET,
	SURPLUS_BASIS_NOTE,
	summarizeCapexBreakdown,
} from "../../src/features/hue/compare-finance";
import {
	CANNIBALIZATION_DISCLAIMER,
	estimateCannibalization,
} from "../../src/features/hue/compare-geometry";
import {
	CumulativeCashFlowChart,
	TornadoSensitivityChart,
} from "../../src/features/hue/HueCharts";
import {
	type SensitivityRow,
	scenarioSensitivity,
} from "../../src/features/hue/research-flow/scenario";
import { LocaleProvider } from "../../src/lib/i18n/provider";

function render(locale: "vi" | "en", node: ReactElement): string {
	return renderToStaticMarkup(
		createElement(
			LocaleProvider,
			{ locale } as ComponentProps<typeof LocaleProvider>,
			node,
		),
	);
}

const baseFinance: CompareFinance = {
	rent: 10_000_000,
	fitOut: 120_000_000,
	payroll: 15_000_000,
	utilities: 3_000_000,
	operations: 2_000_000,
	price: 35_000,
	variableCost: 15_000,
	days: 30,
	orders: 70,
};

describe("P1 · Hue presets & dynamic cash flow", () => {
	test("presets have expected invariants (seasonality sum = 12, mean = 1)", () => {
		expect(HUE_RAMP_UP_PRESET).toEqual([0.4, 0.7, 1.0]);
		expect(HUE_SEASONALITY_PRESET).toHaveLength(12);
		const sum = HUE_SEASONALITY_PRESET.reduce((acc, v) => acc + v, 0);
		expect(sum).toBeCloseTo(12, 10);
		expect(sum / 12).toBeCloseTo(1, 10);
		expect(HUE_DEFAULT_FLOOD_CLOSURE_DAYS).toBe(5);
		expect(HUE_SEASONALITY_NOTE.vi.length).toBeGreaterThan(10);
		expect(HUE_SEASONALITY_NOTE.en.length).toBeGreaterThan(10);
	});

	test("flat fast-path preserves exact CashFlowPoint shape and computes trough/outlay", () => {
		const cf = buildCumulativeCashFlow(baseFinance, 12);
		expect(cf.usable).toBe(true);
		expect(cf.seasonalityApplied).toBe(false);
		expect(cf.rampUpApplied).toBe(false);
		expect(cf.dipsAfterPayback).toBe(false);
		expect(cf.cashTroughMonth).toBe(0);
		expect(cf.minCumulativeCashFlow).toBe(-120_000_000);
		expect(cf.minCumulativeNetCash).toBe(-120_000_000);
		expect(cf.peakCashOutlayVnd).toBe(120_000_000);
		expect(cf.minWorkingCapitalBufferVnd).toBe(0);
		expect(Object.keys(cf.points[0]).sort()).toEqual([
			"cashHeld",
			"cumulativeCashFlow",
			"cumulativeNetCash",
			"depositFlow",
			"month",
			"operatingCashFlow",
		]);
	});

	test("ramp-up pushes cash below -fitOut and surfaces working-capital buffer", () => {
		const cf = buildCumulativeCashFlow(baseFinance, 12, {
			rampUpMonths: HUE_RAMP_UP_PRESET,
		});
		expect(cf.usable).toBe(true);
		expect(cf.rampUpApplied).toBe(true);
		expect(cf.seasonalityApplied).toBe(false);
		// Month 1: 42M * 0.4 - 30M = -13.2M; Month 2: 42M * 0.7 - 30M = -0.6M; Month 3: +12M
		expect(cf.points[1].operatingCashFlow).toBeCloseTo(-13_200_000, 0);
		expect(cf.points[2].operatingCashFlow).toBeCloseTo(-600_000, 0);
		expect(cf.points[3].operatingCashFlow).toBeCloseTo(12_000_000, 0);
		expect(cf.cashTroughMonth).toBe(2);
		expect(cf.minWorkingCapitalBufferVnd).toBeCloseTo(13_800_000, 0);
		expect(cf.peakCashOutlayVnd).toBeCloseTo(133_800_000, 0);
	});

	test("seasonality + flood closure days + startMonth + upfrontCapexOverride", () => {
		const cf = buildCumulativeCashFlow(baseFinance, 24, {
			seasonalityMultipliers: HUE_SEASONALITY_PRESET,
			startMonth: 10,
			floodClosureDaysPerYear: HUE_DEFAULT_FLOOD_CLOSURE_DAYS,
			upfrontCapexOverride: 100_000_000,
		});
		expect(cf.usable).toBe(true);
		expect(cf.seasonalityApplied).toBe(true);
		expect(cf.fitOut).toBe(100_000_000);
		// Operating month 1 is calendar month 10 (Oct): season 0.75, flood 2.5/30 closure
		const expectedM1 = 70 * 30 * 20_000 * 0.75 * ((30 - 2.5) / 30) - 30_000_000;
		expect(cf.points[1].operatingCashFlow).toBeCloseTo(expectedM1, 2);
	});

	test("validation rejects bad dynamic options with named problems", () => {
		expect(
			buildCumulativeCashFlow(baseFinance, 12, { rampUpMonths: [-0.2] }).reason,
		).toBe("invalid_ramp_up");
		expect(
			buildCumulativeCashFlow(baseFinance, 12, {
				seasonalityMultipliers: [1, 1, 1],
			}).reason,
		).toBe("invalid_seasonality");
		expect(
			buildCumulativeCashFlow(baseFinance, 12, { startMonth: 13 }).reason,
		).toBe("invalid_start_month");
		expect(
			buildCumulativeCashFlow(baseFinance, 12, { floodClosureDaysPerYear: -1 })
				.reason,
		).toBe("invalid_flood_days");
		expect(
			buildCumulativeCashFlow(baseFinance, 12, { upfrontCapexOverride: -10 })
				.reason,
		).toBe("invalid_capex");
	});
});

describe("P1 · capex breakdown & investment metrics", () => {
	test("summarizeCapexBreakdown splits non-refundable capex, deposit, reserve, and shares", () => {
		const summary = summarizeCapexBreakdown({
			fitOut: 100_000_000,
			equipment: 60_000_000,
			deposit: 20_000_000,
			licensesAndSetup: 10_000_000,
			workingCapitalReserve: 10_000_000,
		});
		expect(summary.usable).toBe(true);
		expect(summary.nonRefundableCapex).toBe(170_000_000);
		expect(summary.refundableDeposit).toBe(20_000_000);
		expect(summary.workingCapitalReserve).toBe(10_000_000);
		expect(summary.totalUpfrontCash).toBe(200_000_000);
		expect(summary.shares?.fitOut).toBeCloseTo(0.5, 6);
		expect(summary.shares?.equipment).toBeCloseTo(0.3, 6);

		const zero = summarizeCapexBreakdown({
			fitOut: 0,
			equipment: 0,
			deposit: 0,
			licensesAndSetup: 0,
			workingCapitalReserve: 0,
		});
		expect(zero.usable).toBe(true);
		expect(zero.totalUpfrontCash).toBe(0);
		expect(zero.shares?.fitOut).toBe(0);

		const invalid = summarizeCapexBreakdown({
			fitOut: -1,
			equipment: 0,
			deposit: 0,
			licensesAndSetup: 0,
			workingCapitalReserve: 0,
		});
		expect(invalid.usable).toBe(false);
	});

	test("computeInvestmentMetrics computes NPV at 0% and positive annual discount rate", () => {
		const cf = buildCumulativeCashFlow(baseFinance, 24, {
			deposit: 30_000_000,
		});
		const zeroRate = computeInvestmentMetrics(cf, 0);
		expect(zeroRate.usable).toBe(true);
		expect(zeroRate.monthlyDiscountRate).toBe(0);
		expect(zeroRate.npvVnd).toBeCloseTo(cf.endCumulativeNetCash ?? 0, 2);
		expect(zeroRate.roiPercent).toBeCloseTo(
			((cf.endCumulativeNetCash ?? 0) / 150_000_000) * 100,
			4,
		);
		expect(zeroRate.year1CashOnCashPercent).toBeCloseTo(
			(144_000_000 / 150_000_000) * 100,
			4,
		);

		const tenPct = computeInvestmentMetrics(cf, 0.1);
		expect(tenPct.usable).toBe(true);
		expect(tenPct.monthlyDiscountRate).toBeCloseTo(
			Math.pow(1.1, 1 / 12) - 1,
			10,
		);
		expect((tenPct.npvVnd ?? 0) < (zeroRate.npvVnd ?? 0)).toBe(true);

		expect(computeInvestmentMetrics(cf, -1).reason).toBe(
			"invalid_discount_rate",
		);
	});
});

describe("P1 · rent × orders matrix & sensitivity", () => {
	test("buildRentOrdersMatrix marks deficit / tight / healthy bands and isBase cell", () => {
		const matrix = buildRentOrdersMatrix(baseFinance);
		expect(matrix.usable).toBe(true);
		expect(matrix.rents).toHaveLength(5);
		expect(matrix.orders).toHaveLength(5);
		const baseCell = matrix.cells[2][2];
		expect(baseCell.isBase).toBe(true);
		expect(baseCell.surplusMonth).toBe(12_000_000);
		expect(baseCell.band).toBe("healthy");

		// Lower orders (-20% => 56 orders/day) with higher rent (+20% => 12M) => +1.6M surplus ("tight")
		const tightCell = matrix.cells[4][0];
		expect(tightCell.band).toBe("tight");
		expect(tightCell.surplusMonth).toBe(1_600_000);

		// Deeper order drop (-40% => 42 orders/day) => deficit
		const deficitMatrix = buildRentOrdersMatrix(
			baseFinance,
			[-0.1, 0, 0.1],
			[-0.4, 0, 0.2],
		);
		expect(deficitMatrix.cells[2][0].band).toBe("deficit");
		expect((deficitMatrix.cells[2][0].surplusMonth ?? 0) < 0).toBe(true);
	});

	test("compareFinanceSensitivity perturbs all 6 fields sorted by impact", () => {
		const rows = compareFinanceSensitivity(baseFinance, 0.1);
		expect(rows).toHaveLength(6);
		expect(rows.map((r) => r.field).sort()).toEqual([
			"days",
			"orders",
			"otherFixed",
			"price",
			"rent",
			"variableCost",
		]);
		expect(rows[0].impact >= rows[rows.length - 1].impact).toBe(true);
		const rentRow = rows.find((r) => r.field === "rent");
		expect(rentRow?.upperDeltaVnd).toBe(-1_000_000);
		expect(rentRow?.lowerDeltaVnd).toBe(1_000_000);
	});
});

describe("P1 · cannibalization estimate", () => {
	test("estimateCannibalization calculates displaced orders and revenue with disclaimer", () => {
		const est = estimateCannibalization(0.4, 80, 35_000, 30, 0.25);
		expect(est.usable).toBe(true);
		expect(est.displacedOrdersPerDay).toBeCloseTo(8, 6);
		expect(est.displacedOrdersPerMonth).toBeCloseTo(240, 6);
		expect(est.displacedRevenuePerMonthVnd).toBeCloseTo(8_400_000, 6);
		expect(est.disclaimer.vi).toBe(CANNIBALIZATION_DISCLAIMER.vi);

		expect(estimateCannibalization(1.5, 80, 35_000, 30).reason).toBe(
			"invalid_overlap",
		);
		expect(estimateCannibalization(0.2, 80, 35_000, 0).reason).toBe(
			"invalid_days",
		);
		expect(estimateCannibalization(0.2, 80, 35_000, 30, 1.2).reason).toBe(
			"invalid_transfer",
		);
	});
});

describe("P1 · scenarioSensitivity optional includeOpenDays", () => {
	test("3rd param includes days field without affecting 2-arg calls", () => {
		const input = {
			totalTargetCustomers: 10000,
			serviceableTargetCustomers: 2000,
			monthlyFrequency: 2,
			avgTicketVnd: 35_000,
			expectedShareRatio: 0.5,
			maxOrdersPerDay: 60,
			openDaysPerMonth: 30,
			fixedCostVnd: 30_000_000,
			variableCostPerOrderVnd: 15_000,
			rentVndMonth: 10_000_000,
		};
		const twoArg: SensitivityRow[] = scenarioSensitivity(input, 0.1);
		expect(twoArg.some((r) => r.field === "days")).toBe(false);
		const withDays = scenarioSensitivity(input, 0.1, {
			includeOpenDays: true,
		});
		expect(withDays.some((r) => r.field === "days")).toBe(true);
	});
});

describe("P1 · TornadoSensitivityChart & dynamic cashflow summary", () => {
	test("TornadoSensitivityChart renders diverging bars, signed labels, null as —, and SURPLUS_BASIS_NOTE", () => {
		const html = render(
			"en",
			createElement(TornadoSensitivityChart, {
				locale: "en",
				shockPercent: 10,
				rows: [
					{
						field: "price",
						lowerDeltaVnd: -4_200_000,
						upperDeltaVnd: 4_200_000,
						impact: 4_200_000,
					},
					{
						field: "days",
						lowerDeltaVnd: -1_000_000,
						upperDeltaVnd: null,
						impact: 1_000_000,
					},
				],
			}),
		);
		expect(html).toContain("−10%");
		expect(html).toContain("+10%");
		expect(html).toContain("#b0511b");
		expect(html).toContain("#174b68");
		expect(html).toContain("—");
		expect(html).toContain(SURPLUS_BASIS_NOTE.en);
	});

	test("CumulativeCashFlowChart surfaces working-capital buffer and trough month when dynamic", () => {
		const cf = buildCumulativeCashFlow(baseFinance, 12, {
			rampUpMonths: HUE_RAMP_UP_PRESET,
		});
		const html = render(
			"vi",
			createElement(CumulativeCashFlowChart, {
				horizon: 12,
				sites: [{ letter: "A", name: "Điểm A", schedule: cf }],
			}),
		);
		expect(html).toContain("Đệm vốn lưu động tối thiểu");
		expect(html).toContain("đáy tháng 2");
	});
});
