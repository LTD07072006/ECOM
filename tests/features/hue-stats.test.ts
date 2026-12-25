import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Data, Selection } from "../../src/features/hue/model";
import { ScopeStats } from "../../src/features/hue/ScopeStats";
import {
	type Bounds,
	boundsFromMap,
	featureBounds,
	fileFigures,
	isNarrowed,
	type StatFigure,
	type StatKey,
	scopeFigures,
	touchesBounds,
	viewportEvent,
	viewportFigures,
	wardFigures,
	wardRoadTotals,
} from "../../src/features/hue/scope-stats";
import type { WemapMap } from "../../src/features/hue/wemap-map";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

/** Codes must be five digits: the road layer only keeps `\d{5}` ward keys. */
const A = "00001";
const B = "00002";

const square: GeoJSON.Position[][] = [
	[
		[107.5, 16.4],
		[107.6, 16.4],
		[107.6, 16.5],
		[107.5, 16.5],
		[107.5, 16.4],
	],
];

function ward(
	code: string,
	name: string,
	population?: number,
	areaKm2?: number,
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: { type: "Polygon", coordinates: square },
		properties: {
			id: code,
			name,
			code,
			...(population === undefined ? {} : { population }),
			...(areaKm2 === undefined ? {} : { areaKm2 }),
		},
	};
}

function point(
	kind: "pois" | "companies",
	id: string,
	wardCode: string,
	extra: Record<string, unknown> = {},
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: { type: "Point", coordinates: [107.55, 16.45] },
		properties: {
			id,
			name: id,
			kind: kind === "pois" ? "cafe" : "company",
			ward: wardCode,
			...extra,
		},
	};
}

function line(
	id: string,
	wardMeters: Record<string, number>,
	coordinates: GeoJSON.Position[] = [
		[107.51, 16.41],
		[107.52, 16.42],
	],
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: { type: "LineString", coordinates },
		properties: { id, name: id, kind: "residential", alley: false, wardMeters },
	};
}

function byKey(figures: StatFigure[], key: StatKey): StatFigure {
	const figure = figures.find((item) => item.key === key);
	if (!figure) throw new Error(`no figure ${key}`);
	return figure;
}

const provinces: Data = {
	wards: collection([
		ward(A, "Phường A", 100, 10),
		ward(B, "Xã B", undefined, 5),
	]),
	roads: collection([
		line("r1", { [A]: 100 }),
		line("r2", { [A]: 50, [B]: 50 }),
		line("r3", { [B]: 80 }),
	]),
	pois: collection([point("pois", "p1", A), point("pois", "p2", B)]),
	companies: collection([
		point("companies", "c1", A, { sample: true }),
		point("companies", "c2", A, { sample: false, verification: "review" }),
	]),
};

describe("whole published file", () => {
	test("counts features once and separates the sample from its review rows", () => {
		const figures = fileFigures(provinces);
		expect(figures.map((figure) => figure.key)).toEqual([
			"population",
			"units",
			"roads",
			"pois",
			"companies",
		]);
		expect(byKey(figures, "population").value).toBe(100);
		expect(byKey(figures, "population").missing).toBe(1);
		expect(byKey(figures, "units").value).toBe(2);
		// Three segments, not four: r2 crosses a and b but is one segment.
		expect(byKey(figures, "roads").value).toBe(3);
		expect(byKey(figures, "pois").value).toBe(2);
		expect(byKey(figures, "companies").value).toBe(1);
		expect(byKey(figures, "companies").excluded).toBe(1);
	});

	test("keeps unavailable, empty and a measured zero apart", () => {
		const absent = fileFigures({});
		for (const figure of absent) {
			expect(figure.status).toBe("unavailable");
			expect(figure.value).toBeNull();
		}

		const present = fileFigures({
			wards: collection([]),
			roads: collection([]),
			pois: collection([]),
			companies: collection([]),
		});
		// A loaded layer with nothing in scope: words, not a figure.
		expect(byKey(present, "units").status).toBe("empty");
		expect(byKey(present, "pois").status).toBe("empty");
		expect(byKey(present, "companies").status).toBe("empty");
		// A road layer with nothing in the area is a measured zero.
		expect(byKey(present, "roads").status).toBe("value");
		expect(byKey(present, "roads").value).toBe(0);
	});
});

