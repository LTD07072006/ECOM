import { beforeEach, describe, expect, test } from "bun:test";
import {
	clearDecisionSnapshotsForTest,
	compareOutcomeVsExpected,
	createDecisionSnapshot,
	createWeightVersion,
	decisionSnapshotsStorageKey,
	diffDecisionSnapshots,
	listDecisionSnapshots,
	loadDecisionSnapshotsFromStorage,
	loadOutcomesFromStorage,
	loadWeightVersionsFromStorage,
	type OutcomeRecord,
	saveDecisionSnapshotsToStorage,
	saveOutcomesToStorage,
	saveWeightVersionsToStorage,
} from "../../src/features/hue/research-flow/decision-log";
import { buildResearchReportAddon } from "../../src/features/hue/research-flow/report-addon";
import {
	loadResearchConsent,
	loadResearchFlowState,
	researchFlowConsentStorageKey,
	researchFlowStateStorageKey,
	saveResearchConsent,
	saveResearchFlowState,
} from "../../src/features/hue/research-flow/useResearchFlowState";

function createMemoryStorage() {
	const store = new Map<string, string>();
	let setItemCalls = 0;
	return {
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => {
			setItemCalls += 1;
			store.set(key, value);
		},
		removeItem: (key: string) => {
			store.delete(key);
		},
		getSetItemCalls: () => setItemCalls,
		raw: store,
	};
}

