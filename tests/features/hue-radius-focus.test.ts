import { describe, expect, test } from "bun:test";
import type { Data } from "../../src/features/hue/model";
import type { Coordinates } from "../../src/features/hue/points";
import { radiusBounds, wardCodesAt } from "../../src/features/hue/radius-focus";
import {
	wemapFrameInsets,
	wemapFramePlan,
	wemapVisibleFloor,
} from "../../src/features/hue/wemap-map";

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
	// The live canvas at 862x698: the phone sheet is pinned over its bottom edge.
	const phone = { x: 30, y: 162, width: 801, height: 305 };
	// The live canvas at 1366x768: the place card floats on its left edge.
	const desktop = { x: 405, y: 260, width: 916, height: 413 };

	test("a clear canvas needs no compensation", () => {
		expect(wemapFrameInsets(desktop, {})).toEqual({
			top: 0,
			right: 0,
			bottom: 0,
			left: 0,
		});
	});

	test("the desktop card gives away its own width on the left", () => {
		const insets = wemapFrameInsets(desktop, { cardRight: 776 });
		expect(insets.left).toBe(371);
		expect([insets.top, insets.bottom]).toEqual([0, 0]);
	});

	test("the phone sheet gives away the canvas it covers at the bottom", () => {
		// Canvas 162..862, sheet top 701: 161 px of map are hidden.
		const tall = { ...phone, height: 700 };
		expect(wemapFrameInsets(tall, { sheetTop: 701 }).bottom).toBe(161);
	});

	test("a collapsed sheet hides less than an open one", () => {
		const tall = { ...phone, height: 700 };
		const open = wemapFrameInsets(tall, { sheetTop: 400 }).bottom;
		const collapsed = wemapFrameInsets(tall, { sheetTop: 600 }).bottom;
		expect(open).toBe(462);
		expect(collapsed).toBe(262);
	});

	test("the live phone sheet is honoured to the pixel, not capped", () => {
		// Canvas 162..467 behind a sheet starting at 306: 161 px really are hidden.
		expect(wemapFrameInsets(phone, { sheetTop: 306 }).bottom).toBe(161);
	});

	test("a sticky header over the canvas is given back to the top", () => {
		// The map scrolled up behind a 400 px header: 238 px of it are covered.
		const tall = { ...phone, height: 700 };
		expect(wemapFrameInsets(tall, { headerBottom: 400 }).top).toBe(238);
		// On the live phone canvas that much header is capped by the floor.
		expect(wemapFrameInsets(phone, { headerBottom: 400 }).top).toBe(238);
	});

	test("a header above the canvas changes nothing", () => {
		const insets = wemapFrameInsets(phone, { headerBottom: 108 });
		expect([insets.top, insets.bottom]).toEqual([0, 0]);
	});

	test("no edge gives up the whole map", () => {
		// A sheet covering everything, a header over the rest, a card past the edge.
		const sheet = wemapFrameInsets(phone, { sheetTop: phone.y });
		expect(sheet.bottom).toBe(phone.height - wemapVisibleFloor);
		const header = wemapFrameInsets(phone, { headerBottom: phone.y + 1000 });
		expect(header.top).toBe(phone.height - wemapVisibleFloor);
		expect(header.bottom).toBe(0);
		const card = wemapFrameInsets(phone, { cardRight: phone.x + 5000 });
		expect(card.left).toBe(phone.width - wemapVisibleFloor);
	});

	test("a sheet below the canvas, and a card left of it, change nothing", () => {
		const insets = wemapFrameInsets(phone, {
			sheetTop: 900,
			cardRight: 10,
		});
		expect([insets.bottom, insets.left]).toEqual([0, 0]);
	});
});

describe("visible frame plan", () => {
	const desktop = { width: 916, height: 413 };
	const insets = { top: 0, right: 0, bottom: 0, left: 371 };

	test("a box narrower than the room zooms in and sits in the middle of it", () => {
		const plan = wemapFramePlan(
			{ width: 400, height: 200 },
			desktop,
			insets,
			48,
		);
		// 545 px of room less 96 of padding holds 449; the box is 400 wide.
		expect(plan.zoomDelta).toBeCloseTo(Math.log2(449 / 400), 6);
		expect(plan.target.x).toBeCloseTo(371 + 48 + 449 / 2, 6);
		expect(plan.target.y).toBeCloseTo(48 + 317 / 2, 6);
	});

	test("a box taller than the room zooms out to the height it has", () => {
		const plan = wemapFramePlan(
			{ width: 300, height: 600 },
			{ width: 801, height: 305 },
			{ top: 0, right: 0, bottom: 161, left: 0 },
			48,
		);
		// 144 px of room keep 53 of usable height once the padding is capped.
		expect(plan.zoomDelta).toBeLessThan(-2);
		expect(plan.target.y).toBeGreaterThan(0);
		expect(plan.target.y).toBeLessThan(144);
	});

	test("a point has no size, so the fit lands on the maximum zoom", () => {
		const plan = wemapFramePlan({ width: 0, height: 0 }, desktop, insets, 48);
		expect(plan.zoomDelta).toBe(Number.POSITIVE_INFINITY);
		expect(plan.target).toEqual({ x: 371 + 48 + 224.5, y: 48 + 158.5 });
	});

	test("a box with no width still fits by its height", () => {
		const plan = wemapFramePlan({ width: 0, height: 317 }, desktop, insets, 48);
		expect(plan.zoomDelta).toBeCloseTo(0, 6);
	});

	test("a sliver of canvas still leaves room for the box", () => {
		const plan = wemapFramePlan(
			{ width: 100, height: 100 },
			{ width: 801, height: 200 },
			{ top: 0, right: 0, bottom: 190, left: 0 },
			48,
		);
		expect(Number.isFinite(plan.zoomDelta)).toBe(true);
		expect(plan.target.x).toBeGreaterThan(0);
		expect(plan.target.y).toBeGreaterThan(0);
	});

	test("a box with no finite size is refused rather than aimed at NaN", () => {
		const plan = wemapFramePlan(
			{ width: Number.NaN, height: 0 },
			desktop,
			insets,
			48,
		);
		expect(plan.zoomDelta).toBe(Number.POSITIVE_INFINITY);
	});
});
