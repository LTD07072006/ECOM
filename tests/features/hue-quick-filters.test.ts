import { describe, expect, test } from "bun:test";
import {
	matchesQuickFilter,
	quickFilterBounds,
	quickFilterCounts,
	quickFilterData,
	quickFilterEntries,
	quickFilters,
	searchResultSight,
	searchRowGlyph,
} from "../../src/features/hue/hue-quick-filters";
import type { Data, Layer } from "../../src/features/hue/model";
import {
	poiAnchoredSights,
	sightById,
	sights,
} from "../../src/features/hue/sights-data";
import { wemapBounds } from "../../src/features/hue/wemap-map";
import {
	buildHueIndex,
	searchHue,
} from "../../src/features/hue/workspace-search";

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

const poi = (
	id: string,
	name: string,
	kind: string,
	lon = 107.58,
	lat = 16.47,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Point", coordinates: [lon, lat] },
	properties: { id, name, kind, ward: "19753", address: null },
});

/** A published sight: its POI id is the catalog anchor, so the chip can find it. */
const publishedSight = poi(
	"way/172657562",
	"Ngọ Môn",
	"attraction",
	107.578,
	16.473,
);

const data: Data = {
	city: collection([
		{
			type: "Feature",
			geometry: { type: "Polygon", coordinates: [] },
			properties: { id: "46", name: "Thành phố Huế" },
		},
	]),
	wards: collection([
		{
			type: "Feature",
			geometry: { type: "Polygon", coordinates: [] },
			properties: { id: "19753", name: "Phường Phú Xuân", code: "19753" },
		},
	]),
	roads: collection([
		{
			type: "Feature",
			geometry: {
				type: "LineString",
				coordinates: [
					[107.5, 16.4],
					[107.51, 16.4],
				],
			},
			properties: { id: "way/1", name: "Cầu Phú Xuân", kind: "residential" },
		},
	]),
	pois: collection([
		poi("node/1", "Cafe 116", "cafe", 107.5, 16.4),
		poi("node/2", "Cà phê 2N", "cafe", 107.6, 16.5),
		poi("node/3", "Nhà hàng Bốn Mùa", "restaurant", 107.57, 16.46),
		poi("node/4", "Khách sạn Hương Giang", "hotel", 107.58, 16.47),
		publishedSight,
		poi("node/6", "Tiệm tạp hóa", "shop"),
	]),
	companies: collection([
		poi("node/20", "Công ty TNHH Mỹ Hoàng", "company", 107.6, 16.48),
	]),
};

const allVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

const index = buildHueIndex(data, allVisible);

describe("quickFilters", () => {
	test("offers the five one-tap filters in spec order, in both languages", () => {
		expect(quickFilters.map((chip) => chip.id)).toEqual([
			"cafe",
			"restaurant",
			"hotel",
			"sights",
			"companies",
		]);
		for (const chip of quickFilters) {
			expect(chip.glyph.length).toBeGreaterThan(0);
			expect(chip.label.vi.length).toBeGreaterThan(0);
			expect(chip.label.en.length).toBeGreaterThan(0);
			expect(chip.label.vi).not.toBe(chip.label.en);
		}
	});

	test("counts each chip from the points on screen, and sights from the catalogue", () => {
		const counts = quickFilterCounts(data);
		expect(counts.cafe).toBe(2);
		expect(counts.restaurant).toBe(1);
		expect(counts.hotel).toBe(1);
		expect(counts.companies).toBe(1);
		// The catalogue is the source: discovery-only anchors are counted although
		// the POI layer cannot draw them, so a new catalogued sight moves the count.
		expect(counts.sights).toBe(sights.length);
		expect(counts.sights).toBeGreaterThan(poiAnchoredSights.length);
	});

	test("counts zero when a layer is not loaded", () => {
		const counts = quickFilterCounts({ pois: data.pois });
		expect(counts.companies).toBe(0);
		expect(counts.cafe).toBe(2);
	});
});

describe("matchesQuickFilter", () => {
	test("matches a published sight but never a discovery-only label point", () => {
		expect(matchesQuickFilter(publishedSight, "sights")).toBe(true);
		expect(matchesQuickFilter(poi("node/9", "Chợ", "shop"), "sights")).toBe(
			false,
		);
		const extra = sightById("ky-dai");
		expect(extra).not.toBeNull();
		expect(extra?.anchor.inPois).toBe(false);
	});

	test("follows the documented market category rule for the three industries", () => {
		expect(matchesQuickFilter(poi("n", "x", "cafe"), "cafe")).toBe(true);
		expect(matchesQuickFilter(poi("n", "x", "restaurant"), "cafe")).toBe(false);
		expect(matchesQuickFilter(poi("n", "Cà phê", "fuel"), "cafe")).toBe(false);
	});
});

