import { expect, test } from "bun:test";
import { buildExecutiveBriefMarkdown } from "../../src/features/decision/executive-brief";
import {
	buildUnifiedMarketEntryDossier,
	formatMarketEntryDossierMarkdown,
} from "../../src/features/decision/market-entry-dossier";
import {
	calculateContextualRanking,
	criteria,
} from "../../src/features/decision/model";
import {
	assessScenario,
	type EvidenceDraft,
	emptyEvidenceDraft,
} from "../../src/features/decision/scenario-evidence";
import {
	buildDecisionScenarioExport,
	decisionScenarioToCsv,
} from "../../src/features/decision/scenario-export";
import type {
	PublishedSurveyRead,
	PublishedSurveyStudy,
} from "../../src/features/decision/survey-evidence-repository";
import type { Profile } from "../../src/features/geography/types";

const SOURCE = {
	id: "source-official-statistics",
	publisher: "Cục Thống kê",
	title: "Official retail statistics",
	url: "https://example.test/official-retail",
	citation: "Official retail statistics 2025",
	license: "CC-BY-4.0",
	access: "public",
	status: "verified",
	updatedAt: "2026-01-01T00:00:00.000Z",
};

function pureProfile(
	id: string,
	code: string,
	displayName: string,
	values: Record<string, number>,
): Profile {
	return {
		id,
		code,
		name: displayName,
		displayName,
		normalizedName: displayName.toLowerCase(),
		level: "province",
		parentId: null,
		parentName: null,
		geographyVersion: "geo-2025",
		longitude: 105.5,
		latitude: 21,
		geometryStatus: "boundary_verified",
		observations: criteria.map((criterion, index) => ({
			id: `${id}-${criterion.code}`,
			geoId: id,
			indicator: criterion.code,
			label: criterion.label,
			definition: `Published definition for ${criterion.code}`,
			value: values[criterion.code] ?? (index + 1) * 10,
			unit: criterion.unit,
			period: "2025",
			periodStart: "2025-01-01",
			periodEnd: "2025-12-31",
			scope: "province",
			quality: "verified" as const,
			scoreEligible: true,
			missingReason: null,
			method: "Official statistics",
			limitations: "None",
			datasetVersion: "retail-2025-v1",
			source: SOURCE,
		})),
	};
}

const alpha = pureProfile("geo-alpha", "01", "Alpha", {
	RETAIL_TOTAL: 120,
	LABOR_FORCE: 800,
});
const beta = pureProfile("geo-beta", "79", "Beta", {
	RETAIL_TOTAL: 240,
	LABOR_FORCE: 1600,
});
const scoreProfiles = [alpha, beta];
const weights = [60, 40];

function study(
	overrides: Partial<PublishedSurveyStudy> = {},
): PublishedSurveyStudy {
	return {
		studyId: "10000000-0000-4000-8000-000000000001",
		code: "STUDY-ELIGIBLE",
		sector: "retail",
		title: { vi: "Khảo sát nhu cầu", en: "Customer needs survey" },
		segment: "Urban households",
		method: "Stratified CATI",
		sampleSize: 400,
		periodStart: "2025-03-01",
		periodEnd: "2025-05-31",
		periodLabel: "Q2 2025",
		sourceName: "National Research Institute",
		sourceUrl: "https://nso.gov.vn/retail-study",
		isDemo: false,
		publicationStatus: "published",
		verifiedAt: "2026-01-01T00:00:00.000Z",
		coveredGeoIds: [alpha.id, beta.id],
		questions: [
			{
				questionId: "20000000-0000-4000-8000-000000000010",
				questionCode: "Q1_CHANNEL",
				prompt: { vi: "Kênh mua sắm", en: "Preferred channel" },
				responseType: "single_choice",
			},
		],
		aggregates: [],
		...overrides,
	};
}

function ok(studies: PublishedSurveyStudy[]): PublishedSurveyRead {
	return { status: "ok", studies };
}

const draft: EvidenceDraft = {
	...emptyEvidenceDraft,
	segment: "Urban households",
	sampleSize: "250",
	method: "Desk estimate",
	period: "2025",
	source: "Self-reported desk estimate",
	sourceUrl: "https://example.test/self-reported",
	coversSelected: true,
};

function assess(input: {
	read: PublishedSurveyRead;
	draft?: EvidenceDraft;
	customerType?: "b2b" | "b2c";
	weights?: number[];
	profiles?: Profile[];
	minimumSampleSize?: number;
	policySegment?: string;
}) {
	return assessScenario({
		read: input.read,
		draft: input.draft ?? emptyEvidenceDraft,
		sector: "retail",
		customerType: input.customerType,
		criteria,
		profiles: input.profiles ?? scoreProfiles,
		weights: input.weights ?? weights,
		policy: {
			sector: "retail",
			minimumSampleSize: input.minimumSampleSize ?? 100,
			segment: input.policySegment,
		},
	});
}

