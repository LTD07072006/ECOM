// Minimal IndexedDB outbox for field work done without signal.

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
export type QueuedChecklist = {
	kind: "checklist";
	id: string; // `${surveyId}` — latest edit wins
	projectId: string;
	surveyId: string;
	items: unknown;
};
export type QueueItem = QueuedPhoto | QueuedChecklist;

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

export const enqueue = (item: QueueItem) => tx("readwrite", (s) => s.put(item));
export const remove = (id: string) => tx("readwrite", (s) => s.delete(id));
export const pending = () =>
	tx<QueueItem[]>("readonly", (s) => s.getAll() as IDBRequest<QueueItem[]>);

/** Push everything queued; items stay queued on network/server errors (except 4xx rejects). */
export async function flush(): Promise<{
	sent: number;
	failed: number;
	rejected: number;
}> {
	let sent = 0;
	let failed = 0;
	let rejected = 0;
	for (const item of await pending()) {
		const base = `/api/projects/${item.projectId}/surveys/${item.surveyId}`;
		try {
			let r: Response;
			if (item.kind === "photo") {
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
				r = await fetch(`${base}/photos`, { method: "POST", body: form });
			} else {
				r = await fetch(`${base}/checklist`, {
					method: "PUT",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ items: item.items }),
				});
			}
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
