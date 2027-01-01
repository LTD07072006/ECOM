import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type {
	CompareAnalysis,
	CompareSiteAnalysis,
	CompareVerdict,
	MatrixCell,
} from "../../src/features/hue/compare-analysis";
import type { Data } from "../../src/features/hue/model";
import { buildResearchReportAddon } from "../../src/features/hue/research-flow/report-addon";
import type { TopRun, TopSite } from "../../src/features/hue/site-ranking";
import type { EnrichedSiteResult } from "../../src/features/hue/site-score";

const {
	buildCompareReportSnapshot,
	defaultReportTitle,
	reportFileName,
	topAnalysisCompatibility,
} = await import("../../src/features/hue/report/compare-snapshot");
const { ExportPdf } = await import("../../src/features/hue/report/ExportPdf");

const defaultWeights = { demand: 40, competition: 35, access: 25 };

const financeNoteVi =
	"Ngược chiều vị trí và tài chính: chỉ số vị trí ưu tiên A, nhưng khoản dư thuê nghiêng về B.";
const financeNoteEn =
	"Location vs. finance conflict: location screening favors A, while rent headroom favors B.";

function makeVerdict(): CompareVerdict {
	return {
		state: "lead",
		comparedScope: "A/B",
		missingCNote: true,
		nextSiteSlot: "C",
		willReplaceC: false,
		leader: {
			index: 0,
			letter: "A",
			name: "Cà phê Chân Cầu",
			score: 70.1,
			scoreRaw: 70.07,
		},
		runnerUp: {
			index: 1,
			letter: "B",
			name: "Mọt",
			score: 59.9,
			scoreRaw: 59.87,
		},
		tiedLeaders: [],
		margin: 10.2,
		marginRaw: 10.2,
		thinSampleSites: [],
		hasThinSampleCaveat: false,
		needsRoadsLoad: false,
		missingAxesBySite: [],
		rankReversal: null,
		financeConflict: {
			status: "conflict",
			locationLeader: "A",
			financeLeader: "B",
			metric: "rentHeadroom",
			note: { vi: financeNoteVi, en: financeNoteEn },
		},
		headline: {
			vi: "Ưu tiên khảo sát A ở bán kính 500 m",
			en: "Prioritize surveying A at 500 m",
		},
		bullets: {
			vi: ["A đạt 70,1 điểm, cao hơn B 10,2 điểm.", financeNoteVi],
			en: ["A scores 70.1, ahead of B by 10.2 points.", financeNoteEn],
		},
	};
}

function makeSite(
	letter: "A" | "B",
	name: string,
	lon: number,
	lat: number,
): CompareSiteAnalysis {
	return {
		index: letter === "A" ? 0 : 1,
		letter,
		name,
		coords: { lon, lat },
		anchorId: null,
		scoreResult: {
			score: letter === "A" ? 70.1 : 59.9,
			scoreRaw: letter === "A" ? 70.07 : 59.87,
		} as unknown as EnrichedSiteResult,
		survey: {} as CompareSiteAnalysis["survey"],
		rank: letter === "A" ? 1 : 2,
		isLeader: letter === "A",
		isTiedLeader: false,
		warnings: [],
		cacheKey: `cache-${letter}`,
	} as CompareSiteAnalysis;
}

const siteA = makeSite("A", "Cà phê Chân Cầu", 107.5616013, 16.4539007);
const siteB = makeSite("B", "Mọt", 107.5983449, 16.4695754);

