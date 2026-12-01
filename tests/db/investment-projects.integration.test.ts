import { expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { databasePool } from "../../src/db/pool";
import {
	createProject,
	getProject,
	inviteToProject,
	joinProject,
	ProjectError,
	updateProject,
} from "../../src/features/projects/investment-repository";

const databaseTest =
	process.env.RUN_INQUIRY_DB_TESTS === "1" ? test : test.skip;
const digest = () => randomBytes(32).toString("hex");

databaseTest(
	"inventory saves are revisioned and only editors can change saved listings",
	async () => {
		const url = new URL(process.env.DATABASE_URL ?? "about:blank");
		if (
			url.hostname !== "127.0.0.1" ||
			!/^\/ecom_inquiry_it_[a-z0-9_]+$/.test(url.pathname)
		)
			throw new Error("Use a disposable local project database.");
		const db = databasePool();
		const owner = digest();
		const viewer = digest();
		const invite = digest();
		const project = await createProject(
			{ name: "Inventory check", sector: "logistics", criteria: "" },
			owner,
		);
		const listingId = "bw-deep-c-1-a1-a";
		const add = { kind: "inventory", action: "add", listingId } as const;
		try {
			await inviteToProject(
				project.id,
				owner,
				{ label: "Viewer", role: "viewer" },
				invite,
			);
			await joinProject(invite, viewer);
			await expect(
				updateProject(project.id, viewer, 1, add),
			).rejects.toMatchObject({ status: 403 });
			await expect(
				updateProject(project.id, owner, 1, {
					...add,
					listingId: "missing-listing",
				}),
			).rejects.toMatchObject({ status: 422 });
			expect(await updateProject(project.id, owner, 1, add)).toEqual({
				revision: 2,
			});
			await expect(
				updateProject(project.id, owner, 1, add),
			).rejects.toMatchObject({ status: 409 });
			expect(await updateProject(project.id, owner, 2, add)).toEqual({
				revision: 2,
			});
			expect((await getProject(project.id, viewer))?.inventoryIds).toEqual([
				listingId,
			]);
			expect(
				await updateProject(project.id, owner, 2, { ...add, action: "remove" }),
			).toEqual({ revision: 3 });
			expect((await getProject(project.id, viewer))?.inventoryIds).toEqual([]);
		} finally {
			await db`delete from market_entry.investment_projects where project_id = ${project.id}`;
		}
	},
);

databaseTest(
	"candidate batches append once and respect viewer access and project revisions",
	async () => {
		const url = new URL(process.env.DATABASE_URL ?? "about:blank");
		if (
			url.hostname !== "127.0.0.1" ||
			!/^\/ecom_inquiry_it_[a-z0-9_]+$/.test(url.pathname)
		) {
			throw new Error("Use a disposable local project database.");
		}
		const db = databasePool();
		const owner = digest();
		const viewer = digest();
		const invite = digest();
		const project = await createProject(
			{ name: "CSV import test", sector: "logistics", criteria: "" },
			owner,
		);
		const site = {
			name: "Warehouse",
			address: "Hải Phòng",
			longitude: 106.69,
			latitude: 20.86,
		};
		try {
			await inviteToProject(
				project.id,
				owner,
				{ label: "Viewer", role: "viewer" },
				invite,
			);
			await joinProject(invite, viewer);
			await expect(
				updateProject(project.id, viewer, 1, {
					kind: "candidates",
					sites: [site],
				}),
			).rejects.toMatchObject({ status: 403 });
			expect(
				await updateProject(project.id, owner, 1, {
					kind: "candidates",
					sites: [site, { ...site, name: "warehouse" }],
				}),
			).toEqual({
				revision: 2,
				importResult: { added: 1, skipped: 1 },
			});
			await expect(
				updateProject(project.id, owner, 1, {
					kind: "candidates",
					sites: [site],
				}),
			).rejects.toMatchObject({ status: 409 });
			expect(
				await updateProject(project.id, owner, 2, {
					kind: "candidates",
					sites: [site],
				}),
			).toEqual({
				revision: 2,
				importResult: { added: 0, skipped: 1 },
			});
			expect((await getProject(project.id, viewer))?.candidates).toEqual([
				{ ...site, id: expect.any(String) },
			]);
		} finally {
			await db`delete from market_entry.investment_projects where project_id = ${project.id}`;
		}
	},
);

databaseTest(
	"project invitations redeem atomically and expired invitations grant no access",
	async () => {
		const url = new URL(process.env.DATABASE_URL ?? "about:blank");
		if (
			url.hostname !== "127.0.0.1" ||
			!/^\/ecom_inquiry_it_[a-z0-9_]+$/.test(url.pathname)
		) {
			throw new Error("Use a disposable local project database.");
		}
		const db = databasePool();
		const owner = digest();
		const project = await createProject(
			{ name: "Invitation check", sector: "retail", criteria: "" },
			owner,
		);
		try {
			const invite = digest();
			await inviteToProject(
				project.id,
				owner,
				{ label: "Editor", role: "editor" },
				invite,
			);
			const browsers = [digest(), digest()];
			const attempts = await Promise.allSettled(
				browsers.map((browser) => joinProject(invite, browser)),
			);

			expect(
				attempts.filter((result) => result.status === "fulfilled"),
			).toHaveLength(1);
			const rejected = attempts.find((result) => result.status === "rejected");
			expect(rejected?.reason).toBeInstanceOf(ProjectError);
			expect(rejected?.reason).toMatchObject({ code: "invalid_invite" });
			const access = await Promise.all(
				browsers.map((browser) => getProject(project.id, browser)),
			);
			expect(access.map((result) => result?.role ?? null).sort()).toEqual(
				["editor" as const, null].sort(),
			);

			const expired = digest();
			const pending = await inviteToProject(
				project.id,
				owner,
				{ label: "Viewer", role: "viewer" },
				expired,
			);
			await db`
			update market_entry.investment_project_access set expires_at = clock_timestamp() - interval '1 hour'
			where access_id = ${pending.id}
		`;
			await expect(joinProject(expired, digest())).rejects.toMatchObject({
				status: 404,
				code: "invalid_invite",
			});
			expect(
				(await getProject(project.id, owner))?.access.map((row) => row.label),
			).toEqual(["Editor"]);
		} finally {
			await db`delete from market_entry.investment_projects where project_id = ${project.id}`;
		}
	},
);
