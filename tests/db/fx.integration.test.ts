import { describe, expect, test } from "bun:test";
import { ratesForPeriod } from "../../src/features/fx/repository";

const run = process.env.RUN_DB_TESTS === "1";

// Requires `bun run fx:import` to have stored at least one SBV snapshot.
describe.skipIf(!run)("FX reference rates", () => {
	test("returns one rate per requested currency with period flag", async () => {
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
