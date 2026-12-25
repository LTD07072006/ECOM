import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type ComponentProps, createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { MultiRadiusSeries } from "../../src/features/hue/compare-analysis";
import {
	buildCumulativeCashFlow,
	type CompareFinance,
	SURPLUS_BASIS_NOTE,
} from "../../src/features/hue/compare-finance";
import { WALKING_SCORING_NOTE } from "../../src/features/hue/compare-isochrone";
import {
	CumulativeCashFlowChart,
	SiteMultiRadiusChart,
	SiteRadarChart,
} from "../../src/features/hue/HueCharts";
import type { Data } from "../../src/features/hue/model";
import type { SiteResult } from "../../src/features/hue/site-score";
import {
	anchorExclusionKey,
	Compare,
	type CompareProps,
	findExactSitePoi,
} from "../../src/features/hue/studies/Compare";
import {
	demoCenters,
	type StudyScope,
} from "../../src/features/hue/studies/study";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const publishDir = join(import.meta.dir, "../../public/hue");

function loadLayer(name: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(publishDir, `${name}.geojson`), "utf8"),
	) as GeoJSON.FeatureCollection;
}

const publishedData: Data = {
	version: "hue-2026-test",
	city: loadLayer("city"),
	wards: loadLayer("wards"),
	roads: loadLayer("roads"),
	pois: loadLayer("pois"),
	companies: loadLayer("companies"),
};

const dataWithoutRoads: Data = {
	version: "hue-2026-test",
	city: publishedData.city,
	wards: publishedData.wards,
	pois: publishedData.pois,
	companies: publishedData.companies,
};

function renderWithLocale(locale: "vi" | "en", node: ReactElement): string {
	return renderToStaticMarkup(
		createElement(
			LocaleProvider,
			{ locale } as ComponentProps<typeof LocaleProvider>,
			node,
		),
	);
}

function renderCompare(
	locale: "vi" | "en",
	overrides: Partial<CompareProps> = {},
): string {
	const defaultScope: StudyScope = {
		wards: ["19789"],
		centers: demoCenters,
		industry: "cafe",
		radiusKm: 0.5,
	};
	return renderWithLocale(
		locale,
		createElement(Compare, {
			locale,
			onlineBasemap: false,
			data: publishedData,
			scope: defaultScope,
			update: () => {},
			loadRoads: () => {},
			...overrides,
		}),
	);
}

test("D15 print counts and Overture date follow loaded layers", () => {
	const companies = (publishedData.companies?.features ?? [])
		.filter((f) => f.properties?.source === "overture")
		.slice(0, 1)
		.map((f) => ({
			...f,
			properties: { ...f.properties, sourceDate: "2025-07-09" },
		}));
	const html = renderCompare("vi", {
		data: {
			...publishedData,
			companies: { type: "FeatureCollection", features: companies },
			pois: { type: "FeatureCollection", features: [] },
		},
	});
	expect(html).toContain(
		"0 POI, trong đó 0 điểm có tên; 1 điểm kinh doanh mẫu và 0 điểm cần duyệt",
	);
	expect(html).toContain("Overture 2025-07-09");
	expect(html).not.toContain("968 điểm kinh doanh mẫu");
});
const specFinanceA: CompareFinance = {
	rent: 10_000_000,
	fitOut: 120_000_000,
	payroll: 15_000_000,
	utilities: 3_000_000,
	operations: 2_000_000,
	price: 35_000,
	variableCost: 15_000,
	days: 30,
	orders: 70,
};

const specFinanceB: CompareFinance = {
	rent: 16_000_000,
	fitOut: 120_000_000,
	payroll: 15_000_000,
	utilities: 3_000_000,
	operations: 2_000_000,
	price: 35_000,
	variableCost: 15_000,
	days: 30,
	orders: 80,
};

