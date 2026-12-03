import { safeSourceUrl } from "../../lib/source-url";
import { getProfile } from "../geography/domain";
import type { Catalog, Profile } from "../geography/types";
import {
	buildFixedReferenceCohort,
	calculateSectorMacroScore,
	type SectorId,
	sectorScenarios,
} from "./model";
import {
	getStudyDisclosures,
	resolveNeedsWantsIndicator,
	type SegmentProfile,
} from "./survey-framework";
import {
	isSurveyDate,
	isSurveyPercentage,
	surveyEvidenceStatus,
	surveyIndicatorCode,
	surveySampleIssueCode,
} from "./survey-policy";

export type SurveyQualityRow = {
	id: string;
	geoId: string;
	provinceCode: string | null;
	provinceName: string | null;
	questionId: string;
	questionCode: string | null;
	optionLabel: string;
	sampleSize: number;
	valuePercent: number | null;
	unit: string;
	qualityStatus: "verified" | "supported" | "unavailable";
};

export type SurveyQualityInput = {
	studyId: string;
	sector: SectorId;
	code: string;
	periodStart: string;
	periodEnd: string;
	periodLabel: string;
	segment: string;
	segmentProfile?: SegmentProfile | null;
	method: string;
	sourceName: string;
	sourceUrl: string | null;
	sampleSize: number;
	isDemo: boolean;
	verifiedAt: string | null;
	publicationStatus: "draft" | "published" | "retired";
	rows: SurveyQualityRow[];
};

type RowIssue =
	| "invalidProvince"
	| "invalidQuestion"
	| "invalidSample"
	| "duplicateAggregate"
	| "inconsistentSample"
	| "sampleExceedsStudy"
	| "missingValue"
	| "invalidValue"
	| "noReference";

export function inspectSurveyData(study: SurveyQualityInput) {
	const minimumSample =
		sectorScenarios[study.sector].evidencePolicy.minimumSampleSize;
	const publicationIssues: Array<
		"emptyStudy" | "invalidPeriod" | "invalidStudySample" | "invalidRows"
	> = [];
	if (!study.rows.length) publicationIssues.push("emptyStudy");
	if (
		!isSurveyDate(study.periodStart) ||
		!isSurveyDate(study.periodEnd) ||
		study.periodStart > study.periodEnd
	) {
		publicationIssues.push("invalidPeriod");
	}
	if (!Number.isInteger(study.sampleSize) || study.sampleSize < 1) {
		publicationIssues.push("invalidStudySample");
	}
	const questions = new Map<string, SurveyQualityRow[]>();
	for (const row of study.rows) {
		const rows = questions.get(row.questionId) ?? [];
		rows.push(row);
		questions.set(row.questionId, rows);
	}
	const rowIssues = new Map<string, RowIssue[]>();
	let hasInvalidRows = false;
	for (const rows of questions.values()) {
		const questionCode = rows[0].questionCode ?? "";
		const provinces = new Map<string, SurveyQualityRow[]>();
		for (const row of rows) {
			const provinceRows = provinces.get(row.geoId) ?? [];
			provinceRows.push(row);
			provinces.set(row.geoId, provinceRows);
		}
		const totalIssue = surveySampleIssueCode(
			rows,
			study.sampleSize,
			questionCode,
		);
		for (const provinceRows of provinces.values()) {
			const sampleIssue = surveySampleIssueCode(
				provinceRows,
				study.sampleSize,
				questionCode,
			);
			for (const row of provinceRows) {
				const issues: RowIssue[] = [];
				if (!row.provinceCode) issues.push("invalidProvince");
				if (!row.questionCode || !row.optionLabel.trim())
					issues.push("invalidQuestion");
				if (
					!Number.isInteger(row.sampleSize) ||
					row.sampleSize < 1 ||
					row.sampleSize > study.sampleSize
				) {
					issues.push("invalidSample");
				}
				if (sampleIssue) issues.push(sampleIssue);
				if (totalIssue === "sampleExceedsStudy" && sampleIssue !== totalIssue)
					issues.push(totalIssue);
				if (row.valuePercent !== null && !isSurveyPercentage(row.valuePercent))
					issues.push("invalidValue");
				if (issues.length) hasInvalidRows = true;
				if (row.qualityStatus === "unavailable" || row.valuePercent === null)
					issues.push("missingValue");
				if (row.unit !== "%" && !issues.includes("invalidValue"))
					issues.push("invalidValue");
				if (row.sampleSize === 1 && !issues.includes("invalidSample"))
					issues.push("invalidSample");
				rowIssues.set(row.id, issues);
			}
		}
	}
	if (hasInvalidRows) publicationIssues.push("invalidRows");
	const sourceUrl = safeSourceUrl(study.sourceUrl);
	const reviewIssues: Array<
		| "invalidRows"
		| "lowSample"
		| "missingSource"
		| "missingMethod"
		| "synthetic"
		| "b2bMetricOnB2cSegment"
	> = [];
	if (
		publicationIssues.length ||
		[...rowIssues.values()].some((issues) => issues.length)
	)
		reviewIssues.push("invalidRows");
	if (study.sampleSize < minimumSample) reviewIssues.push("lowSample");
	if (!sourceUrl || !study.sourceName.trim())
		reviewIssues.push("missingSource");
	if (!study.method.trim() || !study.segment.trim())
		reviewIssues.push("missingMethod");
	if (study.isDemo) reviewIssues.push("synthetic");
	if (
		study.segmentProfile?.customerType === "b2c" &&
		study.rows.some(
			(row) =>
				row.questionCode &&
				resolveNeedsWantsIndicator(row.questionCode)?.code ===
					"B2B_SUPPLIER_CRITERIA",
		)
	) {
		reviewIssues.push("b2bMetricOnB2cSegment");
	}
	return {
		publicationIssues,
		reviewIssues,
		rowIssues,
		sourceUrl,
		minimumSample,
	};
}

