/**
 * Top 5 survey sites (Hue): real-snapshot cold/warm ranking, Compare score
 * parity (1e-6), Compare tie threshold, diversity spacing, zero vs missing,
 * ward scope with cross-ward circles, explicit anchor exclusion, run keys and
 * cancellation.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildCompareAnalysis } from "../../src/features/hue/compare-analysis";
import type { Data } from "../../src/features/hue/model";
import { distanceKm } from "../../src/features/hue/points";
import { SITE_REFERENCE_VERSION } from "../../src/features/hue/site-index";
import {
	rankEligible,
	rankTopSites,
	topSiteCoverage,
	topSiteSensitivity,
	TOP_TIE_EPSILON,
	type TopOptions,
	topMinDistanceM,
	topRunKey,
} from "../../src/features/hue/site-ranking";
import {
	industryWeights,
	scoreSitesDetailed,
} from "../../src/features/hue/site-score";

const dir = join(import.meta.dir, "../../public/hue");

function load(name: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(dir, `${name}.geojson`), "utf8"),
	) as GeoJSON.FeatureCollection;
}

function realData(): Data {
	return {
		city: load("city"),
		wards: load("wards"),
		roads: load("roads"),
		pois: load("pois"),
		companies: load("companies"),
		version: SITE_REFERENCE_VERSION,
	};
}

const lon0 = 107.55;
const lat0 = 16.45;
const side = 0.02;

function fc(features: GeoJSON.Feature[]): GeoJSON.FeatureCollection {
	return { type: "FeatureCollection", features };
}

function wardFeature(
	code: string,
	name: string,
	west: number,
	lat: number,
	population = 15000,
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: {
			type: "Polygon",
			coordinates: [
				[
					[west, lat],
					[west + side, lat],
					[west + side, lat + side],
					[west, lat + side],
					[west, lat],
				],
			],
		},
		properties: {
			id: code,
			code,
			name,
			population,
			areaKm2: side * side * 111 * 111,
		},
	};
}

function pointFeature(
	id: string,
	kind: string,
	lon: number,
	lat: number,
	ward: string,
	extra: Record<string, unknown> = {},
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: { type: "Point", coordinates: [lon, lat] },
		properties: {
			id,
			name: id,
			kind,
			ward,
			verification: "unverified",
			...extra,
		},
	};
}

function roadFeature(
	id: string,
	lon: number,
	lat: number,
	lengthKm: number,
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: {
			type: "LineString",
			coordinates: [
				[lon, lat],
				[lon + lengthKm, lat],
			],
		},
		properties: { id, name: id, kind: "primary", alley: false },
	};
}

function cityFeature(margin: number): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: {
			type: "Polygon",
			coordinates: [
				[
					[lon0 - margin, lat0 - margin],
					[lon0 + 6 * side + margin, lat0 - margin],
					[lon0 + 6 * side + margin, lat0 + side + margin],
					[lon0 - margin, lat0 + side + margin],
					[lon0 - margin, lat0 - margin],
				],
			],
		},
		properties: { id: "city", name: "Synthetic Huế" },
	};
}

/** Six equal wards: one cafe, one company, one main road each. */
function equalData(
	options: {
		roads?: boolean;
		perWard?: number;
		extraClose?: boolean;
		edge?: boolean;
	} = {},
): Data {
	const {
		roads = true,
		perWard = 1,
		extraClose = false,
		edge = false,
	} = options;
	const wards: GeoJSON.Feature[] = [];
	const pois: GeoJSON.Feature[] = [];
	const roadFeatures: GeoJSON.Feature[] = [];
	const companies: GeoJSON.Feature[] = [];
	for (let index = 0; index < 6; index += 1) {
		const west = lon0 + index * side;
		const cx = west + side / 2;
		const cy = lat0 + side / 2;
		const code = String(30000 + index);
		wards.push(wardFeature(code, `Phường ${index}`, west, lat0));
		roadFeatures.push(roadFeature(`way/r-${index}`, west, cy, side));
		companies.push(
			pointFeature(`comp/${index}`, "trade", cx + 0.0003, cy, code, {
				sample: true,
				siteType: "osm-company",
			}),
		);
		for (let item = 0; item < perWard; item += 1) {
			const id = perWard === 1 ? `eq/c-${index}` : `eq/c-${index}-${item}`;
			pois.push(pointFeature(id, "cafe", cx + item * 0.0001, cy, code));
		}
		if (extraClose && index === 0)
			pois.push(pointFeature("eq/c-0b", "cafe", cx + 0.0005, cy, code));
		if (edge && index === 0)
			pois.push(
				pointFeature("poi/edge", "cafe", west + side - 0.0005, cy, code),
			);
	}
	return {
		version: "synthetic-equal-v1",
		city: fc([cityFeature(0.005)]),
		wards: fc(wards),
		...(roads ? { roads: fc(roadFeatures) } : {}),
		pois: fc(pois),
		companies: fc(companies),
	};
}