test("eligible verified study survives draft and invalid earlier verified study", () => {
	const ineligible = study({
		studyId: "10000000-0000-4000-8000-000000000002",
		code: "STUDY-INELIGIBLE",
		// Verified but below the retail evidence policy's minimum sample size.
		sampleSize: 10,
		sourceName: "Thin sample institute",
		sourceUrl: "https://example.test/thin-sample",
	});
	const eligible = study({ sourceName: "National Research Institute" });
	const assessment = assess({ read: ok([ineligible, eligible]), draft });

	expect(assessment.readStatus).toBe("ok");
	expect(assessment.matchingStudies).toHaveLength(2);
	expect(assessment.officialResult.ok).toBe(true);
	expect(assessment.evidence.status).toBe("verified");
	expect(assessment.evidence.source).toBe("National Research Institute");
	expect(assessment.evidence.period).toBe("Q2 2025");
	expect(assessment.evidence.sourceUrl).toBe("https://nso.gov.vn/retail-study");
	expect(assessment.evidence.geographyIds).toEqual([alpha.id, beta.id]);

	// The self-reported draft stays available for exploration, never as official evidence.
	expect(assessment.draftEvidence.status).toBe("self_reported");
	expect(assessment.draftEvidence.source).toBe("Self-reported desk estimate");
	expect(assessment.draftEvidence.sampleSize).toBe(250);
	expect(assessment.evidence.status).not.toBe(assessment.draftEvidence.status);
});

test("sector and customer-type match rules select published evidence", () => {
	const eligible = study();
	expect(assess({ read: ok([eligible]) }).officialResult.ok).toBe(true);

	const otherSector = study({
		sector: "logistics",
		studyId: "10000000-0000-4000-8000-000000000003",
	});
	expect(assess({ read: ok([otherSector]) }).matchingStudies).toHaveLength(0);
	expect(assess({ read: ok([otherSector]) }).officialResult.ok).toBe(false);

	const b2b = study({
		studyId: "10000000-0000-4000-8000-000000000004",
		segmentProfile: {
			customerType: "b2b",
			geography: "Northern industrial parks",
			demographicsOrOrg: "Export manufacturers",
			behavior: "Quarterly logistics contracts",
			needsWants: "Cold-chain SLA compliance",
			buyerRole: "Logistics manager",
		},
	});
	expect(
		assess({ read: ok([b2b]), customerType: "b2c" }).officialResult.ok,
	).toBe(false);
	expect(
		assess({ read: ok([b2b]), customerType: "b2b" }).officialResult.ok,
	).toBe(true);
});

test("the free-text target segment is an assumption; only a policy segment filters studies", () => {
	const eligible = study();
	// Retail carries no policy segment, so an investor hypothesis about another
	// segment must not disqualify an otherwise eligible study.
	expect(assess({ read: ok([eligible]) }).officialResult.ok).toBe(true);
	// An explicit policy segment still governs eligibility through the validator.
	const gated = assess({
		read: ok([eligible]),
		policySegment: "Rural households",
	});
	expect(gated.evidence.status).toBe("verified");
	expect(gated.officialResult.ok).toBe(false);
	expect(
		assess({ read: ok([eligible]), policySegment: "urban households" })
			.officialResult.ok,
	).toBe(true);
});

test("invalid macro weights still refuse an otherwise valid verified provenance", () => {
	const assessment = assess({
		read: ok([study()]),
		weights: [60, 50],
	});
	expect(assessment.evidence.status).toBe("verified");
	expect(assessment.officialResult.ok).toBe(false);
	if (assessment.officialResult.ok) return;
	expect(
		assessment.officialResult.reasons.map((reason) => reason.code),
	).toContain("retail.reasonWeights");
});

test("demo-only, draft-only, no-match and mixed unverified evidence refuse official scores", () => {
	const demo = study({
		isDemo: true,
		verifiedAt: "2026-01-01T00:00:00.000Z",
		studyId: "10000000-0000-4000-8000-000000000005",
	});
	const demoOnly = assess({ read: ok([demo]) });
	expect(demoOnly.evidence.status).toBe("synthetic");
	expect(demoOnly.officialResult.ok).toBe(false);
	if (!demoOnly.officialResult.ok) {
		expect(
			demoOnly.officialResult.reasons.map((reason) => reason.code),
		).toContain("retail.reasonEvidence");
	}

	const draftOnly = assess({ read: ok([]), draft });
	expect(draftOnly.matchingStudies).toHaveLength(0);
	expect(draftOnly.evidence.status).toBe("self_reported");
	expect(draftOnly.officialResult.ok).toBe(false);

	const noMatch = assess({
		read: ok([study({ coveredGeoIds: [alpha.id] })]),
		draft,
	});
	// A study covering only one of the selected places is not a matching study.
	expect(noMatch.matchingStudies).toHaveLength(0);
	expect(noMatch.evidence.status).toBe("self_reported");
	expect(noMatch.officialResult.ok).toBe(false);

	const unverified = study({
		verifiedAt: null,
		studyId: "10000000-0000-4000-8000-000000000006",
	});
	const mixed = assess({ read: ok([unverified, demo]) });
	expect(mixed.evidence.status).not.toBe("verified");
	expect(mixed.officialResult.ok).toBe(false);
});

