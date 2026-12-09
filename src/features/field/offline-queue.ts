// Minimal IndexedDB outbox for field work done without signal.

import type { ChecklistItems } from "./checklist";
import type {
	ChecklistDraft,
	ChecklistKey,
	ChecklistStorage,
	ChecklistTransport,
} from "./checklist-sync";

export type QueuedPhoto = {
	kind: "photo";
	id: string; // photo uuid (idempotent on the server)
	projectId: string;
	surveyId: string;
	takenAt: string;
	lat: number | null;
	lng: number | null;
	accuracyM: number | null;
	caption: string | null;
	blob: Blob;
};
/** Legacy latest-wins checklist record; migrated to a revisioned draft on load. */
export type QueuedChecklist = {
	kind: "checklist";
	id: string; // `${surveyId}` — latest edit wins
	projectId: string;
	surveyId: string;
	items: unknown;
};
export type QueueItem = QueuedPhoto | QueuedChecklist;

type ChecklistDraftRecord = {
	id: string;
	kind: "checklist-draft";
	projectId: string;
	surveyId: string;
	revision: string;
	items: ChecklistItems;
	state: "pending" | "rejected";
	reason?: string;
};
type ChecklistSavedRecord = {
	id: string;
	kind: "checklist-saved";
	projectId: string;
	surveyId: string;
	items: ChecklistItems;
};

const DB = "ecom-field";
const STORE = "outbox";

