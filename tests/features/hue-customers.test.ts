import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { FoodObservation } from "../../src/features/hue/food-survey";
import type { Data } from "../../src/features/hue/model";
import type { Coordinates } from "../../src/features/hue/points";
import {
	coordinatesOf,
	distanceKm,
	pointProperties,
} from "../../src/features/hue/points";
import { Customers } from "../../src/features/hue/studies/Customers";
import {
	allSources,
	centerCensus,
	centerName,
	customerRadii,
	customerReadout,
	customerSourceLabel,
	customersMapData,
	defaultSources,
	gapRowLabel,
	namedCompetitors,
	type SourceToggles,
	scopedSurveySamples,
	serviceGaps,
	sourceBucket,
} from "../../src/features/hue/studies/customers-analysis";
import type { StudyScope } from "../../src/features/hue/studies/study";

/* --------------------------------------------------------------- fixtures */

const A: Coordinates = { lon: 107.56, lat: 16.45 };
const B: Coordinates = { lon: 107.6, lat: 16.47 };
/** Degrees of latitude in a kilometre, close enough for a circle fixture. */
const kmPerLat = 111.195;

function northOf(center: Coordinates, km: number): Coordinates {
	return { lon: center.lon, lat: center.lat + km / kmPerLat };
}

function point(
	id: string,
	name: string,
	kind: string,
	coordinates: Coordinates,
	ward = "19789",
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: {
			type: "Point",
			coordinates: [coordinates.lon, coordinates.lat],
		},
		properties: { id, name, kind, ward },
	};
}

function collection(features: GeoJSON.Feature[]): GeoJSON.FeatureCollection {
	return { type: "FeatureCollection", features };
}

const pois = collection([
	point("cafe-1", "Cà phê Một", "cafe", northOf(A, 0.2)),
	point("cafe-2", "", "cafe", northOf(A, 0.4)),
	point("cafe-3", "Cà phê Xa", "cafe", northOf(A, 2)),
	point("hotel-1", "Khách sạn Một", "hotel", northOf(A, 0.1)),
	point("school-1", "Trường Một", "school", northOf(A, 0.1)),
	point("museum-1", "Bảo tàng Một", "museum", northOf(A, 0.1)),
	point("cafe-b", "Cà phê B", "cafe", northOf(B, 0.2)),
	point("cafe-b2", "Cà phê B hai", "cafe", northOf(B, 0.3)),
	point("hotel-b", "Khách sạn B", "hotel", northOf(B, 0.35)),
]);

const data: Data = {
	pois,
	wards: collection([]),
	city: collection([]),
};

const allOn: SourceToggles = {
	industry: true,
	lodging: true,
	education: true,
	heritage: true,
};

function observation(
	overrides: Partial<FoodObservation> & { placeId: string },
): FoodObservation {
	return {
		id: overrides.id ?? `obs-${overrides.placeId}-${overrides.priceVnd ?? 0}`,
		placeName: "private place name",
		ward: "19789",
		dishId: "bun-bo",
		priceVnd: 45000,
		portion: "vua",
		unit: "to",
		observedOn: "2026-12-10",
		serving: null,
		evidence: { kind: "thuc-dia", note: "menu on the wall" },
		chay: null,
		brand: null,
		note: "",
		...overrides,
	} as FoodObservation;
}

/* ------------------------------------------------------------------ radii */

describe("customer radii", () => {
	test("the four proposed radii are 500 m to 5 km", () => {
		expect(customerRadii).toEqual([0.5, 1, 2, 5]);
	});

	test("only the industry is on by default", () => {
		expect(defaultSources).toEqual({
			industry: true,
			lodging: false,
			education: false,
			heritage: false,
		});
	});
});

/* ----------------------------------------------------------------- counts */

