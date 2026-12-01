import { expect, test } from "bun:test";
import {
	convertFromVnd,
	formatMultiCurrency,
	periodBounds,
} from "../../src/features/fx/convert";

test("period labels map to calendar bounds", () => {
	expect(periodBounds("2024")).toEqual({
		start: "2024-01-01",
		end: "2024-12-31",
	});
	expect(periodBounds("2024-Q1")).toEqual({
		start: "2024-01-01",
		end: "2024-03-31",
	});
	expect(periodBounds("2024-02")).toEqual({
		start: "2024-02-01",
		end: "2024-02-29",
	});
	expect(periodBounds("2024-13")).toBeNull();
	expect(periodBounds("abc")).toBeNull();
});

test("converts and formats VND with period-matched rates", () => {
	const rates = [
		{ currency: "USD", vndPerUnit: 25000 },
		{ currency: "JPY", vndPerUnit: 160, exactPeriod: false },
	];
	expect(convertFromVnd(2_500_000, rates)[0]).toEqual({
		currency: "USD",
		amount: 100,
		exactPeriod: true,
	});
	expect(formatMultiCurrency(2_500_000, rates, "en")).toBe(
		"2,500,000 VND · ≈ 100 USD · ~ 15,625 JPY",
	);
	expect(convertFromVnd(1, [{ currency: "USD", vndPerUnit: 0 }])).toEqual([]);
});

test("recognises VND units and FX period labels", async () => {
	const { vndUnit, fxPeriodLabel } = await import(
		"../../src/features/fx/convert"
	);
	expect(vndUnit("million VND/person")).toEqual({
		multiplier: 1e6,
		suffix: "/person",
	});
	expect(vndUnit("billion VND")).toEqual({ multiplier: 1e9, suffix: "" });
	expect(vndUnit("VND")).toEqual({ multiplier: 1, suffix: "" });
	expect(vndUnit("million USD")).toBeNull();
	expect(vndUnit("%")).toBeNull();
	expect(fxPeriodLabel("2025-01-01", "2025-12-31")).toBe("2025");
	expect(fxPeriodLabel("2025-07-01", "2025-09-30")).toBe("2025-07");
});
