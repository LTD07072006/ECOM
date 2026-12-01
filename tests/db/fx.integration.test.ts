import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { ratesForPeriod, upsertRates } from "../../src/features/fx/repository";
import { parseSbvRatesPage } from "../../src/features/fx/sbv-parser";

const run = process.env.RUN_DB_TESTS === "1";

// Seed from the pinned SBV fixture so release tests do not depend on the live site.
describe.skipIf(!run)("FX reference rates", () => {
	test("returns one rate per requested currency with period flag", async () => {
		const fixture = readFileSync("tests/fixtures/sbv-rates.html", "utf8");
		await upsertRates(parseSbvRatesPage(fixture));
		const rates = await ratesForPeriod("2000-01-01", "2000-12-31", [
			"USD",
			"JPY",
		]);
		expect(rates.map((r) => r.currency)).toEqual(["JPY", "USD"]);
		for (const r of rates) {
			expect(r.vndPerUnit).toBeGreaterThan(0);
			expect(r.exactPeriod).toBe(false);
			expect(r.sourceUrl).toStartWith("https://");
		}
		expect(rates.find((r) => r.currency === "USD")?.rateType).toBe(
			"sbv_central",
		);
	});
});