function makeAnalysis(
	overrides: Partial<CompareAnalysis> = {},
): CompareAnalysis {
	const cell = {
		radiusKm: 0.5,
		weights: defaultWeights,
		weightsLabel: "40/35/25",
		presetIndex: 1,
		status: "lead",
		scores: [70.1, 59.9],
		scoresRaw: [70.07, 59.87],
		leader: {
			index: 0,
			letter: "A",
			name: "Cà phê Chân Cầu",
			score: 70.1,
			scoreRaw: 70.07,
		},
		runnerUp: {
			index: 1,
			letter: "B",
			name: "Mọt",
			score: 59.9,
			scoreRaw: 59.87,
		},
		tiedLeaders: [],
		margin: 10.2,
		marginRaw: 10.2,
		scoredSiteCount: 2,
		isActive: true,
		reason: null,
	} as MatrixCell;
	const base = {
		industry: "cafe",
		industryLabel: { vi: "Quán cà phê", en: "Cafés" },
		competitorTerm: "competitor",
		competitorTermLabel: {
			vi: "đối thủ cùng ngành",
			en: "same-industry competitors",
		},
		broadGroupId: "food_drink",
		broadGroupLabel: { vi: "Ăn uống", en: "Food & drink" },
		radiusKm: 0.5,
		weights: { ...defaultWeights },
		weightsLabel: "40/35/25",
		weightsValid: true,
		weightsError: null,
		roadsLoaded: true,
		poisLoaded: true,
		dataVersion: "data-v1",
		formulaVersion: "hue-site-score.v2",
		referenceUnit: "ward",
		referenceSize: 36,
		cacheKeys: ["cache-key-with-pin-coordinates"],
		sites: [siteA, siteB],
		verdict: makeVerdict(),
		matrix: {
			radii: [0.25, 0.5, 0.75, 1],
			weightPresets: [defaultWeights],
			rows: [{ radiusKm: 0.5, referenceSize: 36, cells: [cell] }],
			cells: [cell],
			winsBySite: [
				{
					index: 0,
					letter: "A",
					name: "Cà phê Chân Cầu",
					wins: 4,
					ties: 0,
				},
			],
			ties: 0,
			validConfigs: 4,
			totalConfigs: 20,
			interpretationNote: {
				vi: "Không phải xác suất thành công.",
				en: "Never a probability of success.",
			},
			activeRadiusSensitivity: [],
		},
		multiRadiusSeries: {
			radii: [0.25, 0.5, 0.75, 1],
			referenceSizes: { 0.25: 34, 0.5: 36, 0.75: 36, 1: 36 },
			sites: [
				{
					index: 0,
					letter: "A",
					name: "Cà phê Chân Cầu",
					points: [],
				},
			],
			referenceNote: {
				vi: "Tập tham chiếu theo bán kính.",
				en: "Reference set by radius.",
			},
		},
	};
	return { ...base, ...overrides } as unknown as CompareAnalysis;
}

function makeTopSite(
	id: string,
	name: string,
	lon: number,
	lat: number,
	rank: number,
): TopSite {
	return {
		id,
		source: "osm",
		name,
		lon,
		lat,
		wardCode: "19753",
		wardName: "Phường Phú Xuân",
		rank,
		result: {
			score: 70.1,
			scoreRaw: 70.07,
			reason: null,
			thinSample: false,
		} as unknown as EnrichedSiteResult,
	};
}

function makeTop(overrides: Partial<TopRun> = {}): TopRun {
	return {
		key: "run-key",
		dataVersion: "data-v1",
		formulaVersion: "hue-site-score.v2",
		candidateMode: "poi",
		industry: "cafe",
		radiusKm: 0.5,
		weights: { ...defaultWeights },
		wardCode: "",
		wardName: "Toàn TP Huế",
		examined: 2,
		valid: 2,
		scored: 2,
		eligible: 2,
		skipped: 0,
		minDistanceM: 250,
		rejected: {},
		sites: [
			makeTopSite(
				"node/cafe-1",
				"Cà phê Chân Cầu",
				siteA.coords.lon,
				siteA.coords.lat,
				1,
			),
			makeTopSite("node/cafe-2", "Quán Khác", 107.58, 16.47, 2),
		],
		...overrides,
	};
}

