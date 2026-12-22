import { expect, test } from "bun:test";
import {
	buildScopeKey,
	createDefaultBrief,
} from "../../src/features/hue/research-flow/brief";
import {
	buildEvidenceScopeKey,
	buildEvidenceSummary,
} from "../../src/features/hue/research-flow/evidence";
import {
	clearResearchFlowState,
	loadResearchFlowState,
	type ResearchFlowState,
	researchFlowStateStorageKey,
	saveResearchFlowState,
} from "../../src/features/hue/research-flow/useResearchFlowState";
import {
	demoCenters,
	fieldworkReturnHref,
	studyScope,
} from "../../src/features/hue/studies/study";

const scope = {
	industry: "cafe",
	radiusKm: 0.5,
	wardCodes: ["19753"],
	centerIds: demoCenters.map(
		({ lon, lat }) => `${lon.toFixed(6)},${lat.toFixed(6)}`,
	),
	datasetVersion: "release",
};
function memory() {
	const data = new Map<string, string>();
	return {
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => {
			data.set(key, value);
		},
		removeItem: (key: string) => {
			data.delete(key);
		},
	};
}

test("a v1 run survives 500 → 750 → 500 m and a second research ID in the same area", () => {
	const store = memory();
	const savedAt = "2026-06-01T09:00:00.000Z";
	const initial: ResearchFlowState = {
		researchId: "first",
		scopeKey: buildScopeKey(scope),
		brief: createDefaultBrief(scope, "first"),
		observations: [
			{
				id: "survey",
				researchId: "first",
				siteId: "A",
				kind: "traffic",
				observedAt: savedAt,
				sourceType: "field",
				consentSaved: true,
				timeWindow: "09:00",
				durationMinutes: 15,
				peopleCount: 90,
				standPoint: "A",
				weather: "sunny",
				direction: "east",
			},
		],
		snapshots: [
			{
				snapshotId: "decision",
				researchId: "first",
				savedAt,
				scopeKey: buildScopeKey(scope),
				datasetVersion: scope.datasetVersion,
				formulaVersion: "v1",
				weights: {},
				candidates: [],
				newEvidenceNote: null,
				idempotencyKey: "snapshot-1",
			},
		],
		outcomes: [
			{
				outcomeId: "outcome",
				researchId: "first",
				siteId: "A",
				snapshotId: "decision",
				period: "2026-06",
				status: "surveyed",
				source: "field",
				recordedAt: savedAt,
				actualOrders: null,
				actualRevenueVnd: null,
				actualRentVnd: null,
				actualCostVnd: null,
			},
		],
		weightVersions: [
			{
				versionId: "version",
				savedAt,
				weights: {},
				reason: "initial",
				previousVersionId: null,
			},
		],
		samplePlan: { target: 5 },
	};
	store.setItem(
		researchFlowStateStorageKey,
		JSON.stringify({ version: 1, state: initial }),
	);
	const otherKey = buildScopeKey({ ...scope, radiusKm: 0.75 });
	expect(loadResearchFlowState(store, true, otherKey)).toBeNull();
	expect(
		saveResearchFlowState(
			store,
			{
				researchId: "first",
				scopeKey: otherKey,
				observations: [],
				brief: null,
			},
			true,
		),
	).toBe(true);
	expect(loadResearchFlowState(store, true, initial.scopeKey)).toEqual(initial);
	expect(
		saveResearchFlowState(
			store,
			{
				researchId: "second",
				scopeKey: initial.scopeKey,
				observations: [],
				brief: null,
			},
			true,
		),
	).toBe(true);
	expect(loadResearchFlowState(store, true, initial.scopeKey)?.researchId).toBe(
		"second",
	);
	expect(loadResearchFlowState(store, true, initial.scopeKey, "first")).toEqual(
		initial,
	);
	expect(
		loadResearchFlowState(store, false, initial.scopeKey, "first"),
	).toBeNull();
	clearResearchFlowState(store);
	expect(store.getItem(researchFlowStateStorageKey)).toBeNull();
});

test("returning from Fieldwork keeps A/B, wards and radius without exposing unrelated inputs", () => {
	const study = {
		industry: "cafe" as const,
		radiusKm: 0.75,
		centers: demoCenters,
		wards: ["19753"],
	};
	const shared = new URLSearchParams({
		survey: demoCenters.map(({ lon, lat }) => `${lon},${lat}`).join(";"),
		note: "private",
		rent: "999",
	});
	const href = fieldworkReturnHref(study, shared.toString());
	expect(href).not.toContain("private");
	expect(href).not.toContain("999");
	expect(studyScope(href.split("?")[1])).toEqual(study);
	const local = fieldworkReturnHref(study, null);
	expect(local).not.toContain("survey");
	expect(studyScope(local.split("?")[1], study)).toEqual(study);
});

test("evidence uses brief scope, treating another center as stale even within one ward", () => {
	const key = buildScopeKey(scope);
	expect(buildEvidenceScopeKey(scope)).toBe(key);
	expect(
		buildEvidenceScopeKey({
			...scope,
			centerIds: [...scope.centerIds].reverse(),
		}),
	).toBe(key);
	const site = {
		siteId: "site",
		name: "A",
		scopeKey: key,
		customer: { observed: true, validResponses: 4, topPurpose: "study" },
	};
	const summary = buildEvidenceSummary({ locale: "en", scope, sites: [site] });
	const changed = buildEvidenceSummary({
		locale: "en",
		scope: { ...scope, centerIds: scope.centerIds.slice(1) },
		sites: [site],
	});
	expect(
		summary.sites.site.rows.some(
			(row) => row.evidenceKind === "observed" && row.sampleSize === 4,
		),
	).toBe(true);
	expect(
		changed.sites.site.rows.some(
			(row) => row.evidenceKind === "observed" && row.sampleSize === 4,
		),
	).toBe(false);
});
