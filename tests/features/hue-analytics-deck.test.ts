/**
 * HUE §3 — the wide analytics deck under the map.
 *
 * Two blocks: the arithmetic the four charts read (top-12 ward figures per
 * metric, the POI structure with all published groups, the company kinds behind
 * the 968-row sample, the opportunity matrix and its medians) and the markup
 * they emit, so a missing layer is never drawn as a measured zero, a review row
 * is never counted as a business, and every clickable mark is a real keyboard
 * control paired with the map.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type ComponentProps, createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HueAnalyticsDeck } from "../../src/features/hue/HueAnalyticsDeck";
import {
	companyKindCounts,
	deckMetrics,
	deckRegion,
	deckWardFigures,
	filterCompanyKind,
	filterPoiGroup,
	median,
	opportunityPoints,
	poiStructure,
	quadrantOf,
	topCompanyKinds,
	topWards,
} from "../../src/features/hue/hue-analytics";
import {
	matrixMetric,
	matrixMetricIds,
} from "../../src/features/hue/market-metrics";
import type { Data } from "../../src/features/hue/model";
import { bankComparison } from "../../src/features/hue/river";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/* ------------------------------------------------------------ render help */

function render(locale: "vi" | "en", node: ReactElement): string {
	return renderToStaticMarkup(
		createElement(
			LocaleProvider,
			{ locale } as ComponentProps<typeof LocaleProvider>,
			node,
		),
	);
}

/* --------------------------------------------------------------- fixtures */

function collection(features: GeoJSON.Feature[]): GeoJSON.FeatureCollection {
	return { type: "FeatureCollection", features };
}

function poi(ward: string, kind: string, name = ""): GeoJSON.Feature {
	return {
		type: "Feature",
		properties: { id: `${ward}-${kind}-${name}`, name, kind, ward },
		geometry: { type: "Point", coordinates: [107.58, 16.46] },
	};
}

function company(kind: string, sample = true): GeoJSON.Feature {
	return {
		type: "Feature",
		properties: {
			id: `c-${kind}-${sample}`,
			name: kind,
			kind,
			ward: "19753",
			siteType: "osm-company",
			sample,
		},
		geometry: { type: "Point", coordinates: [107.58, 16.46] },
	};
}

const publishDir = join(import.meta.dir, "../../public/hue");

function load(name: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(publishDir, `${name}.geojson`), "utf8"),
	) as GeoJSON.FeatureCollection;
}

const published: Data = {
	city: load("city"),
	wards: load("wards"),
	roads: load("roads"),
	pois: load("pois"),
	companies: load("companies"),
};

/* ------------------------------------------------------------- ward figures */

