import { expect, test } from "bun:test";
import { demoCatalog } from "../../src/db/seed-data";
import {
	buildFixedReferenceCohort,
	buildResearchGapExport,
	type CriterionDefinition,
	calculateContextualRanking,
	calculateDemandAssessment,
	calculateMarketEntryScore,
	validateDecisionEvidenceAlignment,
	calculateRetailScore,
	calculateSectorScore,
	calculateSensitivityGrid,
	criteria,
	type Evidence,
	normalizeCustomerEvidence,
	researchGapExportToCsv,
	type SurveyDemandAggregate,
	sectorScenarios,
	summarizeSensitivityGrid,
	twoWayShare,
	validateCustomerEvidence,
} from "../../src/features/decision/model";
import {
	emptyEvidenceDraft,
	scenarioSurveyEvidence,
} from "../../src/features/decision/scenario-evidence";
import {
	buildDecisionScenarioExport,
	decisionScenarioToCsv,
} from "../../src/features/decision/scenario-export";
import type { PublishedSurveyStudy } from "../../src/features/decision/survey-evidence-repository";
import { getProfile } from "../../src/features/geography/domain";
import { canUseDecisionCatalog } from "../../src/features/geography/catalog";
import { loadLocalBundleCatalog } from "../../src/features/geography/local-bundle";

const profiles = demoCatalog.geographies.slice(1, 3).map((geo, index) => {
	const profile = getProfile(demoCatalog, geo.id);
	if (!profile) throw new Error("Expected demo profile");
	return {
		...profile,
		observations: criteria.map((criterion, criterionIndex) => ({
			...profile.observations[0],
			indicator: criterion.code,
			label: criterion.label,
			unit: criterion.unit,
			value: (index + 1) * (criterionIndex + 1) * 10,
			quality: "verified" as const,
			scoreEligible: true,
		})),
	};
});
const evidence: Evidence = {
	status: "verified",
	sector: "retail",
	segment: "Retail customers",
	geographyIds: profiles.map(({ id }) => id),
	sampleSize: 100,
	method: "Survey",
	period: "2025",
	source: "Published research",
	sourceUrl: "https://example.test/research",
};

test("allows the published local demo catalog to power decision screening", () => {
	const catalog = loadLocalBundleCatalog(undefined, true, "province");

	expect(catalog.mode).toBe("demo");
	expect(catalog.publicationStatus).toBe("published");
	expect(canUseDecisionCatalog(catalog)).toBe(true);
	expect(
		canUseDecisionCatalog({
			...catalog,
			mode: "unavailable",
			publicationStatus: "unavailable",
		}),
	).toBe(false);
});

test("refuses scoring when evidence, eligibility, values or weights are missing", () => {
	const none = calculateRetailScore(profiles, [60, 40], {
		status: "unavailable",
	});
	expect(none.ok).toBe(false);
	if (!none.ok)
		expect(none.reasons.map((reason) => reason.code)).toContain(
			"retail.reasonEvidence",
		);
	const unapproved = profiles.map((profile) => ({
		...profile,
		observations: profile.observations.map((o) => ({
			...o,
			scoreEligible: false,
		})),
	}));
	expect(calculateRetailScore(unapproved, [60, 40], evidence).ok).toBe(false);
	const unapprovedReasons = calculateRetailScore(
		unapproved,
		[60, 40],
		evidence,
	);
	if (!unapprovedReasons.ok) {
		const eligibility = unapprovedReasons.reasons.find(
			(reason) => reason.code === "retail.reasonNotEligible",
		);
		expect(
			eligibility && "criterion" in eligibility ? eligibility.criterion : null,
		).toBe("retail.criterionRetail");
	}
	expect(calculateRetailScore(profiles, [50, 40], evidence).ok).toBe(false);
	const missing = [{ ...profiles[0], observations: [] }, profiles[1]];
	expect(calculateRetailScore(missing, [60, 40], evidence).ok).toBe(false);
});

