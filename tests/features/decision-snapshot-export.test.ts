import { expect, test } from "bun:test";
import { buildDecisionSnapshotDraft } from "../../src/features/decision/decision-snapshot-export";

test("builds a reproducible snapshot draft from the displayed scenario", () => {
	const draft = buildDecisionSnapshotDraft({
		snapshotId: "00000000-0000-4000-8000-000000000001",
		createdAt: new Date("2026-11-28T00:00:00.000Z"),
		sector: "retail",
		provinceCodes: ["01", "79"],
		geographyVersions: ["vn-admin-2025", "vn-admin-2025"],
		datasetVersions: ["dataset-2025-q4", "dataset-2025-q4"],
		surveyRelease: "survey-retail-2025-q4",
		targetSegment: "Urban households",
		weights: [60, 40],
		resultStatus: "official",
		scores: [
			{ id: "01", score: 72.5 },
			{ id: "79", score: 68.1 },
		],
	});

	expect(draft).toEqual({
		snapshotId: "00000000-0000-4000-8000-000000000001",
		createdAt: "2026-11-28T00:00:00.000Z",
		formulaVersion: "market-entry-v1",
		datasetRelease: "dataset-2025-q4",
		geographyRelease: "vn-admin-2025",
		surveyRelease: "survey-retail-2025-q4",
		sector: "retail",
		filters: { provinceCodes: ["01", "79"], targetSegment: "Urban households" },
		weights: { criterion_0: 60, criterion_1: 40 },
		result: {
			status: "official",
			scores: [
				{ id: "01", score: 72.5 },
				{ id: "79", score: 68.1 },
			],
		},
	});
});
