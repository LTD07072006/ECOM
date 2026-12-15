import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Data } from "../../src/features/hue/model";
import { type Coordinates, distanceKm } from "../../src/features/hue/points";
import { roadLengthMeters } from "../../src/features/hue/roads";
import { SurveyAnalysis } from "../../src/features/hue/SurveyAnalysis";
import {
	borderWarnings,
	cityPolygons,
	groupTotals,
	isCurrentResult,
	maxPolygonPoints,
	paginate,
	pointInPolygon,
	pointInRing,
	pointInShape,
	segmentKmInCircle,
	segmentKmInRing,
	surveyAnalysis,
	surveyCircles,
	surveyKey,
	validatePolygon,
} from "../../src/features/hue/survey";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/* --------------------------------------------------------------- fixtures */

type Position = [number, number];

const point = (
	id: string,
	name: string,
	kind: string,
	lon: number,
	lat: number,
	ward = "19753",
): GeoJSON.Feature => ({
	type: "Feature",
	properties: { id, name, kind, ward },
	geometry: { type: "Point", coordinates: [lon, lat] },
});

const company = (
	id: string,
	name: string,
	kind: string,
	lon: number,
	lat: number,
): GeoJSON.Feature => ({
	type: "Feature",
	properties: { id, name, kind, ward: "19753", sample: true },
	geometry: { type: "Point", coordinates: [lon, lat] },
});

const line = (id: string, coordinates: Position[]): GeoJSON.Feature => ({
	type: "Feature",
	properties: { id, name: "", kind: "residential", alley: false },
	geometry: { type: "LineString", coordinates },
});

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

const square = (
	west: number,
	south: number,
	east: number,
	north: number,
): Coordinates[] => [
	{ lon: west, lat: south },
	{ lon: east, lat: south },
	{ lon: east, lat: north },
	{ lon: west, lat: north },
];

const ring = (
	west: number,
	south: number,
	east: number,
	north: number,
): Position[] => [
	[west, south],
	[east, south],
	[east, north],
	[west, north],
	[west, south],
];

const cityFeature = (
	outer: Position[],
	holes: Position[][] = [],
): GeoJSON.Feature => ({
	type: "Feature",
	properties: { id: "46", name: "Thành phố Huế" },
	geometry: { type: "Polygon", coordinates: [outer, ...holes] },
});

/** Mean Earth radius in metres: one degree of latitude is this many kilometres. */
const kmPerDegree = (6371 * Math.PI) / 180;
const center: Coordinates = { lon: 107.58, lat: 16.46 };
const northOf = (km: number, at: Coordinates = center): Coordinates => ({
	lon: at.lon,
	lat: at.lat + km / kmPerDegree,
});

/* ---------------------------------------------------- polygon validation */

describe("validatePolygon", () => {
	test("accepts a simple triangle and a drawn square", () => {
		expect(validatePolygon(square(107.57, 16.45, 107.59, 16.47))).toEqual({
			valid: true,
		});
		expect(
			validatePolygon([
				center,
				{ lon: 107.59, lat: 16.46 },
				{ lon: 107.58, lat: 16.47 },
			]),
		).toEqual({ valid: true });
	});

	test("rejects fewer than three distinct points", () => {
		expect(validatePolygon([])).toEqual({
			valid: false,
			problem: "too-few-points",
		});
		expect(validatePolygon([center, northOf(1)])).toEqual({
			valid: false,
			problem: "too-few-points",
		});
		// A repeated closing point still describes one ring, not four points.
		expect(
			validatePolygon([center, northOf(1), center, northOf(1), center]),
		).toEqual({ valid: false, problem: "duplicate-points" });
	});

	test("rejects collinear points and a ring that folds over itself", () => {
		expect(
			validatePolygon([
				{ lon: 107.5, lat: 16.46 },
				{ lon: 107.6, lat: 16.46 },
				{ lon: 107.7, lat: 16.46 },
			]),
		).toEqual({ valid: false, problem: "zero-area" });
		expect(
			validatePolygon([
				{ lon: 107.5, lat: 16.45 },
				{ lon: 107.6, lat: 16.47 },
				{ lon: 107.6, lat: 16.45 },
				{ lon: 107.5, lat: 16.47 },
			]),
		).toEqual({ valid: false, problem: "self-intersection" });
	});

	test("refuses a ring longer than the bounded vertex limit", () => {
		const many: Coordinates[] = Array.from(
			{ length: maxPolygonPoints + 1 },
			(_, index) => ({
				lon: 107.5 + Math.cos((index / 400) * Math.PI * 2) * 0.01,
				lat: 16.46 + Math.sin((index / 400) * Math.PI * 2) * 0.01,
			}),
		);
		expect(validatePolygon(many)).toEqual({
			valid: false,
			problem: "too-many-points",
		});
	});
});