function open(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(DB, 1);
		req.onupgradeneeded = () =>
			req.result.createObjectStore(STORE, { keyPath: "id" });
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

async function tx<T>(
	mode: IDBTransactionMode,
	fn: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
	const db = await open();
	return new Promise((resolve, reject) => {
		const req = fn(db.transaction(STORE, mode).objectStore(STORE));
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

/** Resolves only after the transaction commits, so callers see settled data. */
async function transact<T>(
	mode: IDBTransactionMode,
	run: (store: IDBObjectStore, done: (value: T) => void) => void,
): Promise<T> {
	const db = await open();
	return new Promise((resolve, reject) => {
		const transaction = db.transaction(STORE, mode);
		let result: T;
		transaction.oncomplete = () => resolve(result);
		transaction.onerror = () => reject(transaction.error);
		transaction.onabort = () => reject(transaction.error);
		run(transaction.objectStore(STORE), (value) => {
			result = value;
		});
	});
}

export const enqueue = (item: QueueItem) => tx("readwrite", (s) => s.put(item));
export const remove = (id: string) => tx("readwrite", (s) => s.delete(id));
export const pending = () =>
	tx<QueueItem[]>("readonly", (s) => s.getAll() as IDBRequest<QueueItem[]>);

/** Push queued photos; checklist drafts are owned by the checklist sync module. */
export async function flush(): Promise<{
	sent: number;
	failed: number;
	rejected: number;
}> {
	let sent = 0;
	let failed = 0;
	let rejected = 0;
	for (const item of await pending()) {
		if (item.kind !== "photo") continue;
		const base = `/api/projects/${item.projectId}/surveys/${item.surveyId}`;
		try {
			const form = new FormData();
			form.set("file", item.blob, `${item.id}.jpg`);
			form.set("photoId", item.id);
			form.set("takenAt", item.takenAt);
			form.set("lat", item.lat === null ? "" : String(item.lat));
			form.set("lng", item.lng === null ? "" : String(item.lng));
			form.set(
				"accuracyM",
				item.accuracyM === null ? "" : String(item.accuracyM),
			);
			form.set("caption", item.caption ?? "");
			const r = await fetch(`${base}/photos`, { method: "POST", body: form });
			if (r.ok) {
				await remove(item.id);
				sent++;
			} else if (
				r.status >= 400 &&
				r.status < 500 &&
				r.status !== 401 &&
				r.status !== 408 &&
				r.status !== 429
			) {
				await remove(item.id);
				rejected++;
			} else failed++;
		} catch {
			failed++;
		}
	}
	return { sent, failed, rejected };
}

const draftId = (key: ChecklistKey) =>
	`checklist-draft-${key.projectId}-${key.surveyId}`;
const savedId = (key: ChecklistKey) =>
	`checklist-saved-${key.projectId}-${key.surveyId}`;
const legacyId = (surveyId: string) => `checklist-${surveyId}`;

function toDraft(record: ChecklistDraftRecord): ChecklistDraft {
	return record.state === "rejected"
		? {
				revision: record.revision,
				items: record.items,
				state: "rejected",
				reason: record.reason ?? "",
			}
		: {
				revision: record.revision,
				items: record.items,
				state: "pending",
			};
}

/**
 * IndexedDB adapter. Every read/compare/write decision happens in one
 * readwrite transaction, and load() moves a legacy latest-wins record into a
 * revisioned draft atomically before returning.
 */
export function createChecklistStorage(): ChecklistStorage {
	return {
		load(key) {
			return transact<{
				saved: ChecklistItems | null;
				draft: ChecklistDraft | null;
			}>("readwrite", (store, done) => {
				let draftRecord: ChecklistDraftRecord | undefined;
				let savedRecord: ChecklistSavedRecord | undefined;
				let legacy: QueuedChecklist | undefined;
				let remaining = 3;
				const decide = () => {
					if (remaining > 0) return;
					let draft = draftRecord ? toDraft(draftRecord) : null;
					if (legacy && legacy.projectId === key.projectId && !draft) {
						draft = {
							revision: crypto.randomUUID(),
							items: legacy.items as ChecklistItems,
							state: "pending",
						};
						store.put({
							id: draftId(key),
							kind: "checklist-draft",
							projectId: key.projectId,
							surveyId: key.surveyId,
							...draft,
						});
						store.delete(legacyId(key.surveyId));
					}
					done({ draft, saved: savedRecord?.items ?? null });
				};
				const draftRequest = store.get(draftId(key));
				draftRequest.onsuccess = () => {
					draftRecord = draftRequest.result as ChecklistDraftRecord | undefined;
					remaining -= 1;
					decide();
				};
				const savedRequest = store.get(savedId(key));
				savedRequest.onsuccess = () => {
					savedRecord = savedRequest.result as ChecklistSavedRecord | undefined;
					remaining -= 1;
					decide();
				};
				const legacyRequest = store.get(legacyId(key.surveyId));
				legacyRequest.onsuccess = () => {
					legacy = legacyRequest.result as QueuedChecklist | undefined;
					remaining -= 1;
					decide();
				};
			});
		},

		pendingKeys() {
			// Upgrade path: legacy latest-wins rows are drained here too, atomically,
			// so an edit queued offline before this deploy still reaches the server
			// without reopening the survey.
			return transact<ChecklistKey[]>("readwrite", (store, done) => {
				const request = store.getAll();
				request.onsuccess = () => {
					const records = request.result as (
						| ChecklistDraftRecord
						| ChecklistSavedRecord
						| QueuedChecklist
					)[];
					const drafts = new Map<string, ChecklistDraftRecord>();
					for (const record of records)
						if (record.kind === "checklist-draft")
							drafts.set(`${record.projectId}/${record.surveyId}`, record);
					for (const record of records) {
						if (record.kind !== "checklist") continue;
						if (
							typeof record.projectId !== "string" ||
							typeof record.surveyId !== "string"
						)
							continue;
						if (drafts.has(`${record.projectId}/${record.surveyId}`)) {
							// A newer revisioned draft wins; the legacy row never overwrites it.
							store.delete(record.id);
							continue;
						}
						const migrated: ChecklistDraftRecord = {
							id: draftId(record),
							kind: "checklist-draft",
							projectId: record.projectId,
							surveyId: record.surveyId,
							revision: crypto.randomUUID(),
							items: record.items as ChecklistItems,
							state: "pending",
						};
						store.put(migrated);
						store.delete(record.id);
						drafts.set(`${record.projectId}/${record.surveyId}`, migrated);
					}
					done(
						[...drafts.values()]
							.filter((draft) => draft.state === "pending")
							.map((draft) => ({
								projectId: draft.projectId,
								surveyId: draft.surveyId,
							})),
					);
				};
			});
		},

		writeDraft(key, draft) {
			return transact<void>("readwrite", (store, done) => {
				store.put({
					id: draftId(key),
					kind: "checklist-draft",
					projectId: key.projectId,
					surveyId: key.surveyId,
					...draft,
				});
				done(undefined);
			});
		},

		cacheSaved(key, items) {
			return transact<void>("readwrite", (store, done) => {
				store.put({
					id: savedId(key),
					kind: "checklist-saved",
					projectId: key.projectId,
					surveyId: key.surveyId,
					items,
				});
				done(undefined);
			});
		},

		settle(key, revision, outcome) {
			return transact<boolean>("readwrite", (store, done) => {
				const request = store.get(draftId(key));
				request.onsuccess = () => {
					const current = request.result as ChecklistDraftRecord | undefined;
					const matched = current?.revision === revision;
					if (outcome.kind === "ack") {
						store.put({
							id: savedId(key),
							kind: "checklist-saved",
							projectId: key.projectId,
							surveyId: key.surveyId,
							items: outcome.items,
						});
						if (matched) store.delete(draftId(key));
						done(Boolean(matched));
						return;
					}
					if (!matched || !current) {
						done(false);
						return;
					}
					if (outcome.kind === "reject") {
						store.put({
							...current,
							state: "rejected",
							reason: outcome.reason,
						});
					} else {
						store.delete(draftId(key));
					}
					done(true);
				};
			});
		},
	};
}

const checklistUrl = (key: ChecklistKey) =>
	`/api/projects/${key.projectId}/surveys/${key.surveyId}/checklist`;

/** Reuses the existing GET/PUT endpoints; no revision travels on the wire. */
export function createChecklistTransport(): ChecklistTransport {
	return {
		async read(key, signal) {
			const response = await fetch(checklistUrl(key), {
				cache: "no-store",
				signal,
			});
			if (!response.ok) throw new Error(`checklist_read_${response.status}`);
			const body = (await response.json()) as {
				data?: { items?: ChecklistItems };
			};
			return body.data?.items ?? {};
		},
		async send(key, items) {
			let response: Response;
			try {
				response = await fetch(checklistUrl(key), {
					method: "PUT",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ items }),
				});
			} catch {
				return { kind: "transient" };
			}
			if (response.ok) return { kind: "ack" };
			if (
				response.status === 401 ||
				response.status === 408 ||
				response.status === 429 ||
				response.status >= 500
			)
				return { kind: "transient" };
			return { kind: "rejected", reason: await rejectionReason(response) };
		},
	};
}

async function rejectionReason(response: Response) {
	try {
		const body = (await response.json()) as { error?: unknown };
		if (typeof body.error === "string" && body.error.trim())
			return body.error.trim().slice(0, 120);
	} catch {
		// fall through to the status-based reason
	}
	return `HTTP ${response.status}`;
}

/** Downscale to ≤1600 px JPEG (~300–600 KB) before storing; strips EXIF as a side effect. */
export async function compressPhoto(
	file: File,
	maxSide = 1600,
	quality = 0.82,
): Promise<Blob> {
	const bitmap = await createImageBitmap(file);
	const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
	const canvas = document.createElement("canvas");
	canvas.width = Math.round(bitmap.width * scale);
	canvas.height = Math.round(bitmap.height * scale);
	canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
	bitmap.close();
	return new Promise((resolve, reject) =>
		canvas.toBlob(
			(b) => (b ? resolve(b) : reject(new Error("encode_failed"))),
			"image/jpeg",
			quality,
		),
	);
}

export function currentPosition(): Promise<GeolocationPosition | null> {
	if (!("geolocation" in navigator)) return Promise.resolve(null);
	return new Promise((resolve) =>
		navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), {
			enableHighAccuracy: true,
			timeout: 15_000,
			maximumAge: 30_000,
		}),
	);
}
