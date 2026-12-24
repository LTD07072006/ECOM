/**
 * AT-06 — Top 5 ranking spatial-index parity, cache isolation, immutability,
 * and cold/warm speed sanity on the real published Huế snapshot.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	getRingBandIndex,
	polygonContains,
	ringContains,
} from "../../src/features/hue/competition";
import type { Data } from "../../src/features/hue/model";
import {
	EQUATOR_M,
	MERIDIAN_M,
	pointToRoadMetres,
} from "../../src/features/hue/roads";
import { buildSiteCandidates } from "../../src/features/hue/site-candidates";
import { SITE_REFERENCE_VERSION } from "../../src/features/hue/site-index";
import {
	rankTopSites,
	type TopOptions,
} from "../../src/features/hue/site-ranking";
import {
	computeWardCircleIntersection,
	industryWeights,
	nearestRoadWithin,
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

function fc(features: GeoJSON.Feature[]): GeoJSON.FeatureCollection {
	return { type: "FeatureCollection", features };
}

/** Reference unindexed ray-cast matching the original `ringContains` loop. */
function directRingContains(
	ring: [number, number][],
	point: { lon: number; lat: number },
): boolean {
	let inside = false;
	for (let index = 0, previous = ring.length - 1; index < ring.length; ) {
		const [x, y] = ring[index];
		const [px, py] = ring[previous];
		if (
			y > point.lat !== py > point.lat &&
			point.lon < ((px - x) * (point.lat - y)) / (py - y) + x
		) {
			inside = !inside;
		}
		previous = index;
		index += 1;
	}
	return inside;
}

/** Reference unindexed segment distance matching original `pointToRoadMetres`. */
function directPointToRoadMetres(
	point: [number, number],
	coords: [number, number][],
): number {
	const scaleX = EQUATOR_M * Math.cos((point[1] * Math.PI) / 180);
	let shortest = Number.POSITIVE_INFINITY;
	const seg = (a: [number, number], b: [number, number]) => {
		const ax = (a[0] - point[0]) * scaleX;
		const ay = (a[1] - point[1]) * MERIDIAN_M;
		const bx = (b[0] - point[0]) * scaleX;
		const by = (b[1] - point[1]) * MERIDIAN_M;
		const dx = bx - ax;
		const dy = by - ay;
		const squared = dx * dx + dy * dy;
		const t =
			squared === 0
				? 0
				: Math.max(0, Math.min(1, -(ax * dx + ay * dy) / squared));
		return Math.hypot(ax + t * dx, ay + t * dy);
	};
	if (coords.length === 1) return seg(coords[0], coords[0]);
	for (let i = 1; i < coords.length; i += 1) {
		shortest = Math.min(shortest, seg(coords[i - 1], coords[i]));
	}
	return shortest;
}