/* --------------------------------------------------------- point in shape */

describe("point tests", () => {
	test("ray casting treats a point on an edge as inside", () => {
		const ring = square(107.5, 16.4, 107.6, 16.5);
		expect(pointInRing({ lon: 107.55, lat: 16.45 }, ring)).toBe(true);
		expect(pointInRing({ lon: 107.5, lat: 16.45 }, ring)).toBe(true);
		expect(pointInRing({ lon: 107.45, lat: 16.45 }, ring)).toBe(false);
	});

	test("a concavity does not swallow the notch", () => {
		// An L: the missing block is the north-east corner.
		const ell: Coordinates[] = [
			{ lon: 107.5, lat: 16.4 },
			{ lon: 107.6, lat: 16.4 },
			{ lon: 107.6, lat: 16.45 },
			{ lon: 107.55, lat: 16.45 },
			{ lon: 107.55, lat: 16.5 },
			{ lon: 107.5, lat: 16.5 },
		];
		expect(pointInRing({ lon: 107.57, lat: 16.47 }, ell)).toBe(false);
		expect(pointInRing({ lon: 107.52, lat: 16.47 }, ell)).toBe(true);
	});

	test("a hole excludes points inside it", () => {
		const outer = square(107.5, 16.4, 107.6, 16.5);
		const hole = square(107.54, 16.44, 107.56, 16.46);
		expect(pointInPolygon({ lon: 107.55, lat: 16.45 }, outer, [hole])).toBe(
			false,
		);
		expect(pointInPolygon({ lon: 107.52, lat: 16.45 }, outer, [hole])).toBe(
			true,
		);
	});

	test("the circle boundary is inclusive, so a boundary point counts once", () => {
		const [circle] = surveyCircles([center], 1);
		expect(circle).toBeDefined();
		expect(pointInShape(circle, northOf(0.999))).toBe(true);
		expect(pointInShape(circle, northOf(1.001))).toBe(false);
		// Exactly on the edge: distanceKm rounds, the rule still keeps it inside.
		expect(pointInShape(circle, northOf(1))).toBe(true);
		// Two overlapping shapes both report a shared point, and the analysis
		// still lists and counts it once.
		const left = surveyCircles([{ lon: 107.58, lat: 16.46 }], 1)[0];
		expect(pointInShape(left, northOf(1, { lon: 107.58, lat: 16.46 }))).toBe(
			true,
		);
	});

	test("surveyCircles keeps two centres and refuses an impossible radius", () => {
		const centers = [center, northOf(2), northOf(4)];
		expect(surveyCircles(centers, 1)).toHaveLength(2);
		expect(surveyCircles(centers, 1)[1].index).toBe(1);
		expect(surveyCircles(centers, 0)).toHaveLength(0);
		expect(surveyCircles(centers, Number.NaN)).toHaveLength(0);
		expect(surveyCircles(centers, 51)).toHaveLength(0);
		expect(surveyCircles(centers, 1)[0].areaKm2).toBeCloseTo(Math.PI, 6);
	});
});

/* ------------------------------------------------------- road clipping */

