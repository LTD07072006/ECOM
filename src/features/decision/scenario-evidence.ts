import type { Profile } from "../geography/types";
import {
	buildFixedReferenceCohort,
	type CriterionDefinition,
	type CustomerEvidencePolicy,
	calculateDemandAssessment,
	calculateSectorScore,
	type Evidence,
	type SectorId,
	type SurveyDemandAggregate,
	validateCustomerEvidence,
} from "./model";
import type {
	PublishedSurveyRead,
	PublishedSurveyStudy,
} from "./survey-evidence-repository";
import type { CustomerType } from "./survey-framework";
import { surveyEvidenceStatus } from "./survey-policy";

export type EvidenceDraft = {
	segment: string;
	sampleSize: string;
	method: string;
	period: string;
	questionId: string;
	source: string;
	sourceUrl: string;
	coversSelected: boolean;
};

export const emptyEvidenceDraft: EvidenceDraft = {
	segment: "",
	sampleSize: "",
	method: "",
	period: "",
	questionId: "",
	source: "",
	sourceUrl: "",
	coversSelected: false,
};

function studyEvidence(study: PublishedSurveyStudy): Evidence {
	return {
		status: surveyEvidenceStatus(study),
		sector: study.sector,
		segment: study.segment,
		geographyIds: study.coveredGeoIds,
		sampleSize: study.sampleSize,
		method: study.method,
		period: study.periodLabel,
		periodStart: study.periodStart,
		periodEnd: study.periodEnd,
		questionId: study.questions[0]?.questionCode,
		source: study.sourceName,
		sourceUrl: study.sourceUrl ?? undefined,
		isDemo: study.isDemo,
	};
}

/**
 * Converts self-reported draft metadata to exploratory evidence. Drafts never
 * replace verified evidence and never qualify for an official assessment.
 */
export function draftScenarioEvidence(
	draft: EvidenceDraft,
	selectedIds: string[],
	policy?: CustomerEvidencePolicy,
): Evidence {
	const sample = Number.parseInt(draft.sampleSize.trim(), 10);
	const candidate: Evidence = {
		status: "self_reported",
		sector: policy?.sector,
		segment: draft.segment.trim() || undefined,
		sampleSize: Number.isFinite(sample) ? sample : undefined,
		method: draft.method.trim() || undefined,
		period: draft.period.trim() || undefined,
		questionId: draft.questionId.trim() || undefined,
		source: draft.source.trim() || undefined,
		sourceUrl: draft.sourceUrl.trim() || undefined,
		geographyIds: draft.coversSelected ? selectedIds : [],
	};
	const checked = validateCustomerEvidence(candidate, selectedIds, policy);
	return checked.simulationEligible
		? candidate
		: { ...candidate, status: "unavailable" };
}

/**
 * The investor's free-text target segment is an assumption, never an official
 * filter: only an explicit customer evidence policy segment may disqualify a
 * study, and that check lives in validateCustomerEvidence.
 */
function studyMatchesScenario(
	study: PublishedSurveyStudy,
	input: {
		sector?: SectorId;
		customerType?: CustomerType;
		selectedIds: readonly string[];
	},
) {
	if (study.sector !== input.sector) return false;
	if (
		input.customerType &&
		study.segmentProfile?.customerType !== input.customerType
	)
		return false;
	return (
		input.selectedIds.length === 0 ||
		input.selectedIds.every((id) => study.coveredGeoIds.includes(id))
	);
}

export type ScenarioAssessment = {
	readStatus: PublishedSurveyRead["status"];
	evidence: Evidence;
	draftEvidence: Evidence;
	matchingStudies: PublishedSurveyStudy[];
	officialResult: ReturnType<typeof calculateSectorScore>;
};

/**
 * Single owner of live scenario evidence selection. A failed read is explicitly
 * unavailable, never an empty published set, and no local draft can stand in
 * for verified evidence.
 */
export function assessScenario(input: {
	read: PublishedSurveyRead;
	draft: EvidenceDraft;
	sector?: SectorId;
	customerType?: CustomerType;
	criteria: readonly CriterionDefinition[];
	profiles: Profile[];
	weights: number[];
	policy?: CustomerEvidencePolicy;
}): ScenarioAssessment {
	const selectedIds = input.profiles.map((profile) => profile.id);
	const draftEvidence = draftScenarioEvidence(
		input.draft,
		selectedIds,
		input.policy,
	);
	const readStatus = input.read.status;
	const matchingStudies =
		input.read.status === "ok"
			? input.read.studies.filter((study) =>
					studyMatchesScenario(study, {
						sector: input.sector,
						customerType: input.customerType,
						selectedIds,
					}),
				)
			: [];
	// Eligibility validates metadata and coverage, so an invalid verified record
	// cannot mask a later eligible one.
	const eligibleStudy = matchingStudies.find(
		(study) =>
			validateCustomerEvidence(studyEvidence(study), selectedIds, input.policy)
				.officialEligible,
	);
	const displayStudy =
		matchingStudies.find(
			(study) => surveyEvidenceStatus(study) === "verified",
		) ?? matchingStudies[0];
	const evidence: Evidence =
		readStatus === "unavailable"
			? { status: "unavailable" }
			: eligibleStudy
				? studyEvidence(eligibleStudy)
				: draftEvidence.status !== "unavailable"
					? draftEvidence
					: displayStudy
						? studyEvidence(displayStudy)
						: draftEvidence;
	return {
		readStatus,
		evidence,
		draftEvidence,
		matchingStudies,
		officialResult: calculateSectorScore(
			input.criteria,
			input.profiles,
			input.weights,
			evidence,
			input.policy,
		),
	};
}