describe("top-12 ward figures", () => {
	const data: Data = {
		wards: collection([
			{
				type: "Feature",
				properties: {
					code: "19753",
					name: "Phường Phú Xuân",
					population: 2000,
					areaKm2: 2,
				},
				geometry: { type: "Polygon", coordinates: [] },
			},
			{
				type: "Feature",
				properties: {
					code: "19774",
					name: "Phường Thuận Hóa",
					population: 1000,
					areaKm2: 1,
				},
				geometry: { type: "Polygon", coordinates: [] },
			},
		]),
		pois: collection([
			poi("19753", "cafe"),
			poi("19753", "cafe"),
			poi("19753", "restaurant"),
			poi("19753", "hotel"),
			poi("19774", "cafe"),
			poi("19774", "school"),
		]),
		companies: collection([company("electronics_store")]),
	};

	test("seven metrics, each carrying its own unit and period", () => {
		expect(deckMetrics.map((metric) => metric.key)).toEqual([
			"population",
			"density",
			"pois",
			"companies",
			"cafe",
			"restaurant",
			"hotel",
		]);
		expect(deckMetrics[0].unit.vi).toBe("người");
		expect(deckMetrics[4].period.vi).toContain("OSM");
	});

	test("population, density and POI totals come from the published records", () => {
		const figures = deckWardFigures(data, "population");
		expect(figures.map((row) => [row.code, row.value])).toEqual([
			["19753", 2000],
			["19774", 1000],
		]);
		expect(topWards(deckWardFigures(data, "density"), 12)[0].value).toBe(1000);
		expect(topWards(deckWardFigures(data, "pois"), 12)).toEqual([
			{ code: "19753", name: "Phường Phú Xuân", value: 4 },
			{ code: "19774", name: "Phường Thuận Hóa", value: 2 },
		]);
	});

	test("café, restaurant and hotel counts are per market category, not per group", () => {
		// Three cafés live in the food group; only two of the points are cafés.
		expect(topWards(deckWardFigures(data, "cafe"), 12)).toEqual([
			{ code: "19753", name: "Phường Phú Xuân", value: 2 },
			{ code: "19774", name: "Phường Thuận Hóa", value: 1 },
		]);
		expect(topWards(deckWardFigures(data, "restaurant"), 12)).toEqual([
			{ code: "19753", name: "Phường Phú Xuân", value: 1 },
			{ code: "19774", name: "Phường Thuận Hóa", value: 0 },
		]);
	});

	test("an absent layer is no figure at all, never a measured zero", () => {
		const bare: Data = { wards: data.wards };
		expect(
			deckWardFigures(bare, "pois").every((row) => row.value === null),
		).toBe(true);
		expect(
			deckWardFigures(bare, "cafe").every((row) => row.value === null),
		).toBe(true);
		expect(topWards(deckWardFigures(bare, "pois"), 12)).toEqual([]);
	});

	test("the ranking is descending, keeps ties in name order and caps at twelve", () => {
		const wards: GeoJSON.Feature[] = Array.from({ length: 30 }, (_, index) => ({
			type: "Feature",
			properties: {
				code: String(1000 + index),
				name: `Phường ${index}`,
				population: index < 20 ? 50 : 500,
				areaKm2: 1,
			},
			geometry: { type: "Polygon", coordinates: [] },
		}));
		const figures = deckWardFigures({ wards: collection(wards) }, "population");
		const top = topWards(figures, 12);
		expect(top).toHaveLength(12);
		expect(top[0].value).toBe(500);
		expect(top.slice(0, 9).map((row) => row.name)).toEqual([
			"Phường 20",
			"Phường 21",
			"Phường 22",
			"Phường 23",
			"Phường 24",
			"Phường 25",
			"Phường 26",
			"Phường 27",
			"Phường 28",
		]);
	});

	test("the published city keeps every ward figure it publishes", () => {
		const population = deckWardFigures(published, "population");
		expect(population).toHaveLength(40);
		const wards = published.wards?.features ?? [];
		expect(wards).toHaveLength(40);
		const publishedPopulation = wards.reduce(
			(sum, feature) => sum + Number(feature.properties?.population ?? 0),
			0,
		);
		const total = population.reduce((sum, row) => sum + (row.value ?? 0), 0);
		expect(total).toBe(publishedPopulation);
		expect(topWards(population, 12)).toHaveLength(12);
		// 2,935 POI rows are published, and every one of them carries a ward.
		const poiRows = published.pois?.features.length ?? 0;
		expect(poiRows).toBe(2935);
		const pois = topWards(deckWardFigures(published, "pois"), 99);
		expect(pois.reduce((sum, row) => sum + (row.value ?? 0), 0)).toBe(poiRows);
		// 951 rows are published; 179 are flagged for review (9 OSM, 170 Overture) and stay out.
		expect(companyKindCounts(published).total).toBe(772);
		expect(
			deckWardFigures(published, "companies").reduce(
				(sum, row) => sum + (row.value ?? 0),
				0,
			),
		).toBe(772);
		// The matrix never adds the two layers: each switch reconstructs its own total.
		const matrixTotal = (metric: "poi" | "sample") =>
			opportunityPoints(published, metric).reduce(
				(sum, row) =>
					sum + Math.round(((row.per10k ?? 0) * (row.population ?? 0)) / 10000),
				0,
			);
		expect(matrixTotal("poi")).toBe(2935);
		expect(matrixTotal("sample")).toBe(772);
	});
});

/* --------------------------------------------------------- POI structure */

describe("POI structure", () => {
	test("every published group is kept, with its named share, and the sum matches", () => {
		const structure = poiStructure(published);
		expect(structure.loaded).toBe(true);
		expect(structure.total).toBe(2935);
		expect(structure.named).toBe(1754);
		expect(structure.rows.length).toBe(7);
		expect(structure.rows.reduce((sum, row) => sum + row.count, 0)).toBe(
			structure.total,
		);
		expect(structure.rows.reduce((sum, row) => sum + row.named, 0)).toBe(
			structure.named,
		);
		expect(structure.rows.every((row) => row.named <= row.count)).toBe(true);
	});

	test("a missing POI layer reports nothing instead of an empty structure", () => {
		const structure = poiStructure({ wards: published.wards });
		expect(structure.loaded).toBe(false);
		expect(structure.total).toBe(0);
		expect(structure.rows.every((row) => row.count === 0)).toBe(true);
	});
});

