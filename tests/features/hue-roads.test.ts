import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Data } from "../../src/features/hue/model";
import {
	alleyArea,
	clippedLengthMeters,
	crossingRoads,
	filterRoads,
	groupRoutes,
	initialRoads,
	nearbyPoints,
	nearbyRadii,
	onewayLabel,
	type RoadFilters,
	requiredZoom,
	roadKindCounts,
	roadKindLabel,
	roadLengthMeters,
	roadProperties,
	routeOf,
	surfaceLabel,
} from "../../src/features/hue/roads";

const dir = join(import.meta.dir, "../../public/hue");

type Properties = Record<string, unknown>;

function line(
	id: string,
	name: string,
	kind: string,
	coordinates: number[][],
	extra: Properties = {},
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: { type: "LineString", coordinates },
		properties: { id, name, kind, alley: false, wardMeters: {}, ...extra },
	};
}

function point(
	id: string,
	name: string,
	kind: string,
	coordinates: [number, number],
	ward: string,
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: { type: "Point", coordinates },
		properties: { id, name, kind, ward },
	};
}

function ward(code: string, name: string): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: {
			type: "Polygon",
			coordinates: [
				[
					[107.5, 16.4],
					[107.6, 16.4],
					[107.6, 16.5],
					[107.5, 16.5],
					[107.5, 16.4],
				],
			],
		},
		properties: { id: code, code, name },
	};
}

function allWards(count: number): GeoJSON.Feature[] {
	return Array.from({ length: count }, (_, index) =>
		ward(String(10001 + index), `Phường ${10001 + index}`),
	);
}

function collection(features: GeoJSON.Feature[]): GeoJSON.FeatureCollection {
	return { type: "FeatureCollection", features };
}

const filters = (patch: Partial<RoadFilters> = {}): RoadFilters => ({
	...initialRoads,
	...patch,
});

// Same road: two connected segments plus one segment of the same name far away.
const merged = line(
	"way/1",
	"Đường Lê Lợi",
	"secondary",
	[
		[107.58, 16.46],
		[107.581, 16.46],
	],
	{ wardMeters: { "10001": 106.8 } },
);
const connected = line(
	"way/2",
	"Đường Lê Lợi",
	"secondary",
	[
		[107.581, 16.46],
		[107.582, 16.46],
	],
	{ wardMeters: { "10002": 106.8 } },
);
const elsewhere = line(
	"way/3",
	"Đường Lê Lợi",
	"secondary",
	[
		[107.6, 16.5],
		[107.601, 16.5],
	],
	{ wardMeters: { "10003": 106.7 } },
);
const crossing = line(
	"way/4",
	"Đường Trần Hưng Đạo",
	"tertiary",
	[
		[107.5805, 16.459],
		[107.5805, 16.461],
	],
	{ wardMeters: { "10001": 222.4 } },
);
const touching = line(
	"way/5",
	"Đường Hùng Vương",
	"primary",
	[
		[107.581, 16.46],
		[107.581, 16.461],
	],
	{ wardMeters: { "10001": 111.2 } },
);
const parallel = line(
	"way/6",
	"Đường Hai Bà Trưng",
	"tertiary",
	[
		[107.58, 16.462],
		[107.581, 16.462],
	],
	{ wardMeters: { "10001": 108.3 } },
);
const alley = line(
	"way/7",
	"Kiệt 27 Lê Lợi",
	"service",
	[
		[107.5805, 16.46],
		[107.5815, 16.46],
	],
	{ alley: true, wardMeters: { "10001": 106.9 } },
);
const unnamed = line("way/8", "", "residential", [
	[107.5802, 16.4601],
	[107.5808, 16.4601],
]);

const data: Data = {
	wards: collection(allWards(4)),
	roads: collection([
		merged,
		connected,
		elsewhere,
		crossing,
		touching,
		parallel,
		alley,
		unnamed,
	]),
	pois: collection([
		// 0.0001° north of the merged segment: about 11 m.
		point("node/1", "Quán Cà Phê", "cafe", [107.5802, 16.4601], "10001"),
		// 0.002° north: about 222 m.
		point("node/2", "Trường Học", "school", [107.5802, 16.4621], "10001"),
	]),
	companies: collection([
		point("node/3", "Công Ty Tôn", "trade", [107.5802, 16.4603], "10001"),
	]),
};

