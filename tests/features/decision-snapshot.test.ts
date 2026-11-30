import { expect, test } from "bun:test";
import {
	buildDecisionScenarioSnapshot,
	parseDecisionScenarioSnapshot,
} from "../../src/features/decision/decision-snapshot";

const input = {
	snapshotId: "scenario-2026-01",
	createdAt: new Date("2026-11-28T00:00:00.000Z"),
	formulaVersion: "market-entry-v1",
	datasetRelease: "release-2025",
	geographyRelease: "vn-admin-2025",
	surveyRelease: "survey-retail-2025-q4",
	sector: "retail" as const,
	filters: { provinceCodes: ["01", "79"], targetSegment: "Urban households" },
	weights: { RETAIL_TOTAL: 70, LABOR_FORCE: 30, unmet_needs_rate: 30 },
	result: { status: "official" as const, scores: [{ id: "01", score: 72.5 }] },
};

test("stores every reproducibility input and result in an immutable scenario snapshot", () => {
	const snapshot = buildDecisionScenarioSnapshot(input);
	expect(snapshot).toMatchObject({
		snapshotId: "scenario-2026-01",
		formulaVersion: "market-entry-v1",
		datasetRelease: "release-2025",
		geographyRelease: "vn-admin-2025",
		surveyRelease: "survey-retail-2025-q4",
		filters: input.filters,
		weights: input.weights,
		result: input.result,
	});
	expect(Object.isFrozen(snapshot)).toBe(true);
});

test("rejects a snapshot that is missing a release or has malformed JSON", () => {
	const snapshot = buildDecisionScenarioSnapshot(input);
	expect(parseDecisionScenarioSnapshot(JSON.stringify(snapshot))).toEqual(
		snapshot,
	);
	expect(
		parseDecisionScenarioSnapshot(
			JSON.stringify({ ...snapshot, surveyRelease: "" }),
		),
	).toBeNull();
	expect(parseDecisionScenarioSnapshot("not-json")).toBeNull();
});

test("keeps filters and weights as part of the replay identity", () => {
	const snapshot = buildDecisionScenarioSnapshot(input);
	const reopened = parseDecisionScenarioSnapshot(JSON.stringify(snapshot));
	expect(reopened?.filters).toEqual({
		provinceCodes: ["01", "79"],
		targetSegment: "Urban households",
	});
	expect(reopened?.weights).toEqual({
		RETAIL_TOTAL: 70,
		LABOR_FORCE: 30,
		unmet_needs_rate: 30,
	});
	expect(reopened?.formulaVersion).toBe("market-entry-v1");
});
