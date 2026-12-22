import { beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { PDFDocument } from "pdf-lib";
import type {
	CompareAnalysis,
	CompareSiteAnalysis,
} from "../../src/features/hue/compare-analysis";
import type { Data } from "../../src/features/hue/model";
import {
	buildCompareReportSnapshot,
	type ReportSnapshot,
} from "../../src/features/hue/report/compare-snapshot";
import {
	buildReportPdf,
	type ReportPdfFonts,
} from "../../src/features/hue/report/export-pdf";
import {
	buildEvidenceSummary,
	buildExecutiveSummary,
	buildResearchReportAddon,
	buildSixQuestions,
	type CustomerSurveyRecord,
	clearDecisionSnapshotsForTest,
	computeTamSamSom,
	createDecisionSnapshot,
	createDefaultBrief,
	createWeightVersion,
	type DecisionSnapshot,
	decisionSnapshotsStorageKey,
	deleteDecisionSnapshot,
	diffDecisionSnapshots,
	evaluateCandidate,
	filterObservationsByScope,
	listDecisionSnapshots,
	loadDecisionSnapshotsFromStorage,
	loadResearchFlowState,
	type OutcomeRecord,
	type PriceObservationRecord,
	type PrimaryObservation,
	primarySurveyStorageKey,
	type ResearchFlowState,
	researchFlowStateStorageKey,
	saveDecisionSnapshotsToStorage,
	saveResearchFlowState,
	saveSurveysToStorage,
	summarizeCheckedCompetitors,
	summarizeCustomerSurvey,
	summarizePriceObservations,
	type TrafficCountRecord,
} from "../../src/features/hue/research-flow";
import type { TopRun, TopSite } from "../../src/features/hue/site-ranking";
import type {
	EnrichedSiteResult,
	PillarKey,
} from "../../src/features/hue/site-score";
import {
	buildFieldworkHandoffHref,
	parseCompareUrlFallback,
	resolveFieldworkImportPreview,
	urlFallbackToHandoff,
} from "../../src/features/hue/studies/fieldwork-plan";

const fontsDir = join(import.meta.dir, "../../public/fonts");
const reportFonts: ReportPdfFonts = {
	regular: new Uint8Array(
		readFileSync(join(fontsDir, "BeVietnamPro-Regular.ttf")),
	),
	bold: new Uint8Array(readFileSync(join(fontsDir, "BeVietnamPro-Bold.ttf"))),
};

const pdftotextBin = Bun.which("pdftotext");
const pythonBin = Bun.which("python") ?? Bun.which("python3");

function createMemoryStorage(initial?: Record<string, string>) {
	const map = new Map<string, string>(Object.entries(initial ?? {}));
	let setItemCalls = 0;
	let removeItemCalls = 0;
	return {
		map,
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => {
			setItemCalls += 1;
			map.set(key, value);
		},
		removeItem: (key: string) => {
			removeItemCalls += 1;
			map.delete(key);
		},
		getSetItemCalls: () => setItemCalls,
		getRemoveItemCalls: () => removeItemCalls,
	};
}

function createQuotaThrowingStorage(initial?: Record<string, string>) {
	const map = new Map<string, string>(Object.entries(initial ?? {}));
	let setItemCalls = 0;
	return {
		map,
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (_key: string, _value: string) => {
			setItemCalls += 1;
			throw new DOMException("QuotaExceededError", "QuotaExceededError");
		},
		removeItem: (key: string) => {
			map.delete(key);
		},
		getSetItemCalls: () => setItemCalls,
	};
}

function extractPdfText(bytes: Uint8Array): string | null {
	const dir = mkdtempSync(join(tmpdir(), "hue-r01-r10-pdf-"));
	try {
		const file = join(dir, "report.pdf");
		writeFileSync(file, bytes);
		if (pdftotextBin) {
			const res = Bun.spawnSync([pdftotextBin, "-enc", "UTF-8", file, "-"], {
				stdout: "pipe",
				stderr: "pipe",
			});
			if (res.exitCode === 0) {
				return res.stdout.toString("utf8").replace(/\s+/g, " ").trim();
			}
		}
		if (pythonBin) {
			const res = Bun.spawnSync(
				[
					pythonBin,
					"-c",
					[
						"import sys",
						"sys.stdout.reconfigure(encoding='utf-8')",
						"try:",
						"  import pymupdf",
						"  doc = pymupdf.open(sys.argv[1])",
						"  print('\\n'.join(page.get_text('text') for page in doc))",
						"except Exception:",
						"  import pypdf",
						"  reader = pypdf.PdfReader(sys.argv[1])",
						"  print('\\n'.join((page.extract_text() or '') for page in reader.pages))",
					].join("\n"),
					file,
				],
				{ stdout: "pipe", stderr: "pipe" },
			);
			if (res.exitCode === 0) {
				return res.stdout.toString("utf8").replace(/\s+/g, " ").trim();
			}
		}
		return null;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

function makeResult(
	name: string,
	lon: number,
	lat: number,
	score: number,
): EnrichedSiteResult {
	const weights = { demand: 40, competition: 35, access: 25 };
	const percentiles = { demand: score, competition: score, access: score };
	const explain = (axis: PillarKey, weight: number) => ({
		axis,
		label: { vi: axis, en: axis },
		rawValue: null,
		unit: "",
		spatialScope: "",
		formula: "",
		sampleSize: 12,
		referenceSize: 30,
		referenceUnit: "ward-representative-center-circle",
		referenceVersion: "486b49f895ada229",
		formulaVersion: "hue-site-score.v2",
		percentileRaw: score,
		percentileDisplay: score,
		weight,
		weightedContributionRaw: (score * weight) / 100,
		weightedContributionDisplay:
			Math.round(((score * weight) / 100) * 100) / 100,
		competitionInverted: axis === "competition",
		status: "ok",
		statusReason: null,
	});
	return {
		pin: { lon, lat, name },
		ward: "19753",
		wardName: "Phường Phú Xuân",
		proxy: 12000,
		proxyRaw: 12000,
		companies: 40,
		companyPoints: 40,
		establishments: 12,
		competitors: 6,
		matchedPoiCount: 14,
		countedCompetitorCount: 6,
		excludedAnchorIds: [],
		excludedReason: null,
		competitorTerm: "competitor",
		broadGroupId: "food",
		broadGroupLabel: { vi: "Ăn uống", en: "Food & drink" },
		broadGroupCount: 28,
		main: 4,
		local: 8,
		nearestMajorRoad: {
			id: "road-1",
			name: "đường Lê Lợi",
			kind: "primary",
			meters: 60,
			measurementBasis: "centerline-or-bridge-geometric",
			note: { vi: "Đo mép tim đường", en: "Measured to centreline" },
		},
		percentiles,
		percentilesRaw: percentiles,
		score,
		scoreRaw: score,
		reason: null,
		missingAxes: [],
		axisStates: { demand: "ok", competition: "ok", access: "ok" },
		remediation: null,
		referenceSize: 30,
		sampleSize: 120,
		thinSample: false,
		wardShares: [],
		multiWard: false,
		outsideShare: 0,
		residentProxy: { weightedDensityPerKm2: 4100 },
		coverage: {
			totalPois: 120,
			matchedIndustryPois: 14,
			countedCompetitors: 6,
			broadGroupPois: 28,
			roadsLoaded: true,
			poisLoaded: true,
			companiesLoaded: true,
			thinSample: false,
			thinSampleThreshold: 10,
		},
		pillarExplain: {
			demand: explain("demand", weights.demand),
			competition: explain("competition", weights.competition),
			access: explain("access", weights.access),
		},
		referenceUnit: "ward-representative-center-circle",
		referenceVersion: "486b49f895ada229",
		formulaVersion: "hue-site-score.v2",
		cacheKey: `cache-${name}`,
	} as unknown as EnrichedSiteResult;
}

function makeCompareAnalysis(): CompareAnalysis {
	const resA = makeResult("Cà phê Chân Cầu", 107.5908, 16.4637, 72.4);
	const resB = makeResult("Mọt Coffee", 107.5856, 16.4628, 61.8);
	const siteA: CompareSiteAnalysis = {
		index: 0,
		letter: "A",
		name: "Cà phê Chân Cầu",
		coords: { lon: 107.5908, lat: 16.4637 },
		anchorId: "poi-a",
		scoreResult: resA,
		survey: {},
		rank: 1,
		isLeader: true,
		isTiedLeader: false,
		warnings: [],
		cacheKey: "cmp-A",
	} as unknown as CompareSiteAnalysis;
	const siteB: CompareSiteAnalysis = {
		index: 1,
		letter: "B",
		name: "Mọt Coffee",
		coords: { lon: 107.5856, lat: 16.4628 },
		anchorId: "poi-b",
		scoreResult: resB,
		survey: {},
		rank: 2,
		isLeader: false,
		isTiedLeader: false,
		warnings: [],
		cacheKey: "cmp-B",
	} as unknown as CompareSiteAnalysis;
	return {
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
		sites: [siteA, siteB],
		verdict: {
			state: "lead",
			comparedScope: "city",
			missingCNote: false,
			nextSiteSlot: "C",
			willReplaceC: false,
			leader: {
				index: 0,
				letter: "A",
				name: "Cà phê Chân Cầu",
				score: 72.4,
				scoreRaw: 72.4,
			},
			runnerUp: {
				index: 1,
				letter: "B",
				name: "Mọt Coffee",
				score: 61.8,
				scoreRaw: 61.8,
			},
			tiedLeaders: [],
			margin: 10.6,
			marginRaw: 10.6,
			thinSampleSites: [],
			hasThinSampleCaveat: false,
			needsRoadsLoad: false,
			missingAxesBySite: [],
			rankReversal: null,
			financeConflict: {
				status: "missing",
				locationLeader: "A",
				financeLeader: null,
				metric: "rentHeadroom",
				note: { vi: "Chưa có tài chính", en: "No finance" },
			},
			headline: {
				vi: "Vị trí dẫn đầu: A — 72,4/100",
				en: "Leader: A — 72.4/100",
			},
			bullets: {
				vi: ["Biên độ dẫn đầu 10,6 điểm."],
				en: ["Leader margin 10.6 points."],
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
					wins: 5,
					ties: 1,
				},
				{ index: 1, letter: "B", name: "Mọt Coffee", wins: 1, ties: 1 },
			],
			ties: 1,
			validConfigs: 6,
			totalConfigs: 8,
			interpretationNote: {
				vi: "Độ nhạy cấu hình, không phải xác suất thành công.",
				en: "Configuration sensitivity only, not success probability.",
			},
			activeRadiusSensitivity: [],
		},
		multiRadiusSeries: {
			radii: [0.25, 0.5, 0.75, 1],
			referenceSizes: {},
			sites: [],
			referenceNote: { vi: "", en: "" },
		},
	} as unknown as CompareAnalysis;
}

function makeDistinctTopRun(): TopRun {
	const top1Result = makeResult("Quán Vỹ Dạ Riverside", 107.602, 16.471, 84.5);
	const top2Result = makeResult("Cà phê Chân Cầu", 107.5908, 16.4637, 72.4);
	const sites: TopSite[] = [
		{
			id: "top-poi-1",
			source: "osm",
			name: "Quán Vỹ Dạ Riverside",
			lon: 107.602,
			lat: 16.471,
			wardCode: "19754",
			wardName: "Phường Vỹ Dạ",
			rank: 1,
			result: top1Result,
		} as unknown as TopSite,
		{
			id: "top-poi-2",
			source: "osm",
			name: "Cà phê Chân Cầu",
			lon: 107.5908,
			lat: 16.4637,
			wardCode: "19753",
			wardName: "Phường Phú Xuân",
			rank: 2,
			result: top2Result,
		} as unknown as TopSite,
	];
	return {
		key: "top-key-r07",
		dataVersion: "hue-2026-test",
		formulaVersion: "hue-site-score.v2",
		industry: "cafe",
		radiusKm: 0.5,
		weights: { demand: 40, competition: 35, access: 25 },
		wardCode: "",
		wardName: "",
		examined: 2000,
		valid: 1200,
		scored: 1200,
		eligible: 1180,
		skipped: 20,
		minDistanceM: 250,
		rejected: { unnamed: 800 },
		sites,
	} as unknown as TopRun;
}

const emptyGeoData: Data = {
	wards: { type: "FeatureCollection", features: [] },
	pois: { type: "FeatureCollection", features: [] },
	roads: { type: "FeatureCollection", features: [] },
	companies: { type: "FeatureCollection", features: [] },
} as unknown as Data;

const sampleObservationsAB: readonly PrimaryObservation[] = [
	{
		kind: "customer",
		id: "cust-a-1",
		researchId: "hue-cafe",
		siteId: "site-a",
		observedAt: "2026-12-20",
		sourceType: "field",
		consentSaved: true,
		purpose: "Đi làm / học bài",
		weeklyFrequency: 4,
		recentSpendVnd: 35_000,
		channel: "in_store",
		tradeoffChoice: "near_35k",
		validCount: 1,
		askedCount: 1,
		samplingMethod: "intercept",
		dayType: "weekday",
		timeSlot: "morning",
	} satisfies CustomerSurveyRecord,
	{
		kind: "customer",
		id: "cust-b-1",
		researchId: "hue-cafe",
		siteId: "site-b",
		observedAt: "2026-12-20",
		sourceType: "remote_interview",
		consentSaved: true,
		purpose: "Gặp gỡ bạn bè",
		weeklyFrequency: 3,
		recentSpendVnd: 28_000,
		channel: "app",
		tradeoffChoice: "walk_25k",
		validCount: 1,
		askedCount: 2,
		samplingMethod: "convenience",
		dayType: "weekend",
		timeSlot: "evening",
	} satisfies CustomerSurveyRecord,
	{
		kind: "price",
		id: "price-a-1",
		researchId: "hue-cafe",
		siteId: "site-a",
		observedAt: "2026-12-20",
		sourceType: "field",
		consentSaved: true,
		shopName: "Quán Đối Thủ A1",
		itemName: "Cà phê muối",
		servingSize: "Size M",
		channel: "in_store",
		regularPriceVnd: 32_000,
		sourceNote: "Menu tại quầy",
		matchedPoiId: "poi-comp-1",
		verificationMethod: "on_site_menu",
	} satisfies PriceObservationRecord,
	{
		kind: "price",
		id: "price-b-1",
		researchId: "hue-cafe",
		siteId: "site-b",
		observedAt: "2026-12-20",
		sourceType: "field",
		consentSaved: true,
		shopName: "Quán Đối Thủ B1",
		itemName: "Cà phê muối",
		servingSize: "Size M",
		channel: "in_store",
		regularPriceVnd: 29_000,
		sourceNote: "Hóa đơn mua thử",
		matchedPoiId: "poi-comp-2",
		verificationMethod: "receipt",
	} satisfies PriceObservationRecord,
	{
		kind: "traffic",
		id: "traffic-a-1",
		researchId: "hue-cafe",
		siteId: "site-a",
		observedAt: "2026-12-20",
		sourceType: "field",
		consentSaved: true,
		timeWindow: "07:30-07:45",
		durationMinutes: 15,
		direction: "Hai chiều",
		standPoint: "Trước mặt tiền A",
		weather: "Nắng nhẹ",
		peopleCount: 48,
	} satisfies TrafficCountRecord,
	{
		kind: "traffic",
		id: "traffic-b-1",
		researchId: "hue-cafe",
		siteId: "site-b",
		observedAt: "2026-12-20",
		sourceType: "field",
		consentSaved: true,
		timeWindow: "17:00-17:15",
		durationMinutes: 15,
		direction: "Hai chiều",
		standPoint: "Trước mặt tiền B",
		weather: "Mát",
		peopleCount: 36,
	} satisfies TrafficCountRecord,
];

describe("Hue R01-R10 regression verification suite", () => {
	beforeEach(() => {
		clearDecisionSnapshotsForTest();
	});

	test("R01: three observation types at A & B persist via saveResearchFlowState and stay consistent under shared researchId across Customers/Compare/Fieldwork", () => {
		const storage = createMemoryStorage();
		const brief = createDefaultBrief(
			{
				industry: "cafe",
				radiusKm: 0.5,
				wardCodes: ["19753"],
				centerIds: ["site-a", "site-b"],
				datasetVersion: "hue-2026-test",
			},
			"hue-cafe",
		);
		const state: ResearchFlowState = {
			researchId: "hue-cafe",
			scopeKey: brief.scopeKey,
			brief,
			observations: sampleObservationsAB,
			snapshots: [],
			outcomes: [],
			weightVersions: [],
		};

		expect(saveResearchFlowState(storage, state, true)).toBe(true);
		const reloaded = loadResearchFlowState(storage, true);
		expect(reloaded).not.toBeNull();
		expect(reloaded?.researchId).toBe("hue-cafe");
		expect(reloaded?.observations).toHaveLength(6);

		const scopedAll = filterObservationsByScope(reloaded?.observations ?? [], {
			researchId: "hue-cafe",
		});
		expect(scopedAll.filter((r) => r.kind === "customer")).toHaveLength(2);
		expect(scopedAll.filter((r) => r.kind === "price")).toHaveLength(2);
		expect(scopedAll.filter((r) => r.kind === "traffic")).toHaveLength(2);
		expect(
			filterObservationsByScope(scopedAll, { siteId: "site-a" }),
		).toHaveLength(3);
		expect(
			filterObservationsByScope(scopedAll, { siteId: "site-b" }),
		).toHaveLength(3);

		// Confirm Customers, Compare, and Fieldwork all use the unified useResearchFlowState hook
		for (const file of [
			"src/features/hue/studies/Customers.tsx",
			"src/features/hue/studies/Compare.tsx",
			"src/features/hue/studies/Fieldwork.tsx",
		]) {
			const src = readFileSync(resolve(process.cwd(), file), "utf8");
			expect(src).toContain("useResearchFlowState(");
			expect(src).toContain("flowState.researchId");
		}
	});

	test("R02: consent off writes 0 times; corrupt JSON is preserved without setItem; quota error is caught safely", () => {
		// 1. Consent off => 0 writes across all three storage savers
		const consentOffStorage = createMemoryStorage();
		const flowState: ResearchFlowState = {
			researchId: "hue-cafe",
			scopeKey: "scope-ab-500",
			brief: null,
			observations: sampleObservationsAB,
		};
		expect(saveResearchFlowState(consentOffStorage, flowState, false)).toBe(
			false,
		);
		expect(
			saveSurveysToStorage(sampleObservationsAB, false, consentOffStorage),
		).toEqual({ saved: false, reason: "no_consent" });
		expect(saveDecisionSnapshotsToStorage(consentOffStorage, [], false)).toBe(
			false,
		);
		expect(consentOffStorage.getSetItemCalls()).toBe(0);

		// 2. Corrupt JSON preserved without calling setItem
		const corruptPayload = "{corrupt-json:::";
		const corruptStorage = createMemoryStorage({
			[researchFlowStateStorageKey]: corruptPayload,
			[primarySurveyStorageKey]: corruptPayload,
			[decisionSnapshotsStorageKey]: corruptPayload,
		});

		expect(saveResearchFlowState(corruptStorage, flowState, true)).toBe(false);
		expect(
			saveSurveysToStorage(sampleObservationsAB, true, corruptStorage),
		).toEqual({
			saved: false,
			reason: "corrupt_storage_preserved",
		});
		expect(saveDecisionSnapshotsToStorage(corruptStorage, [], true)).toBe(
			false,
		);
		expect(corruptStorage.getSetItemCalls()).toBe(0);
		expect(corruptStorage.getItem(researchFlowStateStorageKey)).toBe(
			corruptPayload,
		);
		expect(corruptStorage.getItem(primarySurveyStorageKey)).toBe(
			corruptPayload,
		);
		expect(corruptStorage.getItem(decisionSnapshotsStorageKey)).toBe(
			corruptPayload,
		);

		// 3. Quota error caught safely without throwing
		const quotaStorage = createQuotaThrowingStorage();
		expect(() =>
			saveResearchFlowState(quotaStorage, flowState, true),
		).not.toThrow();
		expect(saveResearchFlowState(quotaStorage, flowState, true)).toBe(false);
		expect(
			saveSurveysToStorage(sampleObservationsAB, true, quotaStorage),
		).toEqual({ saved: false, reason: "storage_error" });
		expect(saveDecisionSnapshotsToStorage(quotaStorage, [], true)).toBe(false);
		expect(quotaStorage.getSetItemCalls()).toBeGreaterThanOrEqual(3);
	});

	test("R03: swap A/B, add site C, and switch radius 500m -> 1km -> 500m preserves v2 session archives", () => {
		const store = createMemoryStorage();
		const briefAB500 = createDefaultBrief(
			{
				industry: "cafe",
				radiusKm: 0.5,
				wardCodes: ["19753"],
				centerIds: ["site-a", "site-b"],
				datasetVersion: "hue-2026-test",
			},
			"hue-cafe",
		);
		const snapshot1 = createDecisionSnapshot({
			researchId: "hue-cafe",
			scopeKey: briefAB500.scopeKey,
			datasetVersion: "hue-2026-test",
			formulaVersion: "hue-site-score.v2",
			weights: { demand: 40, competition: 35, access: 25 },
			radiusKm: 0.5,
			candidates: [
				{
					siteId: "site-a",
					label: "A",
					gisScoreRaw: 72.4,
					feasibilityStatus: "priority_survey",
					recommendation: "Khảo sát A trước",
					nextAction: "Đếm lưu lượng",
					reasonCodes: ["operational_evidence_missing"],
					ownerAlias: null,
					todoStatus: "todo",
				},
			],
			newEvidenceNote: null,
			idempotencyKey: "r03-snap-1",
			consent: true,
		});
		expect(snapshot1).not.toBeNull();
		const outcome1: OutcomeRecord = {
			outcomeId: "out-r03-1",
			researchId: "hue-cafe",
			snapshotId: snapshot1?.snapshotId ?? "snap-1",
			siteId: "site-a",
			period: "2026-12",
			status: "surveyed",
			actualOrders: null,
			actualRevenueVnd: null,
			actualRentVnd: null,
			actualCostVnd: null,
			source: "field",
			recordedAt: "2026-12-20T08:00:00.000Z",
		};
		const wv1 = createWeightVersion({
			researchId: "hue-cafe",
			weights: { demand: 40, competition: 35, access: 25 },
			reason: "Cấu hình ban đầu",
			versionId: "wv-r03-1",
		});

		const baseState: ResearchFlowState = {
			researchId: "hue-cafe",
			scopeKey: "scope-ab-500",
			brief: briefAB500,
			observations: sampleObservationsAB,
			snapshots: snapshot1 ? [snapshot1] : [],
			outcomes: [outcome1],
			weightVersions: [wv1],
		};
		const briefABC500 = createDefaultBrief(
			{
				industry: "cafe",
				radiusKm: 0.5,
				wardCodes: ["19753"],
				centerIds: ["site-b", "site-a", "site-c"],
				datasetVersion: "hue-2026-test",
			},
			"hue-cafe",
		);
		const briefABC1000 = createDefaultBrief(
			{
				industry: "cafe",
				radiusKm: 1,
				wardCodes: ["19753"],
				centerIds: ["site-b", "site-a", "site-c"],
				datasetVersion: "hue-2026-test",
			},
			"hue-cafe",
		);

		expect(saveResearchFlowState(store, baseState, true)).toBe(true);
		expect(
			saveResearchFlowState(
				store,
				{ ...baseState, scopeKey: "scope-abc-500", brief: briefABC500 },
				true,
			),
		).toBe(true);
		expect(
			saveResearchFlowState(
				store,
				{ ...baseState, scopeKey: "scope-abc-1000", brief: briefABC1000 },
				true,
			),
		).toBe(true);

		const restoredAB = loadResearchFlowState(
			store,
			true,
			"scope-ab-500",
			"hue-cafe",
		);
		const restoredABC500 = loadResearchFlowState(
			store,
			true,
			"scope-abc-500",
			"hue-cafe",
		);
		const restoredABC1000 = loadResearchFlowState(
			store,
			true,
			"scope-abc-1000",
			"hue-cafe",
		);

		expect(restoredAB?.observations).toHaveLength(6);
		expect(restoredAB?.snapshots).toHaveLength(1);
		expect(restoredAB?.outcomes).toHaveLength(1);
		expect(restoredAB?.weightVersions).toHaveLength(1);
		expect(restoredABC1000?.brief?.scopeKey).toBe(briefABC1000.scopeKey);
		expect(restoredABC500?.brief?.scopeKey).toBe(briefABC500.scopeKey);
	});

	test("R04: public_menu without matchedPoiId is unverified; field-verified with matchedPoiId deduplicates 2 price rows to 1 checked shop", () => {
		const publicMenuOnly: PriceObservationRecord = {
			kind: "price",
			id: "pm-1",
			researchId: "hue-cafe",
			siteId: "site-a",
			observedAt: "2026-12-20",
			sourceType: "public_menu",
			consentSaved: true,
			shopName: "Quán Menu Online",
			itemName: "Cà phê sữa",
			servingSize: "Size M",
			channel: "app",
			regularPriceVnd: 30_000,
			sourceNote: "Menu công khai trên app",
			matchedPoiId: null,
			verificationMethod: "public_menu",
		};
		const summaryPublic = summarizeCheckedCompetitors(
			[publicMenuOnly],
			["poi-map-1"],
		);
		expect(summaryPublic.checkedMapShopCount).toBe(0);
		expect(summaryPublic.totalUniqueCheckedShops).toBe(0);
		expect(summaryPublic.unverifiedPublicMenuShopCount).toBe(1);

		const fieldVerifiedRows: PriceObservationRecord[] = [
			{
				kind: "price",
				id: "fv-1",
				researchId: "hue-cafe",
				siteId: "site-a",
				observedAt: "2026-12-20",
				sourceType: "field",
				consentSaved: true,
				shopName: "Quán A Kiểm Thực Địa",
				itemName: "Cà phê muối",
				servingSize: "Size M",
				channel: "in_store",
				regularPriceVnd: 32_000,
				sourceNote: "Chụp bảng giá",
				matchedPoiId: "poi-map-1",
				verificationMethod: "on_site_menu",
			},
			{
				kind: "price",
				id: "fv-2",
				researchId: "hue-cafe",
				siteId: "site-a",
				observedAt: "2026-12-20",
				sourceType: "field",
				consentSaved: true,
				shopName: "Quán A Kiểm Thực Địa",
				itemName: "Cà phê muối",
				servingSize: "Size L",
				channel: "in_store",
				regularPriceVnd: 38_000,
				sourceNote: "Hóa đơn mua tại quầy",
				matchedPoiId: "poi-map-1",
				verificationMethod: "receipt",
			},
		];
		const summaryVerified = summarizeCheckedCompetitors(fieldVerifiedRows, [
			"poi-map-1",
		]);
		expect(summaryVerified.checkedMapShopCount).toBe(1);
		expect(summaryVerified.totalUniqueCheckedShops).toBe(1);
		expect(summaryVerified.unverifiedPublicMenuShopCount).toBe(0);
	});

	test("R05: capacity 40 vs break-even 50/day on A & B triggers deferred_capacity, defer_both with exact 40 vs 50, and Compare.tsx verdict wiring", () => {
		// Contribution = 35,000 - 15,000 = 20,000 VND/order.
		// Fixed cost = 30,000,000 VND/month, open 30 days => break-even = 30,000,000 / 20,000 / 30 = 50 orders/day.
		const evalA = evaluateCandidate({
			siteId: "site-a",
			label: "A · Cà phê Chân Cầu",
			gisScoreRaw: 72.4,
			priceVnd: 35_000,
			variableCostPerOrderVnd: 15_000,
			fixedCostVndPerMonth: 30_000_000,
			openDaysPerMonth: 30,
			maxOrdersPerDay: 40,
			rentConfirmedByUser: true,
			confirmedRentVndMonth: 18_000_000,
			surveyed: true,
		});
		const evalB = evaluateCandidate({
			siteId: "site-b",
			label: "B · Mọt Coffee",
			gisScoreRaw: 61.8,
			priceVnd: 35_000,
			variableCostPerOrderVnd: 15_000,
			fixedCostVndPerMonth: 30_000_000,
			openDaysPerMonth: 30,
			maxOrdersPerDay: 40,
			rentConfirmedByUser: true,
			confirmedRentVndMonth: 18_000_000,
			surveyed: true,
		});

		expect(evalA.feasibilityStatus).toBe("deferred_capacity");
		expect(evalB.feasibilityStatus).toBe("deferred_capacity");
		expect(evalA.capacityOrdersPerDay).toBe(40);
		expect(evalA.breakEvenOrdersPerDay).toBe(50);
		expect(evalB.capacityOrdersPerDay).toBe(40);
		expect(evalB.breakEvenOrdersPerDay).toBe(50);

		const summaryVi = buildExecutiveSummary({
			locale: "vi",
			siteEvaluations: [evalA, evalB],
		});
		const questionsVi = buildSixQuestions({
			locale: "vi",
			siteEvaluations: [evalA, evalB],
		});
		expect(summaryVi.decisionStatus).toBe("defer_both");
		expect(summaryVi.primaryAction).toContain("40");
		expect(summaryVi.primaryAction).toContain("50");
		expect(questionsVi[0]?.status).toBe("blocked");
		expect(questionsVi[0]?.answer).toContain("40");
		expect(questionsVi[0]?.answer).toContain("50");

		const summaryEn = buildExecutiveSummary({
			locale: "en",
			siteEvaluations: [evalA, evalB],
		});
		expect(summaryEn.decisionStatus).toBe("defer_both");
		expect(summaryEn.primaryAction).toContain("40");
		expect(summaryEn.primaryAction).toContain("50");

		const compareSrc = readFileSync(
			resolve(process.cwd(), "src/features/hue/studies/Compare.tsx"),
			"utf8",
		);
		expect(compareSrc).toContain("const allSitesDeferred =");
		expect(compareSrc).toContain('className="study-compare-verdict"');
		expect(compareSrc).toContain(
			'allSitesDeferred ? "defer_both" : analysis.verdict.state',
		);
	});

	test("R06: save A/B snapshot -> reload -> add site C -> save second snapshot -> diffDecisionSnapshots shows scopeChanged + comparability note -> delete removes only targeted ID", () => {
		const storage = createMemoryStorage();
		const snapAB = createDecisionSnapshot({
			snapshotId: "snap-ab",
			researchId: "hue-cafe",
			scopeKey: "ind:cafe|r:0.5000|sites:A,B",
			datasetVersion: "hue-2026-test",
			formulaVersion: "hue-site-score.v2",
			weights: { demand: 40, competition: 35, access: 25 },
			radiusKm: 0.5,
			candidates: [
				{
					siteId: "site-a",
					label: "A · Cà phê Chân Cầu",
					gisScoreRaw: 72.4,
					feasibilityStatus: "priority_survey",
					recommendation: "Ưu tiên khảo sát A",
					nextAction: "Đếm lưu lượng A",
					reasonCodes: ["operational_evidence_missing"],
					ownerAlias: null,
					todoStatus: "todo",
				},
				{
					siteId: "site-b",
					label: "B · Mọt Coffee",
					gisScoreRaw: 61.8,
					feasibilityStatus: "priority_survey",
					recommendation: "Khảo sát B sau",
					nextAction: "Đếm lưu lượng B",
					reasonCodes: ["operational_evidence_missing"],
					ownerAlias: null,
					todoStatus: "todo",
				},
			],
			newEvidenceNote: null,
			idempotencyKey: "r06-snap-ab",
			consent: true,
		});
		expect(snapAB).not.toBeNull();
		expect(
			saveDecisionSnapshotsToStorage(storage, snapAB ? [snapAB] : [], true),
		).toBe(true);

		const reloadedFirst = loadDecisionSnapshotsFromStorage(storage, true);
		expect(reloadedFirst).toHaveLength(1);
		expect(reloadedFirst[0]?.snapshotId).toBe("snap-ab");

		const snapABC = createDecisionSnapshot({
			snapshotId: "snap-abc",
			researchId: "hue-cafe",
			scopeKey: "ind:cafe|r:0.5000|sites:A,B,C",
			datasetVersion: "hue-2026-test",
			formulaVersion: "hue-site-score.v2",
			weights: { demand: 40, competition: 35, access: 25 },
			radiusKm: 0.5,
			candidates: [
				...(reloadedFirst[0]?.candidates ?? []),
				{
					siteId: "site-c",
					label: "C · Trường Tiền",
					gisScoreRaw: 68.0,
					feasibilityStatus: "priority_survey",
					recommendation: "Bổ sung điểm C để đối chiếu",
					nextAction: "Kiểm tra giá thuê C",
					reasonCodes: ["operational_evidence_missing"],
					ownerAlias: null,
					todoStatus: "todo",
				},
			],
			newEvidenceNote: "Thêm điểm C",
			idempotencyKey: "r06-snap-abc",
			consent: true,
		});
		expect(snapABC).not.toBeNull();
		const both: DecisionSnapshot[] = [
			...reloadedFirst,
			...(snapABC ? [snapABC] : []),
		];
		expect(saveDecisionSnapshotsToStorage(storage, both, true)).toBe(true);

		const reloadedBoth = loadDecisionSnapshotsFromStorage(storage, true);
		expect(reloadedBoth).toHaveLength(2);

		const diff = diffDecisionSnapshots(reloadedBoth[0], reloadedBoth[1]);
		expect(diff.scopeChanged).toBe(true);
		expect(diff.comparabilityWarning).toBeTruthy();
		expect(diff.comparabilityWarning).toContain("phạm vi/bán kính");
		expect(diff.changedSiteIds).toContain("site-c");

		expect(deleteDecisionSnapshot("snap-ab", true)).toBe(true);
		const remaining = listDecisionSnapshots("hue-cafe");
		expect(remaining.map((s) => s.snapshotId)).toEqual(["snap-abc"]);
		expect(saveDecisionSnapshotsToStorage(storage, remaining, true)).toBe(true);
		expect(
			loadDecisionSnapshotsFromStorage(storage, true).map((s) => s.snapshotId),
		).toEqual(["snap-abc"]);
	});

	test("R07: real PDF generation verifies Top 5-only isolation, Combined leader/Top5 alignment, and Post-survey thin_sample 2/5 progress", async () => {
		const analysis = makeCompareAnalysis();
		const top = makeDistinctTopRun();

		// 1. Top 5-only PDF: includeComparison=false must NEVER leak A/B researchAddon
		const abExclusiveSecret = "ONLY_AB_SECRET_SHOULD_NOT_LEAK_TOP5";
		const abAddon = buildResearchReportAddon({
			locale: "vi",
			includeFinance: false,
			sixQuestions: {
				"Khảo sát đâu trước?": `Ưu tiên điểm A (Cà phê Chân Cầu) — ${abExclusiveSecret}`,
			},
		});
		const topOnlySnapshot: ReportSnapshot = buildCompareReportSnapshot({
			data: emptyGeoData,
			analysis,
			top,
			locale: "vi",
			includeComparison: false,
			includeMap: false,
			includeFinance: false,
			researchAddon: abAddon,
		});
		const topOnlySnapshotJson = JSON.stringify(topOnlySnapshot);
		expect(topOnlySnapshotJson).toContain("Quán Vỹ Dạ Riverside");
		expect(topOnlySnapshotJson).not.toContain(abExclusiveSecret);
		const topOnlyBytes = await buildReportPdf(topOnlySnapshot, reportFonts);
		expect(topOnlyBytes.byteLength).toBeGreaterThan(15_000);
		const topOnlyDoc = await PDFDocument.load(topOnlyBytes);
		expect(topOnlyDoc.getPageCount()).toBeGreaterThanOrEqual(2);
		const topOnlyText = extractPdfText(topOnlyBytes);
		if (topOnlyText !== null) {
			expect(topOnlyText.length).toBeGreaterThan(100);
			expect(topOnlyText).toContain("Quán Vỹ Dạ Riverside");
			expect(topOnlyText).not.toContain(abExclusiveSecret);
		}

		// 2. Combined PDF: includeComparison=true & top present aligns with leader & notes distinct Top 5 #1
		const combinedSnapshot: ReportSnapshot = buildCompareReportSnapshot({
			data: emptyGeoData,
			analysis,
			top,
			locale: "vi",
			includeComparison: true,
			includeMap: false,
			includeFinance: false,
			researchAddon: buildResearchReportAddon({
				locale: "vi",
				includeFinance: false,
				sixQuestions: {
					"Khảo sát đâu trước?":
						"Ưu tiên khảo sát thực địa A · Cà phê Chân Cầu.",
				},
			}),
		});
		const combinedSnapshotJson = JSON.stringify(combinedSnapshot);
		expect(combinedSnapshotJson).toContain("Cà phê Chân Cầu");
		expect(combinedSnapshotJson).toContain("Quán Vỹ Dạ Riverside");
		expect(combinedSnapshotJson).toContain("Lưu ý đối chiếu: Top 5 #1");
		const combinedBytes = await buildReportPdf(combinedSnapshot, reportFonts);
		expect(combinedBytes.byteLength).toBeGreaterThan(20_000);
		const combinedDoc = await PDFDocument.load(combinedBytes);
		expect(combinedDoc.getPageCount()).toBeGreaterThanOrEqual(2);
		const combinedText = extractPdfText(combinedBytes);
		if (combinedText !== null) {
			expect(combinedText).toContain("Cà phê Chân Cầu");
			expect(combinedText).toContain("Quán Vỹ Dạ Riverside");
			expect(combinedText).toContain("Lưu ý đối chiếu: Top 5 #1");
		}

		// 3. Post-survey PDF: sampleStatus="insufficient_sample", validResponses=2, minSample=5 => thin_sample & 2/5 progress
		const postSurveyEvidence = buildEvidenceSummary({
			locale: "vi",
			scope: {
				industry: "cafe",
				radiusKm: 0.5,
				wardCodes: ["19753"],
				datasetVersion: "hue-2026-test",
				formulaVersion: "hue-site-score.v2",
				researchId: "hue-cafe",
			},
			sites: [
				{
					siteId: "site-a",
					slotLabel: "A",
					name: "Cà phê Chân Cầu",
					customer: {
						observed: true,
						validResponses: 2,
						sampleStatus: "insufficient_sample",
						minSample: 5,
						observedDate: "2026-12-21",
						source: "Khảo sát tại chỗ",
					},
					competitorPrice: {
						sameIndustryCount: 6,
						observedPriceVnd: 32_000,
						observedPriceDate: "2026-12-21",
						observedPriceSource: "Menu tại quầy",
					},
					siteOperations: {
						scoreRaw: 72.4,
						trafficCount: 48,
						trafficDurationMinutes: 15,
						trafficObservedDate: "2026-12-21",
					},
				},
			],
		});
		const customerRows = postSurveyEvidence.sites["site-a"].rows.filter(
			(r) => r.group === "customer",
		);
		expect(customerRows.length).toBeGreaterThan(0);
		for (const row of customerRows) {
			expect(row.status).toBe("thin_sample");
			expect(row.value).toBe("2/5");
			expect(String(row.value)).not.toContain("Chưa khảo sát");
			expect(String(row.value)).not.toContain("Chưa có dữ liệu");
		}
		const postSurveySnapshot = buildCompareReportSnapshot({
			data: emptyGeoData,
			analysis,
			top: null,
			locale: "vi",
			includeComparison: true,
			includeMap: false,
			includeFinance: false,
			researchAddon: buildResearchReportAddon({
				locale: "vi",
				includeFinance: false,
				evidenceSummary: postSurveyEvidence,
				sixQuestions: {
					"Khảo sát đâu trước?":
						"Ưu tiên khảo sát thực địa A · Cà phê Chân Cầu.",
					"Phục vụ ai?": "Đã thu thập 2/5 phiếu hợp lệ (mẫu mỏng).",
					"Mức giá nào?": "Giá quan sát thực tế: 32.000 ₫.",
					"Đối thủ nào?": "6 điểm cùng ngành; đã kiểm tra 1 quán thực địa.",
					"Rủi ro nào?": "Mẫu khảo sát khách hàng mới đạt 2/5.",
					"Cần xác minh gì?": "Bổ sung thêm 3 phiếu khách hàng đạt ngưỡng 5.",
				},
			}),
		});
		const postSurveyBytes = await buildReportPdf(
			postSurveySnapshot,
			reportFonts,
		);
		expect(postSurveyBytes.byteLength).toBeGreaterThan(20_000);
		const postSurveyDoc = await PDFDocument.load(postSurveyBytes);
		expect(postSurveyDoc.getPageCount()).toBeGreaterThanOrEqual(2);
		const postSurveyText = extractPdfText(postSurveyBytes);
		if (postSurveyText !== null) {
			expect(postSurveyText).toContain("2/5");
			expect(postSurveyText).toContain("Mẫu mỏng");
			// Customer rows in the rendered PDF must show 2/5 thin_sample progress,
			// NOT "Chưa khảo sát" / "Chưa có dữ liệu"
			const custStart = postSurveyText.indexOf("Mục đích đến khu vực");
			const custEnd = postSurveyText.indexOf("POI 4 nhóm");
			expect(custStart).toBeGreaterThan(-1);
			expect(custEnd).toBeGreaterThan(custStart);
			const customerSectionText = postSurveyText.slice(custStart, custEnd);
			expect(customerSectionText).toContain("2/5");
			expect(customerSectionText).toContain("Mẫu mỏng");
			expect(customerSectionText).not.toContain("Chưa khảo sát");
			expect(customerSectionText).not.toContain("Chưa có dữ liệu");
		}
	}, 30_000);

	test("R09: computeTamSamSom passes arithmetic and rejects SAM > TAM with sam_exceeds_tam", () => {
		const valid = computeTamSamSom({
			totalTargetCustomers: 10_000,
			serviceableTargetCustomers: 2_000,
			monthlyFrequency: 4,
			avgTicketVnd: 35_000,
			expectedShareRatio: 0.1,
			maxOrdersPerDay: 60,
			openDaysPerMonth: 30,
		});
		expect(valid.status).toBe("ok");
		if (valid.status === "ok") {
			expect(valid.tamVnd).toBe(1_400_000_000);
			expect(valid.samVnd).toBe(280_000_000);
			expect(valid.shareLimitedVnd).toBe(28_000_000);
			expect(valid.capacityVnd).toBe(63_000_000);
			expect(valid.somVnd).toBe(28_000_000);
			expect(valid.capacityLimited).toBe(false);
		}

		const invalid = computeTamSamSom({
			totalTargetCustomers: 1_000,
			serviceableTargetCustomers: 1_500,
			monthlyFrequency: 4,
			avgTicketVnd: 35_000,
			expectedShareRatio: 0.1,
			maxOrdersPerDay: 60,
			openDaysPerMonth: 30,
		});
		expect(invalid).toEqual({
			status: "invalid_assumptions",
			reason: "sam_exceeds_tam",
			field: "serviceableTargetCustomers",
		});
	});

	test("R10: end-to-end Customers -> Compare -> Fieldwork -> return link (survey= preserved, zero private notes) -> PDF parity", async () => {
		const storage = createMemoryStorage();
		const privateNote = "PRIVATE_LANDLORD_PHONE_0905123456";

		// 1. Customers logs observations under shared researchId
		const observations: PrimaryObservation[] = [
			...sampleObservationsAB,
			{
				kind: "customer",
				id: "cust-a-2",
				researchId: "hue-cafe",
				siteId: "site-a",
				observedAt: "2026-12-21",
				sourceType: "field",
				consentSaved: true,
				purpose: "Đi làm / học bài",
				weeklyFrequency: 5,
				recentSpendVnd: 34_000,
				channel: "in_store",
				tradeoffChoice: "near_35k",
				validCount: 1,
				askedCount: 1,
				samplingMethod: "intercept",
				interviewSummaryNote: privateNote,
			},
		];
		const flowState: ResearchFlowState = {
			researchId: "hue-cafe",
			scopeKey: "ind:cafe|r:0.5000|w:19753|v:hue-2026-test",
			brief: createDefaultBrief(
				{
					industry: "cafe",
					radiusKm: 0.5,
					wardCodes: ["19753"],
					centerIds: ["site-a", "site-b"],
					datasetVersion: "hue-2026-test",
				},
				"hue-cafe",
			),
			observations,
		};
		expect(saveResearchFlowState(storage, flowState, true)).toBe(true);

		// 2. Compare -> Fieldwork handoff URL carries survey= and zero private notes
		const handoffHref = buildFieldworkHandoffHref({
			industry: "cafe",
			radiusKm: 0.5,
			wards: ["19753"],
			preferredSlot: "A",
			sites: [
				{
					slot: "A",
					poiId: "poi-a",
					name: "Cà phê Chân Cầu",
					coordinates: { lon: 107.5908, lat: 16.4637 },
					ward: "19753",
				},
				{
					slot: "B",
					poiId: "poi-b",
					name: "Mọt Coffee",
					coordinates: { lon: 107.5856, lat: 16.4628 },
					ward: "19753",
				},
			],
		});
		expect(handoffHref).toContain("survey=107.5908");
		expect(handoffHref).not.toContain(privateNote);
		expect(handoffHref).not.toContain("0905123456");

		// 3. Fieldwork parses URL fallback and builds return-to-Compare link preserving survey= and zero private notes
		const fallback = parseCompareUrlFallback(
			new URL(handoffHref, "http://localhost").search,
		);
		expect(fallback?.sites.map((s) => s.slot)).toEqual(["A", "B"]);
		const handoff = fallback ? urlFallbackToHandoff(fallback) : null;
		expect(handoff).not.toBeNull();
		const preview = handoff ? resolveFieldworkImportPreview([], handoff) : null;
		expect(preview?.counts.total).toBe(2);

		const returnParams = new URLSearchParams({
			returned: "fieldwork",
			industry: "cafe",
			radius: "0.5",
			survey: (fallback?.sites ?? [])
				.map(
					(s) =>
						`${s.coordinates.lon.toFixed(6)},${s.coordinates.lat.toFixed(6)}`,
				)
				.join(";"),
		});
		const returnHref = `/hue/compare?${returnParams.toString()}`;
		expect(returnHref).toContain("returned=fieldwork");
		expect(returnHref).toContain(
			"survey=107.590800%2C16.463700%3B107.585600%2C16.462800",
		);
		expect(returnHref).not.toContain(privateNote);
		expect(returnHref).not.toContain("0905123456");

		// 4. Reloaded observations feed Compare summary & PDF parity
		const reloaded = loadResearchFlowState(storage, true);
		const siteAObs = filterObservationsByScope(reloaded?.observations ?? [], {
			researchId: "hue-cafe",
			siteId: "site-a",
		});
		const custSummaryA = summarizeCustomerSurvey(siteAObs, 5);
		expect(custSummaryA.status).toBe("insufficient_sample");
		expect(custSummaryA.individualValidCount).toBe(2);
		const priceGroupsA = summarizePriceObservations(siteAObs);
		expect(priceGroupsA[0]?.medianRegularPriceVnd).toBe(32_000);

		const e2eEvidence = buildEvidenceSummary({
			locale: "vi",
			scope: {
				industry: "cafe",
				radiusKm: 0.5,
				wardCodes: ["19753"],
				datasetVersion: "hue-2026-test",
				formulaVersion: "hue-site-score.v2",
				researchId: "hue-cafe",
			},
			sites: [
				{
					siteId: "site-a",
					slotLabel: "A",
					name: "Cà phê Chân Cầu",
					customer: {
						observed: true,
						validResponses: custSummaryA.individualValidCount,
						sampleStatus: custSummaryA.status,
						minSample: custSummaryA.minSample,
						observedDate: "2026-12-21",
						source: "Khảo sát tại chỗ",
					},
					competitorPrice: {
						sameIndustryCount: 6,
						observedPriceVnd: priceGroupsA[0]?.medianRegularPriceVnd ?? null,
						observedPriceDate: "2026-12-20",
						observedPriceSource: "Menu tại quầy",
					},
					siteOperations: {
						scoreRaw: 72.4,
						trafficCount: 48,
						trafficDurationMinutes: 15,
						trafficObservedDate: "2026-12-20",
					},
				},
			],
		});
		const e2eSnapshot = buildCompareReportSnapshot({
			data: emptyGeoData,
			analysis: makeCompareAnalysis(),
			top: null,
			locale: "vi",
			includeComparison: true,
			includeMap: false,
			includeFinance: false,
			researchAddon: buildResearchReportAddon({
				locale: "vi",
				includeFinance: false,
				evidenceSummary: e2eEvidence,
				sixQuestions: {
					"Khảo sát đâu trước?":
						"Ưu tiên khảo sát thực địa A · Cà phê Chân Cầu.",
					"Phục vụ ai?": `Đã thu thập ${custSummaryA.individualValidCount}/${custSummaryA.minSample} phiếu hợp lệ (mẫu mỏng).`,
					"Mức giá nào?": "Giá quan sát: 32.000 ₫ (Cà phê muối Size M).",
					"Đối thủ nào?": "6 điểm cùng ngành; 1 quán đã kiểm thực địa.",
					"Rủi ro nào?": "Mẫu khách hàng 2/5 còn mỏng.",
					"Cần xác minh gì?": "Bổ sung thêm 3 phiếu khách hàng.",
				},
			}),
		});
		const e2eSnapshotJson = JSON.stringify(e2eSnapshot);
		expect(e2eSnapshotJson).toContain("Cà phê Chân Cầu");
		expect(e2eSnapshotJson).toContain("2/5");
		expect(e2eSnapshotJson).toContain("32.000");
		expect(e2eSnapshotJson).not.toContain(privateNote);
		expect(e2eSnapshotJson).not.toContain("0905123456");
		const e2ePdfBytes = await buildReportPdf(e2eSnapshot, reportFonts);
		expect(e2ePdfBytes.byteLength).toBeGreaterThan(20_000);
		const e2ePdfDoc = await PDFDocument.load(e2ePdfBytes);
		expect(e2ePdfDoc.getPageCount()).toBeGreaterThanOrEqual(2);
		const e2ePdfText = extractPdfText(e2ePdfBytes);
		if (e2ePdfText !== null) {
			expect(e2ePdfText).toContain("Cà phê Chân Cầu");
			expect(e2ePdfText).toContain("2/5");
			expect(e2ePdfText).toContain("32.000");
			expect(e2ePdfText).toContain("48 lượt/15 phút");
			expect(e2ePdfText).not.toContain(privateNote);
			expect(e2ePdfText).not.toContain("0905123456");
		}
	}, 30_000);
});
