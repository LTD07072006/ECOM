import { expect, test } from "bun:test";
import {
	rowToCandidate,
	rowToProject,
} from "../../src/features/projects/repository";

test("rowToCandidate converts numeric strings and preserves nulls", () => {
	const candidate = rowToCandidate({
		candidate_id: "candidate-1",
		project_id: "project-1",
		name: "Site A",
		address: null,
		latitude: "16.067812",
		longitude: "108.220833",
		source: "manual",
		parcel_id: null,
		note: null,
		created_at: "2026-01-02T03:04:05.000Z",
	});
	expect(candidate).toEqual({
		id: "candidate-1",
		projectId: "project-1",
		name: "Site A",
		address: null,
		lat: 16.067812,
		lng: 108.220833,
		source: "manual",
		parcelId: null,
		note: null,
		createdAt: "2026-01-02T03:04:05.000Z",
	});
});

test("rowToCandidate maps populated optional values", () => {
	const candidate = rowToCandidate({
		candidate_id: "candidate-2",
		project_id: "project-1",
		name: "Site B",
		address: "Da Nang",
		latitude: 16.1,
		longitude: 108.2,
		source: "parcel",
		parcel_id: "parcel-1",
		note: "Review access",
		created_at: new Date("2026-02-03T04:05:06.000Z"),
	});
	expect(candidate.address).toBe("Da Nang");
	expect(candidate.lat).toBe(16.1);
	expect(candidate.lng).toBe(108.2);
	expect(candidate.parcelId).toBe("parcel-1");
	expect(candidate.note).toBe("Review access");
	expect(candidate.createdAt).toBe("2026-02-03T04:05:06.000Z");
});

test("rowToProject maps role, criteria, and ISO dates", () => {
	const project = rowToProject({
		project_id: "project-1",
		name: "Central Vietnam rollout",
		sector: "logistics",
		criteria: { provinceCodes: ["DN"] },
		owner_actor: "operator-1",
		created_at: new Date("2026-01-01T00:00:00.000Z"),
		updated_at: "2026-01-04T19:30:00+07:00",
		role: "editor",
	});
	expect(project).toEqual({
		id: "project-1",
		name: "Central Vietnam rollout",
		sector: "logistics",
		criteria: { provinceCodes: ["DN"] },
		ownerActor: "operator-1",
		createdAt: "2026-01-01T00:00:00.000Z",
		updatedAt: "2026-01-04T12:30:00.000Z",
		role: "editor",
	});
});