describe("P0.4 · top-of-page verdict summary & Fieldwork handoff", () => {
	test("0 sites renders empty verdict guiding user to add site A first", () => {
		const html = renderCompare("vi", {
			scope: { wards: [], centers: [], industry: "cafe", radiusKm: 0.5 },
		});
		expect(html).toContain('data-verdict-state="empty"');
		expect(html).toContain("Chưa chọn điểm so sánh");
		expect(html).toContain("Chọn điểm A trên bản đồ");
		expect(html).not.toContain("Ghim tiếp theo sẽ thêm điểm A.");
		expect(html).not.toContain("/hue/fieldwork?from=compare");
	});

	test("1 site renders single-site verdict without declaring a winner", () => {
		const html = renderCompare("vi", {
			scope: {
				wards: [],
				centers: [demoCenters[0]],
				industry: "cafe",
				radiusKm: 0.5,
			},
		});
		expect(html).toContain('data-verdict-state="single"');
		expect(html).toContain("Ghim tiếp theo sẽ thêm điểm B.");
		expect(html).toContain("không tuyên bố thắng thua");
	});

	test("2 sites without roads prompts inline Load road layer CTA", () => {
		const html = renderCompare("vi", { data: dataWithoutRoads });
		expect(html).toContain('data-verdict-state="roads-unloaded"');
		expect(html).toContain("Cần tải lớp đường");
		expect(html).toContain("Tải lớp đường");
	});

	test("demo A/B with roads loaded renders lead verdict, thin-sample caveat, explainability, and privacy-safe Fieldwork href", () => {
		const html = renderCompare("vi", {
			scope: {
				wards: ["19789"],
				centers: demoCenters,
				industry: "cafe",
				radiusKm: 0.5,
				finance: [specFinanceA, specFinanceB],
			},
		});
		expect(html).toContain('data-verdict-state="lead"');
		expect(html).toContain("Xem nguyên nhân");
		expect(html).toContain("Chuyển sang Thực địa");
		expect(html).toContain("Cà phê Chân Cầu");
		expect(html).toContain("chưa có bằng chứng đang cho thuê");
		// Thin sample warning for site A (< 10 cafes)
		expect(html).toContain("mẫu mỏng");
		// Fieldwork link contains public spatial params only, ZERO private financial params
		const hrefMatch = html.match(/href="(\/hue\/fieldwork\?[^"]+)"/);
		expect(hrefMatch).not.toBeNull();
		const fieldworkHref = hrefMatch?.[1] ?? "";
		expect(fieldworkHref).toContain("from=compare");
		expect(fieldworkHref).toContain("industry=cafe");
		expect(fieldworkHref).not.toContain("rent");
		expect(fieldworkHref).not.toContain("payroll");
		expect(fieldworkHref).not.toContain("fitOut");
		expect(fieldworkHref).not.toContain("10000000");
		expect(fieldworkHref).not.toContain("120000000");
	});

	test("thin-sample warning sits next to the survey-A recommendation, not in the settings list", () => {
		// The review could not connect the thin-sample caveat to the verdict it
		// qualifies: it was rendered as a bullet far below the maps.
		const html = renderCompare("vi", {
			scope: {
				wards: ["19789"],
				centers: demoCenters,
				industry: "cafe",
				radiusKm: 0.5,
				finance: [specFinanceA, specFinanceB],
			},
		});
		expect(html).toContain('data-verdict-state="lead"');
		const badgePos = html.indexOf("Gợi ý khảo sát trước");
		const warningPos = html.indexOf("data-thin-sample-warning");
		const settingsPos = html.indexOf('class="study-compare-settings"');
		expect(badgePos).toBeGreaterThan(-1);
		expect(warningPos).toBeGreaterThan(badgePos);
		expect(settingsPos).toBeGreaterThan(warningPos);
		expect(html).toContain("Cảnh báo mẫu mỏng");
		expect(html).toContain("A (1");
		expect(html).not.toContain(
			"Cảnh báo mẫu mỏng (< 10 điểm cùng ngành): A (1 quán cà phê) — cần kiểm tra thêm đối thủ tại chỗ.</li>",
		);
	});

	test("POI totals say which group scope each page counts (Sites: all groups)", () => {
		// Sites counts every group while Customers counts only the 4 tracked groups,
		// so a POI that is neither is in this total but not that one (A 8 vs 4).
		const html = renderCompare("vi");
		expect(html).toContain("POI mọi nhóm");
		expect(html).not.toContain("POI trong vòng (mọi nhóm)");
		const en = renderCompare("en");
		expect(en).toContain("POIs, all groups");
	});

	test("3 sites indicates replacing C and shows desktop pair selector A/B, A/C, B/C", () => {
		const third = { lon: 107.5847, lat: 16.4637 };
		const html = renderCompare("vi", {
			scope: {
				wards: [],
				centers: [demoCenters[0], demoCenters[1], third],
				industry: "cafe",
				radiusKm: 0.5,
			},
		});
		expect(html).toContain("ghim mới sẽ thay điểm C");
		expect(html).toContain("A / B");
		expect(html).toContain("A / C");
		expect(html).toContain("B / C");
	});

	test("explainability section exposes raw value, unit, formula, version, and shared ward", () => {
		const html = renderCompare("vi");
		expect(html).toContain('id="compare-why-score"');
		expect(html).toContain("Vì sao có điểm này?");
		expect(html).not.toContain("hue-site-score.v2");
		expect(html).toContain("Phường dùng chung giữa các điểm");
		expect(html).toContain("Thuận Hóa");
		expect(html).toContain("Loại mốc");
	});
});

