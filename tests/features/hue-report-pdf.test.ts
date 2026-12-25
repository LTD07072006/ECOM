import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import type {
	CompareAnalysis,
	CompareSiteAnalysis,
} from "../../src/features/hue/compare-analysis";
import {
	buildCompareReportSnapshot,
	buildTopOnlyResearchAddon,
	type ReportSnapshot,
} from "../../src/features/hue/report/compare-snapshot";
import {
	buildReportPdf,
	rejectedReasonLabel,
	type ReportPdfFonts,
	reportFileName,
} from "../../src/features/hue/report/export-pdf";
import {
	truncateText,
	wrapText,
} from "../../src/features/hue/report/pdf-layout";
import {
	buildExecutiveSummary,
	buildSixQuestions,
	deriveSummaryDecision,
} from "../../src/features/hue/research-flow/ExecutiveSummaryCard";
import { computeMarketAndBreakEven } from "../../src/features/hue/research-flow/analysis-extension";
import { evaluateCandidate } from "../../src/features/hue/research-flow/evaluation";
import { buildEvidenceSummary } from "../../src/features/hue/research-flow/evidence";
import {
	buildResearchReportAddon,
	type ResearchReportAddon,
} from "../../src/features/hue/research-flow/report-addon";
import type { TopRun, TopSite } from "../../src/features/hue/site-ranking";
import type {
	EnrichedSiteResult,
	PillarKey,
} from "../../src/features/hue/site-score";

const fontsDir = join(import.meta.dir, "../../public/fonts");
const fonts: ReportPdfFonts = {
	regular: new Uint8Array(
		readFileSync(join(fontsDir, "BeVietnamPro-Regular.ttf")),
	),
	bold: new Uint8Array(readFileSync(join(fontsDir, "BeVietnamPro-Bold.ttf"))),
};

type ResultOptions = {
	percentiles?: { demand: number; competition: number; access: number } | null;
	score?: number | null;
	scoreRaw?: number | null;
	reason?: "missing" | "outside" | "sparse" | "radius" | "weights" | null;
	thinSample?: boolean;
	matchedPoiCount?: number | null;
	countedCompetitorCount?: number | null;
	broadGroupCount?: number | null;
	totalPois?: number | null;
	establishments?: number | null;
	missingAxes?: PillarKey[];
	multiWard?: boolean;
	outsideShare?: number;
	road?: { name: string; meters: number } | null;
	density?: number | null;
};

function makeResult(
	name: string,
	lon: number,
	lat: number,
	options: ResultOptions = {},
): EnrichedSiteResult {
	const weights = { demand: 40, competition: 35, access: 25 };
	const percentiles = options.percentiles ?? null;
	const explain = (
		axis: PillarKey,
		percentile: number | null,
		weight: number,
	) => ({
		axis,
		label: { vi: axis, en: axis },
		rawValue: null,
		unit: "",
		spatialScope: "",
		formula: "",
		sampleSize: 10,
		referenceSize: 30,
		referenceUnit: "ward-representative-center-circle",
		referenceVersion: "486b49f895ada229",
		formulaVersion: "hue-site-score.v2",
		percentileRaw: percentile,
		percentileDisplay: percentile,
		weight,
		weightedContributionRaw:
			percentile === null ? null : (percentile * weight) / 100,
		weightedContributionDisplay:
			percentile === null
				? null
				: Math.round(((percentile * weight) / 100) * 100) / 100,
		competitionInverted: axis === "competition",
		status: percentile === null ? "missing" : "ok",
		statusReason: null,
	});
	const road = options.road;
	return {
		pin: { lon, lat, name },
		ward: "19753",
		wardName: "Phường Phú Xuân",
		proxy: 12345.67,
		proxyRaw: 12345.671,
		companies: 45,
		companyPoints: 45,
		establishments: options.establishments ?? 12,
		competitors: options.countedCompetitorCount ?? 8,
		matchedPoiCount: options.matchedPoiCount ?? 14,
		countedCompetitorCount: options.countedCompetitorCount ?? 8,
		excludedAnchorIds: [],
		excludedReason: null,
		competitorTerm: "competitor",
		broadGroupId: "food",
		broadGroupLabel: { vi: "Ăn uống", en: "Food & drink" },
		broadGroupCount: options.broadGroupCount ?? 31,
		main: 4,
		local: 9,
		nearestMajorRoad: road
			? {
					id: "road-1",
					name: road.name,
					kind: "residential",
					meters: road.meters,
					measurementBasis: "centerline-or-bridge-geometric",
					note: { vi: "Đo mép tim đường", en: "Measured to centreline" },
				}
			: null,
		percentiles,
		percentilesRaw: percentiles,
		score: options.score ?? null,
		scoreRaw: options.scoreRaw ?? null,
		reason: options.reason ?? null,
		missingAxes: options.missingAxes ?? [],
		axisStates: {
			demand: percentiles ? "ok" : "missing",
			competition: percentiles ? "ok" : "missing",
			access: percentiles?.access === null ? "missing" : "ok",
		},
		remediation: null,
		referenceSize: 30,
		sampleSize: options.totalPois ?? 120,
		thinSample: options.thinSample ?? false,
		wardShares: [],
		multiWard: options.multiWard ?? false,
		outsideShare: options.outsideShare ?? 0,
		residentProxy: {
			weightedDensityPerKm2: options.density ?? 4123.4,
		},
		coverage: {
			totalPois: options.totalPois ?? 120,
			matchedIndustryPois: options.matchedPoiCount ?? 14,
			countedCompetitors: options.countedCompetitorCount ?? 8,
			broadGroupPois: options.broadGroupCount ?? 31,
			roadsLoaded: true,
			poisLoaded: true,
			companiesLoaded: true,
			thinSample: options.thinSample ?? false,
			thinSampleThreshold: 10,
		},
		pillarExplain: {
			demand: explain("demand", percentiles?.demand ?? null, weights.demand),
			competition: explain(
				"competition",
				percentiles?.competition ?? null,
				weights.competition,
			),
			access: explain("access", percentiles?.access ?? null, weights.access),
		},
		referenceUnit: "ward-representative-center-circle",
		referenceVersion: "486b49f895ada229",
		formulaVersion: "hue-site-score.v2",
		cacheKey: `cache-${name}`,
	} as unknown as EnrichedSiteResult;
}

