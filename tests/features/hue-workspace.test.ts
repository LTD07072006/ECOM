import { describe, expect, test } from "bun:test";
import type { Layer, Selection } from "../../src/features/hue/model";
import {
	collectionsFromLoad,
	coordinatesLabel,
	countFeaturesByWard,
	featureProperties,
	type LoadMap,
	osmHref,
	wardDetail,
} from "../../src/features/hue/workspace-data";
import {
	buildSearchIndex,
	isSelectionVisible,
	normalizeText,
	reconcileAlleyFilter,
	reconcileSelection,
	roadsForDisplay,
	type SearchKind,
	searchResults,
	stepIndex,
	toggleLayer,
} from "../../src/features/hue/workspace-search";

const ward = (
	id: string,
	name: string,
	code: string,
	population: number,
	areaKm2: number,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Polygon", coordinates: [] },
	properties: { id, name, code, population, areaKm2, pcode: `VNM.011.${code}` },
});

const point = (
	kind: "pois" | "companies",
	id: string,
	name: string,
	lon: number,
	lat: number,
	wardCode: string,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Point", coordinates: [lon, lat] },
	properties: {
		id,
		name,
		kind: kind === "pois" ? "shop" : "company",
		ward: wardCode,
	},
});

const line = (
	id: string,
	name: string,
	kind: string,
	alley: boolean,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "LineString", coordinates: [] },
	properties: { id, name, kind, alley },
});

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