/**
 * Equal wards plus one cafe near the city corner whose demand is below every
 * reference ward, so with demand-only weights its valid scoreRaw is exactly 0.
 */
function lowDemandData(roads = true): Data {
	const wards: GeoJSON.Feature[] = [];
	const pois: GeoJSON.Feature[] = [];
	const roadFeatures: GeoJSON.Feature[] = [];
	const companies: GeoJSON.Feature[] = [];
	for (let index = 0; index < 6; index += 1) {
		const west = lon0 + index * side;
		const cx = west + side / 2;
		const cy = lat0 + side / 2;
		const code = String(30000 + index);
		wards.push(wardFeature(code, `Phường ${index}`, west, lat0));
		roadFeatures.push(roadFeature(`way/r-${index}`, west, cy, side));
		companies.push(
			pointFeature(`comp/${index}`, "trade", cx + 0.0003, cy, code, {
				sample: true,
				siteType: "osm-company",
			}),
		);
		pois.push(
			pointFeature(`zd/c-${index}-a`, "cafe", cx - 0.0002, cy, code),
			pointFeature(`zd/c-${index}-b`, "cafe", cx + 0.0002, cy, code),
		);
	}
	pois.push(
		pointFeature("zd/low", "cafe", lon0 + 0.0001, lat0 + 0.0001, "30000"),
	);
	roadFeatures.push(
		roadFeature("way/corner", lon0 - 0.0005, lat0 + 0.0001, 0.0015),
	);
	return {
		version: "synthetic-low-v1",
		city: fc([cityFeature(0.001)]),
		wards: fc(wards),
		...(roads ? { roads: fc(roadFeatures) } : {}),
		pois: fc(pois),
		companies: fc(companies),
	};
}

/** Six contiguous wards with controlled cafes/restaurants per ward. */
function variedData(): Data {
	const wards: GeoJSON.Feature[] = [];
	const pois: GeoJSON.Feature[] = [];
	const roadFeatures: GeoJSON.Feature[] = [];
	const companies: GeoJSON.Feature[] = [];
	for (let index = 0; index < 6; index += 1) {
		const west = lon0 + index * side;
		const cx = west + side / 2;
		const cy = lat0 + side / 2;
		const code = String(20000 + index);
		wards.push(
			wardFeature(code, `Phường ${index}`, west, lat0, 10000 + index * 1000),
		);
		for (let road = 0; road <= index; road += 1) {
			roadFeatures.push(
				roadFeature(
					`way/main-${index}-${road}`,
					cx - 0.002,
					cy + road * 0.0001,
					0.004,
				),
			);
		}
		roadFeatures.push(roadFeature(`way/local-${index}`, cx, cy - 0.002, 0));
		companies.push(
			pointFeature(`comp/${index}`, "trade", cx + 0.0005, cy, code, {
				sample: true,
				siteType: "osm-company",
			}),
		);
		if (index === 0) {
			pois.push(pointFeature("poi/cafe-a1", "cafe", cx, cy, code));
			pois.push(pointFeature("poi/cafe-a2", "cafe", cx + 0.0005, cy, code));
			for (let item = 0; item < 7; item += 1) {
				pois.push(
					pointFeature(
						`poi/rest-a${item}`,
						"restaurant",
						cx,
						cy + (item + 1) * 0.0002,
						code,
					),
				);
			}
		} else {
			for (let item = 0; item < index; item += 1) {
				pois.push(
					pointFeature(
						`poi/cafe-${index}-${item}`,
						"cafe",
						cx + item * 0.0002,
						cy,
						code,
					),
				);
			}
			for (let item = 0; item < 6 - index; item += 1) {
				pois.push(
					pointFeature(
						`poi/rest-${index}-${item}`,
						"restaurant",
						cx,
						cy + (item + 1) * 0.0002,
						code,
					),
				);
			}
		}
	}
	return {
		version: "synthetic-varied-v1",
		city: fc([cityFeature(0.005)]),
		wards: fc(wards),
		roads: fc(roadFeatures),
		pois: fc(pois),
		companies: fc(companies),
	};
}

