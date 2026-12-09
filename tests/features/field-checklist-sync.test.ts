import { expect, test } from "bun:test";
import type { ChecklistItems } from "../../src/features/field/checklist";
import {
	type ChecklistDraft,
	type ChecklistKey,
	type ChecklistSendResult,
	type ChecklistStorage,
	type ChecklistTransport,
	createChecklistSync,
} from "../../src/features/field/checklist-sync";

const nameOf = (key: ChecklistKey) => `${key.projectId}/${key.surveyId}`;

const tick = async () => {
	for (let i = 0; i < 8; i += 1) await new Promise((r) => setTimeout(r, 0));
};

type Row = { saved: ChecklistItems | null; draft: ChecklistDraft | null };

/** In-memory stand-in for the atomic IndexedDB adapter. */
function memoryStorage() {
	const rows = new Map<string, Row>();
	const row = (key: ChecklistKey): Row =>
		rows.get(nameOf(key)) ?? { saved: null, draft: null };
	const storage: ChecklistStorage & { rows: Map<string, Row> } = {
		rows,
		async load(key) {
			const current = row(key);
			return { saved: current.saved, draft: current.draft };
		},
		async pendingKeys() {
			return [...rows.entries()]
				.filter(([, value]) => value.draft?.state === "pending")
				.map(([name]) => {
					const [projectId, surveyId] = name.split("/");
					return { projectId, surveyId };
				});
		},
		async writeDraft(key, draft) {
			rows.set(nameOf(key), { ...row(key), draft });
		},
		async cacheSaved(key, items) {
			rows.set(nameOf(key), { ...row(key), saved: items });
		},
		async settle(key, revision, outcome) {
			const current = row(key);
			const matched = current.draft?.revision === revision;
			if (outcome.kind === "ack") {
				rows.set(nameOf(key), {
					saved: outcome.items,
					draft: matched ? null : current.draft,
				});
				return matched;
			}
			if (!matched || !current.draft) return false;
			if (outcome.kind === "reject") {
				rows.set(nameOf(key), {
					saved: current.saved,
					draft: {
						revision: current.draft.revision,
						items: current.draft.items,
						state: "rejected",
						reason: outcome.reason,
					},
				});
				return true;
			}
			rows.set(nameOf(key), { saved: current.saved, draft: null });
			return true;
		},
	};
	return storage;
}

function transportStub(read: ChecklistItems = {}) {
	const sends: {
		key: ChecklistKey;
		items: ChecklistItems;
		respond: (result: ChecklistSendResult) => void;
	}[] = [];
	const transport: ChecklistTransport = {
		read: async () => read,
		send: (key, items) =>
			new Promise((resolve) => sends.push({ key, items, respond: resolve })),
	};
	return { sends, transport };
}

test("acknowledges only the revision sent", async () => {
	const keyA: ChecklistKey = { projectId: "t1", surveyId: "s1" };
	const storage = memoryStorage();
	const { sends, transport } = transportStub();
	const sync = createChecklistSync(storage, transport);

	await sync.edit(keyA, {}, "container_access", { status: "ok" });
	const first = sync.flush(keyA);
	await tick();
	expect(sends.length).toBe(1);

	// B is persisted while A is still on the wire; no concurrent send for B.
	const draftB = await sync.edit(keyA, sends[0].items, "road_width", {
		status: "ok",
	});
	const second = sync.flush(keyA);
	await tick();
	expect(sends.length).toBe(1);
	expect((await storage.load(keyA)).draft?.revision).toBe(draftB.revision);

	sends[0].respond({ kind: "ack" });
	await tick();
	expect(sends.length).toBe(2);
	expect(sends[1].items.container_access?.status).toBe("ok");
	expect(sends[1].items.road_width?.status).toBe("ok");
	const confirmed = await storage.load(keyA);
	expect(confirmed.saved).toEqual({ container_access: { status: "ok" } });
	expect(confirmed.draft?.revision).toBe(draftB.revision);

	sends[1].respond({ kind: "ack" });
	await Promise.all([first, second]);
	expect((await storage.load(keyA)).draft).toBeNull();
	expect((await storage.load(keyA)).saved).toEqual({
		container_access: { status: "ok" },
		road_width: { status: "ok" },
	});
});

test("a late rejection stays with its own revision", async () => {
	const keyA: ChecklistKey = { projectId: "t2", surveyId: "s1" };
	const storage = memoryStorage();
	const { sends, transport } = transportStub();
	const sync = createChecklistSync(storage, transport);

	await sync.edit(keyA, {}, "container_access", { status: "ok" });
	const first = sync.flush(keyA);
	await tick();
	expect(sends.length).toBe(1);
	const draftB = await sync.edit(keyA, sends[0].items, "container_access", {
		status: "issue",
	});
	await tick();
	expect(sends.length).toBe(1);

	sends[0].respond({ kind: "rejected", reason: "Invalid checklist." });
	await tick();
	// A's rejection never labels B; B is the next thing on the wire.
	expect(sends.length).toBe(2);
	expect(sends[1].items.container_access?.status).toBe("issue");
	const draft = (await storage.load(keyA)).draft;
	expect(draft?.revision).toBe(draftB.revision);
	expect(draft?.state).toBe("pending");

	sends[1].respond({ kind: "ack" });
	await first;
	expect((await storage.load(keyA)).draft).toBeNull();
});