const collections = {
	wards: collection([
		ward("w1", "Phú Hội", "11635", 21_480, 1.4),
		ward("w2", "A Lưới", "11700", 52_000, 1_225.3),
	]),
	roads: collection([
		line("way/1", "Đường Nguyễn Huệ", "residential", false),
		line("way/2", "Kiệt 12 Nguyễn Huệ", "service", true),
		line("way/3", "", "service", true),
	]),
	pois: collection([
		point("pois", "node/10", "Chợ Đông Ba", 107.5795, 16.4796, "11635"),
		point("pois", "node/11", "Điểm không tên", 107.58, 16.48, "11635"),
	]),
	companies: collection([
		point(
			"companies",
			"node/20",
			"Công ty Tôn thép Huế",
			107.6,
			16.47,
			"11635",
		),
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

describe("normalizeText", () => {
	test("drops Vietnamese tones and đ", () => {
		expect(normalizeText("Phú Hội")).toBe("phu hoi");
		expect(normalizeText("ĐỒNG BA")).toBe("dong ba");
		expect(normalizeText("  A  Lưới ")).toBe("a luoi");
	});
});

describe("searchResults", () => {
	const index = buildSearchIndex(collections, allVisible);

	test("is accent-insensitive and ranks prefix matches first", () => {
		const hits = searchResults(index, "phu hoi");
		expect(hits[0]?.name).toBe("Phú Hội");
		expect(hits[0]?.kind).toBe("wards");
		expect(hits.every((hit) => hit.kind === "wards")).toBe(true);
	});

	test("finds a unit by exact administrative code", () => {
		expect(searchResults(index, "11635").map((r) => r.name)).toEqual([
			"Phú Hội",
		]);
	});

	test("finds roads and companies by unaccented query", () => {
		const roads = searchResults(index, "kiet 12");
		expect(roads.map((hit) => hit.name)).toEqual(["Kiệt 12 Nguyễn Huệ"]);
		const companies = searchResults(index, "ton thep");
		expect(companies[0]?.kind).toBe("companies");
	});

	test("never returns unnamed features or hidden layers", () => {
		const names = index.map((hit) => hit.name);
		expect(names).not.toContain("");
		const hidden = buildSearchIndex(collections, {
			...allVisible,
			companies: false,
		});
		expect(hidden.some((hit) => hit.kind === "companies")).toBe(false);
	});

	test("search kind stays a dataset key", () => {
		const kind: SearchKind = "pois";
		expect(kind).toBe("pois");
	});
});

describe("roadsForDisplay", () => {
	test("keeps every segment by default", () => {
		expect(roadsForDisplay(collections, false).features).toHaveLength(3);
	});

	test("named-alley filter drops unnamed lanes and ordinary roads", () => {
		const filtered = roadsForDisplay(collections, true);
		expect(filtered.features).toHaveLength(1);
		expect(featureProperties(filtered.features[0]).name).toBe(
			"Kiệt 12 Nguyễn Huệ",
		);
	});
});

describe("ward detail", () => {
	test("counts only points carrying the ward code", () => {
		const counts = countFeaturesByWard(collections.pois);
		expect(counts.get("11635")).toBe(2);
		expect(countFeaturesByWard(collections.pois)).toBe(counts);
		expect(
			countFeaturesByWard({ ...collections.pois, features: [] }).size,
		).toBe(0);
		const detail = wardDetail(collections.wards.features[0], collections);
		expect(detail.name).toBe("Phú Hội");
		expect(detail.population).toBe(21_480);
		expect(detail.pois).toBe(2);
		expect(detail.companies).toBe(1);
		expect(detail.hasPoints).toBe(true);
	});

	test("reports a ward with no linked points", () => {
		const detail = wardDetail(collections.wards.features[1], collections);
		expect(detail.hasPoints).toBe(false);
		expect(detail.pois).toBe(0);
	});
});

describe("selection and visibility", () => {
	const selection: Selection = {
		dataset: "companies",
		feature: collections.companies.features[0],
	};

	test("clears a selection whose layer was switched off", () => {
		expect(isSelectionVisible(selection, allVisible)).toBe(true);
		const off = { ...allVisible, companies: false };
		expect(isSelectionVisible(selection, off)).toBe(false);
		expect(reconcileSelection(selection, off)).toBeNull();
		expect(toggleLayer(allVisible, "companies").companies).toBe(false);
	});

	test("ward fill and boundary are independent selection targets", () => {
		const ward: Selection = {
			dataset: "wards",
			feature: collections.wards.features[0],
		};
		const fillOnly = { ...allVisible, wards: false };
		expect(reconcileSelection(ward, fillOnly)).toBe(ward);
		expect(
			buildSearchIndex(collections, fillOnly).some(
				(item) => item.kind === "wards",
			),
		).toBe(true);
		expect(
			reconcileSelection(ward, { ...fillOnly, population: false }),
		).toBeNull();
	});

	test("drops a road the named-alley filter hides", () => {
		const ordinary: Selection = {
			dataset: "roads",
			feature: collections.roads.features[0],
		};
		const alley: Selection = {
			dataset: "roads",
			feature: collections.roads.features[1],
		};
		expect(reconcileAlleyFilter(ordinary, true)).toBeNull();
		expect(reconcileAlleyFilter(alley, true)).toBe(alley);
		expect(reconcileAlleyFilter(ordinary, false)).toBe(ordinary);
		expect(reconcileAlleyFilter(selection, true)).toBe(selection);
	});

	test("keeps the selection when another layer changes", () => {
		expect(
			reconcileSelection(selection, toggleLayer(allVisible, "roads")),
		).toBe(selection);
	});
});

describe("osm and coordinate helpers", () => {
	test("builds OSM links only for node/way/relation ids", () => {
		expect(osmHref("node/123")).toBe("https://www.openstreetmap.org/node/123");
		expect(osmHref("way/9")).toBe("https://www.openstreetmap.org/way/9");
		expect(osmHref("11635")).toBeNull();
		expect(osmHref("")).toBeNull();
	});

	test("labels coordinates as lat, lon and ignores non-points", () => {
		expect(coordinatesLabel(collections.companies.features[0])).toBe(
			"16.47000, 107.60000",
		);
		expect(coordinatesLabel(collections.wards.features[0])).toBeNull();
	});
});

describe("independent load state", () => {
	test("keeps ready files when a sibling file fails", () => {
		const loads: LoadMap = {
			wards: { status: "ready", value: collections.wards },
			roads: { status: "failed", message: "HTTP 404" },
			pois: { status: "loading" },
		};
		expect(Object.keys(collectionsFromLoad(loads))).toEqual(["wards"]);
	});
});

describe("keyboard stepping", () => {
	test("wraps at both ends and handles empty lists", () => {
		expect(stepIndex(-1, 1, 3)).toBe(0);
		expect(stepIndex(2, 1, 3)).toBe(0);
		expect(stepIndex(0, -1, 3)).toBe(2);
		expect(stepIndex(-1, -1, 3)).toBe(2);
		expect(stepIndex(0, 1, 0)).toBe(-1);
	});
});