describe("circle counts", () => {
	test("counts every source inside the radius and nothing outside", () => {
		const census = centerCensus(data, "cafe", A, 0.5, allOn);
		expect(census.counts).toEqual({
			industry: 2,
			lodging: 1,
			education: 1,
			heritage: 1,
		});
		expect(census.total).toBe(5);
		// The 2 km café is outside 500 m; the circle area is the documented one.
		expect(census.areaKm2).toBeCloseTo(Math.PI * 0.25, 6);
	});

	test("a toggled-off group is not drawn or counted", () => {
		const census = centerCensus(data, "cafe", A, 0.5, defaultSources);
		expect(census.counts.industry).toBe(2);
		expect(census.total).toBe(2);
	});

	test("each point has one bucket, never two", () => {
		const census = centerCensus(data, "cafe", A, 0.5, allOn);
		const mapFeatures =
			customersMapData(data, "cafe", allOn, [A, B], 0.5).pois?.features ?? [];
		const second = centerCensus(data, "cafe", B, 0.5, allOn);
		// The two fixture circles do not overlap, so the drawn pins are the sum.
		expect(census.total + second.total).toBe(mapFeatures.length);
		for (const feature of mapFeatures) {
			expect(sourceBucket(feature, "cafe", allOn)).not.toBeNull();
		}
		const hotel = mapFeatures.find((f) => f.properties?.id === "hotel-1");
		expect(hotel && sourceBucket(hotel, "cafe", allOn)).toBe("lodging");
	});

	test("unnamed points stay in the total and out of the named count", () => {
		const census = centerCensus(data, "cafe", A, 0.5, allOn);
		expect(census.named).toBe(4);
		expect(census.total).toBe(5);
	});

	test("a sparse competitor set is flagged below the shared minimum", () => {
		expect(centerCensus(data, "cafe", A, 0.5).sparse).toBe(true);
		// 5 km from A reaches every café in the fixture, still below the minimum.
		const wide = centerCensus(data, "cafe", A, 5, defaultSources);
		expect(wide.counts.industry).toBe(5);
		expect(wide.sparse).toBe(true);
		const real = centerCensus(
			{
				pois: collection(
					[...Array(10)].map((_, i) =>
						point(`c${i}`, `C ${i}`, "cafe", northOf(A, 0.01 * i)),
					),
				),
			},
			"cafe",
			A,
			0.5,
		);
		expect(real.counts.industry).toBe(10);
		expect(real.sparse).toBe(false);
	});

	test("two centres keep their own counts at the same radius", () => {
		const [a, b] = [
			centerCensus(data, "cafe", A, 0.5, allOn),
			centerCensus(data, "cafe", B, 0.5, allOn),
		];
		expect(a.counts.industry).toBe(2);
		expect(b.counts.industry).toBe(2);
		expect(b.counts.lodging).toBe(1);
		expect(b.counts.heritage).toBe(0);
	});

	test("a broken radius measures no circle", () => {
		const census = centerCensus(data, "cafe", A, Number.NaN);
		expect(census.total).toBe(0);
		expect(census.areaKm2).toBe(0);
	});
});

/* --------------------------------------------------------------- map data */

describe("map data", () => {
	test("only the enabled sources inside the circles reach the map", () => {
		const filtered = customersMapData(data, "cafe", allOn, [A, B], 0.5);
		expect(filtered.pois?.features).toHaveLength(8);
		expect(filtered.wards).toBe(data.wards);
		expect(filtered.city).toBe(data.city);
	});

	test("a point outside every circle is never drawn", () => {
		const filtered = customersMapData(data, "cafe", defaultSources, [A], 0.5);
		const ids = (filtered.pois?.features ?? []).map((f) => f.properties?.id);
		expect(ids).toEqual(["cafe-1", "cafe-2"]);
	});

	test("with no centre there is no circle, so no point is drawn", () => {
		const filtered = customersMapData(data, "cafe", allOn, [], 0.5);
		expect(filtered.pois?.features).toEqual([]);
	});

	test("with every source off the map draws no point", () => {
		const filtered = customersMapData(
			data,
			"cafe",
			{
				industry: false,
				lodging: false,
				education: false,
				heritage: false,
			},
			[A, B],
			0.5,
		);
		expect(filtered.pois?.features).toEqual([]);
	});

	test("a missing POI layer is handed over unchanged", () => {
		const empty: Data = { wards: collection([]) };
		expect(customersMapData(empty, "cafe", allOn, [A], 0.5)).toBe(empty);
	});
});

/* ----------------------------------------------------------- named points */

describe("named points", () => {
	test("nearest competitors carry a name and stay inside the circle", () => {
		const rows = namedCompetitors(data, "cafe", A, 0.5);
		expect(rows.map((row) => row.id)).toEqual(["cafe-1"]);
		expect(namedCompetitors(data, "cafe", A, 2).map((row) => row.id)).toEqual([
			"cafe-1",
			"cafe-3",
		]);
	});
});