function makeCompareSite(
	letter: "A" | "B" | "C",
	index: number,
	name: string,
	lon: number,
	lat: number,
	result: EnrichedSiteResult,
	rank: number | null,
	options: { tiedLeader?: boolean } = {},
): CompareSiteAnalysis {
	return {
		index,
		letter,
		name,
		coords: { lon, lat },
		anchorId: null,
		scoreResult: result,
		survey: {},
		rank,
		isLeader: rank === 1 && !options.tiedLeader,
		isTiedLeader: options.tiedLeader ?? false,
		warnings: result.thinSample
			? [
					{
						code: "thin-sample",
						severity: "warning",
						message: {
							vi: "Mẫu mỏng (<10 POI cùng ngành)",
							en: "Thin sample (<10 same-industry POIs)",
						},
					},
				]
			: [],
		cacheKey: `cmp-${letter}`,
	} as unknown as CompareSiteAnalysis;
}

function makeAnalysis(
	overrides: Partial<CompareAnalysis> = {},
): CompareAnalysis {
	const base = {
		industry: "cafe",
		industryLabel: { vi: "Quán cà phê", en: "Cafés" },
		competitorTerm: "competitor",
		competitorTermLabel: {
			vi: "đối thủ cùng ngành",
			en: "same-industry competitors",
		},
		broadGroupId: "food",
		broadGroupLabel: { vi: "Ăn uống", en: "Food & drink" },
		radiusKm: 0.5,
		weights: { demand: 40, competition: 35, access: 25 },
		weightsLabel: "40/35/25",
		weightsValid: true,
		weightsError: null,
		roadsLoaded: true,
		poisLoaded: true,
		dataVersion: "hue-2026-test",
		formulaVersion: "hue-site-score.v2",
		referenceUnit: "ward-representative-center-circle",
		referenceSize: 30,
		cacheKeys: [],
		sites: [] as CompareSiteAnalysis[],
		verdict: {
			state: "lead",
			comparedScope: "city",
			missingCNote: false,
			nextSiteSlot: "C",
			willReplaceC: false,
			leader: null,
			runnerUp: null,
			tiedLeaders: [],
			margin: null,
			marginRaw: null,
			thinSampleSites: [],
			hasThinSampleCaveat: false,
			needsRoadsLoad: false,
			missingAxesBySite: [],
			rankReversal: null,
			financeConflict: {
				status: "missing",
				locationLeader: null,
				financeLeader: null,
				metric: "rentHeadroom",
				note: {
					vi: "Chưa có dữ liệu tài chính.",
					en: "No finance data yet.",
				},
			},
			headline: { vi: "Vị trí dẫn đầu: A", en: "Leader: A" },
			bullets: {
				vi: ["Biên độ dẫn đầu 10,2 điểm."],
				en: ["Leader margin 10.2 points."],
			},
		},
		matrix: {
			radii: [0.25, 0.5, 0.75, 1],
			weightPresets: [],
			rows: [],
			cells: [],
			winsBySite: [
				{
					index: 0,
					letter: "A",
					name: "Cà phê Chân Cầu",
					wins: 4,
					ties: 1,
				},
				{ index: 1, letter: "B", name: "Mọt", wins: 1, ties: 1 },
			],
			ties: 1,
			validConfigs: 6,
			totalConfigs: 8,
			interpretationNote: {
				vi: "Chỉ là độ nhạy cấu hình, không phải xác suất thành công.",
				en: "Configuration sensitivity only, not a probability of success.",
			},
			activeRadiusSensitivity: [],
		},
		multiRadiusSeries: {
			radii: [0.25, 0.5, 0.75, 1],
			referenceSizes: {},
			sites: [],
			referenceNote: { vi: "", en: "" },
		},
	};
	return { ...base, ...overrides } as unknown as CompareAnalysis;
}

function makeTopSite(
	rank: number,
	id: string,
	name: string,
	lon: number,
	lat: number,
	wardCode: string,
	wardName: string,
	result: EnrichedSiteResult,
): TopSite {
	return {
		id,
		source: "osm",
		name,
		lon,
		lat,
		wardCode,
		wardName,
		rank,
		result,
	} as unknown as TopSite;
}

function makeTop(overrides: Partial<TopRun> = {}): TopRun {
	const base = {
		key: "top-key",
		dataVersion: "hue-2026-test",
		formulaVersion: "hue-site-score.v2",
		industry: "cafe",
		radiusKm: 0.5,
		weights: { demand: 40, competition: 35, access: 25 },
		wardCode: "",
		wardName: "",
		examined: 2935,
		valid: 1750,
		scored: 1750,
		eligible: 1738,
		skipped: 12,
		minDistanceM: 250,
		rejected: { unnamed: 1185, outside: 3, duplicate: 7 },
		sites: [] as TopSite[],
	};
	return { ...base, ...overrides } as unknown as TopRun;
}

function fullAnalysis(): CompareAnalysis {
	const resultA = makeResult("Cà phê Chân Cầu", 107.5908, 16.4637, {
		percentiles: { demand: 72.5, competition: 68.4, access: 66.7 },
		score: 70.07,
		scoreRaw: 70.07,
		road: { name: "đường kiệt Trường Tiền", meters: 85 },
	});
	const resultB = makeResult("Mọt", 107.5856, 16.4628, {
		percentiles: { demand: 64.2, competition: 52.1, access: 63.5 },
		score: 59.87,
		scoreRaw: 59.87,
		road: { name: "đường Lê Lợi", meters: 120 },
	});
	const resultC = makeResult("Trường Tiền – Thừa Thiên Huế", 107.58, 16.47, {
		percentiles: { demand: 58.3, competition: 45, access: 49.6 },
		score: 51.75,
		scoreRaw: 51.75,
		road: { name: "đường kiệt", meters: 210 },
		multiWard: true,
		outsideShare: 0.02,
	});
	const siteA = makeCompareSite(
		"A",
		0,
		"Cà phê Chân Cầu",
		107.5908,
		16.4637,
		resultA,
		1,
	);
	const siteB = makeCompareSite("B", 1, "Mọt", 107.5856, 16.4628, resultB, 2);
	const siteC = makeCompareSite(
		"C",
		2,
		"Trường Tiền – Thừa Thiên Huế",
		107.58,
		16.47,
		resultC,
		3,
	);
	const analysis = makeAnalysis({
		sites: [siteA, siteB, siteC],
		verdict: {
			...makeAnalysis().verdict,
			leader: {
				index: 0,
				letter: "A",
				name: "Cà phê Chân Cầu",
				score: 70.07,
				scoreRaw: 70.07,
			},
			runnerUp: {
				index: 1,
				letter: "B",
				name: "Mọt",
				score: 59.87,
				scoreRaw: 59.87,
			},
			margin: 10.2,
			marginRaw: 10.2,
			headline: {
				vi: "Vị trí dẫn đầu: A — 70,1/100",
				en: "Leader: A — 70.1/100",
			},
			bullets: {
				vi: ["Biên độ dẫn đầu 10,2 điểm."],
				en: ["Leader margin 10.2 points."],
			},
		},
	});
	return analysis;
}

