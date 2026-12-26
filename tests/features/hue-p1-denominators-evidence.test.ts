import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HueAnalyticsDeck } from "../../src/features/hue/HueAnalyticsDeck";
import { HueMapFallback } from "../../src/features/hue/HueMap";
import { HuePointTable } from "../../src/features/hue/HuePointTable";
import { HueDetailPanel } from "../../src/features/hue/hue-detail-panel";
import { HUE_ENTERPRISE_DENOMINATORS } from "../../src/features/hue/hue-ward-context";
import { workspaceCopy } from "../../src/features/hue/hue-workspace-copy";
import type { Data, Layer } from "../../src/features/hue/model";
import { PointControls } from "../../src/features/hue/PointControls";
import {
	companyEvidenceTier,
	filterPoints,
	initialPoints,
	namedMapPoints,
} from "../../src/features/hue/points";
import {
	pointCoordinatesCsv,
	pointCsvFields,
	pointRows,
} from "../../src/features/hue/points-export";
import { ScopeStats } from "../../src/features/hue/ScopeStats";
import {
	decodeShareState,
	defaultShareState,
	encodeShareState,
} from "../../src/features/hue/share-state";
import { Atlas } from "../../src/features/hue/studies/Atlas";
import {
	atlasCellStatus,
	atlasRows,
	classifyAtlas,
} from "../../src/features/hue/studies/atlas-data";
import { Customers } from "../../src/features/hue/studies/Customers";
import { Heritage } from "../../src/features/hue/studies/Heritage";
import {
	bridgePoiSummary,
	heritageBridgeSummaryCsv,
} from "../../src/features/hue/studies/heritage-study";
import { compareCsv, compareWards } from "../../src/features/hue/ward-analysis";
import {
	initialWards,
	wardMetric,
	wardMissingColor,
	wardScopeCsv,
	wardView,
} from "../../src/features/hue/wards";
import { wardPoiCounts } from "../../src/features/hue/workspace-data";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const dir = join(import.meta.dir, "../../public/hue");
const readGeo = (file: string) =>
	JSON.parse(
		readFileSync(join(dir, file), "utf8"),
	) as GeoJSON.FeatureCollection;

const wards = readGeo("wards.geojson");
const pois = readGeo("pois.geojson");
const companies = readGeo("companies.geojson");
const roads = readGeo("roads.geojson");
const published: Data = { wards, pois, companies, roads };
const displayedPois = namedMapPoints({ pois }).pois;

const phuXuan = wards.features.find(
	(feature) => feature.properties?.code === "19753",
);
if (!phuXuan) throw new Error("missing ward 19753");

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

const allVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

