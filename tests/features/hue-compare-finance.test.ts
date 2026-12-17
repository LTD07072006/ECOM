/**
 * So sánh mặt bằng — phép tính hòa vốn và điều kiện đảo thứ hạng.
 *
 * Every figure here is arithmetic on inputs a user types; the module never
 * supplies a rent, a price or a forecast. Two blocks: the documented rule on
 * small fixtures (ceiling, contribution stop, days stop, max rent, payback,
 * reversal), and the draft parser that decides which typed strings may be
 * published as numbers.
 */

import { describe, expect, test } from "bun:test";
import {
	type CompareFinance,
	draftGaps,
	financeReadout,
	parseFinanceDraft,
	rankFinance,
	reversalBetween,
} from "../../src/features/hue/compare-finance";

/** A: 60 orders a day at 22,000 đ contribution, 32 M fixed a month. */
const siteA: CompareFinance = {
	rent: 12_000_000,
	fitOut: 120_000_000,
	payroll: 15_000_000,
	utilities: 3_000_000,
	operations: 2_000_000,
	price: 35_000,
	variableCost: 13_000,
	days: 30,
	orders: 60,
};

/** B: higher price, higher fixed cost, five fewer orders a day. */
const siteB: CompareFinance = {
	rent: 20_000_000,
	fitOut: 200_000_000,
	payroll: 18_000_000,
	utilities: 4_000_000,
	operations: 3_000_000,
	price: 40_000,
	variableCost: 15_000,
	days: 30,
	orders: 55,
};

describe("hòa vốn trên đầu vào người dùng nhập", () => {
	test("A: chi phí cố định tháng bỏ fit-out một lần", () => {
		const readout = financeReadout(siteA);
		expect(readout.usable).toBe(true);
		expect(readout.monthlyFixed).toBe(32_000_000);
		expect(readout.contribution).toBe(22_000);
	});

	test("A: đơn hòa vốn mỗi ngày làm tròn lên", () => {
		const readout = financeReadout(siteA);
		// 32.000.000 / 22.000 / 30 = 48,48 đơn/ngày.
		expect(readout.breakEvenMonth).toBeCloseTo(32_000_000 / 22_000, 6);
		expect(readout.breakEvenPerDay).toBe(49);
	});

	test("đúng mốc chia hết thì không cộng thêm một đơn", () => {
		// 22.000 × 30 × 48 + 20.000.000 = 51.680.000 thu, đúng 48 đơn/ngày.
		const exact = financeReadout({ ...siteA, rent: 11_680_000 });
		expect(exact.breakEvenPerDay).toBe(48);
		const over = financeReadout({ ...siteA, rent: 11_680_001 });
		expect(over.breakEvenPerDay).toBe(49);
	});

	test("A: thặng dư tháng, thuê tối đa và khoản dư thuê", () => {
		const readout = financeReadout(siteA);
		expect(readout.surplusMonth).toBe(7_600_000);
		expect(readout.maxRent).toBe(19_600_000);
		expect(readout.rentHeadroom).toBe(7_600_000);
		expect(readout.paybackMonths).toBeCloseTo(120_000_000 / 7_600_000, 6);
	});

	test("B: lỗ ở mức đơn đã nhập, thuê tối đa thấp hơn thuê đang trả", () => {
		const readout = financeReadout(siteB);
		expect(readout.breakEvenPerDay).toBe(60);
		expect(readout.surplusMonth).toBe(-3_750_000);
		expect(readout.maxRent).toBe(16_250_000);
		expect(readout.rentHeadroom).toBe(-3_750_000);
		expect(readout.paybackMonths).toBeNull();
	});

	test("thiếu đầu vào thì dừng, không đoán số", () => {
		expect(financeReadout({ ...siteA, price: 0 }).problems).toEqual(["price"]);
		expect(financeReadout({ ...siteA, price: 0 }).breakEvenPerDay).toBeNull();
		expect(financeReadout({ ...siteA, variableCost: 35_000 }).problems).toEqual(
			["contribution"],
		);
		expect(financeReadout({ ...siteA, days: 0 }).problems).toEqual(["days"]);
		expect(financeReadout({ ...siteA, utilities: -1 }).problems).toEqual([
			"negative",
		]);
		expect(financeReadout({ ...siteA, rent: Number.NaN }).problems).toEqual([
			"finite",
		]);
	});

	test("chi phí cố định bằng 0 thì hòa vốn 0 đơn, không chia cho 0", () => {
		const readout = financeReadout({
			...siteA,
			rent: 0,
			payroll: 0,
			utilities: 0,
			operations: 0,
		});
		expect(readout.breakEvenPerDay).toBe(0);
		expect(readout.maxRent).toBe(39_600_000);
	});
});

