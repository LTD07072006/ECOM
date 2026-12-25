import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { VERIFIED_RENTAL_PREMISES } from "../../src/features/hue/case-study-data";
import {
	geometryContains,
	insideTerritory,
} from "../../src/features/hue/competition";
import type { Data } from "../../src/features/hue/model";
import {
	buildSiteCandidates,
	type FieldStopCandidateInput,
	SITE_CANDIDATE_RULES,
} from "../../src/features/hue/site-candidates";
import { SITE_REFERENCE_VERSION } from "../../src/features/hue/site-index";
import {
	rankTopSites,
	type TopOptions,
	topRunKey,
} from "../../src/features/hue/site-ranking";
import {
	industryWeights,
	nearestRoadWithin,
} from "../../src/features/hue/site-score";
import { featureProperties } from "../../src/features/hue/workspace-data";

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

function baseOptions(
	data: Data,
	overrides: Partial<TopOptions> = {},
): TopOptions {
	return {
		data,
		industry: "cafe",
		radiusKm: 0.5,
		weights: industryWeights.cafe,
		wardCode: "19789",
		diverse: true,
		excludedIds: [],
		...overrides,
	};
}

describe("hue top5 candidate modes", () => {
	test("default poi mode stays byte-identical and preserves topRunKey", () => {
		const data = realData();
		const implicit = buildSiteCandidates(data, "");
		const explicit = buildSiteCandidates(data, "", { mode: "poi" });

		expect(SITE_CANDIDATE_RULES).toBe("hue-site-candidates.v2");
		expect(implicit.examined).toBe(2935);
		expect(implicit.candidates.length).toBe(1065);
		expect(explicit).toEqual(implicit);
		expect(implicit.candidates.every((c) => c.source === "osm")).toBe(true);

		const defaultKey = topRunKey(baseOptions(data));
		const explicitPoiKey = topRunKey(
			baseOptions(data, { candidateMode: "poi" }),
		);
		expect(explicitPoiKey).toBe(defaultKey);
		expect(defaultKey.includes("|cand=")).toBe(false);
		expect(topRunKey(baseOptions(data, { candidateMode: "hex_grid" }))).toBe(
			`${defaultKey}|cand=hex_grid`,
		);
		expect(
			topRunKey(baseOptions(data, { candidateMode: "verified_premises" })),
		).toBe(`${defaultKey}|cand=verified_premises`);
	});

	test("hex_grid in Thuận Hóa (19789) is deterministic, road-accessible and inside ward", () => {
		const data = realData();
		const first = buildSiteCandidates(data, "19789", { mode: "hex_grid" });
		const second = buildSiteCandidates(data, "19789", { mode: "hex_grid" });

		expect(first).toEqual(second);
		expect(first.wardCode).toBe("19789");
		expect(first.wardName).toBe("Phường Thuận Hóa");
		expect(first.candidates.length).toBeGreaterThan(20);

		const wardFeature = data.wards?.features.find((f) => {
			const props = featureProperties(f);
			return (props.code || props.id) === "19789";
		});
		expect(wardFeature?.geometry).toBeTruthy();

		const ids = new Set<string>();
		for (const candidate of first.candidates) {
			expect(candidate.source).toBe("hex-grid");
			expect(candidate.id.startsWith("hex/19789/")).toBe(true);
			expect(ids.has(candidate.id)).toBe(false);
			ids.add(candidate.id);
			expect(
				geometryContains(wardFeature?.geometry, {
					lon: candidate.lon,
					lat: candidate.lat,
				}),
			).toBe(true);
			expect(
				nearestRoadWithin(
					data,
					{ lon: candidate.lon, lat: candidate.lat },
					250,
				),
			).not.toBeNull();
		}
	});

	test("hex_grid citywide completes in under 500 ms", () => {
		const data = realData();
		const t0 = performance.now();
		const city = buildSiteCandidates(data, "", { mode: "hex_grid" });
		const elapsedMs = performance.now() - t0;

		expect(city.candidates.length).toBeGreaterThan(100);
		expect(elapsedMs).toBeLessThan(500);
		expect(city.candidates.every((c) => c.source === "hex-grid")).toBe(true);
		expect(
			city.candidates.every((c) => /^hex\/\d{5}\/-?\d+_-?\d+$/.test(c.id)),
		).toBe(true);
	});

	test("hex_grid returns hex:roads-unloaded when roads layer is missing", () => {
		const data = realData();
		const withoutRoads: Data = { ...data, roads: undefined };
		const result = buildSiteCandidates(withoutRoads, "19789", {
			mode: "hex_grid",
		});

		expect(result.candidates).toEqual([]);
		expect(result.rejected).toEqual({ "hex:roads-unloaded": 1 });
	});

	test("verified_premises resolves MB-01..MB-06 to honest OSM street midpoints and merges fieldworkStops", () => {
		const data = realData();
		const stops: FieldStopCandidateInput[] = [
			{
				id: "field/stop-1",
				name: "Điểm khảo sát Nguyễn Huệ",
				lon: 107.591,
				lat: 16.4582,
				wardCode: "19789",
				rentNote: "15 tr/th dự kiến",
			},
		];
		const set = buildSiteCandidates(data, "", {
			mode: "verified_premises",
			fieldworkStops: stops,
		});

		const premiseCandidates = set.candidates.filter(
			(c) => c.source === "verified-premise-street-anchor",
		);
		expect(premiseCandidates.length).toBe(VERIFIED_RENTAL_PREMISES.length);
		expect(premiseCandidates.map((c) => c.id).sort()).toEqual(
			VERIFIED_RENTAL_PREMISES.map((p) => `premise/${p.code}`).sort(),
		);

		for (const candidate of premiseCandidates) {
			expect(candidate.name).toContain("tâm đoạn đường OSM — chưa có số nhà");
			expect(
				insideTerritory(data, { lon: candidate.lon, lat: candidate.lat }),
			).toBe(true);
			expect(
				nearestRoadWithin(data, { lon: candidate.lon, lat: candidate.lat }, 25),
			).not.toBeNull();
		}

		const fieldStops = set.candidates.filter(
			(c) => c.source === "fieldwork-stop",
		);
		expect(fieldStops.length).toBe(1);
		expect(fieldStops[0].id).toBe("field/stop-1");
		expect(fieldStops[0].name).toBe(
			"Điểm khảo sát Nguyễn Huệ (15 tr/th dự kiến)",
		);
		expect(fieldStops[0].wardCode).toBe("19789");
	});

	test("rankTopSites forwards candidateMode and fieldworkStops", async () => {
		const data = realData();
		const controller = new AbortController();
		const run = await rankTopSites(
			baseOptions(data, {
				wardCode: "",
				candidateMode: "verified_premises",
				fieldworkStops: [
					{
						id: "field/test-stop",
						name: "Mốc thử nghiệm",
						lon: 107.591,
						lat: 16.4582,
					},
				],
			}),
			controller.signal,
			() => {},
		);

		expect(run.candidateMode).toBe("verified_premises");
		expect(run.key.endsWith("|cand=verified_premises")).toBe(true);
		expect(run.valid).toBe(VERIFIED_RENTAL_PREMISES.length + 1);

		expect(
			topRunKey(
				baseOptions(data, { candidateMode: "hex_grid", hexSpacingM: 250 }),
			),
		).not.toBe(
			topRunKey(
				baseOptions(data, { candidateMode: "hex_grid", hexSpacingM: 500 }),
			),
		);
		expect(
			topRunKey(
				baseOptions(data, {
					candidateMode: "verified_premises",
					fieldworkStops: [{ id: "s1", name: "A", lon: 107.59, lat: 16.46 }],
				}),
			),
		).not.toBe(
			topRunKey(
				baseOptions(data, {
					candidateMode: "verified_premises",
					fieldworkStops: [{ id: "s1", name: "A", lon: 107.595, lat: 16.46 }],
				}),
			),
		);
	});
});
