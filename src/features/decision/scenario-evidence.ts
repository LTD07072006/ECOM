import {
	buildFixedReferenceCohort,
	calculateDemandAssessment,
	type Evidence,
	type SectorId,
	type SurveyDemandAggregate,
} from "./model";
import type { PublishedSurveyStudy } from "./survey-evidence-repository";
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
