/**
 * Comprehensive unit & integration tests for P0.1, P0.2, P0.3, P0.4 & P1.1:
 * - P0.1: exact industry consistency (2 cafes + 7 restaurants), anchor ID
 *   exclusion, 2 POIs with different IDs at same coordinates, free pin without
 *   ID, duplicate ID deduplication, broad-group explicit reference, school &
 *   tourism sameCategory terminology.
 * - P0.2: 2 sites in same ward with different amenities, circle crossing 2
 *   wards (no double-counting), polygon with hole (pin in hole & circle
 *   overlapping hole), out-of-bounds point, nearest road geometric centerline
 *   note, pillarExplain completeness, thin-sample warning, missing vs unloaded
 *   vs 0 separation.
 * - P0.3: empty dataset, all-equal reference values, exact ties, missing roads,
 *   invalid weights (never renormalized), rapid radius switch 500→1000→250 m
 *   cache separation, weight-change cache reuse without re-scanning.
 * - P0.4: verdict states (0/1/2/3 sites, tie, roads unloaded, invalid weights,
 *   thin-sample caveat, verified rank reversal only, separate finance conflict).
 * - P1.1: 4×5 matrix (fixed Section 2 fixture + real Huế snapshot), wins/ties/
 *   validConfigs separation, multi-radius series with raw metrics & gap-safe
 *   nulls.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	buildCompareAnalysis,
	buildCompareMatrixFromScores,
	findVerifiedRankReversal,
} from "../../src/features/hue/compare-analysis";
import {
	competitorsWithin,
	competitorTermLabel,
	dedupeFeaturesById,
	industryCompetitorTerm,
	insideTerritory,
	inspectCompetitorsWithin,
	polygonContains,
} from "../../src/features/hue/competition";
import type { Data } from "../../src/features/hue/model";
import { SITE_REFERENCE_VERSION } from "../../src/features/hue/site-index";
import {
	buildSiteCacheKey,
	computeWardCircleIntersection,
	resetSiteScoreCacheStats,
	SITE_FORMULA_VERSION,
	SITE_REFERENCE_UNIT,
	scoreSitesDetailed,
	siteScoreCacheStats,
	validateSiteWeights,
} from "../../src/features/hue/site-score";
import { sensitivityWeights } from "../../src/features/hue/site-sensitivity";

/* --------------------------------------------------------------- fixtures */

const lon0 = 107.56;
const lat0 = 16.45;
const side = 0.02;

function squarePolygon(
	lon: number,
	lat: number,
	width: number,
	height: number,
	holes: [number, number][][] = [],
): GeoJSON.Polygon {
	return {
		type: "Polygon",
		coordinates: [
			[
				[lon, lat],
				[lon + width, lat],
				[lon + width, lat + height],
				[lon, lat + height],
				[lon, lat],
			],
			...holes,
		],
	};
}

function wardFeature(
	code: string,
	name: string,
	lon: number,
	lat: number,
	population: number | null,
	areaKm2 = 1,
	holes: [number, number][][] = [],
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: squarePolygon(lon, lat, side, side, holes),
		properties: {
			id: code,
			code,
			name,
			...(population === null ? { population: null } : { population }),
			areaKm2,
		},
	};
}

function poiFeature(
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
		properties: { id, name: id, kind, ward, ...extra },
	};
}

function roadFeature(
	id: string,
	kind: string,
	coordinates: [number, number][],
	extra: Record<string, unknown> = {},
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: { type: "LineString", coordinates },
		properties: {
			id,
			name: id,
			kind,
			alley: false,
			wardMeters: {},
			...extra,
		},
	};
}

function fc(features: GeoJSON.Feature[]): GeoJSON.FeatureCollection {
	return { type: "FeatureCollection", features };
}

/**
 * Six contiguous 0.02° wards in a row with controlled cafes, restaurants,
 * companies, and roads. Ward 0 has 2 cafes + 7 restaurants at its center.
 */
