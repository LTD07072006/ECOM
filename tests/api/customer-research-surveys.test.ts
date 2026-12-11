import { expect, test } from "bun:test";
import { POST } from "../../src/app/api/customer-research/surveys/route";
import { SEED_CUSTOMER_RECORDS } from "../../src/features/customer-research/data";

function submit(payload: unknown, contentType = "application/json") {
	return POST(
		new Request("http://127.0.0.1/api/customer-research/surveys", {
			method: "POST",
			headers: { "content-type": contentType },
			body: JSON.stringify(payload),
		}),
	);
}

test("rejects a non-JSON body before touching storage", async () => {
	const response = await submit(
		{ record: SEED_CUSTOMER_RECORDS[0] },
		"text/plain",
	);
	expect(response.status).toBe(415);
});

test("rejects an empty or malformed batch before touching storage", async () => {
	expect((await submit({ records: [] })).status).toBe(400);
	expect(
		(
			await submit({
				record: { ...SEED_CUSTOMER_RECORDS[0], provinceCode: "1" },
			})
		).status,
	).toBe(400);
	expect(
		(
			await submit({
				records: [SEED_CUSTOMER_RECORDS[0]],
				extra: "not allowed",
			})
		).status,
	).toBe(400);
});