/* ----------------------------------------------------------- company kinds */

describe("company sample kinds", () => {
	test("rows outside the sample are never counted and the total is the sample", () => {
		const counts = companyKindCounts({
			companies: collection([
				company("electronics_store"),
				company("electronics_store"),
				company("travel_service"),
				company("travel_service", false),
			]),
		});
		expect(counts.loaded).toBe(true);
		expect(counts.rows).toEqual([
			{ kind: "electronics_store", count: 2 },
			{ kind: "travel_service", count: 1 },
		]);
		expect(counts.total).toBe(3);
	});

	test("the top ten keep the published order of the sample", () => {
		const top = topCompanyKinds(published, 10);
		expect(top).toHaveLength(10);
		expect(top[0]).toEqual({ kind: "electronics_store", count: 198 });
		for (let index = 1; index < top.length; index += 1)
			expect(top[index - 1].count).toBeGreaterThanOrEqual(top[index].count);
		const all = companyKindCounts(published).rows;
		expect(all.length).toBeGreaterThan(10);
	});
});

/* -------------------------------------------------------- opportunity grid */

describe("opportunity matrix", () => {
	const ward = {
		type: "Feature" as const,
		properties: {
			code: "19753",
			name: "Phường Phú Xuân",
			population: 10000,
			areaKm2: 4,
		},
		geometry: { type: "Polygon" as const, coordinates: [] },
	};

	test("the vertical axis reads one metric at a time, never POI plus sample", () => {
		const data: Data = {
			wards: collection([ward]),
			pois: collection([
				poi("19753", "cafe"),
				poi("19753", "cafe"),
				poi("19753", "school"),
			]),
			companies: collection([company("electronics_store")]),
		};
		// POI is the default: every row of the POI file.
		const [poiPoint] = opportunityPoints(data);
		expect(poiPoint.density).toBe(2500);
		expect(poiPoint.count).toBe(3);
		expect(poiPoint.per10k).toBe(3);
		expect(poiPoint.population).toBe(10000);
		expect(poiPoint.region).toBe("north");
		// The approved sample is its own switch, not an addition to POI.
		expect(opportunityPoints(data, "sample")[0].per10k).toBe(1);
		// Sector competitors are the two cafés; a school is a support service.
		expect(opportunityPoints(data, "sector")[0].count).toBe(2);
		expect(opportunityPoints(data, "support")[0].count).toBe(1);
	});

	test("a missing layer has no ratio, not a ratio of zero", () => {
		const data: Data = {
			wards: collection([ward]),
			pois: collection([poi("19753", "cafe")]),
		};
		const [samplePoint] = opportunityPoints(data, "sample");
		expect(samplePoint.per10k).toBeNull();
		expect(samplePoint.count).toBeNull();
		// The layer that did load still has its measured figure.
		expect(opportunityPoints(data, "poi")[0].per10k).toBe(1);
		// A loaded layer with no matching row is a measured zero.
		expect(opportunityPoints(data, "support")[0].count).toBe(0);
	});

	test("the two published banks and the rest of the city are told apart", () => {
		expect(deckRegion("19753")).toBe("north");
		expect(deckRegion("19789")).toBe("south");
		expect(deckRegion("19804")).toBe("outside");
		const grid = opportunityPoints(published);
		expect(grid).toHaveLength(40);
		expect(grid.filter((point) => point.region === "north")).toHaveLength(2);
		expect(grid.filter((point) => point.region === "south")).toHaveLength(2);
		expect(grid.filter((point) => point.per10k !== null).length).toBe(40);
		// Every switch keeps its own denominator: 40 wards, one layer each.
		for (const metric of matrixMetricIds) {
			const switched = opportunityPoints(published, metric);
			expect(switched).toHaveLength(40);
			expect(switched.every((point) => point.per10k !== null)).toBe(true);
		}
	});

	test("medians split the grid into the four quadrants", () => {
		expect(median([3, 1, 2])).toBe(2);
		expect(median([4, 1, 3, 2])).toBe(2.5);
		expect(median([])).toBeNull();
		expect(quadrantOf(10, 1, 5, 5)).toBe("opportunity");
		expect(quadrantOf(10, 9, 5, 5)).toBe("saturated");
		expect(quadrantOf(1, 9, 5, 5)).toBe("oversupplied");
		expect(quadrantOf(1, 1, 5, 5)).toBe("sparse");
	});
});

/* ------------------------------------------------------------- deck filters */