test("a failed evidence read is unavailable even with a local draft", () => {
	const assessment = assess({ read: { status: "unavailable" }, draft });
	expect(assessment.readStatus).toBe("unavailable");
	expect(assessment.matchingStudies).toEqual([]);
	expect(assessment.evidence.status).toBe("unavailable");
	expect(assessment.evidence.source).toBeUndefined();
	expect(assessment.evidence.segment).toBeUndefined();
	// The draft remains separate and exploratory.
	expect(assessment.draftEvidence.status).toBe("self_reported");
	expect(assessment.draftEvidence.source).toBe("Self-reported desk estimate");
	expect(assessment.officialResult.ok).toBe(false);

	// What-if stays exploratory and never becomes an official score.
	const whatIf = calculateContextualRanking(criteria, scoreProfiles, weights);
	expect(whatIf.ok).toBe(true);
	if (!whatIf.ok) return;
	expect(whatIf.results.length).toBe(2);
});

test("export provenance and the deterministic read status stay consistent", () => {
	const verified = assess({ read: ok([study()]), draft });
	const verifiedExport = buildDecisionScenarioExport({
		sector: "retail",
		sectorLabel: "Retail",
		criteria,
		weights,
		profiles: scoreProfiles,
		evidence: verified.evidence,
		officialResult: verified.officialResult,
		evidenceReadStatus: verified.readStatus,
		exportedAt: new Date("2026-12-07T00:00:00.000Z"),
	});
	expect(verifiedExport.customerEvidence.status).toBe("verified");
	expect(verifiedExport.customerEvidence.readStatus).toBe("ok");
	expect(verifiedExport.customerEvidence.source).toBe(
		"National Research Institute",
	);
	expect(verifiedExport.assessment.officialStatus).toBe("computed");
	expect(verifiedExport.assessment.officialScores).toHaveLength(2);
	expect(verifiedExport.assessment.marketEntryStatus).toBeUndefined();
	expect(verifiedExport.assessment.macroScreeningScores).toBeUndefined();

	const verifiedCsv = decisionScenarioToCsv(verifiedExport);
	const [verifiedHeader] = verifiedCsv.split("\r\n");
	expect(verifiedHeader.split(",").at(-1)).toBe("evidence_read_status");
	expect(verifiedCsv.split("\r\n")[1].split(",").at(-1)).toBe("ok");

	const failed = assess({ read: { status: "unavailable" }, draft });
	const whatIf = calculateContextualRanking(criteria, scoreProfiles, weights);
	const failedExport = buildDecisionScenarioExport({
		sector: "retail",
		sectorLabel: "Retail",
		criteria,
		weights,
		profiles: scoreProfiles,
		evidence: failed.evidence,
		officialResult: failed.officialResult,
		whatIfResult: whatIf,
		evidenceReadStatus: failed.readStatus,
		exportedAt: new Date("2026-12-07T00:00:00.000Z"),
	});
	expect(failedExport.customerEvidence.status).toBe("unavailable");
	expect(failedExport.customerEvidence.readStatus).toBe("unavailable");
	expect(failedExport.customerEvidence.source).toBeNull();
	expect(failedExport.assessment.officialStatus).toBe("refused");
	expect(failedExport.assessment.officialScores).toEqual([]);
	expect(failedExport.assessment.officialRefusalCodes).toContain(
		"retail.reasonEvidence",
	);
	// Existing refusal codes keep their meaning; the read status is additive.
	expect(failedExport.assessment.officialRefusalCodes).not.toContain(
		"survey_read_unavailable",
	);
	expect(failedExport.assessment.exploratoryWhatIfScores).toHaveLength(2);
	expect(failedExport.assessment.marketEntryStatus).toBeUndefined();
	const failedCsv = decisionScenarioToCsv(failedExport);
	expect(failedCsv.split("\r\n")[1].split(",").at(-1)).toBe("unavailable");

	// Legacy callers that omit the read status keep the previous schema.
	const legacyExport = buildDecisionScenarioExport({
		sector: "retail",
		sectorLabel: "Retail",
		criteria,
		weights,
		profiles: scoreProfiles,
		evidence: failed.evidence,
		officialResult: failed.officialResult,
	});
	expect("readStatus" in legacyExport.customerEvidence).toBe(false);
	expect(decisionScenarioToCsv(legacyExport)).toContain("evidence_read_status");
});

