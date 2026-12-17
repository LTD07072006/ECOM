import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MarketLegend } from "../../src/features/hue/HueMap";
import { workspaceCopy } from "../../src/features/hue/hue-workspace-copy";
import { mapIconById, mapIconForKind } from "../../src/features/hue/map-icons";
import {
	filterMarketCategories,
	marketCategories,
	marketCategoryCounts,
	marketCategoryIds,
	marketCategoryLabel,
	marketCategoryOf,
} from "../../src/features/hue/market-categories";
import { colors, type Data, type Layer } from "../../src/features/hue/model";
import {
	filterPoints,
	initialPoints,
	poiGroup,
	pointProperties,
} from "../../src/features/hue/points";
import {
	matrixLayerOf,
	matrixMetricCountOf,
	matrixMetricIds,
	matrixMetrics,
	matrixRows,
	sharedDefinitions,
} from "../../src/features/hue/market-metrics";
import {
	competitorsWithin,
	industries,
} from "../../src/features/hue/competition";
import { matchesMarketCategory } from "../../src/features/hue/market-categories";
import { coordinatesOf, distanceKm } from "../../src/features/hue/points";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const dir = join(import.meta.dir, "../../public/hue");

function load(name: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(dir, name), "utf8"),
	) as GeoJSON.FeatureCollection;
}

/** The published POI file, exactly as the page fetches it. */
const published: Data = {
	pois: load("pois.geojson"),
	companies: load("companies.geojson"),
};

test("market switches narrow the shared workspace without filtering business sites", () => {
	const data = filterPoints(published, {
		...initialPoints,
		hiddenCategories: ["cafe", "hotel"],
	});
	expect(data.pois?.features).toHaveLength(2935 - 318 - 151);
	expect(data.companies?.features).toHaveLength(968);
	expect(data.pois?.features.some((f) => f.properties?.kind === "cafe")).toBe(
		false,
	);
});

const allVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

