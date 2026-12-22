/**
 * Huế report map — một khung mét, một tỷ lệ, cắt theo khung.
 *
 * The map model is geometry only: one UTM 48N frame fitted to the radius rings,
 * lines clipped to that frame and simplified at print scale. The tests pin the
 * rules a reader can check on the page: both axes share one scale, every ring
 * fits, a segment outside the window is dropped, simplification keeps the ends,
 * and the inset appears only when a city fit shrinks the rings.
 */
import { describe, expect, test } from "bun:test";
import type { Data } from "../../src/features/hue/model";
import {
	buildReportMap,
	clipLine,
	clipSegment,
	projectToFrame,
	reportMapBounds,
	reportMapFrame,
	simplifyLine,
} from "../../src/features/hue/report/report-map";

const box = { x: 20, y: 40, width: 510, height: 300 };

/** Two pins ~1 km apart in Huế, so the frame is a real city window. */
const pins = [
	{ lon: 107.5909, lat: 16.4637, label: "A" },
	{ lon: 107.601, lat: 16.469, label: "B" },
];

const emptyData: Data = {};

function lineData(): Data {
	return {
		wards: {
			type: "FeatureCollection",
			features: [
				{
					type: "Feature",
					properties: { id: "19753", code: "19753" },
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[107.585, 16.455],
								[107.605, 16.455],
								[107.605, 16.475],
								[107.585, 16.475],
								[107.585, 16.455],
							],
						],
					},
				},
			],
		},
		roads: {
			type: "FeatureCollection",
			features: [
				{
					type: "Feature",
					properties: { id: "way/1", kind: "primary" },
					geometry: {
						type: "LineString",
						coordinates: [
							[107.585, 16.46],
							[107.605, 16.47],
						],
					},
				},
				{
					// Far outside Huế's window: clipped away entirely.
					type: "Feature",
					properties: { id: "way/2", kind: "primary" },
					geometry: {
						type: "LineString",
						coordinates: [
							[108.2, 16.9],
							[108.3, 16.95],
						],
					},
				},
			],
		},
	};
}

describe("report map frame", () => {
	test("both axes share one scale and the fitted box is centred", () => {
		const bounds = reportMapBounds([
			{ ...pins[0], radiusKm: 0.5 },
			{ ...pins[1], radiusKm: 0.5 },
		]);
		const frame = reportMapFrame(bounds, box);
		expect(frame.scale).toBeGreaterThan(0);
		// Width and height are the same span times the same scale.
		expect(frame.width / (bounds.maxX - bounds.minX)).toBeCloseTo(
			frame.scale,
			9,
		);
		expect(frame.height / (bounds.maxY - bounds.minY)).toBeCloseTo(
			frame.scale,
			9,
		);
		expect(frame.x).toBeGreaterThanOrEqual(box.x);
		expect(frame.y).toBeGreaterThanOrEqual(box.y);
		expect(frame.x + frame.width).toBeLessThanOrEqual(box.x + box.width + 1e-9);
		expect(frame.y + frame.height).toBeLessThanOrEqual(
			box.y + box.height + 1e-9,
		);
	});

	test("the bounds cover each pin's radius ring, not only its centre", () => {
		const small = reportMapBounds([{ ...pins[0], radiusKm: 0.25 }], 0);
		const large = reportMapBounds([{ ...pins[0], radiusKm: 1 }], 0);
		expect(large.maxX - large.minX).toBeGreaterThan(small.maxX - small.minX);
		expect(large.maxX - large.minX).toBeCloseTo(2000, 0);
	});

	test("a pin projects inside the frame with y growing upward from the box", () => {
		const map = buildReportMap(emptyData, [pins[0]], 0.5);
		const pin = map.pins[0];
		const [x, y] = projectToFrame(map.main, pin.x, pin.y);
		expect(x).toBeGreaterThanOrEqual(map.main.x);
		expect(y).toBeGreaterThanOrEqual(map.main.y);
		expect(x).toBeLessThanOrEqual(map.main.x + map.main.width);
		expect(y).toBeLessThanOrEqual(map.main.y + map.main.height);
	});
});