describe("quickFilterData", () => {
	test("returns the same object when no chip is pressed", () => {
		expect(quickFilterData(data, null)).toBe(data);
	});

	test("keeps only the chosen industry and never touches the other layers", () => {
		const view = quickFilterData(data, "cafe");
		expect(view.pois?.features.map((f) => f.properties?.name)).toEqual([
			"Cafe 116",
			"Cà phê 2N",
		]);
		expect(view.companies?.features).toHaveLength(0);
		expect(view.wards).toBe(data.wards);
		expect(view.roads).toBe(data.roads);
		expect(view.city).toBe(data.city);
		// The source layers the analysis reads stay as they were.
		expect(data.pois?.features).toHaveLength(6);
		expect(data.companies?.features).toHaveLength(1);
	});

	test("shows the published sight points only, never the discovery-only anchors", () => {
		const view = quickFilterData(data, "sights");
		expect(view.pois?.features.map((f) => f.properties?.id)).toEqual([
			"way/172657562",
		]);
		expect(
			view.pois?.features.some((f) => f.properties?.discoveryOnly),
		).toBeFalsy();
	});

	test("shows business points alone for the company chip", () => {
		const view = quickFilterData(data, "companies");
		expect(view.pois?.features).toHaveLength(0);
		expect(view.companies?.features).toHaveLength(1);
	});

	test("a chip that matches nothing leaves an empty, not a missing, layer", () => {
		const view = quickFilterData({ wards: data.wards }, "cafe");
		expect(view.pois).toEqual({ type: "FeatureCollection", features: [] });
		expect(view.wards).toBe(data.wards);
	});
});

describe("quickFilterEntries", () => {
	test("narrows the search index to the pressed chip", () => {
		expect(
			quickFilterEntries(index, "cafe").map((entry) => entry.name),
		).toEqual(["Cafe 116", "Cà phê 2N"]);
		expect(
			quickFilterEntries(index, "companies").map((entry) => entry.role),
		).toEqual(["companies"]);
	});

	test("lists the whole sight catalogue, discovery-only anchors included", () => {
		const rows = quickFilterEntries(index, "sights");
		const published = rows.filter(
			(entry) => !entry.feature.properties?.discoveryOnly,
		);
		const extras = rows.filter(
			(entry) => entry.feature.properties?.discoveryOnly,
		);
		// One published sight sits in the fixture; the catalogue adds the eight
		// anchors the POI layer cannot hold, so the list is catalogue-sized, not
		// layer-sized.
		expect(published.map((entry) => entry.name)).toEqual(["Ngọ Môn"]);
		expect(extras.map((entry) => entry.feature.properties?.id).sort()).toEqual([
			"cung-an-dinh",
			"dien-hon-chen",
			"doi-vong-canh",
			"ga-hue",
			"ky-dai",
			"lang-dong-khanh",
			"lang-minh-mang",
			"lang-tu-duc",
		]);
		expect(rows).toHaveLength(
			published.length + (sights.length - poiAnchoredSights.length),
		);
	});

	test("browses a chip with an empty query without a typed word", () => {
		const page = searchHue(quickFilterEntries(index, "sights"), "", {
			scope: "pois",
		});
		expect(page.total).toBe(quickFilterEntries(index, "sights").length);
		expect(page.total).toBeGreaterThan(2);
	});

	test("leaves the index alone when no chip is pressed", () => {
		expect(quickFilterEntries(index, null)).toBe(index);
	});
});

describe("quickFilterBounds", () => {
	test("frames the points the chip draws", () => {
		const bounds = quickFilterBounds(data, "cafe");
		expect(bounds).toEqual([107.5, 16.4, 107.6, 16.5]);
		expect(quickFilterBounds(data, "companies")).toEqual(
			wemapBounds(data.companies),
		);
	});

	test("frames the published sights, not a catalogued anchor off the map", () => {
		expect(quickFilterBounds(data, "sights")).toEqual(
			wemapBounds(quickFilterData(data, "sights").pois),
		);
	});

	test("reports nothing to frame for an empty result", () => {
		expect(quickFilterBounds({ pois: collection([]) }, "cafe")).toBeNull();
		expect(quickFilterBounds({}, "companies")).toBeNull();
	});
});

describe("result rows", () => {
	test("finds the catalogue record behind a sight row, in either language", () => {
		const row = quickFilterEntries(index, "sights").find(
			(entry) => entry.feature.properties?.id === "ky-dai",
		);
		expect(row).toBeDefined();
		expect(searchResultSight(row as never)?.name.vi).toContain("Kỳ Đài");
		expect(
			searchResultSight(index.find((e) => e.name === "Cafe 116") as never),
		).toBeNull();
	});

	test("gives every row a glyph a reader can tell apart", () => {
		const byName = (name: string) =>
			searchRowGlyph(index.find((entry) => entry.name === name) as never);
		expect(byName("Cafe 116")).toBe("☕");
		expect(byName("Nhà hàng Bốn Mùa")).toBe("🍜");
		expect(byName("Khách sạn Hương Giang")).toBe("🏨");
		expect(byName("Ngọ Môn")).toBe("⛩");
		expect(byName("Công ty TNHH Mỹ Hoàng")).toBe("🏢");
		expect(byName("Phường Phú Xuân")).toBe("🏘");
		expect(byName("Cầu Phú Xuân")).toBe("🛣");
	});
});