function collectingProgress(): {
	calls: [number, number][];
	onProgress: (done: number, total: number) => void;
} {
	const calls: [number, number][] = [];
	return {
		calls,
		onProgress: (done, total) => {
			calls.push([done, total]);
		},
	};
}

describe("hue top sites ranking", () => {
	test("real snapshot city cafe 500m: deterministic cold/warm order, timing and 1e-6 Compare parity", async () => {
		const data = realData();
		const weights = industryWeights.cafe;
		const options: TopOptions = {
			data,
			industry: "cafe",
			radiusKm: 0.5,
			weights,
			wardCode: "",
			diverse: true,
			excludedIds: [],
		};
		const coldProgress = collectingProgress();
		const coldStart = performance.now();
		const cold = await rankTopSites(
			options,
			new AbortController().signal,
			coldProgress.onProgress,
		);
		const coldMs = performance.now() - coldStart;
		const warmStart = performance.now();
		const warm = await rankTopSites(
			options,
			new AbortController().signal,
			() => {},
		);
		const warmMs = performance.now() - warmStart;
		console.log(
			`[hue-top-sites] city cafe 500m cold=${coldMs.toFixed(0)}ms warm=${warmMs.toFixed(0)}ms valid=${cold.valid} eligible=${cold.eligible} selected=${cold.sites.length}`,
		);

		expect(cold.key).toBe(warm.key);
		expect(cold.key).toBe(topRunKey(options));
		expect(cold.dataVersion).toBe(SITE_REFERENCE_VERSION);
		expect(cold.formulaVersion).toBe("hue-site-score.v2");
		expect(cold.industry).toBe("cafe");
		expect(cold.radiusKm).toBe(0.5);
		expect(cold.weights).toEqual(weights);
		expect(cold.wardCode).toBe("");
		expect(cold.valid).toBe(1065);
		expect(cold.scored).toBe(1065);
		expect(cold.eligible).toBeGreaterThan(0);
		expect([
			cold.examined,
			cold.rejected["candidate:unnamed"],
			cold.rejected["candidate:non-commercial"],
			cold.rejected["candidate:duplicate-coordinate"],
			cold.valid,
			cold.eligible,
			cold.skipped,
		]).toEqual([2935, 1181, 687, 2, 1065, 1064, 5]);
		const matrix = topSiteSensitivity(options, cold.sites);
		expect(matrix).toHaveLength(5);
		for (const row of matrix) {
			expect(row.ranks).toHaveLength(4);
			expect(row.missing).toBe(0);
			expect(row.best).toBeGreaterThanOrEqual(1);
			expect(row.worst).toBeLessThanOrEqual(5);
		}
		expect(matrix.some((row) => row.range !== 0)).toBe(true);
		for (const site of cold.sites) {
			const coverage = topSiteCoverage(site);
			expect(coverage.recordedSameIndustry ?? 0).toBeGreaterThanOrEqual(10);
			expect(coverage.referencePoiCount).toBeGreaterThanOrEqual(10);
			expect(site.confidence?.tier).toBe("high");
		}
		expect(cold.lowEvidenceCount ?? 0).toBeGreaterThan(0);
		for (const low of cold.lowEvidenceSites ?? []) {
			expect(low.confidence?.tier).toBe("low");
		}
		expect(cold.eligible).toBeLessThanOrEqual(cold.valid);
		expect(cold.skipped).toBeGreaterThanOrEqual(0);
		expect(cold.minDistanceM).toBe(250);
		expect(cold.sites.length).toBeGreaterThan(0);
		expect(cold.sites.length).toBeLessThanOrEqual(5);
		expect(new Set(cold.sites.map((site) => site.id)).size).toBe(
			cold.sites.length,
		);
		expect(cold.rejected["candidate:unnamed"]).toBe(1181);
		expect(cold.rejected["candidate:non-commercial"]).toBe(687);
		expect(cold.rejected["candidate:duplicate-coordinate"]).toBe(2);

		expect(warm.sites.map((site) => site.id)).toEqual(
			cold.sites.map((site) => site.id),
		);
		expect(warm.sites.map((site) => site.rank)).toEqual(
			cold.sites.map((site) => site.rank),
		);
		expect(warm.eligible).toBe(cold.eligible);
		expect(warm.skipped).toBe(cold.skipped);

		expect(coldProgress.calls[0]).toEqual([0, cold.valid]);
		expect(coldProgress.calls.at(-1)).toEqual([cold.valid, cold.valid]);
		for (let index = 1; index < coldProgress.calls.length; index += 1) {
			expect(coldProgress.calls[index][0]).toBeGreaterThan(
				coldProgress.calls[index - 1][0],
			);
			expect(coldProgress.calls[index][1]).toBe(cold.valid);
		}

		cold.sites.forEach((site, index) => {
			expect(site.result.scoreRaw).not.toBeNull();
			expect(Number.isFinite(site.result.scoreRaw ?? Number.NaN)).toBe(true);
			expect(site.rank).toBeGreaterThanOrEqual(1);
			if (index > 0) {
				const previous = cold.sites[index - 1];
				expect(site.rank).toBeGreaterThanOrEqual(previous.rank);
				expect(
					(site.smoothedScore ?? site.result.scoreRaw ?? 0) -
						(previous.smoothedScore ?? previous.result.scoreRaw ?? 0),
				).toBeLessThanOrEqual(TOP_TIE_EPSILON);
			}
			const direct = scoreSitesDetailed(
				data,
				[{ lon: site.lon, lat: site.lat, name: site.name }],
				"cafe",
				0.5,
				weights,
			)[0];
			expect(
				Math.abs(
					(direct.scoreRaw ?? Number.NaN) -
						(site.result.scoreRaw ?? Number.NaN),
				),
			).toBeLessThanOrEqual(1e-6);
		});

		const topTwo = cold.sites.slice(0, 2).map((site) => ({
			lon: site.lon,
			lat: site.lat,
			name: site.name,
		}));
		const analysis = buildCompareAnalysis({
			data,
			sites: topTwo,
			industry: "cafe",
			radiusKm: 0.5,
			weights,
		});
		analysis.sites.forEach((site, index) => {
			expect(
				Math.abs(
					(site.scoreResult.scoreRaw ?? Number.NaN) -
						(cold.sites[index].result.scoreRaw ?? Number.NaN),
				),
			).toBeLessThanOrEqual(1e-6);
		});
	}, 30_000);

	test("ties share Compare ranks by threshold and keep stable id order", async () => {
		const data = equalData();
		const run = await rankTopSites(
			{
				data,
				industry: "cafe",
				radiusKm: 0.5,
				weights: { demand: 40, competition: 35, access: 25 },
				wardCode: "",
				diverse: true,
				excludedIds: [],
			},
			new AbortController().signal,
			() => {},
		);
		expect(run.valid).toBe(6);
		expect(run.scored).toBe(6);
		expect(run.eligible).toBe(6);
		// P0-02: synthetic wards with only 1 POI/cafe are separated into lowEvidenceSites.
		expect(run.sites).toEqual([]);
		expect(run.lowEvidenceCount).toBe(6);
		const lowSites = run.lowEvidenceSites ?? [];
		expect(lowSites.length).toBe(5);
		expect(lowSites.map((site) => site.id)).toEqual([
			"eq/c-0",
			"eq/c-1",
			"eq/c-2",
			"eq/c-3",
			"eq/c-4",
		]);
		for (const site of lowSites) {
			expect(site.confidence?.tier).toBe("low");
			expect(site.result.scoreRaw).toBe(50);
			expect(site.rank).toBe(1);
			expect(site.result.reason).toBeNull();
		}
		expect(run.skipped).toBe(0);
	});

	test("diverse spacing skips close centres; disabling returns pure score order", async () => {
		const weights = { demand: 100, competition: 0, access: 0 };
		const data = equalData({ extraClose: true });
		const spaced = await rankTopSites(
			{
				data,
				industry: "cafe",
				radiusKm: 0.5,
				weights,
				wardCode: "",
				diverse: true,
				excludedIds: [],
			},
			new AbortController().signal,
			() => {},
		);
		expect(spaced.valid).toBe(7);
		expect(spaced.eligible).toBe(7);
		expect(spaced.minDistanceM).toBe(250);
		expect(spaced.sites).toEqual([]);
		const spacedLow = spaced.lowEvidenceSites ?? [];
		expect(spacedLow.map((site) => site.id)).toEqual([
			"eq/c-0",
			"eq/c-1",
			"eq/c-2",
			"eq/c-3",
			"eq/c-4",
		]);
		for (let a = 0; a < spacedLow.length; a += 1) {
			for (let b = a + 1; b < spacedLow.length; b += 1) {
				const metres =
					distanceKm(
						{ lon: spacedLow[a].lon, lat: spacedLow[a].lat },
						{ lon: spacedLow[b].lon, lat: spacedLow[b].lat },
					) * 1000;
				expect(metres).toBeGreaterThanOrEqual(250);
			}
		}

		const pure = await rankTopSites(
			{
				data,
				industry: "cafe",
				radiusKm: 0.5,
				weights,
				wardCode: "",
				diverse: false,
				excludedIds: [],
			},
			new AbortController().signal,
			() => {},
		);
		expect(pure.minDistanceM).toBe(0);
		expect(pure.skipped).toBe(0);
		expect(pure.sites).toEqual([]);
		expect((pure.lowEvidenceSites ?? []).map((site) => site.id)).toEqual([
			"eq/c-0",
			"eq/c-0b",
			"eq/c-1",
			"eq/c-2",
			"eq/c-3",
		]);
		expect(topMinDistanceM(0.5, true)).toBe(250);
		expect(topMinDistanceM(0.25, true)).toBe(125);
		expect(topMinDistanceM(1, true)).toBe(250);
		expect(topMinDistanceM(0.5, false)).toBe(0);
	});

	test("ward scope filters candidate centres while the analysis circle crosses wards", async () => {
		const data = equalData({ edge: true });
		const run = await rankTopSites(
			{
				data,
				industry: "cafe",
				radiusKm: 0.5,
				weights: { demand: 100, competition: 0, access: 0 },
				wardCode: "30000",
				diverse: true,
				excludedIds: [],
			},
			new AbortController().signal,
			() => {},
		);
		expect(run.wardCode).toBe("30000");
		expect(run.wardName).toBe("Phường 0");
		expect(run.valid).toBe(2);
		expect(run.scored).toBe(2);
		expect(run.sites).toEqual([]);
		const runLow = run.lowEvidenceSites ?? [];
		expect(runLow.map((site) => site.id).sort()).toEqual([
			"eq/c-0",
			"poi/edge",
		]);
		const edge = runLow.find((site) => site.id === "poi/edge");
		expect(edge).toBeTruthy();
		expect(edge?.result.multiWard).toBe(true);
		const shareCodes = edge?.result.wardShares.map((share) => share.code) ?? [];
		expect(shareCodes).toContain("30000");
		expect(shareCodes).toContain("30001");
	});

	test("zero score is valid; thin sample warns; missing roads never fake zero", async () => {
		const weights = { demand: 100, competition: 0, access: 0 };
		const data = lowDemandData(true);
		const run = await rankTopSites(
			{
				data,
				industry: "cafe",
				radiusKm: 0.5,
				weights,
				wardCode: "30000",
				diverse: true,
				excludedIds: [],
			},
			new AbortController().signal,
			() => {},
		);
		expect(run.valid).toBe(3);
		expect(run.scored).toBe(3);
		expect(run.eligible).toBe(3);
		expect(run.sites).toEqual([]);
		const low = (run.lowEvidenceSites ?? []).find(
			(site) => site.id === "zd/low",
		);
		expect(low).toBeTruthy();
		expect(low?.result.scoreRaw).toBe(0);
		expect(low?.result.score).toBe(0);
		expect(low?.result.reason).toBeNull();
		expect(low?.result.axisStates.access).toBe("ok");
		expect(low?.result.thinSample).toBe(true);
		expect(run.rejected["reason:sparse"]).toBeUndefined();
		expect(run.rejected["reason:missing"]).toBeUndefined();

		const missingRoads = lowDemandData(false);
		const noRoadRun = await rankTopSites(
			{
				data: missingRoads,
				industry: "cafe",
				radiusKm: 0.5,
				weights,
				wardCode: "30000",
				diverse: true,
				excludedIds: [],
			},
			new AbortController().signal,
			() => {},
		);
		expect(noRoadRun.valid).toBe(3);
		expect(noRoadRun.scored).toBe(3);
		expect(noRoadRun.eligible).toBe(0);
		expect(noRoadRun.sites).toEqual([]);
		expect(noRoadRun.rejected["reason:missing"]).toBe(3);
		expect(noRoadRun.rejected["missing:access"]).toBe(3);
		expect(noRoadRun.rejected["axis:access:unloaded"]).toBe(3);
	});

	test("radius, industry, weights and scope change the run key and score with direct parity", async () => {
		const data = variedData();
		const base: TopOptions = {
			data,
			industry: "cafe",
			radiusKm: 0.5,
			weights: industryWeights.cafe,
			wardCode: "",
			diverse: true,
			excludedIds: [],
		};
		const baseRun = await rankTopSites(
			base,
			new AbortController().signal,
			() => {},
		);
		const radiusRun = await rankTopSites(
			{ ...base, radiusKm: 1 },
			new AbortController().signal,
			() => {},
		);
		const industryRun = await rankTopSites(
			{ ...base, industry: "restaurant" },
			new AbortController().signal,
			() => {},
		);
		const altWeights = { demand: 25, competition: 25, access: 50 };
		const weightsRun = await rankTopSites(
			{ ...base, weights: altWeights },
			new AbortController().signal,
			() => {},
		);
		const wardRun = await rankTopSites(
			{ ...base, wardCode: "20000" },
			new AbortController().signal,
			() => {},
		);
		expect(
			new Set([
				baseRun.key,
				radiusRun.key,
				industryRun.key,
				weightsRun.key,
				wardRun.key,
			]).size,
		).toBe(5);
		expect(radiusRun.radiusKm).toBe(1);
		expect(industryRun.industry).toBe("restaurant");
		expect(weightsRun.weights).toEqual(altWeights);
		expect(wardRun.valid).toBe(9);
		const rankedOf = (run: typeof baseRun) =>
			run.sites.length ? run.sites : (run.lowEvidenceSites ?? []);
		for (const site of rankedOf(wardRun))
			expect(site.result.ward).toBe("20000");
		expect(
			JSON.stringify(
				rankedOf(baseRun).map((site) => [site.id, site.result.scoreRaw]),
			),
		).not.toBe(
			JSON.stringify(
				rankedOf(weightsRun).map((site) => [site.id, site.result.scoreRaw]),
			),
		);

		const parityCases: [typeof baseRun, TopOptions][] = [
			[baseRun, base],
			[radiusRun, { ...base, radiusKm: 1 }],
			[industryRun, { ...base, industry: "restaurant" }],
			[weightsRun, { ...base, weights: altWeights }],
		];
		for (const [run, options] of parityCases) {
			for (const site of rankedOf(run).slice(0, 2)) {
				const direct = scoreSitesDetailed(
					options.data,
					[{ lon: site.lon, lat: site.lat, name: site.name }],
					options.industry,
					options.radiusKm,
					options.weights,
				)[0];
				expect(
					Math.abs(
						(direct.scoreRaw ?? Number.NaN) -
							(site.result.scoreRaw ?? Number.NaN),
					),
				).toBeLessThanOrEqual(1e-6);
			}
		}

		expect(topRunKey({ ...base, excludedIds: ["b", "a"] })).toBe(
			topRunKey({ ...base, excludedIds: [" a ", "b", "a"] }),
		);
		expect(topRunKey(base)).not.toBe(topRunKey({ ...base, diverse: false }));
		expect(topRunKey(base)).not.toBe(
			topRunKey({ ...base, data: { ...data, roads: undefined } }),
		);
		expect(topRunKey(base)).not.toBe(
			topRunKey({ ...base, data: { ...data, version: "other-version" } }),
		);
	});

	test("excluded anchors are opt-in; invalid weights never receive a score", async () => {
		const data = equalData();
		const baseOptions: TopOptions = {
			data,
			industry: "cafe",
			radiusKm: 0.5,
			weights: { demand: 40, competition: 35, access: 25 },
			wardCode: "",
			diverse: true,
			excludedIds: [],
		};
		const base = await rankTopSites(
			baseOptions,
			new AbortController().signal,
			() => {},
		);
		for (const site of base.lowEvidenceSites ?? []) {
			expect(site.result.excludedAnchorIds).toEqual([]);
			expect(site.result.countedCompetitorCount).toBe(1);
		}

		const excluded = await rankTopSites(
			{ ...baseOptions, excludedIds: [" eq/c-2 "] },
			new AbortController().signal,
			() => {},
		);
		expect(excluded.key).not.toBe(base.key);
		const excludedLow = excluded.lowEvidenceSites ?? [];
		expect(excludedLow[0].id).toBe("eq/c-2");
		expect(excludedLow[0].result.excludedAnchorIds).toEqual(["eq/c-2"]);
		expect(excludedLow[0].result.countedCompetitorCount).toBe(0);
		for (const site of excludedLow.slice(1)) {
			expect(site.result.excludedAnchorIds).toEqual([]);
		}

		const nearby = await rankTopSites(
			{
				...baseOptions,
				data: equalData({ extraClose: true }),
				wardCode: "30000",
				diverse: false,
				excludedIds: ["eq/c-0"],
			},
			new AbortController().signal,
			() => {},
		);
		expect(
			(nearby.lowEvidenceSites ?? []).find((site) => site.id === "eq/c-0b")
				?.result.countedCompetitorCount,
		).toBe(2);

		const invalidWeights = { demand: 50, competition: 50, access: 10 };
		const invalid = await rankTopSites(
			{ ...baseOptions, weights: invalidWeights },
			new AbortController().signal,
			() => {},
		);
		expect(invalid.valid).toBe(6);
		expect(invalid.scored).toBe(6);
		expect(invalid.eligible).toBe(0);
		expect(invalid.sites).toEqual([]);
		expect(invalid.rejected["reason:weights"]).toBe(6);
	});

	test("abort before start and mid-run rejects with AbortError and exposes no partial result", async () => {
		const data = equalData({ perWard: 7 });
		const options: TopOptions = {
			data,
			industry: "cafe",
			radiusKm: 0.5,
			weights: industryWeights.cafe,
			wardCode: "",
			diverse: true,
			excludedIds: [],
		};
		const pre = new AbortController();
		pre.abort();
		const preProgress = collectingProgress();
		await expect(
			rankTopSites(options, pre.signal, preProgress.onProgress),
		).rejects.toMatchObject({ name: "AbortError" });
		expect(preProgress.calls).toEqual([]);

		const mid = new AbortController();
		const progress = collectingProgress();
		await expect(
			rankTopSites(options, mid.signal, (done, total) => {
				progress.onProgress(done, total);
				if (done > 0) mid.abort();
			}),
		).rejects.toMatchObject({ name: "AbortError" });
		expect(progress.calls).toEqual([
			[0, 42],
			[32, 42],
		]);

		const empty = await rankTopSites(
			{
				...options,
				data: {},
			},
			new AbortController().signal,
			() => {},
		);
		expect(empty.valid).toBe(0);
		expect(empty.scored).toBe(0);
		expect(empty.eligible).toBe(0);
		expect(empty.sites).toEqual([]);
	});

	test("rankEligible does not chain tie bands across scores more than TOP_TIE_EPSILON from group head", () => {
		const makeEntry = (id: string, smoothedScore: number) => ({
			candidate: {
				id,
				source: "osm",
				name: id,
				lon: 107.59,
				lat: 16.46,
				wardCode: "19789",
				wardName: "Phường Thuận Hóa",
			},
			result: {} as never,
			rawScore: smoothedScore,
			smoothedScore,
			confidence: {
				score: 90,
				tier: "high" as const,
				reasons: ["adequate-sample"],
				recordedSameIndustry: 15,
				referencePoiCount: 30,
			},
		});
		const ranked = rankEligible([
			makeEntry("a", 80.0000016),
			makeEntry("b", 80.0000008),
			makeEntry("c", 80.0),
		]);
		expect(ranked.map((r) => [r.candidate.id, r.rank])).toEqual([
			["a", 1],
			["b", 1],
			["c", 3],
		]);
	});
});