describe("road properties and lengths", () => {
	test("reuses validated tags only for the same published feature", () => {
		const road = line("way/9", "Đường A", "primary", [
			[107, 16],
			[107, 17],
		]);
		expect(roadProperties(road)).toBe(roadProperties(road));
		expect(roadProperties({ ...road, properties: { name: "B" } }).name).toBe(
			"B",
		);
	});
	test("reads tags and keeps ward lengths as metres", () => {
		const props = roadProperties(
			line(
				"way/9",
				"Đường A",
				"primary",
				[
					[107.58, 16.46],
					[107.581, 16.46],
				],
				{
					lanes: "2",
					oneway: "yes",
					surface: "asphalt",
					wardMeters: { "10001": 12.5 },
				},
			),
		);
		expect(props.lanes).toBe("2");
		expect(props.oneway).toBe("yes");
		expect(props.surface).toBe("asphalt");
		expect(props.wardMeters).toEqual({ "10001": 12.5 });
	});

	test("missing or malformed tags fall back to empty values", () => {
		const props = roadProperties({
			type: "Feature",
			geometry: { type: "Point", coordinates: [107.58, 16.46] },
			properties: { id: 7, wards: { "10001": "999" } },
		});
		expect(props).toEqual({
			id: "",
			name: "",
			kind: "",
			alley: false,
			lanes: "",
			oneway: "",
			surface: "",
			wardMeters: {},
		});
	});

	test("measures great-circle metres, not degrees", () => {
		const metres = roadLengthMeters(merged);
		// 0.001° of longitude at 16.46°N is about 106.8 m, not 0.001 "units".
		expect(metres).toBeGreaterThan(106);
		expect(metres).toBeLessThan(108);
	});

	test("prefers clipped ward metres over the raw geometry", () => {
		expect(clippedLengthMeters(merged)).toBeCloseTo(106.8, 5);
		expect(clippedLengthMeters(unnamed)).toBeGreaterThan(60);
		expect(clippedLengthMeters(unnamed)).toBeLessThan(70);
	});
});

describe("filterRoads", () => {
	test("keeps every segment when no ward list is given", () => {
		expect(filterRoads(data, initialRoads, []).features).toHaveLength(8);
		expect(initialRoads).toEqual({ kind: "", query: "", ward: "" });
	});

	test("treats all published wards as no restriction", () => {
		const codes = allWards(4).map((feature) =>
			String(feature.properties?.code),
		);
		expect(filterRoads(data, initialRoads, codes).features).toHaveLength(8);
	});

	test("restricts to the selected wards through wardMeters", () => {
		const result = filterRoads(data, initialRoads, ["10003"]);
		expect(result.type).toBe("FeatureCollection");
		expect(result.features.map((feature) => feature.properties?.id)).toEqual([
			"way/3",
		]);
	});

	test("matches OSM kind, accent-insensitive name and ward together", () => {
		expect(
			filterRoads(data, filters({ kind: "secondary" }), []).features,
		).toHaveLength(3);
		expect(
			filterRoads(data, filters({ query: "le loi" }), []).features,
		).toHaveLength(4); // three Lê Lợi segments plus "Kiệt 27 Lê Lợi"
		expect(
			filterRoads(data, filters({ query: "KIET 27" }), []).features,
		).toHaveLength(1);
		expect(
			filterRoads(data, filters({ ward: "10002" }), []).features.map(
				(feature) => feature.properties?.id,
			),
		).toEqual(["way/2"]);
		expect(
			filterRoads(data, filters({ kind: "secondary", ward: "10001" }), [
				"10001",
				"10002",
			]).features.map((feature) => feature.properties?.id),
		).toEqual(["way/1"]);
	});

	test("a name query never matches an unnamed segment", () => {
		expect(
			filterRoads(data, filters({ query: "zzz" }), []).features,
		).toHaveLength(0);
		expect(
			filterRoads(data, filters({ query: "duong le loi" }), []).features.map(
				(feature) => feature.properties?.id,
			),
		).toEqual(["way/1", "way/2", "way/3"]);
		expect(
			filterRoads(data, initialRoads, []).features.at(-1)?.properties?.id,
		).toBe("way/8");
	});

	test("a road without ward metres drops out of a ward restriction", () => {
		const result = filterRoads(data, initialRoads, ["10001"]);
		expect(
			result.features.some((feature) => feature.properties?.id === "way/8"),
		).toBe(false);
		expect(result.features).toHaveLength(5);
	});

	test("counts kinds from the given roads only", () => {
		const counts = roadKindCounts(data);
		expect(counts[0]).toEqual({ kind: "secondary", segments: 3 });
		expect(counts.reduce((total, entry) => total + entry.segments, 0)).toBe(8);
		expect(roadKindCounts({ ...data, roads: undefined })).toEqual([]);
	});
});

