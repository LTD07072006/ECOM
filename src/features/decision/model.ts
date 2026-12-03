import type { MessageKey } from "../../lib/i18n/en";
import { safeSourceUrl } from "../../lib/source-url";
import type { Profile } from "../geography/types";
import { isSurveyDate, isSurveyPercentage } from "./survey-policy";

export type CriterionDefinition = {
	readonly code: string;
	readonly label: string;
	readonly labelKey: MessageKey;
	readonly unit: string;
	readonly polarity?: "higher" | "lower";
	readonly minimumLabelKey?: MessageKey;
};

export const SECTOR_IDS = [
	"retail",
	"manufacturing",
	"logistics",
	"enterprise",
	"data_center",
	"semiconductor",
	"agritech_coldchain",
] as const;

export type SectorId = (typeof SECTOR_IDS)[number];

export type SectorScenario = {
	readonly id: SectorId;
	readonly labelKey: MessageKey;
	readonly criteria: readonly CriterionDefinition[];
	readonly defaultWeights: readonly string[];
	readonly evidencePolicy: {
		readonly minimumSampleSize: number;
	};
};

export const criteria = [
	{
		code: "RETAIL_TOTAL",
		label: "Retail sales and consumer services",
		labelKey: "retail.criterionRetail" as MessageKey,
		unit: "billion VND",
		minimumLabelKey: "retail.retailMinimum" as MessageKey,
	},
	{
		code: "LABOR_FORCE",
		label: "Labour force",
		labelKey: "retail.criterionLabour" as MessageKey,
		unit: "thousand people",
		minimumLabelKey: "retail.labourMinimum" as MessageKey,
	},
] as const;

export const sectorScenarios: Record<SectorId, SectorScenario> = {
	retail: {
		id: "retail",
		labelKey: "retail.retail",
		criteria,
		defaultWeights: ["60", "40"],
		evidencePolicy: { minimumSampleSize: 100 },
	},
	manufacturing: {
		id: "manufacturing",
		labelKey: "retail.manufacturing",
		criteria: [
			{
				code: "GRDP_PC",
				label: "GRDP per capita",
				labelKey: "retail.criterionGrdpPc",
				unit: "million VND",
			},
			{
				code: "FDI_LICENSED",
				label: "Licensed FDI",
				labelKey: "retail.criterionFdi",
				unit: "million USD",
			},
			{
				code: "TRAINED_LABOR_RATE",
				label: "Trained labour rate",
				labelKey: "retail.criterionTrained",
				unit: "%",
			},
			{
				code: "LABOR_FORCE",
				label: "Labour force",
				labelKey: "retail.criterionLabour",
				unit: "thousand people",
			},
		],
		defaultWeights: ["25", "25", "25", "25"],
		evidencePolicy: { minimumSampleSize: 50 },
	},
	logistics: {
		id: "logistics",
		labelKey: "retail.logistics",
		criteria: [
			{
				code: "RETAIL_TOTAL",
				label: "Retail sales and consumer services",
				labelKey: "retail.criterionRetail",
				unit: "billion VND",
			},
			{
				code: "FDI_LICENSED",
				label: "Licensed FDI",
				labelKey: "retail.criterionFdi",
				unit: "million USD",
			},
			{
				code: "GRDP_PC",
				label: "GRDP per capita",
				labelKey: "retail.criterionGrdpPc",
				unit: "million VND",
			},
			{
				code: "POP_AVG",
				label: "Average population",
				labelKey: "retail.criterionPopulation",
				unit: "thousand people",
			},
		],
		defaultWeights: ["30", "30", "20", "20"],
		evidencePolicy: { minimumSampleSize: 50 },
	},
	enterprise: {
		id: "enterprise",
		labelKey: "retail.enterprise",
		criteria: [
			{
				code: "GRDP_GROWTH",
				label: "GRDP growth rate",
				labelKey: "retail.criterionGrdpGrowth",
				unit: "%",
			},
			{
				code: "ENTERPRISES_NEW",
				label: "Newly established enterprises",
				labelKey: "retail.criterionEnterprises",
				unit: "enterprises",
			},
			{
				code: "TRAINED_LABOR_RATE",
				label: "Trained labour rate",
				labelKey: "retail.criterionTrained",
				unit: "%",
			},
			{
				code: "POP_AVG",
				label: "Average population",
				labelKey: "retail.criterionPopulation",
				unit: "thousand people",
			},
		],
		defaultWeights: ["30", "30", "20", "20"],
		evidencePolicy: { minimumSampleSize: 50 },
	},
	data_center: {
		id: "data_center",
		labelKey: "retail.dataCenter",
		criteria: [
			{
				code: "GRDP_PC",
				label: "GRDP per capita",
				labelKey: "retail.criterionGrdpPc",
				unit: "million VND",
			},
			{
				code: "FDI_LICENSED",
				label: "Licensed FDI",
				labelKey: "retail.criterionFdi",
				unit: "million USD",
			},
			{
				code: "TRAINED_LABOR_RATE",
				label: "Trained labour rate",
				labelKey: "retail.criterionTrained",
				unit: "%",
			},
			{
				code: "GRDP_GROWTH",
				label: "GRDP growth rate",
				labelKey: "retail.criterionGrdpGrowth",
				unit: "%",
			},
		],
		defaultWeights: ["30", "25", "25", "20"],
		evidencePolicy: { minimumSampleSize: 50 },
	},
	semiconductor: {
		id: "semiconductor",
		labelKey: "retail.semiconductor",
		criteria: [
			{
				code: "TRAINED_LABOR_RATE",
				label: "Trained labour rate",
				labelKey: "retail.criterionTrained",
				unit: "%",
			},
			{
				code: "FDI_LICENSED",
				label: "Licensed FDI",
				labelKey: "retail.criterionFdi",
				unit: "million USD",
			},
			{
				code: "GRDP_PC",
				label: "GRDP per capita",
				labelKey: "retail.criterionGrdpPc",
				unit: "million VND",
			},
			{
				code: "LABOR_FORCE",
				label: "Labour force",
				labelKey: "retail.criterionLabour",
				unit: "thousand people",
			},
		],
		defaultWeights: ["35", "25", "20", "20"],
		evidencePolicy: { minimumSampleSize: 50 },
	},
	agritech_coldchain: {
		id: "agritech_coldchain",
		labelKey: "retail.agritechColdchain",
		criteria: [
			{
				code: "RETAIL_TOTAL",
				label: "Retail sales and consumer services",
				labelKey: "retail.criterionRetail",
				unit: "billion VND",
			},
			{
				code: "LABOR_FORCE",
				label: "Labour force",
				labelKey: "retail.criterionLabour",
				unit: "thousand people",
			},
			{
				code: "GRDP_GROWTH",
				label: "GRDP growth rate",
				labelKey: "retail.criterionGrdpGrowth",
				unit: "%",
			},
			{
				code: "POP_AVG",
				label: "Average population",
				labelKey: "retail.criterionPopulation",
				unit: "thousand people",
			},
		],
		defaultWeights: ["30", "30", "25", "15"],
		evidencePolicy: { minimumSampleSize: 50 },
	},
};

