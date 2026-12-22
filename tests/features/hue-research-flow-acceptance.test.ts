import { beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type {
	CompareAnalysis,
	CompareSiteAnalysis,
} from "../../src/features/hue/compare-analysis";
import type { ReportSnapshot } from "../../src/features/hue/report/compare-snapshot";
import {
	buildReportPdf,
	type ReportPdfFonts,
} from "../../src/features/hue/report/export-pdf";
import {
	buildEvidenceSummary,
	buildExecutiveSummary,
	buildResearchReportAddon,
	buildSixQuestions,
	clearDecisionSnapshotsForTest,
	compareOutcomeVsExpected,
	computeMarketAndBreakEven,
	computeTrafficRatePerHour,
	createDecisionSnapshot,
	diffDecisionSnapshots,
	EvidenceDrawer,
	type EvidenceScope,
	ExecutiveSummaryCard,
	evaluateCandidate,
	evaluatePeriodTrend,
	getSiteEvidence,
	loadDecisionSnapshotsFromStorage,
	MarketDepthPanel,
	type OutcomeRecord,
	type PrimaryObservation,
	PrimarySurveyPanel,
	saveDecisionSnapshotsToStorage,
	summarizeCheckedCompetitors,
	summarizeCustomerSurvey,
	summarizePriceObservations,
	upsertObservation,
	VerificationPanel,
	validateAndClassifyBatch,
} from "../../src/features/hue/research-flow";
import type {
	EnrichedSiteResult,
	PillarKey,
} from "../../src/features/hue/site-score";

const BASE_SCOPE: EvidenceScope = {
	industry: "cafe",
	radiusKm: 0.5,
	wardCodes: ["19789"],
	datasetVersion: "60f0fde",
	formulaVersion: "hue-site-score.v2",
};

const fontsDir = join(import.meta.dir, "../../public/fonts");
const pdfFonts: ReportPdfFonts = {
	regular: new Uint8Array(
		readFileSync(join(fontsDir, "BeVietnamPro-Regular.ttf")),
	),
	bold: new Uint8Array(readFileSync(join(fontsDir, "BeVietnamPro-Bold.ttf"))),
};
const pdftotext = Bun.which("pdftotext");

function createMemoryStorage() {
	const store = new Map<string, string>();
	let setCalls = 0;
	return {
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => {
			setCalls += 1;
			store.set(key, value);
		},
		removeItem: (key: string) => {
			store.delete(key);
		},
		getSetCalls: () => setCalls,
	};
}

function extractPdfText(bytes: Uint8Array): string {
	if (!pdftotext) return "";
	const dir = mkdtempSync(join(tmpdir(), "hue-accept-pdf-"));
	try {
		const file = join(dir, "acceptance.pdf");
		writeFileSync(file, bytes);
		const result = Bun.spawnSync([pdftotext, "-enc", "UTF-8", file, "-"], {
			stdout: "pipe",
			stderr: "pipe",
		});
		if (result.exitCode !== 0) {
			throw new Error(`pdftotext failed: ${result.stderr.toString()}`);
		}
		return result.stdout.toString().replace(/\s+/g, " ").trim();
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

function makeMinimalResult(
	name: string,
	lon: number,
	lat: number,
	score: number,
): EnrichedSiteResult {
	const explain = (axis: PillarKey, percentile: number, weight: number) => ({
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
		weightedContributionRaw: (percentile * weight) / 100,
		weightedContributionDisplay:
			Math.round(((percentile * weight) / 100) * 100) / 100,
		competitionInverted: axis === "competition",
		status: "ok",
		statusReason: null,
	});
	return {
		pin: { lon, lat, name },
		ward: "19789",
		wardName: "Phường Thuận Hóa",
		proxy: 10200,
		proxyRaw: 10200,
		companies: 24,
		companyPoints: 24,
		establishments: 8,
		competitors: 1,
		matchedPoiCount: 1,
		countedCompetitorCount: 1,
		excludedAnchorIds: [],
		excludedReason: null,
		competitorTerm: "competitor",
		broadGroupId: "food",
		broadGroupLabel: { vi: "Ăn uống", en: "Food & drink" },
		broadGroupCount: 8,
		main: 3,
		local: 6,
		nearestMajorRoad: {
			id: "road-1",
			name: "đường Lê Lợi",
			kind: "primary",
			meters: 80,
			measurementBasis: "centerline-or-bridge-geometric",
			note: { vi: "Đo tim đường", en: "Measured to centreline" },
		},
		percentiles: { demand: 72, competition: 68, access: 70 },
		percentilesRaw: { demand: 72, competition: 68, access: 70 },
		score,
		scoreRaw: score,
		reason: null,
		missingAxes: [],
		axisStates: { demand: "ok", competition: "ok", access: "ok" },
		remediation: null,
		referenceSize: 30,
		sampleSize: 8,
		thinSample: true,
		wardShares: [],
		multiWard: false,
		outsideShare: 0,
		residentProxy: { weightedDensityPerKm2: 4123.4 },
		coverage: {
			totalPois: 8,
			matchedIndustryPois: 1,
			countedCompetitors: 1,
			broadGroupPois: 8,
			roadsLoaded: true,
			poisLoaded: true,
			companiesLoaded: true,
			thinSample: true,
			thinSampleThreshold: 10,
		},
		pillarExplain: {
			demand: explain("demand", 72, 40),
			competition: explain("competition", 68, 35),
			access: explain("access", 70, 25),
		},
		referenceUnit: "ward-representative-center-circle",
		referenceVersion: "486b49f895ada229",
		formulaVersion: "hue-site-score.v2",
		cacheKey: `accept-${name}`,
	} as unknown as EnrichedSiteResult;
}

function makePdfSnapshot(overrides: Partial<ReportSnapshot>): ReportSnapshot {
	const resultA = makeMinimalResult("Cà phê Chân Cầu", 107.5908, 16.4637, 70.1);
	const resultB = makeMinimalResult("Mọt", 107.5856, 16.4628, 59.9);
	const siteA = {
		index: 0,
		letter: "A",
		name: "Cà phê Chân Cầu",
		coords: { lon: 107.5908, lat: 16.4637 },
		anchorId: null,
		scoreResult: resultA,
		survey: {},
		rank: 1,
		isLeader: true,
		isTiedLeader: false,
		warnings: [],
		cacheKey: "cmp-a",
	} as unknown as CompareSiteAnalysis;
	const siteB = {
		index: 1,
		letter: "B",
		name: "Mọt",
		coords: { lon: 107.5856, lat: 16.4628 },
		anchorId: null,
		scoreResult: resultB,
		survey: {},
		rank: 2,
		isLeader: false,
		isTiedLeader: false,
		warnings: [],
		cacheKey: "cmp-b",
	} as unknown as CompareSiteAnalysis;
	const analysis = {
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
		dataVersion: "hue-2026-accept",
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
				score: 70.1,
				scoreRaw: 70.1,
			},
			runnerUp: {
				index: 1,
				letter: "B",
				name: "Mọt",
				score: 59.9,
				scoreRaw: 59.9,
			},
			tiedLeaders: [],
			margin: 10.2,
			marginRaw: 10.2,
			thinSampleSites: [
				{ letter: "A", name: "Cà phê Chân Cầu", matchedPoiCount: 1 },
			],
			hasThinSampleCaveat: true,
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
			headline: {
				vi: "Sàng lọc GIS dẫn đầu: A — Cà phê Chân Cầu (70,1/100)",
				en: "GIS screening lead: A — Cà phê Chân Cầu (70.1/100)",
			},
			bullets: {
				vi: ["Cần khảo sát hiện trường trước khi quyết định thuê."],
				en: ["Field verification required before signing a lease."],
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
					wins: 14,
					ties: 2,
				},
				{ index: 1, letter: "B", name: "Mọt", wins: 4, ties: 2 },
			],
			ties: 2,
			validConfigs: 20,
			totalConfigs: 20,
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
	} as unknown as CompareAnalysis;

	return {
		title: "Báo cáo nghiệm thu nghiên cứu thị trường Huế — Thừa Thiên Huế",
		createdAt: "2026-12-22T17:30:00.000Z",
		locale: "vi",
		analysis,
		top: null,
		map: null,
		includeComparison: true,
		includeMethod: true,
		includeFinance: false,
		...overrides,
	} as ReportSnapshot;
}

describe("Hue Research Flow Acceptance Suite (B01–B09)", () => {
	beforeEach(() => {
		clearDecisionSnapshotsForTest();
	});

	test("B01: A (Cà phê Chân Cầu) / B (Mọt) with 0 surveys stays GIS screening only with unverified competitors & explicit missing data", () => {
		const summary = buildEvidenceSummary({
			locale: "vi",
			scope: BASE_SCOPE,
			exportedAt: "2026-12-22T10:00:00Z",
			sites: [
				{
					siteId: "osm-chan-cau",
					slotLabel: "A",
					name: "Cà phê Chân Cầu",
					territory: {
						wardCode: "19789",
						wardName: "Phường Thuận Hóa",
						profilePopulation: 98_923,
						estimatedRadiusPopulation: 10_200,
						layersLoaded: {
							wards: true,
							roads: true,
							pois: true,
							companies: true,
						},
						datasetDate: "2026-12-03",
					},
					competitorPrice: {
						customersFourGroupPoiCount: 4,
						compareAllGroupPoiCount: 8,
						sameIndustryCount: 1,
						thinSample: true,
						sampleBusinessesCount: 968,
						reviewBusinessesCount: 2,
						verifiedLegalCount: 0,
						osmSnapshotDate: "2026-12-03",
					},
					siteOperations: {
						scoreRaw: 70.1,
						matrixWins: 14,
						matrixValidConfigs: 20,
						matrixTies: 2,
					},
				},
				{
					siteId: "osm-mot",
					slotLabel: "B",
					name: "Mọt",
					territory: {
						wardCode: "19789",
						wardName: "Phường Thuận Hóa",
						profilePopulation: 98_923,
						estimatedRadiusPopulation: 11_400,
						layersLoaded: {
							wards: true,
							roads: true,
							pois: true,
							companies: true,
						},
						datasetDate: "2026-12-03",
					},
					competitorPrice: {
						customersFourGroupPoiCount: 152,
						compareAllGroupPoiCount: 377,
						sameIndustryCount: 41,
						thinSample: false,
						sampleBusinessesCount: 968,
						reviewBusinessesCount: 2,
						verifiedLegalCount: 0,
						osmSnapshotDate: "2026-12-03",
					},
					siteOperations: {
						scoreRaw: 59.9,
						matrixWins: 4,
						matrixValidConfigs: 20,
						matrixTies: 2,
					},
				},
			],
		});

		const siteA = getSiteEvidence(summary, "osm-chan-cau");
		const siteB = getSiteEvidence(summary, "osm-mot");
		expect(siteA).toBeDefined();
		expect(siteB).toBeDefined();

		const findRow = (site: typeof siteA, code: string) =>
			site?.rows.find((row) => row.code === code);

		expect(findRow(siteA, "businesses_sample")?.value).toBe(968);
		expect(findRow(siteA, "businesses_sample")?.caveat).toContain(
			"chưa xác minh pháp nhân",
		);
		expect(findRow(siteA, "businesses_verified_legal")?.value).toBe(0);
		expect(findRow(siteA, "businesses_verified_legal")?.status).toBe(
			"zero_recorded",
		);
		expect(findRow(siteA, "cust_purpose")?.status).toBe("not_collected");
		expect(findRow(siteA, "price_observed")?.status).toBe("not_collected");
		expect(findRow(siteB, "cust_purpose")?.status).toBe("not_collected");

		const exec = buildExecutiveSummary({
			locale: "vi",
			siteEvidence: siteA,
			exportedAt: "2026-12-22T10:00:00Z",
		});
		expect(exec.canDeclareRentReady).toBe(false);
		expect(exec.nextStep.label.length).toBeGreaterThan(0);
		expect(exec.missingDeepLinks.length).toBeGreaterThan(0);

		const sixQ = buildSixQuestions({
			locale: "vi",
			siteEvidence: siteA,
			exportedAt: "2026-12-22T10:00:00Z",
		});
		expect(sixQ).toHaveLength(6);
		expect(sixQ[5]?.triggers?.length).toBeGreaterThan(0);

		const cardHtml = renderToStaticMarkup(
			createElement(ExecutiveSummaryCard, {
				locale: "vi",
				siteEvidence: siteA,
				exportedAt: "2026-12-22T10:00:00Z",
			}),
		);
		expect(cardHtml).toContain("Tóm tắt 30 giây");
		expect(cardHtml).toContain("6 câu hỏi quyết định");

		const drawerHtml = renderToStaticMarkup(
			createElement(EvidenceDrawer, {
				siteEvidence: siteA,
				locale: "vi",
				defaultOpen: true,
			}),
		);
		expect(drawerHtml).toContain("Chưa khảo sát");
		expect(drawerHtml).toContain("Mẫu mỏng");
	});

	test("B02: customer surveys + 1 duplicate ID + 1 wrong-scope record yield exact totals, visible rejection reasons, and zero duplication", () => {
		const rawBatch = [
			{
				kind: "customer" as const,
				id: "cust-1",
				researchId: "r-b02",
				siteId: "osm-chan-cau",
				observedAt: "2026-12-22",
				sourceType: "field" as const,
				consentSaved: true,
				purpose: "Đi làm",
				weeklyFrequency: 3,
				recentSpendVnd: 35_000,
				channel: "in_store" as const,
				tradeoffChoice: "near_35k" as const,
				validCount: 1,
				askedCount: 2,
				samplingMethod: "thuận tiện",
			},
			{
				kind: "customer" as const,
				id: "cust-2",
				researchId: "r-b02",
				siteId: "osm-chan-cau",
				observedAt: "2026-12-22",
				sourceType: "field" as const,
				consentSaved: true,
				purpose: "Học nhóm",
				weeklyFrequency: 4,
				recentSpendVnd: 45_000,
				channel: "in_store" as const,
				tradeoffChoice: "near_35k" as const,
				validCount: 2,
				askedCount: 2,
				samplingMethod: "thuận tiện",
			},
			{
				kind: "customer" as const,
				id: "cust-1",
				researchId: "r-b02",
				siteId: "osm-chan-cau",
				observedAt: "2026-12-22",
				sourceType: "field" as const,
				consentSaved: true,
				purpose: "Đi làm",
				weeklyFrequency: 3,
				recentSpendVnd: 35_000,
				channel: "in_store" as const,
				tradeoffChoice: "near_35k" as const,
				validCount: 1,
				askedCount: 2,
				samplingMethod: "thuận tiện",
			},
			{
				kind: "customer" as const,
				id: "cust-wrong-scope",
				researchId: "r-other",
				siteId: "osm-chan-cau",
				observedAt: "2026-12-22",
				sourceType: "field" as const,
				consentSaved: true,
				purpose: "Đi làm",
				weeklyFrequency: 2,
				recentSpendVnd: 20_000,
				channel: "app" as const,
				tradeoffChoice: "walk_25k" as const,
				validCount: 5,
				askedCount: 5,
				samplingMethod: "thuận tiện",
			},
		];

		const batch = validateAndClassifyBatch(rawBatch, {
			researchId: "r-b02",
			siteId: "osm-chan-cau",
		});

		expect(batch.valid).toHaveLength(2);
		expect(batch.rejected).toHaveLength(2);
		expect(batch.rejected.map((r) => ({ id: r.id, reason: r.reason }))).toEqual(
			[
				{ id: "cust-1", reason: "duplicate_id" },
				{ id: "cust-wrong-scope", reason: "wrong_scope" },
			],
		);

		const surveySummary = summarizeCustomerSurvey(batch.valid, 3);
		expect(surveySummary.status).toBe("ready");
		expect(surveySummary.individualValidCount).toBe(3);
		expect(surveySummary.individualAskedCount).toBe(4);
		expect(surveySummary.medianSpendVnd).toBe(45_000);

		const panelHtml = renderToStaticMarkup(
			createElement(PrimarySurveyPanel, {
				locale: "vi",
				researchId: "r-b02",
				siteId: "osm-chan-cau",
				siteName: "Cà phê Chân Cầu",
				records: batch.valid,
				minSample: 3,
				consent: true,
				rejectedCount: batch.rejected.length,
				onChange: () => {},
			}),
		);
		expect(panelHtml).toContain("Đã loại 2 bản ghi");
	});

	test("B03: two price quotes for same shop with M/in_store vs L/app form separate price groups with uniqueShopCount === 1", () => {
		const quotes: PrimaryObservation[] = [
			{
				kind: "price",
				id: "price-m",
				researchId: "r-b03",
				siteId: "osm-chan-cau",
				observedAt: "2026-12-22",
				sourceType: "field",
				verificationMethod: "on_site_menu",
				consentSaved: true,
				shopName: "Quán Đối Thủ A",
				matchedPoiId: "poi-shop-a",
				itemName: "Cà phê muối",
				servingSize: "M",
				channel: "in_store",
				regularPriceVnd: 25_000,
				sourceNote: "Menu tại quầy",
			},
			{
				kind: "price",
				id: "price-l",
				researchId: "r-b03",
				siteId: "osm-chan-cau",
				observedAt: "2026-12-22",
				sourceType: "field",
				verificationMethod: "receipt",
				consentSaved: true,
				shopName: "quán đối thủ a ",
				matchedPoiId: "poi-shop-a",
				itemName: "Cà phê muối",
				servingSize: "L",
				channel: "app",
				regularPriceVnd: 42_000,
				sourceNote: "Menu trên ứng dụng giao hàng",
			},
		];

		const groups = summarizePriceObservations(quotes);
		expect(groups).toHaveLength(2);
		const mGroup = groups.find(
			(g) => g.servingSize === "M" && g.channel === "in_store",
		);
		const lGroup = groups.find(
			(g) => g.servingSize === "L" && g.channel === "app",
		);
		expect(mGroup?.uniqueShopCount).toBe(1);
		expect(mGroup?.medianRegularPriceVnd).toBe(25_000);
		expect(lGroup?.uniqueShopCount).toBe(1);
		expect(lGroup?.medianRegularPriceVnd).toBe(42_000);

		const checked = summarizeCheckedCompetitors(quotes, ["poi-shop-a"]);
		expect(checked.checkedMapShopCount).toBe(1);
		expect(checked.totalUniqueCheckedShops).toBe(1);

		const panelHtml = renderToStaticMarkup(
			createElement(MarketDepthPanel, {
				locale: "vi",
				scopeKey: "b03-scope",
				priceGroup: mGroup
					? {
							itemName: mGroup.itemName,
							servingSize: mGroup.servingSize,
							channel: mGroup.channel,
							observationCount: mGroup.observationCount,
							uniqueShopCount: mGroup.uniqueShopCount,
							medianRegularPriceVnd: mGroup.medianRegularPriceVnd,
						}
					: undefined,
			}),
		);
		expect(panelHtml).toContain("1 quán duy nhất");
	});

	test("B04: 90 passersby in 15 min = 360/hr rate (never orders); 0 min duration rejected", () => {
		expect(
			computeTrafficRatePerHour({ peopleCount: 90, durationMinutes: 15 }),
		).toBe(360);
		expect(
			computeTrafficRatePerHour({ peopleCount: 90, durationMinutes: 0 }),
		).toBeNull();

		const rejectedZero = upsertObservation([], {
			kind: "traffic",
			id: "t-zero",
			researchId: "r-b04",
			siteId: "osm-chan-cau",
			observedAt: "2026-12-22",
			sourceType: "field",
			consentSaved: true,
			timeWindow: "08:00-08:15",
			durationMinutes: 0,
			direction: "Bắc -> Nam",
			standPoint: "Trước cửa quán",
			weather: "Nắng nhẹ",
			peopleCount: 90,
		});
		expect(rejectedZero.ok).toBe(false);
		expect(rejectedZero.records).toHaveLength(0);

		const evalWithFootfallOnly = evaluateCandidate({
			siteId: "osm-chan-cau",
			label: "A",
			gisScoreRaw: 70.1,
			priceVnd: 35_000,
			variableCostPerOrderVnd: 15_000,
			openDaysPerMonth: 30,
			maxOrdersPerDay: null,
			rentConfirmedByUser: true,
			confirmedRentVndMonth: 30_000_000,
			surveyed: true,
			trafficPeoplePerWindow: 90,
			trafficDurationMinutes: 15,
		});
		expect(evalWithFootfallOnly.feasibilityStatus).toBe("undetermined");
		expect(evalWithFootfallOnly.breakEvenOrdersPerDay).toBe(50);
	});

	test("B05: mandatory arithmetic table (TAM/SAM/SOM/BE/shortfall/net), capacity 40->60 demand shortfall, and 50% share cap", () => {
		const base = {
			totalTargetCustomers: 10_000,
			serviceableTargetCustomers: 2_000,
			monthlyFrequency: 2,
			avgTicketVnd: 35_000,
			expectedShareRatio: 0.05,
			maxOrdersPerDay: 40,
			openDaysPerMonth: 30,
			fixedCostVnd: 30_000_000,
			fixedCostIncludesRent: true,
			variableCostPerOrderVnd: 15_000,
		};

		const exact = computeMarketAndBreakEven(base);
		expect(exact).toMatchObject({
			status: "ok",
			tamVnd: 700_000_000,
			samVnd: 140_000_000,
			somVnd: 7_000_000,
			demandOrdersPerMonth: 200,
			capacityOrdersPerMonth: 1_200,
			breakEvenOrdersPerMonth: 1_500,
			breakEvenOrdersPerDay: 50,
			demandShortfallOrdersPerMonth: 1_300,
			netMonthlySurplusVnd: -26_000_000,
			commerciallyFeasible: false,
		});

		const cap60 = computeMarketAndBreakEven({
			...base,
			maxOrdersPerDay: 60,
		});
		expect(cap60).toMatchObject({
			status: "ok",
			capacityOrdersPerMonth: 1_800,
			capacityMeetsBreakEven: true,
			demandMeetsBreakEven: false,
			commerciallyFeasible: false,
		});
		if (cap60.status === "ok") {
			expect(cap60.demandWarning).not.toBeNull();
		}

		const share50 = computeMarketAndBreakEven({
			...base,
			expectedShareRatio: 0.5,
			maxOrdersPerDay: 40,
		});
		expect(share50).toMatchObject({
			status: "ok",
			shareLimitedVnd: 70_000_000,
			capacityVnd: 42_000_000,
			somVnd: 42_000_000,
			limitingFactor: "capacity",
		});

		const eval40 = evaluateCandidate({
			siteId: "osm-chan-cau",
			label: "A",
			gisScoreRaw: 70.1,
			priceVnd: 35_000,
			variableCostPerOrderVnd: 15_000,
			openDaysPerMonth: 30,
			maxOrdersPerDay: 40,
			rentConfirmedByUser: true,
			confirmedRentVndMonth: 30_000_000,
			surveyed: true,
		});
		expect(eval40.feasibilityStatus).toBe("deferred_capacity");
		expect(eval40.breakEvenOrdersPerDay).toBe(50);
		expect(eval40.shortfallOrdersPerDay).toBe(10);
	});

	test("B06: A leads GIS but constrained, B lacks verification -> no unconditional rent recommendation, deferAll supported", () => {
		const siteA = evaluateCandidate({
			siteId: "osm-chan-cau",
			label: "A",
			gisScoreRaw: 70.1,
			priceVnd: 35_000,
			variableCostPerOrderVnd: 15_000,
			openDaysPerMonth: 30,
			maxOrdersPerDay: 40,
			rentConfirmedByUser: true,
			confirmedRentVndMonth: 30_000_000,
			surveyed: true,
		});
		const siteB = evaluateCandidate({
			siteId: "osm-mot",
			label: "B",
			gisScoreRaw: 59.9,
			priceVnd: 35_000,
			variableCostPerOrderVnd: 15_000,
			openDaysPerMonth: 30,
			maxOrdersPerDay: null,
			rentConfirmedByUser: false,
			confirmedRentVndMonth: null,
			surveyed: false,
		});

		expect(siteA.axes.gisScreening.scoreRaw).toBe(70.1);
		expect(siteA.feasibilityStatus).toBe("deferred_capacity");
		expect(siteB.axes.gisScreening.scoreRaw).toBe(59.9);
		expect(siteB.feasibilityStatus).toBe("undetermined");

		const panelHtml = renderToStaticMarkup(
			createElement(VerificationPanel, { evaluation: siteA, locale: "vi" }),
		);
		expect(panelHtml).toContain("1. Sàng lọc GIS");
		expect(panelHtml).toContain("2. Chất lượng bằng chứng");
		expect(panelHtml).toContain("3. Khả thi vận hành");
		expect(panelHtml).not.toContain("Thuê ngay");

		const deferredSnapshot = createDecisionSnapshot({
			consent: true,
			researchId: "r-b06",
			scopeKey: "cafe:0.5",
			radiusKm: 0.5,
			datasetVersion: "60f0fde",
			formulaVersion: "hue-site-score.v2",
			weights: { demand: 40, competition: 35, access: 25 },
			deferAll: true,
			candidates: [
				{
					siteId: siteA.siteId,
					label: "Cà phê Chân Cầu",
					gisScoreRaw: siteA.gisScoreRaw,
					feasibilityStatus: siteA.feasibilityStatus,
					recommendation: siteA.statusLabel,
					nextAction: "Đàm phán giảm giá thuê hoặc tăng công suất",
					reasonCodes: ["deferred_capacity"],
					ownerAlias: null,
					todoStatus: "todo",
					shortlistAction: "defer",
					reconsiderCondition: "Giá thuê <= 20 triệu/tháng",
				},
				{
					siteId: siteB.siteId,
					label: "Mọt",
					gisScoreRaw: siteB.gisScoreRaw,
					feasibilityStatus: siteB.feasibilityStatus,
					recommendation: siteB.statusLabel,
					nextAction: "Khảo sát thực địa trước khi đánh giá",
					reasonCodes: ["unverified"],
					ownerAlias: null,
					todoStatus: "todo",
					shortlistAction: "defer",
					reconsiderCondition: "Hoàn thành khảo sát khách & giá thuê",
				},
			],
			newEvidenceNote: null,
			idempotencyKey: "b06-defer-all-accept",
		});

		expect(deferredSnapshot?.deferAll).toBe(true);
		const addon = buildResearchReportAddon({
			locale: "vi",
			afterSnapshot: deferredSnapshot,
			includeFinance: false,
		});
		expect(addon.shortlistSummary.deferAll).toBe(true);
		expect(addon.shortlistSummary.keep).toBe(0);
		expect(addon.shortlistSummary.defer).toBe(2);
	});

	test("B07: evidence added only at B persists with consent=true, reloads cleanly, mutates zero history, and diffs only B", () => {
		const before = createDecisionSnapshot({
			consent: true,
			researchId: "r-b07",
			scopeKey: "cafe:0.5",
			radiusKm: 0.5,
			datasetVersion: "60f0fde",
			formulaVersion: "hue-site-score.v2",
			weights: { demand: 40, competition: 35, access: 25 },
			candidates: [
				{
					siteId: "osm-chan-cau",
					label: "Cà phê Chân Cầu",
					gisScoreRaw: 70.1,
					feasibilityStatus: "priority_survey",
					recommendation: "Ưu tiên khảo sát",
					nextAction: "Đếm lưu lượng",
					reasonCodes: ["gis_lead"],
					ownerAlias: null,
					todoStatus: "todo",
					shortlistAction: "keep",
					missingEvidence: ["price"],
				},
				{
					siteId: "osm-mot",
					label: "Mọt",
					gisScoreRaw: 59.9,
					feasibilityStatus: "priority_survey",
					recommendation: "Khảo sát bổ sung",
					nextAction: "Khảo sát giá đối thủ",
					reasonCodes: ["unverified"],
					ownerAlias: null,
					todoStatus: "todo",
					shortlistAction: "keep",
					missingEvidence: ["traffic", "price"],
				},
			],
			newEvidenceNote: null,
			idempotencyKey: "b07-accept-before",
		});
		const after = createDecisionSnapshot({
			consent: true,
			researchId: "r-b07",
			scopeKey: "cafe:0.5",
			radiusKm: 0.5,
			datasetVersion: "60f0fde",
			formulaVersion: "hue-site-score.v2",
			weights: { demand: 40, competition: 35, access: 25 },
			candidates: [
				{
					siteId: "osm-chan-cau",
					label: "Cà phê Chân Cầu",
					gisScoreRaw: 70.1,
					feasibilityStatus: "priority_survey",
					recommendation: "Ưu tiên khảo sát",
					nextAction: "Đếm lưu lượng",
					reasonCodes: ["gis_lead"],
					ownerAlias: null,
					todoStatus: "todo",
					shortlistAction: "keep",
					missingEvidence: ["price"],
				},
				{
					siteId: "osm-mot",
					label: "Mọt",
					gisScoreRaw: 59.9,
					feasibilityStatus: "priority_survey",
					recommendation: "Khảo sát bổ sung",
					nextAction: "Khảo sát giá đối thủ",
					reasonCodes: ["unverified"],
					ownerAlias: null,
					todoStatus: "todo",
					shortlistAction: "keep",
					missingEvidence: ["price"],
					strengths: ["Đã đếm lưu lượng giờ cao điểm tại B"],
				},
			],
			newEvidenceNote: "Bổ sung đếm lưu lượng tại điểm B",
			idempotencyKey: "b07-accept-after",
		});

		if (!before || !after) throw new Error("Snapshots failed to create");
		expect(Object.isFrozen(before)).toBe(true);
		expect(before.candidates[1]?.missingEvidence).toEqual(["traffic", "price"]);

		const store = createMemoryStorage();
		expect(saveDecisionSnapshotsToStorage(store, [before, after], false)).toBe(
			false,
		);
		expect(store.getSetCalls()).toBe(0);

		expect(saveDecisionSnapshotsToStorage(store, [before, after], true)).toBe(
			true,
		);
		const reloaded = loadDecisionSnapshotsFromStorage(store, true);
		expect(reloaded).toHaveLength(2);

		const reloadedBefore = reloaded[0];
		const reloadedAfter = reloaded[1];
		if (!reloadedBefore || !reloadedAfter) {
			throw new Error("Reloaded snapshots missing");
		}
		const diff = diffDecisionSnapshots(reloadedBefore, reloadedAfter);
		expect(diff.changedSiteIds).toEqual(["osm-mot"]);
		expect(reloadedBefore.candidates[1]?.missingEvidence).toEqual([
			"traffic",
			"price",
		]);
	});

	test("B08: not_opened vs 0 orders distinction, 2 operating periods zero-safe delta/%, 2 periods != trend, weight change rejected", () => {
		const notOpened: OutcomeRecord = {
			outcomeId: "out-not-opened",
			researchId: "r-b08",
			snapshotId: "snap-1",
			siteId: "osm-chan-cau",
			period: "2026-06",
			status: "not_opened",
			actualOrders: 0,
			actualRevenueVnd: 0,
			actualRentVnd: null,
			actualCostVnd: null,
			expectedOrders: 100,
			source: "plan",
			recordedAt: "2026-06-01T00:00:00.000Z",
		};
		const cmpNotOpened = compareOutcomeVsExpected(notOpened);
		expect(cmpNotOpened.mode).toBe("measurement_plan_only");
		expect(cmpNotOpened.zeroOrderRecorded).toBe(false);
		expect(cmpNotOpened.comparisons[0]).toMatchObject({
			metric: "orders",
			actual: null,
			delta: null,
			pctDiff: null,
			note: "not_opened",
		});

		const period1: OutcomeRecord = {
			outcomeId: "out-p1",
			researchId: "r-b08",
			snapshotId: "snap-1",
			siteId: "osm-chan-cau",
			period: "2026-07",
			status: "operating",
			actualOrders: 0,
			actualRevenueVnd: 0,
			actualRentVnd: 15_000_000,
			actualCostVnd: 5_000_000,
			expectedOrders: 0,
			expectedRevenueVnd: 30_000_000,
			expectedRentVnd: 12_000_000,
			expectedCostVnd: 5_000_000,
			source: "POS",
			recordedAt: "2026-07-31T00:00:00.000Z",
		};
		const cmpP1 = compareOutcomeVsExpected(period1);
		expect(cmpP1.mode).toBe("compared");
		expect(cmpP1.zeroOrderRecorded).toBe(true);
		expect(cmpP1.comparisons.find((c) => c.metric === "orders")).toMatchObject({
			delta: 0,
			pctDiff: null,
			note: "zero_denominator",
		});

		const period2: OutcomeRecord = {
			outcomeId: "out-p2",
			researchId: "r-b08",
			snapshotId: "snap-1",
			siteId: "osm-chan-cau",
			period: "2026-08",
			status: "operating",
			actualOrders: 90,
			actualRevenueVnd: 3_150_000,
			actualRentVnd: 12_000_000,
			actualCostVnd: 5_000_000,
			expectedOrders: 100,
			expectedRevenueVnd: 3_500_000,
			expectedRentVnd: 12_000_000,
			expectedCostVnd: 5_000_000,
			source: "POS",
			recordedAt: "2026-08-31T00:00:00.000Z",
		};
		const cmpP2 = compareOutcomeVsExpected(period2);
		expect(cmpP2.comparisons.find((c) => c.metric === "orders")).toMatchObject({
			delta: -10,
			pctDiff: -10,
		});

		const twoPeriodTrend = evaluatePeriodTrend([
			{ period: "2026-07", value: 80 },
			{ period: "2026-08", value: 90 },
		]);
		expect(twoPeriodTrend.status).toBe("two_period_change");
		expect(twoPeriodTrend.isSustainedTrend).toBe(false);

		const weightChangeTrend = evaluatePeriodTrend([
			{ period: "run-1", value: 70.1, isWeightChange: true },
			{ period: "run-2", value: 82.4, isWeightChange: true },
		]);
		expect(weightChangeTrend.status).toBe("not_market_trend");
	});

	test("B09: PDF with includeFinance=false leaks zero finance/private data, preserves VI glyphs & UI parity; includeFinance=true includes finance", async () => {
		const evidenceSummary = buildEvidenceSummary({
			locale: "vi",
			scope: BASE_SCOPE,
			exportedAt: "2026-12-22T17:30:00.000Z",
			sites: [
				{
					siteId: "osm-chan-cau",
					slotLabel: "A",
					name: "Cà phê Chân Cầu",
					competitorPrice: {
						sameIndustryCount: 1,
						thinSample: true,
						osmSnapshotDate: "2026-12-03",
					},
					siteOperations: {
						scoreRaw: 70.1,
						matrixWins: 14,
						matrixValidConfigs: 20,
						matrixTies: 2,
					},
				},
			],
		});
		const siteA = getSiteEvidence(evidenceSummary, "osm-chan-cau");
		const uiSummary = buildExecutiveSummary({
			locale: "vi",
			siteEvidence: siteA,
			exportedAt: "2026-12-22T17:30:00.000Z",
		});
		const uiCardHtml = renderToStaticMarkup(
			createElement(ExecutiveSummaryCard, {
				locale: "vi",
				siteEvidence: siteA,
				exportedAt: "2026-12-22T17:30:00.000Z",
			}),
		);
		expect(uiCardHtml).toContain(uiSummary.primaryAction);
		expect(uiCardHtml).toContain(uiSummary.nextStep.label);

		const sharedConclusion = "Ưu tiên khảo sát thực địa tại Cà phê Chân Cầu";
		const addonNoFinance = buildResearchReportAddon({
			locale: "vi",
			includeFinance: false,
			evidenceSummary,
			sixQuestions: {
				"Khảo sát đâu trước?": `${sharedConclusion} — liên hệ private@example.com hoặc 0912345678, GPS`,
			},
			financeSummary: {
				monthlyRentVnd: 18_500_000,
				fixedCostVnd: 30_000_000,
				variableCostPerOrderVnd: 15_000,
				breakEvenOrdersPerDay: 50,
			},
		});
		expect(addonNoFinance.financeIncluded).toBe(false);
		expect(addonNoFinance.financeSummary).toBeNull();
		expect(JSON.stringify(addonNoFinance)).not.toContain("private@example.com");
		expect(JSON.stringify(addonNoFinance)).not.toContain("0912345678");
		expect(JSON.stringify(addonNoFinance)).not.toContain("GPS");

		const pdfNoFinance = await buildReportPdf(
			makePdfSnapshot({
				includeFinance: false,
				researchAddon: addonNoFinance,
			}),
			pdfFonts,
		);
		expect(new TextDecoder().decode(pdfNoFinance.slice(0, 5))).toBe("%PDF-");
		const docNoFinance = await PDFDocument.load(pdfNoFinance);
		expect(docNoFinance.getPageCount()).toBeGreaterThanOrEqual(2);

		if (pdftotext) {
			const text = extractPdfText(pdfNoFinance);
			expect(text).toContain("Cà phê Chân Cầu");
			expect(text).toContain("Thừa Thiên Huế");
			expect(text).toContain(sharedConclusion);
			expect(text).not.toContain("private@example.com");
			expect(text).not.toContain("0912345678");
			expect(text).not.toContain("18.500.000");
			expect(text).not.toContain("30.000.000");
			expect(text).not.toContain("6. Tóm tắt tài chính");
		}

		const addonWithFinance = buildResearchReportAddon({
			locale: "vi",
			includeFinance: true,
			evidenceSummary,
			sixQuestions: {
				"Khảo sát đâu trước?": sharedConclusion,
			},
			financeSummary: {
				monthlyRentVnd: 18_500_000,
				fixedCostVnd: 30_000_000,
				variableCostPerOrderVnd: 15_000,
				breakEvenOrdersPerDay: 50,
			},
		});
		expect(addonWithFinance.financeIncluded).toBe(true);
		expect(addonWithFinance.financeSummary?.monthlyRentVnd).toBe(18_500_000);

		const pdfWithFinance = await buildReportPdf(
			makePdfSnapshot({
				includeFinance: true,
				researchAddon: addonWithFinance,
			}),
			pdfFonts,
		);
		expect(new TextDecoder().decode(pdfWithFinance.slice(0, 5))).toBe("%PDF-");
		const docWithFinance = await PDFDocument.load(pdfWithFinance);
		expect(docWithFinance.getPageCount()).toBeGreaterThanOrEqual(2);

		if (pdftotext) {
			const text = extractPdfText(pdfWithFinance);
			expect(text).toContain("6. Tóm tắt tài chính");
			expect(text).toContain("18.500.000 ₫");
			expect(text).toContain("30.000.000 ₫");
		}
	});
});
