import { expect, test } from "bun:test";
import { GET as listRfis } from "../../src/app/api/projects/[projectId]/rfis/route";
import { GET as getResponse } from "../../src/app/api/rfi-responses/[token]/route";
import { POST as postResponse } from "../../src/app/api/rfi-responses/[token]/route";

test("RFI list requires project authentication", async () => {
	const response = await listRfis(
		new Request(
			"http://localhost/api/projects/00000000-0000-4000-8000-000000000000/rfis",
		),
		{
			params: Promise.resolve({
				projectId: "00000000-0000-4000-8000-000000000000",
			}),
		},
	);
	expect(response.status).toBe(401);
});

test("RFI list validates project UUID before access", async () => {
	const response = await listRfis(
		new Request("http://localhost/api/projects/not-a-uuid/rfis"),
		{
			params: Promise.resolve({ projectId: "not-a-uuid" }),
		},
	);
	expect(response.status).toBe(400);
});

test("RFI response rejects malformed token without database access", async () => {
	const response = await getResponse(
		new Request("http://localhost/api/rfi-responses/not-valid"),
		{
			params: Promise.resolve({ token: "not-valid" }),
		},
	);
	expect(response.status).toBe(404);
});

test("RFI response rejects non-JSON body before database access", async () => {
	const token = "a".repeat(43);
	const response = await postResponse(
		new Request(`http://localhost/api/rfi-responses/${token}`, {
			method: "POST",
			headers: { "content-type": "text/plain" },
			body: "answers=test",
		}),
		{ params: Promise.resolve({ token }) },
	);
	expect(response.status).toBe(415);
});
