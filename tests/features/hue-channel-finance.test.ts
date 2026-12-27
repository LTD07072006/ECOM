import { describe, expect, test } from "bun:test";
import {
	type ChannelFinanceInput,
	channelFinanceReadout,
	channelRentSensitivity,
} from "../../src/features/hue/compare-finance";

const base: ChannelFinanceInput = {
	channel: "hybrid",
	onlineShare: 0.3,
	platformFeeRate: 0.25,
	packagingCostPerOrder: 0,
	fitOut: 129_000_000,
	price: 35_000,
	baseVariableCost: 12_000,
	monthlyFixedCost: 45_000_000,
	monthlyRent: 15_000_000,
	dailyOrders: 100,
	maxOrdersPerDay: 100,
	openDays: 30,
};

describe("Huế multi-channel finance", () => {
	test("30% online with 25% platform fees", () => {
		expect(channelFinanceReadout(base)).toEqual({
			onlineShare: 0.3,
			platformFeePerOrder: 8_750,
			avgContribution: 20_375,
			monthlyRevenue: 105_000_000,
			monthlyPlatformFee: 7_875_000,
			monthlyPackagingCost: 0,
			monthlyOperatingProfit: 16_125_000,
			breakEvenDailyOrders: 74,
			paybackMonths: 8,
			ordersExceedCapacity: false,
			breakEvenExceedsCapacity: false,
			problems: [],
		});
	});

	test("dine-in locks 0% online and delivery locks 100%", () => {
		expect(
			channelFinanceReadout({
				...base,
				channel: "dine_in",
				packagingCostPerOrder: 1_500,
			}),
		).toMatchObject({
			onlineShare: 0,
			breakEvenDailyOrders: 66,
			monthlyPlatformFee: 0,
			monthlyPackagingCost: 0,
			monthlyOperatingProfit: 24_000_000,
		});
		expect(
			channelFinanceReadout({ ...base, channel: "delivery" }),
		).toMatchObject({
			onlineShare: 1,
			avgContribution: 14_250,
			breakEvenDailyOrders: 106,
			monthlyPlatformFee: 26_250_000,
			monthlyOperatingProfit: -2_250_000,
			paybackMonths: null,
		});
	});

	test("packaging applies to online orders only", () => {
		expect(
			channelFinanceReadout({ ...base, packagingCostPerOrder: 2_000 }),
		).toMatchObject({
			avgContribution: 19_775,
			monthlyPackagingCost: 1_800_000,
			monthlyOperatingProfit: 14_325_000,
			breakEvenDailyOrders: 76,
		});
	});

	test.each([0, -1])("no threshold or payback with margin %d", (margin) => {
		expect(
			channelFinanceReadout({
				...base,
				channel: "dine_in",
				baseVariableCost: base.price - margin,
			}),
		).toMatchObject({
			avgContribution: margin,
			monthlyOperatingProfit: margin * 3_000 - base.monthlyFixedCost,
			breakEvenDailyOrders: null,
			paybackMonths: null,
			problems: ["contribution"],
		});
	});

	test.each([0, -1, 31.5, 32])("rejects invalid open days %d", (openDays) => {
		expect(channelFinanceReadout({ ...base, openDays })).toMatchObject({
			breakEvenDailyOrders: null,
			paybackMonths: null,
			problems: ["days"],
		});
	});

	test("positive margin with a loss produces no payback", () => {
		expect(channelFinanceReadout({ ...base, dailyOrders: 73 })).toMatchObject({
			breakEvenDailyOrders: 74,
			monthlyOperatingProfit: -378_750,
			paybackMonths: null,
		});
	});

	test("capacity warnings preserve the entered sales projection", () => {
		expect(
			channelFinanceReadout({ ...base, maxOrdersPerDay: 80 }),
		).toMatchObject({
			ordersExceedCapacity: true,
			breakEvenExceedsCapacity: false,
			monthlyOperatingProfit: 16_125_000,
		});
		expect(
			channelFinanceReadout({
				...base,
				dailyOrders: 70,
				maxOrdersPerDay: 70,
			}),
		).toMatchObject({
			ordersExceedCapacity: false,
			breakEvenExceedsCapacity: true,
		});
	});

	test("reports invalid percentages, negative and non-finite inputs", () => {
		const cases = [
			[{ onlineShare: 1.01 }, "online_share"],
			[{ platformFeeRate: -0.01 }, "platform_fee_rate"],
			[{ platformFeeRate: 1.01 }, "platform_fee_rate"],
			[{ monthlyRent: 46_000_000 }, "rent_exceeds_fixed_cost"],
			[{ packagingCostPerOrder: -1 }, "negative"],
			[{ price: 0 }, "price"],
			[{ maxOrdersPerDay: Number.NaN }, "finite"],
			[{ dailyOrders: Number.MAX_VALUE }, "finite"],
		] as const;
		for (const [overrides, problem] of cases) {
			const input = { ...base, ...overrides };
			expect(channelFinanceReadout(input).problems).toEqual([problem]);
			expect(channelRentSensitivity(input)).toBeNull();
		}
	});

	test("rent sensitivity changes total fixed cost one-for-one", () => {
		expect(channelRentSensitivity(base)).toEqual({
			maxRent: 31_125_000,
			rows: [
				{
					rentChangePercent: -20,
					monthlyRent: 12_000_000,
					monthlyFixedCost: 42_000_000,
					breakEvenDailyOrders: 69,
					monthlyOperatingProfit: 19_125_000,
				},
				{
					rentChangePercent: 0,
					monthlyRent: 15_000_000,
					monthlyFixedCost: 45_000_000,
					breakEvenDailyOrders: 74,
					monthlyOperatingProfit: 16_125_000,
				},
				{
					rentChangePercent: 20,
					monthlyRent: 18_000_000,
					monthlyFixedCost: 48_000_000,
					breakEvenDailyOrders: 79,
					monthlyOperatingProfit: 13_125_000,
				},
			],
		});
	});

	test("ceiling adjusts for the profit target and zero rent may be insufficient", () => {
		expect(channelRentSensitivity(base, 10_000_000)?.maxRent).toBe(21_125_000);
		expect(channelRentSensitivity(base, 31_125_000)?.maxRent).toBe(0);
		expect(channelRentSensitivity(base, 32_125_000)?.maxRent).toBe(-1_000_000);
		expect(channelRentSensitivity(base, Number.POSITIVE_INFINITY)).toBeNull();
	});
});