export function scenarioSurveyEvidence(
	studies: readonly PublishedSurveyStudy[],
	draft: EvidenceDraft,
	selectedIds: string[],
	sector: SectorId | undefined,
	targetSegment: string,
) {
	const segment = targetSegment.trim().toLowerCase();
	const sectorStudies = studies.filter(
		(study) =>
			study.sector === sector &&
			(!segment || study.segment.trim().toLowerCase() === segment),
	);
	const aggregates = sectorStudies.flatMap((study) =>
		study.aggregates.flatMap((row): SurveyDemandAggregate[] => {
			if (row.indicatorCode !== "unmet_needs_rate") return [];
			const status = surveyEvidenceStatus(study);
			return [
				{
					indicatorCode: row.indicatorCode,
					studyId: study.studyId,
					questionId: row.questionId,
					questionCode: row.questionCode,
					sector: study.sector,
					segment: study.segment,
					geoId: row.geoId,
					periodStart: study.periodStart,
					periodEnd: study.periodEnd,
					definition: row.definition ?? row.optionLabel,
					method: study.method,
					studySampleSize: study.sampleSize,
					aggregateSampleSize: row.sampleSize,
					source: study.sourceName,
					sourceUrl: study.sourceUrl,
					evidenceStatus:
						row.qualityStatus === "unavailable"
							? "unavailable"
							: status === "verified" && row.qualityStatus !== "verified"
								? "self_reported"
								: status,
					value: row.valuePercent,
					unit: row.unit,
				},
			];
		}),
	);
	const reference = buildFixedReferenceCohort(aggregates);
	const matchingStudies = sectorStudies.filter((study) =>
		selectedIds.every((id) => study.coveredGeoIds.includes(id)),
	);
	const matchingStudy =
		selectedIds.length > 0
			? (matchingStudies.find(
					(study) =>
						reference.status === "ready" && study.studyId === reference.studyId,
				) ??
				matchingStudies.find(
					(study) => surveyEvidenceStatus(study) === "verified",
				) ??
				matchingStudies[0])
			: undefined;
	const sample = Number(draft.sampleSize);
	const draftEvidence: Evidence = {
		status: Object.values(draft).some((value) =>
			typeof value === "string" ? value.trim() : value,
		)
			? "self_reported"
			: "unavailable",
		sector,
		segment: draft.segment.trim() || undefined,
		sampleSize:
			draft.sampleSize.trim() && Number.isInteger(sample) ? sample : undefined,
		method: draft.method.trim() || undefined,
		period: draft.period.trim() || undefined,
		questionId: draft.questionId.trim() || undefined,
		source: draft.source.trim() || undefined,
		sourceUrl: draft.sourceUrl.trim() || undefined,
		geographyIds: draft.coversSelected ? selectedIds : [],
	};
	const evidence: Evidence = matchingStudy
		? {
				status: surveyEvidenceStatus(matchingStudy),
				sector: matchingStudy.sector,
				segment: matchingStudy.segment,
				geographyIds: matchingStudy.coveredGeoIds,
				sampleSize: matchingStudy.sampleSize,
				method: matchingStudy.method,
				period: matchingStudy.periodLabel,
				periodStart: matchingStudy.periodStart,
				periodEnd: matchingStudy.periodEnd,
				questionId:
					matchingStudy.questions.find(
						(question) =>
							reference.status === "ready" &&
							reference.questionId === question.questionId,
					)?.questionCode ?? matchingStudy.questions[0]?.questionCode,
				source: matchingStudy.sourceName,
				sourceUrl: matchingStudy.sourceUrl ?? undefined,
				isDemo: matchingStudy.isDemo,
			}
		: draftEvidence;
	const demandAssessment = calculateDemandAssessment(aggregates, reference, {
		weight: 30,
		selectedGeoIds: selectedIds,
		sector,
		segment,
	});
	return { evidence, draftEvidence, matchingStudies, demandAssessment };
}
