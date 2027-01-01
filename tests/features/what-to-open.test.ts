import { expect, test } from "bun:test";
import { discoverySector } from "../../src/features/hue/discovery-sectors";
import { compareSectors } from "../../src/features/hue/studies/what-to-open";

const a = { lon: 107.56, lat: 16.45 };
const b = { ...a, lon: 107.6 };
function places(kind: string, count: number, lon: number): GeoJSON.Feature[] {
	return Array.from({ length: count }, (_, i) => ({
		type: "Feature",
		geometry: { type: "Point", coordinates: [lon, a.lat] },
		properties: { id: `${kind}/${lon}/${i}`, kind },
	}));
}
const features = [
	...places("cafe", 3, a.lon),
	...places("hotel", 17, a.lon),
	...places("cafe", 20, b.lon),
];
test("compares each radius with the same classified city sample, excluding duplicates and unusable points", () => {
	const results = compareSectors(
		[
			...features,
			features[0],
			...places("unknown", 5, a.lon),
			...places("hotel", 1, NaN),
		],
		[a, b],
		1,
	);
	expect(results[0]).toMatchObject({ localTotal: 20, cityTotal: 40 });
	expect(results[0].ideas).toEqual([
		{ sector: discoverySector("cafe") ?? "unclassified", local: 3, city: 23 },
	]);
	expect(results[1].ideas).toEqual([]);
	expect(compareSectors(features, [a], 5)[0].ideas).toEqual([]);
});
test("does not pick a site or suggest sectors from sparse coverage", () => {
	expect(compareSectors(features, [], 1)).toEqual([]);
	expect(compareSectors([], [a], 1)[0]).toMatchObject({
		localTotal: 0,
		ideas: [],
	});
	expect(compareSectors(features.slice(1), [a], 1)[0].ideas).toEqual([]);
	expect(
		compareSectors(
			[...features.slice(1), ...places("hotel", 1, a.lon + 0.001)],
			[a],
			1,
		)[0].ideas,
	).toEqual([]);
});