describe("buildCompareReportSnapshot", () => {
	test("keeps config only and scrubs comparison when comparison is omitted", () => {
		const analysis = makeAnalysis();
		const top = makeTop();
		const snapshot = buildCompareReportSnapshot({
			data: {} as Data,
			analysis,
			top,
			locale: "vi",
			includeComparison: false,
			includeMap: false,
			createdAt: new Date("2026-12-22T03:00:00.000Z"),
		});

		expect(snapshot.includeComparison).toBe(false);
		expect(snapshot.includeFinance).toBe(false);
		expect(snapshot.analysis.sites).toEqual([]);
		expect(snapshot.analysis.verdict.state).toBe("empty");
		expect(snapshot.analysis.verdict.leader).toBeNull();
		expect(snapshot.analysis.verdict.headline.vi).not.toContain(
			"Cà phê Chân Cầu",
		);
		expect(snapshot.analysis.matrix.cells).toEqual([]);
		expect(snapshot.analysis.matrix.rows).toEqual([]);
		expect(snapshot.analysis.multiRadiusSeries.sites).toEqual([]);
		// Config still present.
		expect(snapshot.analysis.industry).toBe("cafe");
		expect(snapshot.analysis.radiusKm).toBe(0.5);
		expect(snapshot.analysis.weights).toEqual(defaultWeights);
		expect(snapshot.analysis.dataVersion).toBe("data-v1");
		expect(snapshot.analysis.referenceSize).toBe(36);
		// Top 5 still exported.
		expect(snapshot.top?.sites).toHaveLength(2);

		// Finance conflict and its bullet are scrubbed even though comparison
		// was already omitted; neutral note has no leader names.
		expect(snapshot.analysis.verdict.financeConflict.status).toBe("missing");
		expect(snapshot.analysis.verdict.financeConflict.financeLeader).toBeNull();
		expect(snapshot.analysis.verdict.financeConflict.note.en).not.toContain(
			"headroom favors",
		);

		// Inputs were not mutated.
		expect(analysis.sites).toHaveLength(2);
		expect(analysis.verdict.state).toBe("lead");
		expect(analysis.verdict.financeConflict.status).toBe("conflict");
		expect(analysis.verdict.bullets.en).toContain(financeNoteEn);

		// Deeply frozen and detached.
		expect(Object.isFrozen(snapshot)).toBe(true);
		expect(Object.isFrozen(snapshot.analysis)).toBe(true);
		expect(Object.isFrozen(snapshot.analysis.sites)).toBe(true);
		expect(Object.isFrozen(snapshot.analysis.verdict)).toBe(true);
		expect(Object.isFrozen(snapshot.top)).toBe(true);
		expect(() => {
			(snapshot.analysis.sites as unknown[]).push({});
		}).toThrow();
		expect(() => {
			(snapshot.analysis.weights as { demand: number }).demand = 99;
		}).toThrow();
	});

	test("finance is opt-in only and scrubbed from bullets when excluded", () => {
		const analysis = makeAnalysis();
		const excluded = buildCompareReportSnapshot({
			data: {} as Data,
			analysis,
			top: null,
			locale: "vi",
			includeMap: false,
		});
		expect(excluded.includeFinance).toBe(false);
		expect(excluded.analysis.verdict.financeConflict).toMatchObject({
			status: "missing",
			financeLeader: null,
			locationLeader: "A",
		});
		expect(excluded.analysis.verdict.bullets.en).not.toContain(financeNoteEn);
		expect(excluded.analysis.verdict.bullets.vi).not.toContain(financeNoteVi);
		expect(excluded.analysis.verdict.bullets.en).toHaveLength(1);
		expect(analysis.verdict.financeConflict.status).toBe("conflict");

		const included = buildCompareReportSnapshot({
			data: {} as Data,
			analysis,
			top: null,
			locale: "vi",
			includeMap: false,
			includeFinance: true,
		});
		expect(included.includeFinance).toBe(true);
		expect(included.analysis.verdict.financeConflict.status).toBe("conflict");
		expect(included.analysis.verdict.financeConflict.financeLeader).toBe("B");
		expect(included.analysis.verdict.bullets.en).toContain(financeNoteEn);
	});

	test("map pins combine matching top ranks and A/B/C letters", () => {
		const data = { version: "data-v1" } as Data;
		const top = makeTop();
		const analysis = makeAnalysis();
		const snapshot = buildCompareReportSnapshot({
			data,
			analysis,
			top,
			locale: "vi",
			includeMap: true,
		});

		expect(snapshot.map?.pins.map((pin) => pin.label)).toEqual([
			"#1 · A",
			"#2",
			"B",
		]);
		expect(snapshot.map?.pins[0]).toMatchObject({
			lon: siteA.coords.lon,
			lat: siteA.coords.lat,
		});
		expect(snapshot.map?.pins[0]).toMatchObject({
			radiusKm: 0.5,
		});
		expect(Object.isFrozen(snapshot.map)).toBe(true);

		const noMap = buildCompareReportSnapshot({
			data,
			analysis,
			top,
			locale: "vi",
			includeMap: false,
		});
		expect(noMap.map).toBeNull();
	});

	test("detects stale config and never mixes a stale Top 5 with comparison", () => {
		const analysis = makeAnalysis();
		const compatible = makeTop();
		expect(topAnalysisCompatibility(analysis, compatible)).toEqual({
			compatible: true,
			reasons: [],
		});

		const staleTop = makeTop({
			dataVersion: "data-v2",
			formulaVersion: "hue-site-score.v3",
			industry: "restaurant",
			radiusKm: 1,
			weights: { demand: 60, competition: 20, access: 20 },
		});
		const check = topAnalysisCompatibility(analysis, staleTop);
		expect(check.compatible).toBe(false);
		expect(check.reasons).toEqual([
			"data-version",
			"formula-version",
			"industry",
			"radius",
			"weights",
		]);

		const combined = buildCompareReportSnapshot({
			data: {} as Data,
			analysis,
			top: staleTop,
			locale: "vi",
			includeComparison: true,
			includeMap: true,
		});
		expect(combined.top).toBeNull();
		expect(combined.includeComparison).toBe(true);
		expect(combined.analysis.sites).toHaveLength(2);
		expect(combined.map?.pins.map((pin) => pin.label)).toEqual(["A", "B"]);

		const topOnly = buildCompareReportSnapshot({
			data: {} as Data,
			analysis,
			top: staleTop,
			locale: "vi",
			includeComparison: false,
			includeMap: true,
		});
		expect(topOnly.includeComparison).toBe(false);
		expect(topOnly.analysis.sites).toEqual([]);
		expect(topOnly.top?.radiusKm).toBe(1);
		// Top-only export reports the config the Top 5 run actually used.
		expect(topOnly.analysis.industry).toBe("restaurant");
		expect(topOnly.analysis.radiusKm).toBe(1);
		expect(topOnly.analysis.weightsLabel).toBe("60/20/20");
		expect(topOnly.analysis.dataVersion).toBe("data-v2");
		expect(topOnly.analysis.formulaVersion).toBe("hue-site-score.v3");
		const lastCall = topOnly.map;
		expect(lastCall?.pins[0].radiusKm).toBe(1);
		expect(lastCall?.pins.map((pin) => pin.label)).toEqual(["#1", "#2"]);
	});

	test("scrubs researchAddon financeSummary when includeFinance is false and keeps it when true", () => {
		const analysis = makeAnalysis();
		const addon = buildResearchReportAddon({
			locale: "vi",
			includeFinance: true,
			financeSummary: {
				monthlyRentVnd: 20_000_000,
				fixedCostVnd: 50_000_000,
				variableCostPerOrderVnd: 15_000,
				breakEvenOrdersPerDay: 55,
			},
		});
		const excluded = buildCompareReportSnapshot({
			data: {} as Data,
			analysis,
			top: null,
			locale: "vi",
			includeMap: false,
			includeFinance: false,
			researchAddon: addon,
		});
		expect(excluded.researchAddon?.financeIncluded).toBe(false);
		expect(excluded.researchAddon?.financeSummary).toBeNull();

		const included = buildCompareReportSnapshot({
			data: {} as Data,
			analysis,
			top: null,
			locale: "vi",
			includeMap: false,
			includeFinance: true,
			researchAddon: addon,
		});
		expect(included.researchAddon?.financeIncluded).toBe(true);
		expect(included.researchAddon?.financeSummary?.monthlyRentVnd).toBe(
			20_000_000,
		);
	});

	test("defaults, deterministic ISO time, title and Vietnam filename", () => {
		const analysis = makeAnalysis();
		const snapshot = buildCompareReportSnapshot({
			data: {} as Data,
			analysis,
			top: null,
			locale: "vi",
			includeMap: false,
			createdAt: new Date("2026-12-22T03:04:05.000Z"),
		});
		expect(snapshot.createdAt).toBe("2026-12-22T03:04:05.000Z");
		expect(snapshot.includeMethod).toBe(true);
		expect(snapshot.title).toBe(defaultReportTitle(analysis, "vi"));
		expect(snapshot.title).toContain("Quán cà phê");
		expect(snapshot.title).toContain("500 m");

		const titled = buildCompareReportSnapshot({
			data: {} as Data,
			analysis,
			top: null,
			locale: "en",
			title: "  My Huế study  ",
			includeMap: false,
		});
		expect(titled.title).toBe("My Huế study");

		expect(reportFileName("cafe", 0.5, "2026-12-22T18:30:00.000Z")).toBe(
			"Hue-Market-Research_cafe_500m_2026-12-23.pdf",
		);
		expect(reportFileName("restaurant", 1, "2026-12-22T03:00:00.000Z")).toBe(
			"Hue-Market-Research_restaurant_1000m_2026-12-22.pdf",
		);
	});

	test("D5: Top 5-only snapshot never leaks A/B researchAddon and synthesizes Top 5 scope", () => {
		const analysis = makeAnalysis();
		const top = makeTop({
			sites: [
				makeTopSite("node/top-1", "Quán Top Một", 107.57, 16.46, 1),
				makeTopSite("node/top-2", "Quán Top Hai", 107.58, 16.47, 2),
			],
		});
		const abAddon = buildResearchReportAddon({
			locale: "vi",
			includeFinance: true,
			sixQuestions: {
				"Khảo sát đâu trước?": "Ưu tiên A · Cà phê Chân Cầu trước",
			},
			financeSummary: { monthlyRentVnd: 25_000_000 },
		});

		const topOnly = buildCompareReportSnapshot({
			data: {} as Data,
			analysis,
			top,
			locale: "vi",
			includeComparison: false,
			includeMap: false,
			researchAddon: abAddon,
		});
		expect(topOnly.researchAddon).not.toBeNull();
		expect(
			topOnly.researchAddon?.sixQuestions["Khảo sát đâu trước?"],
		).toContain("Quán Top Một");
		expect(
			topOnly.researchAddon?.sixQuestions["Khảo sát đâu trước?"],
		).not.toContain("Cà phê Chân Cầu");
		expect(topOnly.researchAddon?.evidenceTable).toHaveLength(0);
		expect(topOnly.researchAddon?.financeIncluded).toBe(false);
		expect(topOnly.researchAddon?.financeSummary).toBeNull();

		const explicitTopAddon = buildResearchReportAddon({
			locale: "vi",
			includeFinance: true,
			sixQuestions: {
				"Khảo sát đâu trước?": "Addon riêng cho Top 5 · Quán Top Một",
			},
			financeSummary: { monthlyRentVnd: 19_000_000 },
		});
		const withExplicitTop = buildCompareReportSnapshot({
			data: {} as Data,
			analysis,
			top,
			locale: "vi",
			includeComparison: false,
			includeMap: false,
			researchAddon: abAddon,
			topResearchAddon: explicitTopAddon,
		});
		expect(
			withExplicitTop.researchAddon?.sixQuestions["Khảo sát đâu trước?"],
		).toContain("Addon riêng cho Top 5");
		expect(withExplicitTop.researchAddon?.financeIncluded).toBe(false);
		expect(withExplicitTop.researchAddon?.financeSummary).toBeNull();
	});

	test("D5: combined snapshot notes alignment difference when Top 5 #1 differs from A/B leader", () => {
		const analysis = makeAnalysis();
		const top = makeTop({
			sites: [
				makeTopSite("node/top-1", "Quán Top Một", 107.57, 16.46, 1),
				makeTopSite("node/top-2", "Quán Top Hai", 107.58, 16.47, 2),
			],
		});
		const abAddon = buildResearchReportAddon({
			locale: "vi",
			sixQuestions: {
				"Khảo sát đâu trước?": "Ưu tiên A · Cà phê Chân Cầu trước",
			},
		});
		const combined = buildCompareReportSnapshot({
			data: {} as Data,
			analysis,
			top,
			locale: "vi",
			includeComparison: true,
			includeMap: false,
			researchAddon: abAddon,
		});
		expect(
			combined.researchAddon?.sixQuestions["Khảo sát đâu trước?"],
		).toContain("Quán Top Một");
		expect(
			combined.researchAddon?.sixQuestions["Khảo sát đâu trước?"],
		).toContain("Cà phê Chân Cầu");
		expect(
			combined.researchAddon?.limitations.some((line) =>
				line.includes("Quán Top Một"),
			),
		).toBe(true);
	});
});