export const decisionIndicatorCodes = new Set(
	Object.values(sectorScenarios).flatMap((scenario) =>
		scenario.criteria.map((criterion) => criterion.code),
	),
);

export type ScoringReason =
	| {
			code:
				| "retail.reasonSelect"
				| "retail.reasonSameRelease"
				| "retail.reasonWeights"
				| "retail.reasonEvidence";
	  }
	| {
			code:
				| "retail.reasonNoValue"
				| "retail.reasonNotEligible"
				| "retail.reasonMismatch";
			criterion: MessageKey;
	  };

export type Evidence = {
	status:
		| "verified"
		| "self_reported"
		| "synthetic"
		| "unavailable"
		/** Legacy scenario state. It is intentionally not official-eligible. */
		| "available";
	sector?: SectorId;
	segment?: string;
	geographyIds?: string[];
	sampleSize?: number;
	method?: string;
	period?: string;
	periodStart?: string;
	periodEnd?: string;
	questionId?: string;
	aggregateSummary?: string;
	source?: string;
	sourceUrl?: string;
	isDemo?: boolean;
};

export type CustomerEvidencePolicy = {
	sector?: SectorId;
	segment?: string;
	minimumSampleSize?: number;
};

export type DemandIndicatorCode = "unmet_needs_rate" | (string & {});

export type SurveyDemandAggregate = {
	indicatorCode: DemandIndicatorCode;
	studyId: string;
	questionId: string;
	questionCode: string;
	sector: SectorId;
	segment: string;
	geoId: string;
	periodStart: string;
	periodEnd: string;
	definition: string;
	method: string;
	studySampleSize: number;
	aggregateSampleSize: number;
	source: string;
	sourceUrl: string | null;
	evidenceStatus: "verified" | "self_reported" | "synthetic" | "unavailable";
	value: number | null;
	unit: string;
};

function demandCohortKey(item: SurveyDemandAggregate) {
	return JSON.stringify([
		item.indicatorCode,
		item.studyId,
		item.questionId,
		item.questionCode,
		item.sector,
		item.segment,
		item.periodStart,
		item.periodEnd,
		item.definition,
		item.method,
		item.source,
		item.sourceUrl,
		item.unit,
		item.studySampleSize,
		item.evidenceStatus,
	]);
}

