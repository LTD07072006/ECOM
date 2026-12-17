/**
 * HUE §4.1 — the three dependency-free SVG charts: the site radar, the radius
 * breakdown and the two-bank comparison.
 *
 * Two blocks: the arithmetic the charts read (percentile geometry, in-circle
 * counting, the four-ward bank proxy) and the markup they emit, so a null
 * percentile never becomes a zero, a review row is never counted, and an absent
 * layer never reads as a measured zero.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type ComponentProps, createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	RadiusBreakdownChart,
	RiverCompareChart,
	radarPercentiles,
	radiusBreakdown,
	SiteRadarChart,
} from "../../src/features/hue/HueCharts";
import { MarketAnalysis } from "../../src/features/hue/MarketAnalysis";
import type { Data, PointMode } from "../../src/features/hue/model";
import { type Coordinates, distanceKm } from "../../src/features/hue/points";
import { bankComparison } from "../../src/features/hue/river";
import { SiteComparison } from "../../src/features/hue/SiteComparison";
import {
	type Pillars,
	type SitePin,
	type SiteResult,
	scoreSites,
} from "../../src/features/hue/site-score";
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

const center: Coordinates = { lon: 107.58, lat: 16.46 };
/** A point this many degrees north of the centre; 0.001° ≈ 111 m. */
const north = (degrees: number) => ({
	lon: center.lon,
	lat: center.lat + degrees,
});

function point(
	at: Coordinates,
	properties: Record<string, unknown> = {},
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: { type: "Point", coordinates: [at.lon, at.lat] },
		properties,
	};
}

function collection(features: GeoJSON.Feature[]): GeoJSON.FeatureCollection {
	return { type: "FeatureCollection", features };
}

const site = (
	name: string,
	percentiles: Pillars | null,
	competitors: number,
): SiteResult => ({
	pin: { ...center, name },
	ward: "19753",
	companies: 12,
	companyPoints: 4,
	establishments: 8,
	proxy: 120.5,
	competitors,
	main: 3,
	local: 7,
	percentiles,
	score: percentiles ? 60 : null,
	reason: percentiles ? null : "sparse",
	referenceSize: percentiles ? 30 : 0,
	sampleSize: 42,
});

/* ------------------------------------------------------------- radar math */

describe("radar geometry", () => {
	test("a percentile maps to its distance from the centre, not a flipped one", () => {
		const low = radarPercentiles(
			{ demand: 20, competition: 20, access: 20 },
			100,
		);
		const high = radarPercentiles(
			{ demand: 20, competition: 90, access: 20 },
			100,
		);
		const length = (v: { x: number; y: number }) => Math.hypot(v.x, v.y);
		expect(low.map(length).map(Math.round)).toEqual([20, 20, 20]);
		// Competition is already inverted upstream: a high percentile is farther out.
		expect(Math.round(length(high[1]))).toBe(90);
		expect(Math.round(length(high[0]))).toBe(20);
	});

	test("three axes sit apart: demand up, competition right, access left", () => {
		const [demand, competition, access] = radarPercentiles(
			{ demand: 100, competition: 100, access: 100 },
			50,
		);
		expect(Math.round(demand.x)).toBe(0);
		expect(Math.round(demand.y)).toBe(-50);
		expect(competition.x > 0 && competition.y > 0).toBe(true);
		expect(access.x < 0 && access.y > 0).toBe(true);
	});
});

/* ---------------------------------------------------------- radar markup */

