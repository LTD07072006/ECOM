import { expect, test } from "bun:test";
import {
	buildScopeKey,
	createDefaultBrief,
	invalidateOutOfScopeConclusions,
	isBriefAlignedWithScope,
	loadBriefFromStorage,
	researchBriefStorageKey,
	resolveEffectiveFixedCostVnd,
	sanitizeBriefForUrl,
	saveBriefToStorage,
} from "../../src/features/hue/research-flow/brief";
import type {
	ResearchBrief,
	ResearchScope,
} from "../../src/features/hue/research-flow/types";

const scope: ResearchScope = {
	industry: "cafe",
	radiusKm: 0.5,
	wardCodes: ["19753", "19789"],
	centerIds: ["a", "b"],
	datasetVersion: "2026-12",
};
const defaultBrief = {
	...createDefaultBrief(scope, "phu-xuan"),
	updatedAt: "2026-12-22T00:00:00.000Z",
};
const filledBrief: ResearchBrief = {
	...defaultBrief,
	decision: "prioritize_survey",
	targetCustomer: { description: "Private location notes", isHypothesis: true },
	productSpec: {
		itemName: "Coffee",
		servingSize: "250 ml",
		channel: "Takeaway",
		expectedPriceVnd: 35_000,
		observedPriceVnd: 30_000,
	},
	constraints: {
		fixedCostVnd: 20_000_000,
		rentVndMonth: 12_000_000,
		otherFixedCostVndMonth: 8_000_000,
		variableCostPerOrderVnd: 12_000,
		openDaysPerMonth: 28,
		maxOrdersPerDay: 60,
	},
	switchCondition: "Private budget limit",
};

function memoryStore() {
	const map = new Map<string, string>();
	return {
		map,
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => void map.set(key, value),
	};
}

test("a new brief accepts a run ID or generates one and records its creation time", () => {
	const before = new Date().toISOString();
	const named = createDefaultBrief(scope, "phu-xuan");
	const generated = createDefaultBrief(scope);
	const otherRun = createDefaultBrief(scope);
	const after = new Date().toISOString();

	expect(named.researchId).toBe("phu-xuan");
	expect(generated.researchId).toBeTruthy();
	expect(otherRun.researchId).not.toBe(generated.researchId);
	for (const created of [named, generated, otherRun]) {
		expect(new Date(created.updatedAt).toISOString()).toBe(created.updatedAt);
		expect(created.updatedAt >= before && created.updatedAt <= after).toBe(
			true,
		);
	}
});

test("the scope key is versioned and stable across ward and center reordering", () => {
	const reordered = {
		...scope,
		wardCodes: [...scope.wardCodes].reverse(),
		centerIds: [...scope.centerIds].reverse(),
	};
	const key = buildScopeKey(scope);
	const originalOrder = structuredClone(reordered);
	expect(key).toMatch(/^v1:[\da-f]{16}$/);
	expect(buildScopeKey(reordered)).toBe(key);
	expect(reordered).toEqual(originalOrder);
	expect(invalidateOutOfScopeConclusions(filledBrief, reordered)).toBe(
		filledBrief,
	);
});

test("a Phú Xuân café brief at 500 m is misaligned at 1 km", () => {
	expect(isBriefAlignedWithScope(defaultBrief, scope)).toBe(true);
	expect(isBriefAlignedWithScope(defaultBrief, { ...scope, radiusKm: 1 })).toBe(
		false,
	);
});

test("changing the industry, wards, centers, or dataset clears old conclusions and finances", () => {
	const updatedAt = "2026-12-22T01:00:00.000Z";
	for (const nextScope of [
		{ ...scope, industry: "restaurant" },
		{ ...scope, wardCodes: ["19753"] },
		{ ...scope, centerIds: ["a"] },
		{ ...scope, datasetVersion: "2027-01" },
	]) {
		expect(isBriefAlignedWithScope(filledBrief, nextScope)).toBe(false);
		expect(
			invalidateOutOfScopeConclusions(filledBrief, nextScope, updatedAt),
		).toEqual({
			...defaultBrief,
			scopeKey: buildScopeKey(nextScope),
			updatedAt,
		});
	}
});

test("returning to the original scope after invalidation keeps the conclusions cleared", () => {
	const nextScope = { ...scope, radiusKm: 1 };
	const cleared = invalidateOutOfScopeConclusions(filledBrief, nextScope);
	expect(cleared).toEqual({
		...defaultBrief,
		scopeKey: buildScopeKey(nextScope),
	});
	expect(invalidateOutOfScopeConclusions(cleared, nextScope)).toBe(cleared);
	expect(invalidateOutOfScopeConclusions(cleared, scope)).toEqual(defaultBrief);
});

test("the URL payload excludes private notes and finances", () => {
	const payload = JSON.stringify(sanitizeBriefForUrl(filledBrief));
	expect(payload).toBe('{"decision":"prioritize_survey"}');
	for (const key of [
		"fixedCostVnd",
		"rentVndMonth",
		"otherFixedCostVndMonth",
		"variableCostPerOrderVnd",
		"switchCondition",
	]) {
		expect(payload).not.toContain(key);
	}
});

test("blank financial fields create and save a valid brief", () => {
	const store = memoryStore();
	expect(defaultBrief.constraints).toEqual({
		fixedCostVnd: null,
		rentVndMonth: null,
		otherFixedCostVndMonth: null,
		variableCostPerOrderVnd: null,
		openDaysPerMonth: null,
		maxOrdersPerDay: null,
	});
	expect(defaultBrief.productSpec.expectedPriceVnd).toBeNull();
	expect(defaultBrief.productSpec.observedPriceVnd).toBeNull();
	expect(saveBriefToStorage(() => store, defaultBrief, true)).toBe(true);
	expect(loadBriefFromStorage(() => store, true)).toEqual(defaultBrief);
});

test("legacy brief without rentVndMonth/otherFixedCostVndMonth stays valid and avoids double-counting", () => {
	const store = memoryStore();
	const legacyBrief = {
		...defaultBrief,
		constraints: {
			fixedCostVnd: 15_000_000,
			variableCostPerOrderVnd: 10_000,
			openDaysPerMonth: 26,
			maxOrdersPerDay: 50,
		},
	};
	store.map.set(
		researchBriefStorageKey,
		JSON.stringify({ version: 1, brief: legacyBrief }),
	);
	expect(loadBriefFromStorage(() => store, true)).toEqual(legacyBrief);
	expect(resolveEffectiveFixedCostVnd(legacyBrief.constraints)).toBe(
		15_000_000,
	);
	expect(resolveEffectiveFixedCostVnd(filledBrief.constraints)).toBe(
		20_000_000,
	);
});

test("storage without consent stays untouched and malformed storage reads as null", () => {
	const store = memoryStore();
	expect(saveBriefToStorage(() => store, defaultBrief, false)).toBe(false);
	expect(store.map.size).toBe(0);
	store.map.set(researchBriefStorageKey, "{not json");
	expect(loadBriefFromStorage(() => store, true)).toBeNull();
});

test("storage with an unknown version survives a read and attempted save", () => {
	const store = memoryStore();
	const unknownVersion = JSON.stringify({ version: 2, brief: defaultBrief });
	store.map.set(researchBriefStorageKey, unknownVersion);
	expect(loadBriefFromStorage(() => store, true)).toBeNull();
	expect(saveBriefToStorage(() => store, defaultBrief, true)).toBe(false);
	expect(store.map.get(researchBriefStorageKey)).toBe(unknownVersion);
});