/* ---------------------------------------------------------- service gaps */

describe("service gaps", () => {
	test("the school row is labelled with its narrower OSM rule, not the education group", () => {
		// A university and a kindergarten are education POIs — the count table's
		// `Trường học` column reads the POI group — but the gap row counts the OSM
		// `school` kind alone. The same word over two rules is what the review saw
		// as 13 against 7 at one centre.
		const mixed: Data = {
			pois: collection([
				point("school-1", "Trường Một", "school", northOf(A, 0.1)),
				point("uni-1", "Đại học Một", "university", northOf(A, 0.15)),
				point("kinder-1", "Mẫu giáo Một", "kindergarten", northOf(A, 0.2)),
			]),
		};
		expect(centerCensus(mixed, "cafe", A, 0.5, allOn).counts.education).toBe(3);
		expect(
			serviceGaps(mixed, [A], 0.5).find((row) => row.industry === "school")
				?.counts,
		).toEqual([1]);
		// So only the gap row states its rule; every unambiguous row keeps the
		// shared industry label, so both tables still read the same elsewhere.
		expect(gapRowLabel("school", "vi")).toBe("Trường học (mã OSM)");
		expect(gapRowLabel("school", "en")).toBe("Schools (OSM kind)");
		expect(gapRowLabel("cafe", "vi")).toBe("Quán cà phê");
		expect(gapRowLabel("cafe", "en")).toBe("Cafés");
	});

	test("a zero is a recorded zero and a missing layer is not", () => {
		const rows = serviceGaps(data, [A, B], 0.5);
		const cafe = rows.find((row) => row.industry === "cafe");
		expect(cafe?.counts).toEqual([2, 2]);
		const school = rows.find((row) => row.industry === "school");
		expect(school?.counts).toEqual([1, 0]);
		expect(school?.status).toEqual(["known", "zero"]);

		const missing = serviceGaps({ wards: collection([]) }, [A], 0.5);
		expect(missing.every((row) => row.status[0] === "missing")).toBe(true);
		expect(missing.every((row) => row.counts[0] === null)).toBe(true);
	});
});

/* --------------------------------------------------------------- readout */

describe("hypotheses and questions", () => {
	const censuses = [
		centerCensus(data, "cafe", A, 0.5, allOn),
		centerCensus(data, "cafe", B, 0.5, allOn),
	];

	test("both circles are compared with their own counts", () => {
		const vi = customerReadout({
			locale: "vi",
			industry: "cafe",
			radiusKm: 0.5,
			censuses,
			toggles: allOn,
		});
		const en = customerReadout({
			locale: "en",
			industry: "cafe",
			radiusKm: 0.5,
			censuses,
			toggles: allOn,
		});
		expect(vi.hypotheses.join(" ")).toContain("A");
		expect(vi.hypotheses.join(" ")).toContain("2");
		expect(en.hypotheses.length).toBeGreaterThan(0);
		expect(en.hypotheses).not.toEqual(vi.hypotheses);
	});

	test("a zero proxy is called a data gap, not missing demand", () => {
		const vi = customerReadout({
			locale: "vi",
			industry: "cafe",
			radiusKm: 0.5,
			censuses,
			toggles: allOn,
		});
		const text = vi.hypotheses.join(" ");
		// Centre B records no heritage point inside this circle.
		expect(text).toContain("khoảng trống dữ liệu");
		expect(text).toContain("tâm B");
	});

	test("nothing claims footfall, visitors per day or revenue", () => {
		for (const locale of ["vi", "en"] as const) {
			const readout = customerReadout({
				locale,
				industry: "cafe",
				radiusKm: 0.5,
				censuses,
				toggles: allOn,
			});
			const text = [...readout.hypotheses, ...readout.questions]
				.join(" ")
				.toLowerCase();
			expect(text).not.toMatch(
				/footfall|visitors? per day|lượt khách\/ngày|doanh thu dự báo/,
			);
		}
	});

	test("no centre means no hypothesis to test", () => {
		const readout = customerReadout({
			locale: "vi",
			industry: "cafe",
			radiusKm: 0.5,
			censuses: [],
			toggles: allOn,
		});
		expect(readout.hypotheses).toEqual([]);
		expect(readout.questions.length).toBeGreaterThan(0);
	});

	test("centres are named A and B", () => {
		expect(centerName(0)).toBe("A");
		expect(centerName(1)).toBe("B");
		expect(centerName(2)).toBe("C");
	});
});