export type FixedReferenceCohort = {
	referenceGeoIds: string[];
	reasons: string[];
} & (
	| { status: "insufficient_evidence"; minimum?: never; maximum?: never }
	| {
			status: "ready";
			cohortKey: string;
			indicatorCode: DemandIndicatorCode;
			studyId: string;
			questionId: string;
			sector: SectorId;
			segment: string;
			periodStart: string;
			periodEnd: string;
			definition: string;
			method: string;
			minimum: number;
			maximum: number;
			mode: "verified" | "simulation";
	  }
);

export type DemandScorePart = {
	geoId: string;
	rawValue: number;
	normalizedValue: number;
	weight: number;
	contribution: number;
	formula: string;
	provenance: SurveyDemandAggregate;
};

export type DemandAssessment =
	| {
			status: "ready";
			mode: "verified" | "simulation";
			parts: DemandScorePart[];
			score: number;
			reference: FixedReferenceCohort;
	  }
	| {
			status: "insufficient_evidence";
			parts: [];
			score: null;
			reference: FixedReferenceCohort;
			reasons: string[];
	  };

export type MarketEntryScore = {
	status: "official" | "macro_screening" | "insufficient_evidence";
	results: Array<{
		id: string;
		name: string;
		macroScore: number;
		demandScore: number | null;
		score: number;
		parts: Array<{
			label: string;
			labelKey: MessageKey;
			value: number;
			normalized: number;
			weight: number;
			contribution: number;
			provenance: ScoreProvenance;
		}>;
	}>;
	refusalReasons: string[];
};

export type SensitivityScenario = {
	variedCriterion: string;
	weightByCriterion: Record<string, number>;
	ranking: Array<{ id: string; name: string; score: number; rank: number }>;
};

export type SensitivityGridResult = {
	steps: number;
	scenarios: SensitivityScenario[];
	winnerCounts: Record<string, number>;
	stability: Record<string, number>;
	reversalThresholds: Record<string, number>;
};

export type SensitivitySummary = {
	scenarios: Array<{
		variedCriterion: string;
		weights: Record<string, number>;
		winnerId: string | null;
		winnerName: string | null;
	}>;
	reversals: Array<{
		fromId: string;
		fromName: string;
		toId: string;
		toName: string;
		criterion: string;
		atWeight: number;
	}>;
};

export type ResearchGapExport = {
	exportedAt: string;
	advisoryOnly: true;
	sector: SectorId;
	sectorLabel: string;
	snapshot: { datasetVersion: string | null; geographyVersion: string | null };
	gaps: Array<{
		geoId: string;
		geoName: string;
		indicatorCode: string;
		indicatorLabel: string;
		status: "unavailable" | "insufficient_evidence" | "unverified";
		reason: string;
	}>;
};

export type DecisionEvidenceAlignment =
	| { status: "ready"; reasons: []; demand: DecisionEvidenceInput["demand"] }
	| {
			status: "insufficient_evidence";
			reasons: string[];
			demand: DecisionEvidenceInput["demand"];
	  };

type DecisionEvidenceInput = {
	selectedGeoIds: readonly string[];
	demand: {
		status: "ready" | "insufficient_evidence";
		studyId: string;
		questionId: string;
		segment: string;
		method: string;
		periodStart: string;
		periodEnd: string;
		coveredGeoIds: readonly string[];
	};
	macro: { period: string; approvedPeriod?: string; allScoreEligible: boolean };
};

export type ScoreProvenance = {
	geoId: string;
	indicatorCode: string;
	value: number | null;
	normalized: number | null;
	weight: number;
	contribution: number | null;
	period: string | null;
	quality: string;
	source: string | null;
	sourceUrl: string | null;
	status: "verified" | "unavailable" | "ineligible";
};

export function validateDecisionEvidenceAlignment(
	input: DecisionEvidenceInput,
): DecisionEvidenceAlignment {
	const reasons: string[] = [];
	const selected = new Set(input.selectedGeoIds);
	const covered = new Set(input.demand.coveredGeoIds);
	if (input.demand.status !== "ready")
		reasons.push("customer demand evidence is unavailable");
	if (
		selected.size !== covered.size ||
		[...selected].some((id) => !covered.has(id))
	) {
		reasons.push("survey aggregate coverage does not match selected provinces");
	}
	if (
		input.macro.approvedPeriod &&
		input.macro.period !== input.macro.approvedPeriod
	) {
		reasons.push("macro indicators are not from the approved period");
	}
	if (!input.macro.allScoreEligible)
		reasons.push("one or more macro indicators are not score eligible");
	return reasons.length === 0
		? { status: "ready", reasons: [], demand: input.demand }
		: { status: "insufficient_evidence", reasons, demand: input.demand };
}

export function buildResearchGapExport(input: {
	sector: SectorId;
	sectorLabel: string;
	gaps: ResearchGapExport["gaps"];
	snapshot: ResearchGapExport["snapshot"];
	exportedAt?: Date;
}): ResearchGapExport {
	return {
		exportedAt: (input.exportedAt ?? new Date()).toISOString(),
		advisoryOnly: true,
		sector: input.sector,
		sectorLabel: input.sectorLabel,
		snapshot: input.snapshot,
		gaps: input.gaps,
	};
}

