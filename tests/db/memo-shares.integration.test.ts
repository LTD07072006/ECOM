import { afterAll, describe, expect, test } from "bun:test";
import { databasePool } from "../../src/db/pool";
import { buildMemoPayload } from "../../src/features/memo/build";
import {
	createMemoShare,
	listMemoShares,
	readMemoShare,
	revokeMemoShare,
	unlockMemoShare,
} from "../../src/features/memo/shares";
import {
	addCandidates,
	addReferencePoint,
	createProject,
	deleteProject,
} from "../../src/features/projects/repository";

const run = process.env.RUN_DB_TESTS === "1";
const actor = "memo-test-owner";
const created: string[] = [];

describe.skipIf(!run)("IC memo shares", () => {
	afterAll(async () => {
		for (const id of created) await deleteProject(id);
	});

	test("payload, password, lockout, session read and revoke", async () => {
		const project = await createProject(actor, {
			name: "Memo test",
			sector: "manufacturing",
			criteria: {},
		});
		created.push(project.id);
		await addCandidates(project.id, actor, [
			{
				name: "Ứng viên A",
				address: null,
				lat: 11.05,
				lng: 106.65,
				source: "manual",
			},
		]);
		await addReferencePoint(project.id, actor, {
			kind: "competitor",
			name: "Đối thủ",
			lat: 11.06,
			lng: 106.66,
		});

		const payload = await buildMemoPayload(project.id, actor);
		expect(payload?.candidates).toHaveLength(1);
		const c = payload?.candidates[0];
		expect(c?.isochrone.bands.map((b) => b.minutes)).toEqual([10, 20, 30]);
		expect(c?.sensitivity).toHaveLength(9);
		expect(c?.overlap.length).toBeGreaterThan(0);
		expect(payload?.sources.some((s) => s.includes("293/2025"))).toBe(true);
		if (!payload) return;

		const share = await createMemoShare({
			projectId: project.id,
			actor,
			label: "HĐQT",
			password: "correct horse battery",
			expiresInDays: 7,
			payload,
		});
		expect(share.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect((await listMemoShares(project.id))[0].label).toBe("HĐQT");

		expect(await readMemoShare(share.token, null)).toBeNull();
		for (let i = 0; i < 4; i++)
			expect((await unlockMemoShare(share.token, "wrong password")).ok).toBe(
				false,
			);
		expect(await unlockMemoShare(share.token, "wrong password")).toEqual({
			ok: false,
			reason: "wrong_password",
		});
		// Fifth failure locks the link even for the right password.
		expect(await unlockMemoShare(share.token, "correct horse battery")).toEqual(
			{ ok: false, reason: "locked" },
		);
		await databasePool()`update market_entry.project_memo_shares set locked_until = null where share_id = ${share.id}`;

		const unlocked = await unlockMemoShare(
			share.token,
			"correct horse battery",
		);
		expect(unlocked.ok).toBe(true);
		if (!unlocked.ok) return;
		const read = await readMemoShare(share.token, unlocked.session);
		expect((read?.payload as typeof payload).project.name).toBe("Memo test");
		expect(await readMemoShare(share.token, "x".repeat(43))).toBeNull();

		expect(await revokeMemoShare(project.id, share.id)).toBe(true);
		expect(await readMemoShare(share.token, unlocked.session)).toBeNull();
		expect(
			(await unlockMemoShare(share.token, "correct horse battery")).ok,
		).toBe(false);
	}, 60_000);
});