test("calculates weighted contributions for approved comparable data and complete evidence", () => {
	const result = calculateRetailScore(profiles, [60, 40], evidence);
	expect(result.ok).toBe(true);
	if (result.ok) {
		expect(result.results[0].score).toBe(0);
		expect(result.results[1].score).toBe(100);
		expect(result.results[1].parts.map((part) => part.contribution)).toEqual([
			60, 40,
		]);
	}
	const mixed = [
		profiles[0],
		{
			...profiles[1],
			observations: profiles[1].observations.map((o) => ({
				...o,
				datasetVersion: "other",
			})),
		},
	];
	expect(calculateRetailScore(mixed, [60, 40], evidence).ok).toBe(false);
});

test("supports multi-sector scenarios while preserving strict evidence and eligibility checks", () => {
	expect(Object.keys(sectorScenarios)).toEqual([
		"retail",
		"manufacturing",
		"logistics",
		"enterprise",
		"data_center",
		"semiconductor",
		"agritech_coldchain",
	]);
	const mfgCriteria = sectorScenarios.manufacturing.criteria;
	const mfgProfiles = demoCatalog.geographies.slice(1, 3).map((geo, index) => {
		const profile = getProfile(demoCatalog, geo.id);
		if (!profile) throw new Error("Expected demo profile");
		return {
			...profile,
			observations: mfgCriteria.map((criterion, criterionIndex) => ({
				...profile.observations[0],
				indicator: criterion.code,
				label: criterion.label,
				unit: criterion.unit,
				value: (index + 1) * (criterionIndex + 1) * 10,
				quality: "verified" as const,
				scoreEligible: true,
			})),
		};
	});

	const ok = calculateSectorScore(
		mfgCriteria,
		mfgProfiles,
		[25, 25, 25, 25],
		{ ...evidence, sector: "manufacturing" },
		{
			...sectorScenarios.manufacturing.evidencePolicy,
			sector: "manufacturing",
		},
	);
	expect(ok.ok).toBe(true);
	if (ok.ok) {
		expect(ok.results[0].score).toBe(0);
		expect(ok.results[1].score).toBe(100);
	}

	const ineligible = mfgProfiles.map((profile) => ({
		...profile,
		observations: profile.observations.map((o) => ({
			...o,
			scoreEligible: false,
		})),
	}));
	expect(
		calculateSectorScore(
			mfgCriteria,
			ineligible,
			[25, 25, 25, 25],
			{ ...evidence, sector: "manufacturing" },
			{
				...sectorScenarios.manufacturing.evidencePolicy,
				sector: "manufacturing",
			},
		).ok,
	).toBe(false);

	// Exploratory contextual ranking (What-if) works on comparable ineligible indicators while explicitly listing them
	const whatIf = calculateContextualRanking(
		mfgCriteria,
		ineligible,
		[25, 25, 25, 25],
	);
	expect(whatIf.ok).toBe(true);
	if (whatIf.ok) {
		expect(whatIf.exploratory).toBe(true);
		expect(whatIf.ineligibleIndicators).toHaveLength(4);
		expect(whatIf.results[0].score).toBe(100);
		expect(whatIf.results[1].score).toBe(0);
	}

	// Provenance validation rejects unsafe source URLs
	const ids = mfgProfiles.map((p) => p.id);
	expect(
		validateCustomerEvidence(
			{ ...evidence, sourceUrl: "javascript:alert(1)" },
			ids,
		).checks.sourceUrlValid,
	).toBe(false);
	expect(
		validateCustomerEvidence(
			{ ...evidence, sourceUrl: "https://nso.gov.vn/study" },
			ids,
		).ok,
	).toBe(true);
});

