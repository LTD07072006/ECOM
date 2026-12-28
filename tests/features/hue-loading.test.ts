import { describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { datasetVersion, layerVersion } from "@/features/hue/dataset-version";
import config from "../../next.config";
import {
	datasetGates,
	datasetMayStart,
	datasetPaths,
	datasetPreloadOrder,
	datasetPreloadUrls,
	datasetUrl,
	loadDataset,
	subscribeDataset,
} from "../../src/features/hue/dataset-loading";
import {
	type DatasetKey,
	datasetOrder,
	type LoadMap,
} from "../../src/features/hue/workspace-data";

const collection = (id: string): GeoJSON.FeatureCollection => ({
	type: "FeatureCollection",
	features: [
		{
			type: "Feature",
			geometry: { type: "Point", coordinates: [107.6, 16.46] },
			properties: { id, name: id },
		},
	],
});

const digests = (tag: string): Record<DatasetKey, string> =>
	Object.fromEntries(
		datasetOrder.map((key) => [key, `${key}-${tag}`]),
	) as Record<DatasetKey, string>;

const settle = (status: "ready" | "failed"): LoadMap[DatasetKey] =>
	status === "ready"
		? { status: "ready", value: collection("w") }
		: { status: "failed", message: "ERR_NETWORK" };

describe("Huế dataset delivery", () => {
	test("a real file change replaces the release fingerprint", async () => {
		const dir = await mkdtemp(join(tmpdir(), "hue-release-"));
		try {
			for (const key of datasetOrder)
				await writeFile(
					join(dir, `${key}.geojson`),
					JSON.stringify(collection(key)),
				);
			const version = await layerVersion(dir);
			expect(await layerVersion(dir)).toBe(version);
			await writeFile(
				join(dir, "roads.geojson"),
				JSON.stringify(collection("new roads")),
			);
			expect(await layerVersion(dir)).not.toBe(version);
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	});
	test("only the last unsubscribe aborts, with a grace microtask for StrictMode", async () => {
		const signals: AbortSignal[] = [];
		const fetcher = (_: string, signal: AbortSignal) => {
			signals.push(signal);
			return new Promise<GeoJSON.FeatureCollection>((_, reject) =>
				signal.addEventListener("abort", () => reject(new Error("aborted"))),
			);
		};
		const subscribe = () => subscribeDataset("city", "away", fetcher);
		const a = subscribe();
		a.result.catch(() => {});
		a.release();
		const b = subscribe(),
			c = subscribe();
		b.release();
		await Promise.resolve();
		expect(signals).toHaveLength(1);
		expect(signals[0].aborted).toBe(false);
		c.release();
		await Promise.resolve();
		expect(signals[0].aborted).toBe(true);
		await expect(a.result).rejects.toThrow("aborted");
	});
	test("a missing layer still gives the surviving files a usable version", async () => {
		expect(await layerVersion("tests/fixtures/hue-unpublished")).toMatch(
			/^[a-f0-9]{16}$/,
		);
	});
	test("one version keys every layer, so a release moves all five URLs together", () => {
		const before = digests("a");
		const after = { ...before, roads: "roads-b" };
		const urls = (version: string) =>
			datasetOrder.map((key) => datasetUrl(datasetPaths[key], version));

		const cold = urls(datasetVersion(before));
		expect(cold).toEqual([
			`/hue/city.geojson?v=${datasetVersion(before)}`,
			`/hue/wards.geojson?v=${datasetVersion(before)}`,
			`/hue/roads.geojson?v=${datasetVersion(before)}`,
			`/hue/pois.geojson?v=${datasetVersion(before)}`,
			`/hue/companies.geojson?v=${datasetVersion(before)}`,
		]);

		// One file changing republishes the whole set: no fixed date, no mixed pair.
		expect(datasetVersion(after)).not.toBe(datasetVersion(before));
		const warm = urls(datasetVersion(after));
		expect(warm).toHaveLength(5);
		for (const [index, url] of warm.entries()) {
			expect(url).not.toBe(cold[index]);
		}
		expect(datasetVersion(before)).toBe(datasetVersion({ ...before }));
	});

	test("a retry is a different URL, so it cannot read a cached bad body", () => {
		const first = datasetUrl("/hue/roads.geojson", "abc", 0);
		expect(first).toBe("/hue/roads.geojson?v=abc");
		expect(datasetUrl("/hue/roads.geojson", "abc", 1)).toBe(
			"/hue/roads.geojson?v=abc&retry=1",
		);
		expect(datasetUrl("/hue/roads.geojson", "abc", 2)).not.toBe(
			datasetUrl("/hue/roads.geojson", "abc", 1),
		);
		expect(datasetUrl("/hue/pois.geojson", "")).toBe("/hue/pois.geojson?v=");
	});

	test("only canonical versioned layers get long-lived browser caching", async () => {
		const rules = await config.headers();
		const layers = rules.find((rule) => rule.source.includes("geojson"));
		expect(layers?.has).toEqual([
			{ type: "query", key: "v", value: "[a-f0-9]{16}" },
		]);
		expect(layers?.missing).toEqual([{ type: "query", key: "retry" }]);
		expect(layers?.headers).toContainEqual({
			key: "Cache-Control",
			value: "private, max-age=31536000, immutable",
		});
	});

	test("hint boundaries before roads, leaving parsing behind the gate", () => {
		const version = datasetVersion(digests("a"));
		const hinted = datasetPreloadUrls(version);
		expect(datasetPreloadOrder).toEqual([
			...(datasetGates.roads ?? []),
			"roads",
		]);
		expect(hinted).toEqual([
			datasetUrl(datasetPaths.wards, version),
			datasetUrl(datasetPaths.city, version),
			datasetUrl(datasetPaths.roads, version),
		]);
		// A hint never carries a retry, which is a different URL by design.
		expect(hinted.some((href) => href.includes("retry="))).toBe(false);
		// A release moves the hints with the layers: no stale preload.
		expect(
			datasetPreloadUrls(datasetVersion({ ...digests("a"), roads: "b" })),
		).not.toEqual(hinted);
	});

	test("boundaries and profiles settle before the detailed road file starts", () => {
		expect(datasetGates.roads).toEqual(["wards", "city"]);
		expect(datasetOrder.filter((key) => datasetGates[key])).toEqual(["roads"]);

		const loading: LoadMap = { city: { status: "loading" } };
		expect(datasetMayStart("roads", loading)).toBe(false);
		expect(datasetMayStart("pois", loading)).toBe(true);
		expect(datasetMayStart("companies", loading)).toBe(true);

		expect(
			datasetMayStart("roads", {
				city: settle("ready"),
				wards: { status: "loading" },
			}),
		).toBe(false);
		// A failed boundary still releases the gate: one file cannot hide roads.
		expect(
			datasetMayStart("roads", {
				city: settle("ready"),
				wards: settle("failed"),
			}),
		).toBe(true);
	});

	test("a remount at the same URL joins the request in flight", async () => {
		let calls = 0;
		const fetcher = async () => {
			calls += 1;
			return collection("city");
		};
		const url = datasetUrl(datasetPaths.city, "join");
		const [one, two] = await Promise.all([
			loadDataset("city", url, fetcher),
			loadDataset("city", url, fetcher),
		]);
		expect(calls).toBe(1);
		expect(one).toBe(two);

		// A later mount reuses the published body without touching the network.
		expect(await loadDataset("city", url, fetcher)).toBe(one);
		expect(calls).toBe(1);
	});

	test("a new URL for the same layer aborts the stale request", async () => {
		const signals: AbortSignal[] = [];
		const record = (body: () => GeoJSON.FeatureCollection) => {
			return (_url: string, signal: AbortSignal) => {
				signals.push(signal);
				return Promise.resolve(body());
			};
		};
		const slow = (_url: string, signal: AbortSignal) => {
			signals.push(signal);
			return new Promise<GeoJSON.FeatureCollection>((_resolve, reject) => {
				signal.addEventListener("abort", () => reject(new Error("aborted")));
			});
		};
		const stale = loadDataset(
			"wards",
			datasetUrl(datasetPaths.wards, "stale"),
			slow,
		);
		stale.catch(() => undefined);
		expect(signals[0]?.aborted).toBe(false);

		const fresh = await loadDataset(
			"wards",
			datasetUrl(datasetPaths.wards, "fresh"),
			record(() => collection("wards")),
		);
		expect(signals[0]?.aborted).toBe(true);
		expect(signals[1]?.aborted).toBe(false);
		expect(fresh.features).toHaveLength(1);
	});

	test("a stale response cannot overwrite a newer version even if cancellation was ignored", async () => {
		let release!: (value: GeoJSON.FeatureCollection) => void;
		const delayed = loadDataset(
			"pois",
			"v1",
			() =>
				new Promise((resolve) => {
					release = resolve;
				}),
		);
		const current = await loadDataset("pois", "v2", async () =>
			collection("fresh"),
		);
		release(collection("stale"));
		await delayed;
		expect(
			await loadDataset("pois", "v2", async () => collection("refetched")),
		).toBe(current);
	});
	test("a failed load is never cached, so a retry refetches", async () => {
		let calls = 0;
		const fetchFail = () => {
			calls += 1;
			return Promise.reject(new Error("HTTP 503"));
		};
		const failUrl = datasetUrl(datasetPaths.companies, "retry");
		await expect(loadDataset("companies", failUrl, fetchFail)).rejects.toThrow(
			"HTTP 503",
		);
		await expect(loadDataset("companies", failUrl, fetchFail)).rejects.toThrow(
			"HTTP 503",
		);
		expect(calls).toBe(2);

		const retry = datasetUrl(datasetPaths.companies, "retry", 1);
		const body = await loadDataset("companies", retry, async () =>
			collection("companies"),
		);
		expect(body.features).toHaveLength(1);
		// Another route starts at attempt zero but must reuse the successful retry.
		expect(await loadDataset("companies", failUrl, fetchFail)).toBe(body);
		expect(calls).toBe(2);
		await expect(
			loadDataset(
				"companies",
				datasetUrl(datasetPaths.companies, "new-version"),
				fetchFail,
			),
		).rejects.toThrow("HTTP 503");
	});
});
