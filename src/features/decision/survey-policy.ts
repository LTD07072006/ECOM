import { resolveNeedsWantsIndicator } from "./survey-framework";

export function isSurveyDate(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) {
		return false;
	}
	const date = new Date(`${value}T00:00:00.000Z`);
	return (
		Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
	);
}

export function isSurveyPercentage(value: number | null): value is number {
	return value !== null && Number.isFinite(value) && value >= 0 && value <= 100;
}

export function surveyIndicatorCode(questionCode: string): string {
	return (
		resolveNeedsWantsIndicator(questionCode)?.canonicalIndicatorCode ??
		questionCode
	);
}

type SurveySample = { geoId: string; optionLabel: string; sampleSize: number };

export function surveySampleIssueCode(
	rows: readonly SurveySample[],
	studySample: number,
	questionCode: string,
) {
	const spec = resolveNeedsWantsIndicator(questionCode);
	const singleOptionOnly = spec
		? !spec.allowMultipleOptionsPerProvince
		: surveyIndicatorCode(questionCode) === "unmet_needs_rate";
	const sampleByProvince = new Map<string, number>();
	const optionsByProvince = new Map<string, Set<string>>();
	for (const row of rows) {
		const geoId = row.geoId.toLowerCase();
		const existingSample = sampleByProvince.get(geoId);
		const options = optionsByProvince.get(geoId) ?? new Set<string>();
		const option = row.optionLabel.trim().toLowerCase();
		if (options.has(option) || (options.size && singleOptionOnly)) {
			return "duplicateAggregate";
		}
		if (existingSample !== undefined && existingSample !== row.sampleSize) {
			return "inconsistentSample";
		}
		sampleByProvince.set(geoId, row.sampleSize);
		options.add(option);
		optionsByProvince.set(geoId, options);
	}
	const total = [...sampleByProvince.values()].reduce(
		(sum, sample) => sum + sample,
		0,
	);
	return total > studySample ? "sampleExceedsStudy" : null;
}

export function surveySampleIssue(
	rows: readonly SurveySample[],
	studySample: number,
	questionCode: string,
) {
	const code = surveySampleIssueCode(rows, studySample, questionCode);
	const messages = {
		duplicateAggregate:
			"Duplicate aggregate for the same province and question.",
		inconsistentSample:
			"Rows for the same province must use the same sample size.",
		sampleExceedsStudy:
			"Combined province samples exceed the study sample size.",
	};
	return code ? messages[code] : null;
}

export function surveyEvidenceStatus(study: {
	isDemo: boolean;
	verifiedAt?: string | null;
}): "synthetic" | "self_reported" | "verified" {
	if (study.isDemo) return "synthetic";
	return study.verifiedAt ? "verified" : "self_reported";
}