test("supports higher and lower polarity and matches exact DOCX numeric benchmark A=68.35 / B=69.05 (ECOM-11)", () => {
	const weightedCriteria: CriterionDefinition[] = [
		{
			code: "DEMAND",
			label: "Demand index",
			labelKey: "retail.criterionRetail",
			unit: "index",
			polarity: "higher",
		},
		{
			code: "INCOME",
			label: "Income index",
			labelKey: "retail.criterionGrdpPc",
			unit: "index",
			polarity: "higher",
		},
		{
			code: "WORKFORCE",
			label: "Workforce index",
			labelKey: "retail.criterionLabour",
			unit: "index",
			polarity: "higher",
		},
		{
			code: "COST",
			label: "Operating cost index",
			labelKey: "retail.criterionFdi",
			unit: "index",
			polarity: "lower",
		},
	];
	const baseProfile = getProfile(demoCatalog, demoCatalog.geographies[1].id);
	if (!baseProfile) throw new Error("Expected demo profile");
	const makeProvince = (id: string, name: string, values: number[]) => ({
		...baseProfile,
		id,
		displayName: name,
		level: "province" as const,
		observations: weightedCriteria.map((criterion, index) => ({
			...baseProfile.observations[0],
			geoId: id,
			indicator: criterion.code,
			label: criterion.label,
			unit: criterion.unit,
			value: values[index],
			quality: "verified" as const,
			scoreEligible: true,
		})),
	});
	// Province C sets exact [0, 100] normalization anchor bounds alongside A and B
	const provinceA = makeProvince("prov-a", "Province A", [80, 75, 60, 47]);
	const provinceB = makeProvince("prov-b", "Province B", [60, 85, 70, 38.5]);
	const provinceAnchorMin = makeProvince("prov-c", "Anchor", [0, 0, 0, 100]);
	const provinceAnchorMax = makeProvince(
		"prov-d",
		"Anchor Max",
		[100, 100, 100, 0],
	);

	// Verify lower-is-better directly on a 2-province pair
	const costOnly = calculateSectorScore(
		[weightedCriteria[3]],
		[provinceA, provinceB],
		[100],
		{ ...evidence, geographyIds: ["prov-a", "prov-b"] },
		{ minimumSampleSize: 100 },
	);
	expect(costOnly.ok).toBe(true);
	if (costOnly.ok) {
		// Lower cost (38.5) gets 100; higher cost (47) gets 0
		expect(costOnly.results[0].score).toBe(0);
		expect(costOnly.results[1].score).toBe(100);
	}

	// Verify exact DOCX numeric calculation (A=68.35, B=69.05) with fixed [0,100] peer normalization
	const withMinA = calculateSectorScore(
		weightedCriteria,
		[provinceA, provinceAnchorMin, provinceAnchorMax],
		[30, 25, 25, 20],
		{ ...evidence, geographyIds: ["prov-a", "prov-c", "prov-d"] },
		{ minimumSampleSize: 100 },
	);
	const withMinB = calculateSectorScore(
		weightedCriteria,
		[provinceB, provinceAnchorMin, provinceAnchorMax],
		[30, 25, 25, 20],
		{ ...evidence, geographyIds: ["prov-b", "prov-c", "prov-d"] },
		{ minimumSampleSize: 100 },
	);
	expect(withMinA.ok).toBe(true);
	expect(withMinB.ok).toBe(true);
	if (withMinA.ok && withMinB.ok) {
		expect(Number(withMinA.results[0].score.toFixed(2))).toBe(68.35);
		expect(Number(withMinB.results[0].score.toFixed(2))).toBe(69.05);
	}
});

test("exports decision scenario as provenance-rich JSON and formula-safe CSV (ECOM-11 / ECOM-14)", () => {
	const official = calculateRetailScore(profiles, [60, 40], evidence);
	const exported = buildDecisionScenarioExport({
		sector: "retail",
		sectorLabel: "Retail",
		criteria,
		weights: [60, 40],
		profiles,
		targetSegment: "=1+1 Urban shoppers",
		hypotheses: "@SUM(1,2) Omnichannel hypothesis",
		evidence,
		officialResult: official,
		exportedAt: new Date("2026-11-23T00:00:00.000Z"),
	});
	expect(exported.assessment.officialStatus).toBe("computed");
	expect(exported.observedFacts.provinces).toHaveLength(2);
	const csv = decisionScenarioToCsv(exported);
	expect(csv.startsWith("\uFEFF")).toBe(true);
	expect(csv).toContain("'=1+1 Urban shoppers");
	expect(csv).toContain("'@SUM(1,2) Omnichannel hypothesis");
	expect(csv).toContain("RETAIL_TOTAL");
});

