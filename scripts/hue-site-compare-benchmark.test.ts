import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Data } from "../src/features/hue/model";
import {
	expectedScores,
	isLocalRequest,
	parseArgs,
	presetPins,
	type Run,
	stepSpecs,
	summaryOf,
} from "./hue-site-compare-benchmark";

const root = join(import.meta.dir, "..");
const read = (name: string) =>
	JSON.parse(
		readFileSync(join(root, "public/hue", `${name}.geojson`), "utf8"),
	) as GeoJSON.FeatureCollection;
const data: Data = {
	city: read("city"),
	wards: read("wards"),
	roads: read("roads"),
	pois: read("pois"),
	companies: read("companies"),
};
const pins = presetPins(data);
const chromium = "/fake/chrome";

describe("parseArgs", () => {
	test("defaults to the isolated local origin, five runs and the before label", () => {
		const args = parseArgs([], { E2E_CHROMIUM_PATH: chromium });
		expect(args.origin).toBe("http://127.0.0.1:3418");
		expect(args.label).toBe("before");
		expect(args.runs).toBe(5);
		expect(args.out).toBe("");
		expect(args.executablePath).toBe(chromium);
	});

	test("normalises the origin and accepts explicit flags", () => {
		const args = parseArgs(
			[
				"--origin=http://127.0.0.1:3419/hue",
				"--label=after",
				"--runs=7",
				"--out=out.json",
			],
			{ E2E_CHROMIUM_PATH: chromium },
		);
		expect(args.origin).toBe("http://127.0.0.1:3419");
		expect(args.label).toBe("after");
		expect(args.runs).toBe(7);
		expect(args.out).toBe("out.json");
	});

	test("refuses a few-sample run, an unknown label and a missing browser", () => {
		expect(() =>
			parseArgs(["--runs=4"], { E2E_CHROMIUM_PATH: chromium }),
		).toThrow("--runs must be an integer between 5 and 20");
		expect(() =>
			parseArgs(["--label=later"], { E2E_CHROMIUM_PATH: chromium }),
		).toThrow("--label must be before or after");
		expect(() => parseArgs([], {})).toThrow("E2E_CHROMIUM_PATH");
		expect(() =>
			parseArgs(["--contexts=3"], { E2E_CHROMIUM_PATH: chromium }),
		).toThrow("Unknown argument");
	});
});

describe("isLocalRequest", () => {
	test("keeps the served origin and blocks every other host", () => {
		expect(
			isLocalRequest("http://127.0.0.1:3418/hue", "http://127.0.0.1:3418"),
		).toBe(true);
		expect(
			isLocalRequest("http://wemap.example/tile.png", "http://127.0.0.1:3418"),
		).toBe(false);
		expect(
			isLocalRequest("http://127.0.0.1:3419/hue", "http://127.0.0.1:3418"),
		).toBe(false);
		expect(isLocalRequest("not a url", "http://127.0.0.1:3418")).toBe(false);
	});
});

describe("preset and expected scores", () => {
	test("resolves the three sample cafés in preset order", () => {
		expect(pins.map((pin) => pin.name)).toEqual([
			"Mọt",
			"Highlands Coffee",
			"Mr. Rado",
		]);
	});

	test("renders the recorded production scores per radius", () => {
		expect(expectedScores(data, pins, "food", 0.5)).toEqual([
			"60,00",
			"63,95",
			"61,12",
		]);
		expect(expectedScores(data, pins, "food", 1)).toEqual([
			"64,21",
			"64,61",
			"63,95",
		]);
		expect(expectedScores(data, pins, "food", 2)).toEqual([
			"64,21",
			"62,63",
			"62,63",
		]);
	});

	test("orders the four steps and keeps each radius result distinct", () => {
		const specs = stepSpecs(data, pins);
		expect(specs.map((spec) => spec.name)).toEqual([
			"preset",
			"radius-0.5",
			"radius-1",
			"radius-2",
		]);
		expect(specs.map((spec) => spec.button)).toEqual([
			"So sánh 3 quán mẫu",
			"500 m",
			"1 km",
			"2 km",
		]);
		// The preset itself sets the radius to 1 km, so its scores are the 1 km set.
		expect(specs[0].expect).toEqual(specs[2].expect);
		expect(specs[0].previous).toEqual([]);
		const radiiSets = new Set(
			specs
				.filter((spec) => spec.name !== "preset")
				.map((s) => s.expect.join("|")),
		);
		expect(radiiSets.size).toBe(3);
	});

	test("every radius step must change the previous result", () => {
		for (const spec of stepSpecs(data, pins).filter(
			(s) => s.name !== "preset",
		)) {
			expect(spec.previous.join("|")).not.toBe(spec.expect.join("|"));
		}
	});

	test("fails loudly when a preset mark is missing", () => {
		const empty: Data = {
			...data,
			pois: { type: "FeatureCollection", features: [] },
		};
		expect(() => presetPins(empty)).toThrow(
			"Preset node/9852477504 (Mọt) is missing",
		);
	});
});

function run(ms: readonly (number | null)[]): Run {
	const names = ["preset", "radius-0.5", "radius-1", "radius-2"] as const;
	return {
		run: 1,
		steps: names.map((name, index) => ({
			name,
			expect: [],
			measurement: {
				pointerDownMs: null,
				paintedMs: null,
				ms: ms[index] ?? null,
				scores: [],
				pressed: [],
				asserted: true,
				timedOut: false,
			},
		})),
		blockedRequests: [],
		requestFailures: [],
		requestStatuses: [],
		consoleErrors: [],
		pageErrors: [],
		viewport: { width: 1366, height: 768, dpr: 1 },
	};
}

describe("summaryOf", () => {
	test("nearest-rank p50 and slowest per step, unfinite values dropped", () => {
		const runs = [run([10, 80, 30, 50]), run([20, null, 40, 70])];
		const summary = summaryOf(runs);
		expect(summary.runs).toBe(2);
		expect(summary.steps.preset.stats.count).toBe(2);
		expect(summary.steps.preset.raw).toEqual([10, 20]);
		expect(summary.steps.preset.p50).toBe(10);
		expect(summary.steps.preset.slowest).toBe(20);
		expect(summary.steps["radius-0.5"].stats.count).toBe(1);
		expect(summary.steps["radius-0.5"].slowest).toBe(80);
		expect(summary.steps["radius-1"].raw).toEqual([30, 40]);
		expect(summary.steps["radius-1"].p50).toBe(30);
		expect(summary.steps["radius-2"].slowest).toBe(70);
	});
});