function syntheticSixWardData(): Data {
	const wards: GeoJSON.Feature[] = [];
	const pois: GeoJSON.Feature[] = [];
	const roads: GeoJSON.Feature[] = [];
	const companies: GeoJSON.Feature[] = [];

	for (let i = 0; i < 6; i += 1) {
		const west = lon0 + i * side;
		const cx = west + side / 2;
		const cy = lat0 + side / 2;
		const code = String(20000 + i);
		wards.push(wardFeature(code, `Phường ${i}`, west, lat0, (i + 1) * 10000));

		// Roads: every ward gets (i+1) main segments + 1 residential segment
		for (let r = 0; r <= i; r += 1) {
			roads.push(
				roadFeature(`way/main-${i}-${r}`, "primary", [
					[cx - 0.002, cy + r * 0.0001],
					[cx + 0.002, cy + r * 0.0001],
				]),
			);
		}
		roads.push(
			roadFeature(`way/local-${i}`, "residential", [
				[cx, cy - 0.002],
				[cx, cy + 0.002],
			]),
		);

		companies.push(
			poiFeature(`comp/${i}`, "trade", cx + 0.0005, cy, code, {
				sample: true,
				siteType: "osm-company",
			}),
		);

		if (i === 0) {
			// Ward 0: exactly 2 cafes + 7 restaurants = 9 food POIs
			pois.push(poiFeature("poi/cafe-a1", "cafe", cx, cy, code));
			pois.push(poiFeature("poi/cafe-a2", "cafe", cx + 0.0005, cy, code));
			for (let j = 0; j < 7; j += 1) {
				pois.push(
					poiFeature(
						`poi/rest-a${j}`,
						"restaurant",
						cx,
						cy + (j + 1) * 0.0002,
						code,
					),
				);
			}
		} else {
			// Wards 1..5: i cafes and (6 - i) restaurants so cafe & restaurant rank differently!
			for (let c = 0; c < i; c += 1) {
				pois.push(
					poiFeature(`poi/cafe-${i}-${c}`, "cafe", cx + c * 0.0002, cy, code),
				);
			}
			for (let r = 0; r < 6 - i; r += 1) {
				pois.push(
					poiFeature(
						`poi/rest-${i}-${r}`,
						"restaurant",
						cx,
						cy + (r + 1) * 0.0002,
						code,
					),
				);
			}
		}
	}

	const city: GeoJSON.Feature = {
		type: "Feature",
		geometry: squarePolygon(
			lon0 - 0.005,
			lat0 - 0.005,
			6 * side + 0.01,
			side + 0.01,
		),
		properties: { id: "city", name: "Synthetic Huế" },
	};

	return {
		version: "synthetic-v1",
		city: fc([city]),
		wards: fc(wards),
		roads: fc(roads),
		pois: fc(pois),
		companies: fc(companies),
	};
}

function centerOfWard(index: number) {
	return {
		lon: lon0 + (index + 0.5) * side,
		lat: lat0 + side / 2,
	};
}

/* ------------------------------------------------------------------- P0.1 */