test("computes two-way proportional share only for finite strictly positive values", () => {
	expect(twoWayShare(100, 300)).toEqual([25, 75]);
	expect(twoWayShare(1, 2)).toEqual([33, 67]);
	expect(twoWayShare(-2, 8)).toBeNull();
	expect(twoWayShare(0, 5)).toBeNull();
	expect(twoWayShare(Number.NaN, 1)).toBeNull();
	expect(twoWayShare(Number.POSITIVE_INFINITY, 1)).toBeNull();
});

test("requires a reviewed source and non-trivial integer sample for verified evidence", () => {
	const ids = profiles.map((profile) => profile.id);
	const base = {
		status: "verified" as const,
		sector: "retail" as const,
		segment: "Retail customers",
		geographyIds: ids,
		sampleSize: 120,
		method: "Stratified survey",
		period: "2025",
		source: "Published research",
		sourceUrl: "https://example.test/research",
	};
	const valid = validateCustomerEvidence(base, ids, {
		sector: "retail",
		segment: "Retail customers",
	});
	expect(valid.ok).toBe(true);
	expect(valid.metadataValid).toBe(true);
	expect(valid.officialEligible).toBe(true);
	expect(
		validateCustomerEvidence({ ...base, sourceUrl: undefined }, ids).checks
			.sourceUrlValid,
	).toBe(false);
	expect(
		validateCustomerEvidence({ ...base, sampleSize: 1 }, ids).checks.sampleSize,
	).toBe(false);
	expect(
		validateCustomerEvidence({ ...base, sampleSize: 12.5 }, ids).checks
			.sampleSize,
	).toBe(false);
});

test("keeps self-reported and synthetic evidence simulation-only", () => {
	const ids = profiles.map((profile) => profile.id);
	const shared = {
		sector: "retail" as const,
		segment: "Retail customers",
		geographyIds: ids,
		sampleSize: 120,
		method: "Survey",
		period: "2025",
		source: "Investor submission",
		sourceUrl: "https://example.test/submission",
	};
	for (const status of ["self_reported", "synthetic"] as const) {
		const result = validateCustomerEvidence({ ...shared, status }, ids);
		expect(result.metadataValid).toBe(true);
		expect(result.officialEligible).toBe(false);
		expect(result.simulationEligible).toBe(true);
		expect(result.ok).toBe(false);
	}
	expect(
		validateCustomerEvidence({ ...shared, status: "verified" }, ids, {
			sector: "manufacturing",
		}).checks.sector,
	).toBe(false);
});

test("enforces the active sector sample-size policy during official scoring", () => {
	const belowRetailThreshold = { ...evidence, sampleSize: 99 };
	const retailResult = calculateSectorScore(
		criteria,
		profiles,
		[60, 40],
		belowRetailThreshold,
		{ ...sectorScenarios.retail.evidencePolicy, sector: "retail" },
	);
	expect(retailResult.ok).toBe(false);

	const manufacturingCriteria = sectorScenarios.manufacturing.criteria;
	const manufacturingProfiles = profiles.map((profile, index) => ({
		...profile,
		observations: manufacturingCriteria.map((criterion, criterionIndex) => ({
			...profile.observations[0],
			indicator: criterion.code,
			label: criterion.label,
			unit: criterion.unit,
			value: (index + 1) * (criterionIndex + 1) * 10,
			quality: "verified" as const,
			scoreEligible: true,
		})),
	}));
	const manufacturingResult = calculateSectorScore(
		manufacturingCriteria,
		manufacturingProfiles,
		[25, 25, 25, 25],
		{ ...evidence, sector: "manufacturing", sampleSize: 50 },
		{
			...sectorScenarios.manufacturing.evidencePolicy,
			sector: "manufacturing",
		},
	);
	expect(manufacturingResult.ok).toBe(true);
});