test("rejected revision remains local and is not retried", async () => {
	const keyA: ChecklistKey = { projectId: "t3", surveyId: "s1" };
	const storage = memoryStorage();
	const { sends, transport } = transportStub();
	const sync = createChecklistSync(storage, transport);

	await sync.edit(keyA, {}, "container_access", { status: "ok" });
	let flush = sync.flush(keyA);
	await tick();
	sends[0].respond({ kind: "ack" });
	await flush;
	expect((await storage.load(keyA)).saved).toEqual({
		container_access: { status: "ok" },
	});

	const confirmed = (await storage.load(keyA)).saved ?? {};
	await sync.edit(keyA, confirmed, "container_access", { status: "issue" });
	flush = sync.flush(keyA);
	await tick();
	expect(sends.length).toBe(2);
	sends[1].respond({ kind: "rejected", reason: "Invalid checklist." });
	expect(await flush).toEqual({
		kind: "rejected",
		revision: expect.any(String),
		reason: "Invalid checklist.",
	});
	const rejectedRevision = (await storage.load(keyA)).draft?.revision ?? "";

	// A reloaded controller neither forgets nor resends the rejected revision.
	const reloaded = createChecklistSync(storage, transport);
	expect(await reloaded.flush(keyA)).toEqual({
		kind: "rejected",
		revision: rejectedRevision,
		reason: "Invalid checklist.",
	});
	await tick();
	expect(sends.length).toBe(2);

	// Correcting the fields creates a new revision with the newest items.
	const corrected = await reloaded.edit(
		keyA,
		(await storage.load(keyA)).draft?.items ?? {},
		"road_width",
		{ status: "ok" },
	);
	expect(corrected.revision).not.toBe(rejectedRevision);
	expect(corrected.items.container_access?.status).toBe("issue");
	flush = reloaded.flush(keyA);
	await tick();
	expect(sends.length).toBe(3);
	expect(sends[2].items.road_width?.status).toBe("ok");
	sends[2].respond({ kind: "ack" });
	await flush;

	// A stale discard never removes the current draft.
	const newer = await reloaded.edit(
		keyA,
		(await storage.load(keyA)).saved ?? {},
		"container_access",
		{ status: "na" },
	);
	expect((await reloaded.discard(keyA, rejectedRevision)).discarded).toBe(
		false,
	);
	expect((await storage.load(keyA)).draft?.revision).toBe(newer.revision);

	// Discarding the current rejection reveals the last confirmed checklist.
	flush = reloaded.flush(keyA);
	await tick();
	sends[3].respond({ kind: "rejected", reason: "Invalid checklist." });
	await flush;
	const discarded = await reloaded.discard(keyA, newer.revision);
	expect(discarded.discarded).toBe(true);
	expect(discarded.items).toEqual({
		container_access: { status: "issue" },
		road_width: { status: "ok" },
	});
	expect((await storage.load(keyA)).draft).toBeNull();
});

test("transient failures stay pending and never cross surveys", async () => {
	const keyA: ChecklistKey = { projectId: "t4", surveyId: "s1" };
	const keyB: ChecklistKey = { projectId: "t4", surveyId: "s2" };
	const storage = memoryStorage();
	const { sends, transport } = transportStub();
	const sync = createChecklistSync(storage, transport);

	await sync.edit(keyA, {}, "container_access", { status: "ok" });
	await sync.edit(keyB, {}, "container_access", { status: "issue" });
	const first = sync.flush(keyA);
	await tick();
	expect(sends.length).toBe(1);
	expect(sends[0].key).toEqual(keyA);

	sends[0].respond({ kind: "transient" });
	expect((await first).kind).toBe("pending");
	expect((await storage.load(keyA)).draft?.state).toBe("pending");
	// No busy retry loop between triggers.
	await new Promise((r) => setTimeout(r, 50));
	expect(sends.length).toBe(1);

	const retry = sync.flush(keyA);
	await tick();
	expect(sends.length).toBe(2);
	expect(sends[1].key).toEqual(keyA);
	sends[1].respond({ kind: "ack" });
	await retry;
	expect((await storage.load(keyA)).draft).toBeNull();

	// The other survey is completely independent.
	expect((await storage.load(keyB)).draft?.state).toBe("pending");
	const flushB = sync.flush(keyB);
	await tick();
	expect(sends.length).toBe(3);
	expect(sends[2].key).toEqual(keyB);
	sends[2].respond({ kind: "ack" });
	await flushB;
	expect((await storage.load(keyB)).draft).toBeNull();
	expect(await storage.pendingKeys()).toEqual([]);
});