describe("clipped road length", () => {
	const segment: [Position, Position] = [
		[center.lon, center.lat],
		[center.lon, center.lat + 0.01],
	];
	/** 0.01° of latitude, the segment's own great-circle length. */
	const fullKm = distanceKm(center, {
		lon: center.lon,
		lat: center.lat + 0.01,
	});

	test("a segment wholly inside keeps its geodesic length", () => {
		const km = segmentKmInCircle(segment[0], segment[1], center, 5);
		expect(km).toBeCloseTo(fullKm, 6);
	});

	test("a segment leaving the circle keeps only the inside part", () => {
		const km = segmentKmInCircle(segment[0], segment[1], center, 1);
		expect(km).toBeGreaterThan(0.99);
		expect(km).toBeLessThan(1.01);
		expect(km).toBeLessThan(fullKm);
	});

	test("a segment beyond the radius measures zero, not the whole segment", () => {
		const far: [Position, Position] = [
			[center.lon, center.lat + 0.02],
			[center.lon, center.lat + 0.04],
		];
		expect(segmentKmInCircle(far[0], far[1], center, 1)).toBe(0);
	});

	test("a ring clips a segment at its edges and skips a concavity", () => {
		// The square spans 16.45–16.47 while the segment runs 16.44–16.48, so
		// exactly the middle half of its geodesic length is inside.
		const box = square(107.57, 16.45, 107.59, 16.47);
		const km = segmentKmInRing([center.lon, 16.44], [center.lon, 16.48], box);
		const insideKm = distanceKm(
			{ lon: center.lon, lat: 16.45 },
			{ lon: center.lon, lat: 16.47 },
		);
		const wholeKm = distanceKm(
			{ lon: center.lon, lat: 16.44 },
			{ lon: center.lon, lat: 16.48 },
		);
		expect(km).toBeCloseTo(insideKm, 3);
		expect(km).toBeLessThan(wholeKm);
		// The notch of an L is outside the ring even though a box would hold it.
		const ell: Coordinates[] = [
			{ lon: 107.5, lat: 16.4 },
			{ lon: 107.6, lat: 16.4 },
			{ lon: 107.6, lat: 16.45 },
			{ lon: 107.55, lat: 16.45 },
			{ lon: 107.55, lat: 16.5 },
			{ lon: 107.5, lat: 16.5 },
		];
		const body = segmentKmInRing([107.52, 16.42], [107.52, 16.48], ell);
		const notch = segmentKmInRing([107.57, 16.42], [107.57, 16.48], ell);
		expect(body).toBeCloseTo(
			distanceKm({ lon: 107.52, lat: 16.42 }, { lon: 107.52, lat: 16.48 }),
			3,
		);
		// Only the 16.45–16.48 band of that column is inside the L.
		expect(notch).toBeCloseTo(
			distanceKm({ lon: 107.57, lat: 16.45 }, { lon: 107.57, lat: 16.48 }),
			3,
		);
	});
});

/* ------------------------------------------------------------- analysis */

