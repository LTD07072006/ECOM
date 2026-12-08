// Checklist sync owns the offline draft, its serialized sends and the
// acknowledgement of exactly the revision that was sent.
//
// Storage and transport are ports so the browser adapter can use one atomic
// IndexedDB transaction per decision while tests use an in-memory stand-in.
import type {
	ChecklistEntry,
	ChecklistItemId,
	ChecklistItems,
} from "./checklist";

export type ChecklistKey = { projectId: string; surveyId: string };

export type ChecklistDraft =
	| { revision: string; items: ChecklistItems; state: "pending" }
	| {
			revision: string;
			items: ChecklistItems;
			state: "rejected";
			reason: string;
	  };

export type SettleOutcome =
	| { kind: "ack"; items: ChecklistItems }
	| { kind: "reject"; reason: string }
	| { kind: "discard" };

export type ChecklistStorage = {
	load(
		key: ChecklistKey,
	): Promise<{ saved: ChecklistItems | null; draft: ChecklistDraft | null }>;
	pendingKeys(): Promise<ChecklistKey[]>;
	writeDraft(key: ChecklistKey, draft: ChecklistDraft): Promise<void>;
	cacheSaved(key: ChecklistKey, items: ChecklistItems): Promise<void>;
	/** Keeps or removes the pending record only when `revision` is still current. */
	settle(
		key: ChecklistKey,
		revision: string,
		outcome: SettleOutcome,
	): Promise<boolean>;
};

export type ChecklistSendResult =
	| { kind: "ack" }
	| { kind: "transient" }
	| { kind: "rejected"; reason: string };

export type ChecklistTransport = {
	read(key: ChecklistKey, signal?: AbortSignal): Promise<ChecklistItems>;
	send(key: ChecklistKey, items: ChecklistItems): Promise<ChecklistSendResult>;
};

export type ChecklistSyncState =
	| { kind: "saved" }
	| { kind: "pending"; revision: string }
	| { kind: "rejected"; revision: string; reason: string }
	| {
			kind: "offline";
	  }
	| { kind: "error"; reason: string };

export type ChecklistSync = {
	/** Local draft wins; a delayed read never overwrites a newer local edit. */
	load(
		key: ChecklistKey,
		signal?: AbortSignal,
	): Promise<{ items: ChecklistItems | null; draft: ChecklistDraft | null }>;
	edit(
		key: ChecklistKey,
		currentItems: ChecklistItems,
		itemId: ChecklistItemId,
		patch: Partial<ChecklistEntry>,
	): Promise<ChecklistDraft>;
	flush(key: ChecklistKey): Promise<ChecklistSyncState>;
	discard(
		key: ChecklistKey,
		revision: string,
	): Promise<{ discarded: boolean; items: ChecklistItems }>;
	pendingKeys(): Promise<ChecklistKey[]>;
};

const MAX_AUTO_RETRIES = 3;
const BASE_RETRY_MS = 1_000;
const MAX_RETRY_MS = 30_000;

const nameOf = (key: ChecklistKey) => `${key.projectId}/${key.surveyId}`;

// Shared across controllers so a remounted field workspace never double-sends.
const sendChains = new Map<string, Promise<ChecklistSyncState>>();

function isOnline() {
	return typeof navigator === "undefined" || navigator.onLine !== false;
}

function revision() {
	return crypto.randomUUID();
}

