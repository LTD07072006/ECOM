/**
 * Huế GeoJSON delivery — one content-derived version for all five files, the
 * shared request registry (dedupe, stale-request abort, retry cache bypass) and
 * the load order that puts boundaries and profiles ahead of the 13 MB road
 * file. No filesystem read and no hashing on the client: the version arrives
 * with the page.
 */

import { failureCodes } from "./hue-workspace-copy";
import type { DatasetKey, LoadMap } from "./workspace-data";

/** Published static files. They are served as-is; only the query changes. */
export const datasetPaths: Record<DatasetKey, string> = {
	city: "/hue/city.geojson",
	wards: "/hue/wards.geojson",
	roads: "/hue/roads.geojson",
	pois: "/hue/pois.geojson",
	companies: "/hue/companies.geojson",
};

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

/** Overlap the road transfer with hydration, but gate its expensive JSON parse. */
export const datasetPreloadOrder: readonly DatasetKey[] = [
	...(datasetGates.roads ?? []),
	"roads",
];

/**
 * The hint hrefs. They must be byte-identical to what `subscribeDataset` asks
 * for on its first attempt, or the preload is downloaded twice.
 */
export function datasetPreloadUrls(version: string): string[] {
	return datasetPreloadOrder.map((key) =>
		datasetUrl(datasetPaths[key], version),
	);
}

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
	const response = await fetch(url, {
		signal,
		cache: url.includes("&retry=") ? "reload" : "default",
	});
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	const body = (await response.json()) as GeoJSON.FeatureCollection;
	if (body?.type !== "FeatureCollection" || !Array.isArray(body.features))
		throw new Error(failureCodes.shape);
	return body;
}

type Pending = {
	subscribers: number;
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
 * never cached, so a retry always refetches. Completed layers survive remounts.
 */
export function loadDataset(
	key: DatasetKey,
	url: string,
	fetchCollection: DatasetFetcher = readCollection,
): Promise<GeoJSON.FeatureCollection> {
	const running = pending.get(key);
	if (running?.url === url) return running.result;
	if (running) {
		pending.delete(key);
		running.controller.abort();
	}
	const ready = published.get(key);
	// A successful retry also repairs the canonical URL for the next route.
	if (ready && (ready.url === url || ready.url.startsWith(`${url}&retry=`)))
		return Promise.resolve(ready.value);

	const controller = new AbortController();
	const result = fetchCollection(url, controller.signal).then(
		(value) => {
			if (pending.get(key)?.controller === controller) {
				published.set(key, { url, value });
				pending.delete(key);
			}
			return value;
		},
		(error: unknown) => {
			if (pending.get(key)?.controller === controller) pending.delete(key);
			throw error;
		},
	);
	pending.set(key, { url, controller, result, subscribers: 0 });
	return result;
}

/** True when the requested URL is already published in memory for this layer. */
export function hasPublishedDataset(key: DatasetKey, url: string): boolean {
	return published.get(key)?.url === url;
}

export function subscribeDataset(
	key: DatasetKey,
	url: string,
	fetcher?: DatasetFetcher,
) {
	const result = loadDataset(key, url, fetcher);
	const request = pending.get(key);
	if (request) request.subscribers++;
	return {
		result,
		release() {
			if (!request || --request.subscribers > 0) return;
			// StrictMode reattaches synchronously, unlike navigation away from the workspace.
			queueMicrotask(() => {
				if (request.subscribers === 0 && pending.get(key) === request) {
					pending.delete(key);
					request.controller.abort();
				}
			});
		},
	};
}