describe("narrowed scope", () => {
	const narrowed: Data = {
		...provinces,
		wards: collection([ward(A, "Phường A", 100, 10)]),
		pois: collection([point("pois", "p1", A)]),
		companies: collection([point("companies", "c1", A, { sample: true })]),
	};

	test("detects a narrowed scope and an untouched one", () => {
		expect(isNarrowed(provinces, narrowed)).toBe(true);
		expect(isNarrowed(provinces, provinces)).toBe(false);
	});

	test("keeps the whole-file figure as a reference, never as a sum", () => {
		const figures = scopeFigures(provinces, narrowed);
		expect(byKey(figures, "population").value).toBe(100);
		// The same figure in both scopes needs no second number beside it.
		expect(byKey(figures, "population").total).toBeNull();
		expect(byKey(figures, "units").value).toBe(1);
		expect(byKey(figures, "units").total).toBe(2);
		expect(byKey(figures, "pois").value).toBe(1);
		expect(byKey(figures, "pois").total).toBe(2);
	});

	test("an unnarrowed scope carries no reference figure", () => {
		for (const figure of scopeFigures(provinces, provinces))
			expect(figure.total).toBeNull();
	});
});

describe("selected ward", () => {
	const phuXuan = ward("19753", "Phường Phú Xuân", 130_247, 10.38);

	test("reads population, area and density from the published profile", () => {
		const figures = wardFigures(
			{ ...provinces, wards: collection([phuXuan]) },
			phuXuan,
		);
		expect(byKey(figures, "population").value).toBe(130_247);
		expect(byKey(figures, "area").value).toBe(10.38);
		expect(byKey(figures, "density").value).toBeCloseTo(12_548, 0);
		expect(byKey(figures, "density").decimals).toBe(0);
	});

	test("never divides by a zero or missing area", () => {
		const zero = ward("z", "Xã Z", 500, 0);
		const figures = wardFigures({ wards: collection([zero]) }, zero);
		expect(byKey(figures, "density").status).toBe("unavailable");
		expect(byKey(figures, "density").value).toBeNull();
		const bare = ward("n", "Xã N");
		expect(
			byKey(wardFigures({ wards: collection([bare]) }, bare), "population")
				.status,
		).toBe("unavailable");
	});

	test("counts road segments by wardMeters, once per segment", () => {
		// r1 is entirely in a, r2 is half in a and half in b, r3 is only in b.
		const totals = wardRoadTotals(provinces.roads) as Map<
			string,
			{ segments: number; metres: number }
		>;
		expect(totals.get(A)).toEqual({ segments: 2, metres: 150 });
		expect(totals.get(B)).toEqual({ segments: 2, metres: 130 });
		// Cached per collection: the 30,444-segment pass happens once.
		expect(wardRoadTotals(provinces.roads)).toBe(totals);
		// The city figure stays three segments; the two per-ward rows never add.
		expect(byKey(fileFigures(provinces), "roads").value).toBe(3);
		const figures = wardFigures(provinces, ward(A, "Phường A", 100, 10));
		expect(byKey(figures, "roads").value).toBe(2);
	});

	test("treats a road layer without clipped lengths as unknown", () => {
		expect(wardRoadTotals(collection([line("r", {})]))).toBeNull();
		expect(
			byKey(
				wardFigures(
					{ ...provinces, roads: collection([line("r", {})]) },
					ward(A, "Phường A", 100, 10),
				),
				"roads",
			).status,
		).toBe("unavailable");
	});

	test("states an absent company sample instead of a zero", () => {
		const figures = wardFigures(
			{
				...provinces,
				companies: collection([point("companies", "c2", A, { sample: false })]),
			},
			ward(B, "Xã B", 200, 5),
		);
		expect(byKey(figures, "companies").status).toBe("empty");
		expect(byKey(figures, "companies").value).toBe(0);
		const reviewOnly = wardFigures(
			{
				...provinces,
				companies: collection([point("companies", "c2", B, { sample: false })]),
			},
			ward(B, "Xã B", 200, 5),
		);
		expect(byKey(reviewOnly, "companies").excluded).toBe(1);
	});
});

