import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomBytes, randomUUID } from "node:crypto";
import { POST } from "../../src/app/api/projects/[projectId]/candidates/import/route";
import { databasePool } from "../../src/db/pool";
import { PROJECT_CANDIDATE_LIMIT } from "../../src/features/projects/candidates";
import {
	addCandidates,
	createProject,
	deleteProject,
	listCandidates,
} from "../../src/features/projects/repository";

const run = process.env.RUN_DB_TESTS === "1";

if (run) {
	const database = new URL(process.env.DATABASE_URL ?? "");
	if (
		database.hostname !== "127.0.0.1" ||
		!/^\/ecom_inquiry_it_[a-z0-9_]+$/.test(database.pathname)
	) {
		throw new Error(
			"Refusing to run candidate import integration tests outside a disposable loopback ecom_inquiry_it_* database.",
		);
	}
}

const csvFor = (rows: string[]) =>
	["name,address,lat,lng", ...rows].join("\r\n");

function commitRequest(
	projectId: string,
	token: string,
	csv: string,
	commit: boolean,
) {
	return POST(
		new Request(
			`http://localhost/api/projects/${projectId}/candidates/import`,
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ csv, commit }),
			},
		),
		{ params: Promise.resolve({ projectId }) },
	);
}

type ImportResponse = {
	data?: {
		rows: Array<{
			line: number;
			ok: boolean;
			duplicateOf?: "file" | "project" | null;
			duplicateLine?: number;
		}>;
		summary: { valid: number; invalid: number; duplicates: number };
		inserted?: number;
	};
	error?: string;
};