test("normalizes legacy available evidence as self-reported", () => {
	const normalized = normalizeCustomerEvidence({
		...evidence,
		status: "available",
	});
	expect(normalized.status).toBe("self_reported");
	const exported = buildDecisionScenarioExport({
		sector: "retail",
		sectorLabel: "Retail",
		criteria,
		weights: [60, 40],
		profiles,
		evidence: { ...evidence, status: "available" },
		officialResult: { ok: false, reasons: [] },
		marketEntryResult: {
			status: "insufficient_evidence",
			refusalReasons: ["demand evidence unavailable"],
		},
	});
	expect(exported.customerEvidence.status).toBe("self_reported");
	expect(
		calculateRetailScore(profiles, [60, 40], {
			...evidence,
			status: "available",
		}).ok,
	).toBe(false);
});

const demandAggregates: SurveyDemandAggregate[] = [
	{
		indicatorCode: "unmet_needs_rate",
		studyId: "study-1",
		questionId: "question-1",
		questionCode: "UNMET_NEEDS_RATE",
		sector: "retail",
		segment: "Urban households",
		geoId: profiles[0].id,
		periodStart: "2025-01-01",
		periodEnd: "2025-12-31",
		definition: "Share of households reporting unmet retail needs",
		method: "Stratified survey",
		studySampleSize: 1200,
		aggregateSampleSize: 600,
		source: "Published research",
		sourceUrl: "https://example.test/research",
		evidenceStatus: "verified",
		value: 20,
		unit: "%",
	},
	{
		indicatorCode: "unmet_needs_rate",
		studyId: "study-1",
		questionId: "question-1",
		questionCode: "UNMET_NEEDS_RATE",
		sector: "retail",
		segment: "Urban households",
		geoId: profiles[1].id,
		periodStart: "2025-01-01",
		periodEnd: "2025-12-31",
		definition: "Share of households reporting unmet retail needs",
		method: "Stratified survey",
		studySampleSize: 1200,
		aggregateSampleSize: 600,
		source: "Published research",
		sourceUrl: "https://example.test/research",
		evidenceStatus: "verified",
		value: 80,
		unit: "%",
	},
];

test("normalizes demand against a fixed reference cohort, not selected provinces", () => {
	const reference = buildFixedReferenceCohort(demandAggregates);
	expect(reference.status).toBe("ready");
	if (reference.status !== "ready") return;
	expect(reference.minimum).toBe(20);
	expect(reference.maximum).toBe(80);
	const assessment = calculateDemandAssessment(
		[demandAggregates[0]],
		reference,
		{ weight: 30, selectedGeoIds: [profiles[0].id] },
	);
	expect(assessment.status).toBe("ready");
	if (assessment.status !== "ready") return;
	expect(assessment.parts[0].rawValue).toBe(20);
	expect(assessment.parts[0].normalizedValue).toBe(0);
	expect(assessment.parts[0].contribution).toBe(0);
	expect(assessment.parts[0].formula).toContain("fixed reference");
});