export function researchGapExportToCsv(payload: ResearchGapExport): string {
	const header = [
		"exported_at",
		"sector",
		"dataset_version",
		"geography_version",
		"geo_id",
		"geo_name",
		"indicator_code",
		"indicator_label",
		"status",
		"reason",
	];
	const escapeCell = (value: string | null) => {
		const text = value ?? "";
		return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
	};
	const rows = payload.gaps.map((gap) =>
		[
			payload.exportedAt,
			payload.sector,
			payload.snapshot.datasetVersion,
			payload.snapshot.geographyVersion,
			gap.geoId,
			gap.geoName,
			gap.indicatorCode,
			gap.indicatorLabel,
			gap.status,
			gap.reason,
		]
			.map(escapeCell)
			.join(","),
	);
	return `\uFEFF${header.join(",")}\r\n${rows.join("\r\n")}\r\n`;
}

function sensitivityReversals(scenarios: SensitivityScenario[]) {
	const reversals: SensitivitySummary["reversals"] = [];
	for (let index = 1; index < scenarios.length; index += 1) {
		const scenario = scenarios[index];
		const previous = scenarios[index - 1];
		if (previous.variedCriterion !== scenario.variedCriterion) continue;
		const from = previous.ranking[0];
		const to = scenario.ranking[0];
		if (from && to && from.id !== to.id) {
			reversals.push({
				fromId: from.id,
				fromName: from.name,
				toId: to.id,
				toName: to.name,
				criterion: scenario.variedCriterion,
				atWeight: scenario.weightByCriterion[scenario.variedCriterion],
			});
		}
	}
	return reversals;
}

export function summarizeSensitivityGrid(
	grid: SensitivityGridResult,
): SensitivitySummary {
	return {
		scenarios: grid.scenarios.map((scenario) => ({
			variedCriterion: scenario.variedCriterion,
			weights: scenario.weightByCriterion,
			winnerId: scenario.ranking[0]?.id ?? null,
			winnerName: scenario.ranking[0]?.name ?? null,
		})),
		reversals: sensitivityReversals(grid.scenarios),
	};
}

export function calculateSensitivityGrid(
	items: ReadonlyArray<{
		id: string;
		name: string;
		parts: ReadonlyArray<{ code: string; score: number }>;
	}>,
	criterionCodes: readonly string[],
	step = 5,
	baselineWeights: readonly number[] = criterionCodes.map(() => 1),
): SensitivityGridResult {
	const candidates = items.map((item) => ({
		id: item.id,
		name: item.name,
		scores: new Map(item.parts.map((part) => [part.code, part.score])),
	}));
	if (
		criterionCodes.length < 2 ||
		new Set(criterionCodes).size !== criterionCodes.length ||
		candidates.length < 2 ||
		new Set(candidates.map((item) => item.id)).size !== candidates.length ||
		!Number.isInteger(step) ||
		step <= 0 ||
		100 % step !== 0 ||
		baselineWeights.length !== criterionCodes.length ||
		baselineWeights.some((weight) => !isSurveyPercentage(weight)) ||
		!baselineWeights.some((weight) => weight > 0) ||
		candidates.some((item) =>
			criterionCodes.some(
				(code) => !isSurveyPercentage(item.scores.get(code) ?? null),
			),
		)
	) {
		return {
			steps: 0,
			scenarios: [],
			winnerCounts: {},
			stability: {},
			reversalThresholds: {},
		};
	}

	const scenarios: SensitivityScenario[] = [];
	const winnerCounts: Record<string, number> = {};
	const variedCodes =
		criterionCodes.length === 2 ? criterionCodes.slice(0, 1) : criterionCodes;
	for (const [variedIndex, variedCriterion] of variedCodes.entries()) {
		const otherBaseline = baselineWeights.reduce(
			(sum, weight, index) => (index === variedIndex ? sum : sum + weight),
			0,
		);
		for (let weight = 0; weight <= 100; weight += step) {
			const weights = criterionCodes.map((_, index) => {
				if (index === variedIndex) return weight;
				const share =
					otherBaseline > 0
						? baselineWeights[index] / otherBaseline
						: 1 / (criterionCodes.length - 1);
				return (100 - weight) * share;
			});
			const ranking = candidates
				.map((item) => ({
					id: item.id,
					name: item.name,
					score:
						criterionCodes.reduce(
							(sum, code, index) =>
								sum + (item.scores.get(code) as number) * weights[index],
							0,
						) / 100,
				}))
				.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
				.map((item, index) => ({ ...item, rank: index + 1 }));
			const winner = ranking[0].id;
			winnerCounts[winner] = (winnerCounts[winner] ?? 0) + 1;
			scenarios.push({
				variedCriterion,
				weightByCriterion: Object.fromEntries(
					criterionCodes.map((code, index) => [code, weights[index]]),
				),
				ranking,
			});
		}
	}
	const stability = Object.fromEntries(
		candidates.map((item) => [
			item.id,
			(winnerCounts[item.id] ?? 0) / scenarios.length,
		]),
	);
	const reversalThresholds = Object.fromEntries(
		sensitivityReversals(scenarios).map((reversal) => [
			criterionCodes.length === 2
				? `${reversal.fromId}>${reversal.toId}`
				: `${reversal.criterion}:${reversal.fromId}>${reversal.toId}`,
			reversal.atWeight,
		]),
	);
	return {
		steps: scenarios.length,
		scenarios,
		winnerCounts,
		stability,
		reversalThresholds,
	};
}