function inspectMacroCriteria(
	sector: SectorId,
	profiles: Profile[],
	surveyYear: string,
) {
	const scenario = sectorScenarios[sector];
	const criteria = scenario.criteria.map((criterion) => ({
		code: criterion.code,
		label: criterion.labelKey,
		missing: [] as string[],
		unapproved: [] as string[],
		periodMismatch: [] as string[],
		incompatible: new Set<string>(),
	}));
	for (const item of criteria) {
		for (const profile of profiles) {
			const value = profile.observations.find(
				(observation) => observation.indicator === item.code,
			);
			if (
				!value ||
				!isFiniteObservation(value.value) ||
				value.quality === "unavailable"
			) {
				item.missing.push(profile.id);
			} else {
				if (!value.scoreEligible) item.unapproved.push(profile.id);
				if (surveyYear && value.period !== surveyYear)
					item.periodMismatch.push(profile.id);
			}
		}
	}
	const compatiblePairs: Array<[string, string]> = [];
	const wrongPeriod = new Set(
		criteria.flatMap((criterion) => criterion.periodMismatch),
	);
	const weights = scenario.defaultWeights.map(Number);
	for (const [index, first] of profiles.entries()) {
		for (const second of profiles.slice(index + 1)) {
			const result = calculateSectorMacroScore(
				scenario.criteria,
				[first, second],
				weights,
			);
			if (result.ok) {
				if (!wrongPeriod.has(first.id) && !wrongPeriod.has(second.id)) {
					compatiblePairs.push([first.id, second.id]);
				}
				continue;
			}
			for (const reason of result.reasons) {
				if (reason.code !== "retail.reasonMismatch") continue;
				const criterion = criteria.find(
					(item) => item.label === reason.criterion,
				);
				criterion?.incompatible.add(first.id).add(second.id);
			}
		}
	}
	return {
		criteria: criteria.map((criterion) => ({
			...criterion,
			incompatible: [...criterion.incompatible],
		})),
		compatiblePairs,
	};
}

function isFiniteObservation(value: number | null) {
	return value !== null && Number.isFinite(value);
}