describe("market categories", () => {
	test("the map offers café, restaurant, hotel and tourism, in that order", () => {
		expect(marketCategories.map((category) => category.id)).toEqual([
			"cafe",
			"restaurant",
			"hotel",
			"tourism",
		]);
		expect(marketCategoryIds).toEqual([
			"cafe",
			"restaurant",
			"hotel",
			"tourism",
		]);
	});

	test("each category keeps its own colour, distinct from a POI dot", () => {
		const fills = marketCategories.map((category) => category.color);
		expect(new Set(fills).size).toBe(fills.length);
		for (const fill of fills) expect(fill).not.toBe(colors.pois);
	});

	test("kind codes decide the category, never a name", () => {
		expect(marketCategoryOf("cafe")).toBe("cafe");
		expect(marketCategoryOf("restaurant")).toBe("restaurant");
		expect(marketCategoryOf("hotel")).toBe("hotel");
		// Hospitality stays its own category: a guest house is not a hotel.
		expect(marketCategoryOf("guest_house")).toBeNull();
		expect(marketCategoryOf("hostel")).toBeNull();
		expect(marketCategoryOf("school")).toBeNull();
		expect(marketCategoryOf("bank")).toBeNull();
		expect(marketCategoryOf("")).toBeNull();
	});

	test("museums and landmarks count as tourism, places of worship do not", () => {
		for (const kind of [
			"attraction",
			"viewpoint",
			"museum",
			"gallery",
			"monument",
			"memorial",
			"ceremonial_gate",
			"obelisk",
			"stupa",
		])
			expect(marketCategoryOf(kind)).toBe("tourism");
		expect(marketCategoryOf("place_of_worship")).toBeNull();
		expect(marketCategoryOf("monastery")).toBeNull();
		expect(marketCategoryOf("travel_agency")).toBe("tourism");
	});

	test("the tourism category covers every published tourism group kind", () => {
		const kinds = new Set(
			(published.pois?.features ?? []).map((feature) =>
				String(feature.properties?.kind ?? ""),
			),
		);
		const tourismKinds = [...kinds].filter(
			(kind) => kind && poiGroup(kind) === "tourism",
		);
		expect(tourismKinds.length).toBeGreaterThan(0);
		for (const kind of tourismKinds)
			expect(marketCategoryOf(kind)).toBe("tourism");
	});

	test("labels are bilingual and unknown ids keep the raw key", () => {
		expect(marketCategoryLabel("cafe", "vi")).toBe("Quán cà phê");
		expect(marketCategoryLabel("cafe", "en")).toBe("Cafés");
		expect(marketCategoryLabel("hotel", "en")).toBe("Hotels");
		expect(marketCategoryLabel("tourism", "en")).toBe("Tourism");
		expect(marketCategoryLabel("fuel", "en")).toBe("fuel");
	});

	test("counts come from the collection the map draws", () => {
		const counts = marketCategoryCounts(published);
		const count = (id: string) =>
			counts.find((row) => row.id === id)?.count ?? -1;
		expect(count("cafe")).toBe(318);
		expect(count("restaurant")).toBe(407);
		expect(count("hotel")).toBe(151);
		// 236 tourism-group points plus 26 museums and landmarks.
		expect(count("tourism")).toBe(262);
		const categorized = (published.pois?.features ?? []).filter(
			(feature) => marketCategoryOf(String(feature.properties?.kind)) !== null,
		).length;
		expect(categorized).toBe(318 + 407 + 151 + 262);
		// A file with no POIs is zero, never an invented figure.
		expect(marketCategoryCounts({}).map((row) => row.count)).toEqual([
			0, 0, 0, 0,
		]);
	});

	test("a filter hides only the chosen categories, never the rest of the file", () => {
		const cafes = filterMarketCategories(published, ["cafe"]);
		const features = cafes.pois?.features ?? [];
		expect(features.length).toBe(2935 - 407 - 151 - 262);
		// Every café stays, including unnamed ones.
		expect(
			features.filter((feature) => feature.properties?.kind === "cafe"),
		).toHaveLength(318);
		// Other layers are handed over untouched.
		expect(cafes.wards).toBe(published.wards);
		expect(filterMarketCategories(published, [])).not.toBe(published);
		expect(
			(filterMarketCategories(published, []).pois?.features ?? []).filter(
				(feature) => marketCategoryOf(String(feature.properties?.kind)),
			),
		).toHaveLength(0);
		// Every category selected draws the file unchanged.
		expect(filterMarketCategories(published, [...marketCategoryIds])).toBe(
			published,
		);
	});

	test("every category kind paints the pin of that category, in its colour", () => {
		for (const category of marketCategories)
			for (const kind of category.kinds) {
				// The pin is the map's only category mark now, so the mapping and
				// the legend have to agree on both the icon and the colour.
				const icon = mapIconById(mapIconForKind(kind));
				expect(icon?.fill).toBe(category.color);
				expect(marketCategoryOf(kind)).toBe(category.id);
			}
		// A kind no category claims still draws the neutral pin, never nothing.
		expect(mapIconById(mapIconForKind("toilets"))?.fill).toBe(colors.pois);
	});
});