test("changing selected provinces cannot silently switch to another survey", () => {
	const [first, second] = demandAggregates;
	function study(
		id: string,
		rows: SurveyDemandAggregate[],
	): PublishedSurveyStudy {
		return {
			studyId: id,
			code: id,
			sector: first.sector,
			title: { vi: id, en: id },
			segment: first.segment,
			method: first.method,
			sampleSize: first.studySampleSize,
			periodStart: first.periodStart,
			periodEnd: first.periodEnd,
			periodLabel: "2025",
			sourceName: first.source,
			sourceUrl: first.sourceUrl,
			isDemo: false,
			verifiedAt: "2026-01-01T00:00:00Z",
			coveredGeoIds: rows.map((row) => row.geoId),
			questions: [],
			aggregates: rows.map((row) => ({
				aggregateId: row.geoId,
				questionId: row.questionId,
				questionCode: row.questionCode,
				geoId: row.geoId,
				sampleSize: row.aggregateSampleSize,
				optionLabel: row.definition,
				valuePercent: row.value,
				valueNumeric: null,
				unit: row.unit,
				qualityStatus: "verified",
				indicatorCode: row.indicatorCode,
				definition: row.definition,
			})),
		};
	}
	const studies = [
		study("current-study", [first, { ...second, geoId: "third-province" }]),
		study("earlier-study", demandAggregates),
	];
	const assess = (selected: string[]) =>
		scenarioSurveyEvidence(
			studies,
			emptyEvidenceDraft,
			selected,
			"retail",
			first.segment,
		).demandAssessment;
	const current = assess([first.geoId, "third-province"]);
	const outside = assess([first.geoId, second.geoId]);
	expect(current.status).toBe("ready");
	expect(outside.status).toBe("insufficient_evidence");
	expect(outside.reference).toEqual(current.reference);
});

test("rejects incompatible or unverified demand evidence without assigning zero", () => {
	const reference = buildFixedReferenceCohort(demandAggregates);
	if (reference.status !== "ready")
		throw new Error("Expected reference cohort");
	const rejected = calculateDemandAssessment(
		[
			{
				...demandAggregates[0],
				evidenceStatus: "synthetic",
				sector: "manufacturing",
			},
		],
		reference,
		{
			weight: 30,
			selectedGeoIds: [profiles[0].id],
			sector: "retail",
			segment: "Urban households",
		},
	);
	expect(rejected.status).toBe("insufficient_evidence");
	if (rejected.status === "insufficient_evidence") {
		expect(rejected.reasons.length).toBeGreaterThan(0);
		expect(rejected.parts).toHaveLength(0);
	}
});

test("combines macro and demand scores without reallocating weights", () => {
	const reference = buildFixedReferenceCohort(demandAggregates);
	if (reference.status !== "ready")
		throw new Error("Expected reference cohort");
	const demand = calculateDemandAssessment(demandAggregates, reference, {
		weight: 30,
		selectedGeoIds: [profiles[0].id, profiles[1].id],
	});
	const macro = calculateRetailScore(profiles, [60, 40], evidence);
	const result = calculateMarketEntryScore(macro, demand, {
		macroWeight: 70,
		demandWeight: 30,
	});
	expect(result.status).toBe("official");
	expect(result.results[0].score).toBe(0);
	expect(result.results[1].score).toBe(100);

	const insufficient = calculateMarketEntryScore(macro, null, {
		macroWeight: 70,
		demandWeight: 30,
	});
	expect(insufficient.status).toBe("insufficient_evidence");
	expect(insufficient.results).toHaveLength(0);
});

test("refuses incompatible demand rows, implausible values, low samples and duplicate provinces", () => {
	const reference = buildFixedReferenceCohort(demandAggregates);
	const first = demandAggregates[0];
	for (const invalid of [
		{ value: 140 },
		{ value: null },
		{ value: 99 },
		{ periodStart: "2024-01-01" },
		{ periodEnd: "2025-02-31" },
		{ questionId: "different-question" },
		{ studyId: "different-study" },
		{ studySampleSize: 99 },
		{ aggregateSampleSize: 1 },
		{ method: "different-method" },
		{ definition: "different-definition" },
		{ sourceUrl: "https://example.test/another-study" },
		{ unit: "count" },
	]) {
		expect(
			calculateDemandAssessment([{ ...first, ...invalid }], reference, {
				weight: 30,
				selectedGeoIds: [first.geoId],
			}).status,
		).toBe("insufficient_evidence");
	}
	expect(
		buildFixedReferenceCohort([first, { ...first, value: 80 }]).status,
	).toBe("insufficient_evidence");
	expect(
		calculateDemandAssessment(demandAggregates, reference, {
			weight: 30,
			selectedGeoIds: [],
		}).status,
	).toBe("insufficient_evidence");
});