describe.skipIf(!run)("candidate CSV import route", () => {
	let previousOperators: string | undefined;
	const token = randomBytes(32).toString("base64url");
	const actor = `swd-d-${randomUUID().slice(0, 8)}`;
	const projectIds: string[] = [];

	beforeAll(() => {
		previousOperators = process.env.ECOM_OPERATORS;
		process.env.ECOM_OPERATORS = JSON.stringify([
			{ id: actor, role: "steward", token },
		]);
	});

	afterAll(async () => {
		if (previousOperators === undefined) delete process.env.ECOM_OPERATORS;
		else process.env.ECOM_OPERATORS = previousOperators;
		if (projectIds.length === 0) return;
		const sql = databasePool();
		await sql`
			delete from market_entry.site_projects
			where project_id in ${sql(projectIds)}
		`;
	});

	async function createFixtureProject(label: string) {
		const project = await createProject(actor, {
			name: `swd-d ${label} ${randomUUID().slice(0, 8)}`,
			sector: "logistics",
			criteria: {},
		});
		projectIds.push(project.id);
		return project;
	}

	test("two concurrent identical commits insert exactly one row", async () => {
		const project = await createFixtureProject("race");
		const csv = csvFor(["Race site,,10.75,106.65"]);

		let releaseHolder = () => {};
		const releaseSignal = new Promise<void>((resolve) => {
			releaseHolder = resolve;
		});
		let holderHeld = () => {};
		const heldSignal = new Promise<void>((resolve) => {
			holderHeld = resolve;
		});
		let holderPid = 0;

		const holder = databasePool().begin(async (sql) => {
			await sql`
				select project_id from market_entry.site_projects
				where project_id = ${project.id} for update
			`;
			const [row] = await sql<{ pid: number }[]>`
				select pg_backend_pid() as pid
			`;
			holderPid = Number(row?.pid ?? 0);
			holderHeld();
			await releaseSignal;
		});

		try {
			await heldSignal;
			expect(holderPid).toBeGreaterThan(0);

			const first = commitRequest(project.id, token, csv, true);
			const second = commitRequest(project.id, token, csv, true);

			// Bounded barrier: both route transactions must be queued behind the
			// transaction that holds the project row lock before we release it.
			// PostgreSQL reports the nearest holder in the wait queue, so follow the
			// blocking chain back to the lock holder.
			const blocked = new Set<number>();
			const deadline = Date.now() + 2_000;
			while (blocked.size < 2) {
				if (Date.now() > deadline)
					throw new Error(
						`Only ${blocked.size} import transactions waited on the project row lock holder ${holderPid}.`,
					);
				const rows = await databasePool()<
					{
						pid: number;
						blockers: number[];
					}[]
				>`
					select pid, pg_blocking_pids(pid) as blockers
					from pg_stat_activity
					where datname = current_database() and pid <> pg_backend_pid()
				`;
				const blockersByPid = new Map(
					rows.map((row) => [Number(row.pid), row.blockers.map(Number)]),
				);
				const waitsOnHolder = (
					pid: number,
					seen = new Set<number>(),
				): boolean => {
					const blockers = blockersByPid.get(pid) ?? [];
					if (blockers.includes(holderPid)) return true;
					return blockers.some(
						(blocker) =>
							!seen.has(blocker) &&
							seen.add(blocker) &&
							waitsOnHolder(blocker, seen),
					);
				};
				for (const row of blockersByPid.keys())
					if (row !== holderPid && waitsOnHolder(row)) blocked.add(row);
				if (blocked.size < 2)
					await new Promise((resolve) => setTimeout(resolve, 20));
			}

			releaseHolder();
			await holder;
			const responses = await Promise.all([first, second]);
			expect(responses.map((response) => response.status)).toEqual([201, 201]);
			const payloads = (await Promise.all(
				responses.map((response) => response.json()),
			)) as ImportResponse[];
			const inserted = payloads
				.map((payload) => payload.data?.inserted)
				.sort((left, right) => Number(left) - Number(right));
			expect(inserted).toEqual([0, 1]);

			const losing = payloads.find((payload) => payload.data?.inserted === 0);
			const winning = payloads.find((payload) => payload.data?.inserted === 1);
			expect(losing?.data?.rows[0]).toMatchObject({ duplicateOf: "project" });
			expect(losing?.data?.summary).toEqual({
				valid: 0,
				invalid: 0,
				duplicates: 1,
			});
			expect(winning?.data?.rows[0]).toMatchObject({ duplicateOf: null });
			expect(winning?.data?.summary).toEqual({
				valid: 1,
				invalid: 0,
				duplicates: 0,
			});

			const persisted = await listCandidates(project.id);
			expect(persisted.map(({ name }) => name)).toEqual(["Race site"]);
			expect(await listCandidates(project.id)).toHaveLength(1);
		} finally {
			releaseHolder();
			await holder.catch(() => {});
			await deleteProject(project.id);
		}
	});

	test("commit re-reads the shortlist under the write lock", async () => {
		const project = await createFixtureProject("recheck");
		const csv = csvFor(["Lock A,,10.70,106.60", "Lock B,,10.78,106.68"]);

		let releaseHolder = () => {};
		const releaseSignal = new Promise<void>((resolve) => {
			releaseHolder = resolve;
		});
		let holderReady = () => {};
		const readySignal = new Promise<void>((resolve) => {
			holderReady = resolve;
		});
		let holderPid = 0;

		// The lock owner admits A after the commit already read the shortlist.
		const holder = databasePool().begin(async (sql) => {
			await sql`
				select project_id from market_entry.site_projects
				where project_id = ${project.id} for update
			`;
			const [row] = await sql<{ pid: number }[]>`
				select pg_backend_pid() as pid
			`;
			holderPid = Number(row?.pid ?? 0);
			await sql`
				insert into market_entry.site_project_candidates
					(project_id, name, address, latitude, longitude, source, created_by)
				values (${project.id}, 'Lock A', null, 10.7, 106.6, 'manual', ${actor})
			`;
			holderReady();
			await releaseSignal;
		});

		try {
			await readySignal;
			expect(holderPid).toBeGreaterThan(0);
			const commit = commitRequest(project.id, token, csv, true);

			const deadline = Date.now() + 2_000;
			for (;;) {
				const rows = await databasePool()<
					{
						pid: number;
						blockers: number[];
					}[]
				>`
					select pid, pg_blocking_pids(pid) as blockers
					from pg_stat_activity
					where datname = current_database() and pid <> pg_backend_pid()
				`;
				if (rows.some((row) => row.blockers.includes(holderPid))) break;
				if (Date.now() > deadline)
					throw new Error(
						`Import commit never waited on the project row lock holder ${holderPid}.`,
					);
				await new Promise((resolve) => setTimeout(resolve, 20));
			}

			releaseHolder();
			await holder;
			const response = await commit;
			expect(response.status).toBe(201);
			const payload = (await response.json()) as ImportResponse;
			expect(payload.data?.inserted).toBe(1);
			expect(payload.data?.rows).toMatchObject([
				{ line: 2, ok: true, duplicateOf: "project" },
				{ line: 3, ok: true, duplicateOf: null },
			]);
			expect(payload.data?.summary).toEqual({
				valid: 1,
				invalid: 0,
				duplicates: 1,
			});
			expect(
				(await listCandidates(project.id)).map(({ name }) => name).sort(),
			).toEqual(["Lock A", "Lock B"]);
		} finally {
			releaseHolder();
			await holder.catch(() => {});
			await deleteProject(project.id);
		}
	});

	test("preview writes nothing and commit reports a newly duplicate row", async () => {
		const project = await createFixtureProject("mixed");
		const csv = csvFor([
			"Mixed A,,10.80,106.70",
			"Mixed B,,10.85,106.75",
			"mixed a,,10.80,106.70",
			",,10.90,106.80",
		]);

		const preview = await commitRequest(project.id, token, csv, false);
		expect(preview.status).toBe(200);
		const previewPayload = (await preview.json()) as ImportResponse;
		expect(previewPayload.data?.rows).toMatchObject([
			{ line: 2, ok: true, duplicateOf: null },
			{ line: 3, ok: true, duplicateOf: null },
			{ line: 4, ok: true, duplicateOf: "file", duplicateLine: 2 },
			{ line: 5, ok: false },
		]);
		expect(previewPayload.data?.summary).toEqual({
			valid: 2,
			invalid: 1,
			duplicates: 1,
		});
		expect(await listCandidates(project.id)).toEqual([]);

		await addCandidates(project.id, actor, [
			{
				name: "Mixed A",
				address: null,
				lat: 10.8,
				lng: 106.7,
				source: "manual",
			},
		]);

		const commit = await commitRequest(project.id, token, csv, true);
		expect(commit.status).toBe(201);
		const committed = (await commit.json()) as ImportResponse;
		expect(committed.data?.inserted).toBe(1);
		expect(committed.data?.rows).toMatchObject([
			{ line: 2, ok: true, duplicateOf: "project" },
			{ line: 3, ok: true, duplicateOf: null },
			{ line: 4, ok: true, duplicateOf: "file", duplicateLine: 2 },
			{ line: 5, ok: false },
		]);
		expect(committed.data?.summary).toEqual({
			valid: 1,
			invalid: 1,
			duplicates: 2,
		});
		expect(
			(await listCandidates(project.id)).map(({ name }) => name).sort(),
		).toEqual(["Mixed A", "Mixed B"]);
	});

	test("commit enforces candidate capacity on admitted rows only", async () => {
		const project = await createFixtureProject("capacity");
		const seeded = await addCandidates(
			project.id,
			actor,
			Array.from({ length: PROJECT_CANDIDATE_LIMIT }, (_, index) => ({
				name: `Seed ${index}`,
				address: null,
				lat: 10 + index * 0.001,
				lng: 106,
				source: "manual" as const,
			})),
		);
		expect(seeded).toHaveLength(PROJECT_CANDIDATE_LIMIT);

		// A full shortlist plus only duplicates admits nothing and is a no-op.
		const duplicatesOnly = await commitRequest(
			project.id,
			token,
			csvFor(["Seed 0 again,,10,106"]),
			true,
		);
		expect(duplicatesOnly.status).toBe(201);
		const duplicatesPayload = (await duplicatesOnly.json()) as ImportResponse;
		expect(duplicatesPayload.data?.inserted).toBe(0);
		expect(duplicatesPayload.data?.rows[0]).toMatchObject({
			duplicateOf: "project",
		});
		expect(await listCandidates(project.id)).toHaveLength(
			PROJECT_CANDIDATE_LIMIT,
		);

		// Remaining nonduplicates that exceed the limit are refused atomically.
		const overflow = await commitRequest(
			project.id,
			token,
			csvFor(["Overflow site,,12,108"]),
			true,
		);
		expect(overflow.status).toBe(503);
		expect(await listCandidates(project.id)).toHaveLength(
			PROJECT_CANDIDATE_LIMIT,
		);
		await deleteProject(project.id);
	});
});