describe("P1.1 · 4×5 matrix, SiteMultiRadiusChart & industry-accurate SiteRadarChart", () => {
	test("Compare renders 4 radii × 5 weight presets = 20 matrix cells plus non-probability note", () => {
		const html = renderCompare("vi");
		expect(html).toContain('id="compare-matrix"');
		expect(html).toContain("Ma trận độ nhạy 4 bán kính × 5 bộ trọng số");
		for (const preset of [
			"40/35/25",
			"60/20/20",
			"25/55/20",
			"25/25/50",
			"34/33/33",
		]) {
			expect(html).toContain(preset);
		}
		const cellButtons = html.match(/class="study-compare-matrix-cell/g) ?? [];
		expect(cellButtons).toHaveLength(20);
		expect(html).toContain("KHÔNG phải xác suất kinh doanh thành công");
	});

	test("SiteMultiRadiusChart handles null gaps without plotting 0 and renders raw table", () => {
		const series: MultiRadiusSeries = {
			radii: [0.25, 0.5, 0.75, 1],
			referenceSizes: { 0.25: 12, 0.5: 20, 0.75: 22, 1: 24 },
			referenceNote: {
				vi: "Mỗi bán kính dùng bộ tham chiếu riêng.",
				en: "Each radius uses its own reference set.",
			},
			sites: [
				{
					index: 0,
					letter: "A",
					name: "Site A",
					points: [
						{
							radiusKm: 0.25,
							radiusMeters: 250,
							score: 70.5,
							scoreRaw: 70.5,
							percentiles: { demand: 70, competition: 80, access: 60 },
							percentilesRaw: { demand: 70, competition: 80, access: 60 },
							matchedPoiCount: 1,
							countedCompetitorCount: 1,
							broadGroupCount: 2,
							totalPoiCount: 4,
							demandProxy: 900,
							companiesCount: 2,
							majorRoadDistanceMeters: 89,
							majorRoadName: "Cầu Nguyễn Hoàng",
							mainRoadCount: 4,
							localRoadCount: 10,
							referenceSize: 12,
							thinSample: true,
							reason: null,
						},
						{
							radiusKm: 0.5,
							radiusMeters: 500,
							score: null,
							scoreRaw: null,
							percentiles: null,
							percentilesRaw: null,
							matchedPoiCount: 1,
							countedCompetitorCount: 1,
							broadGroupCount: 2,
							totalPoiCount: 8,
							demandProxy: 3500,
							companiesCount: 3,
							majorRoadDistanceMeters: 89,
							majorRoadName: "Cầu Nguyễn Hoàng",
							mainRoadCount: 5,
							localRoadCount: 20,
							referenceSize: 20,
							thinSample: true,
							reason: "sparse",
						},
						{
							radiusKm: 0.75,
							radiusMeters: 750,
							score: 68.0,
							scoreRaw: 68.0,
							percentiles: { demand: 68, competition: 75, access: 58 },
							percentilesRaw: { demand: 68, competition: 75, access: 58 },
							matchedPoiCount: 2,
							countedCompetitorCount: 2,
							broadGroupCount: 5,
							totalPoiCount: 18,
							demandProxy: 7000,
							companiesCount: 5,
							majorRoadDistanceMeters: 89,
							majorRoadName: "Cầu Nguyễn Hoàng",
							mainRoadCount: 6,
							localRoadCount: 30,
							referenceSize: 22,
							thinSample: true,
							reason: null,
						},
						{
							radiusKm: 1,
							radiusMeters: 1000,
							score: 65.7,
							scoreRaw: 65.7,
							percentiles: { demand: 65, competition: 72, access: 55 },
							percentilesRaw: { demand: 65, competition: 72, access: 55 },
							matchedPoiCount: 2,
							countedCompetitorCount: 2,
							broadGroupCount: 6,
							totalPoiCount: 32,
							demandProxy: 12000,
							companiesCount: 8,
							majorRoadDistanceMeters: 89,
							majorRoadName: "Cầu Nguyễn Hoàng",
							mainRoadCount: 8,
							localRoadCount: 45,
							referenceSize: 24,
							thinSample: true,
							reason: null,
						},
					],
				},
			],
		};

		const htmlVi = renderWithLocale(
			"vi",
			createElement(SiteMultiRadiusChart, { series, activeRadiusKm: 0.5 }),
		);
		// 3 non-null dots (never 4, because 500 m is null) and only 1 polyline segment (750->1000 m)
		expect(htmlVi.match(/<circle /g) ?? []).toHaveLength(3);
		expect(htmlVi.match(/<polyline /g) ?? []).toHaveLength(1);
		expect(htmlVi).toContain("Cầu Nguyễn Hoàng · 89 m");
		expect(htmlVi).toContain("Mỗi bán kính dùng bộ tham chiếu riêng.");
		expect(htmlVi).toContain("250 m");
		expect(htmlVi).toContain("750 m");
	});

	test("SiteRadarChart uses selected industry labels and same-category wording for school/tourism", () => {
		const makeResult = (
			target: "cafe" | "restaurant" | "school" | "tourism",
			counted: number,
		): SiteResult =>
			({
				pin: { name: "Mốc A", lon: 107.56, lat: 16.45 },
				target,
				percentiles: { demand: 70, competition: 80, access: 60 },
				competitors: counted,
				countedCompetitorCount: counted,
				matchedPoiCount: counted,
				broadGroupId:
					target === "school"
						? "education"
						: target === "tourism"
							? "tourism"
							: "food",
				broadGroupLabel:
					target === "school"
						? { vi: "Giáo dục", en: "Education" }
						: target === "tourism"
							? { vi: "Du lịch", en: "Tourism" }
							: { vi: "Ăn uống", en: "Food & drink" },
				broadGroupCount: 180,
			}) as unknown as SiteResult;

		const cafeVi = renderWithLocale(
			"vi",
			createElement(SiteRadarChart, { results: [makeResult("cafe", 41)] }),
		);
		expect(cafeVi).toContain("41 Quán cà phê");
		expect(cafeVi).toContain("nhóm rộng Ăn uống: 180");
		expect(cafeVi).not.toContain("41 điểm Ăn uống");

		const schoolVi = renderWithLocale(
			"vi",
			createElement(SiteRadarChart, { results: [makeResult("school", 3)] }),
		);
		expect(schoolVi).toContain("3 điểm cùng loại (Trường học)");

		const tourismEn = renderWithLocale(
			"en",
			createElement(SiteRadarChart, { results: [makeResult("tourism", 11)] }),
		);
		expect(tourismEn).toContain("11 same-category places (Tourism)");
	});
});

describe("desktop compare canvases share one usable box across engines", () => {
	test("floats both control strips and removes the inner HueMap border", () => {
		const css = readFileSync(
			join(import.meta.dir, "../../src/features/hue/studies/compare.css"),
			"utf8",
		);
		expect(css).toMatch(
			/\.study-compare-map \.study-map \.hue-map\s*\{[^}]*border:\s*0/,
		);
		expect(css).toMatch(
			/\.study-compare-map \.study-map \.hue-tools\s*\{[^}]*position:\s*absolute/,
		);
		expect(css).toMatch(
			/\.study-compare-map \.ol-compare-toolbar\s*\{[^}]*position:\s*absolute/,
		);
		expect(css).toMatch(
			/\.study-compare-map \.ol-compare-status\s*\{[^}]*position:\s*absolute/,
		);
	});

	/* BUG-07: the floating toolbar must wrap instead of scrolling sideways and
	   clipping its last buttons inside the ~669 px compare panes. */
	test("wraps the OpenLayers compare toolbar instead of scrolling it", () => {
		const css = readFileSync(
			join(import.meta.dir, "../../src/features/hue/studies/compare.css"),
			"utf8",
		);
		const rule = (selector: string) => {
			const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			return [...css.matchAll(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, "g"))]
				.map((match) => match[1])
				.join("\n");
		};
		const toolbar = rule(".study-compare-map .ol-compare-toolbar");
		const group = rule(
			".study-compare-map .ol-compare-toolbar .ol-compare-toolgroup",
		);
		expect(toolbar).toContain("flex-wrap: wrap");
		expect(toolbar).not.toContain("overflow-x: auto");
		expect(toolbar).not.toContain("flex-wrap: nowrap");
		expect(group).toContain("flex-wrap: wrap");
		expect(group).toContain("white-space: normal");
		expect(group).not.toContain("white-space: nowrap");
	});
});

