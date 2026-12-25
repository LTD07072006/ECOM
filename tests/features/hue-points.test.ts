import { describe, expect, test } from "bun:test";
import { type ComponentProps, createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Data, Selection } from "../../src/features/hue/model";
import {
	PointControls,
	PointDetail,
} from "../../src/features/hue/PointControls";
import {
	businessCounts,
	coordinatesOf,
	coordinatesText,
	distanceKm,
	dropSurveyPoint,
	filterPoints,
	groupCounts,
	industrialCounts,
	initialPoints,
	isSaved,
	kindCounts,
	kindLabel,
	mapHref,
	mergeSurveyPoint,
	namedMapPoints,
	nearestPoint,
	type PointFilters,
	parseSurveyPoints,
	poiGroup,
	poiGroupById,
	poiGroups,
	pointProperties,
	radiusCount,
	surveyPointFrom,
	verificationCounts,
} from "../../src/features/hue/points";
import { LocaleProvider } from "../../src/lib/i18n/provider";

type PointProps = Record<string, unknown>;

const point = (
	id: string,
	kind: string,
	lon: number,
	lat: number,
	props: PointProps = {},
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Point", coordinates: [lon, lat] },
	properties: { id, name: "", kind, ward: "19753", ...props },
});

/** Distances below come from 1 degree of latitude ≈ 111.19 km. */
const center = { lon: 107.58, lat: 16.46 };

function baseData(): Data {
	return {
		city: { type: "FeatureCollection", features: [] },
		wards: { type: "FeatureCollection", features: [] },
		roads: { type: "FeatureCollection", features: [] },
		pois: {
			type: "FeatureCollection",
			features: [
				point("node/1", "cafe", 107.58, 16.46, { name: "Cà phê Một" }),
				point("node/2", "cafe", 107.58, 16.4605),
				point("node/3", "restaurant", 107.58, 16.47, { name: "Quán Ba" }),
				point("node/4", "school", 107.7, 16.46, { name: "Trường Bốn" }),
				point("node/5", "surveillance", 107.58, 16.461, {}),
			],
		},
		companies: {
			type: "FeatureCollection",
			features: [
				point("node/10", "trade", 107.5, 16.48, {
					name: "Công Ty TNHH Tôn Thép A",
					sample: true,
					verification: "unverified",
					inIndustrialPark: false,
				}),
				point("node/11", "works", 107.6, 16.5, {
					name: "Chi nhánh Tôn Thép A",
					sample: false,
					verification: "review",
				}),
				point("node/12", "trade", 107.62, 16.44, {
					name: "Chi nhánh Tôn Thép A",
					sample: false,
					verification: "review",
					siteType: "branch",
				}),
				point("node/13", "trade", 107.55, 16.47, {
					name: "Công Ty B",
					enterpriseCode: "3301234567",
					legalName: "CÔNG TY TNHH B",
					verification: "representative",
					siteType: "factory",
					inIndustrialPark: true,
				}),
			],
		},
	};
}

const ids = (data: Data, key: "pois" | "companies"): string[] =>
	(data[key]?.features ?? []).map((feature) => pointProperties(feature).id);

const only = (filters: Partial<PointFilters> = {}): PointFilters => ({
	...initialPoints,
	includeReview: true,
	...filters,
});