function validDemandAggregate(
	item: SurveyDemandAggregate,
	simulation: boolean,
) {
	const minimumSample =
		sectorScenarios[item.sector].evidencePolicy.minimumSampleSize;
	return (
		item.indicatorCode === "unmet_needs_rate" &&
		item.unit === "%" &&
		isSurveyPercentage(item.value) &&
		Boolean(
			item.studyId && item.questionId && item.questionCode && item.geoId,
		) &&
		Boolean(
			item.segment.trim() &&
				item.method.trim() &&
				item.definition.trim() &&
				item.source.trim(),
		) &&
		isSurveyDate(item.periodStart) &&
		isSurveyDate(item.periodEnd) &&
		item.periodStart <= item.periodEnd &&
		Number.isInteger(item.studySampleSize) &&
		item.studySampleSize >= minimumSample &&
		Number.isInteger(item.aggregateSampleSize) &&
		item.aggregateSampleSize >= 2 &&
		item.aggregateSampleSize <= item.studySampleSize &&
		Boolean(safeSourceUrl(item.sourceUrl)) &&
		(item.evidenceStatus === "verified" ||
			(simulation &&
				(item.evidenceStatus === "synthetic" ||
					item.evidenceStatus === "self_reported")))
	);
}

export function buildFixedReferenceCohort(
	aggregates: readonly SurveyDemandAggregate[],
	options: { simulation?: boolean } = {},
): FixedReferenceCohort {
	const cohorts = new Map<string, SurveyDemandAggregate[]>();
	for (const aggregate of aggregates) {
		const key = demandCohortKey(aggregate);
		const items = cohorts.get(key) ?? [];
		items.push(aggregate);
		cohorts.set(key, items);
	}
	// The caller supplies studies in release order. Geography selection never changes that order.
	for (const [cohortKey, items] of cohorts) {
		const first = items[0];
		const statuses = new Set(items.map((item) => item.evidenceStatus));
		const referenceGeoIds = [...new Set(items.map((item) => item.geoId))];
		const sampleSize = items.reduce(
			(total, item) => total + item.aggregateSampleSize,
			0,
		);
		if (
			referenceGeoIds.length < 2 ||
			referenceGeoIds.length !== items.length ||
			statuses.size !== 1 ||
			sampleSize > first.studySampleSize ||
			!items.every((item) =>
				validDemandAggregate(item, options.simulation === true),
			)
		) {
			continue;
		}
		const values = items.map((item) => item.value as number);
		return {
			status: "ready",
			cohortKey,
			mode: items.every((item) => item.evidenceStatus === "verified")
				? "verified"
				: "simulation",
			indicatorCode: first.indicatorCode,
			studyId: first.studyId,
			questionId: first.questionId,
			sector: first.sector,
			segment: first.segment,
			periodStart: first.periodStart,
			periodEnd: first.periodEnd,
			definition: first.definition,
			method: first.method,
			minimum: Math.min(...values),
			maximum: Math.max(...values),
			referenceGeoIds,
			reasons: [],
		};
	}
	return {
		status: "insufficient_evidence",
		referenceGeoIds: [],
		reasons: [
			"No compatible demand cohort with valid samples from at least two distinct provinces.",
		],
	};
}