describe("P1.2 · layout order and 6 non-empty accessible grouped tabs", () => {
	test("exposes real-score mobile cards and linked local culture cards", () => {
		const html = renderCompare("vi");
		expect(html).toContain("study-compare-mobile-v5");
		expect(html).toContain("Cà phê Chân Cầu");
		expect(html).toContain("/hue/media/ca-phe-muoi.webp");
		expect(html).toContain("/hue/media/lang-huong-thuy-xuan.webp");
		expect(html).toContain("1.432.986");
	});

	test("renders verdict -> toolbar -> map stage -> difference table -> 6 non-empty tabs", () => {
		const html = renderCompare("vi");
		const verdictPos = html.indexOf('id="compare-verdict-title"');
		const toolbarPos = html.indexOf('class="study-compare-toolbar');
		const stagePos = html.indexOf('class="study-compare-stage');
		const tablePos = html.indexOf('id="study-compare-table"');
		const tabsPos = html.indexOf('role="tablist"');

		expect(verdictPos).toBeGreaterThan(-1);
		expect(toolbarPos).toBeGreaterThan(verdictPos);
		expect(stagePos).toBeGreaterThan(toolbarPos);
		expect(tablePos).toBeGreaterThan(stagePos);
		expect(tabsPos).toBeGreaterThan(tablePos);

		const tabs = html.match(/role="tab"/g) ?? [];
		const panels = html.match(/role="tabpanel"/g) ?? [];
		expect(tabs).toHaveLength(6);
		expect(panels).toHaveLength(6);

		for (const label of [
			"Tổng quan",
			"Thị trường",
			"Tiếp cận",
			"Tài chính",
			"Rủi ro",
			"Báo cáo",
		]) {
			expect(html).toContain(label);
		}

		// Verify no tabpanel is empty
		for (const id of [
			"overview",
			"market",
			"access",
			"finance",
			"risks",
			"report",
		]) {
			const marker = `id="compare-panel-${id}"`;
			const idx = html.indexOf(marker);
			expect(idx).toBeGreaterThan(-1);
			expect(html.slice(idx, idx + 400)).toContain("<section");
		}
	});
});

