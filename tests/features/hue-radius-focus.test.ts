import { describe, expect, test } from "bun:test";
import type { Data } from "../../src/features/hue/model";
import type { Coordinates } from "../../src/features/hue/points";
import {
	focusInsets,
	radiusBounds,
	wardCodesAt,
} from "../../src/features/hue/radius-focus";

/** Two square wards side by side, with a hole in the second one. */
const square = (west: number, east: number): [number, number][][] => [
	[
		[west, 16.4],
		[east, 16.4],
		[east, 16.5],
		[west, 16.5],
		[west, 16.4],
	],
];

const wards: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [
		{
			type: "Feature",
			properties: { id: "19753", code: "19753", name: "Phường Phú Xuân" },
			geometry: { type: "Polygon", coordinates: square(107.55, 107.6) },
		},
		{
			type: "Feature",
			properties: { id: "19774", code: "19774", name: "Phường Kim Long" },
			geometry: {
				type: "MultiPolygon",
				coordinates: [
					// The hole covers 107.65–107.66, so a centre inside it is in no ward.
					[...square(107.6, 107.7), ...square(107.65, 107.66)],
					square(107.8, 107.85),
				],
			},
		},
	],
};

const data: Data = { version: "test", wards };

const pagoda: Coordinates = { lon: 107.4938, lat: 16.4508 };

describe("radius focus geometry", () => {
	test("the box covers the whole circle, not just its centre", () => {
		const bounds = radiusBounds([pagoda], 5);
		expect(bounds).not.toBeNull();
		const [west, south, east, north] = bounds as [
			number,
			number,
			number,
			number,
		];
		expect(west).toBeLessThan(pagoda.lon);
		expect(east).toBeGreaterThan(pagoda.lon);
		expect(south).toBeLessThan(pagoda.lat);
		expect(north).toBeGreaterThan(pagoda.lat);
		// 5 km spans about 0.045° of latitude and a hair more of longitude.
		expect(north - south).toBeGreaterThan(0.08);
		expect(east - west).toBeGreaterThan(0.08);
		expect(Math.abs((west + east) / 2 - pagoda.lon)).toBeLessThan(1e-6);
		expect(Math.abs((south + north) / 2 - pagoda.lat)).toBeLessThan(1e-6);
	});

	test("a wider radius gives a wider box", () => {
		const small = radiusBounds([pagoda], 1) as number[];
		const large = radiusBounds([pagoda], 5) as number[];
		expect(large[2] - large[0]).toBeGreaterThan(small[2] - small[0]);
	});

	test("two centres span both circles", () => {
		const both = radiusBounds(
			[pagoda, { lon: 107.6, lat: 16.4 }],
			2,
		) as number[];
		const one = radiusBounds([pagoda], 2) as number[];
		expect(both[2]).toBeGreaterThan(one[2]);
		expect(both[1]).toBeLessThan(one[1]);
	});

	test("nothing drawable has no box", () => {
		expect(radiusBounds([], 5)).toBeNull();
		expect(radiusBounds([pagoda], 0)).toBeNull();
		expect(radiusBounds([pagoda], Number.NaN)).toBeNull();
		expect(radiusBounds([{ lon: 200, lat: 16.45 }], 5)).toBeNull();
	});
});

describe("ward highlight", () => {
	test("the polygon around the centre names the ward", () => {
		expect(wardCodesAt(data, [{ lon: 107.58, lat: 16.45 }])).toEqual(["19753"]);
		expect(wardCodesAt(data, [{ lon: 107.63, lat: 16.45 }])).toEqual(["19774"]);
	});

	test("a second ring of one ward counts, its hole does not", () => {
		expect(wardCodesAt(data, [{ lon: 107.82, lat: 16.45 }])).toEqual(["19774"]);
		expect(wardCodesAt(data, [{ lon: 107.655, lat: 16.45 }])).toEqual([]);
	});

	test("two centres name two wards, once each", () => {
		expect(
			wardCodesAt(data, [
				{ lon: 107.58, lat: 16.45 },
				{ lon: 107.63, lat: 16.45 },
			]),
		).toEqual(["19753", "19774"]);
		expect(
			wardCodesAt(data, [
				{ lon: 107.58, lat: 16.42 },
				{ lon: 107.59, lat: 16.48 },
			]),
		).toEqual(["19753"]);
	});

	test("a centre outside every boundary, or missing data, names none", () => {
		expect(wardCodesAt(data, [{ lon: 108.2, lat: 16.45 }])).toEqual([]);
		expect(wardCodesAt({ version: "test" }, [pagoda])).toEqual([]);
		expect(wardCodesAt(data, [])).toEqual([]);
	});

	test("a ward without a code falls back to its id", () => {
		const noCode: Data = {
			version: "test",
			wards: {
				type: "FeatureCollection",
				features: [
					{
						type: "Feature",
						properties: { id: "W1" },
						geometry: { type: "Polygon", coordinates: square(107.5, 107.6) },
					},
				],
			},
		};
		expect(wardCodesAt(noCode, [{ lon: 107.55, lat: 16.45 }])).toEqual(["W1"]);
	});
});

describe("radius focus insets", () => {
	const canvas = { height: 600, bottom: 700 };

	test("a clear canvas only gets the padding", () => {
		expect(focusInsets(canvas, null)).toEqual({
			padding: 48,
			offset: [0, 0],
		});
	});

	test("the phone sheet moves the circle up into the free half", () => {
		// The sheet top leaves 300px of canvas visible under it.
		expect(focusInsets(canvas, { top: 400 })).toEqual({
			padding: 48,
			offset: [0, -150],
		});
	});

	test("a sheet covering almost everything keeps a readable sliver", () => {
		const { offset } = focusInsets(canvas, { top: 100 });
		// 600 − 184 collapsed pixels, halved by the centred offset.
		expect(offset[1]).toBeCloseTo(-208, 5);
	});

	test("a sheet below the canvas changes nothing", () => {
		expect(focusInsets(canvas, { top: 720 }).offset).toEqual([0, 0]);
	});
});
