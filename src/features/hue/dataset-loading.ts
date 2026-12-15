/**
 * Huế GeoJSON delivery — one content-derived version for all five files, the
 * shared request registry (dedupe, stale-request abort, retry cache bypass) and
 * the load order that puts boundaries and profiles ahead of the 13 MB road
 * file. No filesystem read and no hashing on the client: the version arrives
 * with the page.
 */

import { failureCodes } from "./hue-workspace-copy";
import { type DatasetKey, datasetOrder, type LoadMap } from "./workspace-data";

/** Published static files. They are served as-is; only the query changes. */
export const datasetPaths: Record<DatasetKey, string> = {
	city: "/hue/city.geojson",
	wards: "/hue/wards.geojson",
	roads: "/hue/roads.geojson",
	pois: "/hue/pois.geojson",
	companies: "/hue/companies.geojson",
};

const encoder = new TextEncoder();

function fnv1a32(bytes: Uint8Array, seed: number): number {
	let hash = seed;
	for (const byte of bytes) {
		hash = Math.imul((hash ^ byte) >>> 0, 0x01000193) >>> 0;
	}
	return hash;
}

/**
 * One short version shared by all five layers, derived from the per-file
 * content digests in dataset order. Every layer moves together, so a data
 * release can never serve a mix of two versions (EC-35).
 */
export function datasetVersion(digests: Record<DatasetKey, string>): string {
	const bytes = encoder.encode(
		datasetOrder.map((key) => `${key}:${digests[key]}\n`).join(),
	);
	const head = fnv1a32(bytes, 0x811c9dc5).toString(36);
	return `${head}-${fnv1a32(bytes, 0x9e3779b9).toString(36)}`;
}

/**
 * `?v=` makes each URL content-addressed, so a reload reuses the cached body
 * and a release misses it. A retry adds a count: it is a different URL, which
 * is what makes it skip a cached bad response.
 */
export function datasetUrl(path: string, version: string, attempt = 0): string {
	return attempt > 0
		? `${path}?v=${encodeURIComponent(version)}&retry=${attempt}`
		: `${path}?v=${encodeURIComponent(version)}`;
}

/** A layer waits for these to settle — one file failing must not block it. */
export const datasetGates: Partial<Record<DatasetKey, readonly DatasetKey[]>> =
	{
		roads: ["wards", "city"],
	};

/** True once every gated layer has finished, whether it loaded or failed. */
export function datasetMayStart(key: DatasetKey, loads: LoadMap): boolean {
	const gates = datasetGates[key];
	if (!gates) return true;
	return gates.every((gate) => {
		const state = loads[gate];
		return state !== undefined && state.status !== "loading";
	});
}

export type DatasetFetcher = (
	url: string,
	signal: AbortSignal,
) => Promise<GeoJSON.FeatureCollection>;

export async function readCollection(
	url: string,
	signal: AbortSignal,
): Promise<GeoJSON.FeatureCollection> {
	const response = await fetch(url, { signal });
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	const body = (await response.json()) as GeoJSON.FeatureCollection;
	if (body?.type !== "FeatureCollection" || !Array.isArray(body.features))
		throw new Error(failureCodes.shape);
	return body;
}

type Pending = {
	url: string;
	controller: AbortController;
	result: Promise<GeoJSON.FeatureCollection>;
};

const pending = new Map<DatasetKey, Pending>();
const published = new Map<
	DatasetKey,
	{ url: string; value: GeoJSON.FeatureCollection }
>();

/**
 * Loads one layer once per URL. A second call for the same URL — React
 * StrictMode's remount, a locale switch, a re-render — joins the request in
 * flight instead of starting another one. A different URL for the same layer (a
 * retry, or a new data version) aborts the stale request first. Failures are
 * never cached, so a retry always refetches. Unmounting aborts nothing: the
 * response stays for the next mount instead of being thrown away and refetched.
 */
export function loadDataset(
	key: DatasetKey,
	url: string,
	fetchCollection: DatasetFetcher = readCollection,
): Promise<GeoJSON.FeatureCollection> {
	const ready = published.get(key);
	if (ready?.url === url) return Promise.resolve(ready.value);

	const running = pending.get(key);
	if (running?.url === url) return running.result;
	running?.controller.abort();

	const controller = new AbortController();
	const result = fetchCollection(url, controller.signal).then(
		(value) => {
			published.set(key, { url, value });
			if (pending.get(key)?.url === url) pending.delete(key);
			return value;
		},
		(error: unknown) => {
			if (pending.get(key)?.url === url) pending.delete(key);
			throw error;
		},
	);
	pending.set(key, { url, controller, result });
	return result;
}
