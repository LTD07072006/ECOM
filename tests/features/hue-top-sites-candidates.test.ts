/**
 * Top 5 survey-site candidates (Hue): published named POIs only, geometry and
 * territory checks through shared spatial helpers, deterministic id/coordinate
 * dedup and ward-scope filtering.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	geometryContains,
	insideTerritory,
} from "../../src/features/hue/competition";
import type { Data } from "../../src/features/hue/model";
import { coordinatesOf } from "../../src/features/hue/points";
import {
	buildSiteCandidates,
	isCommercialCandidateKind,
	NON_COMMERCIAL_CANDIDATE_KINDS,
	SITE_CANDIDATE_RULES,
} from "../../src/features/hue/site-candidates";
import { SITE_REFERENCE_VERSION } from "../../src/features/hue/site-index";
import {
	industryWeights,
	scoreSitesDetailed,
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

const lon0 = 107.55;
const lat0 = 16.45;
const side = 0.02;

function squareFeature(
	id: string,
	lon: number,
	lat: number,
	width: number,
	height: number,
	extra: Record<string, unknown> = {},
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: {
			type: "Polygon",
			coordinates: [
				[
					[lon, lat],
					[lon + width, lat],
					[lon + width, lat + height],
					[lon, lat + height],
					[lon, lat],
				],
			],
		},
		properties: { id, ...extra },
	};
}

function pointFeature(
	id: string,
	name: string,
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
			name,
			kind: "cafe",
			ward,
			verification: "unverified",
			...extra,
		},
	};
}

function fc(features: GeoJSON.Feature[]): GeoJSON.FeatureCollection {
	return { type: "FeatureCollection", features };
}

function candidateFixture(): Data {
	const wards = [
		squareFeature("20001", lon0, lat0, side, side, {
			code: "20001",
			name: "Phường Tây",
		}),
		squareFeature("20002", lon0 + side, lat0, side, side, {
			code: "20002",
			name: "Phường Đông",
		}),
	];
	const city = squareFeature(
		"city",
		lon0 - 0.001,
		lat0 - 0.001,
		side * 2 + 0.002,
		side + 0.002,
	);
	const pois: GeoJSON.Feature[] = [
		pointFeature("p-normal", "Quán A", lon0 + 0.005, lat0 + 0.005, "20001"),
		pointFeature("p-unnamed", "   ", lon0 + 0.006, lat0 + 0.005, "20001"),
		pointFeature("p-outside", "Ngoài Huế", lon0 - 0.01, lat0 + 0.005, "20001"),
		{
			type: "Feature",
			geometry: {
				type: "LineString",
				coordinates: [
					[lon0 + 0.007, lat0 + 0.005],
					[lon0 + 0.008, lat0 + 0.005],
				],
			},
			properties: { id: "p-line", name: "Line", kind: "cafe", ward: "20001" },
		},
		{
			type: "Feature",
			geometry: {
				type: "Point",
				coordinates: [Number.NaN, lat0 + 0.005],
			},
			properties: {
				id: "p-nan",
				name: "NaN",
				kind: "cafe",
				ward: "20001",
			},
		},
		pointFeature("", "Không mã", lon0 + 0.007, lat0 + 0.005, "20001"),
		pointFeature("dup", "Dup One", lon0 + 0.003, lat0 + 0.005, "20001"),
		pointFeature("dup", "Dup Two", lon0 + 0.004, lat0 + 0.005, "20001"),
		pointFeature("coord-a", "Coord A", lon0 + 0.006, lat0 + 0.006, "20001", {
			verification: "review",
		}),
		pointFeature("coord-b", "Coord B", lon0 + 0.006, lat0 + 0.006, "20001"),
		pointFeature("z-same", "Z Same", lon0 + 0.007, lat0 + 0.006, "20001"),
		pointFeature("a-same", "A Same", lon0 + 0.007, lat0 + 0.006, "20001"),
		pointFeature(
			"p-west-edge",
			"Tây Sát Biên",
			lon0 + side - 0.0001,
			lat0 + 0.005,
			"20001",
		),
		pointFeature(
			"p-east-edge",
			"Đông Sát Biên",
			lon0 + side + 0.0001,
			lat0 + 0.005,
			"20002",
		),
		pointFeature(
			"p-east",
			"Quán Đông",
			lon0 + side + 0.01,
			lat0 + 0.005,
			"20002",
		),
	];
	return {
		city: fc([city]),
		wards: fc(wards),
		pois: fc(pois),
		version: "candidate-fixture-v1",
	};
}

describe("hue top-site candidates", () => {
	test("real published POIs: named set, deterministic order and duplicate coordinates", () => {
		const data = realData();
		const set = buildSiteCandidates(data, "");
		expect(set.examined).toBe(2935);
		expect(set.candidates.length).toBe(1064);
		expect(set.wardCode).toBe("");
		expect(set.wardName).toBe("");
		expect(set.rejected).toEqual({
			"candidate:unnamed": 1185,
			"candidate:non-commercial": 684,
			"candidate:duplicate-coordinate": 2,
		});

		const ids = new Set<string>();
		const coords = new Set<string>();
		const wardOrder = new Map<string, number>();
		(data.wards?.features ?? []).forEach((feature, index) => {
			const props = featureProperties(feature);
			const code = props.code || props.id;
			if (!wardOrder.has(code)) wardOrder.set(code, index);
		});
		let previousWard = -1;
		let previousId = "";
		for (const candidate of set.candidates) {
			expect(candidate.id).not.toBe("");
			expect(candidate.name.trim()).not.toBe("");
			expect(candidate.source).toBe("osm");
			expect(ids.has(candidate.id)).toBe(false);
			ids.add(candidate.id);
			const coordKey = `${candidate.lon},${candidate.lat}`;
			expect(coords.has(coordKey)).toBe(false);
			coords.add(coordKey);
			const order =
				wardOrder.get(candidate.wardCode) ?? Number.MAX_SAFE_INTEGER;
			expect(order).toBeGreaterThanOrEqual(previousWard);
			if (order === previousWard) expect(candidate.id > previousId).toBe(true);
			previousWard = order;
			previousId = candidate.id;
		}

		const reversed = buildSiteCandidates(
			{
				...data,
				pois: fc([...(data.pois?.features ?? [])].reverse()),
			},
			"",
		);
		expect(reversed.candidates).toEqual(set.candidates);
		expect(reversed.rejected).toEqual(set.rejected);
	});

	test("ward scope filters centres by geometry and keeps the multi-ward scoring rule", () => {
		const data = realData();
		const city = buildSiteCandidates(data, "");
		const wardSet = buildSiteCandidates(data, "19753");
		expect(wardSet.wardName).toBe("Phường Phú Xuân");
		expect(wardSet.candidates.length).toBeGreaterThan(0);
		expect(wardSet.candidates.length).toBeLessThan(city.candidates.length);
		const wardFeature = data.wards?.features.find((feature) => {
			const props = featureProperties(feature);
			return (props.code || props.id) === "19753";
		});
		expect(wardFeature?.geometry).toBeTruthy();
		const cityIds = new Set(city.candidates.map((candidate) => candidate.id));
		for (const candidate of wardSet.candidates) {
			expect(cityIds.has(candidate.id)).toBe(true);
			expect(
				geometryContains(wardFeature?.geometry, {
					lon: candidate.lon,
					lat: candidate.lat,
				}),
			).toBe(true);
		}

		const unknown = buildSiteCandidates(data, "99999");
		expect(unknown.candidates).toEqual([]);
		expect(unknown.rejected).toEqual({ "scope:unknown-ward": 1 });
	});

	test("synthetic POIs: invalid, hidden, outside, duplicate id/coordinate and scope rejection counts", () => {
		const data = candidateFixture();
		const west = buildSiteCandidates(data, "20001");
		expect(west.wardCode).toBe("20001");
		expect(west.wardName).toBe("Phường Tây");
		expect(west.examined).toBe(15);
		expect(west.rejected).toEqual({
			"candidate:unnamed": 1,
			"candidate:invalid-geometry": 1,
			"candidate:invalid-coordinate": 1,
			"candidate:missing-id": 1,
			"candidate:outside-territory": 1,
			"candidate:outside-scope": 2,
			"candidate:duplicate-id": 1,
			"candidate:duplicate-coordinate": 2,
		});
		expect(west.candidates.map((candidate) => candidate.id)).toEqual([
			"a-same",
			"coord-b",
			"dup",
			"p-normal",
			"p-west-edge",
		]);
		const kept = new Map(
			west.candidates.map((candidate) => [candidate.id, candidate]),
		);
		expect(kept.get("dup")?.name).toBe("Dup One");
		expect(kept.get("dup")?.lon).toBeCloseTo(lon0 + 0.003, 10);
		expect(kept.get("coord-b")?.name).toBe("Coord B");
		expect(kept.get("a-same")?.lon).toBeCloseTo(lon0 + 0.007, 10);
		expect(kept.get("p-west-edge")?.wardName).toBe("Phường Tây");

		const cityScope = buildSiteCandidates(data, "");
		expect(cityScope.rejected["candidate:outside-scope"]).toBeUndefined();
		expect(cityScope.candidates.map((candidate) => candidate.id)).toEqual([
			"a-same",
			"coord-b",
			"dup",
			"p-normal",
			"p-west-edge",
			"p-east",
			"p-east-edge",
		]);
		for (const candidate of cityScope.candidates) {
			const feature = data.pois?.features.find(
				(entry) => entry.properties?.id === candidate.id,
			);
			expect(feature).toBeTruthy();
			const coords = feature ? coordinatesOf(feature) : null;
			expect(coords).not.toBeNull();
			expect(candidate.lon).toBe(coords?.lon ?? Number.NaN);
			expect(candidate.lat).toBe(coords?.lat ?? Number.NaN);
			expect(
				insideTerritory(data, { lon: candidate.lon, lat: candidate.lat }),
			).toBe(true);
		}

		const reversed = buildSiteCandidates(
			{
				...data,
				pois: fc([...(data.pois?.features ?? [])].reverse()),
			},
			"20001",
		);
		expect(reversed.candidates).toEqual(west.candidates);
		expect(reversed.rejected).toEqual(west.rejected);
	});

	test("isCommercialCandidateKind excludes non-commercial landmarks and keeps commercial POIs", () => {
		expect(SITE_CANDIDATE_RULES).toBe("hue-site-candidates.v2");
		for (const kind of [
			"place_of_worship",
			"school",
			"university",
			"college",
			"kindergarten",
			"grave_yard",
			"hospital",
			"townhall",
			"bridge",
			"atm",
			"toilets",
			"park",
		]) {
			expect(NON_COMMERCIAL_CANDIDATE_KINDS.has(kind)).toBe(true);
			expect(isCommercialCandidateKind(kind)).toBe(false);
			expect(isCommercialCandidateKind(`  ${kind.toUpperCase()}  `)).toBe(
				false,
			);
		}
		for (const kind of [
			"cafe",
			"restaurant",
			"fast_food",
			"bakery",
			"hotel",
			"guest_house",
			"hostel",
			"pharmacy",
			"convenience",
			"supermarket",
			"marketplace",
			"bank",
			"travel_agency",
		]) {
			expect(isCommercialCandidateKind(kind)).toBe(true);
		}

		const data = realData();
		const set = buildSiteCandidates(data, "");
		const ids = new Set(set.candidates.map((c) => c.id));
		// Benchmark anchors Mốc A and Mốc B stay retained.
		expect(ids.has("node/13764151602")).toBe(true); // Cà phê Chân Cầu
		expect(ids.has("node/9852477504")).toBe(true); // Mọt
		// Pagodas and schools previously seen in cafe Top 5 are excluded.
		expect(
			set.candidates.some((c) => c.name.toLowerCase().includes("khánh long")),
		).toBe(false);
		expect(
			set.candidates.some((c) => c.name.toLowerCase().includes("phú mỹ 1")),
		).toBe(false);
		expect(
			set.candidates.some((c) => c.name.toLowerCase().includes("mỹ thượng")),
		).toBe(false);

		const poiKindById = new Map<string, string>();
		for (const f of data.pois?.features ?? []) {
			const props = featureProperties(f);
			poiKindById.set(props.id ?? "", props.kind ?? "");
		}
		for (const candidate of set.candidates) {
			const kind = poiKindById.get(candidate.id) ?? "";
			expect(isCommercialCandidateKind(kind)).toBe(true);
		}
	});

	test("scoreSitesDetailed still reads full pois.geojson including non-commercial demand/context POIs", () => {
		const data = realData();
		const anchor = data.pois?.features.find(
			(f) => featureProperties(f).id === "node/13764151602",
		);
		expect(anchor).toBeTruthy();
		const coords = anchor ? coordinatesOf(anchor) : null;
		expect(coords).not.toBeNull();
		const pin = {
			lon: coords?.lon ?? 0,
			lat: coords?.lat ?? 0,
			name: "Cà phê Chân Cầu",
		};

		const fullScore = scoreSitesDetailed(
			data,
			[pin],
			"school",
			1,
			industryWeights.school,
		)[0];
		const commercialOnlyPois = (data.pois?.features ?? []).filter((f) =>
			isCommercialCandidateKind(featureProperties(f).kind ?? ""),
		);
		const strippedData: Data = {
			...data,
			pois: fc(commercialOnlyPois),
			version: "stripped-commercial-only",
		};
		const strippedScore = scoreSitesDetailed(
			strippedData,
			[pin],
			"school",
			1,
			industryWeights.school,
		)[0];

		expect(fullScore.score).not.toBeNull();
		expect(strippedScore.score).not.toBeNull();
		expect(fullScore.score ?? 0).toBeGreaterThan(strippedScore.score ?? 0);
	});
});