describe("P0.1 · industry consistency, deduplication & anchor exclusion", () => {
	test("2 cafes + 7 restaurants: switching industry updates exact IDs, raw counts & reference set while preserving broadGroupCount", () => {
		const data = syntheticSixWardData();
		const pinA = { ...centerOfWard(0), name: "Site A" };
		const pinB = { ...centerOfWard(4), name: "Site B" };

		const cafeAnalysis = buildCompareAnalysis({
			data,
			sites: [pinA, pinB],
			industry: "cafe",
			radiusKm: 0.5,
		});
		const restAnalysis = buildCompareAnalysis({
			data,
			sites: [pinA, pinB],
			industry: "restaurant",
			radiusKm: 0.5,
		});

		// Site A has 2 cafes, 7 restaurants, 9 broad food POIs
		expect(cafeAnalysis.sites[0].scoreResult.matchedPoiCount).toBe(2);
		expect(cafeAnalysis.sites[0].scoreResult.countedCompetitorCount).toBe(2);
		expect(cafeAnalysis.sites[0].scoreResult.broadGroupId).toBe("food");
		expect(cafeAnalysis.sites[0].scoreResult.broadGroupCount).toBe(9);
		expect(cafeAnalysis.sites[0].survey.competitors.map((c) => c.id)).toEqual([
			"poi/cafe-a1",
			"poi/cafe-a2",
		]);

		expect(restAnalysis.sites[0].scoreResult.matchedPoiCount).toBe(7);
		expect(restAnalysis.sites[0].scoreResult.countedCompetitorCount).toBe(7);
		expect(restAnalysis.sites[0].scoreResult.broadGroupId).toBe("food");
		expect(restAnalysis.sites[0].scoreResult.broadGroupCount).toBe(9);
		expect(restAnalysis.sites[0].survey.competitors).toHaveLength(7);
		expect(
			restAnalysis.sites[0].survey.competitors.every((c) =>
				c.id.startsWith("poi/rest-a"),
			),
		).toBe(true);

		// Reference percentiles MUST differ because cafe & restaurant use their own narrow distributions!
		expect(
			cafeAnalysis.sites[0].scoreResult.percentilesRaw?.competition,
		).not.toBe(restAnalysis.sites[0].scoreResult.percentilesRaw?.competition);
		expect(cafeAnalysis.sites[0].scoreResult.score).not.toBe(
			restAnalysis.sites[0].scoreResult.score,
		);
	});

	test("anchor ID match excludes only that explicit POI; free pin without ID never auto-excludes nearest POI", () => {
		const data = syntheticSixWardData();
		const exactCoord = centerOfWard(0); // Exact coordinate of "poi/cafe-a1"

		// Free pin at exact coordinates of poi/cafe-a1: MUST NOT auto-exclude!
		const [freeResult] = scoreSitesDetailed(
			data,
			[{ ...exactCoord, name: "Free pin" }],
			"cafe",
			0.5,
		);
		expect(freeResult.matchedPoiCount).toBe(2);
		expect(freeResult.countedCompetitorCount).toBe(2);
		expect(freeResult.excludedAnchorIds).toEqual([]);
		expect(freeResult.excludedReason).toBeNull();

		// Anchor pin with explicit anchorId: excludes poi/cafe-a1, records reason
		const [anchorResult] = scoreSitesDetailed(
			data,
			[{ ...exactCoord, name: "Replace Cafe A1", anchorId: "poi/cafe-a1" }],
			"cafe",
			0.5,
			undefined,
			{ excludeReason: "user-replacing-existing-site" },
		);
		expect(anchorResult.matchedPoiCount).toBe(2);
		expect(anchorResult.countedCompetitorCount).toBe(1);
		expect(anchorResult.competitors).toBe(1);
		expect(anchorResult.excludedAnchorIds).toEqual(["poi/cafe-a1"]);
		expect(anchorResult.excludedReason).toBe("user-replacing-existing-site");

		// Also verify inspectCompetitorsWithin directly
		const breakdown = inspectCompetitorsWithin(data, "cafe", exactCoord, 0.5, {
			excludeAnchorIds: ["poi/cafe-a1"],
			excludeReason: "anchor-test",
		});
		expect(breakdown.matchedPoiCount).toBe(2);
		expect(breakdown.countedCompetitorCount).toBe(1);
		expect(breakdown.excludedAnchorIds).toEqual(["poi/cafe-a1"]);
		expect(breakdown.excludedReason).toBe("anchor-test");
	});

	test("2 POIs with different IDs at exact same coords are both preserved; duplicate IDs are deduplicated", () => {
		const c = centerOfWard(0);
		const data = syntheticSixWardData();
		const extraPois: GeoJSON.Feature[] = [
			poiFeature("poi/shop-floor-1", "cafe", c.lon + 0.001, c.lat, "20000"),
			poiFeature("poi/shop-floor-2", "cafe", c.lon + 0.001, c.lat, "20000"),
			// Exact duplicate ID of poi/cafe-a1
			poiFeature("poi/cafe-a1", "cafe", c.lon, c.lat, "20000"),
		];
		const augmented: Data = {
			...data,
			pois: fc([...(data.pois?.features ?? []), ...extraPois]),
		};

		const deduped = dedupeFeaturesById(augmented.pois?.features ?? []);
		expect(
			deduped.filter((f) => f.properties?.id === "poi/cafe-a1"),
		).toHaveLength(1);
		expect(
			deduped.filter((f) =>
				["poi/shop-floor-1", "poi/shop-floor-2"].includes(
					String(f.properties?.id),
				),
			),
		).toHaveLength(2);

		const list = competitorsWithin(augmented, "cafe", c, 0.5);
		expect(list.map((item) => item.id)).toContain("poi/shop-floor-1");
		expect(list.map((item) => item.id)).toContain("poi/shop-floor-2");
		// Original 2 + 2 new distinct IDs at same coord = 4 (duplicate poi/cafe-a1 NOT double-counted)
		expect(list).toHaveLength(4);

		const [scored] = scoreSitesDetailed(
			augmented,
			[{ ...c, name: "A" }],
			"cafe",
			0.5,
		);
		expect(scored.matchedPoiCount).toBe(4);
		expect(scored.countedCompetitorCount).toBe(4);
		// Companies stay strictly separate from POIs
		expect(scored.companies).toBe(1);
	});

	test("school and tourism use sameCategory terminology, cafe/restaurant/hotel use competitor", () => {
		expect(industryCompetitorTerm("school")).toBe("sameCategory");
		expect(industryCompetitorTerm("tourism")).toBe("sameCategory");
		expect(competitorTermLabel("school", "vi")).toBe("điểm cùng loại");
		expect(competitorTermLabel("tourism", "en")).toBe("same-category places");
		expect(industryCompetitorTerm("cafe")).toBe("competitor");
		expect(industryCompetitorTerm("restaurant")).toBe("competitor");
		expect(industryCompetitorTerm("hotel")).toBe("competitor");

		const data = syntheticSixWardData();
		const analysis = buildCompareAnalysis({
			data,
			sites: [
				{ ...centerOfWard(0), name: "A" },
				{ ...centerOfWard(1), name: "B" },
			],
			industry: "school",
			radiusKm: 0.5,
		});
		expect(analysis.competitorTerm).toBe("sameCategory");
		expect(analysis.sites[0].scoreResult.competitorTerm).toBe("sameCategory");
		expect(analysis.sites[0].survey.competitorTerm).toBe("sameCategory");
	});
});

/* ------------------------------------------------------------------- P0.2 */

