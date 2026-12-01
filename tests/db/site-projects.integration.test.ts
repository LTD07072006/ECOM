import { afterAll, describe, expect, test } from "bun:test";
import { databasePool } from "../../src/db/pool";
import {
	addCandidates,
	createProject,
	createSnapshot,
	createSurvey,
	deleteProject,
	getCandidate,
	getProject,
	getSnapshot,
	listCandidates,
	listMembers,
	listProjects,
	listSnapshots,
	listSurveys,
	removeMember,
	upsertMember,
} from "../../src/features/projects/repository";

const run = process.env.RUN_DB_TESTS === "1";
describe.skipIf(!run)("site project repository", () => {
	const ownerActor = "r1-test-owner";
	const otherActor = "r1-test-other";
	const prefix = `r1-test-${crypto.randomUUID()}`;
	const projectIds: string[] = [];

	afterAll(async () => {
		if (projectIds.length === 0) return;
		const sql = databasePool();
		await sql`
			delete from market_entry.site_projects
			where project_id in ${sql(projectIds)}
		`;
	});

	test("scopes project data, protects owners, and deduplicates parcel candidates", async () => {
		const sql = databasePool();
		const [parcel] = await sql<{ parcel_id: string }[]>`
			select p.parcel_id
			from market_entry.industrial_parcels p
			join market_entry.industrial_parks k on k.park_id = p.park_id
			where k.code = 'PILOT_A' and p.code = 'A-01'
		`;
		if (!parcel)
			throw new Error("No seeded industrial parcel PILOT_A/A-01 found.");

		const project = await createProject(ownerActor, {
			name: `${prefix} primary`,
			sector: "logistics",
			criteria: { provinceCodes: ["DN"] },
		});
		projectIds.push(project.id);
		expect(await getProject(project.id, ownerActor)).toEqual(project);
		expect(project.role).toBe("owner");
		expect(await getProject(project.id, otherActor)).toBeNull();
		expect((await listProjects(otherActor)).map(({ id }) => id)).not.toContain(
			project.id,
		);

		await upsertMember(project.id, ownerActor, `${prefix}-editor`, "editor");
		await upsertMember(project.id, ownerActor, `${prefix}-viewer`, "viewer");
		await upsertMember(project.id, otherActor, ownerActor, "viewer");
		expect(await removeMember(project.id, ownerActor)).toBe(false);
		expect(await listMembers(project.id)).toEqual([
			expect.objectContaining({
				actor: ownerActor,
				role: "owner",
				invitedBy: ownerActor,
			}),
			expect.objectContaining({ actor: `${prefix}-editor`, role: "editor" }),
			expect.objectContaining({ actor: `${prefix}-viewer`, role: "viewer" }),
		]);

		const candidateInput = {
			name: `${prefix} parcel`,
			address: null,
			lat: 16.067812,
			lng: 108.220833,
			source: "parcel" as const,
			parcelId: parcel.parcel_id,
		};
		const [candidate, ...extraCandidates] = await addCandidates(
			project.id,
			ownerActor,
			[candidateInput],
		);
		expect(candidate).toMatchObject(candidateInput);
		expect(extraCandidates).toEqual([]);
		expect(
			await addCandidates(project.id, ownerActor, [candidateInput]),
		).toEqual([]);

		const manual = {
			...candidateInput,
			source: "manual" as const,
			parcelId: null,
		};
		await expect(
			addCandidates(project.id, ownerActor, [manual, { ...manual, lat: 0 }]),
		).rejects.toMatchObject({ code: "23514" }); // check_violation
		expect(await listCandidates(project.id)).toEqual([candidate]);

		const secondProject = await createProject(otherActor, {
			name: `${prefix} secondary`,
			sector: "retail",
			criteria: {},
		});
		projectIds.push(secondProject.id);
		const [otherCandidate] = await addCandidates(secondProject.id, otherActor, [
			candidateInput,
		]);
		expect(otherCandidate?.projectId).toBe(secondProject.id);
		expect(await getCandidate(project.id, otherCandidate.id)).toBeNull();
		const surveyInput = {
			scheduledFor: "2026-12-01T16:00:00+07:00",
			note: null,
		};
		await expect(
			createSurvey(project.id, ownerActor, {
				...surveyInput,
				candidateId: otherCandidate.id,
			}),
		).rejects.toThrow("candidate_not_in_project");
		const survey = await createSurvey(project.id, ownerActor, {
			...surveyInput,
			candidateId: candidate.id,
		});
		expect(survey).toMatchObject({
			candidateId: candidate.id,
			candidateName: candidate.name,
			scheduledFor: "2026-12-01T09:00:00.000Z",
		});
		expect(await listSurveys(project.id)).toEqual([survey]);

		const snapshot = await createSnapshot(
			project.id,
			ownerActor,
			`${prefix} snapshot`,
		);
		expect((await getSnapshot(project.id, snapshot.id))?.payload).toMatchObject(
			{
				project: { criteria: project.criteria },
				candidates: [candidate],
			},
		);
		expect(await getSnapshot(secondProject.id, snapshot.id)).toBeNull();

		expect(await deleteProject(secondProject.id)).toBe(true);
		expect(await deleteProject(project.id)).toBe(true);
		expect(await getProject(project.id, ownerActor)).toBeNull();
		expect(await listMembers(project.id)).toEqual([]);
		expect(await listCandidates(project.id)).toEqual([]);
		expect(await listSurveys(project.id)).toEqual([]);
		expect(await listSnapshots(project.id)).toEqual([]);
	});
});