describe("poiGroup", () => {
	test("groups the snapshot kinds into the twelve published groups", () => {
		expect(poiGroup("cafe")).toBe("food");
		expect(poiGroup("restaurant")).toBe("food");
		expect(poiGroup("place_of_worship")).toBe("culture");
		expect(poiGroup("hotel")).toBe("lodging");
		expect(poiGroup("school")).toBe("education");
		expect(poiGroup("pharmacy")).toBe("health");
		expect(poiGroup("attraction")).toBe("tourism");
		expect(poiGroup("atm")).toBe("finance");
		expect(poiGroup("convenience")).toBe("shopping");
		expect(poiGroup("fuel")).toBe("transport");
		expect(poiGroup("townhall")).toBe("civic");
		expect(poiGroup("park")).toBe("leisure");
		expect(poiGroup("works")).toBe("industrial");
	});

	test("maps all 27 Overture company kinds to non-other sector groups", () => {
		const expected: Record<string, string> = {
			electronics_store: "shopping",
			hardware_home_and_garden_store: "shopping",
			auto_dealer: "shopping",
			automotive_service: "shopping",
			printing_service: "shopping",
			supplier_or_distributor: "shopping",
			financial_service: "finance",
			bank_or_credit_union: "finance",
			travel_service: "tourism",
			shipping_or_delivery_service: "transport",
			b2b_transportation_and_storage_service: "transport",
			manufacturer: "industrial",
			building_or_construction_service: "industrial",
			agricultural_service: "industrial",
			b2b_industrial_and_machine_service: "industrial",
			b2b_energy_and_utility_service: "industrial",
			professional_service: "civic",
			real_estate_service: "civic",
			technical_service: "civic",
			corporate_or_business_office: "civic",
			media_service: "civic",
			attorney_or_law_firm: "civic",
			legal_service: "civic",
			design_service: "civic",
			b2b_service: "civic",
			b2b_office_and_professional_service: "civic",
			b2b_science_and_technology_service: "civic",
		};
		expect(Object.keys(expected)).toHaveLength(27);
		for (const [kind, group] of Object.entries(expected)) {
			expect(poiGroup(kind), kind).toBe(group);
			expect(poiGroup(kind), kind).not.toBe("other");
			expect(kindLabel(kind, "vi"), kind).not.toBe(kind);
			expect(kindLabel(kind, "en"), kind).not.toBe(kind);
		}
	});

	test("keeps an unmapped kind in the other group instead of guessing", () => {
		expect(poiGroup("surveillance")).toBe("other");
		expect(poiGroup("kind-from-the-future")).toBe("other");
		expect(poiGroup("  cafe  ")).toBe("food");
	});

	test("every group has a bilingual label and an icon", () => {
		for (const group of poiGroups) {
			expect(group.label.vi.length).toBeGreaterThan(0);
			expect(group.label.en.length).toBeGreaterThan(0);
			expect(group.icon.length).toBeGreaterThan(0);
			expect(poiGroupById(group.id)?.id).toBe(group.id);
		}
		expect(poiGroupById("missing")).toBeNull();
	});
});

describe("kindLabel", () => {
	test("translates a known kind for both content locales", () => {
		expect(kindLabel("cafe", "vi")).toBe("Quán cà phê");
		expect(kindLabel("cafe", "en")).toBe("Café");
		expect(kindLabel("place_of_worship", "vi")).toBe("Cơ sở thờ tự");
		expect(kindLabel("place_of_worship", "en")).toBe("Place of worship");
	});

	test("returns the raw source code for an unmapped kind", () => {
		expect(kindLabel("made_up_kind", "vi")).toBe("made_up_kind");
		expect(kindLabel("made_up_kind", "en")).toBe("made_up_kind");
	});
});

describe("pointProperties", () => {
	test("reads the documented fields and nulls the absent facts", () => {
		const props = pointProperties(
			point("node/1", "trade", 107.5, 16.4, {
				name: "Công Ty A",
				address: "12 Lê Lợi",
				openingHours: "Mo-Fr 08:00-17:00",
				representative: true,
				verification: "review",
				enterpriseCode: "3301234567",
				legalName: "CÔNG TY A",
				siteType: "headquarters",
				inIndustrialPark: true,
			}),
		);
		expect(props).toEqual({
			id: "node/1",
			name: "Công Ty A",
			kind: "trade",
			ward: "19753",
			address: "12 Lê Lợi",
			openingHours: "Mo-Fr 08:00-17:00",
			representative: true,
			verification: "review",
			enterpriseCode: "3301234567",
			legalName: "CÔNG TY A",
			siteType: "headquarters",
			inIndustrialPark: true,
			source: null,
			sourceDate: null,
			confidence: null,
			sample: true,
			establishment: false,
		});
	});

	test("treats a missing sample flag as the published sample and a missing park flag as unknown", () => {
		const props = pointProperties(point("node/2", "cafe", 107.5, 16.4));
		expect(props.sample).toBe(true);
		expect(props.source).toBeNull();
		expect(props.sourceDate).toBeNull();
		expect(props.confidence).toBeNull();
		expect(props.inIndustrialPark).toBeNull();
		expect(props.verification).toBe("unverified");
		expect(
			pointProperties(point("n", "cafe", 1, 2, { sample: false })).sample,
		).toBe(false);
		expect(
			pointProperties(point("n", "cafe", 1, 2, { verification: "weird" }))
				.verification,
		).toBe("unverified");
	});
});