export function calculateDemandAssessment(
	aggregates: readonly SurveyDemandAggregate[],
	reference: FixedReferenceCohort,
	options: {
		weight: number;
		selectedGeoIds: readonly string[];
		sector?: SectorId;
		segment?: string;
		simulation?: boolean;
	},
): DemandAssessment {
	const refuse = (reason: string): DemandAssessment => ({
		status: "insufficient_evidence",
		parts: [],
		score: null,
		reference,
		reasons: [...reference.reasons, reason],
	});
	if (
		reference.status !== "ready" ||
		(reference.mode === "simulation" && !options.simulation)
	) {
		return refuse("Fixed reference cohort unavailable.");
	}
	if (
		!isSurveyPercentage(options.weight) ||
		!isSurveyPercentage(reference.minimum) ||
		!isSurveyPercentage(reference.maximum) ||
		reference.minimum > reference.maximum
	) {
		return refuse("Invalid demand weight or reference bounds.");
	}
	if (
		!options.selectedGeoIds.length ||
		new Set(options.selectedGeoIds).size !== options.selectedGeoIds.length
	) {
		return refuse("Select distinct provinces for the demand assessment.");
	}
	if (
		(options.sector && options.sector !== reference.sector) ||
		(options.segment &&
			options.segment.trim().toLowerCase() !==
				reference.segment.trim().toLowerCase())
	) {
		return refuse("The demand cohort does not match the sector or segment.");
	}
	const byProvince = new Map<string, SurveyDemandAggregate[]>();
	for (const item of aggregates) {
		if (demandCohortKey(item) !== reference.cohortKey) continue;
		const rows = byProvince.get(item.geoId) ?? [];
		rows.push(item);
		byProvince.set(item.geoId, rows);
	}
	const { minimum, maximum } = reference;
	const range = maximum - minimum;
	const parts: DemandScorePart[] = [];
	for (const geoId of options.selectedGeoIds) {
		const rows = byProvince.get(geoId);
		const item = rows?.[0];
		if (
			!rows ||
			!item ||
			rows.length !== 1 ||
			!reference.referenceGeoIds.includes(geoId) ||
			!validDemandAggregate(item, options.simulation === true) ||
			!isSurveyPercentage(item.value) ||
			item.value < minimum ||
			item.value > maximum
		) {
			return refuse(
				"A selected province lacks a unique, valid aggregate in the fixed reference cohort.",
			);
		}
		const normalizedValue =
			range === 0 ? 50 : ((item.value - minimum) / range) * 100;
		parts.push({
			geoId,
			rawValue: item.value,
			normalizedValue,
			weight: options.weight,
			contribution: (normalizedValue * options.weight) / 100,
			formula:
				range === 0
					? "fixed reference: equal values use a neutral score of 50"
					: `fixed reference: (${item.value} - ${minimum}) / (${maximum} - ${minimum}) × 100 × ${options.weight}%`,
			provenance: item,
		});
	}
	return {
		status: "ready",
		mode: reference.mode,
		parts,
		score:
			parts.reduce((sum, part) => sum + part.contribution, 0) / parts.length,
		reference,
	};
}

export function calculateMarketEntryScore(
	macroResult: ReturnType<typeof calculateSectorScore>,
	demandAssessment: DemandAssessment | null,
	policy: {
		macroWeight: number;
		demandWeight: number;
		allowMacroScreening?: boolean;
	},
): MarketEntryScore {
	if (!macroResult.ok) {
		return {
			status: "insufficient_evidence",
			results: [],
			refusalReasons: macroResult.reasons.map((reason) => reason.code),
		};
	}
	if (
		!isSurveyPercentage(policy.macroWeight) ||
		!isSurveyPercentage(policy.demandWeight) ||
		policy.macroWeight <= 0 ||
		policy.demandWeight <= 0 ||
		policy.macroWeight + policy.demandWeight !== 100 ||
		!macroResult.results.length ||
		macroResult.results.some((item) => !isSurveyPercentage(item.score))
	) {
		return {
			status: "insufficient_evidence",
			results: [],
			refusalReasons: ["Score weights or macro scores are invalid."],
		};
	}
	if (
		demandAssessment?.status !== "ready" ||
		demandAssessment.mode !== "verified"
	) {
		const screening = policy.allowMacroScreening === true;
		return {
			status: screening ? "macro_screening" : "insufficient_evidence",
			results: screening
				? macroResult.results.map((item) => ({
						id: item.id,
						name: item.name,
						macroScore: item.score,
						demandScore: null,
						score: item.score,
						parts: item.parts,
					}))
				: [],
			refusalReasons:
				demandAssessment?.status === "insufficient_evidence"
					? demandAssessment.reasons
					: ["demand evidence unavailable"],
		};
	}
	if (
		demandAssessment.parts.some(
			(part) =>
				!isSurveyPercentage(part.normalizedValue) ||
				part.provenance.evidenceStatus !== "verified" ||
				part.weight !== policy.demandWeight,
		) ||
		new Set(demandAssessment.parts.map((part) => part.geoId)).size !==
			demandAssessment.parts.length ||
		demandAssessment.parts.length !== macroResult.results.length
	) {
		return {
			status: "insufficient_evidence",
			results: [],
			refusalReasons: ["Invalid demand scores or coverage."],
		};
	}
	const demandByGeo = new Map(
		demandAssessment.parts.map((part) => [part.geoId, part.normalizedValue]),
	);
	const results = macroResult.results
		.map((item) => {
			const demandScore = demandByGeo.get(item.id);
			if (demandScore === undefined) return null;
			return {
				id: item.id,
				name: item.name,
				macroScore: item.score,
				demandScore,
				score:
					(item.score * policy.macroWeight +
						demandScore * policy.demandWeight) /
					100,
				parts: item.parts,
			};
		})
		.filter((item): item is NonNullable<typeof item> => item !== null);
	if (results.length !== macroResult.results.length) {
		return {
			status: "insufficient_evidence",
			results: [],
			refusalReasons: ["demand coverage does not match macro score coverage"],
		};
	}
	return { status: "official", results, refusalReasons: [] };
}

