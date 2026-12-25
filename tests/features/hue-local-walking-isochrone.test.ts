import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pointInGeoJsonGeometry } from "../../src/features/hue/compare-isochrone";
import {
	computeLocalRoadWalkingIsochrone,
	LOCAL_WALKING_SPEED_KMH,
} from "../../src/features/hue/local-walking-isochrone";
import { distanceKm } from "../../src/features/hue/points";

const roadsPath = resolve(import.meta.dir, "../../public/hue/roads.geojson");
const roads = JSON.parse(
	readFileSync(roadsPath, "utf8"),
) as GeoJSON.FeatureCollection;

const SOUTH_BANK = { lon: 107.58, lat: 16.4618 } as const;
const OPPOSITE_NORTH_BANK = { lon: 107.579, lat: 16.4648 } as const;

describe("local-road-graph walking isochrone (real Huế roads.geojson)", () => {
	test("Hương River barrier: 15-min South Bank polygon does NOT jump across to opposite North Bank", () => {
		const straightM = distanceKm(SOUTH_BANK, OPPOSITE_NORTH_BANK) * 1000;
		expect(straightM).toBeGreaterThan(300);
		expect(straightM).toBeLessThan(400);

		const res = computeLocalRoadWalkingIsochrone({ roads }, SOUTH_BANK, 15);
		expect(res.ok).toBe(true);
		if (!res.ok) return;

		expect(res.source).toBe("local-road-graph");
		expect(res.costing).toBe("pedestrian");
		expect(res.speedKmh).toBe(LOCAL_WALKING_SPEED_KMH);
		expect(res.minutes).toBe(15);
		expect(res.percentileScore).toBeNull();
		expect(res.areaKm2).toBeGreaterThan(0);
		expect(res.reachedRoadKm).toBeGreaterThan(0);
		expect(res.reachedNodes).toBeGreaterThan(0);
		expect(["Polygon", "MultiPolygon"]).toContain(res.geometry.type);

		// Opposite North Bank (~350 m straight line across Hương River) MUST be excluded.
		expect(pointInGeoJsonGeometry(OPPOSITE_NORTH_BANK, res.geometry)).toBe(
			false,
		);
	});

	test("returns valid Polygon/MultiPolygon with positive metrics for 5, 10, 15 min", () => {
		const r5 = computeLocalRoadWalkingIsochrone({ roads }, SOUTH_BANK, 5);
		const r10 = computeLocalRoadWalkingIsochrone({ roads }, SOUTH_BANK, 10);
		const r15 = computeLocalRoadWalkingIsochrone({ roads }, SOUTH_BANK, 15);

		expect(r5.ok).toBe(true);
		expect(r10.ok).toBe(true);
		expect(r15.ok).toBe(true);
		if (!r5.ok || !r10.ok || !r15.ok) return;

		expect(r5.areaKm2).toBeGreaterThan(0);
		expect(r10.areaKm2).toBeGreaterThan(r5.areaKm2);
		expect(r15.areaKm2).toBeGreaterThan(r10.areaKm2);
		expect(r10.reachedRoadKm).toBeGreaterThan(r5.reachedRoadKm);
		expect(r15.reachedRoadKm).toBeGreaterThan(r10.reachedRoadKm);
		expect(r5.source).toBe("local-road-graph");
		expect(r5.percentileScore).toBeNull();
	});

	test("missing data.roads returns { ok: false, reason: 'roads_missing' }", () => {
		expect(computeLocalRoadWalkingIsochrone({}, SOUTH_BANK, 10)).toEqual({
			ok: false,
			source: "local-road-graph",
			reason: "roads_missing",
		});
		expect(
			computeLocalRoadWalkingIsochrone(
				{ roads: { type: "FeatureCollection", features: [] } },
				SOUTH_BANK,
				10,
			),
		).toEqual({
			ok: false,
			source: "local-road-graph",
			reason: "roads_missing",
		});
	});
});
