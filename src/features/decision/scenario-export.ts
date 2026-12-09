import { spreadsheetCsvCell } from "../../lib/csv";
import type { Profile } from "../geography/types";
import {
	type CriterionDefinition,
	type Evidence,
	normalizeCustomerEvidence,
	type ScoringReason,
	type SectorId,
} from "./model";
import type { PublishedSurveyRead } from "./survey-evidence-repository";

export type DecisionScenarioExport = {
	exportedAt: string;
	sector: SectorId;
	sectorLabel: string;
	assumptions: {
		targetSegment: string | null;
		hypotheses: string | null;
		weights: Array<{ code: string; label: string; weightPercent: number }>;
	};
	observedFacts: {
		provinces: Array<{
			id: string;
			code: string;
			name: string;
			geographyVersion: string;
			indicators: Array<{
				code: string;
				label: string;
				value: number | null;
				unit: string;
				period: string | null;
				quality: string;
				scoreEligible: boolean;
				sourceTitle: string | null;
				sourcePublisher: string | null;
				sourceLicense: string | null;
				datasetVersion: string | null;
			}>;
		}>;
	};
	customerEvidence: {
		status: Evidence["status"];
		/** Present only when the caller reports the published read status. */
		readStatus?: PublishedSurveyRead["status"];
		segment: string | null;
		sampleSize: number | null;
		method: string | null;
		period: string | null;
		questionId: string | null;
		source: string | null;
		sourceUrl: string | null;
		isDemo: boolean;
	};
	demandAssessment?: {
		status: "ready" | "insufficient_evidence";
		score: number | null;
		referenceGeoIds: string[];
		minimum: number | null;
		maximum: number | null;
		parts: Array<{
			geoId: string;
			rawValue: number;
			normalizedValue: number;
			weight: number;
			contribution: number;
			formula: string;
			source: string;
			sourceUrl: string | null;
			periodStart: string;
			periodEnd: string;
			segment: string;
			method: string;
			sampleSize: number;
		}>;
		reasons?: string[];
	};
	assessment: {
		officialStatus: "computed" | "refused";
		marketEntryStatus?:
			| "official"
			| "macro_screening"
			| "insufficient_evidence";
		marketEntryRefusalReasons?: string[];
		officialRefusalCodes: string[];
		officialScores: Array<{ id: string; name: string; score: number }>;
		macroScreeningScores?: Array<{ id: string; name: string; score: number }>;
		exploratoryWhatIfScores: Array<{
			id: string;
			name: string;
			score: number;
		}>;
		exploratoryDisclaimer: string;
		sensitivity?: {
			steps: number;
			winnerCounts: Record<string, number>;
			stability: Record<string, number>;
			reversalThresholds: Record<string, number>;
		};
	};
};

