import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Geometry = { type: string; coordinates: unknown };
type Feature = {
	type: string;
	properties: Record<string, unknown>;
	geometry: Geometry;
};
type Collection = { type: string; features: Feature[] };

const dir = join(import.meta.dir, "../../public/hue");

function load(name: string): Collection {
	return JSON.parse(readFileSync(join(dir, name), "utf8")) as Collection;
}

function positions(geometry: Geometry): [number, number][] {
	if (geometry.type === "Point")
		return [geometry.coordinates as [number, number]];
	if (geometry.type === "LineString")
		return geometry.coordinates as [number, number][];
	if (geometry.type === "MultiLineString" || geometry.type === "Polygon") {
		return (geometry.coordinates as [number, number][][]).flat();
	}
	return (geometry.coordinates as [number, number][][][]).flat(2) as [
		number,
		number,
	][];
}

// Huế after the 2025 arrangement: roughly 15.9–16.8°N, 106.9–108.4°E.
function expectHueBounds(collection: Collection) {
	for (const item of collection.features) {
		for (const [lng, lat] of positions(item.geometry)) {
			expect(lng).toBeGreaterThan(106.5);
			expect(lng).toBeLessThan(108.5);
			expect(lat).toBeGreaterThan(15.5);
			expect(lat).toBeLessThan(17);
		}
	}
}

const roads = load("roads.geojson");
const pois = load("pois.geojson");
const companies = load("companies.geojson");

describe("Huế OSM layers", () => {
	test("are WGS84 feature collections", () => {
		for (const collection of [roads, pois, companies]) {
			expect(collection.type).toBe("FeatureCollection");
			expect(collection.features.length).toBeGreaterThan(0);
		}
		expectHueBounds(roads);
		expectHueBounds(pois);
		expectHueBounds(companies);
	});

	test("keep ids unique and names as strings", () => {
		for (const collection of [roads, pois, companies]) {
			const ids = collection.features.map(
				(item) => item.properties.id as string,
			);
			expect(new Set(ids).size).toBe(ids.length);
			for (const id of ids) expect(typeof id).toBe("string");
			for (const item of collection.features) {
				expect(typeof item.properties.name).toBe("string");
			}
		}
	});

	test("roads are line segments that keep unnamed streets", () => {
		let unnamed = 0;
		for (const item of roads.features) {
			expect(["LineString", "MultiLineString"]).toContain(item.geometry.type);
			expect(typeof item.properties.kind).toBe("string");
			expect(typeof item.properties.alley).toBe("boolean");
			if (!item.properties.name) unnamed += 1;
		}
		// Most OSM road segments in this extract have no name; they are shown.
		expect(unnamed).toBeGreaterThan(roads.features.length / 2);
	});

	test("mark only named kiệt/ngõ/ngách/hẻm segments as alleys", () => {
		const tokens = (name: string) =>
			new Set(
				name
					.toLowerCase()
					.split(/[^\p{L}\p{N}]+/u)
					.filter(Boolean),
			);
		// Unaccented variants are matched by the script, except "ngo" (Ngô).
		const alleyWords = new Set([
			"kiệt",
			"ngõ",
			"ngách",
			"hẻm",
			"kiet",
			"ngach",
			"hem",
		]);
		const isAlley = (name: string) =>
			[...tokens(name)].some((word) => alleyWords.has(word));
		const alleys = roads.features.filter((item) => item.properties.alley);
		expect(alleys.length).toBeGreaterThan(150);
		for (const item of alleys) {
			expect(isAlley(String(item.properties.name))).toBe(true);
		}
		for (const item of roads.features) {
			const name = String(item.properties.name);
			if (name && !item.properties.alley) expect(isAlley(name)).toBe(false);
		}
		// "Đường Ngô …" must not be read as "ngõ".
		const ngo = roads.features.filter(
			(item) =>
				String(item.properties.name).startsWith("Đường Ngô") &&
				item.properties.alley,
		);
		expect(ngo).toEqual([]);
	});

	test("pois and companies are points with a ward code", () => {
		for (const collection of [pois, companies]) {
			for (const item of collection.features) {
				expect(item.geometry.type).toBe("Point");
				expect(typeof item.properties.kind).toBe("string");
				expect(String(item.properties.ward)).toMatch(/^\d{5}$/);
			}
		}
	});

	test("companies are one actual node per distinct name", () => {
		const names = companies.features.map((item) =>
			String(item.properties.name),
		);
		expect(names.length).toBe(17);
		expect(new Set(names).size).toBe(17);
		for (const item of companies.features) {
			expect(String(item.properties.id)).toMatch(/^node\/\d+$/);
			expect(String(item.properties.name).toLowerCase()).toStartWith("công ty");
		}
	});

	test("company nodes are excluded from pois", () => {
		const companyIds = new Set(
			companies.features.map((item) => item.properties.id),
		);
		for (const item of pois.features) {
			expect(companyIds.has(item.properties.id)).toBe(false);
			expect(String(item.properties.name).toLowerCase()).not.toStartWith(
				"công ty",
			);
		}
	});
});