describe("filterPoints", () => {
	test("leaves unchanged sources intact so mode changes do not retile all POIs", () => {
		const data = baseData();
		expect(filterPoints(data, initialPoints).pois).toBe(data.pois);
		expect(filterPoints(data, only()).companies).toBe(data.companies);
		expect(filterPoints(data, initialPoints).companies).not.toBe(
			data.companies,
		);
		expect(filterPoints(data, only({ groups: ["food"] })).pois).not.toBe(
			data.pois,
		);
	});
	test("defaults to the reference sample and optionally narrows to sourced establishments", () => {
		const data = baseData();
		expect(ids(filterPoints(data, initialPoints), "companies")).toEqual([
			"node/10",
			"node/13",
		]);
		expect(
			ids(filterPoints(data, only({ establishmentsOnly: true })), "pois"),
		).toEqual([]);
	});
	test("keeps every dataset key and returns all points with review enabled", () => {
		const data = baseData();
		const filtered = filterPoints(data, only());
		expect(Object.keys(filtered).sort()).toEqual(Object.keys(data).sort());
		expect(ids(filtered, "pois")).toEqual(ids(data, "pois"));
		expect(ids(filtered, "companies")).toEqual(ids(data, "companies"));
	});

	test("does not mutate the input data", () => {
		const data = baseData();
		const before = JSON.stringify(data);
		filterPoints(data, only({ groups: ["food"] }));
		expect(JSON.stringify(data)).toBe(before);
	});

	test("filters POIs by group and keeps the companies dataset intact", () => {
		const data = baseData();
		const filtered = filterPoints(data, only({ groups: ["food"] }));
		expect(ids(filtered, "pois")).toEqual(["node/1", "node/2", "node/3"]);
		expect(ids(filtered, "companies")).toEqual(ids(data, "companies"));
	});

	test("applies the kind filter to POIs and to company industries", () => {
		const data = baseData();
		const filtered = filterPoints(data, only({ kinds: ["cafe"] }));
		expect(ids(filtered, "pois")).toEqual(["node/1", "node/2"]);
		expect(ids(filtered, "companies")).toEqual([]);
		expect(
			ids(filterPoints(data, only({ kinds: ["works"] })), "companies"),
		).toEqual(["node/11"]);
	});

	test("filters companies by verification level", () => {
		const data = baseData();
		expect(
			ids(filterPoints(data, only({ verification: ["review"] })), "companies"),
		).toEqual(["node/11", "node/12"]);
		expect(
			ids(
				filterPoints(data, only({ verification: ["representative"] })),
				"companies",
			),
		).toEqual(["node/13"]);
	});

	test("filters companies by site type", () => {
		const data = baseData();
		expect(
			ids(filterPoints(data, only({ siteTypes: ["branch"] })), "companies"),
		).toEqual(["node/12"]);
	});

	test("separates inside, outside and unknown industrial coverage", () => {
		const data = baseData();
		expect(
			ids(filterPoints(data, only({ industrial: "inside" })), "companies"),
		).toEqual(["node/13"]);
		expect(
			ids(filterPoints(data, only({ industrial: "outside" })), "companies"),
		).toEqual(["node/10"]);
		expect(
			ids(filterPoints(data, only({ industrial: "unknown" })), "companies"),
		).toEqual(["node/11", "node/12"]);
	});

	test("filters by radius around the centre, boundary included", () => {
		const data = baseData();
		const near = filterPoints(data, only({ center, radiusKm: 0.1 }));
		expect(ids(near, "pois")).toEqual(["node/1", "node/2"]);
		expect(ids(near, "companies")).toEqual([]);
		const wider = filterPoints(data, only({ center, radiusKm: 1.5 }));
		expect(ids(wider, "pois")).toEqual([
			"node/1",
			"node/2",
			"node/3",
			"node/5",
		]);
		expect(ids(wider, "companies")).toEqual([]);
		const wide = filterPoints(data, only({ center, radiusKm: 10 }));
		expect(ids(wide, "pois")).toEqual(["node/1", "node/2", "node/3", "node/5"]);
		expect(ids(wide, "companies")).toEqual([
			"node/10",
			"node/11",
			"node/12",
			"node/13",
		]);
	});

	test("drops a point whose coordinates are unknown from the map data", () => {
		const data = baseData();
		data.companies?.features.push({
			type: "Feature",
			geometry: null,
			properties: {
				id: "node/99",
				name: "Công Ty Chưa Có Tọa Độ",
				kind: "trade",
			},
		} as unknown as GeoJSON.Feature);
		const filtered = filterPoints(data, only());
		expect(ids(filtered, "companies")).toEqual([
			"node/10",
			"node/11",
			"node/12",
			"node/13",
		]);
		expect(businessCounts(data).withoutCoordinates).toBe(1);
	});

	test("keeps an empty collection rather than dropping the key", () => {
		const data = baseData();
		const filtered = filterPoints(data, only({ groups: ["finance"] }));
		expect(filtered.pois).toBeDefined();
		expect(filtered.pois?.features).toEqual([]);
		expect(filtered.companies?.features.length).toBe(4);
	});

	test("survives data that has not loaded yet", () => {
		expect(filterPoints({}, initialPoints)).toEqual({});
		const noPoints: Data = {
			roads: { type: "FeatureCollection", features: [] },
		};
		const filtered = filterPoints(noPoints, only({ groups: ["food"] }));
		expect(Object.keys(filtered)).toEqual(["roads"]);
	});
});

