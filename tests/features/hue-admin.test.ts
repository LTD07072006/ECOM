import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import profiles from "../../data/communes/profiles.json";
import administration from "../../data/sprint1/administration.json";

type Position = [number, number];
type Geometry = {
	type: "Polygon" | "MultiPolygon";
	coordinates: Position[][] | Position[][][];
};
type Ward = {
	properties: {
		id: string;
		name: string;
		code: string;
		pcode: string;
		population: number;
		areaKm2: number;
	};
	geometry: Geometry;
};

const read = (name: string) =>
	JSON.parse(readFileSync(`public/hue/${name}`, "utf8")) as {
		type: string;
		features: Ward[];
	};
const wards = read("wards.geojson");
const city = read("city.geojson");
const catalogue = administration.filter((entry) => entry.parent === "46");
const profile = profiles["46"] as Record<
	string,
	{ population: number; areaKm2: number }
>;

// Planar shoelace area in square degrees. Enough to prove the parts add up to the city outline.
const ringArea = (ring: Position[]) =>
	Math.abs(
		ring.reduce((sum, [x, y], index) => {
			const [nx, ny] = ring[(index + 1) % ring.length];
			return sum + (x * ny - nx * y);
		}, 0) / 2,
	);
const parts = (geometry: Geometry) =>
	geometry.type === "Polygon"
		? [geometry.coordinates as Position[][]]
		: (geometry.coordinates as Position[][][]);
const areaOf = (geometry: Geometry) =>
	parts(geometry).reduce(
		(sum, [shell, ...holes]) => sum + ringArea(shell) - holes.length,
		0,
	);
const bounds = (geometry: Geometry) => {
	const points = parts(geometry).flat(2);
	return {
		minX: Math.min(...points.map(([x]) => x)),
		minY: Math.min(...points.map(([, y]) => y)),
		maxX: Math.max(...points.map(([x]) => x)),
		maxY: Math.max(...points.map(([, y]) => y)),
	};
};

test("wards cover the 40 current communes once, joined by code", () => {
	expect(wards.type).toBe("FeatureCollection");
	expect(city.type).toBe("FeatureCollection");
	expect(catalogue.length).toBe(40);
	expect(wards.features.length).toBe(40);
	expect(city.features.length).toBe(1);

	const codes = wards.features.map((feature) => feature.properties.code);
	expect(new Set(codes).size).toBe(40);
	expect([...codes].sort()).toEqual(
		catalogue.map((entry) => entry.code).sort(),
	);

	for (const feature of wards.features) {
		const { id, code, name, pcode, population, areaKm2 } = feature.properties;
		const entry = catalogue.find((candidate) => candidate.code === code);
		if (!entry) throw Error(`unknown commune code ${code}`);
		expect(id).toBe(code);
		expect(code).toMatch(/^\d{5}$/);
		expect(name).toBe(entry.name);
		expect(pcode).toMatch(/^VNM\.011\.\d{3}$/);
		expect(population).toBe(profile[code].population);
		expect(areaKm2).toBe(profile[code].areaKm2);
		expect(population).toBeGreaterThan(0);
		expect(areaKm2).toBeGreaterThan(0);
	}
	expect(
		new Set(wards.features.map((feature) => feature.properties.pcode)).size,
	).toBe(40);
	expect(
		new Set(wards.features.map((feature) => feature.properties.name)).size,
	).toBe(40);
});

test("geometry is real, unsimplified WGS84 inside Vietnam", () => {
	for (const feature of wards.features) {
		const { geometry, properties } = feature;
		expect(["Polygon", "MultiPolygon"]).toContain(geometry.type);
		for (const [shell, ...holes] of parts(geometry)) {
			for (const ring of [shell, ...holes]) {
				expect(ring.length).toBeGreaterThanOrEqual(4);
				expect(ring[0]).toEqual(ring[ring.length - 1]);
			}
		}
		const { minX, minY, maxX, maxY } = bounds(geometry);
		expect(minX).toBeGreaterThan(102);
		expect(maxX).toBeLessThan(109);
		expect(minY).toBeGreaterThan(10);
		expect(maxY).toBeLessThan(23);
		expect(areaOf(geometry)).toBeGreaterThan(0);
		// Simplification would collapse the many small vertices these boundaries carry.
		expect(parts(geometry)[0][0].length).toBeGreaterThan(4);
		expect(properties.areaKm2).toBeGreaterThan(0);
	}
});

test("city outline is the union of the wards, without overlap", () => {
	const outline = city.features[0];
	expect(outline.properties.id).toBe("46");
	expect(["Polygon", "MultiPolygon"]).toContain(outline.geometry.type);

	const wardTotal = wards.features.reduce(
		(sum, feature) => sum + areaOf(feature.geometry),
		0,
	);
	// Overlapping wards or a dropped island would leave these two sums unequal.
	expect(Math.abs(areaOf(outline.geometry) - wardTotal)).toBeLessThan(1e-9);

	const cityBounds = bounds(outline.geometry);
	for (const feature of wards.features) {
		const wardBounds = bounds(feature.geometry);
		expect(wardBounds.minX).toBeGreaterThanOrEqual(cityBounds.minX);
		expect(wardBounds.minY).toBeGreaterThanOrEqual(cityBounds.minY);
		expect(wardBounds.maxX).toBeLessThanOrEqual(cityBounds.maxX);
		expect(wardBounds.maxY).toBeLessThanOrEqual(cityBounds.maxY);
	}
});