describe("map category legend", () => {
	const render = (
		locale: "vi" | "en",
		data: Data = filterPoints(published, initialPoints),
	): string =>
		renderToStaticMarkup(
			createElement(
				LocaleProvider,
				{ locale } as ComponentProps<typeof LocaleProvider>,
				createElement(MarketLegend, {
					data,
					visible: allVisible,
					hiddenCategories: [],
					onCategories: () => undefined,
				}),
			),
		);

	test("the map legend shows a count per category", () => {
		const html = render("vi");
		expect(html).toContain("Nhóm thị trường");
		for (const category of marketCategories) {
			expect(html).toContain(category.label.vi);
			expect(html).toContain(category.color);
		}
		expect(html).toContain("318");
		expect(html).toContain("407");
		expect(html).toContain("151");
		expect(html).toContain("262");
		expect(html).toContain("Điểm công ty OSM (17)");
		expect(html).toContain("Cơ sở Overture (951)");
	});

	test("the legend includes review rings only when those features are displayed", () => {
		const html = render(
			"vi",
			filterPoints(published, { ...initialPoints, includeReview: true }),
		);
		expect(html).toContain("Điểm công ty OSM (19)");
		expect(html).toContain('aria-describedby="hue-market-hint"');
		expect(html).toContain('id="hue-market-hint"');
	});

	test("both introductions match the shipped analytical sample by source", () => {
		const sites =
			published.companies?.features.filter((f) => f.properties?.sample) ?? [];
		for (const { heroLede } of Object.values(workspaceCopy)) {
			expect(heroLede).toContain(String(sites.length));
			for (const kind of ["overture-place", "osm-company"])
				expect(heroLede).toContain(
					String(sites.filter((f) => f.properties?.siteType === kind).length),
				);
		}
	});
	test("every category is a real checkbox, ticked while it draws", () => {
		const html = render("vi");
		const ticked = html.match(/type="checkbox" checked=""/g) ?? [];
		expect(ticked.length).toBeGreaterThanOrEqual(marketCategories.length);
		for (const category of marketCategories)
			expect(html).toContain(`data-category="${category.id}"`);
	});

	test("English switches the legend, the counts stay the same", () => {
		const html = render("en");
		expect(html).toContain("Market categories");
		expect(html).toContain("Cafés");
		expect(html).toContain("Restaurants");
		expect(html).toContain("Hotels");
		expect(html).toContain("Tourism");
		expect(html).toContain("318");
	});

	test("an empty collection reports no category counts instead of numbers", () => {
		const html = render("vi", {
			pois: { type: "FeatureCollection", features: [] },
		});
		expect(html).toContain("Nhóm thị trường");
		expect(html).toContain("(0)");
	});
});

/* ------------------------------------------------- shared market metrics */

/** The two layers the matrix totals need beside the point files above. */
const boundaries = load("wards.geojson");
const streets = load("roads.geojson");

/** The POI rows one ward publishes, whichever layer the test reads. */
function inWard(data: Data, code: string): GeoJSON.Feature[] {
	return (data.pois?.features ?? []).filter(
		(feature) => pointProperties(feature).ward === code,
	);
}

describe("the four matrix metrics", () => {
	test("poi, sample, sector competitors and support services, in that order", () => {
		expect(matrixMetricIds).toEqual(["poi", "sample", "sector", "support"]);
		expect(matrixMetrics.map((metric) => metric.id)).toEqual([
			...matrixMetricIds,
		]);
		for (const metric of matrixMetrics) {
			expect(metric.label.vi.trim()).not.toBe("");
			expect(metric.label.en.trim()).not.toBe("");
			expect(metric.axis.vi).toContain("10.000 dân");
			expect(metric.axis.en).toContain("10,000");
			expect(metric.definition.vi).not.toBe(metric.definition.en);
		}
	});

	test("each metric names the layer it reads, so a missing layer stays missing", () => {
		expect(matrixLayerOf("poi")).toBe("pois");
		expect(matrixLayerOf("sector")).toBe("pois");
		expect(matrixLayerOf("support")).toBe("pois");
		expect(matrixLayerOf("sample")).toBe("companies");
		expect(matrixRows({ pois: published.pois }, "sample")).toBeNull();
	});

	test("sector means the four market categories, support the three service groups", () => {
		const sector = matrixRows(published, "sector") ?? [];
		const support = matrixRows(published, "support") ?? [];
		expect(
			sector.every((feature) =>
				matchesMarketCategory(pointProperties(feature).kind, [
					"cafe",
					"restaurant",
					"hotel",
					"tourism",
				]),
			),
		).toBe(true);
		expect(
			support.every((feature) =>
				["education", "lodging", "tourism"].includes(
					poiGroup(pointProperties(feature).kind),
				),
			),
		).toBe(true);
		// 318 cafés, 407 restaurants, 151 hotels and 262 tourism rows city-wide.
		expect(sector).toHaveLength(1138);
		// Education, lodging and tourism groups: 635 rows.
		expect(support).toHaveLength(635);
	});

	test("the published files keep the audited totals", () => {
		expect(matrixRows(published, "poi")).toHaveLength(2935);
		expect(
			(matrixRows(published, "poi") ?? []).filter(
				(feature) => pointProperties(feature).name !== "",
			),
		).toHaveLength(1750);
		expect(matrixRows(published, "sample")).toHaveLength(968);
		expect(boundaries.features).toHaveLength(40);
		expect(streets.features).toHaveLength(30444);
		const sites = matrixRows(published, "sample") ?? [];
		expect(
			sites.filter(
				(feature) => feature.properties?.siteType === "overture-place",
			),
		).toHaveLength(951);
		expect(
			sites.filter((feature) => feature.properties?.siteType === "osm-company"),
		).toHaveLength(17);
		// 970 rows minus the two OSM rows flagged for review.
		expect(
			published.companies?.features.filter(
				(feature) => pointProperties(feature).sample === false,
			),
		).toHaveLength(2);
	});

	test("a review row is never a business site and no row is a legal entity", () => {
		const sites = published.companies?.features ?? [];
		const review = sites.filter(
			(feature) => pointProperties(feature).sample === false,
		);
		for (const feature of review)
			expect(matrixMetricCountOf("sample", feature)).toBe(false);
		expect(sharedDefinitions.vi.legalEntity).toContain("pháp nhân");
		expect(sharedDefinitions.en.legalEntity).toContain("legal entity");
	});

	test("Thuận Hóa: 977 POI rows, 636 named, 235 sample sites", () => {
		const rows = inWard(published, "19789");
		expect(rows).toHaveLength(977);
		expect(
			rows.filter((feature) => pointProperties(feature).name !== ""),
		).toHaveLength(636);
		expect(
			(published.companies?.features ?? []).filter(
				(feature) =>
					pointProperties(feature).ward === "19789" &&
					pointProperties(feature).sample !== false,
			),
		).toHaveLength(235);
	});
});