describe("counts", () => {
	test("group counts add up to the POI total and keep the group order", () => {
		const counts = groupCounts(baseData());
		expect(counts.map((entry) => entry.id)).toEqual(
			poiGroups.map((group) => group.id),
		);
		expect(counts.reduce((sum, entry) => sum + entry.count, 0)).toBe(5);
		expect(counts.find((entry) => entry.id === "food")?.count).toBe(3);
		expect(counts.find((entry) => entry.id === "education")?.count).toBe(1);
		expect(counts.find((entry) => entry.id === "other")?.count).toBe(1);
		expect(counts.find((entry) => entry.id === "finance")?.count).toBe(0);
	});

	test("POI counts follow groups without mixing in company industries", () => {
		const data = baseData();
		const scoped = kindCounts(data, ["food"]);
		expect(scoped.map((entry) => entry.kind).sort()).toEqual([
			"cafe",
			"restaurant",
		]);
		expect(kindCounts(data, []).map((entry) => entry.kind)).toContain("school");
	});

	test("verification counts sum to the company total", () => {
		const counts = verificationCounts(baseData());
		expect(counts.reduce((sum, entry) => sum + entry.count, 0)).toBe(4);
		expect(counts.find((entry) => entry.verification === "review")?.count).toBe(
			2,
		);
	});

	test("industrial counts report unknown coverage instead of assuming outside", () => {
		expect(industrialCounts(baseData())).toEqual({
			inside: 1,
			outside: 1,
			unknown: 2,
		});
	});
});