test("uses explicit simulation for synthetic demand and keeps its result out of official exports", () => {
	const synthetic = demandAggregates.map((row) => ({
		...row,
		evidenceStatus: "synthetic" as const,
	}));
	expect(buildFixedReferenceCohort(synthetic).status).toBe(
		"insufficient_evidence",
	);
	const reference = buildFixedReferenceCohort(synthetic, { simulation: true });
	const demand = calculateDemandAssessment(synthetic, reference, {
		weight: 30,
		selectedGeoIds: synthetic.map((row) => row.geoId),
		simulation: true,
	});
	expect(demand.status).toBe("ready");
	const macro = calculateRetailScore(profiles, [60, 40], evidence);
	const screening = calculateMarketEntryScore(macro, demand, {
		macroWeight: 70,
		demandWeight: 30,
		allowMacroScreening: true,
	});
	expect(screening.status).toBe("macro_screening");
	const report = buildDecisionScenarioExport({
		sector: "retail",
		sectorLabel: "Retail",
		criteria,
		weights: [60, 40],
		profiles,
		evidence: { ...evidence, isDemo: true },
		officialResult: macro,
		marketEntryResult: screening,
		demandAssessment: demand,
	});
	expect(report.customerEvidence.status).toBe("synthetic");
	expect(report.assessment.officialScores).toEqual([]);
	expect(report.assessment.macroScreeningScores).toHaveLength(2);
});

test("scans all sector criteria with valid proportional weights", () => {
	const codes = ["market", "access", "labour", "demand"];
	const grid = calculateSensitivityGrid(
		[
			{
				id: "a",
				name: "Alpha",
				parts: codes.map((code, index) => ({
					code,
					score: index < 2 ? 80 : 10,
				})),
			},
			{
				id: "b",
				name: "Beta",
				parts: codes.map((code, index) => ({
					code,
					score: index < 2 ? 20 : 90,
				})),
			},
		],
		codes,
		5,
		[40, 30, 20, 10],
	);
	expect(grid.steps).toBe(84);
	expect(
		new Set(grid.scenarios.map((scenario) => scenario.variedCriterion)),
	).toEqual(new Set(codes));
	for (const scenario of grid.scenarios) {
		expect(
			Object.values(scenario.weightByCriterion).reduce(
				(sum, weight) => sum + weight,
				0,
			),
		).toBeCloseTo(100);
	}
	expect(
		grid.scenarios.find(
			(scenario) =>
				scenario.variedCriterion === "demand" &&
				scenario.weightByCriterion.demand === 100,
		)?.ranking[0].id,
	).toBe("b");
});

test("scans weight grids and reports ranking stability and reversal thresholds", () => {
	const result = calculateSensitivityGrid(
		[
			{
				id: "a",
				name: "A",
				parts: [
					{ code: "market", score: 85 },
					{ code: "access", score: 60 },
				],
			},
			{
				id: "b",
				name: "B",
				parts: [
					{ code: "market", score: 65 },
					{ code: "access", score: 90 },
				],
			},
		],
		["market", "access"],
		5,
	);
	expect(result.steps).toBe(21);
	expect(result.scenarios).toHaveLength(21);
	expect(result.scenarios[0].ranking[0].id).toBe("b");
	expect(result.scenarios.at(-1)?.ranking[0].id).toBe("a");
	expect(result.winnerCounts.a).toBeGreaterThan(0);
	expect(result.winnerCounts.b).toBeGreaterThan(0);
	expect(
		result.reversalThresholds["a>b"] ?? result.reversalThresholds["b>a"],
	).toBeDefined();
	expect(result.stability.a).toBeGreaterThan(0);
});