/**
 * Convert the pre-NEXT-01 `available` state to the safest supported meaning.
 * Legacy data was not reviewed evidence, so it must not become official evidence
 * merely because it was saved before evidence classification was introduced.
 */
export function normalizeCustomerEvidence(evidence: Evidence): Evidence {
	if (evidence.isDemo) return { ...evidence, status: "synthetic" };
	return evidence.status === "available"
		? { ...evidence, status: "self_reported" }
		: evidence;
}

export function validateCustomerEvidence(
	evidence: Evidence,
	profileIds: readonly string[],
	policy: CustomerEvidencePolicy = {},
) {
	evidence = normalizeCustomerEvidence(evidence);
	const segment = Boolean(evidence.segment?.trim());
	const sampleSize = Boolean(
		evidence.sampleSize !== undefined &&
			Number.isFinite(evidence.sampleSize) &&
			Number.isInteger(evidence.sampleSize) &&
			evidence.sampleSize >= (policy.minimumSampleSize ?? 2),
	);
	const method = Boolean(evidence.method?.trim());
	const period = Boolean(
		evidence.period?.trim() &&
			((!evidence.periodStart && !evidence.periodEnd) ||
				(evidence.periodStart &&
					evidence.periodEnd &&
					isSurveyDate(evidence.periodStart) &&
					isSurveyDate(evidence.periodEnd) &&
					evidence.periodStart <= evidence.periodEnd)),
	);

	const source = Boolean(evidence.source?.trim());
	const sourceUrlRequired = evidence.status === "verified";
	const sourceUrlValid = Boolean(
		safeSourceUrl(evidence.sourceUrl?.trim() ?? null),
	);
	const coverage =
		profileIds.length > 0 &&
		profileIds.every((id) => evidence.geographyIds?.includes(id));
	const sector = Boolean(!policy.sector || evidence.sector === policy.sector);
	const segmentMatch = Boolean(
		!policy.segment ||
			!evidence.segment ||
			evidence.segment.trim().toLocaleLowerCase() ===
				policy.segment.trim().toLocaleLowerCase(),
	);
	const metadataValid =
		segment &&
		sampleSize &&
		method &&
		period &&
		source &&
		(!sourceUrlRequired || sourceUrlValid) &&
		coverage &&
		sector &&
		segmentMatch;
	const officialEligible = evidence.status === "verified" && metadataValid;
	const simulationEligible =
		(evidence.status === "self_reported" || evidence.status === "synthetic") &&
		metadataValid;

	const ok = officialEligible;

	return {
		ok,
		checks: {
			segment,
			sampleSize,
			method,
			period,
			source,
			sourceUrlValid,
			sourceUrlRequired,
			coverage,
			sector,
			segmentMatch,
		},
		metadataValid,
		officialEligible,
		simulationEligible,
	};
}

function validateComparableInputs(
	sectorCriteria: readonly CriterionDefinition[],
	profiles: Profile[],
	weights: number[],
	requireScoreEligible: boolean,
) {
	const reasons: ScoringReason[] = [];
	const ineligibleIndicators: MessageKey[] = [];

	if (
		profiles.length < 2 ||
		profiles.length > 3 ||
		new Set(profiles.map((p) => p.id)).size !== profiles.length
	) {
		reasons.push({ code: "retail.reasonSelect" });
	}
	if (
		profiles.some((p) => p.level !== "province") ||
		new Set(profiles.map((p) => p.geographyVersion)).size > 1
	) {
		reasons.push({ code: "retail.reasonSameRelease" });
	}
	if (
		weights.length !== sectorCriteria.length ||
		weights.some((w) => !Number.isFinite(w) || w < 0) ||
		Math.abs(weights.reduce((a, b) => a + b, 0) - 100) > 0.001
	) {
		reasons.push({ code: "retail.reasonWeights" });
	}

	const observations = sectorCriteria.map((criterion) =>
		profiles.map((profile) =>
			profile.observations.find((item) => item.indicator === criterion.code),
		),
	);

	observations.forEach((items, index) => {
		const criterion = sectorCriteria[index];
		const usable = items.filter(
			(item): item is NonNullable<typeof item> & { value: number } =>
				Boolean(
					item &&
						item.value !== null &&
						Number.isFinite(item.value) &&
						item.quality !== "unavailable",
				),
		);
		if (usable.length !== items.length) {
			reasons.push({
				code: "retail.reasonNoValue",
				criterion: criterion.labelKey,
			});
			return;
		}
		if (usable.some((item) => !item.scoreEligible)) {
			ineligibleIndicators.push(criterion.labelKey);
			if (requireScoreEligible) {
				reasons.push({
					code: "retail.reasonNotEligible",
					criterion: criterion.labelKey,
				});
			}
		}
		const first = usable[0];
		if (
			first &&
			usable.some(
				(item) =>
					item.source.id !== first.source.id ||
					item.dataset?.id !== first.dataset?.id ||
					item.datasetVersion !== first.datasetVersion ||
					item.periodStart !== first.periodStart ||
					item.periodEnd !== first.periodEnd ||
					item.unit !== first.unit ||
					item.scope !== first.scope ||
					item.definition !== first.definition,
			)
		) {
			reasons.push({
				code: "retail.reasonMismatch",
				criterion: criterion.labelKey,
			});
		}
	});

	return { reasons, observations, ineligibleIndicators };
}