const candidate = (
	status: "priority_survey" | "deferred_capacity",
	overrides: Partial<{
		siteId: string;
		label: string;
		gisScoreRaw: number;
		shortlistAction: "keep" | "defer" | "reject";
		missingEvidence: string[];
		reconsiderCondition: string | null;
		strengths: string[];
		recommendation: string;
	}> = {},
) => ({
	siteId: overrides.siteId ?? "site-1",
	label: overrides.label ?? "A",
	gisScoreRaw: overrides.gisScoreRaw ?? 82,
	feasibilityStatus: status,
	recommendation: overrides.recommendation ?? status,
	nextAction: "Kiểm tra tại chỗ",
	reasonCodes: [status],
	ownerAlias: null,
	todoStatus: "todo" as const,
	shortlistAction: overrides.shortlistAction,
	missingEvidence: overrides.missingEvidence,
	reconsiderCondition: overrides.reconsiderCondition,
	strengths: overrides.strengths,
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
		clearDecisionSnapshotsForTest();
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

	test("scope and weights changes are explicit with comparability warning", () => {
		const before = saved(
			input(`scope-before-${Date.now()}`, "priority_survey"),
		);
		const after = createDecisionSnapshot({
			...input(`scope-after-${Date.now()}`, "deferred_capacity"),
			scopeKey: "food:2",
			radiusKm: 2,
			weights: { gis: 0.5, customers: 0.5 },
		});
		const diff = diffDecisionSnapshots(before, after);
		expect(diff).toMatchObject({
			scopeChanged: true,
			weightsChanged: true,
		});
		expect(diff.comparabilityWarning).toContain("phạm vi/bán kính");
	});

	test("B06: defer-all marks snapshot and report addon without unconditional rent recommendation", () => {
		const snapshot = createDecisionSnapshot({
			consent: true,
			researchId: "research-b06",
			scopeKey: "food:1",
			radiusKm: 1,
			datasetVersion: "v1",
			formulaVersion: "f1",
			weights: { gis: 1 },
			deferAll: true,
			candidates: [
				candidate("deferred_capacity", {
					siteId: "site-a",
					label: "A",
					shortlistAction: "defer",
					reconsiderCondition: "Khi giá thuê giảm dưới 12 triệu/tháng",
				}),
				candidate("deferred_capacity", {
					siteId: "site-b",
					label: "B",
					shortlistAction: "reject",
				}),
			],
			newEvidenceNote: null,
			idempotencyKey: "b06-defer-all",
		});
		expect(snapshot?.deferAll).toBe(true);
		const addon = buildResearchReportAddon({
			locale: "en",
			afterSnapshot: snapshot,
			includeFinance: false,
		});
		expect(addon.shortlistSummary).toMatchObject({
			keep: 0,
			defer: 1,
			reject: 1,
			deferAll: true,
		});
	});

	test("B07: evidence added only at B shows only B changed, history immutable, persists with consent", () => {
		const before = createDecisionSnapshot({
			consent: true,
			researchId: "research-b07",
			scopeKey: "food:1",
			radiusKm: 1,
			datasetVersion: "v1",
			formulaVersion: "f1",
			weights: { gis: 0.6, field: 0.4 },
			candidates: [
				candidate("priority_survey", {
					siteId: "A",
					label: "Site A",
					gisScoreRaw: 80,
					shortlistAction: "keep",
					missingEvidence: ["price"],
				}),
				candidate("priority_survey", {
					siteId: "B",
					label: "Site B",
					gisScoreRaw: 75,
					shortlistAction: "keep",
					missingEvidence: ["traffic"],
				}),
			],
			newEvidenceNote: null,
			idempotencyKey: "b07-before",
		});
		const after = createDecisionSnapshot({
			consent: true,
			researchId: "research-b07",
			scopeKey: "food:1",
			radiusKm: 1,
			datasetVersion: "v1",
			formulaVersion: "f1",
			weights: { gis: 0.6, field: 0.4 },
			candidates: [
				candidate("priority_survey", {
					siteId: "A",
					label: "Site A",
					gisScoreRaw: 80,
					shortlistAction: "keep",
					missingEvidence: ["price"],
				}),
				candidate("priority_survey", {
					siteId: "B",
					label: "Site B",
					gisScoreRaw: 75,
					shortlistAction: "keep",
					missingEvidence: [],
					strengths: ["Verified peak traffic"],
				}),
			],
			newEvidenceNote: "Added traffic observation at B",
			idempotencyKey: "b07-after",
		});
		if (!before || !after) throw new Error("snapshots missing");

		const diff = diffDecisionSnapshots(before, after);
		expect(diff.changedSiteIds).toEqual(["B"]);
		expect(diff.recommendationUnchanged).toBe(true);
		expect(diff.unchangedReason).toBeTruthy();
		expect(Object.isFrozen(before)).toBe(true);
		expect(before.candidates[1].missingEvidence).toEqual(["traffic"]);

		const storage = createMemoryStorage();
		expect(
			saveDecisionSnapshotsToStorage(storage, [before, after], false),
		).toBe(false);
		expect(storage.getSetItemCalls()).toBe(0);

		expect(saveDecisionSnapshotsToStorage(storage, [before, after], true)).toBe(
			true,
		);
		const reloaded = loadDecisionSnapshotsFromStorage(storage, true);
		expect(reloaded.length).toBe(2);
		expect(reloaded[1].snapshotId).toBe(after.snapshotId);

		// Unknown version must never be overwritten
		storage.raw.set(
			decisionSnapshotsStorageKey,
			JSON.stringify({ version: 99, items: [{ future: true }] }),
		);
		expect(saveDecisionSnapshotsToStorage(storage, [before], true)).toBe(false);
		expect(storage.raw.get(decisionSnapshotsStorageKey)).toContain(
			'"version":99',
		);
	});

	test("B08: not_opened is distinct from 0 orders and computes zero-safe deltas", () => {
		const notOpened: OutcomeRecord = {
			outcomeId: "out-0",
			researchId: "research-b08",
			snapshotId: "snap-1",
			siteId: "A",
			period: "2026-06",
			status: "not_opened",
			actualOrders: 0,
			actualRevenueVnd: 0,
			actualRentVnd: null,
			actualCostVnd: null,
			expectedOrders: 100,
			source: "plan",
			recordedAt: "2026-06-01T00:00:00.000Z",
		};
		const cmpNotOpened = compareOutcomeVsExpected(notOpened);
		expect(cmpNotOpened.mode).toBe("measurement_plan_only");
		expect(cmpNotOpened.zeroOrderRecorded).toBe(false);
		expect(cmpNotOpened.comparisons[0]).toMatchObject({
			metric: "orders",
			actual: null,
			delta: null,
			pctDiff: null,
			note: "not_opened",
		});

		const operatingZero: OutcomeRecord = {
			outcomeId: "out-1",
			researchId: "research-b08",
			snapshotId: "snap-1",
			siteId: "A",
			period: "2026-07",
			status: "operating",
			actualOrders: 0,
			actualRevenueVnd: 0,
			actualRentVnd: 15_000_000,
			actualCostVnd: 5_000_000,
			expectedOrders: 0,
			expectedRevenueVnd: 30_000_000,
			expectedRentVnd: 12_000_000,
			expectedCostVnd: 5_000_000,
			source: "POS",
			recordedAt: "2026-07-31T00:00:00.000Z",
		};
		const cmpZero = compareOutcomeVsExpected(operatingZero);
		expect(cmpZero.mode).toBe("compared");
		expect(cmpZero.zeroOrderRecorded).toBe(true);
		const ordersCmp = cmpZero.comparisons.find((c) => c.metric === "orders");
		expect(ordersCmp).toMatchObject({
			delta: 0,
			pctDiff: null,
			note: "zero_denominator",
		});
		const rentCmp = cmpZero.comparisons.find((c) => c.metric === "rentVnd");
		expect(rentCmp?.delta).toBe(3_000_000);
		expect(rentCmp?.pctDiff).toBeCloseTo(25, 4);
		expect(cmpZero.assumptionsToReview.length).toBeGreaterThanOrEqual(2);

		const operatingP2: OutcomeRecord = {
			outcomeId: "out-2",
			researchId: "research-b08",
			snapshotId: "snap-1",
			siteId: "A",
			period: "2026-08",
			status: "operating",
			actualOrders: 90,
			actualRevenueVnd: 27_000_000,
			actualRentVnd: 12_000_000,
			actualCostVnd: 5_000_000,
			expectedOrders: 100,
			expectedRevenueVnd: 30_000_000,
			expectedRentVnd: 12_000_000,
			expectedCostVnd: 5_000_000,
			source: "POS",
			recordedAt: "2026-08-31T00:00:00.000Z",
		};
		const storage = createMemoryStorage();
		expect(
			saveOutcomesToStorage(storage, [operatingZero, operatingP2], false),
		).toBe(false);
		expect(storage.getSetItemCalls()).toBe(0);
		expect(
			saveOutcomesToStorage(storage, [operatingZero, operatingP2], true),
		).toBe(true);
		expect(loadOutcomesFromStorage(storage, true)).toHaveLength(2);
	});

	test("weight versioning appends with explicit reason and persists with consent", () => {
		const v1 = createWeightVersion({
			researchId: "research-w",
			weights: { gis: 0.7, field: 0.3 },
			reason: "Initial baseline",
			versionId: "wv-1",
		});
		const v2 = createWeightVersion({
			researchId: "research-w",
			weights: { gis: 0.5, field: 0.5 },
			reason: "Higher confidence after fieldwork",
			previousVersionId: v1.versionId,
			versionId: "wv-2",
		});
		expect(v2.previousVersionId).toBe("wv-1");
		expect(v1.weights.gis).toBe(0.7);
		const storage = createMemoryStorage();
		expect(saveWeightVersionsToStorage(storage, [v1, v2], true)).toBe(true);
		expect(loadWeightVersionsFromStorage(storage, true)).toHaveLength(2);
	});

	test("consent and flow state helpers make zero setItem calls when consent is false and preserve unknown versions", () => {
		const storage = createMemoryStorage();
		saveResearchConsent(storage, false);
		expect(storage.getSetItemCalls()).toBe(0);
		expect(loadResearchConsent(storage)).toBe(false);

		saveResearchFlowState(
			storage,
			{ scopeKey: "food:1", brief: null, observations: [] },
			false,
		);
		expect(storage.getSetItemCalls()).toBe(0);

		saveResearchConsent(storage, true);
		expect(storage.raw.get(researchFlowConsentStorageKey)).toBe("true");
		expect(loadResearchConsent(storage)).toBe(true);

		storage.raw.set(
			researchFlowStateStorageKey,
			JSON.stringify({ version: 42, state: { scopeKey: "future" } }),
		);
		expect(
			saveResearchFlowState(
				storage,
				{ scopeKey: "food:1", brief: null, observations: [] },
				true,
			),
		).toBe(false);
		expect(loadResearchFlowState(storage, true)).toBeNull();
		expect(storage.raw.get(researchFlowStateStorageKey)).toContain(
			'"version":42',
		);
	});

	test("report addon is privacy-safe, locale-aware (VI/EN), and gates finance behind includeFinance", () => {
		const addonVi = buildResearchReportAddon({
			includeFinance: false,
			sixQuestions: {
				"Khảo sát đâu trước?": "Gần trường học, email test@example.com, GPS",
			},
			financeSummary: {
				monthlyRentVnd: 15_000_000,
				fixedCostVnd: 20_000_000,
			},
		});
		expect(addonVi.sixQuestions["Phục vụ ai?"]).toBe("Chưa có dữ liệu");
		expect(JSON.stringify(addonVi)).not.toContain("GPS");
		expect(JSON.stringify(addonVi)).not.toContain("test@example.com");
		expect(addonVi.financeIncluded).toBe(false);
		expect(addonVi.financeSummary).toBeNull();
		expect(addonVi.limitations.join(" ")).not.toMatch(
			/968|1.432.986|1.190.336/,
		);

		const addonEn = buildResearchReportAddon({
			locale: "en",
			includeFinance: true,
			sixQuestions: {},
			financeSummary: {
				monthlyRentVnd: 15_000_000,
				breakEvenOrdersPerDay: 42,
			},
		});
		expect(
			Object.values(addonEn.sixQuestions).every(
				(value) => value === "No data yet",
			),
		).toBe(true);
		expect(addonEn.limitations.join(" ")).not.toMatch(
			/968|1,432,986|1,190,336/,
		);
		expect(addonEn.financeIncluded).toBe(true);
		expect(addonEn.financeSummary?.monthlyRentVnd).toBe(15_000_000);
		expect(addonEn.outcomeSummary.mode).toBe("measurement_plan_only");
	});
});