describe("surveyAnalysis", () => {
	const pois = collection([
		point("node/1", "Cà phê Một", "cafe", 107.58, 16.4605),
		point("node/2", "Nhà hàng Hai", "restaurant", 107.581, 16.461),
		point("node/3", "Khách sạn Ba", "hotel", 107.582, 16.462),
		point("node/4", "Trường Bốn", "school", 107.583, 16.463),
		// Far away, outside a 1 km radius.
		point("node/5", "Xa", "cafe", 107.7, 16.6),
	]);
	const companies = collection([
		company("node/10", "Công ty A", "trade", 107.5795, 16.4605),
		company("node/11", "Công ty B", "works", 107.7, 16.6),
	]);
	const data: Data = { pois, companies };

	test("groups points by group and counts companies separately", () => {
		const result = surveyAnalysis(data, {
			centers: [center],
			polygon: [],
			radiusKm: 1,
		});
		expect(result.shapes).toHaveLength(1);
		const shape = result.shapes[0];
		expect(shape.poiTotal).toBe(4);
		expect(shape.poiGroups).toEqual([
			{ id: "food", count: 2 },
			{ id: "education", count: 1 },
			{ id: "lodging", count: 1 },
		]);
		expect(shape.companyTotal).toBe(1);
		expect(shape.companyGroups).toEqual([{ id: "shopping", count: 1 }]);
		expect(result.union).toEqual({ points: 5, pois: 4, companies: 1 });
	});

	test("never reports a population figure for the shape", () => {
		const result = surveyAnalysis(data, {
			centers: [center],
			polygon: [],
			radiusKm: 1,
		});
		const text = JSON.stringify(result);
		expect(text).not.toContain("population");
		expect(Object.keys(result.shapes[0])).not.toContain("population");
	});

	test("counts a shared point once across two overlapping circles", () => {
		const result = surveyAnalysis(data, {
			centers: [center, { lon: 107.5805, lat: 16.4605 }],
			polygon: [],
			radiusKm: 1,
		});
		expect(result.shapes).toHaveLength(2);
		const summed = result.shapes.reduce((total, s) => total + s.poiTotal, 0);
		expect(summed).toBeGreaterThan(result.union.pois);
		expect(result.rows).toHaveLength(result.union.points);
		expect(
			result.rows.filter((row) => row.shapes.length > 1).length,
		).toBeGreaterThan(0);
		const ids = result.rows.map((row) => `${row.dataset}/${row.id}`);
		expect(new Set(ids).size).toBe(ids.length);
	});

	test("measures only the clipped road length inside the circle", () => {
		const roads = collection([
			// A radial segment through the centre: exactly 2 × radius is inside.
			line("way/1", [
				[107.58, 16.4],
				[107.58, 16.52],
			]),
			line("way/2", [
				[107.7, 16.6],
				[107.7, 16.62],
			]),
		]);
		const result = surveyAnalysis(
			{ ...data, roads },
			{
				centers: [center],
				polygon: [],
				radiusKm: 1,
			},
		);
		const km = result.shapes[0].roadKm;
		// 13.3 km of road crosses the circle; only 2 km of it is inside.
		expect(km).toBeCloseTo(2, 6);
		expect(km).toBeLessThan(
			distanceKm({ lon: 107.58, lat: 16.4 }, { lon: 107.58, lat: 16.52 }),
		);
		expect(result.shapes[0].roadSegments).toBe(1);
	});

	test("measures the drawn area and refuses an invalid one", () => {
		const drawn = surveyAnalysis(data, {
			centers: [],
			polygon: square(107.575, 16.455, 107.585, 16.465),
			radiusKm: 1,
		});
		expect(drawn.polygon).toEqual({ valid: true });
		expect(drawn.shapes).toHaveLength(1);
		expect(drawn.shapes[0].shape.kind).toBe("polygon");
		expect(drawn.shapes[0].poiTotal).toBe(4);

		const bad = surveyAnalysis(data, {
			centers: [],
			polygon: [center, northOf(1)],
			radiusKm: 1,
		});
		expect(bad.polygon).toEqual({ valid: false, problem: "too-few-points" });
		expect(bad.shapes).toHaveLength(0);
		expect(bad.rows).toHaveLength(0);
	});

	test("stops at the segment budget and says the length is partial", () => {
		const roads = collection([
			line("way/1", [
				[107.579, 16.45],
				[107.58, 16.46],
				[107.581, 16.47],
			]),
		]);
		const result = surveyAnalysis(
			{ ...data, roads },
			{ centers: [center], polygon: [], radiusKm: 2 },
			{ budget: 1 },
		);
		expect(result.truncated).toBe(true);
	});

	test("a result keyed to older inputs is not current", () => {
		const input = { centers: [center], polygon: [], radiusKm: 1 };
		const result = surveyAnalysis(data, input);
		expect(isCurrentResult(result, input)).toBe(true);
		expect(isCurrentResult(result, { ...input, radiusKm: 2 })).toBe(false);
		expect(surveyKey(input)).not.toBe(
			surveyKey({ ...input, centers: [northOf(1)] }),
		);
	});
});

/* --------------------------------------------------------- city border */