function fullTop(): TopRun {
	const rows = [
		[
			1,
			"poi-1",
			"Cà phê Chân Cầu",
			107.5908,
			16.4637,
			"19753",
			"Phường Phú Xuân",
			70.07,
		],
		[2, "poi-2", "Mọt", 107.5856, 16.4628, "19754", "Phường Vỹ Dạ", 59.87],
		[
			3,
			"poi-3",
			"CàphêRấtDàiKhôngCóKhoảngTrắngĐểKiểmTraNgắtDòngTrongBảngVàPDF",
			107.58,
			16.47,
			"19755",
			"Phường Thừa Thiên Huế",
			55.5,
		],
		[
			4,
			"poi-4",
			"Trường Tiền",
			107.578,
			16.465,
			"19753",
			"Phường Phú Xuân",
			54.2,
		],
		[5, "poi-5", "Vỹ Dạ", 107.583, 16.466, "19754", "Phường Vỹ Dạ", 53.1],
	] as const;
	const sites = rows.map(([rank, id, name, lon, lat, code, ward, score]) =>
		makeTopSite(
			rank,
			id,
			name,
			lon,
			lat,
			code,
			ward,
			makeResult(name, lon, lat, {
				percentiles: { demand: 62, competition: 55, access: 51 },
				score,
				scoreRaw: score,
				thinSample: rank === 5,
				matchedPoiCount: rank === 5 ? 6 : 14,
				road: { name: "đường kiệt Trường Tiền", meters: 95 },
			}),
		),
	);
	return makeTop({ sites });
}

function fullSnapshot(overrides: Partial<ReportSnapshot> = {}): ReportSnapshot {
	return {
		title: "Báo cáo khảo sát mặt bằng Huế — Thừa Thiên Huế",
		createdAt: "2026-12-22T17:30:00.000Z",
		locale: "vi",
		analysis: fullAnalysis(),
		top: fullTop(),
		map: null,
		includeComparison: true,
		includeMethod: true,
		includeFinance: true,
		...overrides,
	} as ReportSnapshot;
}

const pdftotext = Bun.which("pdftotext");
const pdftoppm = Bun.which("pdftoppm");