describe("ExportPdf dialog", () => {
	function render(
		locale: "vi" | "en",
		analysis: CompareAnalysis,
		top: TopRun | null = null,
		fromTop = false,
	): string {
		return renderToStaticMarkup(
			createElement(ExportPdf, {
				data: {} as Data,
				analysis,
				top,
				locale,
				fromTop,
			}),
		);
	}

	test("offers a direct A4 only for a current comparison, outside Top 5", () => {
		const quick = 'data-testid="pdf-quick-a4"';
		expect(render("vi", makeAnalysis())).toContain(quick);
		expect(render("en", makeAnalysis(), makeTop(), true)).not.toContain(quick);
		expect(render("vi", makeAnalysis({ sites: [] }))).not.toContain(quick);
		expect(
			render("vi", makeAnalysis(), makeTop({ radiusKm: 1 })),
		).not.toContain(quick);
	});

	test("shows test hooks, scope, default options and privacy note", () => {
		const html = render("vi", makeAnalysis(), makeTop());
		expect(html).toContain('data-testid="pdf-open"');
		expect(html).toContain('data-testid="pdf-dialog"');
		expect(html).toContain('data-testid="pdf-download"');
		expect(html).toContain('data-testid="pdf-title"');
		expect(html).toContain('data-testid="pdf-map"');
		expect(html).toContain('data-testid="pdf-comparison"');
		expect(html).toContain('data-testid="pdf-method"');
		expect(html).toContain('data-testid="pdf-finance"');
		expect(html).toContain('data-testid="pdf-print"');
		expect(html).toContain("Quán cà phê");
		expect(html).toContain("500 m");
		expect(html).toContain("Toàn TP Huế");
		expect(html).toContain("Cà phê Chân Cầu");
		expect(html).toContain("Top 5: 2 vị trí");
		expect(html).toContain("không tự chèn ghi chú riêng");
		// Method and comparison default on, finance never defaults on.
		expect(html).toMatch(/data-testid="pdf-comparison"[^>]*checked=""/);
		expect(html).toMatch(/data-testid="pdf-method"[^>]*checked=""/);
		expect(html).not.toMatch(/data-testid="pdf-finance"[^>]*checked=""/);
		expect(html).not.toContain('data-testid="pdf-empty"');
		expect(html).not.toMatch(/data-testid="pdf-download"[^>]*disabled=""/);
	});

	test("disables download and explains how to create a result when both are empty", () => {
		const empty = makeAnalysis({ sites: [] });
		const html = render("vi", empty, null);
		expect(html).toContain('data-testid="pdf-empty"');
		expect(html).toContain("Chưa có dữ liệu để xuất báo cáo.");
		expect(html).toMatch(/data-testid="pdf-download"[^>]*disabled=""/);
		expect(html).not.toContain('data-testid="pdf-options');
		expect(html).not.toContain('data-testid="pdf-comparison"');
	});

	test("requires an explicit valid part when Top 5 and comparison are stale", () => {
		const staleTop = makeTop({ radiusKm: 1 });
		const html = render("vi", makeAnalysis(), staleTop, true);
		expect(html).toContain('data-testid="pdf-stale"');
		expect(html).toContain(
			"Top 5 và so sánh đang khác phiên dữ liệu hoặc cấu hình chấm điểm.",
		);
		expect(html).toContain("bán kính");
		expect(html).toContain("Chỉ xuất Top 5");
		expect(html).toContain("Chỉ xuất so sánh A/B/C");
		expect(html).toContain('data-testid="pdf-stale-top"');
		expect(html).toContain('data-testid="pdf-stale-comparison"');
		expect(html).toMatch(/data-testid="pdf-comparison"[^>]*disabled=""/);
		// fromTop defaults the safe split to Top 5 only; still exportable.
		expect(html).toMatch(/data-testid="pdf-stale-top"[^>]*checked=""/);
	});

	test("keeps English copy and shows missing-layer notes", () => {
		const analysis = makeAnalysis({
			roadsLoaded: false,
			poisLoaded: false,
		});
		const html = render("en", analysis, null);
		expect(html).toContain("Download advanced PDF");
		expect(html).toContain("Report title");
		expect(html).toContain("Method appendix");
		expect(html).toContain("Six-criteria research appendix");
		expect(html).not.toContain("A1–A6");
		expect(html).not.toContain("Phụ lục A1–A6");
		expect(html).toContain("The road layer is not loaded");
		expect(html).toContain("The POI layer is not loaded");
		expect(html).toContain("The report never adds private notes");
	});

	test("loads the PDF module dynamically on export and exposes a print fallback", () => {
		const source = readFileSync(
			join(import.meta.dir, "../../src/features/hue/report/ExportPdf.tsx"),
			"utf8",
		);
		expect(source).toContain('await import("./export-pdf")');
		expect(source).toContain("await downloadPdf(snapshot)");
		expect(source).toContain("window.print()");
		expect(source).not.toMatch(/from\s+["']\.\/export-pdf["']/);
	});
});
