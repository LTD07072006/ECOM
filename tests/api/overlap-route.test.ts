import { expect, test } from "bun:test";
import { GET } from "../../src/app/api/projects/[projectId]/overlap/route";

test("overlap requires operator identity", async () => {
	const response = await GET(
		new Request(
			"http://localhost/api/projects/00000000-0000-4000-8000-000000000001?candidateId=00000000-0000-4000-8000-000000000002",
		),
		{
			params: Promise.resolve({
				projectId: "00000000-0000-4000-8000-000000000001",
			}),
		},
	);
	expect(response.status).toBe(401);
});

test("overlap validates project UUID before database access", async () => {
	const response = await GET(
		new Request(
			"http://localhost/api/projects/not-a-uuid?candidateId=00000000-0000-4000-8000-000000000002",
		),
		{ params: Promise.resolve({ projectId: "not-a-uuid" }) },
	);
	expect(response.status).toBe(400);
});
