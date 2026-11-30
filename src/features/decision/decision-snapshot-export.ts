export const DECISION_FORMULA_VERSION = "market-entry-v1";

export function buildDecisionSnapshotDraft(input: {
	snapshotId: string;
	createdAt: Date;
	sector: "retail" | "manufacturing" | "logistics" | "enterprise";
	provinceCodes: string[];
	geographyVersions: string[];
	datasetVersions: string[];
	surveyRelease: string;
	targetSegment: string;
	weights: number[];
	resultStatus: "official" | "macro_screening" | "insufficient_evidence";
	scores: Array<{ id: string; score: number }>;
}) {
	const datasetRelease = [...input.datasetVersions].sort()[0] ?? "unavailable";
	const geographyRelease =
		[...input.geographyVersions].sort()[0] ?? "unavailable";
	return {
		snapshotId: input.snapshotId,
		createdAt: input.createdAt.toISOString(),
		formulaVersion: DECISION_FORMULA_VERSION,
		datasetRelease,
		geographyRelease,
		surveyRelease: input.surveyRelease,
		sector: input.sector,
		filters: {
			provinceCodes: [...input.provinceCodes],
			targetSegment: input.targetSegment,
		},
		weights: Object.fromEntries(
			input.weights.map((weight, index) => [`criterion_${index}`, weight]),
		),
		result: {
			status: input.resultStatus,
			scores: input.scores.map((score) => ({ ...score })),
		},
	};
}