describe("SiteRadarChart", () => {
	test("draws one polygon per scored site, labelled A/B/C like the table", () => {
		const html = render(
			"vi",
			createElement(SiteRadarChart, {
				results: [
					site("Mọt", { demand: 60, competition: 40, access: 55 }, 12),
					site(
						"Highlands Coffee",
						{ demand: 70, competition: 65, access: 55 },
						26,
					),
				],
			}),
		);
		expect(html.match(/class="hue-chart-poly/g) ?? []).toHaveLength(2);
		expect(html).toContain('role="img"');
		expect(html).toContain("Nhu cầu");
		expect(html).toContain("Cạnh tranh");
		expect(html).toContain("Tiếp cận");
		expect(html).toContain("A · Mọt");
		expect(html).toContain("B · Highlands Coffee");
		// Raw counts stay readable beside the percentiles, named as the sector the
		// radar actually counts (§5.4a).
		expect(html).toContain("12 điểm Ăn uống");
		expect(html).toContain("26 điểm Ăn uống");
	});

	test("a site without percentiles gets no polygon, and says why", () => {
		const html = render(
			"vi",
			createElement(SiteRadarChart, {
				results: [
					site("Mọt", { demand: 60, competition: 40, access: 55 }, 12),
					site("Mr. Rado", null, 4),
				],
			}),
		);
		expect(html.match(/class="hue-chart-poly/g) ?? []).toHaveLength(1);
		expect(html).toContain("B · Mr. Rado");
		expect(html).toContain("Chưa đủ dữ liệu tham chiếu");
		expect(html).toContain("4 điểm Ăn uống");
	});

	test("switches to English, and with nothing scored it draws no polygon", () => {
		const html = render(
			"en",
			createElement(SiteRadarChart, {
				results: [site("Mọt", null, 12)],
			}),
		);
		expect(html).toContain("Three-axis radar chart");
		expect(html).toContain("food and drink points");
		expect(html).not.toContain("Nhu cầu");
		expect(html.match(/class="hue-chart-poly/g) ?? []).toHaveLength(0);
		expect(html).toContain("Not enough reference data");
	});
});

/* -------------------------------------------------------- breakdown math */

describe("radiusBreakdown", () => {
	const data: Data = {
		pois: collection([
			point(north(0.003), { kind: "cafe" }),
			point(north(0.007), { kind: "cafe" }),
			point(north(0.02), { kind: "cafe" }),
			point(north(0.004), { kind: "hotel" }),
			point(north(0.006), { kind: "viewpoint" }),
			point(north(0.005), { kind: "school" }),
		]),
		companies: collection([
			point(north(0.004), { sample: true }),
			point(north(0.005), { sample: false, verification: "review" }),
			point(north(0.03), { sample: true }),
		]),
	};

	test("counts each market category inside the circle, and nothing outside", () => {
		const rows = radiusBreakdown(data, center, 1);
		expect(rows.map((row) => [row.id, row.count])).toEqual([
			["cafe", 2],
			["restaurant", 0],
			["hotel", 1],
			["tourism", 1],
			["companies", 1],
		]);
	});

	test("a point exactly on the radius is counted, the review row is not", () => {
		const at = north(0.009);
		const exact = distanceKm(center, at);
		const rows = radiusBreakdown(
			{
				pois: collection([point(at, { kind: "cafe" })]),
				companies: data.companies,
			},
			center,
			exact,
		);
		expect(rows.find((row) => row.id === "cafe")?.count).toBe(1);
		// Two sample rows sit inside the radius; the review row does not count.
		expect(rows.find((row) => row.id === "companies")?.count).toBe(1);
	});

	test("an absent layer is a null count, never a measured zero", () => {
		const rows = radiusBreakdown({}, center, 1);
		expect(rows.every((row) => row.count === null)).toBe(true);
		const noCompanies = radiusBreakdown(
			{ ...data, companies: undefined },
			center,
			1,
		);
		expect(noCompanies.find((row) => row.id === "companies")?.count).toBeNull();
		expect(noCompanies.find((row) => row.id === "cafe")?.count).toBe(2);
	});
});

/* ----------------------------------------------------- breakdown markup */

describe("RadiusBreakdownChart", () => {
	const data: Data = {
		pois: collection([
			point(north(0.003), { kind: "cafe" }),
			point(north(0.007), { kind: "cafe" }),
			point(north(0.004), { kind: "hotel" }),
		]),
		companies: collection([point(north(0.004), { sample: true })]),
	};
	const widths = (html: string): number[] =>
		[...html.matchAll(/class="hue-chart-bar[^"]*"[^>]*?width="([\d.]+)"/g)].map(
			(match) => Number(match[1]),
		);

	test("bars scale to the largest count and carry the counts in text", () => {
		const html = render(
			"vi",
			createElement(RadiusBreakdownChart, {
				data,
				center,
				radiusKm: 1,
			}),
		);
		const values = widths(html);
		expect(values).toHaveLength(5);
		expect(values[0]).toBeGreaterThan(values[2]);
		expect(values[1]).toBe(0);
		expect(html).toContain("Quán cà phê");
		expect(html).toContain("Cơ sở kinh doanh");
		expect(html).toContain("toàn bộ vòng tròn");
		expect(html).toContain('role="img"');
	});

	test("no centre asks for one instead of drawing an empty circle", () => {
		const html = render(
			"vi",
			createElement(RadiusBreakdownChart, {
				data,
				center: null,
				radiusKm: 1,
			}),
		);
		expect(html).toContain("Chưa có tâm khảo sát");
		expect(html).not.toContain("hue-chart-bar");
	});

	test("an absent POI layer is named, not drawn as zeros", () => {
		const html = render(
			"en",
			createElement(RadiusBreakdownChart, {
				data: {},
				center,
				radiusKm: 1,
			}),
		);
		expect(html).toContain("No POI layer");
		expect(widths(html).every((value) => value === 0)).toBe(true);
	});
});

/* ------------------------------------------------------- river banks math */

describe("RiverCompareChart", () => {
	const wards = (population: number, areaKm2: number) => ({
		population,
		areaKm2,
	});
	const wardData: Data = {
		wards: collection([
			{
				type: "Feature",
				geometry: { type: "Polygon", coordinates: [] },
				properties: { code: "19753", name: "Phú Xuân", ...wards(10000, 1) },
			},
			{
				type: "Feature",
				geometry: { type: "Polygon", coordinates: [] },
				properties: { code: "19774", name: "Kim Long", ...wards(20000, 2) },
			},
			{
				type: "Feature",
				geometry: { type: "Polygon", coordinates: [] },
				properties: { code: "19777", name: "Thuận Hóa", ...wards(5000, 1) },
			},
			{
				type: "Feature",
				geometry: { type: "Polygon", coordinates: [] },
				properties: { code: "19789", name: "Vỹ Dạ", ...wards(15000, 3) },
			},
			// Outside the four-ward proxy: it must never move a bank total.
			{
				type: "Feature",
				geometry: { type: "Polygon", coordinates: [] },
				properties: { code: "19999", name: "Hương Thủy", ...wards(900000, 9) },
			},
		]),
		pois: collection([
			point(north(0), { kind: "cafe", ward: "19753" }),
			point(north(0), { kind: "cafe", ward: "19753" }),
			point(north(0), { kind: "cafe", ward: "19777" }),
		]),
		companies: collection([
			point(north(0), { sample: true, ward: "19777" }),
			point(north(0), { sample: false, ward: "19777" }),
		]),
	};

	test("reads the published four-ward proxy, nothing more", () => {
		const banks = bankComparison(wardData);
		expect(banks.map((bank) => [bank.bank, bank.population])).toEqual([
			["north", 30000],
			["south", 20000],
		]);
		expect(banks.map((bank) => bank.pois)).toEqual([2, 1]);
		expect(banks.map((bank) => bank.companies)).toEqual([0, 2]);
	});

	const barWidths = (html: string, side: "north" | "south"): number[] =>
		[
			...html.matchAll(
				new RegExp(
					`class="hue-chart-bar is-${side}"[^>]*?width="([\\d.]+)"`,
					"g",
				),
			),
		].map((match) => Number(match[1]));

	test("draws both banks outward from a centre line, wider is larger", () => {
		const html = render(
			"vi",
			createElement(RiverCompareChart, { banks: bankComparison(wardData) }),
		);
		expect(html).toContain("Bờ Bắc");
		expect(html).toContain("Bờ Nam");
		expect(html).toContain("30.000");
		expect(html).toContain("20.000");
		expect(html).toContain('role="img"');
		expect(html).toContain("bốn phường");
		const northBars = barWidths(html, "north");
		const southBars = barWidths(html, "south");
		expect(northBars[0]).toBeGreaterThan(southBars[0]);
		expect(northBars).toHaveLength(4);
	});

	test("a ward the layer misses leaves that bank unknown, not zero", () => {
		const missing: Data = {
			...wardData,
			wards: collection(
				(wardData.wards?.features ?? []).filter(
					(feature) => feature.properties?.code !== "19789",
				),
			),
		};
		const html = render(
			"en",
			createElement(RiverCompareChart, { banks: bankComparison(missing) }),
		);
		expect(html).toContain("—");
		expect(html).toContain("no data");
		expect(barWidths(html, "south").every((value) => value === 0)).toBe(true);
		expect(html).toContain("2025 administrative record");
	});
});

/* ------------------------------------------------------------- integration */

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

const presetPins: SitePin[] = [
	"node/9852477504",
	"node/13408519702",
	"node/6328612948",
].map((id) => {
	const feature = published.pois?.features.find(
		(entry) => entry.properties?.id === id,
	);
	const coordinates = (feature?.geometry as GeoJSON.Point | undefined)
		?.coordinates;
	if (!coordinates) throw new Error(`missing preset point ${id}`);
	const [lon, lat] = coordinates;
	return { lon, lat, name: String(feature?.properties?.name ?? id) };
});

function renderSiteComparison(
	locale: "vi" | "en",
	overrides: Partial<ComponentProps<typeof SiteComparison>> = {},
): string {
	return render(
		locale,
		createElement(SiteComparison, {
			data: published,
			selection: null,
			pins: presetPins,
			onPins: () => undefined,
			sector: "food",
			onSector: () => undefined,
			radiusKm: 1,
			onRadius: () => undefined,
			gap: false,
			onGap: () => undefined,
			onSelect: () => undefined,
			onFit: () => undefined,
			...overrides,
		}),
	);
}

describe("SiteComparison integration", () => {
	test("the radar sits beside the table with one polygon per scored site", () => {
		const scored = scoreSites(published, presetPins, "food", 1).filter(
			(result) => result.score !== null,
		);
		expect(scored.length).toBe(3);
		const html = renderSiteComparison("vi");
		expect(html).toContain("hue-site-board-split");
		expect(html).toContain("hue-chart-radar");
		expect(html.match(/class="hue-chart-poly/g) ?? []).toHaveLength(3);
		expect(html).toContain("A · Mọt");
	});

	test("the long disclosure moved into the one sources control, text intact", () => {
		const html = renderSiteComparison("vi");
		const details = html.match(
			/<details class="hue-site-method">[\s\S]*?<\/details>/,
		)?.[0];
		expect(details).toBeDefined();
		expect(details).toContain("Chỉ số sàng lọc; OSM 03/12/2026");
		expect(details).toContain("Bộ tham chiếu");
		// No loose copy of the disclosure outside that control.
		const outside = html.replace(details ?? "", "");
		expect(outside).not.toContain("Chỉ số sàng lọc; OSM");
	});
});

describe("MarketAnalysis integration", () => {
	const data: Data = {
		pois: collection([
			point(north(0.002), { kind: "cafe" }),
			point(north(0.003), { kind: "hotel" }),
		]),
		companies: collection([point(north(0.002), { sample: true })]),
	};
	const html = (): string =>
		render(
			"vi",
			createElement(MarketAnalysis, {
				map: null,
				raw: data,
				data,
				drawn: data.pois?.features.length ?? 0,
				industry: "cafe",
				onIndustry: () => undefined,
				mode: "points" as PointMode,
				onMode: () => undefined,
				centers: [center],
				radiusKm: 1,
				visible: true,
				onSelect: () => undefined,
			}),
		);

	test("each survey centre gets the radius breakdown", () => {
		const markup = html();
		expect(markup).toContain("hue-market-breakdown");
		expect(markup).toContain("hue-chart-breakdown");
		expect(markup).toContain("Quán cà phê");
	});
});
