import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Data } from "../../src/features/hue/model";
import { EQUATOR_M, MERIDIAN_M } from "../../src/features/hue/roads";
import {
	ACCESS_V3_CLASS_WEIGHTS,
	ACCESS_V3_FORMULA_VERSION,
	clipSegmentLengthKm,
	compareAccessV3,
	measureAccessV3,
} from "../../src/features/hue/site-access-sensitivity";
import {
	liveReferenceSamplesWithReport,
	liveReferenceWardAnchors,
	type Pillars,
	type SitePin,
	scoreSites,
} from "../../src/features/hue/site-score";

const hueDir = join(import.meta.dir, "../../public/hue");

function loadLayer(name: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(hueDir, name), "utf8"),
	) as GeoJSON.FeatureCollection;
}

const snapshot: Data = {
	city: loadLayer("city.geojson"),
	wards: loadLayer("wards.geojson"),
	roads: loadLayer("roads.geojson"),
	pois: loadLayer("pois.geojson"),
	companies: loadLayer("companies.geojson"),
};

describe("clipSegmentLengthKm geometry", () => {
	const center = { lon: 107.58, lat: 16.46 };
	const mPerDegLon = EQUATOR_M * Math.cos((center.lat * Math.PI) / 180);

	test("clips a horizontal crossing segment to the exact circle diameter", () => {
		const radiusKm = 0.5;
		const dLon = 1000 / mPerDegLon; // 1 km east/west
		const km = clipSegmentLengthKm(
			center.lon - dLon,
			center.lat,
			center.lon + dLon,
			center.lat,
			center,
			radiusKm,
			mPerDegLon,
		);
		expect(km).toBeCloseTo(1.0, 6);
	});

	test("clips a vertical half-chord starting at the center to the radius", () => {
		const radiusKm = 0.5;
		const dLat = 1200 / MERIDIAN_M;
		const km = clipSegmentLengthKm(
			center.lon,
			center.lat,
			center.lon,
			center.lat + dLat,
			center,
			radiusKm,
			mPerDegLon,
		);
		expect(km).toBeCloseTo(0.5, 6);
	});

	test("returns exact full length when segment lies fully inside circle", () => {
		const radiusKm = 0.5;
		const dLon = 150 / mPerDegLon;
		const km = clipSegmentLengthKm(
			center.lon - dLon,
			center.lat,
			center.lon + dLon,
			center.lat,
			center,
			radiusKm,
			mPerDegLon,
		);
		expect(km).toBeCloseTo(0.3, 6);
	});

	test("clips an off-center chord by exact Pythagoras", () => {
		const radiusKm = 0.5;
		const offsetY = 300 / MERIDIAN_M; // 0.3 km north -> half-chord = 0.4 km
		const dLon = 1000 / mPerDegLon;
		const km = clipSegmentLengthKm(
			center.lon - dLon,
			center.lat + offsetY,
			center.lon + dLon,
			center.lat + offsetY,
			center,
			radiusKm,
			mPerDegLon,
		);
		expect(km).toBeCloseTo(0.8, 6);
	});

	test("returns 0 for tangent, outside, and degenerate segments", () => {
		const radiusKm = 0.5;
		const dLon = 1000 / mPerDegLon;
		// Tangent at north edge (IEEE 754 float offset is < 1e-6 km)
		expect(
			clipSegmentLengthKm(
				center.lon - dLon,
				center.lat + 500 / MERIDIAN_M,
				center.lon + dLon,
				center.lat + 500 / MERIDIAN_M,
				center,
				radiusKm,
				mPerDegLon,
			),
		).toBeCloseTo(0, 5);
		// Completely outside
		expect(
			clipSegmentLengthKm(
				center.lon - dLon,
				center.lat + 800 / MERIDIAN_M,
				center.lon + dLon,
				center.lat + 800 / MERIDIAN_M,
				center,
				radiusKm,
				mPerDegLon,
			),
		).toBe(0);
		// Zero-length
		expect(
			clipSegmentLengthKm(
				center.lon,
				center.lat,
				center.lon,
				center.lat,
				center,
				radiusKm,
				mPerDegLon,
			),
		).toBe(0);
	});
});