describe("deck filters", () => {
	const data: Data = {
		pois: collection([poi("19753", "cafe"), poi("19753", "school")]),
		companies: collection([company("electronics_store"), company("trade")]),
	};

	test("a null filter hands the same object back, so nothing downstream rerenders", () => {
		expect(filterPoiGroup(data, null)).toBe(data);
		expect(filterCompanyKind(data, null)).toBe(data);
	});

	test("a POI group narrows the POI layer only", () => {
		const next = filterPoiGroup(data, "food");
		expect(next.pois?.features).toHaveLength(1);
		expect(next.companies?.features).toHaveLength(2);
	});

	test("a company kind narrows the company layer only", () => {
		const next = filterCompanyKind(data, "trade");
		expect(next.companies?.features).toHaveLength(1);
		expect(next.pois?.features).toHaveLength(2);
	});
});

/* ----------------------------------------------------------------- markup */

function renderDeck(
	locale: "vi" | "en",
	overrides: Partial<ComponentProps<typeof HueAnalyticsDeck>> = {},
): string {
	return render(
		locale,
		createElement(HueAnalyticsDeck, {
			raw: published,
			circle: published,
			center: { lon: 107.58, lat: 16.46 },
			radiusKm: 1,
			poiGroup: null,
			onPoiGroup: () => undefined,
			companyKind: null,
			onCompanyKind: () => undefined,
			onWard: () => undefined,
			onMap: () => undefined,
			...overrides,
		}),
	);
}