describe("businessCounts", () => {
	test("counts recorded, sampled and review points without inventing entities", () => {
		expect(businessCounts(baseData())).toEqual({
			points: 4,
			samplePoints: 2,
			reviewCandidates: 2,
			withoutCoordinates: 0,
		});
	});

	test("keeps two same-name branches at two coordinates as two points", () => {
		const data: Data = {
			companies: {
				type: "FeatureCollection",
				features: [
					point("node/1", "trade", 107.5, 16.4, {
						name: "Công Ty TNHH Tôn Thép A",
						verification: "review",
						sample: false,
					}),
					point("node/2", "trade", 107.6, 16.5, {
						name: "Công Ty TNHH Tôn Thép A",
						verification: "review",
						sample: false,
					}),
				],
			},
		};
		const counts = businessCounts(data);
		expect(counts.points).toBe(2);
		expect(counts.reviewCandidates).toBe(2);
	});

	test("never counts a point without coordinates as mapped", () => {
		const data: Data = {
			companies: {
				type: "FeatureCollection",
				features: [
					{
						type: "Feature",
						geometry: null,
						properties: { id: "node/1", name: "Công Ty A", kind: "trade" },
					} as unknown as GeoJSON.Feature,
				],
			},
		};
		const counts = businessCounts(data);
		expect(counts.points).toBe(0);
		expect(counts.withoutCoordinates).toBe(1);
	});

	test("never merges a shared name into one business", () => {
		const data: Data = {
			companies: {
				type: "FeatureCollection",
				features: [
					point("node/1", "trade", 107.5, 16.4, { name: "Công Ty A" }),
					point("node/2", "trade", 107.6, 16.5, { name: "Công Ty A" }),
					point("node/3", "trade", 107.7, 16.6, {
						name: "Công Ty A",
						ward: "19918",
					}),
				],
			},
		};
		expect(businessCounts(data).points).toBe(3);
	});
});

describe("distance and nearest point", () => {
	test("measures kilometres and ignores a non-point geometry", () => {
		expect(
			distanceKm({ lon: 107.58, lat: 16.46 }, { lon: 107.58, lat: 16.47 }),
		).toBeCloseTo(1.112, 2);
		expect(distanceKm(center, center)).toBe(0);
		expect(
			coordinatesOf({
				type: "Feature",
				geometry: { type: "LineString", coordinates: [] },
				properties: {},
			}),
		).toBeNull();
	});

	test("finds the closest point across both datasets with a stable tie-break", () => {
		const found = nearestPoint(baseData(), center);
		expect(found?.feature.properties?.id).toBe("node/1");
		expect(found?.dataset).toBe("pois");
		expect(found?.distanceKm).toBe(0);
		const tie: Data = {
			pois: {
				type: "FeatureCollection",
				features: [point("node/2", "cafe", 107.58, 16.46)],
			},
			companies: {
				type: "FeatureCollection",
				features: [point("node/1", "trade", 107.58, 16.46)],
			},
		};
		expect(nearestPoint(tie, center)?.feature.properties?.id).toBe("node/1");
		expect(nearestPoint({}, center)).toBeNull();
	});

	test("counts the points inside the active radius", () => {
		expect(radiusCount(baseData(), initialPoints)).toBe(0);
		expect(radiusCount(baseData(), only({ center }))).toBe(0);
		expect(radiusCount(baseData(), only({ center, radiusKm: 0.1 }))).toBe(2);
	});
});

test("only named POIs reach the map without changing the study or business coordinates", async () => {
	const data: Data = {
		pois: await Bun.file("public/hue/pois.geojson").json(),
		companies: await Bun.file("public/hue/companies.geojson").json(),
	};
	const shown = namedMapPoints(data);
	expect(shown.pois?.features.length).toBe(1754);
	expect(shown.pois?.features.every((f) => f.properties?.name.trim())).toBe(
		true,
	);
	expect(data.pois?.features.length).toBe(2935);
	expect(shown.companies).toBe(data.companies);
	expect(shown.companies?.features.length).toBe(951);
	expect(
		shown.companies?.features.every((f) => {
			const c = coordinatesOf(f);
			return c && coordinatesText(f) === `${c.lat}, ${c.lon}`;
		}),
	).toBe(true);
});

