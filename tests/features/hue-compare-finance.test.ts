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
	buildCumulativeCashFlow,
	type CompareFinance,
	draftGaps,
	evaluateOrderScenarios,
	financeReadout,
	ordersToMatchOrBeat,
	parseFinanceDraft,
	rankFinance,
	reversalBetween,
	SURPLUS_BASIS_NOTE,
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

/* ------------------------------------------- P1.3: pairwise thresholds */

describe("P1.3 · ngưỡng số đơn đối chiếu (ordersToMatchOrBeat)", () => {
	/** Spec P1.3 reference table: A (rent 10M, fitOut 120M, other fixed 20M, 35k/15k, 30d, 70 orders). */
	const specA: CompareFinance = {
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

	const specB = (orders: number): CompareFinance => ({
		...specA,
		rent: 16_000_000,
		orders,
	});

	test("bảng kiểm thử chuẩn P1.3: A (BE 50, dư 12M, hoàn vốn 10 tháng) vs B = 79 / 80 / 81", () => {
		const readA = financeReadout(specA);
		expect(readA.breakEvenPerDay).toBe(50);
		expect(readA.surplusMonth).toBe(12_000_000);
		expect(readA.paybackMonths).toBe(10);

		const readB79 = financeReadout(specB(79));
		expect(readB79.breakEvenPerDay).toBe(60);
		expect(readB79.surplusMonth).toBe(11_400_000);

		// B = 79 -> B < A đúng 600.000 đ/tháng; cần 80 để bằng và 81 để vượt.
		const at79 = ordersToMatchOrBeat(specB(79), specA);
		expect(at79.usable).toBe(true);
		expect(at79.baselineSurplusMonth).toBe(12_000_000);
		expect(at79.targetCurrentSurplusMonth).toBe(11_400_000);
		expect(at79.currentSurplusDelta).toBe(-600_000);
		expect(at79.exactThreshold).toBe(80);
		expect(at79.ordersToMatch).toBe(80);
		expect(at79.ordersToBeat).toBe(81);
		expect(at79.isExactTieAtMatch).toBe(true);
		expect(at79.targetSurplusAtMatch).toBe(12_000_000);
		expect(at79.targetSurplusAtBeat).toBe(12_600_000);
		expect(at79.bothLosingAtMatch).toBe(false);
		expect(at79.targetLosingAtBeat).toBe(false);
		expect(at79.deltaFromCurrentToMatch).toBe(1);
		expect(at79.deltaFromCurrentToBeat).toBe(2);

		// B = 80 -> đồng hạng chính xác (du_B === du_A === 12.000.000).
		const at80 = ordersToMatchOrBeat(specB(80), specA);
		expect(at80.targetCurrentSurplusMonth).toBe(12_000_000);
		expect(at80.currentSurplusDelta).toBe(0);
		expect(at80.isExactTieAtMatch).toBe(true);
		expect(at80.ordersToMatch).toBe(80);
		expect(at80.ordersToBeat).toBe(81);
		expect(at80.deltaFromCurrentToMatch).toBe(0);
		expect(at80.deltaFromCurrentToBeat).toBe(1);
		expect(financeReadout(specB(80)).paybackMonths).toBe(10);

		// B = 81 -> B vượt A 600.000 đ/tháng; tăng đồng thời tiền thuê +10% làm hai bên hòa nhau (11M vs 11M).
		const at81 = ordersToMatchOrBeat(specB(81), specA);
		expect(at81.targetCurrentSurplusMonth).toBe(12_600_000);
		expect(at81.currentSurplusDelta).toBe(600_000);
		expect(at81.ordersToMatch).toBe(80);
		expect(at81.ordersToBeat).toBe(81);

		const aRentPlus10 = financeReadout({ ...specA, rent: 11_000_000 });
		const b81RentPlus10 = financeReadout({ ...specB(81), rent: 17_600_000 });
		expect(aRentPlus10.surplusMonth).toBe(11_000_000);
		expect(b81RentPlus10.surplusMonth).toBe(11_000_000);
		expect(reversalBetween(specA, specB(81))?.rentPercent).toBeCloseTo(10, 6);
	});

	test("bảo vệ sai số chia số thực (80.00000000000001 không bị làm tròn lên 81)", () => {
		// Floating-point multiplication like 12_000_000 * 1.1 introduces ~2e-9 drift in JS.
		const aFloat: CompareFinance = {
			...specA,
			rent: 10_000_000,
			orders: 70,
		};
		const bFloat: CompareFinance = {
			...specB(80),
			// 16_000_000 + 1e-6 / 600_000 ≈ 80.00000000000167 — within DIVISION_EPS
			rent: 16_000_000 + 1e-7,
		};
		const res = ordersToMatchOrBeat(bFloat, aFloat);
		expect(res.usable).toBe(true);
		expect(res.ordersToMatch).toBe(80);
		expect(res.ordersToBeat).toBe(81);
		expect(res.isExactTieAtMatch).toBe(true);

		// 1 VND higher rent IS a genuine fractional threshold (not epsilon noise).
		const bOneVndMore = ordersToMatchOrBeat(
			{ ...specB(80), rent: 16_000_001 },
			specA,
		);
		expect(bOneVndMore.ordersToMatch).toBe(81);
		expect(bOneVndMore.ordersToBeat).toBe(81);
		expect(bOneVndMore.isExactTieAtMatch).toBe(false);
	});

	test("khác số ngày mở (A=30, B=26) cho ngưỡng phân số và KHÔNG gọi số làm tròn lên là đồng hạng", () => {
		// du_A = 12_000_000, coDinh_B = 36_000_000, ngayMo_B = 26, bien_B = 20_000
		// nguong_B = 48_000_000 / 520_000 = 92.307692...
		const b26: CompareFinance = { ...specB(80), days: 26 };
		const res = ordersToMatchOrBeat(b26, specA);
		expect(res.usable).toBe(true);
		expect(res.exactThreshold).toBeCloseTo(48_000_000 / 520_000, 6);
		expect(res.ordersToMatch).toBe(93);
		expect(res.ordersToBeat).toBe(93);
		expect(res.isExactTieAtMatch).toBe(false);
		expect(res.targetSurplusAtMatch).toBe(93 * 520_000 - 36_000_000);
		expect(res.targetSurplusAtMatch).toBeGreaterThan(12_000_000);
	});

	test("biên đóng góp bằng 0 hoặc âm trả lý do rõ ràng, không trả NaN/Infinity", () => {
		const zeroMargin = ordersToMatchOrBeat(
			{ ...specB(80), price: 35_000, variableCost: 35_000 },
			specA,
		);
		expect(zeroMargin.usable).toBe(false);
		expect(zeroMargin.reason).toBe("non_positive_contribution");
		expect(zeroMargin.explanation?.vi).toContain("Biên đóng góp");
		expect(zeroMargin.ordersToMatch).toBeNull();
		expect(zeroMargin.ordersToBeat).toBeNull();
		expect(zeroMargin.exactThreshold).toBeNull();

		const negMargin = ordersToMatchOrBeat(
			{ ...specB(80), price: 30_000, variableCost: 35_000 },
			specA,
		);
		expect(negMargin.usable).toBe(false);
		expect(negMargin.reason).toBe("non_positive_contribution");
	});

	test("thiếu một điểm trả về không dùng được, không NaN/Infinity", () => {
		const noTarget = ordersToMatchOrBeat(null, specA);
		expect(noTarget.usable).toBe(false);
		expect(noTarget.reason).toBe("missing_target");
		expect(noTarget.ordersToMatch).toBeNull();

		const noBaseline = ordersToMatchOrBeat(specB(80), undefined);
		expect(noBaseline.usable).toBe(false);
		expect(noBaseline.reason).toBe("missing_baseline");
		expect(noBaseline.ordersToBeat).toBeNull();
	});

	test("cả hai đều đang lỗ gắn cờ bothLosingAtMatch / targetLosingAtBeat rõ ràng", () => {
		// A sells 20 orders/day -> 20 * 600k - 30M = -18M (losing)
		const losingA: CompareFinance = { ...specA, orders: 20 };
		// B needs (-18M + 36M) / 600k = 30 orders/day to tie A at -18M, and 31 to beat at -17.4M (still losing!)
		const losingB: CompareFinance = { ...specB(25) };
		const res = ordersToMatchOrBeat(losingB, losingA);
		expect(res.usable).toBe(true);
		expect(res.ordersToMatch).toBe(30);
		expect(res.ordersToBeat).toBe(31);
		expect(res.isExactTieAtMatch).toBe(true);
		expect(res.targetSurplusAtMatch).toBe(-18_000_000);
		expect(res.targetSurplusAtBeat).toBe(-17_400_000);
		expect(res.bothLosingAtMatch).toBe(true);
		expect(res.targetLosingAtBeat).toBe(true);

		// Extreme loss on A where B already beats A even at 0 orders (clamped negative threshold):
		const deepLossA: CompareFinance = {
			...specA,
			rent: 50_000_000,
			orders: 10,
		};
		// du_A = 6M - 70M = -64M; nguong_B = (-64M + 36M) / 600k = -46.67 -> clamped to 0, NOT a tie!
		const clamped = ordersToMatchOrBeat(losingB, deepLossA);
		expect(clamped.ordersToMatch).toBe(0);
		expect(clamped.ordersToBeat).toBe(0);
		expect(clamped.isExactTieAtMatch).toBe(false);
		expect(clamped.bothLosingAtMatch).toBe(true);
		expect(clamped.targetLosingAtBeat).toBe(true);
	});

	test("mức thuê bằng 0 vẫn tính bình thường, không chia cho 0", () => {
		const freeRentA: CompareFinance = { ...specA, rent: 0 };
		const freeRentB: CompareFinance = { ...specB(70), rent: 0 };
		const res = ordersToMatchOrBeat(freeRentB, freeRentA);
		expect(res.usable).toBe(true);
		expect(res.ordersToMatch).toBe(70);
		expect(res.ordersToBeat).toBe(71);
		expect(res.isExactTieAtMatch).toBe(true);
		expect(res.surplusBasisNote.vi).toBe(SURPLUS_BASIS_NOTE.vi);
	});
});

/* --------------------------------- P1.3: cumulative cash flow & scenarios */

describe("P1.3 · dòng tiền tích lũy 12/24/36 tháng & kịch bản trống", () => {
	const specA: CompareFinance = {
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

	test("12 / 24 / 36 tháng không trừ thiết lập hai lần và hoàn vốn đúng tháng 10", () => {
		const cf12 = buildCumulativeCashFlow(specA, 12);
		expect(cf12.usable).toBe(true);
		expect(cf12.points).toHaveLength(13);
		expect(cf12.points[0]).toEqual({
			month: 0,
			operatingCashFlow: -120_000_000,
			cumulativeCashFlow: -120_000_000,
			depositFlow: 0,
			cashHeld: 0,
			cumulativeNetCash: -120_000_000,
		});
		expect(cf12.points[1]?.cumulativeCashFlow).toBe(-108_000_000);
		expect(cf12.points[10]?.cumulativeCashFlow).toBe(0);
		expect(cf12.points[12]?.cumulativeCashFlow).toBe(24_000_000);
		expect(cf12.paybackMonth).toBe(10);
		expect(cf12.exactPaybackMonths).toBe(10);
		expect(cf12.surplusBasisNote.vi).toContain("Thặng dư theo chi phí đã nhập");

		const cf24 = buildCumulativeCashFlow(specA, 24);
		expect(cf24.points).toHaveLength(25);
		expect(cf24.endCumulativeCashFlow).toBe(168_000_000);
		expect(cf24.paybackMonth).toBe(10);

		const cf36 = buildCumulativeCashFlow(specA, 36);
		expect(cf36.points).toHaveLength(37);
		expect(cf36.endCumulativeCashFlow).toBe(312_000_000);
		expect(cf36.paybackMonth).toBe(10);
	});

	test("tách riêng tiền cọc bị giữ (cashHeld) và hoàn cọc cuối kỳ với dòng tiền tích lũy", () => {
		const withDeposit = buildCumulativeCashFlow(specA, 12, {
			deposit: 30_000_000,
		});
		expect(withDeposit.usable).toBe(true);
		expect(withDeposit.depositRefundMonth).toBe(12);
		// Month 0: fitOut deducted once (-120M), deposit held separately (30M), net cash = -150M.
		expect(withDeposit.points[0]?.cumulativeCashFlow).toBe(-120_000_000);
		expect(withDeposit.points[0]?.cashHeld).toBe(30_000_000);
		expect(withDeposit.points[0]?.depositFlow).toBe(-30_000_000);
		expect(withDeposit.points[0]?.cumulativeNetCash).toBe(-150_000_000);
		// Month 11: deposit still held.
		expect(withDeposit.points[11]?.cashHeld).toBe(30_000_000);
		expect(withDeposit.points[11]?.cumulativeCashFlow).toBe(12_000_000);
		expect(withDeposit.points[11]?.cumulativeNetCash).toBe(-18_000_000);
		// Month 12: deposit refunded -> cashHeld = 0, netCash === cumulativeCashFlow.
		expect(withDeposit.points[12]?.depositFlow).toBe(30_000_000);
		expect(withDeposit.points[12]?.cashHeld).toBe(0);
		expect(withDeposit.points[12]?.cumulativeCashFlow).toBe(24_000_000);
		expect(withDeposit.points[12]?.cumulativeNetCash).toBe(24_000_000);

		// Held through entire horizon (depositRefundMonth: null)
		const unrefunded = buildCumulativeCashFlow(specA, 12, {
			deposit: 30_000_000,
			depositRefundMonth: null,
		});
		expect(unrefunded.endCashHeld).toBe(30_000_000);
		expect(unrefunded.endCumulativeCashFlow).toBe(24_000_000);
		expect(unrefunded.endCumulativeNetCash).toBe(-6_000_000);
	});

	test("thặng dư không dương hoặc chưa thu hồi vốn trong kỳ thì paybackMonth luôn là null", () => {
		// Losing site
		const losing = buildCumulativeCashFlow({ ...specA, orders: 40 }, 36);
		expect(losing.usable).toBe(true);
		expect(losing.surplusMonth).toBe(-6_000_000);
		expect(losing.paybackMonth).toBeNull();
		expect(losing.exactPaybackMonths).toBeNull();

		// Break-even (surplus = 0) even with fitOut = 0 -> paybackMonth must still be null!
		const zeroSurplus = buildCumulativeCashFlow(
			{ ...specA, orders: 50, fitOut: 0 },
			12,
		);
		expect(zeroSurplus.surplusMonth).toBe(0);
		expect(zeroSurplus.paybackMonth).toBeNull();

		// Positive surplus (10M/m) with 200M fit-out -> not recovered in 12m, recovered at month 20 in 24m.
		const slowA: CompareFinance = {
			...specA,
			fitOut: 200_000_000,
			rent: 12_000_000, // surplus = 42M - 32M = 10M
		};
		expect(buildCumulativeCashFlow(slowA, 12).paybackMonth).toBeNull();
		expect(buildCumulativeCashFlow(slowA, 24).paybackMonth).toBe(20);
	});

	test("từ chối đầu vào lỗi/cọc âm và không bao giờ tạo NaN hoặc Infinity", () => {
		expect(buildCumulativeCashFlow(null, 12).usable).toBe(false);
		expect(buildCumulativeCashFlow(specA, 12, { deposit: -1 }).reason).toBe(
			"invalid_deposit",
		);
		expect(
			buildCumulativeCashFlow(specA, 12, { deposit: Number.NaN }).reason,
		).toBe("invalid_deposit");
		expect(
			buildCumulativeCashFlow(specA, 12, {
				deposit: 10_000_000,
				depositRefundMonth: 13,
			}).reason,
		).toBe("invalid_refund_month");
	});

	test("kịch bản thấp/cao bỏ trống KHÔNG tự coi là 0", () => {
		const blank = evaluateOrderScenarios(specA, { low: "", high: "   " });
		expect(blank.usable).toBe(true);
		expect(blank.base.status).toBe("ready");
		expect(blank.base.orders).toBe(70);
		expect(blank.base.breaksEven).toBe(true);
		expect(blank.low.status).toBe("blank");
		expect(blank.low.orders).toBeNull();
		expect(blank.low.readout).toBeNull();
		expect(blank.high.status).toBe("blank");
		expect(blank.high.orders).toBeNull();

		// Explicit "0" IS parsed as 0, whereas blank stays blank.
		const explicitZero = evaluateOrderScenarios(specA, {
			low: "0",
			high: "90",
		});
		expect(explicitZero.low.status).toBe("ready");
		expect(explicitZero.low.orders).toBe(0);
		expect(explicitZero.low.breaksEven).toBe(false);
		expect(explicitZero.low.shortfallPerDay).toBe(50);
		expect(explicitZero.high.status).toBe("ready");
		expect(explicitZero.high.orders).toBe(90);
		expect(explicitZero.high.breaksEven).toBe(true);

		// Invalid text/negative values never produce NaN.
		const invalid = evaluateOrderScenarios(specA, {
			low: "-10",
			high: "abc",
		});
		expect(invalid.low.status).toBe("invalid");
		expect(invalid.low.orders).toBeNull();
		expect(invalid.high.status).toBe("invalid");
		expect(invalid.high.orders).toBeNull();
	});
});