export function buildSurveyQualityReport(
	study: SurveyQualityInput,
	catalog: Catalog,
	revision: string,
) {
	const { rows, ...metadata } = study;
	const validation = inspectSurveyData(study);
	const activeProvinces =
		catalog.mode === "database" && catalog.publicationStatus === "published"
			? catalog.geographies.filter((province) => province.level === "province")
			: [];
	const provinces = new Map(
		activeProvinces.map((province) => [
			province.id,
			{
				geoId: province.id,
				code: province.code,
				name: province.displayName,
				active: true,
			},
		]),
	);
	for (const row of rows) {
		if (!provinces.has(row.geoId)) {
			provinces.set(row.geoId, {
				geoId: row.geoId,
				code: row.provinceCode ?? "",
				name: row.provinceName ?? row.geoId,
				active: false,
			});
		}
	}
	const evidenceStatus = surveyEvidenceStatus(study);
	const demandRows = rows.filter(
		(row) =>
			row.questionCode &&
			surveyIndicatorCode(row.questionCode) === "unmet_needs_rate",
	);
	const demandRowIds = new Set(demandRows.map((row) => row.id));
	const reference = buildFixedReferenceCohort(
		demandRows
			.filter((row) => !validation.rowIssues.get(row.id)?.length)
			.map((row) => ({
				indicatorCode: "unmet_needs_rate",
				studyId: study.studyId,
				questionId: row.questionId,
				questionCode: row.questionCode ?? "",
				sector: study.sector,
				segment: study.segment,
				geoId: row.geoId,
				periodStart: study.periodStart,
				periodEnd: study.periodEnd,
				definition: row.optionLabel,
				method: study.method,
				studySampleSize: study.sampleSize,
				aggregateSampleSize: row.sampleSize,
				source: study.sourceName,
				sourceUrl: validation.sourceUrl,
				evidenceStatus:
					evidenceStatus === "verified" && row.qualityStatus !== "verified"
						? "self_reported"
						: evidenceStatus,
				value: row.valuePercent,
				unit: row.unit,
			})),
		{ simulation: evidenceStatus !== "verified" },
	);
	const referenceProvinces = new Set(reference.referenceGeoIds);
	const referenceRows = demandRows.filter(
		(row) =>
			reference.status === "ready" &&
			row.questionId === reference.questionId &&
			row.optionLabel === reference.definition &&
			referenceProvinces.has(row.geoId),
	);
	const referenceRowIds = new Set(referenceRows.map((row) => row.id));
	const includedProvinces = new Set(rows.map((row) => row.geoId));
	const profiles = activeProvinces.flatMap((province) => {
		if (!includedProvinces.has(province.id)) return [];
		const profile = getProfile(catalog, province.id);
		return profile ? [profile] : [];
	});
	const macro = inspectMacroCriteria(
		study.sector,
		profiles,
		isSurveyDate(study.periodStart) ? study.periodStart.slice(0, 4) : "",
	);
	const scoringIssues: Array<
		| "missingDemandQuestion"
		| "noDemandCohort"
		| "notVerified"
		| "catalogUnavailable"
		| "noMacroPair"
	> = [];
	if (!demandRows.length) scoringIssues.push("missingDemandQuestion");
	else if (
		reference.status !== "ready" ||
		profiles.filter((profile) => referenceProvinces.has(profile.id)).length < 2
	) {
		scoringIssues.push("noDemandCohort");
	}
	if (evidenceStatus !== "verified" || study.publicationStatus !== "published")
		scoringIssues.push("notVerified");
	if (!activeProvinces.length) scoringIssues.push("catalogUnavailable");
	else if (
		!macro.compatiblePairs.some(
			([first, second]) =>
				referenceProvinces.has(first) && referenceProvinces.has(second),
		)
	) {
		scoringIssues.push("noMacroPair");
	}
	const questionCodes = [
		...new Set(
			rows
				.map((row) => row.questionCode)
				.filter((code): code is string => Boolean(code)),
		),
	];
	const disclosures = getStudyDisclosures(questionCodes, study.segmentProfile);
	return {
		...metadata,
		revision,
		sourceUrl: validation.sourceUrl,
		evidenceStatus,
		disclosures,
		minimumSample: validation.minimumSample,
		publicationIssues: validation.publicationIssues,
		reviewIssues: validation.reviewIssues,
		scoringIssues,
		coverage: {
			version: activeProvinces[0]?.geographyVersion ?? null,
			total: activeProvinces.length,
			covered: activeProvinces.filter((province) =>
				includedProvinces.has(province.id),
			).length,
			referenceCovered: activeProvinces.filter((province) =>
				referenceProvinces.has(province.id),
			).length,
		},
		provinces: [...provinces.values()],
		rows: rows.map((row) => ({
			...row,
			issues: [
				...(validation.rowIssues.get(row.id) ?? []),
				...(demandRowIds.has(row.id) && !referenceRowIds.has(row.id)
					? ["noReference" as const]
					: []),
			],
		})),
		criteria: macro.criteria,
	};
}

export type SurveyQualityReport = ReturnType<typeof buildSurveyQualityReport>;