describe("clip and simplify", () => {
	const bounds = { minX: 0, minY: 0, maxX: 10, maxY: 10 };

	test("a segment crossing the window is trimmed to it", () => {
		const clipped = clipSegment([-5, 5], [15, 5], bounds);
		expect(clipped).not.toBeNull();
		expect(clipped?.[0][0]).toBeCloseTo(0, 9);
		expect(clipped?.[1][0]).toBeCloseTo(10, 9);
	});

	test("a segment fully outside the window is dropped", () => {
		expect(clipSegment([20, 20], [30, 30], bounds)).toBeNull();
		expect(clipSegment([-1, 5], [-1, 6], bounds)).toBeNull();
	});

	test("one polyline becomes its visible pieces, keeping the order", () => {
		// Leaves the window at the top and re-enters on the right: two pieces.
		const pieces = clipLine(
			[
				[2, 5],
				[2, 15],
				[8, 15],
				[8, 5],
			],
			bounds,
		);
		expect(pieces.length).toBe(2);
		expect(pieces[0][0]).toEqual([2, 5]);
		expect(pieces[0].at(-1)?.[1]).toBeCloseTo(10, 9);
		expect(pieces[1][0][0]).toBeCloseTo(8, 9);
		expect(pieces[1].at(-1)?.[1]).toBeCloseTo(5, 9);
	});

	test("simplification keeps both ends and drops a collinear middle", () => {
		const simplified = simplifyLine(
			[
				[0, 0],
				[1, 0.01],
				[2, 0],
				[3, 0.02],
				[4, 0],
			],
			0.5,
		);
		expect(simplified).toEqual([
			[0, 0],
			[4, 0],
		]);
		// A tolerance of zero keeps every vertex.
		expect(
			simplifyLine(
				[
					[0, 0],
					[1, 0],
					[2, 0],
				],
				0,
			).length,
		).toBe(3);
	});
});

describe("buildReportMap", () => {
	test("waterways and banks are clipped locally", () => {
		const data = lineData();
		const map = buildReportMap({ water: data.roads }, pins, 0.5);
		expect(map.water.length).toBeGreaterThan(0);
		expect(map.legend.some((entry) => entry.swatch === "water")).toBe(true);
	});
	test("draws the ward outline and the in-window road, and drops the far one", () => {
		const map = buildReportMap(lineData(), pins, 0.5);
		expect(map.wards.length).toBeGreaterThan(0);
		expect(map.roads.length).toBeGreaterThan(0);
		expect(map.fallback).toBe(false);
		expect(map.coordinates.map((row) => row.label)).toEqual(["A", "B"]);
		expect(map.coordinates[0].text).toBe("16.46370, 107.59090");
	});

	test("no road layer is said, not drawn as empty roads", () => {
		const map = buildReportMap({ ...lineData(), roads: undefined }, pins, 0.5);
		expect(map.roads).toEqual([]);
		expect(map.notes[0].vi).toContain("Chưa có lớp đường");
		expect(map.notes[0].en).toContain("No road layer");
	});

	test("a scale-bar length is a round metre figure that fits the frame", () => {
		const map = buildReportMap(emptyData, pins, 0.5);
		expect(map.scaleBar.metres).toBeGreaterThan(0);
		expect(map.scaleBar.points).toBeCloseTo(
			map.scaleBar.metres * map.main.scale,
			9,
		);
		expect(map.scaleBar.points).toBeLessThanOrEqual(map.main.width * 0.3);
	});

	test("a city-wide fit with tiny rings adds a zoom inset listing its pins", () => {
		const far = [
			{ lon: 107.4, lat: 16.3, label: "west" },
			{ lon: 107.8, lat: 16.6, label: "east" },
		];
		const wide = buildReportMap(emptyData, far, 0.25);
		expect(wide.inset).not.toBeNull();
		expect(400 * wide.main.scale).toBeLessThan(18);
		// Close pins at 500 m need no inset: the rings are already readable.
		const near = buildReportMap(emptyData, pins, 0.5);
		expect(near.inset).toBeNull();
	});

	test("attribution is present in both locales and stays inside the box", () => {
		const map = buildReportMap(emptyData, pins, 0.5);
		expect(map.credits.vi).toContain("OpenStreetMap");
		expect(map.credits.en).toContain("OpenStreetMap");
		expect(map.credits.vi).toContain("ODbL");
		expect(map.credits.en).toContain("CC BY 3.0 IGO");
		// The main field never runs under the legend column or the credit line.
		expect(map.main.height).toBeLessThanOrEqual(box.height - 26 + 1e-9);
	});

	test("a pin the projection refuses is dropped and the map says it is a fallback", () => {
		const map = buildReportMap(
			emptyData,
			[...pins, { lon: 0, lat: 0, label: "outside" }],
			0.5,
		);
		expect(map.pins.map((pin) => pin.label)).toEqual(["A", "B"]);
		expect(map.fallback).toBe(true);
		expect(map.title.vi).toBe("Sơ đồ vị trí");
		expect(map.title.en).toBe("Location diagram");
	});
});