describe("P1.3 · financial thresholds, blank scenarios, 12/24/36m cash flow & synced print report", () => {
	test("renders pairwise order threshold (80 match / 81 beat), blank scenarios as Chưa nhập, and synced print report", () => {
		const html = renderCompare("vi", {
			scope: {
				wards: ["19789"],
				centers: demoCenters,
				industry: "cafe",
				radiusKm: 0.5,
				finance: [specFinanceA, specFinanceB],
			},
		});

		expect(html).toContain(
			"B phải bán bao nhiêu đơn/ngày để vượt A nếu A giữ nguyên?",
		);
		expect(html).toContain("Đạt 80 đơn/ngày để bằng chính xác A");
		expect(html).toContain("Đạt 81 đơn/ngày để vượt hẳn A");
		expect(html).toContain("12.600.000 ₫");
		// Blank low/high scenario cells never render NaN or 0
		expect(html).toContain("Chưa nhập");
		expect(html).not.toContain("NaN");
		expect(html).not.toContain("Infinity");
		// Cash flow section & surplus framing note
		expect(html).toContain("Dòng tiền tích lũy 12 / 24 / 36 tháng");
		expect(html).toContain(SURPLUS_BASIS_NOTE.vi);
		expect(html).toContain("10 tháng");

		// Print report carries synced verdict, finance inputs, horizon & unmodeled costs
		const reportIdx = html.indexOf('id="hue-compare-report"');
		expect(reportIdx).toBeGreaterThan(-1);
		const reportHtml = html.slice(reportIdx);
		expect(reportHtml).toContain("Kết luận đầu trang (đồng bộ)");
		expect(reportHtml).toContain("Cảnh báo mẫu mỏng");
		expect(reportHtml).toContain("10.000.000 ₫");
		expect(reportHtml).toContain("16.000.000 ₫");
		expect(reportHtml).toContain("12 tháng");
		expect(reportHtml).toContain("khấu hao");
	});

	test("renders losing-side warning when both sites are losing money", () => {
		const losingA: CompareFinance = { ...specFinanceA, orders: 10 };
		const losingB: CompareFinance = { ...specFinanceB, orders: 10 };
		const html = renderCompare("vi", {
			scope: {
				wards: [],
				centers: demoCenters,
				industry: "cafe",
				radiusKm: 0.5,
				finance: [losingA, losingB],
			},
		});
		expect(html).toContain("đều đang lỗ ở ngưỡng này");
		expect(html).toContain("Chưa hoàn vốn");
	});

	test("CumulativeCashFlowChart hides payback when surplus <= 0 and separates refundable deposit", () => {
		const profitable = buildCumulativeCashFlow(specFinanceA, 24, {
			deposit: 30_000_000,
			depositRefundMonth: 24,
		});
		const losing = buildCumulativeCashFlow({ ...specFinanceB, orders: 20 }, 24);

		const htmlEn = renderWithLocale(
			"en",
			createElement(CumulativeCashFlowChart, {
				horizon: 24,
				sites: [
					{ letter: "A", name: "Site A", schedule: profitable },
					{ letter: "B", name: "Site B", schedule: losing },
				],
			}),
		);
		expect(htmlEn).toContain("24-month cumulative cash flow");
		expect(htmlEn).toContain("10 mo");
		expect(htmlEn).toContain("No payback");
		expect(htmlEn).toContain("30,000,000 ₫");
		expect(htmlEn).toContain("refunded M24");
		expect(htmlEn).toContain(SURPLUS_BASIS_NOTE.en);
		expect(htmlEn).not.toContain("NaN");
	});
});