describe("deck markup", () => {
	test("four charts and a scroll target sit under the wide deck", () => {
		const html = renderDeck("vi");
		expect(html).toContain('id="hue-analytics"');
		expect(html).toContain("hue-deck-top");
		expect(html).toContain("hue-deck-dual");
		expect(html).toContain("hue-deck-scatter");
		expect(html).toContain("hue-deck-split");
		expect(html).toContain("hue-chart-river");
		expect(html).toContain("hue-chart-breakdown");
	});

	test("the top twelve are twelve real buttons carrying the exact figure", () => {
		const html = renderDeck("vi");
		const bars = html.match(/class="hue-deck-bar"/g) ?? [];
		expect(bars).toHaveLength(12);
		expect(html).toContain("Phường ");
		// 130,247 residents in Phú Xuân, as the wards file publishes it.
		expect(html).toContain("130.247");
		expect(html).toContain("aria-label=");
		expect(html).toContain("hue-deck-bar-fill");
	});

	test("every POI group and the top ten company kinds are controls", () => {
		const html = renderDeck("vi");
		expect(html).toContain("2.935");
		expect(html).toContain("1.754");
		expect(html).toContain("772");
		const groups = html.match(/class="hue-deck-row"/g) ?? [];
		// 7 combined POI groups plus the top 10 of the 29 company kinds.
		expect(groups).toHaveLength(17);
		expect(html.match(/<rect /g)?.length).toBeGreaterThanOrEqual(29);
		expect(html).toContain("Cửa hàng điện tử");
		expect(html).toContain("Ăn uống");
	});

	test("an active filter is announced and can be cleared in one press", () => {
		expect(renderDeck("vi")).not.toContain("Bỏ lọc biểu đồ");
		const html = renderDeck("vi", { poiGroup: "food" });
		expect(html).toContain('aria-pressed="true"');
		expect(html).toContain("Bỏ lọc biểu đồ");
		const pressed = renderDeck("vi", { companyKind: "electronics_store" });
		expect(pressed).toContain("Bỏ lọc biểu đồ");
	});

	test("all forty wards are drawn as keyboard-reachable bubbles with external quadrant counts", () => {
		const html = renderDeck("vi");
		const bubbles = html.match(/class="hue-deck-bubble/g) ?? [];
		expect(bubbles).toHaveLength(40);
		expect(html.match(/role="button"/g) ?? []).toHaveLength(40);
		expect(html.match(/tabindex="0"/g) ?? []).toHaveLength(40);
		// ViewBox 680×380 with bounded bubble radii (4..11 px).
		expect(html).toContain('viewBox="0 0 680 380"');
		expect(html).toContain("hue-deck-scatter-svg");
		const radii = [...html.matchAll(/<circle[^>]*r="([\d.]+)"/g)].map((m) =>
			Number(m[1]),
		);
		expect(radii).toHaveLength(40);
		for (const r of radii) {
			expect(r).toBeGreaterThanOrEqual(4);
			expect(r).toBeLessThanOrEqual(11);
		}
		// The two medians are drawn; quadrant labels live outside the SVG so text never overlaps bubbles.
		expect(html.match(/class="hue-deck-median"/g) ?? []).toHaveLength(2);
		expect(html).not.toContain('hue-deck-quadrant"');
		const quadrants = html.match(
			/<ul class="hue-scatter-quadrants"[\s\S]*?<\/ul>/,
		)?.[0];
		expect(quadrants).toBeDefined();
		expect(quadrants).toContain("Mật độ cao – ít điểm");
		expect(quadrants).toContain("Mật độ cao – nhiều điểm");
		expect(quadrants).toContain("Mật độ thấp – nhiều điểm");
		expect(quadrants).toContain("Mật độ thấp – ít điểm");
		const counts = [...(quadrants ?? "").matchAll(/\((\d+)\)<\/span>/g)].map(
			(m) => Number(m[1]),
		);
		expect(counts).toHaveLength(4);
		expect(counts.reduce((sum, n) => sum + n, 0)).toBe(40);
		expect(html).not.toContain("Lõi bão hòa");
	});

	test("the matrix switches its own axis, defaults to sqrt scale, and says what it does not claim", () => {
		const html = renderDeck("vi");
		// Four metric controls, POI pressed first, each with its own axis label.
		for (const metric of matrixMetricIds)
			expect(html).toContain(`>${matrixMetric(metric).label.vi}</button>`);
		expect(html).toContain("Thang căn bậc hai");
		expect(html).toContain("Thang tuyến tính");
		expect(html).toMatch(/aria-pressed="true"[^>]*>Thang căn bậc hai</);
		expect(html).toMatch(/aria-pressed="false"[^>]*>Thang tuyến tính</);
		// Three pressed toggles by default: ranking metric, matrix metric, and sqrt scale.
		expect(html.match(/aria-pressed="true"/g) ?? []).toHaveLength(3);
		expect(html).toContain("POI trên 10.000 dân");
		expect(html).not.toContain("Điểm bán trên 10.000 dân");
		const en = renderDeck("en");
		expect(en).toContain("POI per 10,000 residents");
		expect(en).toContain("Sample sites");
		expect(en).toContain("Sqrt scale");
		expect(en).toContain("Linear scale");
	});

	test("sectionFilter shows only matching deck cards and hides the deck for non-deck sections", () => {
		const overview = renderDeck("vi", { sectionFilter: "overview" });
		expect(overview).toContain('data-focused="true"');
		expect(overview).toContain("hue-deck-top");
		expect(overview).toContain("hue-deck-dual");
		expect(overview).not.toContain("hue-deck-scatter");
		expect(overview).not.toContain("hue-deck-split-card");

		const screening = renderDeck("vi", { sectionFilter: "screening" });
		expect(screening).toContain('data-focused="true"');
		expect(screening).toContain("hue-deck-scatter");
		expect(screening).not.toContain("hue-deck-top");
		expect(screening).not.toContain("hue-deck-dual");
		expect(screening).not.toContain("hue-deck-split-card");

		const river = renderDeck("vi", { sectionFilter: "river-radius" });
		expect(river).toContain('data-focused="true"');
		expect(river).toContain("hue-deck-split-card");
		expect(river).not.toContain("hue-deck-top");
		expect(river).not.toContain("hue-deck-scatter");

		for (const filter of [
			"market-survey",
			"ward-compare",
			"point-table",
			"coffee-legal",
		] as const) {
			expect(renderDeck("vi", { sectionFilter: filter })).toBe("");
		}
	});

	test("the deck speaks both locales", () => {
		const html = renderDeck("en");
		expect(html).toContain("Ward and commune screening matrix");
		expect(html).toContain("Back to the map");
		expect(html).not.toContain("Ma trận cơ hội");
	});

	test("a survey with no centre still renders the three static charts", () => {
		const html = renderDeck("vi", { center: null });
		expect(html).toContain("hue-deck-bars");
		expect(html).toContain("hue-deck-scatter");
		expect(html).toContain("Chưa có tâm khảo sát");
	});

	test("the bank comparison reads the same four-ward proxy as the chart", () => {
		const html = renderDeck("vi");
		const banks = bankComparison(published);
		for (const bank of banks)
			expect(html).toContain(
				String(
					new Intl.NumberFormat("vi-VN", {
						maximumFractionDigits: 0,
					}).format(bank.pois ?? 0),
				),
			);
	});
});

/* ------------------------------------------------------------------ wiring */

/** Source of one repo file, read from `src/`. */
function source(path: string): string {
	return readFileSync(join(import.meta.dir, "../../src", path), "utf8");
}

describe("deck wiring", () => {
	const workspace = source("features/hue/HueWorkspace.tsx");

	test("map tasks preserve locale and analytics start and reset on overview", () => {
		const tasks = workspace.slice(
			workspace.indexOf('className="hue-map-tasks"'),
			workspace.indexOf('id="hue-section-filter"'),
		);
		for (const route of [
			"/customers#nen-mo",
			"/compare",
			"/customers#hue-customers-tourism",
			"/atlas",
		]) {
			expect(tasks).toContain(`"${route}"`);
			expect(tasks).toContain(`"${route.replace(/(?=#|$)/, "?lang=en")}"`);
		}
		expect(workspace).toContain('useState<HueSectionFilter>("overview")');
		expect(workspace).toContain('setSectionFilter("overview")');
		expect(workspace).toContain(
			'setSectionFilter(state.sectionFilter ?? "all")',
		);
	});

	test("the deck mounts under the map and takes the map's own filters", () => {
		expect(workspace).toContain("HueAnalyticsDeck");
		expect(workspace).toContain("raw={territory}");
		expect(workspace).toContain("circle={collections}");
		expect(workspace).toContain("onWard={focusWard}");
		expect(workspace).toContain("onPoiGroup=");
		expect(workspace).toContain("onCompanyKind=");
	});

	test("a deck filter reaches the canvas and leaves the denominators alone", () => {
		expect(workspace).toContain("filterPoiGroup");
		expect(workspace).toContain("filterCompanyKind");
		// The filtered copy is what the map draws …
		expect(workspace).toContain(
			"const drawnData = field ? displayed : deckView;",
		);
		expect(workspace).toContain("data={drawnData}");
		// … while the analysis scopes still read the unfiltered layers.
		expect(workspace).toContain("const territory = useMemo(");
		expect(workspace).toContain("raw={territory}");
	});

	test("a ward picked in the deck selects and frames it on the map", () => {
		expect(workspace).toContain("wardSelection(");
		expect(workspace).toContain("wemapBounds(");
		expect(workspace).toContain('scrollIntoView({ block: "center"');
	});

	test("the deck styles use a 12-column overview grid and cap chart widths", () => {
		const css = source("app/styles/hue-analytics-deck.css");
		expect(css).toContain("--hue-deck-width");
		expect(css).toContain("100rem");
		expect(css).toContain("min-inline-size: 0");
		expect(css).toContain("tabular-nums");
		expect(css).toContain("repeat(12, minmax(0, 1fr))");
		expect(css).toContain("max-inline-size: 44rem");
		expect(css).toContain("max-inline-size: 52rem");
		expect(css).toContain("max-inline-size: 24rem");
		expect(css).not.toContain("max-inline-size: none");
		expect(css).not.toContain("300px");
	});

	test("workspace wraps below-map analytics with section filter and removes duplicate sources", () => {
		expect(workspace).toContain('id="hue-section-filter"');
		expect(workspace).toContain("hue-analytics-shell");
		expect(workspace).toContain("hue-analytics-toolbar");
		expect(workspace).toContain("hue-analytics-grid");
		expect(workspace).toContain("sectionFilter={sectionFilter}");
		expect(workspace).toContain("hue-share-input");
		expect(workspace).not.toContain('<details className="hue-sources">');
		for (const value of [
			"all",
			"overview",
			"screening",
			"river-radius",
			"market-survey",
			"ward-compare",
			"point-table",
			"coffee-legal",
		]) {
			expect(workspace).toContain(`value="${value}"`);
		}
	});

	test("chart geometry and CSS prevent label clipping and uncapped growth", () => {
		const charts = source("features/hue/HueCharts.tsx");
		const chartsCss = source("app/styles/hue-charts.css");
		expect(charts).toContain("const padLeft = 72;");
		expect(charts).toContain("const width = 336;");
		expect(charts).toContain("hue-chart-svg-cashflow");
		expect(charts).toContain("hue-chart-svg-multiradius");
		expect(chartsCss).toContain("max-inline-size: 28rem");
		expect(chartsCss).toContain("max-inline-size: 30rem");
		expect(source("app/styles/hue-point-table.css")).toContain(
			"max-block-size: min(32rem, 60dvh)",
		);
		expect(source("app/styles/hue-score.css")).toContain(
			"max-block-size: min(30rem, 58dvh)",
		);
		expect(source("app/styles/hue-score.css")).toContain("position: sticky");
	});
});