describe("viewport", () => {
	const inside: Bounds = {
		west: 107.5,
		south: 16.4,
		east: 107.56,
		north: 16.46,
	};
	const elsewhere: Bounds = {
		west: 107.9,
		south: 16.8,
		east: 108,
		north: 16.9,
	};

	test("counts only what the camera touches", () => {
		const figures = viewportFigures(provinces, inside);
		expect(byKey(figures, "roads").value).toBe(3);
		expect(byKey(figures, "pois").value).toBe(2);
		expect(byKey(figures, "companies").value).toBe(1);
		expect(byKey(figures, "companies").excluded).toBe(1);
	});

	test("has no figure at all before the map draws", () => {
		for (const figure of viewportFigures(provinces, null))
			expect(figure.status).toBe("unavailable");
	});

	test("a measured zero stays a zero, an empty sample reads as words", () => {
		const figures = viewportFigures(provinces, elsewhere);
		expect(byKey(figures, "roads").status).toBe("value");
		expect(byKey(figures, "roads").value).toBe(0);
		expect(byKey(figures, "pois").status).toBe("empty");
		expect(byKey(figures, "companies").status).toBe("empty");
	});

	test("counts a geometry whose box meets the camera without a vertex inside", () => {
		// A long segment that crosses the rectangle, both ends outside it.
		const crossing = line("cross", { [A]: 100 }, [
			[107.4, 16.43],
			[107.7, 16.43],
		]);
		expect(touchesBounds(crossing, inside)).toBe(true);
		const away = line("away", { [A]: 100 }, [
			[107.9, 16.8],
			[108, 16.9],
		]);
		expect(touchesBounds(away, inside)).toBe(false);
		expect(featureBounds(away)).toEqual([107.9, 16.8, 108, 16.9]);
		expect(featureBounds(away)).toBe(featureBounds(away));
		expect(
			featureBounds({ type: "Feature", properties: {} } as GeoJSON.Feature),
		).toBeNull();
	});

	test("reads the rectangle from the live map", () => {
		const bounds = {
			getWest: () => 107.5,
			getSouth: () => 16.4,
			getEast: () => 107.6,
			getNorth: () => 16.5,
		};
		const map = { getBounds: () => bounds } as unknown as WemapMap;
		expect(boundsFromMap(map)).toEqual({
			west: 107.5,
			south: 16.4,
			east: 107.6,
			north: 16.5,
		});
		expect(boundsFromMap(null)).toBeNull();
		expect(
			boundsFromMap({ getBounds: () => undefined } as unknown as WemapMap),
		).toBeNull();
		// An antimeridian wrap is out of scope for this study and reads as no map.
		expect(
			boundsFromMap({
				getBounds: () => ({
					getWest: () => 179,
					getSouth: () => -1,
					getEast: () => -179,
					getNorth: () => 1,
				}),
			} as unknown as WemapMap),
		).toBeNull();
	});

	test("recomputes on moveend only, never on a pointer move", () => {
		expect(viewportEvent).toBe("moveend");
	});
});

/* --------------------------------------------------------------- real file */

const dir = join(import.meta.dir, "../../public/hue");

function published(name: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(dir, name), "utf8"),
	) as GeoJSON.FeatureCollection;
}

const real: Data = {
	city: published("city.geojson"),
	wards: published("wards.geojson"),
	roads: published("roads.geojson"),
	pois: published("pois.geojson"),
	companies: published("companies.geojson"),
};

const phuXuanFeature = (real.wards?.features ?? []).find(
	(feature) => feature.properties?.code === "19753",
);

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

function renderStats(
	locale: Locale,
	props: {
		raw?: Data;
		data?: Data;
		selection?: Selection | null;
		map?: WemapMap | null;
		onReset?: () => void;
	},
): string {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale },
			createElement(ScopeStats, {
				raw: props.raw ?? real,
				data: props.data ?? real,
				mapData: props.data ?? real,
				selection: props.selection ?? null,
				map: props.map ?? null,
				onReset: props.onReset ?? (() => undefined),
			}),
		),
	);
}

describe("the published Huế file", () => {
	test("whole city figures match the published layers", () => {
		const figures = fileFigures(real);
		expect(byKey(figures, "population").value).toBe(1_432_986);
		expect(byKey(figures, "population").missing).toBe(0);
		expect(byKey(figures, "units").value).toBe(40);
		expect(byKey(figures, "roads").value).toBe(30_444);
		expect(byKey(figures, "pois").value).toBe(2_935);
		expect(byKey(figures, "companies").value).toBe(772);
		expect(byKey(figures, "companies").excluded).toBe(179);
	});

	test("Phú Xuân reads its own profile, then the reset restores the city", () => {
		if (!phuXuanFeature) throw new Error("Phường Phú Xuân is not published");
		const selection: Selection = { dataset: "wards", feature: phuXuanFeature };
		const figures = wardFigures(real, selection.feature);
		expect(byKey(figures, "population").value).toBe(130_247);
		expect(byKey(figures, "area").value).toBe(10.38);
		expect(byKey(figures, "density").value).toBeCloseTo(12_548, 0);
		expect(byKey(figures, "pois").value).toBe(488);
		expect(byKey(figures, "companies").value).toBe(121);
		expect(byKey(figures, "roads").value).toBe(1_968);

		// Reset, i.e. no selection and no filter, is the whole city again.
		const reset = renderStats("vi", {});
		expect(reset).toContain("Toàn bộ tệp công bố");
		expect(reset).toContain("1.432.986");
		expect(reset).not.toContain("Về toàn thành phố");
	});
});

