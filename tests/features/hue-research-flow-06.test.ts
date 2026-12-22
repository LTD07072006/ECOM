import { beforeEach, describe, expect, test } from "bun:test";
import {
	createDecisionSnapshot,
	diffDecisionSnapshots,
	listDecisionSnapshots,
} from "../../src/features/hue/research-flow/decision-log";
import { buildResearchReportAddon } from "../../src/features/hue/research-flow/report-addon";

const candidate = (status: "priority_survey" | "deferred_capacity") => ({
	siteId: "site-1",
	label: "A",
	gisScoreRaw: 82,
	feasibilityStatus: status,
	recommendation: status,
	nextAction: "Kiểm tra tại chỗ",
	reasonCodes: [status],
	ownerAlias: null,
	todoStatus: "todo" as const,
});
const input = (
	key: string,
	status: "priority_survey" | "deferred_capacity",
) => ({
	consent: true,
	researchId: "research-1",
	savedAt: key,
	scopeKey: "food:1",
	radiusKm: 1,
	datasetVersion: "v1",
	formulaVersion: "f1",
	weights: { gis: 1 },
	candidates: [candidate(status)],
	newEvidenceNote: null,
	idempotencyKey: key,
});

function saved(inputValue: ReturnType<typeof input>) {
	const snapshot = createDecisionSnapshot(inputValue);
	if (!snapshot) throw new Error("snapshot was not saved");
	return snapshot;
}

describe("A6 decision log and report addon", () => {
	beforeEach(() => {
		for (const snapshot of listDecisionSnapshots("research-1")) {
			/* unique keys keep append-only records isolated per test */ void snapshot;
		}
	});
	test("appends two snapshots and diffs a capacity decision", () => {
		const before = saved(input(`a6-before-${Date.now()}`, "priority_survey"));
		const after = saved(input(`a6-after-${Date.now()}`, "deferred_capacity"));
		expect(listDecisionSnapshots("research-1").length).toBeGreaterThanOrEqual(
			2,
		);
		expect(diffDecisionSnapshots(before, after)).toMatchObject({
			changedSiteIds: ["site-1"],
			deferredReasons: ["deferred_capacity"],
		});
	});
	test("idempotency key does not create a second record", () => {
		const key = `duplicate-${Date.now()}`;
		const first = createDecisionSnapshot(input(key, "priority_survey"));
		const second = createDecisionSnapshot(input(key, "deferred_capacity"));
		expect(second?.snapshotId).toBe(first?.snapshotId);
	});
	test("scope and weights changes are explicit", () => {
		const before = saved(
			input(`scope-before-${Date.now()}`, "priority_survey"),
		);
		const after = createDecisionSnapshot({
			...input(`scope-after-${Date.now()}`, "deferred_capacity"),
			scopeKey: "food:2",
			radiusKm: 2,
			weights: { gis: 0.5, customers: 0.5 },
		});
		expect(diffDecisionSnapshots(before, after)).toMatchObject({
			scopeChanged: true,
			weightsChanged: true,
		});
	});
	test("report addon is privacy-safe and fills missing questions honestly", () => {
		const addon = buildResearchReportAddon({
			includeFinance: false,
			sixQuestions: {},
		});
		expect(
			Object.values(addon.sixQuestions).every(
				(value) => value === "Chưa có dữ liệu",
			),
		).toBe(true);
		expect(JSON.stringify(addon)).not.toContain("GPS");
		expect(addon.limitations).toContain("968 cơ sở mẫu chưa xác minh");
	});
});