test("brief and dossier distinguish a failed read from a no-study result", () => {
	const verified = assess({ read: ok([study()]), draft });
	const briefInput = {
		locale: "en" as const,
		sector: "retail" as const,
		sectorLabel: "Retail",
		criteria,
		weights,
		profiles: scoreProfiles,
	};
	const verifiedBrief = buildExecutiveBriefMarkdown({
		...briefInput,
		evidence: verified.evidence,
		officialResult: verified.officialResult,
		evidenceReadStatus: verified.readStatus,
	});
	expect(verifiedBrief).toContain("National Research Institute");

	const failed = assess({ read: { status: "unavailable" }, draft });
	const failedBrief = buildExecutiveBriefMarkdown({
		...briefInput,
		evidence: failed.evidence,
		officialResult: failed.officialResult,
		evidenceReadStatus: failed.readStatus,
	});
	expect(failedBrief).toContain(
		"Customer needs evidence is temporarily unavailable.",
	);
	expect(failedBrief).not.toContain(
		"No published customer needs study available",
	);

	const emptyBrief = buildExecutiveBriefMarkdown({
		...briefInput,
		evidence: assess({ read: ok([]) }).evidence,
		officialResult: assess({ read: ok([]) }).officialResult,
		evidenceReadStatus: "ok",
	});
	expect(emptyBrief).toContain("No published customer needs study available");

	const verifiedDossier = buildUnifiedMarketEntryDossier({
		...briefInput,
		evidence: verified.evidence,
		officialResult: verified.officialResult,
		surveyStudies: [study()],
		evidenceReadStatus: verified.readStatus,
	});
	expect(
		verifiedDossier.layer2_needsWantsAndSegments.decisionScoring
			.evidenceReadStatus,
	).toBe("ok");
	const verifiedMarkdown = formatMarketEntryDossierMarkdown(
		verifiedDossier,
		"en",
	);
	expect(verifiedMarkdown).not.toContain("GAP_SURVEY_READ_UNAVAILABLE");

	const failedDossier = buildUnifiedMarketEntryDossier({
		...briefInput,
		evidence: failed.evidence,
		officialResult: failed.officialResult,
		surveyStudies: [],
		evidenceReadStatus: "unavailable",
	});
	const gaps = failedDossier.remainingDataGaps.map((gap) => gap.code);
	expect(gaps).toContain("GAP_SURVEY_READ_UNAVAILABLE");
	expect(gaps).not.toContain("GAP_SURVEY_MISSING");
	expect(
		failedDossier.layer2_needsWantsAndSegments.decisionScoring.officialStatus,
	).toBe("refused");
	expect(
		failedDossier.layer2_needsWantsAndSegments.decisionScoring
			.customerEvidenceStatus,
	).toBe("unavailable");
	const failedMarkdown = formatMarketEntryDossierMarkdown(failedDossier, "en");
	expect(failedMarkdown).toContain("GAP_SURVEY_READ_UNAVAILABLE");
});

test("partial-coverage studies stay in the published dossier evidence without a score", () => {
	const partial = study({ coveredGeoIds: [alpha.id] });
	const dossier = buildUnifiedMarketEntryDossier({
		sector: "retail",
		sectorLabel: "Retail",
		criteria,
		weights,
		profiles: scoreProfiles,
		evidence: {
			status: "verified",
			segment: "Urban households",
			sampleSize: 200,
		},
		officialResult: {
			ok: false,
			reasons: [
				{
					code: "retail.reasonNotEligible",
					criterion: "retail.criterionRetail",
				},
			],
		},
		evidenceReadStatus: "ok",
		// The dossier owns partial overlap: a study covering one selected place is
		// still published evidence, it just never unlocks an official score.
		surveyStudies: [partial],
	});
	expect(
		dossier.layer2_needsWantsAndSegments.studies.map((item) => item.code),
	).toContain("STUDY-ELIGIBLE");
	expect(
		dossier.layer2_needsWantsAndSegments.decisionScoring.officialStatus,
	).toBe("refused");
	expect(
		dossier.layer2_needsWantsAndSegments.decisionScoring.officialScores,
	).toEqual([]);
	// Scenario selection stays stricter: full coverage is required for evidence.
	expect(assess({ read: ok([partial]) }).matchingStudies).toHaveLength(0);
});