describe("connected routes", () => {
	test("merges connected same-name segments and keeps far ones apart", () => {
		const routes = groupRoutes(data);
		const leLoi = routes.filter((route) => route.name === "Đường Lê Lợi");
		expect(leLoi).toHaveLength(2);
		const long = leLoi.find((route) => route.segments.length === 2);
		expect(long?.segments.map((feature) => feature.properties?.id)).toEqual([
			"way/1",
			"way/2",
		]);
		expect(long?.wards).toEqual(["10001", "10002"]);
		expect(long?.lengthMeters).toBeGreaterThan(210);
		expect(long?.lengthMeters).toBeLessThan(225);
	});

	test("skips unnamed segments and orders routes by name", () => {
		const routes = groupRoutes(data);
		expect(routes.every((route) => route.name !== "")).toBe(true);
		expect(routes.every((route) => route.key.includes(":"))).toBe(true);
		expect(new Set(routes.map((route) => route.key)).size).toBe(routes.length);
		const names = routes.map((route) => route.name);
		expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "vi")));
		expect(groupRoutes({ ...data, roads: undefined })).toEqual([]);
	});

	test("points a route selection at its longest segment", () => {
		const routes = groupRoutes(data);
		const leLoi = routes.find((route) => route.segments.length === 2);
		expect(leLoi?.representative.properties?.id).toBe("way/1");
		expect(routeOf(routes, merged)?.key).toBe(leLoi?.key);
		expect(routeOf(routes, unnamed)).toBeNull();
		expect(routeOf([], merged)).toBeNull();
	});
});

describe("crossings", () => {
	test("finds roads that cross, not those that touch or run parallel", () => {
		const ids = crossingRoads(data, merged).map(
			(feature) => feature.properties?.id,
		);
		expect(ids).toEqual(["way/4"]);
	});

	test("ignores the selected road itself and honours a limit", () => {
		expect(
			crossingRoads(data, merged).some((feature) => feature === merged),
		).toBe(false);
		expect(crossingRoads(data, merged, 0)).toEqual([]);
		const many = crossingRoads(data, alley);
		expect(many.every((feature) => feature !== alley)).toBe(true);
	});
});

describe("nearby points", () => {
	test("measures from the segment, not from a vertex", () => {
		const [nearest] = nearbyPoints(data, merged, 100);
		expect(nearest.dataset).toBe("pois");
		expect(nearest.name).toBe("Quán Cà Phê");
		expect(nearest.meters).toBeGreaterThan(10);
		expect(nearest.meters).toBeLessThan(12);
	});

	test("keeps both datasets, sorts by distance and filters by radius", () => {
		const all = nearbyPoints(data, merged, 500);
		expect(all.map((item) => item.dataset)).toEqual([
			"pois",
			"companies",
			"pois",
		]);
		expect(all.map((item) => item.meters)).toEqual(
			[...all.map((item) => item.meters)].sort((a, b) => a - b),
		);
		const tight = nearbyPoints(data, merged, 100);
		expect(tight).toHaveLength(2);
		expect(tight.some((item) => item.name === "Trường Học")).toBe(false);
		expect(nearbyRadii).toEqual([100, 250, 500]);
		expect(nearbyPoints({ ...data, pois: undefined }, merged, 10)).toEqual([]);
	});
});

describe("alley guidance", () => {
	test("asks for the alley zoom only when alleys are listed", () => {
		expect(requiredZoom(data)).toBe(12);
		expect(
			requiredZoom({
				roads: collection(
					(data.roads?.features ?? []).filter((f) => f.properties?.alley),
				),
			}),
		).toBe(14);
		expect(
			requiredZoom({ ...data, roads: collection([merged, unnamed]) }),
		).toBe(12);
	});

	test("names the ward with the most named alleys and a sample to select", () => {
		const area = alleyArea(data);
		expect(area?.ward).toBe("10001");
		expect(area?.name).toBe("Phường 10001");
		expect(area?.segments).toBe(1);
		expect(area?.sample?.properties?.id).toBe("way/7");
		expect(alleyArea({ ...data, roads: collection([merged]) })).toBeNull();
	});
});