export function buildDecisionScenarioExport(input: {
	sector: SectorId;
	sectorLabel: string;
	criteria: readonly CriterionDefinition[];
	weights: readonly number[];
	profiles: readonly Profile[];
	targetSegment?: string;
	hypotheses?: string;
	evidence: Evidence;
	evidenceReadStatus?: PublishedSurveyRead["status"];
	officialResult:
		| { ok: true; results: Array<{ id: string; name: string; score: number }> }
		| { ok: false; reasons: ScoringReason[] };
	whatIfResult?:
		| { ok: true; results: Array<{ id: string; name: string; score: number }> }
		| { ok: false; reasons: ScoringReason[] }
		| null;
	exportedAt?: Date;
	marketEntryResult?: {
		status: "official" | "macro_screening" | "insufficient_evidence";
		refusalReasons: string[];
		results?: ReadonlyArray<{ id: string; name: string; score: number }>;
	};
	sensitivityResult?: {
		steps: number;
		winnerCounts: Record<string, number>;
		stability: Record<string, number>;
		reversalThresholds: Record<string, number>;
	};
	demandAssessment?: {
		status: "ready" | "insufficient_evidence";
		score: number | null;
		reference: {
			referenceGeoIds: string[];
			minimum?: number;
			maximum?: number;
		};
		parts: Array<{
			geoId: string;
			rawValue: number;
			normalizedValue: number;
			weight: number;
			contribution: number;
			formula: string;
			provenance: {
				source: string;
				sourceUrl: string | null;
				periodStart: string;
				periodEnd: string;
				segment: string;
				method: string;
				aggregateSampleSize: number;
			};
		}>;
		reasons?: string[];
	};
}): DecisionScenarioExport {
	const evidence = normalizeCustomerEvidence(input.evidence);
	const demandAssessment = input.demandAssessment;
	const marketEntry = input.marketEntryResult;
	const officialScores = marketEntry
		? marketEntry.status === "official"
			? (marketEntry.results ?? [])
			: []
		: input.officialResult.ok
			? input.officialResult.results
			: [];
	const roundScore = ({
		id,
		name,
		score,
	}: {
		id: string;
		name: string;
		score: number;
	}) => ({ id, name, score: Number(score.toFixed(2)) });
	return {
		exportedAt: (input.exportedAt ?? new Date()).toISOString(),
		sector: input.sector,
		sectorLabel: input.sectorLabel,
		assumptions: {
			targetSegment: input.targetSegment?.trim() || null,
			hypotheses: input.hypotheses?.trim() || null,
			weights: input.criteria.map((criterion, index) => ({
				code: criterion.code,
				label: criterion.label,
				weightPercent: Number.isFinite(input.weights[index])
					? input.weights[index]
					: 0,
			})),
		},
		observedFacts: {
			provinces: input.profiles.map((profile) => ({
				id: profile.id,
				code: profile.code,
				name: profile.displayName,
				geographyVersion: profile.geographyVersion,
				indicators: input.criteria.map((criterion) => {
					const obs = profile.observations.find(
						(item) => item.indicator === criterion.code,
					);
					return {
						code: criterion.code,
						label: criterion.label,
						value: obs?.value ?? null,
						unit: obs?.unit ?? criterion.unit,
						period: obs?.period ?? null,
						quality: obs?.quality ?? "unavailable",
						scoreEligible: obs?.scoreEligible ?? false,
						sourceTitle: obs?.source.title ?? null,
						sourcePublisher: obs?.source.publisher ?? null,
						sourceLicense: obs?.source.license ?? null,
						datasetVersion: obs?.datasetVersion ?? null,
					};
				}),
			})),
		},
		customerEvidence: {
			status: evidence.status,
			...(input.evidenceReadStatus
				? { readStatus: input.evidenceReadStatus }
				: {}),
			segment: evidence.segment?.trim() || null,
			sampleSize: evidence.sampleSize ?? null,
			method: evidence.method?.trim() || null,
			period: evidence.period?.trim() || null,
			questionId: evidence.questionId?.trim() || null,
			source: evidence.source?.trim() || null,
			sourceUrl: evidence.sourceUrl?.trim() || null,
			isDemo: Boolean(evidence.isDemo),
		},
		demandAssessment: demandAssessment
			? {
					status: demandAssessment.status,
					score: demandAssessment.score,
					referenceGeoIds: demandAssessment.reference.referenceGeoIds,
					minimum: demandAssessment.reference.minimum ?? null,
					maximum: demandAssessment.reference.maximum ?? null,
					parts: demandAssessment.parts.map((part) => ({
						geoId: part.geoId,
						rawValue: part.rawValue,
						normalizedValue: part.normalizedValue,
						weight: part.weight,
						contribution: part.contribution,
						formula: part.formula,
						source: part.provenance.source,
						sourceUrl: part.provenance.sourceUrl,
						periodStart: part.provenance.periodStart,
						periodEnd: part.provenance.periodEnd,
						segment: part.provenance.segment,
						method: part.provenance.method,
						sampleSize: part.provenance.aggregateSampleSize,
					})),
					reasons:
						"reasons" in demandAssessment
							? demandAssessment.reasons
							: undefined,
				}
			: undefined,
		assessment: {
			officialStatus: officialScores.length > 0 ? "computed" : "refused",
			marketEntryStatus: input.marketEntryResult?.status,
			marketEntryRefusalReasons: input.marketEntryResult?.refusalReasons,
			sensitivity: input.sensitivityResult,
			officialRefusalCodes: input.officialResult.ok
				? []
				: input.officialResult.reasons.map((reason) => reason.code),
			officialScores: officialScores.map(roundScore),
			macroScreeningScores:
				marketEntry?.status === "macro_screening"
					? marketEntry.results?.map(roundScore)
					: undefined,
			exploratoryWhatIfScores: input.whatIfResult?.ok
				? input.whatIfResult.results.map((item) => ({
						id: item.id,
						name: item.name,
						score: Number(item.score.toFixed(2)),
					}))
				: [],
			exploratoryDisclaimer:
				"Exploratory What-if rankings are non-official contextual comparisons only and do not represent verified customer demand or investment eligibility.",
		},
	};
}

export function decisionScenarioToCsv(payload: DecisionScenarioExport): string {
	const header = [
		"exported_at",
		"sector",
		"target_segment_assumption",
		"hypotheses_assumption",
		"evidence_status",
		"evidence_source",
		"official_status",
		"province_code",
		"province_name",
		"indicator_code",
		"indicator_label",
		"value",
		"unit",
		"period",
		"quality",
		"score_eligible",
		"source_publisher",
		"dataset_version",
		"official_score",
		"exploratory_whatif_score",
		"market_entry_status",
		"macro_screening_score",
		"evidence_read_status",
	];
	const officialByGeo = new Map(
		payload.assessment.officialScores.map((item) => [item.id, item.score]),
	);
	const whatIfByGeo = new Map(
		payload.assessment.exploratoryWhatIfScores.map((item) => [
			item.id,
			item.score,
		]),
	);
	const screeningByGeo = new Map(
		payload.assessment.macroScreeningScores?.map((item) => [
			item.id,
			item.score,
		]),
	);

	const rows: Array<Array<string | number | null>> = [];
	for (const province of payload.observedFacts.provinces) {
		for (const indicator of province.indicators) {
			rows.push([
				payload.exportedAt,
				payload.sectorLabel,
				payload.assumptions.targetSegment,
				payload.assumptions.hypotheses,
				payload.customerEvidence.status,
				payload.customerEvidence.source,
				payload.assessment.officialStatus,
				province.code,
				province.name,
				indicator.code,
				indicator.label,
				indicator.value,
				indicator.unit,
				indicator.period,
				indicator.quality,
				indicator.scoreEligible ? "true" : "false",
				indicator.sourcePublisher,
				indicator.datasetVersion,
				officialByGeo.get(province.id) ?? null,
				whatIfByGeo.get(province.id) ?? null,
				payload.assessment.marketEntryStatus ?? null,
				screeningByGeo.get(province.id) ?? null,
				payload.customerEvidence.readStatus ?? null,
			]);
		}
	}

	const lines = [
		header.map((cell) => spreadsheetCsvCell(cell)).join(","),
		...rows.map((row) => row.map((cell) => spreadsheetCsvCell(cell)).join(",")),
	];
	return `\uFEFF${lines.join("\r\n")}\r\n`;
}
