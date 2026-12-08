import { afterAll, describe, expect, test } from "bun:test";
import { databasePool } from "../../src/db/pool";
import {
	createRfi,
	getRfiByToken,
	getRfiComparison,
	setRfiStatus,
	submitRfiAnswers,
} from "../../src/features/rfi/repository";
import { DEFAULT_RFI_QUESTIONS } from "../../src/features/rfi/types";

const run = process.env.RUN_DB_TESTS === "1";
// Open the pool only when the suite runs, so a plain `bun test` needs no database.
const sql = run ? databasePool() : (undefined as never);
let projectId = "";
let otherProjectId = "";
let firstCandidateId = "";
let secondCandidateId = "";

const prefix = `rfi-integration-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

describe.skipIf(!run)("RFI repository integration", () => {
	test("creates, responds, declines, closes, and scopes RFI data", async () => {
		const projects = await sql<{ project_id: string }[]>`
			insert into market_entry.site_projects
				(name, sector, criteria, owner_actor)
			values (${`${prefix}-project`}, 'retail', '{}', ${prefix})
			returning project_id
		`;
		projectId = projects[0]?.project_id ?? "";
		expect(projectId).toMatch(/^[0-9a-f-]{36}$/);

		const otherProjects = await sql<{ project_id: string }[]>`
			insert into market_entry.site_projects
				(name, sector, criteria, owner_actor)
			values (${`${prefix}-other`}, 'retail', '{}', ${prefix})
			returning project_id
		`;
		otherProjectId = otherProjects[0]?.project_id ?? "";

		const candidates = await sql<{ candidate_id: string; name: string }[]>`
			insert into market_entry.site_project_candidates
				(project_id, name, latitude, longitude, source, created_by)
			values
				(${projectId}, ${`${prefix}-candidate-1`}, 10, 105, 'manual', ${prefix}),
				(${projectId}, ${`${prefix}-candidate-2`}, 11, 106, 'manual', ${prefix})
			returning candidate_id, name
		`;
		firstCandidateId = candidates[0]?.candidate_id ?? "";
		secondCandidateId = candidates[1]?.candidate_id ?? "";

		const created = await createRfi(projectId, prefix, {
			title: `${prefix}-request`,
			questions: DEFAULT_RFI_QUESTIONS,
			dueDate: null,
			candidateIds: [firstCandidateId, secondCandidateId],
		});
		expect(created.links).toHaveLength(2);
		expect(created.links[0]?.token).toMatch(/^[A-Za-z0-9_-]{43}$/);

		const first = created.links.find(
			(link) => link.candidateId === firstCandidateId,
		);
		const second = created.links.find(
			(link) => link.candidateId === secondCandidateId,
		);
		expect(first).toBeDefined();
		expect(second).toBeDefined();
		if (!first || !second) throw new Error("missing RFI links");

		const publicResponse = await getRfiByToken(first.token);
		expect(publicResponse).toMatchObject({
			title: `${prefix}-request`,
			candidateName: `${prefix}-candidate-1`,
			status: "pending",
			closed: false,
		});
		expect(publicResponse).not.toHaveProperty("rfiId");
		expect(publicResponse).not.toHaveProperty("projectId");

		expect(
			await submitRfiAnswers(first.token, {
				site_area_m2: "1200",
				handover_date: "2027-05-10",
			}),
		).toBe("ok");
		expect(await submitRfiAnswers(first.token, {})).toBe("already_responded");
		await expect(
			submitRfiAnswers(second.token, { site_area_m2: "not-a-number" }),
		).rejects.toThrow("invalid_answers");
		expect(await submitRfiAnswers(second.token, {}, true)).toBe("ok");

		const comparison = await getRfiComparison(projectId, created.rfiId);
		expect(comparison?.recipients).toHaveLength(2);
		expect(
			comparison?.recipients.map((recipient) => recipient.status).sort(),
		).toEqual(["declined", "responded"]);
		const answered = comparison?.recipients.find(
			(recipient) => recipient.candidateId === firstCandidateId,
		);
		expect(answered?.answers).toEqual({
			site_area_m2: "1200",
			handover_date: "2027-05-10",
		});

		expect(await setRfiStatus(projectId, created.rfiId, "closed")).toBe(true);
		const fresh = await createRfi(projectId, prefix, {
			title: `${prefix}-closed-request`,
			questions: DEFAULT_RFI_QUESTIONS,
			dueDate: null,
			candidateIds: [firstCandidateId],
		});
		expect(await setRfiStatus(projectId, fresh.rfiId, "closed")).toBe(true);
		expect(await submitRfiAnswers(fresh.links[0]?.token ?? "", {})).toBe(
			"closed",
		);

		expect(await getRfiByToken(`${prefix}-unknown-token`)).toBeNull();
		expect(await getRfiComparison(otherProjectId, created.rfiId)).toBeNull();
	});
});

afterAll(async () => {
	if (!run) return;
	if (projectId)
		await sql`delete from market_entry.site_projects where project_id = ${projectId}`;
	if (otherProjectId)
		await sql`delete from market_entry.site_projects where project_id = ${otherProjectId}`;
});
