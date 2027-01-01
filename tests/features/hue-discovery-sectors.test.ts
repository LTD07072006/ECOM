import { expect, test } from "bun:test";
import {
	discoveryLabel,
	discoverySector,
	discoverySectors,
} from "../../src/features/hue/discovery-sectors";

test("discovery uses 21 distinct sectors represented in the published snapshot", async () => {
	const { features } = await Bun.file("public/hue/pois.geojson").json();
	const represented = new Set(
		features.map((f: GeoJSON.Feature) => discoverySector(f.properties?.kind)),
	);
	expect(new Set(discoverySectors).size).toBe(21);
	for (const key of discoverySectors) {
		expect(represented.has(key)).toBe(true);
		for (const locale of ["vi", "en"] as const)
			expect(discoveryLabel(key, locale).length).toBeGreaterThan(1);
	}
	expect(discoverySector("bridge")).toBeNull();
	expect(discoverySector("constructor")).toBeNull();
	expect(discoverySector("pharmacy")).toBe("pharmacy");
	expect(discoverySector("beauty")).toBe("beauty");
	expect(discoverySector("clothes")).toBe("fashion");
	expect(discoverySector("convenience")).toBe("convenience");
});