/* --------------------------------------------------------- survey samples */

describe("scoped survey samples", () => {
	const enough = [
		observation({ placeId: "cafe-1" }),
		observation({ placeId: "cafe-1" }),
		observation({ placeId: "cafe-1" }),
		observation({ placeId: "cafe-1" }),
		observation({ placeId: "cafe-1" }),
	];

	test("no consent means no aggregate", () => {
		const result = scopedSurveySamples({
			observations: enough,
			consent: false,
			data,
			wards: [],
			centers: [A],
			radiusKm: 0.5,
		});
		expect(result.status).toBe("consent");
		expect(result.rows).toEqual([]);
	});

	test("a scope is required: no ward and no centre means no aggregate", () => {
		const result = scopedSurveySamples({
			observations: enough,
			consent: true,
			data,
			wards: [],
			centers: [],
			radiusKm: 0.5,
		});
		expect(result.status).toBe("scope");
	});

	test("unverified, unplaced and out-of-scope rows are excluded", () => {
		const result = scopedSurveySamples({
			observations: [
				...enough,
				observation({ placeId: "cafe-1", evidence: null }),
				observation({ placeId: "unknown-place" }),
				observation({ placeId: "cafe-3" }),
				observation({ placeId: "cafe-1", ward: "19753" }),
			],
			consent: true,
			data,
			wards: ["19789"],
			centers: [A],
			radiusKm: 0.5,
		});
		expect(result.status).toBe("ok");
		expect(result.eligible).toBe(5);
		expect(result.rows).toHaveLength(1);
		expect(result.rows[0]?.n).toBe(5);
	});

	test("below the minimum sample nothing is shown", () => {
		const result = scopedSurveySamples({
			observations: enough.slice(0, 4),
			consent: true,
			data,
			wards: [],
			centers: [A],
			radiusKm: 0.5,
		});
		expect(result.status).toBe("insufficient");
		expect(result.rows).toEqual([]);
		expect(result.eligible).toBe(4);
	});

	test("the aggregate carries the observation window, never a demand figure", () => {
		const result = scopedSurveySamples({
			observations: [
				observation({ placeId: "cafe-1", observedOn: "2026-12-10" }),
				observation({ placeId: "cafe-1", observedOn: "2026-12-01" }),
				observation({ placeId: "cafe-1", observedOn: "2026-12-14" }),
				observation({ placeId: "cafe-1", observedOn: "2026-12-03" }),
				observation({ placeId: "cafe-1", observedOn: "2026-12-09" }),
			],
			consent: true,
			data,
			wards: [],
			centers: [A],
			radiusKm: 0.5,
		});
		expect(result.observedFrom).toBe("2026-12-01");
		expect(result.observedTo).toBe("2026-12-14");
		expect(result.eligible).toBe(5);
		// The window is a date range, not a per-observation trace.
		expect(JSON.stringify(result)).not.toContain("2026-12-09");
	});

	test("the aggregate keeps no place name and no observation id", () => {
		const result = scopedSurveySamples({
			observations: enough,
			consent: true,
			data,
			wards: [],
			centers: [A],
			radiusKm: 0.5,
		});
		const text = JSON.stringify(result);
		expect(text).not.toContain("private place name");
		expect(text).not.toContain("obs-");
		expect(text).not.toContain("cafe-1");
	});
});

/* ------------------------------------------------------------ the page */

