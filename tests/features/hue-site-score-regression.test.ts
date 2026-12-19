/**
 * Regression suite for `hue-site-score.v2` against the real published
 * `public/hue/*.geojson` snapshot and Compare A/B demo pins (`demoCenters`).
 *
 * Ensures formula parity, unrounded vs 1-decimal display rounding (preventing
 * double-rounding drift), 20/20 sensitivity matrix stability, and exact
 * 36 vs 38 ward reference coverage counts/exclusions.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildCompareAnalysis } from "../../src/features/hue/compare-analysis";
import type { Data } from "../../src/features/hue/model";
import {
	precomputedSamples,
	SITE_FORMULA_VERSION,
	SITE_REFERENCE_COVERAGE,
	SITE_REFERENCE_VERSION,
} from "../../src/features/hue/site-index";
import { scoreSitesDetailed } from "../../src/features/hue/site-score";
import { demoCenters } from "../../src/features/hue/studies/study";

const dir = join(import.meta.dir, "../../public/hue");

function load(name: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(dir, `${name}.geojson`), "utf8"),
	) as GeoJSON.FeatureCollection;
}

const data: Data = {
	city: load("city"),
	wards: load("wards"),
	roads: load("roads"),
	pois: load("pois"),
	companies: load("companies"),
	version: SITE_REFERENCE_VERSION,
};

const demoPins = demoCenters.slice(0, 2).map((coords, index) => ({
	lon: coords.lon,
	lat: coords.lat,
	name: index === 0 ? "A" : "B",
}));

function round1(value: number | null): number | null {
	if (value === null) return null;
	return Number(value.toFixed(1));
}

describe("hue-site-score.v2 regression parity", () => {
	test("row 1: cafe, 500 m, 40/35/25", () => {
		const [a, b] = scoreSitesDetailed(data, demoPins, "cafe", 0.5, {
			demand: 40,
			competition: 35,
			access: 25,
		});
		expect(a.formulaVersion).toBe("hue-site-score.v2");
		expect(SITE_FORMULA_VERSION).toBe("hue-site-score.v2");
		expect(a.scoreRaw).toBeCloseTo(70.07, 1);
		expect(round1(a.scoreRaw)).toBe(70.1);
		expect(b.scoreRaw).toBeCloseTo(59.87, 1);
		expect(round1(b.scoreRaw)).toBe(59.9);
		const lead = (a.scoreRaw ?? 0) - (b.scoreRaw ?? 0);
		expect(lead).toBeCloseTo(10.2, 1);
		expect(round1(lead)).toBe(10.2);
		expect(a.thinSample).toBe(true);
		expect(b.thinSample).toBe(false);
	});

	test("row 2: restaurant, 500 m, 40/35/25 (avoids double-rounding 58.947 -> 59.0)", () => {
		const [a, b] = scoreSitesDetailed(data, demoPins, "restaurant", 0.5, {
			demand: 40,
			competition: 35,
			access: 25,
		});
		expect(a.scoreRaw).toBeCloseTo(71.91, 1);
		expect(round1(a.scoreRaw)).toBe(71.9);
		expect(b.scoreRaw).toBeCloseTo(58.947, 2);
		expect(round1(b.scoreRaw)).toBe(58.9);
		// Guards against the bug where `score` (58.95) double-rounds to 59.0.
		expect(b.score).toBe(58.95);
		expect(round1(b.score)).toBe(59.0);
		const lead = (a.scoreRaw ?? 0) - (b.scoreRaw ?? 0);
		expect(lead).toBeCloseTo(12.96, 1);
		expect(round1(lead)).toBe(13.0);
	});

	test("row 3: restaurant, 1 km, 25/25/50 (rank flips to B)", () => {
		const [a, b] = scoreSitesDetailed(data, demoPins, "restaurant", 1, {
			demand: 25,
			competition: 25,
			access: 50,
		});
		expect(a.scoreRaw).toBeCloseTo(71.71, 1);
		expect(round1(a.scoreRaw)).toBe(71.7);
		expect(b.scoreRaw).toBeCloseTo(72.37, 1);
		expect(round1(b.scoreRaw)).toBe(72.4);
		const leadB = (b.scoreRaw ?? 0) - (a.scoreRaw ?? 0);
		expect(leadB).toBeCloseTo(0.66, 1);
		expect(round1(leadB)).toBe(0.7);
	});

	test("row 4: restaurant, 1 km, 40/35/25", () => {
		const [a, b] = scoreSitesDetailed(data, demoPins, "restaurant", 1, {
			demand: 40,
			competition: 35,
			access: 25,
		});
		expect(a.scoreRaw).toBeCloseTo(63.553, 2);
		expect(round1(a.scoreRaw)).toBe(63.6);
		expect(b.scoreRaw).toBeCloseTo(62.237, 2);
		expect(round1(b.scoreRaw)).toBe(62.2);
		const lead = (a.scoreRaw ?? 0) - (b.scoreRaw ?? 0);
		expect(lead).toBeCloseTo(1.32, 1);
		expect(round1(lead)).toBe(1.3);
	});

	test("20/20 cafe sensitivity matrix: all 20 valid and A leads 20/20", () => {
		const analysis = buildCompareAnalysis({
			data,
			sites: demoPins.map((pin) => ({
				lon: pin.lon,
				lat: pin.lat,
				name: pin.name,
			})),
			industry: "cafe",
			radiusKm: 0.5,
			weights: { demand: 40, competition: 35, access: 25 },
		});
		expect(analysis.matrix.totalConfigs).toBe(20);
		expect(analysis.matrix.validConfigs).toBe(20);
		expect(analysis.matrix.ties).toBe(0);
		const winsA = analysis.matrix.winsBySite.find((w) => w.letter === "A");
		const winsB = analysis.matrix.winsBySite.find((w) => w.letter === "B");
		expect(winsA?.wins).toBe(20);
		expect(winsB?.wins).toBe(0);
	});

	test("SITE_REFERENCE_COVERAGE explains 36 wards at 250 m vs 38 wards at 500 m–2 km", () => {
		const wardCodes = (data.wards?.features ?? []).map((feature) => {
			const props = (feature.properties ?? {}) as Record<string, unknown>;
			return String(props.code ?? props.id ?? "");
		});
		expect(wardCodes.length).toBe(40);

		const cov250 = SITE_REFERENCE_COVERAGE["cafe|0.25"];
		expect(cov250.totalWards).toBe(40);
		expect(cov250.validSamples).toBe(36);
		expect(cov250.excludedSamples).toBe(4);
		expect(cov250.excludedReasons.no_poi_in_ward).toBe(2);
		expect(cov250.excludedReasons.no_road_in_circle).toBe(2);

		for (const radius of [0.5, 1, 2]) {
			const cov = SITE_REFERENCE_COVERAGE[`cafe|${radius}`];
			expect(cov.totalWards).toBe(40);
			expect(cov.validSamples).toBe(38);
			expect(cov.excludedSamples).toBe(2);
			expect(cov.excludedReasons.no_poi_in_ward).toBe(2);
			expect(cov.excludedReasons.no_road_in_circle ?? 0).toBe(0);
		}

		const samples250 = precomputedSamples(data, "cafe", 0.25);
		const samples500 = precomputedSamples(data, "cafe", 0.5);
		const samples1000 = precomputedSamples(data, "cafe", 1);
		const samples2000 = precomputedSamples(data, "cafe", 2);
		expect(samples250).not.toBeNull();
		expect(samples500).not.toBeNull();
		expect(samples1000).not.toBeNull();
		expect(samples2000).not.toBeNull();

		const set250 = new Set(samples250?.map((s) => s.ward));
		const set500 = new Set(samples500?.map((s) => s.ward));
		const set1000 = new Set(samples1000?.map((s) => s.ward));
		const set2000 = new Set(samples2000?.map((s) => s.ward));

		const excluded500 = wardCodes.filter((code) => !set500.has(code)).sort();
		const excluded1000 = wardCodes.filter((code) => !set1000.has(code)).sort();
		const excluded2000 = wardCodes.filter((code) => !set2000.has(code)).sort();
		const excluded250Only = wardCodes
			.filter((code) => set500.has(code) && !set250.has(code))
			.sort();

		// Nam Đông (20179) and Long Quảng (20182) excluded across all radii.
		expect(excluded500).toEqual(["20179", "20182"]);
		expect(excluded1000).toEqual(["20179", "20182"]);
		expect(excluded2000).toEqual(["20179", "20182"]);
		// Phú Hồ (19918) and Phú Bài (19960) excluded only at 250 m.
		expect(excluded250Only).toEqual(["19918", "19960"]);
	});
});
