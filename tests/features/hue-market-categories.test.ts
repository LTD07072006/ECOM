import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { workspaceCopy } from "../../src/features/hue/hue-workspace-copy";
import { MarketLegend } from "../../src/features/hue/HueMap";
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
} from "../../src/features/hue/points";
import {
	wemapCategoryColorExpression,
	wemapPinRadius,
} from "../../src/features/hue/wemap-map";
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

	test("the colour expression paints exactly the category kinds", () => {
		const expression = wemapCategoryColorExpression() as unknown[];
		expect(expression[0]).toBe("match");
		expect(expression[1]).toEqual(["get", "kind"]);
		const pairs = expression.slice(2, -1);
		expect(pairs).toHaveLength(
			2 *
				marketCategories.reduce(
					(total, category) => total + category.kinds.length,
					0,
				),
		);
		for (const category of marketCategories)
			for (const kind of category.kinds) {
				const at = pairs.indexOf(kind);
				expect(at).toBeGreaterThanOrEqual(0);
				expect(pairs[at + 1]).toBe(category.color);
				expect(marketCategoryOf(kind)).toBe(category.id);
			}
		// Anything else keeps the neutral POI dot.
		expect(expression.at(-1)).toBe(colors.pois);
		// A fixed screen size, not a zoom interpolation, so a pin never grows.
		expect(typeof wemapPinRadius).toBe("number");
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