describe("AT-06 spatial indices & parity", () => {
	test("RingBandIndex matches direct unindexed ray-casting on concave & high-vertex rings", () => {
		const smallRing: [number, number][] = [
			[107.5, 16.4],
			[107.6, 16.4],
			[107.6, 16.5],
			[107.5, 16.5],
			[107.5, 16.4],
		];
		expect(getRingBandIndex(smallRing)).toBeNull();

		// Build a 96-vertex star/concave ring with horizontal edges mixed in.
		const starRing: [number, number][] = [];
		const cx = 107.58;
		const cy = 16.46;
		for (let i = 0; i < 96; i += 1) {
			const angle = (i / 96) * Math.PI * 2;
			const r = i % 2 === 0 ? 0.02 : 0.008;
			const lon = cx + Math.cos(angle) * r;
			const lat = i === 10 || i === 11 ? cy + 0.005 : cy + Math.sin(angle) * r;
			starRing.push([lon, lat]);
		}
		starRing.push(starRing[0]);
		expect(getRingBandIndex(starRing)).not.toBeNull();

		for (let ix = -12; ix <= 12; ix += 1) {
			for (let iy = -12; iy <= 12; iy += 1) {
				const pt = { lon: cx + ix * 0.002, lat: cy + iy * 0.002 };
				expect(ringContains(starRing, pt)).toBe(
					directRingContains(starRing, pt),
				);
			}
		}
	});

	test("multi-ward scanline with holes & overlapping wards matches point-by-point polygonContains and respects collection identity", () => {
		const outer1: [number, number][] = [];
		// 40-vertex square to exercise RingBandIndex in scanline mode.
		for (let i = 0; i < 10; i += 1) outer1.push([107.5 + i * 0.002, 16.4]);
		for (let i = 0; i < 10; i += 1) outer1.push([107.52, 16.4 + i * 0.002]);
		for (let i = 0; i < 10; i += 1) outer1.push([107.52 - i * 0.002, 16.42]);
		for (let i = 0; i < 10; i += 1) outer1.push([107.5, 16.42 - i * 0.002]);
		outer1.push(outer1[0]);

		const hole1: [number, number][] = [
			[107.508, 16.408],
			[107.512, 16.408],
			[107.512, 16.412],
			[107.508, 16.412],
			[107.508, 16.408],
		];

		const wardA: GeoJSON.Feature = {
			type: "Feature",
			geometry: { type: "Polygon", coordinates: [outer1, hole1] },
			properties: {
				id: "30001",
				code: "30001",
				name: "Phường A",
				population: 10000,
				areaKm2: 2,
			},
		};
		const wardB: GeoJSON.Feature = {
			type: "Feature",
			geometry: {
				type: "Polygon",
				coordinates: [
					[
						[107.515, 16.4],
						[107.535, 16.4],
						[107.535, 16.42],
						[107.515, 16.42],
						[107.515, 16.4],
					],
				],
			},
			properties: {
				id: "30002",
				code: "30002",
				name: "Phường B",
				population: 20000,
				areaKm2: 4,
			},
		};

		const center = { lon: 107.515, lat: 16.41 };
		const radiusKm = 0.75;
		const forward = computeWardCircleIntersection(
			{ wards: fc([wardA, wardB]) },
			center,
			radiusKm,
		);

		// Verify exact point-by-point grid match against `polygonContains`.
		const rM = radiusKm * 1000;
		const r2 = rM * rM;
		const scaleX = EQUATOR_M * Math.cos((center.lat * Math.PI) / 180);
		let total = 0;
		let countA = 0;
		let countB = 0;
		let outside = 0;
		const polyA = (wardA.geometry as GeoJSON.Polygon).coordinates;
		const polyB = (wardB.geometry as GeoJSON.Polygon).coordinates;
		for (let iy = 0; iy < 25; iy += 1) {
			const dy = (((iy + 0.5) / 25) * 2 - 1) * rM;
			const dy2 = dy * dy;
			if (dy2 > r2) continue;
			const lat = center.lat + dy / MERIDIAN_M;
			for (let ix = 0; ix < 25; ix += 1) {
				const dx = (((ix + 0.5) / 25) * 2 - 1) * rM;
				if (dx * dx + dy2 > r2) continue;
				total += 1;
				const pt = { lon: center.lon + dx / scaleX, lat };
				if (polygonContains(polyA, pt)) countA += 1;
				else if (polygonContains(polyB, pt)) countB += 1;
				else outside += 1;
			}
		}

		expect(forward.outsideShare).toBe(outside / total);
		expect(forward.wardShares.find((w) => w.code === "30001")?.share).toBe(
			countA / total,
		);
		expect(forward.wardShares.find((w) => w.code === "30002")?.share).toBe(
			countB / total,
		);

		// Reversed fresh FeatureCollection must miss cache and give wardB priority on overlap.
		const reversed = computeWardCircleIntersection(
			{ wards: fc([wardB, wardA]) },
			center,
			radiusKm,
		);
		expect(
			reversed.wardShares.find((w) => w.code === "30002")?.share,
		).toBeGreaterThan(
			forward.wardShares.find((w) => w.code === "30002")?.share ?? 0,
		);
	});

	test("road spatial index separates scorable major/local from non-scorable roads while nearestRoadWithin queries all roads", () => {
		const coordsMajor: [number, number][] = [
			[107.58, 16.46],
			[107.582, 16.46],
			[107.584, 16.461],
		];
		const major: GeoJSON.Feature = {
			type: "Feature",
			geometry: { type: "LineString", coordinates: coordsMajor },
			properties: { id: "way/major", name: "Đường Chính", kind: "primary" },
		};
		const localAlley: GeoJSON.Feature = {
			type: "Feature",
			geometry: {
				type: "MultiLineString",
				coordinates: [
					[
						[107.5805, 16.4602],
						[107.5815, 16.4602],
					],
				],
			},
			properties: {
				id: "way/alley",
				name: "Kiệt 1",
				kind: "service",
				alley: true,
			},
		};
		const nonScorableClosest: GeoJSON.Feature = {
			type: "Feature",
			geometry: {
				type: "LineString",
				coordinates: [
					[107.5808, 16.46005],
					[107.5812, 16.46005],
				],
			},
			properties: { id: "way/footway", name: "Lối đi bộ", kind: "footway" },
		};

		const pt: [number, number] = [107.581, 16.46004];
		expect(pointToRoadMetres(pt, major)).toBe(
			directPointToRoadMetres(pt, coordsMajor),
		);

		const data: Data = {
			roads: fc([major, localAlley, nonScorableClosest]),
		};
		// `nearestRoadWithin` must consider ALL roads (including footway).
		const nearest = nearestRoadWithin(data, { lon: pt[0], lat: pt[1] }, 500);
		expect(nearest?.feature.properties?.id).toBe("way/footway");

		// `scoreSitesDetailed` counts ONLY major (1) and local (1), ignoring footway.
		const [scored] = scoreSitesDetailed(
			data,
			[{ lon: pt[0], lat: pt[1], name: "Test" }],
			"cafe",
			0.5,
			industryWeights.cafe,
			{ useCache: false },
		);
		expect(scored.main).toBe(1);
		expect(scored.local).toBe(1);
		expect(scored.nearestMajorRoad?.id).toBe("way/major");
		expect(scored.nearestMajorRoad?.meters).toBe(
			directPointToRoadMetres(pt, coordsMajor),
		);

		// Fresh FeatureCollection without the footway must not hit stale cache.
		const nearestWithoutFootway = nearestRoadWithin(
			{ roads: fc([major, localAlley]) },
			{ lon: pt[0], lat: pt[1] },
			500,
		);
		expect(nearestWithoutFootway?.feature.properties?.id).toBe("way/major");
	});

	test("buildSiteCandidates cache returns mutation-proof clones and isolates fresh collections", () => {
		const data = realData();
		const first = buildSiteCandidates(data, "");
		expect(first.candidates).toHaveLength(1064);

		// Mutate the returned object aggressively.
		const originalFirstName = first.candidates[0].name;
		first.candidates[0].name = "MUTATED";
		first.candidates.pop();
		first.rejected["fake:mutation"] = 999;

		// Subsequent cache hit must remain pristine.
		const second = buildSiteCandidates(data, "");
		expect(second.candidates).toHaveLength(1064);
		expect(second.candidates[0].name).toBe(originalFirstName);
		expect(second.rejected["fake:mutation"]).toBeUndefined();

		// Fresh reversed POI collection must miss cache and still match deterministically.
		const reversed = buildSiteCandidates(
			{
				...data,
				pois: fc([...(data.pois?.features ?? [])].reverse()),
			},
			"",
		);
		expect(reversed.candidates).toEqual(second.candidates);
		expect(reversed.rejected).toEqual(second.rejected);
	});

	test("ringContains returns false safely on NaN coordinates for indexed rings (>= 32 vertices)", () => {
		const ring: [number, number][] = [];
		for (let i = 0; i < 40; i += 1) {
			const angle = (i / 40) * Math.PI * 2;
			ring.push([
				107.58 + Math.cos(angle) * 0.01,
				16.46 + Math.sin(angle) * 0.01,
			]);
		}
		ring.push(ring[0]);
		expect(getRingBandIndex(ring)).not.toBeNull();
		expect(ringContains(ring, { lon: 107.58, lat: Number.NaN })).toBe(false);
		expect(ringContains(ring, { lon: Number.NaN, lat: 16.46 })).toBe(false);
		expect(ringContains(ring, { lon: 107.58, lat: 16.46 })).toBe(true);
	});

	test("real published snapshot rankTopSites: cold/warm parity, sensitivity, batch progress, abort & fast warm run", async () => {
		const data = realData();
		const options: TopOptions = {
			data,
			industry: "cafe",
			radiusKm: 0.5,
			weights: industryWeights.cafe,
			wardCode: "",
			diverse: true,
			excludedIds: [],
		};

		const coldProgress: [number, number][] = [];
		const cold = await rankTopSites(
			options,
			new AbortController().signal,
			(done, total) => coldProgress.push([done, total]),
		);

		expect(cold.valid).toBe(1064);
		expect(cold.scored).toBe(1064);
		expect(cold.sites).toHaveLength(5);
		expect(coldProgress[0]).toEqual([0, 1064]);
		expect(coldProgress[1]).toEqual([32, 1064]);
		expect(coldProgress.at(-1)).toEqual([1064, 1064]);
		for (const site of cold.sites) {
			expect(site.stability).toBeDefined();
			expect(site.stability?.ranks.length).toBeGreaterThan(0);
		}

		const tWarm = performance.now();
		const warm = await rankTopSites(
			options,
			new AbortController().signal,
			() => {},
		);
		const warmMs = performance.now() - tWarm;

		expect(warm).toEqual(cold);
		// Warm run should stay fast (sub-second even under CI load; ~20-40ms typical).
		expect(warmMs).toBeLessThan(1500);

		// Reversed fresh collections (with non-precomputed version so direct boxOfGeometry
		// road indexing and live reference samples run) must produce identical Top 5 & scores.
		const reversedData: Data = {
			city: fc([...(data.city?.features ?? [])].reverse()),
			wards: fc([...(data.wards?.features ?? [])]),
			roads: fc([...(data.roads?.features ?? [])].reverse()),
			pois: fc([...(data.pois?.features ?? [])].reverse()),
			companies: fc([...(data.companies?.features ?? [])].reverse()),
			version: "reversed-direct-parity",
		};
		const fromReversed = await rankTopSites(
			{ ...options, data: reversedData },
			new AbortController().signal,
			() => {},
		);
		expect(fromReversed.sites.map((s) => s.id)).toEqual(
			cold.sites.map((s) => s.id),
		);
		expect(fromReversed.sites.map((s) => s.result.scoreRaw)).toEqual(
			cold.sites.map((s) => s.result.scoreRaw),
		);

		// Mid-run abort on done > 0 must stop right after the first 32-item batch.
		const controller = new AbortController();
		const abortProgress: [number, number][] = [];
		await expect(
			rankTopSites(options, controller.signal, (done, total) => {
				abortProgress.push([done, total]);
				if (done > 0) controller.abort();
			}),
		).rejects.toMatchObject({ name: "AbortError" });
		expect(abortProgress).toEqual([
			[0, 1064],
			[32, 1064],
		]);
	}, 30_000);
});