test("handles invalid sensitivity steps and deterministic ties", () => {
	const invalid = calculateSensitivityGrid([], ["market", "access"], 7);
	expect(invalid.steps).toBe(0);
	expect(invalid.scenarios).toHaveLength(0);

	const tied = calculateSensitivityGrid(
		[
			{
				id: "b",
				name: "B",
				parts: [
					{ code: "market", score: 50 },
					{ code: "access", score: 50 },
				],
			},
			{
				id: "a",
				name: "A",
				parts: [
					{ code: "market", score: 50 },
					{ code: "access", score: 50 },
				],
			},
		],
		["market", "access"],
		50,
	);
	expect(tied.scenarios[0]?.ranking[0]?.id).toBe("a");
	expect(tied.winnerCounts.a).toBe(3);
	expect(tied.winnerCounts.b ?? 0).toBe(0);
});

test("summarizes sensitivity scenarios with winner labels and reversal explanations", () => {
	const grid = calculateSensitivityGrid(
		[
			{
				id: "a",
				name: "Alpha",
				parts: [
					{ code: "market", score: 90 },
					{ code: "access", score: 40 },
				],
			},
			{
				id: "b",
				name: "Beta",
				parts: [
					{ code: "market", score: 50 },
					{ code: "access", score: 80 },
				],
			},
		],
		["market", "access"],
		10,
	);
	const summary = summarizeSensitivityGrid(grid);
	expect(summary.scenarios).toHaveLength(11);
	expect(summary.scenarios[0]?.winnerName).toBe("Beta");
	expect(summary.scenarios.at(-1)?.winnerName).toBe("Alpha");
	expect(summary.reversals[0]?.fromName).toBe("Beta");
	expect(summary.reversals[0]?.toName).toBe("Alpha");
	expect(summary.reversals[0]?.atWeight).toBeGreaterThan(0);
});

test("exports research gaps with snapshot metadata and explicit evidence states", () => {
	const payload = buildResearchGapExport({
		sector: "retail",
		sectorLabel: "Retail",
		gaps: [
			{
				geoId: "geo-1",
				geoName: "Alpha",
				indicatorCode: "UNMET_NEEDS_RATE",
				indicatorLabel: "Unmet needs rate",
				status: "unavailable",
				reason: "No published survey aggregate",
			},
		],
		snapshot: { datasetVersion: "demo-v1", geographyVersion: "geo-v2" },
		exportedAt: new Date("2026-11-28T00:00:00.000Z"),
	});
	expect(payload.advisoryOnly).toBe(true);
	expect(payload.snapshot.datasetVersion).toBe("demo-v1");
	expect(payload.gaps[0]?.status).toBe("unavailable");
	expect(researchGapExportToCsv(payload)).toContain(
		"No published survey aggregate",
	);
});

test("acceptance contract requires one aligned survey cohort and same-period macro evidence", () => {
	const aligned = validateDecisionEvidenceAlignment({
		selectedGeoIds: ["geo-a", "geo-b"],
		demand: {
			status: "ready",
			studyId: "study-1",
			questionId: "question-1",
			segment: "Urban households",
			method: "Stratified survey",
			periodStart: "2025-01-01",
			periodEnd: "2025-12-31",
			coveredGeoIds: ["geo-a", "geo-b"],
		},
		macro: { period: "2025", allScoreEligible: true },
	});
	expect(aligned.status).toBe("ready");

	const rejected = validateDecisionEvidenceAlignment({
		selectedGeoIds: ["geo-a", "geo-b", "geo-c"],
		demand: { ...aligned.demand, coveredGeoIds: ["geo-a", "geo-b"] },
		macro: { period: "2024", approvedPeriod: "2025", allScoreEligible: false },
	});
	expect(rejected.status).toBe("insufficient_evidence");
	if (rejected.status === "insufficient_evidence") {
		expect(rejected.reasons).toContain(
			"survey aggregate coverage does not match selected provinces",
		);
		expect(rejected.reasons).toContain(
			"macro indicators are not from the approved period",
		);
		expect(rejected.reasons).toContain(
			"one or more macro indicators are not score eligible",
		);
	}
});