describe("tourism: one rule, two taxonomies", () => {
	test("the market category adds museums and landmarks to the tourism group", () => {
		const points = published.pois?.features ?? [];
		const category = points.filter((feature) =>
			matchesMarketCategory(pointProperties(feature).kind, ["tourism"]),
		);
		const group = points.filter(
			(feature) => poiGroup(pointProperties(feature).kind) === "tourism",
		);
		expect(category).toHaveLength(262);
		expect(group).toHaveLength(236);
	});

	test("Mọt's 1 km circle: 21 category points, 20 group points, one museum row", () => {
		const centre = { lon: 107.5983449, lat: 16.4695754 };
		const radiusKm = 1;
		// The competitor rule every table and the AI use: the market category.
		const counted = competitorsWithin(published, "tourism", centre, radiusKm);
		expect(counted).toHaveLength(21);
		const group = (published.pois?.features ?? []).filter((feature) => {
			if (poiGroup(pointProperties(feature).kind) !== "tourism") return false;
			const coordinates = coordinatesOf(feature);
			return (
				coordinates !== null && distanceKm(centre, coordinates) <= radiusKm
			);
		});
		expect(group).toHaveLength(20);
		const extra = counted.filter(
			(feature) => !group.some((row) => pointProperties(row).id === feature.id),
		);
		expect(extra.map((feature) => feature.id)).toEqual(["way/118540998"]);
		expect(extra[0].kind).toBe("museum");
		// 979.49 m: inside the circle, so not a rounding bound either way.
		expect(extra[0].distanceKm).toBeCloseTo(0.97949, 4);
	});

	test("a museum is a sector competitor, never a support service", () => {
		const museum = {
			type: "Feature",
			properties: { id: "way/1", name: "", kind: "museum", ward: "19789" },
			geometry: { type: "Point", coordinates: [107.5, 16.4] },
		} as GeoJSON.Feature;
		expect(matrixMetricCountOf("sector", museum)).toBe(true);
		expect(matrixMetricCountOf("support", museum)).toBe(false);
		// The industry list keeps the tourism category this module counts.
		expect(industries).toContain("tourism");
	});
});

describe("shared definitions", () => {
	test("both locales state the count rules and the population split", () => {
		const vi = sharedDefinitions.vi;
		const en = sharedDefinitions.en;
		expect(vi.coverage).toContain("không phải độ tin cậy");
		expect(en.coverage).toContain("not confidence");
		expect(vi.population).toContain("niên giám");
		expect(vi.population).toContain("hồ sơ sắp xếp");
		expect(en.population).toContain("Yearbook");
		expect(en.population).toContain("reorganisation");
		expect(vi.screening).toContain("sàng lọc");
		expect(en.screening).toContain("neutral screen");
	});
});
