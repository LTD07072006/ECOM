import { expect, test } from "bun:test";
import { POST } from "../../src/app/api/observability/journey/route";

test("accepts a bounded journey metric without exposing request contents", async () => {
	const response = await POST(
		new Request("http://localhost/api/observability/journey", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				type: "journey_performance",
				journey: "map-compare-report",
				totalMs: 900,
				stages: { map: 100, compare: 250, report: 550 },
				completed: true,
				occurredAt: Date.now(),
			}),
		}),
	);

	expect(response.status).toBe(202);
	expect(await response.json()).toEqual({ data: { accepted: true } });
});

test("rejects journey payloads outside the timing contract", async () => {
	const response = await POST(
		new Request("http://localhost/api/observability/journey", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ type: "journey_performance", totalMs: -1 }),
		}),
	);

	expect(response.status).toBe(400);
});