const csvCells = (line: string) =>
	(line.match(/(?:"(?:[^"]|"")*"|[^,]*)(?:,|$)/g) ?? [])
		.slice(0, -1)
		.map((cell) =>
			cell.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"'),
		);

describe("P1.2 POI denominators (named / total)", () => {
	test("HueMapFallback shows named / total POIs when rawPois/totalPois are passed", () => {
		const vi = renderToStaticMarkup(
			createElement(HueMapFallback, {
				data: { ...published, pois: displayedPois },
				rawPois: pois,
				totalPois: pois.features.length,
				locale: "vi",
				reason: "unsupported",
			}),
		);
		expect(vi).toContain("1.754 POI có tên / 2.935 tổng");

		const en = renderToStaticMarkup(
			createElement(HueMapFallback, {
				data: { ...published, pois: displayedPois },
				rawPois: pois,
				totalPois: pois.features.length,
				locale: "en",
				reason: "unsupported",
			}),
		);
		expect(en).toContain("1,754 named POIs / 2,935 total");
	});

	test("wardPoiCounts and HueDetailPanel show 276 / 488 for ward 19753", () => {
		expect(wardPoiCounts("19753", pois, displayedPois)).toEqual({
			total: 488,
			named: 276,
			displayed: 276,
			hasLayer: true,
		});

		const vi = renderToStaticMarkup(
			createElement(
				Provider,
				{ locale: "vi" },
				createElement(HueDetailPanel, {
					selection: { dataset: "wards", feature: phuXuan },
					visible: allVisible,
					collections: { ...published, pois: displayedPois },
					raw: published,
					points: published,
					wardFilters: initialWards,
					sheet: "half",
					onSheet: () => undefined,
					onClear: () => undefined,
				}),
			),
		);
		expect(vi).toContain("276 POI có tên / 488 tổng");

		const en = renderToStaticMarkup(
			createElement(
				Provider,
				{ locale: "en" },
				createElement(HueDetailPanel, {
					selection: { dataset: "wards", feature: phuXuan },
					visible: allVisible,
					collections: { ...published, pois: displayedPois },
					raw: published,
					points: published,
					wardFilters: initialWards,
					sheet: "half",
					onSheet: () => undefined,
					onClear: () => undefined,
				}),
			),
		);
		expect(en).toContain("276 named POIs / 488 total");
	});

	test("ScopeStats, HueAnalyticsDeck, and workspaceCopy expose named/total, verified/unverified, and record total by period", () => {
		const statsVi = renderToStaticMarkup(
			createElement(
				Provider,
				{ locale: "vi" },
				createElement(ScopeStats, {
					raw: published,
					data: published,
					mapData: { ...published, pois: displayedPois },
					selection: null,
					map: null,
					onReset: () => undefined,
				}),
			),
		);
		expect(statsVi).toContain("1.754");
		expect(statsVi).toContain("2.935");
		expect(statsVi).toContain("chưa xác minh");
		expect(statsVi).toContain("tổng hồ sơ theo kỳ dữ liệu");

		const deckVi = renderToStaticMarkup(
			createElement(
				Provider,
				{ locale: "vi" },
				createElement(HueAnalyticsDeck, {
					raw: published,
					circle: published,
					center: null,
					radiusKm: 1,
					poiGroup: null,
					onPoiGroup: () => undefined,
					companyKind: null,
					onCompanyKind: () => undefined,
					onWard: () => undefined,
					onMap: () => undefined,
				}),
			),
		);
		expect(deckVi).toContain("1.754");
		expect(deckVi).toContain("2.935");
		expect(deckVi).toContain("chưa xác minh");

		expect(workspaceCopy.vi.heroLede).toContain("38 DN xác minh VietQR/GDT");
		expect(workspaceCopy.en.heroLede).toContain(
			"38 VietQR/GDT-verified active businesses",
		);
		expect(workspaceCopy.vi.detail.population).toContain(
			"tổng hồ sơ theo kỳ dữ liệu",
		);
		expect(workspaceCopy.en.detail.population).toContain(
			"record total by period",
		);
	});

	test("wardScopeCsv and compareCsv append named_pois without shifting column index 6", () => {
		const view = wardView(published, {
			...initialWards,
			metric: "pois",
			codes: ["19753", "19789"],
			isolate: true,
		});
		const [scopeHeader, ...scopeRows] = wardScopeCsv(view, "vi").split("\n");
		const scopeHeaders = csvCells(scopeHeader);
		expect(scopeHeaders[6]).toBe("POI");
		expect(scopeHeaders).toContain("named_pois");
		const namedIdx = scopeHeaders.indexOf("named_pois");
		const phuXuanScopeRow = scopeRows
			.map(csvCells)
			.find((cells) => cells[0] === "19753");
		expect(phuXuanScopeRow?.[6]).toBe("488");
		expect(phuXuanScopeRow?.[namedIdx]).toBe("276");

		const cmp = compareWards(published, ["19753", "19789"], "pois");
		const [cmpHeader, ...cmpRows] = compareCsv(cmp, wardMetric("pois"), "vi", {
			filterLabel: "test",
		}).split("\n");
		const cmpHeaders = csvCells(cmpHeader);
		expect(cmpHeaders[6]).toBe("POI (điểm)");
		expect(cmpHeaders).toContain("named_pois");
		const cmpNamedIdx = cmpHeaders.indexOf("named_pois");
		const phuXuanCmpRow = cmpRows
			.map(csvCells)
			.find((cells) => cells[0] === "19753");
		expect(phuXuanCmpRow?.[6]).toBe("488");
		expect(phuXuanCmpRow?.[cmpNamedIdx]).toBe("276");
	});
});

describe("P1.2 company evidence filter and per-row verification", () => {
	test("companyEvidenceTier keeps unverified rows separate from the 38 VietQR-verified rows", () => {
		const counts = { "verified-business": 0, reference: 0, review: 0 };
		for (const feature of companies.features) {
			counts[companyEvidenceTier(feature)] += 1;
		}
		expect(counts).toEqual({
			"verified-business": 38,
			reference: 734,
			review: 179,
		});

		// Unverified OSM/Overture rows never auto-verify without verifiedBusiness + evidence.
		expect(
			companyEvidenceTier({
				type: "Feature",
				properties: {
					id: "test/osm-unverified",
					siteType: "osm-company",
					sample: true,
					verification: "unverified",
					enterpriseCode: "3300000000",
				},
				geometry: { type: "Point", coordinates: [107.58, 16.47] },
			}),
		).toBe("reference");

		// Only an explicit verifiedBusiness flag with non-empty evidence upgrades a row.
		expect(
			companyEvidenceTier({
				type: "Feature",
				properties: {
					id: "test/1",
					sample: true,
					verification: "unverified",
					verifiedBusiness: true,
					evidence: "GPKD 2026",
				},
				geometry: { type: "Point", coordinates: [107.58, 16.47] },
			}),
		).toBe("verified-business");

		const onlyVerified = filterPoints(published, {
			...initialPoints,
			evidenceTiers: ["verified-business"],
		});
		expect(onlyVerified.companies?.features).toHaveLength(38);

		const state = defaultShareState();
		state.points.evidenceTiers = ["verified-business"];
		const encoded = encodeShareState(state);
		expect(encoded).toContain("evidence=verified-business");
		const decoded = decodeShareState(encoded);
		expect(decoded.state.points.evidenceTiers).toEqual(["verified-business"]);
	});

	test("PointControls separates verified evidence (38) from reference establishments (734)", () => {
		const vi = renderToStaticMarkup(
			createElement(
				Provider,
				{ locale: "vi" },
				createElement(PointControls, {
					data: published,
					filters: {
						...initialPoints,
						evidenceTiers: ["verified-business"],
					},
					onChange: () => undefined,
					selection: null,
					onSelect: () => undefined,
				}),
			),
		);
		expect(vi).toContain("Có bằng chứng doanh nghiệp");
		expect(vi).toContain("Cơ sở kinh doanh tham khảo");
		expect(vi).toContain("(38)");
		expect(vi).toContain("(734)");
		expect(vi).toContain("(179)");

		const emptyVi = renderToStaticMarkup(
			createElement(
				Provider,
				{ locale: "vi" },
				createElement(PointControls, {
					data: {
						...published,
						companies: { type: "FeatureCollection", features: [] },
					},
					filters: {
						...initialPoints,
						evidenceTiers: ["verified-business"],
					},
					onChange: () => undefined,
					selection: null,
					onSelect: () => undefined,
				}),
			),
		);
		expect(emptyVi).toMatch(/không có cơ sở nào có bằng chứng doanh nghiệp/i);

		const en = renderToStaticMarkup(
			createElement(
				Provider,
				{ locale: "en" },
				createElement(PointControls, {
					data: published,
					filters: {
						...initialPoints,
						evidenceTiers: ["verified-business"],
					},
					onChange: () => undefined,
					selection: null,
					onSelect: () => undefined,
				}),
			),
		);
		expect(en).toContain("With business evidence");
		expect(en).toContain("Reference establishments");
	});

	test("HuePointTable and points-export surface source, site_type, sample, verification, and named/total caption", () => {
		const overtureRow = companies.features.find(
			(f) =>
				f.properties?.siteType === "overture-place" && f.properties?.sample,
		);
		const osmRow = companies.features.find(
			(f) => f.properties?.siteType === "osm-company" && f.properties?.sample,
		);
		if (!overtureRow || !osmRow)
			throw new Error("missing overture-place or osm-company row");
		const subset: Data = {
			wards,
			pois: {
				type: "FeatureCollection",
				features: pois.features.slice(0, 2),
			},
			companies: {
				type: "FeatureCollection",
				features: [overtureRow, osmRow],
			},
		};
		const rows = pointRows(subset, { dataset: "companies" });
		expect(rows.some((r) => r.siteType === "osm-company")).toBe(true);
		expect(rows.some((r) => r.verification === "unverified")).toBe(true);
		expect(pointCsvFields).toContain("site_type");
		expect(pointCsvFields).toContain("sample");
		expect(pointCsvFields).toContain("verification");
		const csv = pointCoordinatesCsv(rows);
		expect(csv).toContain("osm-company");
		expect(csv).toContain("overture-place");
		expect(csv).toContain("unverified");

		const tableVi = renderToStaticMarkup(
			createElement(HuePointTable, {
				data: subset,
				locale: "vi",
			}),
		);
		expect(tableVi).toContain("Overture Places");
		expect(tableVi).toContain("OpenStreetMap");
		expect(tableVi).toContain("overture-place");
		expect(tableVi).toContain("osm-company");
		expect(tableVi).toMatch(/POI có tên.*tổng/i);
	});
});

describe("P1.2 zero-data wards in Atlas", () => {
	test("atlasCellStatus separates not-recorded-in-sample from missing-layer and excludes zero-data wards from lowest quintile", () => {
		const rows = atlasRows(published);
		const zeroAlley = rows.filter(
			(row) =>
				atlasCellStatus(row, "alleyDensity") === "not-recorded-in-sample",
		);
		expect(zeroAlley).toHaveLength(28);
		const zeroCompanies = rows.filter(
			(row) => atlasCellStatus(row, "companies") === "not-recorded-in-sample",
		);
		expect(zeroCompanies.map((row) => row.code).sort()).toEqual([
			"19873",
			"20050",
			"20071",
			"20101",
			"20182",
		]);
		const zeroPois = rows.filter(
			(row) => atlasCellStatus(row, "poiDensity") === "not-recorded-in-sample",
		);
		expect(zeroPois.map((row) => row.code).sort()).toEqual(["20179", "20182"]);

		const noRoadRows = atlasRows({ ...published, roads: undefined });
		expect(atlasCellStatus(noRoadRows[0], "alleyDensity")).toBe(
			"missing-layer",
		);

		const alleyClass = classifyAtlas(rows, "alleyDensity");
		expect(alleyClass.notRecorded).toHaveLength(28);
		expect(alleyClass.fill.size).toBe(12);

		const compClass = classifyAtlas(rows, "companies");
		expect(compClass.notRecorded).toHaveLength(5);
		expect(compClass.fill.has("20182")).toBe(false);
		expect(wardMissingColor).toBeTruthy();

		const htmlVi = renderToStaticMarkup(
			createElement(Atlas, {
				locale: "vi",
				onlineBasemap: false,
				data: published,
				scope: { wards: [], centers: [], industry: "cafe", radiusKm: 1 },
				update: () => undefined,
				loadRoads: () => undefined,
				initialMetric: "alleyDensity",
			}),
		);
		expect(htmlVi).toContain("Chưa ghi nhận trong mẫu");
		const htmlEn = renderToStaticMarkup(
			createElement(Atlas, {
				locale: "en",
				onlineBasemap: false,
				data: published,
				scope: { wards: [], centers: [], industry: "cafe", radiusKm: 1 },
				update: () => undefined,
				loadRoads: () => undefined,
				initialMetric: "companies",
			}),
		);
		expect(htmlEn).toContain("Not recorded in sample");
	});
});

describe("P1.2 Customers total label and Heritage bridgehead named POIs + CSV", () => {
	test("Customers explicitly labels 4-source POI total as not customers", () => {
		const center = { lon: 107.5983449, lat: 16.4695754 };
		const vi = renderToStaticMarkup(
			createElement(Customers, {
				locale: "vi",
				onlineBasemap: false,
				data: published,
				scope: {
					wards: [],
					centers: [center],
					industry: "cafe",
					radiusKm: 0.5,
				},
				update: () => undefined,
				loadRoads: () => undefined,
			}),
		);
		expect(vi).toContain(
			"POI thuộc 4 nhóm theo dõi (không phải số khách hàng)",
		);

		const en = renderToStaticMarkup(
			createElement(Customers, {
				locale: "en",
				onlineBasemap: false,
				data: published,
				scope: {
					wards: [],
					centers: [center],
					industry: "cafe",
					radiusKm: 0.5,
				},
				update: () => undefined,
				loadRoads: () => undefined,
			}),
		);
		expect(en).toContain("POIs in the 4 tracked groups (not customers)");
	});

	test("Heritage bridge summary reports 85 named / 172 unique POIs and exports unit-preserving CSV", () => {
		const summary = bridgePoiSummary(published);
		expect(summary).not.toBeNull();
		if (!summary) return;
		expect(summary.totalPois).toBe(172);
		expect(summary.totalNamedPois).toBe(85);
		expect(summary.bridges.map((row) => [row.name, row.namedPois])).toEqual([
			["Cầu Trường Tiền", 44],
			["Cầu Phú Xuân", 28],
			["Cầu Dã Viên", 7],
			["Cầu Nguyễn Hoàng", 6],
			["Cầu Chợ Dinh", 0],
		]);

		const csv = heritageBridgeSummaryCsv(summary, "vi");
		const [header, ...rows] = csv.split("\n");
		expect(header).toBe(
			"bridge_name,road_segments_count,unique_pois_250m_total,unique_pois_250m_named,unit_note",
		);
		expect(rows).toHaveLength(5);
		expect(rows[0]).toContain("Cầu Trường Tiền");
		expect(rows[0]).toContain(",3,72,44,");

		const htmlVi = renderToStaticMarkup(
			createElement(Heritage, { locale: "vi", onlineBasemap: false }),
		);
		expect(htmlVi).not.toContain("85 có tên / 172 POI duy nhất");
		expect(htmlVi).not.toMatch(/xuất csv/i);
	});

	test("cross-screen UI copy stays synchronized with published verified business counts", () => {
		const verified = companies.features.filter(
			(f) => f.properties?.verifiedBusiness === true,
		).length;
		const sampleTotal = companies.features.filter(
			(f) => f.properties?.sample !== false,
		).length;
		const unverifiedSample = sampleTotal - verified;
		expect(verified).toBe(HUE_ENTERPRISE_DENOMINATORS.verifiedBusinessCount);

		const uiFiles = [
			"src/features/hue/hue-workspace-copy.ts",
			"src/features/hue/PointControls.tsx",
			"src/features/hue/ScopeStats.tsx",
			"src/features/hue/SiteComparison.tsx",
			"src/features/hue/market-metrics.ts",
			"src/features/hue/guide/guide-content.ts",
			"src/app/credits/page.tsx",
		];
		const stalePattern =
			/\b37(?:\s*(?:DN|VietQR|doanh nghiệp|pháp nhân|of 772|\/772))|\b735\s*(?:điểm|sample)/i;
		for (const rel of uiFiles) {
			const content = readFileSync(join(import.meta.dir, "../..", rel), "utf8");
			expect(content).toContain(String(verified));
			expect(content).not.toMatch(stalePattern);
		}
		const pointControls = readFileSync(
			join(import.meta.dir, "../../src/features/hue/PointControls.tsx"),
			"utf8",
		);
		expect(pointControls).toContain(`${verified}/${sampleTotal}`);
		expect(pointControls).toContain(String(unverifiedSample));
	});
});
