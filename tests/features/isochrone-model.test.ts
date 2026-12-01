import { expect, test } from "bun:test";
import {
	AVERAGE_SPEED_KMH,
	bandBounds,
	countWithinBands,
	DETOUR_FACTOR,
	pointInPolygon,
	polygonAreaKm2,
	simulateIsochrones,
	toGeoJson,
} from "../../src/features/isochrone/model";

test("simulated isochrones are deterministic and correctly shaped", () => {
	const origin = { lat: 10.7769, lng: 106.7009 };
	const first = simulateIsochrones(origin);
	const second = simulateIsochrones(origin);

	expect(first).toEqual(second);
	expect(first.mode).toBe("simulated");
	expect(first.provider).toBe("simulated-speed-model");
	expect(AVERAGE_SPEED_KMH).toBe(25);
	expect(DETOUR_FACTOR).toBe(1.3);
	expect(first.bands.map((band) => band.minutes)).toEqual([10, 20, 30]);
	for (const band of first.bands) {
		expect(band.polygon).toHaveLength(37);
		expect(band.polygon[0]).toEqual(band.polygon[36]);
	}
});

test("bands are nested and preserve the same irregular shape", () => {
	const result = simulateIsochrones({ lat: 16.0544, lng: 108.2022 });
	const [ten, twenty, thirty] = result.bands;

	for (const point of ten.polygon.slice(0, -1))
		expect(pointInPolygon(point, twenty.polygon)).toBe(true);
	for (const point of twenty.polygon.slice(0, -1))
		expect(pointInPolygon(point, thirty.polygon)).toBe(true);
});

test("pointInPolygon handles inside, outside, boundaries, and concave rings", () => {
	const square = [
		[0, 0],
		[1, 0],
		[1, 1],
		[0, 1],
		[0, 0],
	] as [number, number][];
	expect(pointInPolygon([0.5, 0.5], square)).toBe(true);
	expect(pointInPolygon([1.5, 0.5], square)).toBe(false);
	expect(pointInPolygon([0, 0.5], square)).toBe(true);

	const concave = [
		[0, 0],
		[3, 0],
		[3, 3],
		[2, 3],
		[2, 1],
		[0, 1],
		[0, 0],
	] as [number, number][];
	expect(pointInPolygon([1, 0.5], concave)).toBe(true);
	expect(pointInPolygon([1, 2], concave)).toBe(false);
});

test("countWithinBands is cumulative and sorted by minutes", () => {
	const result = simulateIsochrones({ lat: 10.7769, lng: 106.7009 });
	const [ten, twenty, thirty] = result.bands;
	const items = [
		{ id: "near", lat: result.origin.lat, lng: result.origin.lng },
		{ id: "middle", lat: twenty.polygon[0][1], lng: twenty.polygon[0][0] },
		{ id: "far", lat: thirty.polygon[9][1], lng: thirty.polygon[9][0] },
		{ id: "outside", lat: 11, lng: 107 },
	];

	const counts = countWithinBands([thirty, ten, twenty], items);
	expect(counts.map((row) => row.minutes)).toEqual([10, 20, 30]);
	expect(counts.map((row) => row.count)).toEqual([1, 2, 3]);
	expect(counts[0].items.map((item) => item.id)).toEqual(["near"]);
});

test("polygonAreaKm2 measures a known one-kilometre square", () => {
	const lat = 10;
	const lng = 106;
	const latitudeDegree = 1 / 111.32;
	const longitudeDegree = 1 / (111.32 * Math.cos((lat * Math.PI) / 180));
	const square = [
		[lng, lat],
		[lng + longitudeDegree, lat],
		[lng + longitudeDegree, lat + latitudeDegree],
		[lng, lat + latitudeDegree],
		[lng, lat],
	] as [number, number][];

	expect(polygonAreaKm2(square)).toBeGreaterThan(0.98);
	expect(polygonAreaKm2(square)).toBeLessThan(1.02);
});

test("larger band area is in the expected order of magnitude", () => {
	const result = simulateIsochrones({ lat: 10.7769, lng: 106.7009 });
	const area = polygonAreaKm2(result.bands[2].polygon);
	const radius = (AVERAGE_SPEED_KMH * (30 / 60)) / DETOUR_FACTOR;
	expect(area).toBeGreaterThan(Math.PI * radius * radius * 0.5);
	expect(area).toBeLessThan(Math.PI * radius * radius * 1.5);
});

test("bounds and GeoJSON include every band in drawing order", () => {
	const result = simulateIsochrones({ lat: 10.7769, lng: 106.7009 });
	const bounds = bandBounds(result.bands);
	const points = result.bands.flatMap((band) => band.polygon);
	expect(
		points.every(
			([lng, lat]) =>
				lng >= bounds[0][0] &&
				lng <= bounds[1][0] &&
				lat >= bounds[0][1] &&
				lat <= bounds[1][1],
		),
	).toBe(true);

	const geoJson = toGeoJson(result);
	expect(geoJson.type).toBe("FeatureCollection");
	expect(geoJson.features.map((feature) => feature.properties.minutes)).toEqual(
		[30, 20, 10],
	);
	expect(geoJson.features[0].geometry.coordinates[0]).toEqual(
		result.bands[2].polygon,
	);
});
