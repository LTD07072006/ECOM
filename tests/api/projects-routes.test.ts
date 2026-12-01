import { expect, test } from "bun:test";
import { GET as listProjects } from "../../src/app/api/projects/route";
import { GET as getProject } from "../../src/app/api/projects/[projectId]/route";
import {
	DELETE as deleteMember,
	GET as getMembers,
} from "../../src/app/api/projects/[projectId]/members/route";
import {
	DELETE as deleteCandidate,
	GET as getCandidates,
} from "../../src/app/api/projects/[projectId]/candidates/route";
import {
	GET as getSnapshots,
	POST as createSnapshot,
} from "../../src/app/api/projects/[projectId]/snapshots/route";
import {
	DELETE as deleteReferencePoint,
	GET as getReferencePoints,
} from "../../src/app/api/projects/[projectId]/reference-points/route";
import {
	GET as getSurveys,
	POST as createSurvey,
} from "../../src/app/api/projects/[projectId]/surveys/route";
import { POST as createProject } from "../../src/app/api/projects/route";

test("project list requires operator identity", async () => {
	const response = await listProjects(
		new Request("http://localhost/api/projects"),
	);
	expect(response.status).toBe(401);
});

test("project detail validates UUID before checking access", async () => {
	const response = await getProject(
		new Request("http://localhost/api/projects/not-a-uuid"),
		{ params: Promise.resolve({ projectId: "not-a-uuid" }) },
	);
	expect(response.status).toBe(400);
});

test("project creation rejects unauthenticated requests before body parsing", async () => {
	const response = await createProject(
		new Request("http://localhost/api/projects", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ name: "x" }),
		}),
	);
	expect(response.status).toBe(401);
});

const validProjectId = "00000000-0000-4000-8000-000000000000";

test("project-scoped GET routes require authentication", async () => {
	const handlers = [
		getMembers,
		getCandidates,
		getSnapshots,
		getSurveys,
		getReferencePoints,
	];
	for (const handler of handlers) {
		const response = await handler(
			new Request(`http://localhost/api/projects/${validProjectId}`),
			{ params: Promise.resolve({ projectId: validProjectId }) },
		);
		expect(response.status).toBe(401);
	}
});

test("project-scoped writes require authentication before body parsing", async () => {
	const response = await createSnapshot(
		new Request(`http://localhost/api/projects/${validProjectId}/snapshots`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: "not json",
		}),
		{ params: Promise.resolve({ projectId: validProjectId }) },
	);
	expect(response.status).toBe(401);
});

test("DELETE member rejects an unbounded query before access", async () => {
	const response = await deleteMember(
		new Request(
			`http://localhost/api/projects/${validProjectId}/members?actor=a&actor=b`,
		),
		{ params: Promise.resolve({ projectId: validProjectId }) },
	);
	expect(response.status).toBe(400);
});

test("DELETE candidate validates the query before access", async () => {
	const response = await deleteCandidate(
		new Request(`http://localhost/api/projects/${validProjectId}/candidates`),
		{ params: Promise.resolve({ projectId: validProjectId }) },
	);
	expect(response.status).toBe(400);
});

test("snapshot GET validates snapshotId before access", async () => {
	const response = await getSnapshots(
		new Request(
			`http://localhost/api/projects/${validProjectId}/snapshots?snapshotId=not-a-uuid`,
		),
		{ params: Promise.resolve({ projectId: validProjectId }) },
	);
	expect(response.status).toBe(400);
});

test("DELETE reference point rejects unknown query parameters before access", async () => {
	const response = await deleteReferencePoint(
		new Request(
			`http://localhost/api/projects/${validProjectId}/reference-points?other=value`,
		),
		{ params: Promise.resolve({ projectId: validProjectId }) },
	);
	expect(response.status).toBe(400);
});

test("survey creation validates project UUID before reading the body", async () => {
	const response = await createSurvey(
		new Request("http://localhost/api/projects/not-a-uuid/surveys", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: "not json",
		}),
		{ params: Promise.resolve({ projectId: "not-a-uuid" }) },
	);
	expect(response.status).toBe(400);
});