describe("customers page", () => {
	const scope: StudyScope = {
		wards: ["19789"],
		centers: [A, B],
		industry: "cafe",
		radiusKm: 0.5,
	};

	function render(
		locale: "vi" | "en",
		centers: Coordinates[] = [A, B],
	): string {
		return renderToStaticMarkup(
			createElement(Customers, {
				locale,
				onlineBasemap: false,
				data,
				scope: { ...scope, centers },
				update: () => {},
				loadRoads: () => {},
			}),
		);
	}

	test("renders the tools and the honesty note without a retired survey link", () => {
		const vi = render("vi");
		// The national customer-research studio is retired; this tab ships no form.
		expect(vi).not.toContain("/customer-research");
		expect(vi).toContain("Tâm A");
		expect(vi).toContain("Tâm B");
		const en = render("en");
		expect(en).not.toContain("/customer-research");
		expect(en).not.toMatch(/lượt khách/);
	});

	test("renders the A/B comparison with color-coded count bars and explicit assumptions", () => {
		const html = render("vi");
		expect(html).toContain("hue-customers-summary");
		expect(html).toContain("Tâm A");
		expect(html).toContain("Tâm B");
		expect(html).toContain("điểm dịch vụ trong vùng");
		expect(html).toContain("không diễn giải thành số khách thực");
		expect(html).toContain('data-center="A"');
		expect(html).toContain('data-center="B"');
	});

	test("the total states its counting scope: 4 tracked groups, not every group", () => {
		// The review read the Customers total as "all POIs" because the label only
		// said "4 sources". It counts the four tracked groups after dedup; the Sites
		// page counts every group, so the two totals legitimately differ (A 4 vs 8).
		const html = render("vi");
		expect(html).toContain("POI thuộc 4 nhóm theo dõi");
		expect(html).not.toContain("Tổng điểm 4 nguồn (không phải số khách hàng)");
		expect(html).toMatch(
			/hue-customers-total[^<]*<strong>[^<]+<\/strong><span>POI thuộc 4 nhóm theo dõi/,
		);
		const en = render("en");
		expect(en).toContain("POIs in the 4 tracked groups");
		expect(en).toMatch(
			/hue-customers-total[^<]*<strong>[^<]+<\/strong><span>POIs in the 4 tracked groups/,
		);
	});

	test("the published snapshot keeps the documented A/B counts (no arithmetic change)", () => {
		const publishedPois = JSON.parse(
			readFileSync(
				join(import.meta.dir, "../../public/hue/pois.geojson"),
				"utf8",
			),
		) as GeoJSON.FeatureCollection;
		const publishedData: Data = { pois: publishedPois, wards: collection([]) };
		const pointA: Coordinates = { lat: 16.4539007, lon: 107.5616013 };
		const pointB: Coordinates = { lat: 16.4695754, lon: 107.5983449 };
		const censusA = centerCensus(
			publishedData,
			"cafe",
			pointA,
			0.5,
			allSources,
		);
		const censusB = centerCensus(
			publishedData,
			"cafe",
			pointB,
			0.5,
			allSources,
		);
		expect(censusA.total).toBe(4);
		expect(censusB.total).toBe(152);
		expect(censusA.counts.industry).toBe(1);
		expect(censusB.counts.industry).toBe(41);
	});

	test("the empty state offers the public example centres instead of inventing one", () => {
		const html = render("vi", []);
		expect(html).toContain("Tải hai tâm ví dụ công khai");
		expect(html).toContain("Chưa có tâm");
	});

	test("both count tables say which rule they counted, in both locales", () => {
		// The review saw `Trường học` report 13 in the count table and 7 in the gap
		// table at one centre. Both are right for their own rule, so every table
		// that repeats a word states its filter next to the numbers.
		const vi = render("vi");
		expect(vi).toContain("Trường học (mã OSM)");
		expect(vi).toContain("chỉ là mã OSM school");
		// The count table always counts all four sources; the map follows the switches.
		expect(vi).toContain("Bảng này đếm cả bốn nguồn");
		expect(vi).toContain("phân loại thị trường với du lịch");
		const en = render("en");
		expect(en).toContain("counts all four sources above");
		expect(en).toContain("tourism market category");
		expect(en).toContain("Schools (OSM kind)");
		expect(en).toContain("is the OSM school kind only");
	});

	test("the map frame paints the map paper, so no white strip shows above the canvas", () => {
		// `.hue-tools` is a transparent row inside the frame; on the main map the
		// frame paints the map paper, so that row reads as part of the map. This
		// frame painted the card white, which showed as a white strip above the
		// canvas — clearest at the top-right, where no tool sits.
		const css = readFileSync(
			join(import.meta.dir, "../../src/features/hue/studies/study.css"),
			"utf8",
		);
		const start = css.indexOf(".study-map {");
		expect(start).toBeGreaterThan(-1);
		const frame = css.slice(start, css.indexOf("}", start));
		expect(frame).toContain("background: var(--lane-paper)");
		expect(frame).not.toContain("var(--lane-card)");
	});

	test("point B ID-set proof: hotel industry (61) + other lodging (36) = cafe lodging (97), disjoint", () => {
		const publishedPois = JSON.parse(
			readFileSync(
				join(import.meta.dir, "../../public/hue/pois.geojson"),
				"utf8",
			),
		) as GeoJSON.FeatureCollection;
		const publishedData: Data = { pois: publishedPois, wards: collection([]) };
		const pointB: Coordinates = { lat: 16.4695754, lon: 107.5983449 };
		const radiusKm = 0.5;

		const cafeCensus = centerCensus(
			publishedData,
			"cafe",
			pointB,
			radiusKm,
			allSources,
		);
		const hotelCensus = centerCensus(
			publishedData,
			"hotel",
			pointB,
			radiusKm,
			allSources,
		);

		expect(cafeCensus.counts.industry).toBe(41);
		expect(cafeCensus.counts.lodging).toBe(97);
		expect(hotelCensus.counts.industry).toBe(61);
		expect(hotelCensus.counts.lodging).toBe(36);
		expect(hotelCensus.counts.industry + hotelCensus.counts.lodging).toBe(
			cafeCensus.counts.lodging,
		);

		const cafeLodgingIds = new Set<string>();
		const hotelIndustryIds = new Set<string>();
		const hotelLodgingIds = new Set<string>();
		for (const feature of publishedPois.features) {
			const coords = coordinatesOf(feature);
			if (!coords || !(distanceKm(pointB, coords) <= radiusKm)) continue;
			const id = pointProperties(feature).id;
			if (sourceBucket(feature, "cafe", allSources) === "lodging")
				cafeLodgingIds.add(id);
			const hBucket = sourceBucket(feature, "hotel", allSources);
			if (hBucket === "industry") hotelIndustryIds.add(id);
			if (hBucket === "lodging") hotelLodgingIds.add(id);
		}

		expect(cafeLodgingIds.size).toBe(97);
		expect(hotelIndustryIds.size).toBe(61);
		expect(hotelLodgingIds.size).toBe(36);
		for (const id of hotelIndustryIds) {
			expect(hotelLodgingIds.has(id)).toBe(false);
		}
		const unionIds = new Set([...hotelIndustryIds, ...hotelLodgingIds]);
		expect(unionIds.size).toBe(97);
		expect(unionIds).toEqual(cafeLodgingIds);
	});

	test("hotel industry relabels lodging bucket and renders explicit dedup equation and counts anchor", () => {
		expect(customerSourceLabel("lodging", "hotel", "vi")).toBe("Lưu trú khác");
		expect(customerSourceLabel("lodging", "hotel", "en")).toBe("Other lodging");
		expect(customerSourceLabel("lodging", "cafe", "vi")).toBe("Lưu trú");
		expect(customerSourceLabel("lodging", "cafe", "en")).toBe("Lodging");

		const publishedPois = JSON.parse(
			readFileSync(
				join(import.meta.dir, "../../public/hue/pois.geojson"),
				"utf8",
			),
		) as GeoJSON.FeatureCollection;
		const publishedData: Data = {
			pois: publishedPois,
			wards: collection([]),
			city: collection([]),
		};
		const pointB: Coordinates = { lat: 16.4695754, lon: 107.5983449 };
		const vi = renderToStaticMarkup(
			createElement(Customers, {
				locale: "vi",
				onlineBasemap: false,
				data: publishedData,
				scope: { ...scope, centers: [pointB], industry: "hotel" },
				update: () => {},
				loadRoads: () => {},
			}),
		);
		expect(vi).toContain('id="hue-customers-counts"');
		expect(vi).toContain("Lưu trú khác");
		expect(vi).toContain("61 + 36 = 97");
		expect(vi).toContain("không trùng lặp");

		const en = renderToStaticMarkup(
			createElement(Customers, {
				locale: "en",
				onlineBasemap: false,
				data: publishedData,
				scope: { ...scope, centers: [pointB], industry: "hotel" },
				update: () => {},
				loadRoads: () => {},
			}),
		);
		expect(en).toContain('id="hue-customers-counts"');
		expect(en).toContain("Other lodging");
		expect(en).toContain("61 + 36 = 97");
		expect(en).toContain("disjoint buckets");
	});
});