describe("bilingual labels", () => {
	test("translates OSM classes in both content locales", () => {
		expect(roadKindLabel("residential", "vi")).toBe("Đường khu dân cư");
		expect(roadKindLabel("residential", "en")).toBe("Residential street");
		expect(roadKindLabel("footway", "en")).toBe("Footway");
		// An unknown class keeps its raw OSM value in both locales.
		expect(roadKindLabel("escape", "vi")).toBe("escape");
		expect(roadKindLabel("escape", "en")).toBe("escape");
		expect(roadKindLabel("", "vi")).toBe("Chưa rõ loại");
		expect(roadKindLabel("", "en")).toBe("Unknown class");
	});

	test("translates oneway and surface values with a raw fallback", () => {
		expect(onewayLabel("yes", "vi")).toBe("Một chiều");
		expect(onewayLabel("-1", "en")).toBe("One-way (reverse)");
		expect(onewayLabel("no", "vi")).toBe("Hai chiều");
		expect(onewayLabel("sometimes", "en")).toBe("sometimes");
		expect(onewayLabel("", "vi")).toBe("Chưa ghi nhận");
		expect(surfaceLabel("asphalt", "vi")).toBe("Nhựa đường");
		expect(surfaceLabel("unpaved", "en")).toBe("Unpaved");
		expect(surfaceLabel("laterite", "vi")).toBe("laterite");
		expect(surfaceLabel("", "en")).toBe("Not recorded");
	});
});

describe("published roads layer", () => {
	const roads = JSON.parse(
		readFileSync(join(dir, "roads.geojson"), "utf8"),
	) as GeoJSON.FeatureCollection;
	const wards = JSON.parse(
		readFileSync(join(dir, "wards.geojson"), "utf8"),
	) as GeoJSON.FeatureCollection;
	const codes = new Set(
		wards.features.map((feature) => String(feature.properties?.code)),
	);

	test("keeps the published segment and alley counts", () => {
		expect(roads.features).toHaveLength(30444);
		expect(
			roads.features.filter((feature) => feature.properties?.alley),
		).toHaveLength(259);
	});

	test("assigns every segment to published wards in metres", () => {
		let entries = 0;
		for (const feature of roads.features) {
			const props = roadProperties(feature);
			const keys = Object.keys(props.wardMeters);
			expect(keys.length).toBeGreaterThan(0);
			for (const code of keys) {
				expect(codes.has(code)).toBe(true);
				expect(props.wardMeters[code]).toBeGreaterThan(0);
			}
			entries += keys.length;
			// The clipped parts must account for the whole segment.
			expect(
				Math.abs(clippedLengthMeters(feature) - roadLengthMeters(feature)),
			).toBeLessThan(1);
		}
		expect(entries).toBeGreaterThan(roads.features.length);
	});

	test("keeps raw OSM tags as strings when the extract has them", () => {
		const tagged = roads.features.filter(
			(feature) => roadProperties(feature).surface !== "",
		);
		expect(tagged.length).toBeGreaterThan(1000);
		for (const feature of tagged) {
			const props = roadProperties(feature);
			expect(typeof props.surface).toBe("string");
			expect(typeof props.lanes).toBe("string");
			expect(typeof props.oneway).toBe("string");
			if (props.lanes) expect(props.lanes).toMatch(/^[\d;.]+$/);
			if (props.oneway) {
				expect(["yes", "no", "-1", "reversible", "alternating"]).toContain(
					props.oneway,
				);
			}
		}
	});

	test("filters the real layer by ward and keeps ward sums inside it", () => {
		const phuXuan = "19753";
		const result = filterRoads({ wards, roads }, initialRoads, [phuXuan]);
		expect(result.features.length).toBeGreaterThan(100);
		expect(result.features.length).toBeLessThan(roads.features.length);
		for (const feature of result.features) {
			expect(roadProperties(feature).wardMeters[phuXuan]).toBeGreaterThan(0);
		}
	});

	test("groups the real layer into fewer named routes than segments", () => {
		const routes = groupRoutes({ wards, roads });
		expect(groupRoutes({ roads })).toBe(routes);
		expect(routes.length).toBeGreaterThan(1000);
		expect(routes.length).toBeLessThan(3053);
		for (const route of routes) {
			expect(route.name).not.toBe("");
			expect(route.segments.length).toBeGreaterThan(0);
			expect(route.lengthMeters).toBeGreaterThan(0);
		}
	});
});
