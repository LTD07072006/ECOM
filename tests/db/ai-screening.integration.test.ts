import { describe, expect, test } from "bun:test";
import { runScreening } from "../../src/features/ai/screening";

const run = process.env.RUN_DB_TESTS === "1";

describe.skipIf(!run)("grounded screening on published data", () => {
	test("every result is backed by catalog facts; unknown data is reported, never guessed", async () => {
		const res = await runScreening(
			"Cần 1 ha nhà xưởng ở Bình Dương, không ngập sâu, điện ≥ 20 MVA",
			false,
		);
		expect(res.parser).toBe("rules");
		expect(res.request.provinces).toEqual(["binh duong"]);
		for (const r of res.results) {
			expect(r.parcel.kind).toBe("factory");
			expect(r.parcel.areaM2).toBeGreaterThanOrEqual(10_000);
			expect(r.parcel.provinceCode).toBe("79");
			const power = r.checks.find((c) => c.id === "power");
			// Pilot parks publish no power capacity: must be "unknown", not a made-up pass.
			if (r.parcel.powerCapacityMva === null)
				expect(power?.status).toBe("unknown");
			for (const c of r.checks)
				if (c.status === "pass") expect(c.source).not.toBeNull();
		}
	}, 60_000);
});