describe("ACCESS_V3_CLASS_WEIGHTS", () => {
	test("excludes construction, proposed, and corridor classes", () => {
		expect(ACCESS_V3_CLASS_WEIGHTS.construction).toBeUndefined();
		expect(ACCESS_V3_CLASS_WEIGHTS.proposed).toBeUndefined();
		expect(ACCESS_V3_CLASS_WEIGHTS.corridor).toBeUndefined();
	});

	test("measureAccessV3 ignores non-navigable roads and tracks previously excluded km", () => {
		const center = { lon: 107.58, lat: 16.46 };
		const mPerDegLon = EQUATOR_M * Math.cos((center.lat * Math.PI) / 180);
		const dLon = 250 / mPerDegLon; // 0.5 km segment fully inside 0.5 km circle
		const data: Data = {
			city: { type: "FeatureCollection", features: [] },
			wards: { type: "FeatureCollection", features: [] },
			pois: { type: "FeatureCollection", features: [] },
			companies: { type: "FeatureCollection", features: [] },
			roads: {
				type: "FeatureCollection",
				features: [
					{
						type: "Feature",
						geometry: {
							type: "LineString",
							coordinates: [
								[center.lon - dLon, center.lat],
								[center.lon + dLon, center.lat],
							],
						},
						properties: { id: "w1", kind: "tertiary", alley: false },
					},
					{
						type: "Feature",
						geometry: {
							type: "LineString",
							coordinates: [
								[center.lon - dLon, center.lat],
								[center.lon + dLon, center.lat],
							],
						},
						properties: { id: "w2", kind: "construction", alley: false },
					},
					{
						type: "Feature",
						geometry: {
							type: "LineString",
							coordinates: [
								[center.lon - dLon, center.lat],
								[center.lon + dLon, center.lat],
							],
						},
						properties: { id: "w3", kind: "proposed", alley: false },
					},
					{
						type: "Feature",
						geometry: {
							type: "LineString",
							coordinates: [
								[center.lon - dLon, center.lat],
								[center.lon + dLon, center.lat],
							],
						},
						properties: { id: "w4", kind: "corridor", alley: false },
					},
				],
			},
		};
		const metrics = measureAccessV3(data, center, 0.5);
		expect(metrics.segments).toBe(1);
		expect(metrics.rawKm).toBeCloseTo(0.5, 6);
		expect(metrics.weightedKm).toBeCloseTo(0.5 * 1.15, 6);
		expect(metrics.previouslyExcludedKm).toBeCloseTo(0.5, 6);
	});
});

describe("Access v3 on real Huế snapshot (Demo A vs Demo B)", () => {
	const demoA: SitePin = {
		lon: 107.5616013,
		lat: 16.4539007,
		name: "Demo A",
	};
	const demoB: SitePin = {
		lon: 107.5983449,
		lat: 16.4695754,
		name: "Demo B",
	};
	const radiusKm = 0.5;
	const target = "cafe" as const;

	test("liveReferenceWardAnchors matches liveReferenceSamplesWithReport", () => {
		const report = liveReferenceSamplesWithReport(snapshot, target, radiusKm);
		const anchors = liveReferenceWardAnchors(snapshot, target, radiusKm);
		expect(anchors.length).toBe(report.validSamples);
		expect(anchors.map((a) => a.ward)).toEqual(
			report.samples.map((s) => s.ward),
		);
	});

	test("Demo B overtakes Demo A on Access v3 and flips rank under 25/25/50 weights", () => {
		const weights: Pillars = { demand: 25, competition: 25, access: 50 };
		const results = scoreSites(
			snapshot,
			[demoA, demoB],
			target,
			radiusKm,
			weights,
		);
		const comparison = compareAccessV3({
			data: snapshot,
			results: results.map((r, i) => ({
				...r,
				siteId: i === 0 ? "A" : "B",
				label: i === 0 ? "Demo A" : "Demo B",
			})),
			target,
			radiusKm,
			weights,
		});

		expect(comparison.formulaVersion).toBe(ACCESS_V3_FORMULA_VERSION);
		expect(comparison.referenceCount).toBeGreaterThan(0);

		const rowA = comparison.rows[0];
		const rowB = comparison.rows[1];
		expect(rowA.v2Segments).toBeGreaterThan(0);
		expect(rowB.v2Segments).toBeGreaterThan(0);
		expect(rowA.v3AccessPct).not.toBeNull();
		expect(rowB.v3AccessPct).not.toBeNull();

		console.log("Access v3 comparison (500 m, cafe, 25/25/50):", {
			referenceCount: comparison.referenceCount,
			v2Leader: comparison.v2Leader,
			v3Leader: comparison.v3Leader,
			rankChanged: comparison.rankChanged,
			v2MarginRaw: comparison.v2MarginRaw,
			v3MarginRaw: comparison.v3MarginRaw,
			rowA,
			rowB,
		});

		// Verify B overtakes A on Access v3 and flips rank under 25/25/50 weights
		expect((rowB.v3AccessPct ?? 0) > (rowA.v3AccessPct ?? 0)).toBe(true);
		expect(comparison.rankChanged).toBe(true);
		expect(comparison.v3Leader).toBe("B");
	});
});
