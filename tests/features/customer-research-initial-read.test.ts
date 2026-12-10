import { describe, expect, test } from "bun:test";
import { readInitialCustomerResearch } from "../../src/features/customer-research/initial-read";

describe("customer research initial read", () => {
	test("rejects untrusted ingress before reading PostGIS", async () => {
		const previous = process.env.ECOM_TRUSTED_PROXY_TOKEN;
		process.env.ECOM_TRUSTED_PROXY_TOKEN = "a".repeat(43);
		try {
			expect(await readInitialCustomerResearch(new Headers())).toEqual({
				mode: "unavailable",
				records: [],
			});
		} finally {
			if (previous === undefined) delete process.env.ECOM_TRUSTED_PROXY_TOKEN;
			else process.env.ECOM_TRUSTED_PROXY_TOKEN = previous;
		}
	});
});