describe("border warnings", () => {
	const city = collection([cityFeature(ring(107.5, 16.4, 107.8, 16.6))]);
	const holed = collection([
		cityFeature(ring(107.5, 16.4, 107.8, 16.6), [
			ring(107.57, 16.455, 107.59, 16.465),
		]),
	]);

	test("reads the outline, including a polygon hole", () => {
		expect(cityPolygons({ city })).toHaveLength(1);
		expect(cityPolygons({ city: holed })[0].holes).toHaveLength(1);
		expect(cityPolygons({})).toHaveLength(0);
	});

	test("stays silent for a shape inside the city", () => {
		const shapes = surveyCircles([center], 1);
		expect(borderWarnings({ city }, shapes)).toEqual([]);
	});

	test("warns when a circle crosses the city outline", () => {
		const shapes = surveyCircles([{ lon: 107.5, lat: 16.5 }], 2);
		const [warning] = borderWarnings({ city }, shapes);
		expect(warning.level).toBe("crossing");
		expect(warning.outside).toBeGreaterThan(0);
		expect(warning.outside).toBeLessThan(warning.samples);
	});

	test("warns when a circle lies outside the city", () => {
		const shapes = surveyCircles([{ lon: 108.2, lat: 16.5 }], 1);
		expect(borderWarnings({ city }, shapes)[0].level).toBe("outside");
	});

	test("warns when a circle sits in a hole of the city polygon", () => {
		const shapes = surveyCircles([{ lon: 107.58, lat: 16.46 }], 0.2);
		expect(borderWarnings({ city: holed }, shapes)[0].level).toBe(
			"in-city-hole",
		);
	});
});

/* ------------------------------------------------------------ pagination */

describe("paginate", () => {
	const items = Array.from({ length: 25 }, (_, index) => index + 1);

	test("clamps the page and reports its window", () => {
		expect(paginate(items, 3, 10)).toEqual({
			items: [21, 22, 23, 24, 25],
			page: 3,
			pages: 3,
			total: 25,
			from: 21,
			to: 25,
		});
		expect(paginate(items, 0, 10).page).toBe(1);
		expect(paginate(items, 99, 10).page).toBe(3);
		expect(paginate([], 4)).toEqual({
			items: [],
			page: 1,
			pages: 1,
			total: 0,
			from: 0,
			to: 0,
		});
	});

	test("group totals order by count and drop empty groups", () => {
		const rows = surveyAnalysis(
			{
				pois: collection([
					point("node/1", "A", "cafe", 107.58, 16.4605),
					point("node/2", "B", "cafe", 107.5801, 16.4605),
					point("node/3", "C", "school", 107.5802, 16.4605),
				]),
			},
			{ centers: [center], polygon: [], radiusKm: 1 },
		).rows;
		expect(groupTotals(rows)).toEqual([
			{ id: "food", count: 2 },
			{ id: "education", count: 1 },
		]);
	});
});

/* ------------------------------------------------------- real snapshot */

const snapshot: Data = Object.fromEntries(
	(["city", "wards", "roads", "pois", "companies"] as const).map((key) => [
		key,
		JSON.parse(
			readFileSync(
				new URL(`../../public/hue/${key}.geojson`, import.meta.url),
				"utf8",
			),
		),
	]),
);

describe("two real café centres at 1 km on the 03/12/2026 snapshot", () => {
	// Both are published POIs: HUEin (node/12629750054) and Che An ngon
	// (node/14058844267), about 1.08 km apart in ward 19753.
	const huein = { lon: 107.5643217, lat: 16.4765385 };
	const cheAn = { lon: 107.5689928, lat: 16.4669628 };

	test("reports per-shape samples and clips road length below the whole layer", () => {
		const result = surveyAnalysis(snapshot, {
			centers: [huein, cheAn],
			polygon: [],
			radiusKm: 1,
		});
		expect(result.shapes).toHaveLength(2);
		for (const shape of result.shapes) {
			expect(shape.poiTotal).toBeGreaterThan(0);
			expect(shape.roadKm).toBeGreaterThan(0);
			expect(shape.roadSegments).toBeGreaterThan(0);
		}
		const wholeLayerKm = (snapshot.roads?.features ?? []).reduce(
			(total, feature) => total + roadLengthMeters(feature) / 1000,
			0,
		);
		for (const shape of result.shapes)
			expect(shape.roadKm).toBeLessThan(wholeLayerKm);
		// The circles overlap, so the union is smaller than the per-shape sum.
		const summed = result.shapes.reduce((total, s) => total + s.poiTotal, 0);
		expect(result.union.pois).toBeLessThan(summed);
		expect(result.union.points).toBe(result.rows.length);
		expect(result.borders).toEqual([]);
	}, 20_000);
});