describe("P1.4 · walking isochrone unconfigured hiding & VI/EN parity", () => {
	test("hides/disables live walking action with honest status note when unconfigured", () => {
		const htmlVi = renderCompare("vi", {
			initialIsochroneAvailability: {
				configured: false,
				provider: "none",
				source: "none",
				reachable: true,
			},
		});
		expect(htmlVi).toContain("Chưa cấu hình Valhalla");
		expect(htmlVi).toContain("không vẽ vòng tròn thay thế");
		expect(htmlVi).not.toMatch(/<button[^>]*disabled[^>]*>[^<]*Valhalla/);

		const htmlEn = renderCompare("en", {
			initialIsochroneAvailability: {
				configured: false,
				provider: "none",
				source: "none",
				reachable: true,
			},
		});
		expect(htmlEn).toContain("Valhalla unconfigured");
		expect(htmlEn).toContain("no substitute circles are drawn");
	});

	test("enables walking catchment controls and renders WALKING_SCORING_NOTE when configured", () => {
		const htmlEn = renderCompare("en", {
			initialIsochroneAvailability: {
				configured: true,
				provider: "valhalla",
				source: "valhalla",
				reachable: true,
			},
		});
		expect(htmlEn).toContain("Walking 5/10/15 min");
		expect(htmlEn).toContain("5 min");
		expect(htmlEn).toContain("10 min");
		expect(htmlEn).toContain("15 min");
		expect(htmlEn).toContain(WALKING_SCORING_NOTE.en);
		expect(htmlEn).not.toContain("Valhalla unconfigured");
	});

	test("full English render has VI/EN parity across all new P0.4 / P1.1–P1.4 sections", () => {
		const htmlEn = renderCompare("en", {
			scope: {
				wards: ["19789"],
				centers: demoCenters,
				industry: "cafe",
				radiusKm: 0.5,
				finance: [specFinanceA, specFinanceB],
			},
		});
		for (const expected of [
			"Prioritize site survey",
			"Why this score",
			"Send to Fieldwork",
			"4-radius × 5-weight sensitivity matrix",
			"NOT probability of business success",
			"Overview",
			"Market",
			"Access",
			"Finance",
			"Risks &amp; Limits",
			"Print Report",
			"how many orders/day must B sell to beat A if A stays unchanged?",
			"Needs 80 orders/day for an exact tie with A",
			"Needs 81 orders/day to strictly beat A",
			"12 / 24 / 36-month cumulative cash flow",
			"Not entered",
			"Executive summary (synced)",
		]) {
			expect(htmlEn).toContain(expected);
		}
		expect(htmlEn).not.toContain("NaN");
	});
});