describe("sharing and survey", () => {
	test("formats latitude before longitude and links to a map", () => {
		const feature = point("node/1", "cafe", 107.57953, 16.46755);
		expect(coordinatesText(feature)).toBe("16.46755, 107.57953");
		expect(mapHref(feature)).toBe(
			"https://www.google.com/maps?q=16.46755,107.57953",
		);
		expect(
			coordinatesText(baseData().pois?.features[0] ?? feature),
		).not.toBeNull();
		const noGeometry = {
			type: "Feature",
			geometry: null,
			properties: {},
		} as unknown as GeoJSON.Feature;
		expect(coordinatesText(noGeometry)).toBeNull();
		expect(mapHref(noGeometry)).toBeNull();
	});

	test("builds a survey point from a feature with coordinates", () => {
		const entry = surveyPointFrom(
			point("node/1", "cafe", 107.57953, 16.46755, {
				name: "Cà phê Một",
				ward: "19789",
			}),
			"2026-12-15T00:00:00.000Z",
		);
		expect(entry).toEqual({
			id: "node/1",
			name: "Cà phê Một",
			kind: "cafe",
			ward: "19789",
			lon: 107.57953,
			lat: 16.46755,
			savedAt: "2026-12-15T00:00:00.000Z",
		});
		const noGeometry = {
			type: "Feature",
			geometry: null,
			properties: { id: "node/1" },
		} as unknown as GeoJSON.Feature;
		expect(surveyPointFrom(noGeometry, "2026-12-15T00:00:00.000Z")).toBeNull();
	});

	test("parses only plausible stored survey points", () => {
		expect(parseSurveyPoints(null)).toEqual([]);
		expect(parseSurveyPoints("not json")).toEqual([]);
		expect(parseSurveyPoints("{}")).toEqual([]);
		const valid = [
			{
				id: "node/1",
				name: "Cà phê",
				kind: "cafe",
				ward: "19789",
				lon: 107.5,
				lat: 16.4,
				savedAt: "2026-12-15T00:00:00.000Z",
			},
		];
		expect(parseSurveyPoints(JSON.stringify(valid))).toEqual(valid);
		expect(
			parseSurveyPoints(JSON.stringify([{ id: "node/2", lon: "x", lat: 1 }])),
		).toEqual([]);
		expect(parseSurveyPoints(JSON.stringify([{ id: "" }]))).toEqual([]);
	});

	test("dedupes, removes and reports saved points", () => {
		const first = {
			id: "node/1",
			name: "A",
			kind: "cafe",
			ward: "1",
			lon: 1,
			lat: 2,
			savedAt: "t1",
		};
		const second = { ...first, name: "A again", savedAt: "t2" };
		const added = mergeSurveyPoint([], first);
		expect(added).toEqual([first]);
		expect(mergeSurveyPoint(added, second)).toEqual([second]);
		expect(isSaved(added, "node/1")).toBe(true);
		expect(isSaved(added, "node/2")).toBe(false);
		expect(dropSurveyPoint(added, "node/1")).toEqual([]);
	});
});

