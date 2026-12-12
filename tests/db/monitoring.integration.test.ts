import { afterAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { databasePool } from "../../src/db/pool";
import {
	flushProjectEmails,
	setProjectEmail,
} from "../../src/features/monitoring/email";
import {
	createSavedSearch,
	listNotifications,
	listSavedSearches,
	markNotificationsRead,
	runProjectMonitorBatch,
	runProjectMonitors,
} from "../../src/features/monitoring/repository";
import type { LeaseStatus } from "../../src/features/parcels/types";

const run = process.env.RUN_DB_TESTS === "1";
describe.skipIf(!run)("project monitoring repository", () => {
	const prefix = `r15-monitoring-${randomUUID()}`;
	const projectIds: string[] = [];
	const eventIds: string[] = [];

	afterAll(async () => {
		const sql = databasePool();
		await sql.begin(async (tx) => {
			await tx`delete from market_entry.site_projects where project_id = any(${projectIds}::uuid[])`;
			await tx`delete from market_entry.industrial_parcel_events where event_id = any(${eventIds}::uuid[])`;
		});
	});

	async function createFixture() {
		const sql = databasePool();
		const projectId = randomUUID();
		const actor = `${prefix}-${projectId}`;
		projectIds.push(projectId);
		const [parcel] = await sql<
			{ parcel_id: string; lease_status: LeaseStatus }[]
		>`
			select parcel.parcel_id, parcel.lease_status
			from market_entry.industrial_parcels parcel
			join market_entry.industrial_parks park on park.park_id = parcel.park_id
			where parcel.is_demo
			order by (park.code = 'PILOT_A' and parcel.code = 'A-01') desc, parcel.parcel_id
			limit 1
		`;
		if (!parcel) throw new Error("No seeded industrial parcel found");
		await sql.begin(async (tx) => {
			await tx`
				insert into market_entry.site_projects (project_id, name, sector, owner_actor)
				values (${projectId}, ${prefix}, 'manufacturing', ${actor})
			`;
			await tx`
				insert into market_entry.site_project_members (project_id, actor, role, invited_by)
				values (${projectId}, ${actor}, 'owner', ${actor})
			`;
			await tx`
				insert into market_entry.site_project_candidates
					(project_id, name, latitude, longitude, source, parcel_id, created_by)
				select ${projectId}, ${prefix}, ST_Y(point), ST_X(point), 'parcel', parcel_id, ${actor}
				from (
					select parcel_id, ST_PointOnSurface(boundary) as point
					from market_entry.industrial_parcels where parcel_id = ${parcel.parcel_id}
				) parcel
			`;
		});
		return { projectId, actor, parcel };
	}

	async function insertLeaseEvent(
		parcel: Awaited<ReturnType<typeof createFixture>>["parcel"],
	) {
		const eventId = randomUUID();
		eventIds.push(eventId);
		const oldStatus =
			parcel.lease_status === "available" ? "reserved" : "available";
		await databasePool()`
			insert into market_entry.industrial_parcel_events
				(event_id, parcel_id, field, old_value, new_value, changed_at)
			values (${eventId}, ${parcel.parcel_id}, 'lease_status', ${oldStatus}, ${parcel.lease_status}, clock_timestamp())
		`;
		return eventId;
	}

	test("delivers new opted-in email once and skips pending work after opt-out", async () => {
		const { projectId, actor, parcel } = await createFixture();
		const sql = databasePool();
		const address = `${randomUUID()}@example.test`;
		const [member] = await sql<{ user_id: string }[]>`
			insert into market_entry.portal_users (email) values (${address}) returning user_id`;
		const previous = {
			ECOM_MAIL_TRANSPORT: process.env.ECOM_MAIL_TRANSPORT,
			ECOM_MAIL_FROM: process.env.ECOM_MAIL_FROM,
			RESEND_API_KEY: process.env.RESEND_API_KEY,
			ECOM_PROJECT_EMAIL_ORIGIN: process.env.ECOM_PROJECT_EMAIL_ORIGIN,
		};
		try {
			await sql`insert into market_entry.site_project_members (project_id, actor, role, invited_by)
				values (${projectId}, ${`ext-${member.user_id}`}, 'viewer', ${actor})`;
			await setProjectEmail(projectId, member.user_id, true);
			await insertLeaseEvent(parcel);
			expect((await runProjectMonitors(projectId)).created).toBeGreaterThan(0);
			const [before] = await sql<
				{ count: number }[]
			>`select count(*)::int as count
				from market_entry.project_email_deliveries where user_id = ${member.user_id} and status = 'pending'`;
			expect(before.count).toBeGreaterThan(0);
			await setProjectEmail(projectId, member.user_id, false);
			Object.assign(process.env, {
				ECOM_MAIL_TRANSPORT: "resend",
				ECOM_MAIL_FROM: "ops@example.test",
				RESEND_API_KEY: "fixture-only",
				ECOM_PROJECT_EMAIL_ORIGIN: "https://ecom.example.test",
			});
			const result = await flushProjectEmails(
				{ dryRun: false, limit: 200 },
				async () => {
					throw new Error("Opted-out recipients must never be delivered");
				},
			);
			expect(result.skipped).toBeGreaterThanOrEqual(before.count);
			const [after] = await sql<
				{ count: number }[]
			>`select count(*)::int as count
				from market_entry.project_email_deliveries where user_id = ${member.user_id} and status = 'skipped'`;
			expect(after.count).toBe(before.count);

			await setProjectEmail(projectId, member.user_id, true);
			await insertLeaseEvent(parcel);
			expect((await runProjectMonitors(projectId)).created).toBe(1);
			const deliver: Parameters<typeof flushProjectEmails>[1] = async (
				message,
				options,
			) => {
				expect(message.to).toBe(address);
				expect(message.text).toContain(projectId);
				expect(message.text).not.toContain("/projects/");
				expect(message.text).not.toContain(prefix);
				expect(options?.idempotencyKey).toEndWith(`/${member.user_id}`);
				return { ok: true };
			};
			const flush = { dryRun: false, limit: 20 };
			expect((await flushProjectEmails(flush, deliver)).sent).toBe(1);
			expect((await flushProjectEmails(flush, deliver)).sent).toBe(0);
		} finally {
			for (const [key, value] of Object.entries(previous)) {
				if (value === undefined) delete process.env[key];
				else process.env[key] = value;
			}
			await sql`delete from market_entry.portal_users where user_id = ${member.user_id}`;
		}
	});

	test("evaluates, deduplicates, advances the search cursor, and marks notifications read", async () => {
		const { projectId, actor, parcel } = await createFixture();
		const searchId = await createSavedSearch(projectId, actor, prefix, {
			leaseStatuses: [parcel.lease_status],
		});
		expect(await listSavedSearches(projectId)).toMatchObject([
			{ id: searchId, lastEvaluatedAt: null },
		]);
		const eventId = await insertLeaseEvent(parcel);

		const first = await runProjectMonitors(projectId);
		expect(first.projects).toBe(1);
		expect(first.created).toBeGreaterThanOrEqual(2);
		const [search] = await listSavedSearches(projectId);
		expect(search.lastEvaluatedAt).toBeString();
		expect(await runProjectMonitors(projectId)).toEqual({
			projects: 1,
			created: 0,
		});

		const notifications = await listNotifications(projectId, true);
		expect(notifications).toHaveLength(first.created);
		expect(notifications).toContainEqual(
			expect.objectContaining({
				kind: "new_matching_parcel",
				refId: parcel.parcel_id,
			}),
		);
		expect(notifications).toContainEqual(
			expect.objectContaining({
				kind: "lease_status_changed",
				refId: parcel.parcel_id,
			}),
		);
		const [dedupe] = await databasePool()<{ count: string }[]>`
			select count(*) from market_entry.project_notifications
			where project_id = ${projectId} and dedupe_key = ${`lease:${eventId}`}
		`;
		expect(Number(dedupe.count)).toBe(1);
		const ids = notifications.map((notification) => notification.id);
		expect(await markNotificationsRead(randomUUID(), ids)).toBe(0);
		expect(await markNotificationsRead(projectId, ids)).toBe(ids.length);
		expect(await listNotifications(projectId, true)).toEqual([]);
		const read = await listNotifications(projectId);
		expect(read).toHaveLength(first.created);
		for (const notification of read) expect(notification.readAt).toBeString();
	});

	test("rolls back a failing project and continues the batch", async () => {
		const bad = await createFixture();
		const good = await createFixture();
		await databasePool()`
			insert into market_entry.project_saved_searches
				(project_id, label, criteria, created_by)
			values (${bad.projectId}, ${prefix}, '{"leaseStatuses":null}'::jsonb, ${bad.actor})
		`;
		await insertLeaseEvent(bad.parcel);
		const result = await runProjectMonitorBatch([
			bad.projectId,
			good.projectId,
		]);
		expect(result.projects).toBe(2);
		expect(result.created).toBeGreaterThan(0);
		expect(await listNotifications(bad.projectId)).toEqual([]);
		expect(await listSavedSearches(bad.projectId)).toMatchObject([
			{ lastEvaluatedAt: null },
		]);
		expect(await listNotifications(good.projectId)).toContainEqual(
			expect.objectContaining({
				kind: "lease_status_changed",
				refId: good.parcel.parcel_id,
			}),
		);
	});
});