describe("P0.2 · demand, multi-ward intersection, holes & explainability", () => {
	test("2 sites in same ward with different amenities show shared resident density vs differing attractors", () => {
		const data = syntheticSixWardData();
		const baseLon = lon0 + 0.005;
		const baseLat = lat0 + 0.01;
		// Put two sites 1.1 km apart inside Ward 0 (width ~2.1 km)
		const siteLeft = { lon: baseLon, lat: baseLat, name: "Left" };
		const siteRight = { lon: baseLon + 0.01, lat: baseLat, name: "Right" };

		const extraPois: GeoJSON.Feature[] = [
			poiFeature("poi/left-cafe", "cafe", siteLeft.lon, siteLeft.lat, "20000"),
			poiFeature(
				"poi/right-cafe",
				"cafe",
				siteRight.lon,
				siteRight.lat,
				"20000",
			),
			poiFeature(
				"poi/right-school",
				"school",
				siteRight.lon + 0.0002,
				siteRight.lat,
				"20000",
			),
			poiFeature(
				"poi/right-hotel",
				"hotel",
				siteRight.lon + 0.0003,
				siteRight.lat,
				"20000",
			),
			poiFeature(
				"poi/right-tour",
				"museum",
				siteRight.lon + 0.0004,
				siteRight.lat,
				"20000",
			),
		];
		const extraCompanies: GeoJSON.Feature[] = [
			poiFeature(
				"comp/right-1",
				"trade",
				siteRight.lon + 0.0001,
				siteRight.lat,
				"20000",
				{ sample: true },
			),
			poiFeature(
				"comp/right-2",
				"trade",
				siteRight.lon + 0.0002,
				siteRight.lat,
				"20000",
				{ sample: true },
			),
			poiFeature(
				"comp/right-3",
				"trade",
				siteRight.lon + 0.0003,
				siteRight.lat,
				"20000",
				{ sample: true },
			),
		];
		const extraRoads: GeoJSON.Feature[] = [
			roadFeature("way/left-main", "primary", [
				[siteLeft.lon - 0.001, siteLeft.lat],
				[siteLeft.lon + 0.001, siteLeft.lat],
			]),
			roadFeature("way/right-main", "primary", [
				[siteRight.lon - 0.001, siteRight.lat],
				[siteRight.lon + 0.001, siteRight.lat],
			]),
		];

		const augmented: Data = {
			...data,
			pois: fc([...(data.pois?.features ?? []), ...extraPois]),
			companies: fc([...(data.companies?.features ?? []), ...extraCompanies]),
			roads: fc([...(data.roads?.features ?? []), ...extraRoads]),
		};

		const [left, right] = scoreSitesDetailed(
			augmented,
			[siteLeft, siteRight],
			"cafe",
			0.25,
		);
		expect(left.ward).toBe("20000");
		expect(right.ward).toBe("20000");
		// Both share Ward 20000 resident density proxy
		expect(left.residentProxy.weightedDensityPerKm2).toBe(
			right.residentProxy.weightedDensityPerKm2,
		);
		// But activity attractors differ visibly and cleanly!
		expect(right.activityAttractors.companies).toBeGreaterThan(
			left.activityAttractors.companies ?? 0,
		);
		expect(right.activityAttractors.education).toBe(1);
		expect(right.activityAttractors.lodging).toBe(1);
		expect(right.activityAttractors.tourism).toBe(1);
		expect(left.activityAttractors.education).toBe(0);
	});

	test("circle crossing 2 wards computes area-weighted shares without double-counting overlapping wards", () => {
		const data = syntheticSixWardData();
		// Exact boundary between Ward 0 (density 10,000) and Ward 1 (density 20,000)
		const borderPin = {
			lon: lon0 + side - 0.0005,
			lat: lat0 + side / 2,
			name: "Border",
		};
		const intersection = computeWardCircleIntersection(data, borderPin, 0.5);
		expect(intersection.multiWard).toBe(true);
		expect(intersection.wardShares).toHaveLength(2);
		const totalShare = intersection.wardShares.reduce(
			(sum, ws) => sum + ws.share,
			0,
		);
		expect(totalShare + intersection.outsideShare).toBeCloseTo(1, 9);
		expect(intersection.weightedDensityPerKm2).toBeGreaterThan(10000);
		expect(intersection.weightedDensityPerKm2).toBeLessThan(20000);

		// Overlapping ward polygons MUST NOT double-count (sum of shares <= 1)
		const overlappingData: Data = {
			...data,
			wards: fc([
				wardFeature("w1", "Overlap 1", lon0, lat0, 10000),
				wardFeature("w2", "Overlap 2", lon0, lat0, 50000),
			]),
		};
		const overlapInter = computeWardCircleIntersection(
			overlappingData,
			centerOfWard(0),
			0.5,
		);
		const overlapSum = overlapInter.wardShares.reduce((s, w) => s + w.share, 0);
		expect(overlapSum).toBeLessThanOrEqual(1);
		expect(overlapInter.weightedDensityPerKm2).toBe(10000);
	});

	test("polygon with hole rejects pin inside hole and clamps circle area overlapping hole", () => {
		const hole: [number, number][] = [
			[lon0 + 0.007, lat0 + 0.007],
			[lon0 + 0.013, lat0 + 0.007],
			[lon0 + 0.013, lat0 + 0.013],
			[lon0 + 0.007, lat0 + 0.013],
			[lon0 + 0.007, lat0 + 0.007],
		];
		const polyWithHole = squarePolygon(lon0, lat0, side, side, [hole]);
		// Center (lon0+0.01, lat0+0.01) is INSIDE the hole!
		expect(polygonContains(polyWithHole.coordinates, centerOfWard(0))).toBe(
			false,
		);
		// Point (lon0+0.004, lat0+0.01) is OUTSIDE the hole, inside outer ring
		const nearHole = { lon: lon0 + 0.004, lat: lat0 + 0.01, name: "Near hole" };
		expect(polygonContains(polyWithHole.coordinates, nearHole)).toBe(true);

		const data = syntheticSixWardData();
		const holeCity: GeoJSON.Feature = {
			type: "Feature",
			geometry: squarePolygon(
				lon0 - 0.005,
				lat0 - 0.005,
				6 * side + 0.01,
				side + 0.01,
				[hole],
			),
			properties: { id: "city", name: "City with hole" },
		};
		const wardsWithHole = (data.wards?.features ?? []).map((f) =>
			f.properties?.code === "20000"
				? wardFeature("20000", "Phường lỗ", lon0, lat0, 10000, 1, [hole])
				: f,
		);
		const holeData: Data = {
			...data,
			city: fc([holeCity]),
			wards: fc(wardsWithHole),
		};

		expect(insideTerritory(holeData, centerOfWard(0))).toBe(false);
		const [inHoleResult] = scoreSitesDetailed(
			holeData,
			[{ ...centerOfWard(0), name: "Inside hole" }],
			"cafe",
			0.5,
		);
		expect(inHoleResult.reason).toBe("outside");
		expect(inHoleResult.score).toBeNull();

		// Circle near hole overlaps the hole: outsideShare > 0 and proxy strictly lower than full ward!
		const fullInter = computeWardCircleIntersection(data, nearHole, 0.5);
		const holeInter = computeWardCircleIntersection(holeData, nearHole, 0.5);
		expect(holeInter.outsideShare).toBeGreaterThan(0);
		expect(holeInter.proxy ?? 0).toBeLessThan(fullInter.proxy ?? 0);
	});

	test("out-of-bounds point is outside and never gets a high score", () => {
		const data = syntheticSixWardData();
		const [oob] = scoreSitesDetailed(
			data,
			[{ lon: lon0 - 0.5, lat: lat0 - 0.5, name: "Out of bounds" }],
			"cafe",
			0.5,
		);
		expect(oob.reason).toBe("outside");
		expect(oob.score).toBeNull();
		expect(oob.percentiles).toBeNull();
		expect(oob.outsideShare).toBe(1);
	});

	test("explainability provides formula, unit, version, unrounded rank, weighted contribution, competitionInverted and geometric road note", () => {
		const data = syntheticSixWardData();
		const [res] = scoreSitesDetailed(
			data,
			[{ ...centerOfWard(0), name: "A" }],
			"cafe",
			0.5,
		);
		expect(res.score).not.toBeNull();
		expect(res.thinSample).toBe(true);
		expect(res.nearestMajorRoad?.measurementBasis).toBe(
			"centerline-or-bridge-geometric",
		);
		expect(res.nearestMajorRoad?.note.vi).toContain("tim đường");
		expect(res.nearestMajorRoad?.note.en).toContain("centerline");

		expect(res.pillarExplain.competition.competitionInverted).toBe(true);
		expect(res.pillarExplain.demand.competitionInverted).toBe(false);
		expect(res.pillarExplain.access.competitionInverted).toBe(false);
		expect(res.pillarExplain.demand.referenceUnit).toBe(SITE_REFERENCE_UNIT);
		expect(res.pillarExplain.demand.formulaVersion).toBe(SITE_FORMULA_VERSION);

		const sumContrib =
			(res.pillarExplain.demand.weightedContributionRaw ?? 0) +
			(res.pillarExplain.competition.weightedContributionRaw ?? 0) +
			(res.pillarExplain.access.weightedContributionRaw ?? 0);
		expect(sumContrib).toBeCloseTo(res.scoreRaw ?? -1, 10);
	});
});

