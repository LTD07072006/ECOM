import { describe, expect, test } from "bun:test";
import {
	parseValhallaContours,
	ValhallaError,
} from "../../src/features/site-visit/valhalla";

const ring = [
	[105.8, 21.05],
	[105.84, 21.05],
	[105.84, 21.09],
	[105.8, 21.09],
	[105.8, 21.05],
];

function polygon(contour: number, coordinates = [ring]) {
	return {
		type: "Feature",
		geometry: { type: "Polygon", coordinates },
		properties: { metric: "time", contour },
	};
}

function collection(...features: unknown[]) {
	return { type: "FeatureCollection", features };
}

describe("Valhalla drive-time contours", () => {
	test("keeps polygon parts and sorts from the outer contour inward", () => {
		const zones = parseValhallaContours(
			collection(
				polygon(10),
				{
					...polygon(30),
					geometry: { type: "MultiPolygon", coordinates: [[ring], [ring]] },
				},
				polygon(20),
			),
		);
		expect(zones.map(({ properties }) => properties.minutes)).toEqual([
			30, 20, 10,
		]);
		expect(zones[0].geometry.type).toBe("MultiPolygon");
	});

	test("rejects missing or repeated thresholds, open rings and empty rings", () => {
		const outer = polygon(30);
		const middle = polygon(20);
		expect(() => parseValhallaContours(collection(outer, middle))).toThrow(
			ValhallaError,
		);
		expect(() =>
			parseValhallaContours(collection(outer, middle, middle)),
		).toThrow(ValhallaError);
		expect(() =>
			parseValhallaContours(
				collection(outer, middle, polygon(10, [ring.slice(0, -1)])),
			),
		).toThrow(ValhallaError);
		expect(() =>
			parseValhallaContours(collection(outer, middle, polygon(10, [[]]))),
		).toThrow(ValhallaError);
	});
});