function withTempFile<T>(bytes: Uint8Array, run: (file: string) => T): T {
	const dir = mkdtempSync(join(tmpdir(), "hue-pdf-"));
	try {
		const file = join(dir, "report.pdf");
		writeFileSync(file, bytes);
		return run(file);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

function extractText(file: string, page?: number): string {
	if (!pdftotext) return "";
	const args = [pdftotext, "-enc", "UTF-8"];
	if (page !== undefined) args.push("-f", String(page), "-l", String(page));
	args.push(file, "-");
	const result = Bun.spawnSync(args, { stdout: "pipe", stderr: "pipe" });
	if (result.exitCode !== 0) {
		throw new Error(`pdftotext failed: ${result.stderr.toString()}`);
	}
	return result.stdout.toString();
}

function normalized(text: string): string {
	return text.replace(/\s+/g, " ").trim();
}

async function build(snapshot: ReportSnapshot): Promise<Uint8Array> {
	return buildReportPdf(snapshot, fonts);
}

describe("PDF report file names and layout helpers", () => {
	test("uses Vietnam local date, safe industry slug and rounded metres", () => {
		const snapshot = fullSnapshot({
			createdAt: "2026-12-22T17:30:00.000Z",
		});
		expect(reportFileName(snapshot)).toBe(
			"Hue-Market-Research_cafe_500m_2026-12-23.pdf",
		);
		const nearMidnight = fullSnapshot({
			createdAt: "2026-12-22T16:59:59.000Z",
		});
		expect(reportFileName(nearMidnight)).toBe(
			"Hue-Market-Research_cafe_500m_2026-12-22.pdf",
		);
		const other = fullSnapshot({
			createdAt: "2026-12-22T17:30:00.000Z",
			analysis: makeAnalysis({
				industry: "restaurant",
				radiusKm: 1,
				sites: fullAnalysis().sites,
			}),
		});
		expect(reportFileName(other)).toBe(
			"Hue-Market-Research_restaurant_1000m_2026-12-23.pdf",
		);
	});

	test("wraps measured text and never exceeds the column width", () => {
		const measure = (value: string) => value.length * 5;
		const lines = wrapText("một hai ba bốn năm sáu bảy", 45, measure);
		expect(lines.length).toBeGreaterThan(1);
		for (const line of lines) expect(measure(line)).toBeLessThanOrEqual(45);
		expect(lines.join(" ")).toContain("một hai");
		const longToken = "a".repeat(20);
		const split = wrapText(longToken, 30, measure);
		expect(split.join("")).toBe(longToken);
		for (const line of split) expect(measure(line)).toBeLessThanOrEqual(30);
		expect(truncateText("Báo cáo khảo sát", 40, measure)).toEndWith("...");
	});
});

describe("direct Vietnamese PDF report", () => {
	test("writes real A4 PDF bytes with Vietnamese glyphs, map fallback, sources and pagination", async () => {
		const snapshot = fullSnapshot();
		const bytes = await build(snapshot);
		expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
		expect(bytes.byteLength).toBeGreaterThan(20_000);

		const document = await PDFDocument.load(bytes);
		const pageCount = document.getPageCount();
		expect(pageCount).toBeGreaterThanOrEqual(3);
		expect(pageCount).toBeLessThanOrEqual(6);
		for (const page of document.getPages()) {
			expect(page.getWidth()).toBeCloseTo(595.28, 1);
			expect(page.getHeight()).toBeCloseTo(841.89, 1);
		}

		if (pdftotext) {
			withTempFile(bytes, (file) => {
				const raw = extractText(file);
				const text = normalized(raw);
				expect(text).toContain("Huế Market Research");
				expect(text).toContain(
					"Báo cáo khảo sát mặt bằng Huế — Thừa Thiên Huế",
				);
				expect(text).toContain("Thừa Thiên Huế");
				expect(text).toContain("Phú Xuân");
				expect(text).toContain("Vỹ Dạ");
				expect(text).toContain("Trường Tiền");
				expect(text).toContain("đường kiệt");
				expect(text).toContain("km²");
				expect(text).toContain("₫");
				expect(text).toContain("70,1");
				expect(text).toContain("Cà phê Chân Cầu");
				expect(text).toContain("Thứ tự đề xuất");
				expect(text).not.toContain("Sơ đồ vị trí");
				expect(text).toContain("Be Vietnam Pro · SIL OFL 1.1");
				expect(text).toContain("CC BY 3.0 IGO");
				expect(text).toContain("ODbL");
				expect(text).toContain("Phụ lục phương pháp");
				expect(text).toContain("Tài chính (₫)");
				expect(text).not.toContain("NaN");
				expect(text).not.toContain("undefined");
				expect(text).not.toContain("[object Object]");
				// The very long unbroken site name is split by code point but kept whole.
				expect(text.replace(/\s+/g, "")).toContain("CàphêRấtDàiKhôngCó");
				expect(text.replace(/\s+/g, "")).toContain("NgắtDòngTrongBảngVàPDF");
				for (let page = 1; page <= pageCount; page += 1) {
					const pageText = normalized(extractText(file, page));
					expect(pageText.length).toBeGreaterThan(40);
					expect(pageText).toContain(`Trang ${page} / ${pageCount}`);
				}
			});
		}

		if (pdftoppm) {
			withTempFile(bytes, (file) => {
				const outDir = mkdtempSync(join(tmpdir(), "hue-pdf-png-"));
				try {
					const rendered = Bun.spawnSync(
						[pdftoppm, "-png", "-r", "40", file, join(outDir, "page")],
						{ stdout: "pipe", stderr: "pipe" },
					);
					expect(rendered.exitCode).toBe(0);
				} finally {
					rmSync(outDir, { recursive: true, force: true });
				}
			});
		}
	});

	test("renders English labels with the same snapshot data", async () => {
		const snapshot = fullSnapshot({
			locale: "en",
			title: "Huế site survey report",
		});
		const bytes = await build(snapshot);
		const document = await PDFDocument.load(bytes);
		const pageCount = document.getPageCount();
		expect(pageCount).toBeGreaterThanOrEqual(3);
		if (!pdftotext) return;
		withTempFile(bytes, (file) => {
			const text = normalized(extractText(file));
			expect(text).toContain("Executive summary");
			expect(text).toContain("Recommended sites");
			expect(text).toContain("A/B/C comparison");
			expect(text).toContain("Conclusion and method");
			expect(text).toContain("Method appendix");
			expect(text).toContain("Finance (₫)");
			expect(text).toContain("Be Vietnam Pro · SIL OFL 1.1");
			expect(text).toContain("Thừa Thiên Huế");
			expect(text).toContain(`Page 1 / ${pageCount}`);
		});
	});
});

describe("report flags, ties, limits and finance", () => {
	test("omits comparison, method and finance when the options are off", async () => {
		const analysis = makeAnalysis({ sites: [] });
		const snapshot = fullSnapshot({
			analysis,
			includeComparison: false,
			includeMethod: false,
			includeFinance: false,
		});
		const bytes = await build(snapshot);
		expect(bytes.byteLength).toBeGreaterThan(5000);
		if (!pdftotext) return;
		withTempFile(bytes, (file) => {
			const text = normalized(extractText(file));
			expect(text).toContain("Danh sách đề xuất");
			expect(text).not.toContain("Sơ đồ vị trí");
			expect(text).not.toContain("So sánh A/B/C");
			expect(text).not.toContain("Phụ lục phương pháp");
			expect(text).not.toContain("Tài chính (₫)");
			expect(text).not.toContain("₫");
			expect(text).toContain("Be Vietnam Pro · SIL OFL 1.1");
		});
	});

	test("includes finance only when requested and respects comparison off", async () => {
		const snapshot = fullSnapshot({
			analysis: makeAnalysis({ sites: [] }),
			includeComparison: false,
			includeMethod: false,
			includeFinance: true,
		});
		const bytes = await build(snapshot);
		if (!pdftotext) return;
		withTempFile(bytes, (file) => {
			const text = normalized(extractText(file));
			// Finance is attached to the comparison context; without sites it is absent.
			expect(text).not.toContain("Tài chính (₫)");
		});
	});

	test("renders ties, missing axes, warnings and user-entered finance without declaring a winner", async () => {
		const lowA = makeResult("Quán A", 107.58, 16.46, {
			percentiles: { demand: 50, competition: 50, access: 50 },
			score: 50,
			scoreRaw: 50,
			thinSample: true,
			matchedPoiCount: 4,
			missingAxes: ["access"],
			road: null,
			density: null,
		});
		const lowB = makeResult("Quán B", 107.59, 16.47, {
			percentiles: { demand: 50, competition: 50, access: 50 },
			score: 50,
			scoreRaw: 50,
			road: { name: "đường kiệt", meters: 150 },
		});
		const lowC = makeResult("Quán C", 107.6, 16.48, {
			percentiles: null,
			score: null,
			scoreRaw: null,
			reason: "missing",
			road: null,
		});
		const siteA = makeCompareSite("A", 0, "Quán A", 107.58, 16.46, lowA, 1, {
			tiedLeader: true,
		});
		const siteB = makeCompareSite("B", 1, "Quán B", 107.59, 16.47, lowB, 1, {
			tiedLeader: true,
		});
		const siteC = makeCompareSite("C", 2, "Quán C", 107.6, 16.48, lowC, null);
		const analysis = makeAnalysis({
			sites: [siteA, siteB, siteC],
			verdict: {
				...makeAnalysis().verdict,
				state: "tie",
				leader: null,
				tiedLeaders: [
					{ index: 0, letter: "A", name: "Quán A", score: 50, scoreRaw: 50 },
					{ index: 1, letter: "B", name: "Quán B", score: 50, scoreRaw: 50 },
				],
				hasThinSampleCaveat: true,
				thinSampleSites: [{ letter: "A", name: "Quán A", matchedPoiCount: 4 }],
				missingAxesBySite: [
					{
						letter: "C",
						axes: ["access"],
						remediation: {
							vi: "Tải lớp đường hoặc chọn điểm khác.",
							en: "Load roads or pick another site.",
						},
					},
				],
				financeConflict: {
					status: "conflict",
					locationLeader: "A",
					financeLeader: "B",
					metric: "rentHeadroom",
					note: {
						vi: "Giá thuê dự kiến đảo chiều so với điểm vị trí.",
						en: "Entered rent reverses the location ranking.",
					},
				},
				headline: { vi: "Đồng hạng: A, B", en: "Tied: A, B" },
				bullets: {
					vi: ["Không công bố người thắng khi chưa đủ bằng chứng."],
					en: ["No winner declared without enough evidence."],
				},
			},
		});
		const topSites = [
			makeTopSite(
				1,
				"p1",
				"Quán A",
				107.58,
				16.46,
				"19753",
				"Phường Phú Xuân",
				lowA,
			),
			makeTopSite(
				2,
				"p2",
				"Quán B",
				107.59,
				16.47,
				"19754",
				"Phường Vỹ Dạ",
				lowB,
			),
		];
		const snapshot = fullSnapshot({
			analysis,
			top: makeTop({
				sites: topSites,
				valid: 12,
				scored: 12,
				eligible: 2,
				skipped: 1,
				rejected: { unnamed: 10, outside: 2 },
			}),
			includeFinance: true,
		});
		const bytes = await build(snapshot);
		expect(bytes.byteLength).toBeGreaterThan(10_000);
		if (!pdftotext) return;
		withTempFile(bytes, (file) => {
			const text = normalized(extractText(file));
			expect(text).toContain("Đồng hạng trong 1e-6");
			expect(text).toContain("Không công bố người thắng");
			expect(text).toContain("Mẫu mỏng");
			expect(text).toContain("Thiếu trục");
			expect(text).toContain("Tải lớp đường hoặc chọn điểm khác");
			expect(text).toContain("Tài chính (₫)");
			expect(text).toContain("Giá thuê dự kiến đảo chiều");
			expect(text).toContain("Tiếp cận đường");
			expect(text).toContain("—");
			expect(text).not.toContain("Vị trí dẫn đầu:");
		});
	});

	test("never declares a leader when the comparison is uncomparable", async () => {
		const result = makeResult("Quán A", 107.58, 16.46, {
			percentiles: null,
			score: null,
			scoreRaw: null,
			reason: "missing",
			missingAxes: ["access"],
		});
		const siteA = makeCompareSite(
			"A",
			0,
			"Quán A",
			107.58,
			16.46,
			result,
			null,
		);
		const analysis = makeAnalysis({
			sites: [siteA],
			verdict: {
				...makeAnalysis().verdict,
				state: "uncomparable",
				leader: null,
				missingAxesBySite: [
					{ letter: "A", axes: ["access"], remediation: null },
				],
				headline: {
					vi: "Chưa đủ dữ liệu để kết luận",
					en: "Not enough data",
				},
				bullets: { vi: [], en: [] },
			},
		});
		const snapshot = fullSnapshot({
			analysis,
			top: null,
			includeComparison: true,
			includeMethod: true,
			includeFinance: true,
		});
		const bytes = await build(snapshot);
		if (!pdftotext) return;
		withTempFile(bytes, (file) => {
			const text = normalized(extractText(file));
			expect(text).toContain("Chưa đủ dữ liệu để kết luận");
			expect(text).toContain("Chưa đủ dữ liệu để đề xuất vị trí");
			expect(text).not.toContain("Vị trí dẫn đầu:");
			expect(text).not.toContain("NaN");
		});
	});
});

function sampleResearchAddon(
	locale: "vi" | "en",
	includeFinance: boolean,
): ResearchReportAddon {
	return buildResearchReportAddon({
		locale,
		includeFinance,
		sixQuestions: {
			"Khảo sát đâu trước?":
				locale === "vi" ? "Ưu tiên điểm A trước" : "Survey site A first",
			"Phục vụ ai?":
				locale === "vi" ? "Sinh viên và văn phòng" : "Students and office",
			"Mức giá nào?": "25.000–45.000 VND",
			"Đối thủ nào?":
				locale === "vi" ? "8 quán cùng bán kính" : "8 nearby cafes",
			"Rủi ro nào?": locale === "vi" ? "Cắt sông giờ cao điểm" : "River cut",
			"Cần xác minh gì?":
				locale === "vi" ? "Chỗ đậu xe và giá thuê" : "Parking and rent",
		},
		evidenceSummary: {
			sites: {
				"site-a": {
					siteId: "site-a",
					rows: [
						{
							id: "ev-1",
							group: "demand",
							label: locale === "vi" ? "Mật độ dân cư" : "Population density",
							value: 4123.4,
							unit: "ppl/km2",
							status: "verified",
							source: "GSO 2025",
							updatedAt: "2026-10-01",
						},
					],
				},
			},
		} as unknown as Parameters<
			typeof buildResearchReportAddon
		>[0]["evidenceSummary"],
		beforeSnapshot: {
			snapshotId: "snap-before",
			researchId: "res-1",
			savedAt: "2026-11-01T00:00:00.000Z",
			scopeKey: "hue:cafe:500",
			datasetVersion: "v1",
			formulaVersion: "f1",
			weights: { demand: 40, competition: 35, access: 25 },
			candidates: [
				{
					siteId: "site-a",
					label: "Cà phê Chân Cầu",
					gisScoreRaw: 65.2,
					feasibilityStatus: "undetermined",
					recommendation:
						locale === "vi" ? "Chờ thêm bằng chứng" : "Wait for evidence",
					nextAction: locale === "vi" ? "Đếm khách" : "Count footfall",
					reasonCodes: ["thin_sample"],
					ownerAlias: "owner-1",
					todoStatus: "todo",
					shortlistAction: "defer",
				},
			],
			newEvidenceNote: null,
			idempotencyKey: "k-before",
		},
		afterSnapshot: {
			snapshotId: "snap-after",
			researchId: "res-1",
			savedAt: "2026-12-01T00:00:00.000Z",
			scopeKey: "hue:cafe:500",
			datasetVersion: "v1",
			formulaVersion: "f1",
			weights: { demand: 40, competition: 35, access: 25 },
			candidates: [
				{
					siteId: "site-a",
					label: "Cà phê Chân Cầu",
					gisScoreRaw: 70.1,
					feasibilityStatus: "priority_survey",
					recommendation:
						locale === "vi" ? "Ưu tiên khảo sát thực địa" : "Priority survey",
					nextAction: locale === "vi" ? "Hẹn chủ nhà" : "Meet landlord",
					reasonCodes: ["verified_demand"],
					ownerAlias: "owner-1",
					todoStatus: "checked",
					shortlistAction: "keep",
				},
			],
			newEvidenceNote: null,
			idempotencyKey: "k-after",
		},
		verificationSummary: {
			verifiedCount: 3,
			pendingCount: 2,
			disputedCount: 1,
			note:
				locale === "vi"
					? "Đã rà soát sơ bộ 3/6 mục"
					: "Preliminary check on 3/6 items",
		},
		dataDates: {
			osmPois: "2026-10-01",
			gsoYearbook: "2025-12-31",
		},
		weightVersions: [
			{
				versionId: "w-2",
				savedAt: "2026-11-15T00:00:00.000Z",
				weights: { demand: 40, competition: 35, access: 25 },
				reason:
					locale === "vi" ? "Điều chỉnh sau khảo sát" : "Post-survey tune",
				previousVersionId: "w-1",
			},
		],
		outcomes: [
			{
				outcomeId: "out-1",
				researchId: "res-1",
				snapshotId: "snap-after",
				siteId: "site-a",
				period: "2026-12",
				status: "operating",
				actualOrders: 55,
				actualRevenueVnd: 66000000,
				actualRentVnd: 18500000,
				actualCostVnd: 45000000,
				expectedOrders: 70,
				expectedRevenueVnd: 84000000,
				source: "manual",
				recordedAt: "2026-12-20T00:00:00.000Z",
			},
		],
		financeSummary: {
			monthlyRentVnd: 18500000,
			fixedCostVnd: 45000000,
			variableCostPerOrderVnd: 16500,
			breakEvenOrdersPerDay: 62.5,
		},
	});
}

describe("B09 research appendix PDF parity", () => {
	for (const locale of ["vi", "en"] as const) {
		test("site market values require finance opt-in: " + locale, async () => {
			const cases = [
				[0.05, 40, 7000000, 200],
				[0.05, 60, 7000000, 200],
				[0.5, 40, 42000000, 1200],
				[0.5, 60, 63000000, 1800],
			];
			const siteFinance = cases.map(
				([expectedShareRatio, maxOrdersPerDay], i) => {
					const market = computeMarketAndBreakEven({
						totalTargetCustomers: 10000,
						serviceableTargetCustomers: 2000,
						monthlyFrequency: 2,
						avgTicketVnd: 35000,
						openDaysPerMonth: 30,
						variableCostPerOrderVnd: 15000,
						fixedCostVnd: 30000000,
						expectedShareRatio,
						maxOrdersPerDay,
					});
					if (market.status !== "ok") throw new Error(market.status);
					return {
						label: "Case " + (i + 1),
						...market,
						demand: market.demandOrdersPerMonth,
						surplus: market.netMonthlySurplusVnd,
					};
				},
			);
			const researchAddon = {
				...sampleResearchAddon(locale, true),
				siteFinance,
			};
			for (const includeFinance of [true, false]) {
				const bytes = await build(
					fullSnapshot({ locale, includeFinance, researchAddon }),
				);
				if (pdftotext)
					withTempFile(bytes, (file) => {
						const compact = normalized(extractText(file)).replace(
							/[.,\s]/g,
							"",
						);
						const sold =
							locale === "vi" ? "Sốđơncóthểbán/tháng" : "Sellableorders/month";
						const unit = locale === "vi" ? "(đ/tháng)" : "(VND/month)";
						if (!includeFinance) {
							for (const marker of [
								"TAM",
								"SAM",
								"SOM",
								sold,
								"700000000",
								"140000000",
								"42000000",
								"63000000",
							])
								expect(compact).not.toContain(marker);
							return;
						}
						const sections = compact.split(/Case[1-4]/).slice(1);
						expect(sections).toHaveLength(4);
						cases.forEach(([, , som, orders], i) => {
							expect(sections[i]).toContain("TAM" + unit + "700000000");
							expect(sections[i]).toContain("SAM" + unit + "140000000");
							expect(sections[i]).toContain("SOM" + unit + som);
							expect(sections[i]).toContain(sold + orders);
						});
					});
			}
		}, 15000);
	}

	test("D15 city population is scoped once and retains its definition in the PDF", async () => {
		const evidenceSummary = buildEvidenceSummary({
			locale: "vi",
			scope: {
				industry: "cafe",
				radiusKm: 0.5,
				wardCodes: [],
				datasetVersion: "test",
				formulaVersion: "test",
			},
			sites: [
				{ siteId: "A", name: "A" },
				{ siteId: "B", name: "B" },
			],
		});
		const researchAddon = buildResearchReportAddon({
			locale: "vi",
			includeFinance: false,
			sixQuestions: {},
			evidenceSummary,
		});
		expect(
			researchAddon.evidenceTable
				.filter((r) => r.siteId === "scope")
				.map((r) => r.code),
		).toEqual(["pop_arrangement_2025", "pop_yearbook_2025"]);
		const bytes = await build(
			fullSnapshot({ top: null, includeFinance: false, researchAddon }),
		);
		if (pdftotext)
			withTempFile(bytes, (file) => {
				const t = normalized(extractText(file)).replace(/\s/g, "");
				expect(t).toContain("ToànTPHuế");
				expect(t).toContain("242.650");
				expect(t.match(/1\.190\.336/g)).toHaveLength(1);
			});
	});
	for (const locale of ["vi", "en"] as const) {
		test(
			"D16 mixed verified decision is public in snapshots and PDF: " + locale,
			async () => {
				const base = {
					gisScoreRaw: 70,
					priceVnd: 37891,
					variableCostPerOrderVnd: 15000,
					fixedCostVndPerMonth: 30123456,
					openDaysPerMonth: 30,
					rentConfirmedByUser: true,
					confirmedRentVndMonth: 18000000,
					surveyed: true,
				};
				const a = evaluateCandidate({
					...base,
					siteId: "a",
					label: "A",
					maxOrdersPerDay: 40,
				});
				const b = evaluateCandidate({
					...base,
					siteId: "b",
					label: "B",
					maxOrdersPerDay: 80,
					demandOrdersPerMonth: 3200,
					sampleCount: 12,
					verificationChecks: {
						presence: "verified",
						price: "verified",
						rent: "verified",
						access: "verified",
						legal: "verified",
					},
				});
				expect(a.breakEvenOrdersPerDay).toBe(44);
				expect(b.feasibilityStatus).toBe("shortlisted");
				const input = {
					locale,
					siteEvaluations: [a, b],
					siteCount: 2,
					publicReport: true,
					siteEvidence: {
						siteId: "a",
						slotLabel: "A",
						name: "A",
						headline: "Capacity 40/44",
						topLimitation: "Capacity 40, break-even 44, short by 4",
						nextAction: "at least 44 orders/day capacity",
						canDeclareLeader: true,
						groups: [],
						rows: [],
					},
				};
				expect(deriveSummaryDecision(input).phase).toBe("verified_sufficient");
				const q = buildSixQuestions(input);
				const secret = /\b(?:40|44)\b|short by 4/;
				expect(JSON.stringify(q)).not.toMatch(secret);
				expect(JSON.stringify(buildExecutiveSummary(input))).not.toMatch(
					secret,
				);
				for (const [includeFinance, exportFinance] of [
					[false, false],
					[true, false],
					[true, true],
				] as const) {
					const researchAddon = buildResearchReportAddon({
						locale,
						includeFinance,
						sixQuestions: {
							"Khảo sát đâu trước?": q[0].answer,
							"Cần xác minh gì?": q[5].answer,
						},
						financeSummary: { fixedCostVnd: 30123456 },
					});
					const snapshot = buildCompareReportSnapshot({
						data: {},
						analysis: fullAnalysis(),
						locale,
						top: null,
						includeMap: false,
						includeFinance: exportFinance,
						researchAddon,
					});
					expect(JSON.stringify(snapshot.researchAddon)).not.toMatch(secret);
					const bytes = await build(snapshot);
					if (process.env.HUE_PROOF_DIR)
						writeFileSync(
							join(
								process.env.HUE_PROOF_DIR,
								`${locale}-mixed-addon-${includeFinance}-export-${exportFinance}.pdf`,
							),
							bytes,
						);
					if (pdftotext)
						withTempFile(bytes, (file) => {
							const t = normalized(extractText(file));
							expect(t).toContain(
								locale === "vi" ? "Đã kiểm chứng đủ" : "Verified under",
							);
							expect(t).not.toMatch(/short by 4|at least 44|Capacity 40/);
							expect(/30[.,]123[.,]456/.test(t)).toBe(exportFinance);
						});
				}
			},
		);
		test(
			"D14 source date, reference counts and rank coverage: " + locale,
			async () => {
				const top = fullTop();
				expect(
					buildTopOnlyResearchAddon(top, locale).dataDates.OpenStreetMap,
				).toBeUndefined();
				Object.assign(top, { poiSourceDate: "2025-07-09" });
				Object.assign(top.sites[0], {
					stability: { best: 1, worst: 3, missing: 1, ranks: [1, 3, null, 2] },
				});
				expect(
					buildTopOnlyResearchAddon(top, locale).dataDates.OpenStreetMap,
				).toBe("2025-07-09");
				for (const includeComparison of [false, true]) {
					const bytes = await build(
						fullSnapshot({
							locale,
							top,
							includeComparison,
							includeFinance: false,
						}),
					);
					if (pdftotext)
						withTempFile(bytes, (file) => {
							const t = normalized(extractText(file)).replace(/\s/g, "");
							expect(t).toContain("2025-07-09");
							expect(t).toContain("1–3");
							expect(t).toContain("3/4");
							expect(
								t.split(
									locale === "vi" ? "120POIthamchiếu" : "120referencePOIs",
								).length,
							).toBe(6);
						});
				}
			},
		);
	}

	test("renders full appendix with includeFinance false and leaks zero finance strings", async () => {
		const pollutedAddon: ResearchReportAddon = {
			...sampleResearchAddon("vi", true),
			financeIncluded: true,
		};
		const snapshot = fullSnapshot({
			includeFinance: false,
			researchAddon: pollutedAddon,
		});
		const bytes = await build(snapshot);
		expect(bytes.byteLength).toBeGreaterThan(20_000);
		if (!pdftotext) return;
		withTempFile(bytes, (file) => {
			const text = normalized(extractText(file));
			expect(text).toContain("Phụ lục nghiên cứu 6 tiêu chí (A1–A6)");
			expect(text).toContain("1. Sáu câu hỏi quyết định");
			expect(text).toContain("Ưu tiên điểm A trước");
			expect(text).toContain("2. Bảng bằng chứng bốn trụ cột");
			expect(text).toContain("Mật độ dân cư");
			expect(text).toContain("GSO 2025");
			expect(text).toContain("3. Danh sách rút gọn & quyết định ứng viên");
			expect(text).toContain("Ưu tiên khảo sát thực địa");
			expect(text).toContain("Đã xác minh nhu cầu");
			expect(text).not.toContain("verified_demand");
			expect(text).toContain("Địa bàn và dân số");
			expect(text).not.toContain("territory_population");
			expect(text).not.toContain("capacity_below_break_even");
			expect(text).toContain("4. Chất lượng xác minh, hạn chế & ngày dữ liệu");
			expect(text).toContain("2026-10-01");
			expect(text).toContain("5. So sánh trước/sau & theo dõi kết quả");
			expect(text).toContain("site-a");
			expect(text).toContain("65,2 -> 70,1");
			expect(text).toContain("w-2");
			// Zero finance leakage even if addon carried financeSummary
			expect(text).not.toContain("6. Tóm tắt tài chính");
			expect(text).not.toContain("18.500.000");
			expect(text).not.toContain("45.000.000");
			expect(text).not.toContain("62,5");
		});
	});

	test("includes optional finance summary when includeFinance is true", async () => {
		const snapshot = fullSnapshot({
			includeFinance: true,
			researchAddon: sampleResearchAddon("vi", true),
		});
		const bytes = await build(snapshot);
		if (!pdftotext) return;
		withTempFile(bytes, (file) => {
			const text = normalized(extractText(file));
			expect(text).toContain("6. Tóm tắt tài chính");
			expect(text).toContain("18.500.000 ₫");
			expect(text).toContain("45.000.000 ₫");
			expect(text).toContain("16.500 ₫");
			expect(text).toContain("62,5");
		});
	});

	test("renders English appendix labels with zero leaked Vietnamese appendix heading", async () => {
		const snapshot = fullSnapshot({
			locale: "en",
			title: "Huế research appendix EN",
			includeFinance: false,
			researchAddon: sampleResearchAddon("en", false),
		});
		const bytes = await build(snapshot);
		if (!pdftotext) return;
		withTempFile(bytes, (file) => {
			const text = normalized(extractText(file));
			expect(text).toContain("Six-criteria research appendix (A1–A6)");
			expect(text).toContain("1. Six decision questions");
			expect(text).toContain("Survey site A first");
			expect(text).toContain("2. Four-pillar evidence table");
			expect(text).toContain("3. Shortlist & candidate decisions");
			expect(text).toContain(
				"4. Verification quality, limitations & data dates",
			);
			expect(text).toContain("5. Before/after diff & outcome tracking");
			expect(text).not.toContain("Phụ lục A1–A6");
			expect(text).not.toContain("Phụ lục nghiên cứu");
		});
	});

	test("D5: renders post-survey thin_sample customer progress, observed price and traffic count clearly", async () => {
		const addon = buildResearchReportAddon({
			locale: "vi",
			includeFinance: false,
			evidenceSummary: {
				scopeKey: "ind:cafe|r:0.5000|w:19789|v:test",
				datasetVersion: "v1",
				formulaVersion: "f1",
				exportedAt: null,
				siteOrder: ["site-a"],
				sites: {
					"site-a": {
						siteId: "site-a",
						slotLabel: "A",
						name: "Cà phê Chân Cầu",
						headline: "Test",
						topLimitation: "Thin",
						nextAction: "Survey",
						canDeclareLeader: true,
						groups: [],
						rows: [
							{
								code: "cust_frequency",
								group: "customer",
								siteId: "site-a",
								label: "Tần suất mua (7 ngày qua)",
								value: "2/5",
								unit: "phản hồi (mẫu mỏng)",
								source: "Khảo sát tại chỗ",
								sourceDate: "2026-12-21",
								evidenceKind: "observed",
								sampleSize: 2,
								status: "thin_sample",
								caveat: "2/5 phản hồi hợp lệ",
							},
							{
								code: "price_observed",
								group: "competitor_price",
								siteId: "site-a",
								label: "Giá bán quan sát của đối thủ",
								value: 32000,
								unit: "đồng/món",
								source: "Khảo sát thực đơn",
								sourceDate: "2026-12-21",
								evidenceKind: "observed",
								sampleSize: null,
								status: "ok",
								caveat: null,
							},
							{
								code: "op_traffic",
								group: "site_operations",
								siteId: "site-a",
								label: "Lưu lượng người qua (15 phút)",
								value: 48,
								unit: "lượt/15 phút",
								source: "Đếm thực địa",
								sourceDate: "2026-12-21",
								evidenceKind: "observed",
								sampleSize: null,
								status: "ok",
								caveat: null,
							},
						],
					},
				},
			},
		});
		const snapshot = fullSnapshot({
			includeFinance: false,
			researchAddon: addon,
		});
		const bytes = await build(snapshot);
		expect(bytes.byteLength).toBeGreaterThan(20_000);
		if (!pdftotext) return;
		withTempFile(bytes, (file) => {
			const text = normalized(extractText(file));
			expect(text).toContain("2/5");
			expect(text).toContain("Mẫu mỏng");
			expect(text).toContain("32.000");
			expect(text).toContain("48 lượt/15 phút");
		});
	});

	test("maps candidate:non-commercial rejection reason in VI and EN", () => {
		expect(rejectedReasonLabel("candidate:non-commercial", "vi")).toBe(
			"Không thuộc nhóm thương mại",
		);
		expect(rejectedReasonLabel("candidate:non-commercial", "en")).toBe(
			"Non-commercial POI",
		);
	});
});

describe("tornado chart and deduplicated finance heading in PDF", () => {
	const sensitivityRows = [
		{
			field: "price",
			lowerDeltaVnd: -10_500_000,
			upperDeltaVnd: 10_500_000,
			impact: 21_000_000,
		},
		{
			field: "orders",
			lowerDeltaVnd: -8_000_000,
			upperDeltaVnd: 8_000_000,
			impact: 16_000_000,
		},
		{
			field: "cost",
			lowerDeltaVnd: 4_500_000,
			upperDeltaVnd: -4_500_000,
			impact: 9_000_000,
		},
		{
			field: "rent",
			lowerDeltaVnd: 3_600_000,
			upperDeltaVnd: -3_600_000,
			impact: 7_200_000,
		},
		{
			field: "openDays",
			lowerDeltaVnd: -2_000_000,
			upperDeltaVnd: 2_000_000,
			impact: 4_000_000,
		},
	];

	function addonWithSensitivityAndSummary(
		locale: "vi" | "en",
		includeFinance: boolean,
	): ResearchReportAddon {
		return {
			...sampleResearchAddon(locale, includeFinance),
			financeIncluded: true,
			siteFinance: [
				{
					label: locale === "vi" ? "Mốc A · Chân Cầu" : "Site A · Bridge",
					priceVnd: 35_000,
					monthlyRentVnd: 18_000_000,
					fixedCostVnd: 30_000_000,
					variableCostPerOrderVnd: 15_000,
					breakEvenOrdersPerDay: 50,
					breakEvenOrdersPerMonth: 1500,
					demand: 1800,
					tamVnd: 700_000_000,
					samVnd: 140_000_000,
					somVnd: 63_000_000,
					sellableOrdersPerMonth: 1800,
					surplus: 6_000_000,
					sensitivity: sensitivityRows,
					sensitivityShockPct: 20,
				},
			],
		};
	}

	test("renders tornado chart and single finance heading when includeFinance is true", async () => {
		const snapshot = fullSnapshot({
			locale: "vi",
			includeFinance: true,
			researchAddon: addonWithSensitivityAndSummary("vi", true),
		});
		const bytes = await build(snapshot);
		expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
		expect(bytes.byteLength).toBeGreaterThan(20_000);
		if (!pdftotext) return;
		withTempFile(bytes, (file) => {
			const text = normalized(extractText(file));
			const headingMatches =
				text.match(/6\. Tóm tắt tài chính \(tùy chọn, người dùng nhập\)/g) ??
				[];
			expect(headingMatches).toHaveLength(1);
			expect(text).toContain("Độ nhạy tài chính — Mốc A · Chân Cầu (±20%)");
			expect(text).toContain("Giá bán/đơn");
			expect(text).toContain("Sản lượng đơn/ngày");
			expect(text).toContain("Chi phí biến đổi/đơn");
			expect(text).toContain("Tiền thuê/tháng");
			expect(text).toContain("Số ngày mở cửa/tháng");
			expect(text).toContain("+10.500.000 ₫");
			expect(text).toContain("-10.500.000 ₫");
			expect(text).toContain("0 ₫");
			expect(text).not.toContain("NaN");
			expect(text).not.toContain("undefined");
		});
	});

	test("renders English tornado chart when locale is en and includeFinance is true", async () => {
		const snapshot = fullSnapshot({
			locale: "en",
			includeFinance: true,
			researchAddon: addonWithSensitivityAndSummary("en", true),
		});
		const bytes = await build(snapshot);
		expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
		if (!pdftotext) return;
		withTempFile(bytes, (file) => {
			const text = normalized(extractText(file));
			const headingMatches =
				text.match(/6\. Optional finance summary \(user-entered\)/g) ?? [];
			expect(headingMatches).toHaveLength(1);
			expect(text).toContain("Finance sensitivity — Site A · Bridge (±20%)");
			expect(text).toContain("Price/order");
			expect(text).toContain("Orders/day");
			expect(text).toContain("+10,500,000 ₫");
			expect(text).toContain("-10,500,000 ₫");
		});
	});

	test("omits tornado chart and all finance/₫ text when includeFinance is false", async () => {
		const snapshot = fullSnapshot({
			locale: "vi",
			includeFinance: false,
			researchAddon: addonWithSensitivityAndSummary("vi", true),
		});
		const bytes = await build(snapshot);
		expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
		if (!pdftotext) return;
		withTempFile(bytes, (file) => {
			const text = normalized(extractText(file));
			expect(text).not.toContain("Độ nhạy tài chính");
			expect(text).not.toContain("6. Tóm tắt tài chính");
			expect(text).not.toContain("Tài chính (₫)");
			expect(text).not.toContain("₫");
			expect(text).not.toContain("10.500.000");
			expect(text).not.toContain("18.000.000");
		});
	});
});