/* ------------------------------------------------------------------- P0.3 */

describe("P0.3 · stability, edge cases, cache separation & weight reuse", () => {
	test("handles empty dataset, all-equal values (midrank 50), exact ties, missing roads & invalid weights", () => {
		// Empty dataset
		const [emptyRes] = scoreSitesDetailed(
			{},
			[{ ...centerOfWard(0), name: "Empty" }],
			"cafe",
			0.5,
		);
		expect(emptyRes.reason).toBe("missing");
		expect(emptyRes.score).toBeNull();
		expect(emptyRes.axisStates.access).toBe("unloaded");
		expect(emptyRes.axisStates.competition).toBe("unloaded");

		// All equal wards -> midrank 50
		const equalWards: GeoJSON.Feature[] = [];
		const equalPois: GeoJSON.Feature[] = [];
		const equalRoads: GeoJSON.Feature[] = [];
		const equalCompanies: GeoJSON.Feature[] = [];
		for (let i = 0; i < 6; i += 1) {
			const west = lon0 + i * side;
			const cx = west + side / 2;
			const cy = lat0 + side / 2;
			const code = String(30000 + i);
			equalWards.push(wardFeature(code, `Equal ${i}`, west, lat0, 15000));
			equalPois.push(poiFeature(`eq/c-${i}`, "cafe", cx, cy, code));
			equalRoads.push(
				roadFeature(`eq/r-${i}`, "primary", [
					[cx - 0.002, cy],
					[cx + 0.002, cy],
				]),
			);
			equalCompanies.push(
				poiFeature(`eq/co-${i}`, "trade", cx, cy, code, { sample: true }),
			);
		}
		const equalData: Data = {
			city: fc([
				{
					type: "Feature",
					geometry: squarePolygon(
						lon0 - 0.01,
						lat0 - 0.01,
						6 * side + 0.02,
						side + 0.02,
					),
					properties: { id: "city" },
				},
			]),
			wards: fc(equalWards),
			pois: fc(equalPois),
			roads: fc(equalRoads),
			companies: fc(equalCompanies),
		};
		const [eqA, eqB] = scoreSitesDetailed(
			equalData,
			[
				{ ...centerOfWard(0), name: "Eq A" },
				{ ...centerOfWard(1), name: "Eq B" },
			],
			"cafe",
			0.5,
		);
		expect(eqA.percentiles).toEqual({
			demand: 50,
			competition: 50,
			access: 50,
		});
		expect(eqA.score).toBe(50);
		expect(eqB.score).toBe(50);

		// Missing roads: preserves raw POI counts, flags access === "unloaded", score === null
		const noRoads = { ...equalData, roads: undefined };
		const [noRoadRes] = scoreSitesDetailed(
			noRoads,
			[{ ...centerOfWard(0), name: "No road" }],
			"cafe",
			0.5,
		);
		expect(noRoadRes.reason).toBe("missing");
		expect(noRoadRes.score).toBeNull();
		expect(noRoadRes.axisStates.access).toBe("unloaded");
		expect(noRoadRes.missingAxes).toContain("access");
		expect(noRoadRes.matchedPoiCount).toBe(1);
		expect(noRoadRes.companies).toBe(1);

		// Invalid weights: strictly rejected, never renormalized
		for (const bad of [
			{ demand: 50, competition: 50, access: 10 },
			{ demand: -10, competition: 60, access: 50 },
			{ demand: Number.NaN, competition: 50, access: 50 },
			{ demand: Number.POSITIVE_INFINITY, competition: 0, access: 0 },
		]) {
			expect(validateSiteWeights(bad).valid).toBe(false);
			const [res] = scoreSitesDetailed(
				equalData,
				[{ ...centerOfWard(0), name: "BadW" }],
				"cafe",
				0.5,
				bad,
			);
			expect(res.reason).toBe("weights");
			expect(res.score).toBeNull();
			// Raw metrics still preserved
			expect(res.matchedPoiCount).toBe(1);
		}
	});

	test("cache keys separate 500→1000→250 m & industries, while weight changes reuse cached raw pillars", () => {
		const data = syntheticSixWardData();
		const pinA = { ...centerOfWard(0), name: "A" };
		const pinB = { ...centerOfWard(4), name: "B" };

		const key500 = buildSiteCacheKey({
			dataVersion: "synthetic-v1",
			target: "cafe",
			lon: pinA.lon,
			lat: pinA.lat,
			radiusKm: 0.5,
			roadsLoaded: true,
		});
		const key1000 = buildSiteCacheKey({
			dataVersion: "synthetic-v1",
			target: "cafe",
			lon: pinA.lon,
			lat: pinA.lat,
			radiusKm: 1,
			roadsLoaded: true,
		});
		const key250 = buildSiteCacheKey({
			dataVersion: "synthetic-v1",
			target: "cafe",
			lon: pinA.lon,
			lat: pinA.lat,
			radiusKm: 0.25,
			roadsLoaded: true,
		});
		expect(new Set([key500, key1000, key250]).size).toBe(3);

		// Rapid switch 500 -> 1000 -> 250 m returns distinct, radius-accurate results
		const [r500] = scoreSitesDetailed(data, [pinA], "cafe", 0.5);
		const [r1000] = scoreSitesDetailed(data, [pinA], "cafe", 1);
		const [r250] = scoreSitesDetailed(data, [pinA], "cafe", 0.25);
		expect(r500.cacheKey).toBe(key500);
		expect(r1000.cacheKey).toBe(key1000);
		expect(r250.cacheKey).toBe(key250);
		expect(r250.proxyRaw ?? 0).toBeLessThan(r500.proxyRaw ?? 0);
		expect(r500.proxyRaw ?? 0).toBeLessThan(r1000.proxyRaw ?? 0);

		// Weight-change reuse: 5 weight presets on fresh data object -> 2 misses (A & B), 8 hits!
		const freshData: Data = { ...data };
		resetSiteScoreCacheStats();
		const scoresByWeight = sensitivityWeights.map((w) =>
			scoreSitesDetailed(freshData, [pinA, pinB], "cafe", 0.5, w),
		);
		expect(siteScoreCacheStats.misses).toBe(2);
		expect(siteScoreCacheStats.hits).toBe(8);
		// Confirm different weights actually produced distinct total scores
		expect(scoresByWeight[0][0].score).not.toBe(scoresByWeight[1][0].score);
	});
});

