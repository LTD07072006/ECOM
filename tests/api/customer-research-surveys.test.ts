import { expect, test } from "bun:test";
import {
	DELETE,
	POST,
} from "../../src/app/api/customer-research/surveys/route";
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

test("blocks unscoped and seed retirements and cross-origin mutations before storage", async () => {
	const base = "http://127.0.0.1/api/customer-research/surveys";
	for (const code of [
		"seed-001",
		"CR-seed-001",
		"CR-CR-user-x",
		"other",
		"CR-a/b",
		"CR-",
	]) {
		const response = await DELETE(
			new Request(`${base}?code=${code}`, { method: "DELETE" }),
		);
		expect(response.status).toBe(400);
	}
	for (const method of ["POST", "DELETE"]) {
		const request = new Request(base, {
			method,
			headers: { origin: "https://other.test" },
		});
		expect(
			(await (method === "POST" ? POST(request) : DELETE(request))).status,
		).toBe(403);
	}
});
test("refuses tampered demo records or duplicate identifiers", async () => {
	const seed = SEED_CUSTOMER_RECORDS[0];
	for (const payload of [
		{ record: { ...seed, origin: "user" } },
		{ record: { ...seed, sampleSize: 5 } },
		{ records: [seed, seed] },
	]) {
		expect((await submit(payload)).status).toBe(400);
	}
});