describe("PointControls and PointDetail markup", () => {
	const data = baseData();
	const selected: Selection = {
		dataset: "companies",
		feature: data.companies?.features[1] as GeoJSON.Feature,
	};
	// LocaleProvider declares children as a required prop; pass the child as the
	// third createElement argument so the markup test stays a plain .ts file.
	const render = (locale: "vi" | "en", node: ReactElement) =>
		renderToStaticMarkup(
			createElement(
				LocaleProvider,
				{ locale } as ComponentProps<typeof LocaleProvider>,
				node,
			),
		);
	const controls = (
		locale: "vi" | "en",
		filters: PointFilters = initialPoints,
	) =>
		render(
			locale,
			createElement(PointControls, {
				data,
				filters,
				onChange: () => undefined,
				selection: null,
				onSelect: () => undefined,
			}),
		);

	test("renders the grouped filter with icons, colours and counts in both locales", () => {
		const vi = controls("vi");
		expect(vi).toContain("Ăn uống (3)");
		expect(vi).toContain("Mua sắm, dịch vụ (0)");
		expect(vi).toContain("Chọn tất cả nhóm");
		expect(vi).toContain("Chưa xác minh (1)");
		expect(vi).toContain("Cần duyệt (2)");
		expect(vi).toContain("Chưa có thông tin (2)");
		expect(vi).toContain("Công ty và cơ sở trong tệp");
		expect(vi).toContain("không phải một doanh nghiệp đăng ký");
		expect(vi).not.toContain("Pháp nhân");
		expect(vi).toContain("Chọn một điểm trên bản đồ để làm tâm bán kính.");
		expect(vi).toContain("Hiển thị 7/9 điểm sau lọc");

		const en = controls("en");
		expect(en).toContain("Food &amp; drink (3)");
		expect(en).toContain("Select all groups");
		expect(en).toContain("Needs review (2)");
		expect(en).toContain("Businesses and sites in the file");
		expect(en).toContain("not a registered business");
		expect(en).not.toContain("Legal entities");
		expect(en).toContain("Radius around the selected point");
		expect(en).toContain("Showing 7/9 points after filtering");
	});

	test("states the empty sample without claiming there is no business", () => {
		const empty = controls("vi", {
			...initialPoints,
			groups: ["finance"],
			kinds: ["cafe"],
		});
		expect(empty).toContain("Chưa có điểm trong mẫu");
		expect(empty).toContain("Không điểm nào khớp bộ lọc đang chọn.");
		expect(empty).toContain("Không kết luận là không có doanh nghiệp");
		const populated = controls("vi");
		expect(populated).not.toContain("Không kết luận là không có doanh nghiệp");
	});

	test("keeps the radius buttons disabled until a centre exists", () => {
		const html = controls("vi");
		expect(html).toContain("disabled");
		expect(html).toContain('aria-pressed="false"');
	});

	test("shows all contributing OSM ids once without unsafe links", () => {
		const feature = {
			...selected.feature,
			properties: {
				...selected.feature.properties,
				sourceIds: ["node/11", "way/99", "way/99", "javascript:alert(1)", 3],
			},
		};
		const html = render(
			"vi",
			createElement(PointDetail, { selection: { ...selected, feature }, data }),
		);
		expect(html.split("openstreetmap.org/way/99")).toHaveLength(2);
		expect(html).not.toContain("javascript:");
		expect(html.indexOf("WGS84")).toBeLessThan(html.indexOf("Mã doanh nghiệp"));
	});
	test("describes a company point with verification, source and sample note", () => {
		const html = render(
			"vi",
			createElement(PointDetail, { selection: selected, data }),
		);
		expect(html).toContain("Cần duyệt");
		expect(html).toContain("16.500000, 107.600000");
		expect(html).toContain("node/11");
		expect(html).toContain("Ngoài mẫu, cần duyệt trước khi dùng");
		expect(html).toContain("Lưu điểm cần khảo sát");
		expect(html).toContain("Sao chép tọa độ");
		expect(html).toContain("https://www.google.com/maps?q=16.5,107.6");
		expect(html).toContain("không phải hồ sơ đăng ký kinh doanh");
	});

	test("falls back to the unnamed label and a hint for other datasets", () => {
		const unnamed: Selection = {
			dataset: "pois",
			feature: baseData().pois?.features[1] as GeoJSON.Feature,
		};
		const html = render(
			"vi",
			createElement(PointDetail, { selection: unnamed, data }),
		);
		expect(html).toContain("Điểm chưa có tên trong nguồn");
		expect(html).toContain("Quán cà phê");
		expect(html).toContain("Ăn uống");
		expect(
			render("vi", createElement(PointDetail, { selection: null, data })),
		).toContain("Chọn một điểm trên bản đồ");
		expect(
			render(
				"vi",
				createElement(PointDetail, {
					selection: {
						dataset: "roads",
						feature: baseData().pois?.features[0] as GeoJSON.Feature,
					},
					data,
				}),
			),
		).toContain("Bộ lọc điểm chỉ áp dụng cho điểm dịch vụ và điểm công ty.");
	});
});