function computeWeightedResults(
	sectorCriteria: readonly CriterionDefinition[],
	profiles: Profile[],
	weights: number[],
	observations: Array<Array<Profile["observations"][number] | undefined>>,
) {
	return profiles.map((profile, index) => {
		const parts = observations.map((items, criterionIndex) => {
			const item = items[index];
			const values = items.map((item) => item?.value ?? 0);
			const min = Math.min(...values);
			const max = Math.max(...values);
			const criterion = sectorCriteria[criterionIndex];
			const polarity = criterion.polarity ?? "higher";
			const normalized =
				max === min
					? 50
					: polarity === "lower"
						? (100 * (max - values[index])) / (max - min)
						: (100 * (values[index] - min)) / (max - min);
			return {
				label: criterion.label,
				labelKey: criterion.labelKey,
				value: values[index],
				normalized,
				weight: weights[criterionIndex],
				contribution: (normalized * weights[criterionIndex]) / 100,
				provenance: {
					geoId: profile.id,
					indicatorCode: criterion.code,
					value: item?.value ?? null,
					normalized,
					weight: weights[criterionIndex],
					contribution: (normalized * weights[criterionIndex]) / 100,
					period: item?.period ?? null,
					quality: item?.quality ?? "unavailable",
					source: item?.source?.publisher ?? null,
					sourceUrl: item?.source?.url ?? null,
					status: (item?.value === null || item?.value === undefined
						? "unavailable"
						: item.scoreEligible === false
							? "ineligible"
							: "verified") as ScoreProvenance["status"],
				},
			};
		});
		return {
			id: profile.id,
			name: profile.displayName,
			parts,
			score: parts.reduce((sum, part) => sum + part.contribution, 0),
		};
	});
}

export function calculateSectorMacroScore(
	sectorCriteria: readonly CriterionDefinition[],
	profiles: Profile[],
	weights: number[],
) {
	const { reasons, observations } = validateComparableInputs(
		sectorCriteria,
		profiles,
		weights,
		true,
	);
	if (reasons.length) return { ok: false as const, reasons };
	return {
		ok: true as const,
		results: computeWeightedResults(
			sectorCriteria,
			profiles,
			weights,
			observations,
		),
	};
}

export function calculateSectorScore(
	sectorCriteria: readonly CriterionDefinition[],
	profiles: Profile[],
	weights: number[],
	evidence: Evidence,
	evidencePolicy: CustomerEvidencePolicy = {},
) {
	const macro = calculateSectorMacroScore(sectorCriteria, profiles, weights);
	const evidenceCheck = validateCustomerEvidence(
		evidence,
		profiles.map((profile) => profile.id),
		evidencePolicy,
	);
	if (evidenceCheck.ok) return macro;
	return {
		ok: false as const,
		reasons: [
			...(macro.ok ? [] : macro.reasons),
			{ code: "retail.reasonEvidence" } satisfies ScoringReason,
		],
	};
}

export function calculateContextualRanking(
	sectorCriteria: readonly CriterionDefinition[],
	profiles: Profile[],
	weights: number[],
) {
	const { reasons, observations, ineligibleIndicators } =
		validateComparableInputs(sectorCriteria, profiles, weights, false);
	if (reasons.length) return { ok: false as const, reasons };

	const results = computeWeightedResults(
		sectorCriteria,
		profiles,
		weights,
		observations,
	).sort((left, right) => right.score - left.score);

	return {
		ok: true as const,
		exploratory: true as const,
		ineligibleIndicators,
		results,
	};
}

export function twoWayShare(a: number, b: number): [number, number] | null {
	if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) {
		return null;
	}
	const shareA = Math.round((a / (a + b)) * 100);
	return [shareA, 100 - shareA];
}

export function calculateRetailScore(
	profiles: Profile[],
	weights: number[],
	evidence: Evidence,
) {
	return calculateSectorScore(criteria, profiles, weights, evidence, {
		...sectorScenarios.retail.evidencePolicy,
		sector: "retail",
	});
}
