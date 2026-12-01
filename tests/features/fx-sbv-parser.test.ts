import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { parseSbvRatesPage, viNumber } from "../../src/features/fx/sbv-parser";

const html = readFileSync("tests/fixtures/sbv-rates.html", "utf8");

test("parses vi-VN numbers", () => {
	expect(viNumber("25.682")).toBe(25682);
	expect(viNumber("28.103,10")).toBe(28103.1);
	expect(viNumber("1,40")).toBe(1.4);
});

test("parses the SBV central USD rate and weekly cross rates", () => {
	const rates = parseSbvRatesPage(html);
	const usd = rates.find((r) => r.rateType === "sbv_central");
	expect(usd).toMatchObject({
		currency: "USD",
		vndPerUnit: 25682,
		validFrom: "2026-11-30",
		documentNo: "492/TB-NHNN",
	});
	const cross = (c: string) =>
		rates.find((r) => r.rateType === "sbv_tax_cross" && r.currency === c);
	expect(cross("EUR")).toMatchObject({
		vndPerUnit: 28103.1,
		validFrom: "2026-11-26",
		validTo: "2026-12-02",
	});
	expect(cross("JPY")?.vndPerUnit).toBe(161.22);
	expect(cross("KRW")?.vndPerUnit).toBe(19.1);
	expect(cross("CNY")?.vndPerUnit).toBe(3850.1);
});

test("returns no rates for an unrelated page", () => {
	expect(parseSbvRatesPage("<html><body>Lỗi</body></html>")).toEqual([]);
});