/* ----------------------------------------------------------- P0.4 & P1.1 */

describe("P0.4 verdict & P1.1 4×5 matrix and multi-radius series", () => {
	test("verdict handles 0, 1, 2, 3 sites, tie, roads unloaded, invalid weights & finance conflict", () => {
		const data = syntheticSixWardData();
		const a = { ...centerOfWard(0), name: "Site A" };
		const b = { ...centerOfWard(4), name: "Site B" };
		const c = { ...centerOfWard(2), name: "Site C" };

		// 0 sites
		const empty = buildCompareAnalysis({
			data,
			sites: [],
			industry: "cafe",
			radiusKm: 0.5,
		});
		expect(empty.verdict.state).toBe("empty");
		expect(empty.verdict.nextSiteSlot).toBe("A");

		// 1 site
		const single = buildCompareAnalysis({
			data,
			sites: [a],
			industry: "cafe",
			radiusKm: 0.5,
		});
		expect(single.verdict.state).toBe("single");
		expect(single.verdict.nextSiteSlot).toBe("B");
		expect(single.verdict.leader).toBeNull();

		// 2 sites, roads unloaded
		const noRoads = buildCompareAnalysis({
			data: { ...data, roads: undefined },
			sites: [a, b],
			industry: "cafe",
			radiusKm: 0.5,
		});
		expect(noRoads.verdict.state).toBe("roads-unloaded");
		expect(noRoads.verdict.needsRoadsLoad).toBe(true);
		expect(noRoads.verdict.missingCNote).toBe(true);
		// Multi-radius series preserves raw POI counts while leaving gap-safe null scores
		expect(noRoads.multiRadiusSeries.sites[0].points[1].score).toBeNull();
		expect(noRoads.multiRadiusSeries.sites[0].points[1].matchedPoiCount).toBe(
			2,
		);

		// Tie (exact same coordinates for A and B)
		const tied = buildCompareAnalysis({
			data,
			sites: [a, { ...a, name: "Copy A" }],
			industry: "cafe",
			radiusKm: 0.5,
		});
		expect(tied.verdict.state).toBe("tie");
		expect(tied.verdict.tiedLeaders).toHaveLength(2);
		expect(tied.verdict.rankReversal).toBeNull();

		// 3 sites + finance direction conflict
		const three = buildCompareAnalysis({
			data,
			sites: [
				{
					...a,
					finance: {
						usable: true,
						surplusMonth: 5_000_000,
						rentHeadroom: 5_000_000,
					},
				},
				{
					...b,
					finance: {
						usable: true,
						surplusMonth: 20_000_000,
						rentHeadroom: 20_000_000,
					},
				},
				{
					...c,
					finance: {
						usable: true,
						surplusMonth: 8_000_000,
						rentHeadroom: 8_000_000,
					},
				},
			],
			industry: "cafe",
			radiusKm: 0.5,
		});
		expect(three.verdict.comparedScope).toBe("A/B/C");
		expect(three.verdict.willReplaceC).toBe(true);
		expect(three.verdict.missingCNote).toBe(false);
		expect(["aligned", "conflict"]).toContain(
			three.verdict.financeConflict.status,
		);
		if (three.verdict.leader && three.verdict.leader.letter !== "B") {
			expect(three.verdict.financeConflict.status).toBe("conflict");
		}
	});

	test("P1.1 Section 2 fixed fixture: 500 m A leads 5/5, 1 km B leads at 25/25/50", () => {
		const fixedTable: Record<string, [number | null, number | null]> = {
			"0.25|40/35/25": [null, null],
			"0.25|60/20/20": [null, null],
			"0.25|25/55/20": [null, null],
			"0.25|25/25/50": [null, null],
			"0.25|34/33/33": [null, null],
			"0.5|40/35/25": [71.1, 60.0],
			"0.5|60/20/20": [75.0, 62.0],
			"0.5|25/55/20": [68.0, 55.0],
			"0.5|25/25/50": [78.6, 66.5],
			"0.5|34/33/33": [72.0, 61.0],
			"0.75|40/35/25": [68.0, 68.0],
			"0.75|60/20/20": [70.0, null],
			"0.75|25/55/20": [null, null],
			"0.75|25/25/50": [null, null],
			"0.75|34/33/33": [null, null],
			"1|40/35/25": [65.7, 64.2],
			"1|60/20/20": [68.0, 65.0],
			"1|25/55/20": [66.0, 61.0],
			"1|25/25/50": [73.0, 73.7],
			"1|34/33/33": [66.5, 64.8],
		};

		const matrix = buildCompareMatrixFromScores({
			sites: [
				{ letter: "A", name: "Cà phê Chân Cầu" },
				{ letter: "B", name: "Mọt" },
			],
			activeRadiusKm: 0.5,
			activeWeights: sensitivityWeights[0],
			scoreAt: (radiusKm, weights) => ({
				scoresRaw: fixedTable[
					`${radiusKm}|${weights.demand}/${weights.competition}/${weights.access}`
				] ?? [null, null],
			}),
		});

		expect(matrix.totalConfigs).toBe(20);
		// 500 m row: A leads all 5 presets
		const row500 = matrix.rows.find((row) => row.radiusKm === 0.5);
		expect(
			row500?.cells.every(
				(cell) => cell.status === "lead" && cell.leader?.letter === "A",
			),
		).toBe(true);
		// 1 km row: B leads at 25/25/50 with 0.7 margin
		const cell1kAccess = matrix.cells.find(
			(cell) => cell.radiusKm === 1 && cell.weightsLabel === "25/25/50",
		);
		expect(cell1kAccess?.status).toBe("lead");
		expect(cell1kAccess?.leader?.letter).toBe("B");
		expect(cell1kAccess?.margin).toBe(0.7);
		// 750 m tie & uncomparable cells
		expect(
			matrix.cells.find(
				(cell) => cell.radiusKm === 0.75 && cell.weightsLabel === "40/35/25",
			)?.status,
		).toBe("tie");
		expect(
			matrix.cells.find(
				(cell) => cell.radiusKm === 0.75 && cell.weightsLabel === "60/20/20",
			)?.status,
		).toBe("uncomparable");

		expect(matrix.winsBySite[0].wins).toBe(9);
		expect(matrix.winsBySite[1].wins).toBe(1);
		expect(matrix.ties).toBe(1);
		expect(matrix.validConfigs).toBe(11);

		// Verified rank reversal from A at 500 m -> B at 1 km 25/25/50
		const reversal = findVerifiedRankReversal(matrix, "A", 0.5);
		expect(reversal).not.toBeNull();
		expect(reversal?.alternativeLeader).toBe("B");
		expect(reversal?.radiusKm).toBe(1);
		expect(reversal?.weightsLabel).toBe("25/25/50");
		expect(reversal?.sameRadius).toBe(false);
	});

	test("published Huế snapshot: Point A & B score cleanly for cafe & restaurant across all 4 radii × 5 weights", () => {
		const dir = join(import.meta.dir, "../../public/hue");
		const load = (name: string) =>
			JSON.parse(
				readFileSync(join(dir, `${name}.geojson`), "utf8"),
			) as GeoJSON.FeatureCollection;
		const published: Data = {
			version: SITE_REFERENCE_VERSION,
			city: load("city"),
			wards: load("wards"),
			roads: load("roads"),
			pois: load("pois"),
			companies: load("companies"),
		};

		const siteA = {
			name: "Cà phê Chân Cầu",
			lat: 16.4539007,
			lon: 107.5616013,
		};
		const siteB = {
			name: "Mọt",
			lat: 16.4695754,
			lon: 107.5983449,
		};

		const cafe500 = buildCompareAnalysis({
			data: published,
			sites: [siteA, siteB],
			industry: "cafe",
			radiusKm: 0.5,
			weights: { demand: 40, competition: 35, access: 25 },
		});
		const rest500 = buildCompareAnalysis({
			data: published,
			sites: [siteA, siteB],
			industry: "restaurant",
			radiusKm: 0.5,
			weights: { demand: 40, competition: 35, access: 25 },
		});

		// P0.1: cafe & restaurant have exact narrow counts (not collapsed into 2/180 food!)
		expect(cafe500.sites[0].scoreResult.countedCompetitorCount).toBe(1);
		expect(cafe500.sites[1].scoreResult.countedCompetitorCount).toBe(41);
		expect(cafe500.sites[0].scoreResult.broadGroupCount).toBe(2);
		expect(cafe500.sites[1].scoreResult.broadGroupCount).toBe(180);

		expect(rest500.sites[0].scoreResult.countedCompetitorCount).toBe(1);
		expect(rest500.sites[1].scoreResult.countedCompetitorCount).toBe(96);
		// Narrow industry scores are computed from their own reference sets
		expect(cafe500.sites[0].scoreResult.score).not.toBeNull();
		expect(rest500.sites[0].scoreResult.score).not.toBeNull();

		// P0.2: A & B both cross multiple wards at 500 m, giving distinct multi-ward resident proxies!
		expect(cafe500.sites[0].scoreResult.multiWard).toBe(true);
		expect(cafe500.sites[1].scoreResult.multiWard).toBe(true);
		expect(cafe500.sites[0].scoreResult.proxy).not.toBe(
			cafe500.sites[1].scoreResult.proxy,
		);
		expect(cafe500.sites[0].scoreResult.thinSample).toBe(true);
		expect(cafe500.sites[1].scoreResult.thinSample).toBe(false);

		// P0.3 & P1.1: ALL 20 cells (4 radii × 5 weights) are valid & scored directly!
		expect(cafe500.matrix.totalConfigs).toBe(20);
		expect(cafe500.matrix.validConfigs).toBe(20);
		expect(cafe500.multiRadiusSeries.radii).toEqual([0.25, 0.5, 0.75, 1]);
		expect(cafe500.multiRadiusSeries.sites).toHaveLength(2);
		for (const siteSeries of cafe500.multiRadiusSeries.sites) {
			expect(siteSeries.points).toHaveLength(4);
			for (const pt of siteSeries.points) {
				expect(pt.score).not.toBeNull();
				expect(pt.referenceSize).toBeGreaterThanOrEqual(36);
			}
		}
	});
});
