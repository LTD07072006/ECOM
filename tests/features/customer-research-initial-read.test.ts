import { describe, expect, test } from "bun:test";
import { settleWithin } from "../../src/features/customer-research/initial-read";

describe("customer-research initial read", () => {
	test("falls back when the PostGIS read exceeds the deadline", async () => {
		const fallback = { mode: "unavailable" as const, records: [] };
		const started = performance.now();
		const result = await settleWithin<typeof fallback>(
			new Promise<never>(() => {}),
			fallback,
			20,
		);

		expect(result).toEqual(fallback);
		expect(performance.now() - started).toBeLessThan(1_000);
	});

	test("passes through a read that settles before the deadline", async () => {
		const value = { mode: "database" as const, records: [] };
		expect(await settleWithin(Promise.resolve(value), value, 50)).toEqual(
			value,
		);
	});
});