describe("xếp hạng và điều kiện đảo", () => {
	test("A đứng trước B theo khoản dư thuê", () => {
		const ranking = rankFinance([financeReadout(siteA), financeReadout(siteB)]);
		expect(ranking.order).toEqual([0, 1]);
		expect(ranking.rank).toEqual([1, 2]);
		expect(ranking.leaders).toEqual([0]);
		expect(ranking.complete).toBe(2);
		expect(
			rankFinance([financeReadout(siteB), financeReadout(siteA)]).order,
		).toEqual([1, 0]);
	});

	test("một điểm đủ đầu vào thì chưa có bảng xếp hạng", () => {
		// One site is not a comparison: no order, no rank and no leader.
		expect(rankFinance([financeReadout(siteA)])).toEqual({
			order: [],
			rank: [null],
			leaders: [],
			complete: 1,
		});
		expect(rankFinance([])).toEqual({
			order: [],
			rank: [],
			leaders: [],
			complete: 0,
		});
	});

	test("bỏ điểm không dùng được khỏi bảng xếp hạng", () => {
		const broken = financeReadout({ ...siteB, days: 0 });
		const ranking = rankFinance([broken, financeReadout(siteA)]);
		expect(ranking.order).toEqual([]);
		expect(ranking.rank).toEqual([null, null]);
		expect(ranking.leaders).toEqual([]);
		expect(ranking.complete).toBe(1);
	});

	test("khoản dư thuê bằng nhau chia cùng hạng, hạng sau nhảy cóc", () => {
		const first = financeReadout(siteA);
		// Rent +1.000.000 and payroll −1.000.000 leave the same rent headroom.
		const tied = financeReadout({
			...siteA,
			rent: siteA.rent + 1_000_000,
			payroll: siteA.payroll - 1_000_000,
		});
		const behind = financeReadout({ ...siteA, rent: siteA.rent + 5_000_000 });
		const ranking = rankFinance([first, tied, behind]);
		expect(ranking.order).toEqual([0, 1, 2]);
		expect(ranking.rank).toEqual([1, 1, 3]);
		expect(ranking.leaders).toEqual([0, 1]);
		expect(ranking.complete).toBe(3);
	});

	test("đảo theo mức thuê và theo số đơn mỗi ngày", () => {
		const reversal = reversalBetween(siteA, siteB);
		expect(reversal).not.toBeNull();
		// A hơn 3.350.000 đ thuê tối đa nhưng trả ít hơn 8.000.000 đ thuê tháng:
		// chỉ đảo khi thuê cùng giảm 141,875%, tức ngoài khoảng thuê ≥ 0.
		expect(reversal?.rentPercent).toBeCloseTo(-141.875, 6);
		// Ở 144,44 đơn/ngày cả hai bằng nhau; vượt mức đó B dẫn vì biên cao hơn.
		expect(reversal?.ordersPerDay).toBeCloseTo(144.444_444, 5);
	});

	test("không đảo khi thuê bằng nhau, hoặc khi biên mỗi ngày bằng nhau", () => {
		expect(
			reversalBetween(siteA, { ...siteB, rent: siteA.rent })?.rentPercent,
		).toBeNull();
		expect(
			reversalBetween(siteA, {
				...siteB,
				price: siteB.variableCost + 22_000,
			})?.ordersPerDay,
		).toBeNull();
	});

	test("thiếu đầu vào thì không trả điều kiện đảo", () => {
		expect(reversalBetween(siteA, { ...siteB, price: 0 })).toBeNull();
	});
});

describe("bản nháp người dùng gõ", () => {
	const draft = {
		rent: "12000000",
		fitOut: "120000000",
		payroll: "15000000",
		utilities: "3000000",
		operations: "2000000",
		price: "35000",
		variableCost: "13000",
		days: "30",
		orders: "60",
	};

	test("ô số đọc thành đồng", () => {
		expect(parseFinanceDraft(draft)).toEqual(siteA);
	});

	test("ô trống hoặc chữ thì chưa xuất bản được", () => {
		expect(parseFinanceDraft({ ...draft, rent: "" })).toBeNull();
		expect(parseFinanceDraft({ ...draft, price: "ba mươi" })).toBeNull();
		expect(draftGaps({ ...draft, rent: "", orders: " " })).toEqual([
			"rent",
			"orders",
		]);
		expect(draftGaps(draft)).toEqual([]);
	});

	test("số âm đọc được nhưng bị chặn ở phép tính", () => {
		expect(parseFinanceDraft({ ...draft, rent: "-5" })?.rent).toBe(-5);
		expect(
			financeReadout(
				parseFinanceDraft({ ...draft, rent: "-5" }) as CompareFinance,
			).problems,
		).toEqual(["negative"]);
	});
});
