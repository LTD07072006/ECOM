import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
	buildScopeKey,
	createDefaultBrief,
	invalidateOutOfScopeConclusions,
	sanitizeBriefForUrl,
} from "../../src/features/hue/research-flow";
import {
	loadResearchFlowState,
	saveResearchFlowState,
} from "../../src/features/hue/research-flow/useResearchFlowState";

function storage(initial?: string) {
	let value = initial ?? null;
	let writes = 0;
	return {
		getItem: () => value,
		setItem: (_key: string, next: string) => {
			writes += 1;
			value = next;
		},
		writes: () => writes,
	};
}

const scope = {
	industry: "coffee",
	radiusKm: 1,
	wardCodes: ["w1"],
	centerIds: ["site-1"],
	datasetVersion: "data-v1",
};

describe("research flow integration bridge", () => {
	test("Compare wires A2, A4, A5 and the research PDF addon", () => {
		const source = readFileSync(
			resolve(process.cwd(), "src/features/hue/studies/Compare.tsx"),
			"utf8",
		);
		const normalized = source.replace(/\s+/g, " ");
		expect(normalized).toContain("<MarketDepthPanel");
		expect(normalized).toContain("<EvidenceDrawer");
		expect(normalized).toContain("evidenceSummary: compareEvidenceSummary");
		expect(normalized).toContain("productPriceVnd: researchBrief.productSpec");
		expect(normalized).toContain("maxOrdersPerDay: researchBrief.constraints");
		expect(source.indexOf('id="compare-map-stage"')).toBeLessThan(
			source.indexOf("<MarketDepthPanel"),
		);
	});

	test("invalidates a brief when the active scope changes", () => {
		const brief = createDefaultBrief(scope, "research-1");
		const changed = { ...scope, radiusKm: 2 };
		const next = invalidateOutOfScopeConclusions(brief, changed);
		expect(next.scopeKey).toBe(buildScopeKey(changed));
		expect(next.decision).toBe("defer_both");
		expect(next.productSpec.observedPriceVnd).toBeNull();
	});

	test("saves no local state when consent is off", () => {
		const store = storage();
		const state = {
			scopeKey: buildScopeKey(scope),
			brief: createDefaultBrief(scope, "research-1"),
			observations: [],
		};
		expect(saveResearchFlowState(store, state, false)).toBe(false);
		expect(store.writes()).toBe(0);
	});

	test("preserves an unknown storage version", () => {
		const store = storage(
			JSON.stringify({ version: 99, state: { stale: true } }),
		);
		const state = loadResearchFlowState(store, true);
		expect(state).toBeNull();
		expect(
			saveResearchFlowState(
				store,
				{
					scopeKey: buildScopeKey(scope),
					brief: createDefaultBrief(scope),
					observations: [],
				},
				true,
			),
		).toBe(false);
		expect(store.writes()).toBe(0);
	});

	test("share payload contains only the decision", () => {
		const brief = createDefaultBrief(scope, "research-1");
		const privateBrief = {
			...brief,
			decision: "prioritize_survey" as const,
			switchCondition: "private note",
			constraints: { ...brief.constraints, fixedCostVnd: 30_000_000 },
		};
		expect(sanitizeBriefForUrl(privateBrief)).toEqual({
			decision: "prioritize_survey",
		});
		expect(JSON.stringify(sanitizeBriefForUrl(privateBrief))).not.toContain(
			"30000000",
		);
	});
});