describe("the statistics row", () => {
	test("the reference sample excludes review candidates without narrowing the whole city", () => {
		const companies = real.companies?.features.filter(
			(f) => f.properties?.sample,
		);
		expect(companies).toHaveLength(772);
		const html = renderStats("vi", {
			data: { ...real, companies: collection(companies ?? []) },
		});
		expect(html).toContain("Toàn bộ tệp công bố");
		expect(html).toContain("Không tính 179 điểm đang rà soát");
	});
	test("renders the whole city in Vietnamese", () => {
		const html = renderStats("vi", {});
		expect(html).toContain("Thống kê theo phạm vi");
		expect(html).toContain("1.432.986");
		expect(html).toContain("30.444");
		expect(html).toContain("2.935");
		expect(html).toContain("772");
		expect(html).toContain("Không tính 179 điểm đang rà soát");
		expect(html).toContain("Trong khung nhìn: chưa có bản đồ");
		expect(html).toContain("không quy đổi dân số");
	});

	test("renders the whole city in English", () => {
		const html = renderStats("en", {});
		expect(html).toContain("Scope statistics");
		expect(html).toContain("Whole published file");
		expect(html).toContain("1,432,986");
		expect(html).toContain("30,444");
		expect(html).toContain("2,935");
		expect(html).toContain("179 review points left out");
		expect(html).toContain("In view: no map yet");
	});

	test("selected unit keeps its population, counts filtered places and shows the published denominator", () => {
		if (!phuXuanFeature) throw new Error("missing Phú Xuân");
		const html = renderStats("vi", {
			data: {
				...real,
				pois: collection(
					real.pois?.features.filter((f) => f.properties?.kind === "cafe") ??
						[],
				),
			},
			selection: { dataset: "wards", feature: phuXuanFeature },
		});
		expect(html).toContain("130.247");
		expect(html).toContain(">80</span>");
		expect(html).toContain("/ 488");
	});
	test("renders the selected ward and its sample limitation, bilingual", () => {
		if (!phuXuanFeature) throw new Error("Phường Phú Xuân is not published");
		const selection: Selection = { dataset: "wards", feature: phuXuanFeature };
		const vi = renderStats("vi", { selection });
		expect(vi).toContain("Phường Phú Xuân");
		expect(vi).toContain("19753");
		expect(vi).toContain("130.247");
		expect(vi).toContain("10,38");
		expect(vi).toContain("12.548");
		expect(vi).toContain("488");
		expect(vi).toContain("121");
		expect(vi).toContain("Về toàn thành phố");

		const en = renderStats("en", { selection });
		expect(en).toContain("Phường Phú Xuân");
		expect(en).toContain("Filtered counts");
		expect(en).toContain("130,247");
		expect(en).toContain("10.38");
		expect(en).toContain("12,548");
		expect(en).toContain("121");
		expect(en).toContain("Back to the whole city");
	});

	test("marks a filtered scope and keeps the whole file beside it", () => {
		if (!phuXuanFeature) throw new Error("Phường Phú Xuân is not published");
		const scope: Data = {
			...real,
			wards: collection([phuXuanFeature]),
			pois: collection(
				(real.pois?.features ?? []).filter(
					(feature) => feature.properties?.ward === "19753",
				),
			),
			companies: collection([]),
		};
		const html = renderStats("vi", { data: scope });
		expect(html).toContain("Sau lọc");
		expect(html).toContain("130.247");
		expect(html).toContain("488");
		// Units and places keep the whole-file figure as the reference.
		expect(html).toContain("/ 40");
		expect(html).toContain("/ 2.935");
		expect(html).toContain("Về toàn thành phố");
	});
});