export function createChecklistSync(
	storage: ChecklistStorage,
	transport: ChecklistTransport,
): ChecklistSync {
	const retryAttempts = new Map<string, number>();
	const retryTimers = new Map<string, ReturnType<typeof setTimeout>>();

	function clearRetry(name: string) {
		const timer = retryTimers.get(name);
		if (timer !== undefined) clearTimeout(timer);
		retryTimers.delete(name);
	}

	async function sendLoop(key: ChecklistKey): Promise<ChecklistSyncState> {
		const name = nameOf(key);
		for (;;) {
			const { draft } = await storage.load(key);
			if (!draft) return { kind: "saved" };
			if (draft.state === "rejected")
				return {
					kind: "rejected",
					revision: draft.revision,
					reason: draft.reason,
				};
			if (!isOnline()) return { kind: "offline" };

			let result: ChecklistSendResult;
			try {
				result = await transport.send(key, draft.items);
			} catch {
				result = { kind: "transient" };
			}
			if (result.kind === "transient") {
				scheduleRetry(key);
				return { kind: "pending", revision: draft.revision };
			}
			clearRetry(name);
			const outcome: SettleOutcome =
				result.kind === "ack"
					? { kind: "ack", items: draft.items }
					: { kind: "reject", reason: result.reason };
			let matched: boolean;
			try {
				matched = await storage.settle(key, draft.revision, outcome);
			} catch {
				// A storage failure is never an acknowledgement.
				return { kind: "error", reason: "storage" };
			}
			if (!matched) continue; // a newer draft is current; drain it next
			if (result.kind === "rejected")
				return {
					kind: "rejected",
					revision: draft.revision,
					reason: result.reason,
				};
		}
	}

	function scheduleRetry(key: ChecklistKey) {
		const name = nameOf(key);
		const attempt = (retryAttempts.get(name) ?? 0) + 1;
		retryAttempts.set(name, attempt);
		// Bounded: after a few backoffs only mount/online/manual triggers retry.
		if (attempt > MAX_AUTO_RETRIES) return;
		clearRetry(name);
		const timer = setTimeout(
			() => {
				retryTimers.delete(name);
				void start(key);
			},
			Math.min(BASE_RETRY_MS * 2 ** (attempt - 1), MAX_RETRY_MS),
		);
		(timer as { unref?: () => void }).unref?.();
		retryTimers.set(name, timer);
	}

	function start(key: ChecklistKey) {
		const name = nameOf(key);
		const running = sendChains.get(name);
		if (running) return running;
		const chain = withLock(name, () => sendLoop(key))
			.catch((): ChecklistSyncState => ({ kind: "error", reason: "sync" }))
			.finally(() => {
				sendChains.delete(name);
			});
		sendChains.set(name, chain);
		return chain;
	}

	function flush(key: ChecklistKey) {
		// Mount/online/manual triggers restart the bounded backoff budget.
		retryAttempts.delete(nameOf(key));
		return start(key);
	}

	return {
		async load(key, signal) {
			const { saved, draft } = await storage.load(key);
			if (draft) return { items: draft.items, draft };
			try {
				const items = await transport.read(key, signal);
				if (signal?.aborted) return { items: saved, draft: null };
				const latest = await storage.load(key);
				if (latest.draft)
					return { items: latest.draft.items, draft: latest.draft };
				await storage.cacheSaved(key, items);
				return { items, draft: null };
			} catch {
				return { items: saved, draft: null };
			}
		},

		async edit(key, currentItems, itemId, patch) {
			const draft: ChecklistDraft = {
				revision: revision(),
				items: {
					...currentItems,
					[itemId]: { status: null, ...currentItems[itemId], ...patch },
				},
				state: "pending",
			};
			await storage.writeDraft(key, draft);
			return draft;
		},

		flush,

		async discard(key, revisionToDiscard) {
			const { saved, draft } = await storage.load(key);
			if (
				!draft ||
				draft.state !== "rejected" ||
				draft.revision !== revisionToDiscard
			)
				return { discarded: false, items: draft?.items ?? saved ?? {} };
			const matched = await storage.settle(key, revisionToDiscard, {
				kind: "discard",
			});
			return {
				discarded: matched,
				items: matched ? (saved ?? {}) : draft.items,
			};
		},

		pendingKeys: () => storage.pendingKeys(),
	};
}

async function withLock<T>(name: string, task: () => Promise<T>): Promise<T> {
	const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
	if (!locks) return task();
	// Same-origin tabs re-read storage after acquiring the project/survey lock.
	return locks.request(`ecom-checklist-${name}`, task);
}
