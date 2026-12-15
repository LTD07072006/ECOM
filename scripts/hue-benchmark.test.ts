import { describe, expect, test } from "bun:test";
import {
	hasLayerSet,
	type NetworkEvent,
	parseArgs,
	percentile,
	stats,
	summarizeNetwork,
} from "./hue-benchmark";

const origin = "http://127.0.0.1:3417";

test("requires exactly one resource per layer, with or without a version", () => {
	const paths = ["city", "wards", "roads", "pois", "companies"].map(
		(key) => `${origin}/hue/${key}.geojson`,
	);
	expect(hasLayerSet(paths)).toBe(true);
	expect(hasLayerSet(paths.map((url) => `${url}?v=abcd`))).toBe(true);
	expect(hasLayerSet([...paths, paths[0]])).toBe(false);
	expect(hasLayerSet([...paths.slice(1), paths[1]])).toBe(false);
});
describe("percentile", () => {
	test("nearest rank on six samples keeps every recorded value", () => {
		const sorted = [10, 20, 30, 40, 50, 60];
		expect(percentile(sorted, 0)).toBe(10);
		expect(percentile(sorted, 50)).toBe(30);
		expect(percentile(sorted, 100)).toBe(60);
	});

	test("returns null when there is nothing to measure", () => {
		expect(percentile([], 50)).toBeNull();
	});
});

describe("stats", () => {
	test("ignores failed (null) metrics instead of counting them as zero", () => {
		expect(stats([null, 30, 10, Number.NaN, 20])).toEqual({
			count: 3,
			min: 10,
			p50: 20,
			max: 30,
		});
	});
});

describe("summarizeNetwork", () => {
	const events: NetworkEvent[] = [
		{
			type: "request",
			requestId: "1",
			url: `${origin}/hue`,
			resourceType: "Document",
		},
		{ type: "response", requestId: "1", url: `${origin}/hue`, status: 200 },
		{ type: "data", requestId: "1", length: 1000 },
		{ type: "finish", requestId: "1", encodedDataLength: 400 },
		{
			type: "request",
			requestId: "2",
			url: `${origin}/hue/roads.geojson`,
			resourceType: "Fetch",
		},
		{
			type: "response",
			requestId: "2",
			url: `${origin}/hue/roads.geojson`,
			status: 200,
		},
		{ type: "data", requestId: "2", length: 13_000_000 },
		{ type: "finish", requestId: "2", encodedDataLength: 2_630_000 },
	];

	test("sums transfer and decoded bytes separately", () => {
		const summary = summarizeNetwork(events, origin);
		expect(summary.requests).toBe(2);
		expect(summary.transferBytes).toBe(2_630_400);
		expect(summary.decodedBytes).toBe(13_001_000);
		expect(summary.requestErrors).toEqual([]);
		expect(summary.externalRequests).toEqual([]);
	});

	test("flags a failed request, an HTTP error and an off-origin request", () => {
		const summary = summarizeNetwork(
			[
				{ type: "failed", requestId: "3", errorText: "net::ERR_FAILED" },
				{
					type: "response",
					requestId: "4",
					url: `${origin}/hue/pois.geojson`,
					status: 404,
				},
				{
					type: "request",
					requestId: "5",
					url: "https://tiles.example.com/1/2/3.png",
					resourceType: "Image",
				},
			],
			origin,
		);
		expect(summary.requestErrors).toEqual([
			"3: net::ERR_FAILED",
			"HTTP 404 http://127.0.0.1:3417/hue/pois.geojson",
		]);
		expect(summary.externalRequests).toEqual([
			"https://tiles.example.com/1/2/3.png",
		]);
	});
});

describe("parseArgs", () => {
	const env = { E2E_CHROMIUM_PATH: "/opt/chromium/chrome" };

	test("defaults to the local production build and the before label", () => {
		const args = parseArgs([], env);
		expect(args.origin).toBe("http://127.0.0.1:3417");
		expect(args.label).toBe("before");
		expect(args.contexts).toBe(3);
	});

	test("accepts the matched after invocation", () => {
		const args = parseArgs(
			[
				"--origin=http://127.0.0.1:3417",
				"--label=after",
				"--out=docs/qa/hue-after.json",
			],
			env,
		);
		expect(args.label).toBe("after");
		expect(args.out).toBe("docs/qa/hue-after.json");
	});

	test("refuses to run without a local Chromium path", () => {
		expect(() => parseArgs([], {})).toThrow(/E2E_CHROMIUM_PATH/);
	});

	test("refuses an unknown label", () => {
		expect(() => parseArgs(["--label=current"], env)).toThrow(
			/before or after/,
		);
	});
});