describe("P0.2 · decoupled site source names, opt-in per-POI exclusion & prefer handoff", () => {
	test("findExactSitePoi ignores industry filter and refuses to snap > 5 m away", () => {
		const exact = findExactSitePoi(publishedData, demoCenters[0]);
		expect(exact).not.toBeNull();
		expect(exact?.name).toContain("Cà phê Chân Cầu");

		const farPoint = {
			lon: demoCenters[0].lon + 0.0002,
			lat: demoCenters[0].lat + 0.0002,
		};
		expect(findExactSitePoi(publishedData, farPoint)).toBeNull();
	});

	test("anchorExclusionKey is scoped by industry:poiId instead of numeric slot index", () => {
		expect(anchorExclusionKey("cafe", "node/1")).toBe("cafe:node/1");
		expect(anchorExclusionKey("restaurant", "node/1")).toBe(
			"restaurant:node/1",
		);
		expect(anchorExclusionKey("cafe", "node/1")).not.toBe(
			anchorExclusionKey("restaurant", "node/1"),
		);
	});

	test("switching industry from cafe to restaurant preserves real cafe site names", () => {
		const htmlRest = renderCompare("vi", {
			scope: {
				wards: ["19789"],
				centers: demoCenters,
				industry: "restaurant",
				radiusKm: 0.5,
			},
		});
		expect(htmlRest).toContain("Cà phê Chân Cầu");
		expect(htmlRest).toContain("Mọt");
		// Exclusion toggle is only shown when the source POI matches the selected industry
		expect(htmlRest).not.toContain("study-compare-anchor-check");
	});

	test("emits prefer=<slot> in Fieldwork handoff URL when a leader exists and omits it on single/empty", () => {
		const htmlLead = renderCompare("vi", {
			scope: {
				wards: ["19789"],
				centers: demoCenters,
				industry: "cafe",
				radiusKm: 0.5,
			},
		});
		expect(htmlLead).toContain('data-verdict-state="lead"');
		const hrefMatch = htmlLead.match(/href="(\/hue\/fieldwork\?[^"]+)"/);
		expect(hrefMatch).not.toBeNull();
		expect(hrefMatch?.[1] ?? "").toMatch(/prefer=[ABC]/);

		const htmlSingle = renderCompare("vi", {
			scope: {
				wards: [],
				centers: [demoCenters[0]],
				industry: "cafe",
				radiusKm: 0.5,
			},
		});
		expect(htmlSingle).not.toContain("prefer=");
	});
});