/* ----------------------------------------------------------- component */

const Provider = LocaleProvider as unknown as (props: {
	locale: "vi" | "en";
}) => ReactElement;

function render(
	locale: "vi" | "en",
	props: Partial<Parameters<typeof SurveyAnalysis>[0]> = {},
): string {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale },
			createElement(SurveyAnalysis, {
				data: {
					pois: collection([
						point("node/1", "Cà phê Một", "cafe", 107.58, 16.4605),
					]),
				},
				centers: [center],
				polygon: [],
				radiusKm: 1,
				onCenters: () => undefined,
				onPolygon: () => undefined,
				onRadius: () => undefined,
				selection: null,
				onSelect: () => undefined,
				...props,
			}),
		),
	);
}

describe("SurveyAnalysis", () => {
	test("an empty drawing is not an invalid polygon", () => {
		expect(render("en")).not.toContain('role="alert"');
		expect(render("en", { polygon: [center] })).toContain('role="alert"');
	});
	test("missing layers do not report measured zero inside the circle", () => {
		const html = render("en", { data: {} });
		expect(html).toContain("Data unavailable");
		expect(html).not.toContain("<dd>0</dd>");
		expect(html).not.toContain("0.00 km");
	});
	test("renders Vietnamese labels, presets and the clipped-length unit", () => {
		const html = render("vi", {
			data: {
				pois: collection([
					point("node/1", "Cà phê Một", "cafe", 107.58, 16.4605),
				]),
				roads: collection([]),
			},
		});
		expect(html).toContain("Bán kính và vùng khảo sát");
		expect(html).toContain("Tâm A");
		expect(html).toContain("Chiều dài đường đã cắt");
		expect(html).toContain("đoạn");
		expect(html).toContain("POI theo nhóm");
		expect(html).toContain("Dân số chỉ công bố theo phường, xã");
		// One pressed preset and five unpressed.
		expect(html.match(/aria-pressed="true"/g) ?? []).toHaveLength(1);
		expect(html.match(/aria-pressed="false"/g) ?? []).toHaveLength(5);
		expect(html).toContain("250 m");
		expect(html).toContain("5 km");
	});

	test("renders English labels without Vietnamese copy", () => {
		const html = render("en");
		expect(html).toContain("Radius and survey area");
		expect(html).toContain("Clipped road length");
		expect(html).toContain("Population is published per ward only");
		expect(html).not.toContain("Bán kính và vùng khảo sát");
	});

	test("paginates an accessible list and starts on page 1", () => {
		const many: GeoJSON.Feature[] = Array.from({ length: 12 }, (_, index) =>
			point(
				`node/${index + 1}`,
				`Điểm ${index + 1}`,
				"cafe",
				107.58 + index * 0.0001,
				16.4605,
			),
		);
		const html = render("vi", { data: { pois: collection(many) } });
		expect(html).toContain("Danh sách điểm trong vùng");
		expect(html).toContain("Trang 1/2");
		expect(html).toContain("Đang xem 1–10 trên 12 điểm.");
		expect(html.match(/hue-survey-list-name/g) ?? []).toHaveLength(10);
	});

	test("shows the reason a drawn area was refused", () => {
		const html = render("vi", {
			polygon: [center, northOf(1)],
		});
		expect(html).toContain("Vùng cần ít nhất ba điểm khác nhau.");
	});

	test("warns that a radius leaves the city outline", () => {
		const html = render("vi", {
			data: { city: collection([cityFeature(ring(107.5, 16.4, 107.8, 16.6))]) },
			centers: [{ lon: 107.5, lat: 16.5 }],
			radiusKm: 5,
		});
		expect(html).toContain("Cảnh báo ranh giới");
		expect(html).toContain("Vùng vượt ranh giới thành phố");
	});

	test("keeps the current selection as the next centre", () => {
		const html = render("vi", {
			centers: [],
			selection: {
				dataset: "pois",
				feature: point("node/9", "Cà phê Chín", "cafe", 107.58, 16.46),
			},
		});
		expect(html).toContain("Dùng điểm đang chọn");
		expect(html).toContain(
			'<button type="button">Dùng điểm đang chọn</button>',
		);
	});
});
