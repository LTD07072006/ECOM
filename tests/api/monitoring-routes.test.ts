import { expect, test } from "bun:test";
import { GET as getNotifications } from "../../src/app/api/projects/[projectId]/notifications/route";
import { GET as getSavedSearches } from "../../src/app/api/projects/[projectId]/saved-searches/route";

const projectId = "00000000-0000-4000-8000-000000000000";
const params = Promise.resolve({ projectId });

test("monitoring routes require authentication", async () => {
	const request = new Request(
		`http://localhost/api/projects/${projectId}/notifications`,
	);
	const response = await getNotifications(request, { params });
	expect(response.status).toBe(401);
});

test("saved searches require authentication", async () => {
	const request = new Request(
		`http://localhost/api/projects/${projectId}/saved-searches`,
	);
	const response = await getSavedSearches(request, { params });
	expect(response.status).toBe(401);
});

test("monitoring routes validate project UUID before access", async () => {
	const invalidParams = Promise.resolve({ projectId: "not-a-uuid" });
	const request = new Request(
		"http://localhost/api/projects/not-a-uuid/notifications",
	);
	const response = await getNotifications(request, { params: invalidParams });
	expect(response.status).toBe(400);
});