describe("BUG-13/14 · site names in coordinate edit headings and print report", () => {
	const third = { lon: 107.5847, lat: 16.4637 };
	const threeCenters = [demoCenters[0], demoCenters[1], third];
	const reportScope = (html: string) => {
		const reportIdx = html.indexOf('id="hue-compare-report"');
		expect(reportIdx).toBeGreaterThan(-1);
		const scopeIdx = html.indexOf("Phạm vi đã dùng", reportIdx);
		expect(scopeIdx).toBeGreaterThan(-1);
		const dd = html.indexOf("<dd>", scopeIdx);
		return html.slice(dd, html.indexOf("</dd>", dd));
	};

	/* BUG-13: the edit heading swapped lat/lon into formatDdHemisphere so every
	   site printed "A · —"; it must keep the A · <name> · <coordinates> heading. */
	test("edit headings keep the site letter and print resolved names plus real coordinates", () => {
		const html = renderCompare("vi", {
			scope: {
				wards: ["19789"],
				centers: demoCenters,
				industry: "cafe",
				radiusKm: 0.5,
			},
		});
		const heads = [
			...html.matchAll(
				/study-compare-site-head"><strong>([\s\S]*?)<\/strong>/g,
			),
		].map((match) => match[1]);
		expect(heads).toHaveLength(2);
		expect(heads[0]).toContain("A · Cà phê Chân Cầu · ");
		expect(heads[1]).toContain("B · Mọt · ");
		expect(heads[0]).toContain("16.45390° N · 107.56160° E");
		expect(heads[1]).toContain("16.46958° N · 107.59834° E");
		expect(heads.join("")).not.toContain("· —");
	});

	/* BUG-14: the report listed bare letters with coordinates; it must name
	   every site A/B/C and still print the coordinates. */
	test("print report scope names all three sites and keeps their coordinates", () => {
		const html = renderCompare("vi", {
			scope: {
				wards: ["19789"],
				centers: threeCenters,
				industry: "cafe",
				radiusKm: 0.5,
			},
		});
		const scope = reportScope(html);
		expect(scope).toContain("A · Cà phê Chân Cầu · ");
		expect(scope).toContain("B · Mọt · ");
		expect(scope).toContain("C · ");
		expect(scope).toContain("16.45390° N · 107.56160° E");
		expect(scope).toContain("16.46958° N · 107.59834° E");
		expect(scope).toContain("16.46370° N · 107.58470° E");
		expect(scope).not.toContain("A —");
		expect(scope).not.toContain("B —");
	});

	/* BUG-13: the Y-axis label must never be squeezed into one character per
	   line; the CSS gives it nowrap and a minimum width. */
	test("opportunity matrix Y-axis label is never wrapped per character", () => {
		const css = readFileSync(
			join(import.meta.dir, "../../src/features/hue/studies/compare.css"),
			"utf8",
		);
		const rule = [...css.matchAll(/\.matrix-y\s*\{([^}]*)\}/g)]
			.map((match) => match[1])
			.join("\n");
		expect(rule).toContain("white-space: nowrap");
		expect(rule).toContain("min-inline-size");
		expect(rule).toContain("text-align: end");
	});
});
