import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
	buildScopeKey,
	createDefaultBrief,
	invalidateOutOfScopeConclusions,
	resolveEffectiveFixedCostVnd,
	sanitizeBriefForUrl,
} from "../../src/features/hue/research-flow";
import {
	loadResearchConsent,
	loadResearchFlowState,
	saveResearchConsent,
	saveResearchFlowState,
} from "../../src/features/hue/research-flow/useResearchFlowState";

function storage(initial?: Record<string, string>) {
	const map = new Map<string, string>(Object.entries(initial ?? {}));
	let writes = 0;
	return {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, next: string) => {
			writes += 1;
			map.set(key, next);
		},
		removeItem: (key: string) => {
			map.delete(key);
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
	test("Compare wires TC1-TC6, unified persistence, real 4-group & checked competitor counts, and both PDF mounts", () => {
		const source = readFileSync(
			resolve(process.cwd(), "src/features/hue/studies/Compare.tsx"),
			"utf8",
		);
		const normalized = source.replace(/\s+/g, " ");
		// Core components mounted
		expect(normalized).toContain("<ExecutiveSummaryCard");
		expect(normalized).toContain("<MarketDepthPanel");
		expect(normalized).toContain("<EvidenceDrawer");
		expect(normalized).toContain("<VerificationPanel");
		expect(normalized).toContain("<DecisionHistoryPanel");
		// Map stage stays above ExecutiveSummaryCard and MarketDepthPanel
		expect(source.indexOf('id="compare-map-stage"')).toBeLessThan(
			source.indexOf("<ExecutiveSummaryCard"),
		);
		expect(source.indexOf('id="compare-map-stage"')).toBeLessThan(
			source.indexOf("<MarketDepthPanel"),
		);
		// Unified persistence via consent + useResearchFlowState
		expect(normalized).toContain("loadResearchConsent");
		expect(normalized).toContain("saveResearchConsent");
		expect(normalized).toContain("useResearchFlowState");
		// Shared 4-group POI definition & real checkedCompetitors (never broadGroupCount or countedCompetitorCount)
		expect(normalized).toContain(
			"sourceBucket(feature, scope.industry, allSources)",
		);
		expect(normalized).not.toContain(
			"customersFourGroupPoiCount: site.scoreResult.broadGroupCount",
		);
		expect(normalized).not.toContain(
			"customersFourGroupPoi: site.scoreResult.broadGroupCount",
		);
		expect(normalized).not.toContain(
			"checkedCompetitors: site.scoreResult.countedCompetitorCount",
		);
		expect(normalized).toContain("selectObservationMetrics(observations,");
		expect(normalized).toContain("selectResearchEvidenceSummary({");
		expect(normalized).toContain("discoveredOutsideMapCount");
		// Financial consistency between A4 MarketDepthPanel and A5 VerificationPanel
		expect(normalized).toContain("resolveSiteScenario(researchBrief, siteId)");
		expect(normalized).toContain(
			"fixedCostVnd: financials.effectiveFixedCostVnd",
		);
		expect(normalized).toContain(
			"demandOrdersPerMonth: financials.demandOrdersPerMonth",
		);
		expect(normalized).toContain(
			"breakEvenOrdersPerDay: sharedFinancials.breakEvenOrdersPerDay",
		);
		expect(normalized).toContain(
			"fixedCostVnd: sharedFinancials.effectiveFixedCostVnd",
		);
		// DecisionHistoryPanel real wiring
		expect(normalized).toContain(
			"returningFromFieldwork={returningFromFieldwork}",
		);
		expect(normalized).toContain("candidates={decisionCandidates}");
		expect(normalized).toContain("radiusKm={effectiveRadiusKm}");
		expect(normalized).toContain("onSaveWeightVersion=");
		expect(normalized).toContain("onShortlistChange=");
		expect(normalized).toContain("onAddOutcome=");
		// PDF addon parity on BOTH ExportPdf mounts
		const exportPdfMatches =
			source.match(/researchAddon=\{researchReportAddon\}/g) ?? [];
		expect(exportPdfMatches.length).toBeGreaterThanOrEqual(2);
		expect(normalized).toContain("evidenceSummary: compareEvidenceSummary");
		expect(normalized).toContain("buildTopOnlyResearchAddon(topRun, locale)");
		const topBuilder = readFileSync(
			resolve(process.cwd(), "src/features/hue/report/compare-snapshot.ts"),
			"utf8",
		)
			.split("export function buildTopOnlyResearchAddon(")[1]
			.split("function alignCombinedAddonWithTop")[0];
		expect(topBuilder).toContain("includeFinance: false");
		expect(topBuilder).not.toContain("currentCandidates");
	});

	test("Customers wires unified persistence, real evidence summary, and sample plan", () => {
		const source = readFileSync(
			resolve(process.cwd(), "src/features/hue/studies/Customers.tsx"),
			"utf8",
		);
		const normalized = source.replace(/\s+/g, " ");
		expect(normalized).toContain("loadResearchConsent");
		expect(normalized).toContain("saveResearchConsent");
		expect(normalized).toContain("useResearchFlowState");
		expect(normalized).toContain("createDefaultSamplePlan");
		expect(normalized).toContain("samplePlan={samplePlan}");
		expect(normalized).toContain("selectResearchEvidenceSummary({");
		expect(normalized).toContain("customersFourGroupPoiCount:");
		expect(normalized).toContain("mapPoiIds:");
	});

	test("Fieldwork wires unified persistence and privacy-safe return link without private costs/notes", () => {
		const source = readFileSync(
			resolve(process.cwd(), "src/features/hue/studies/Fieldwork.tsx"),
			"utf8",
		);
		const normalized = source.replace(/\s+/g, " ");
		expect(normalized).toContain("loadResearchConsent");
		expect(normalized).toContain("saveResearchConsent");
		expect(normalized).toContain("useResearchFlowState");
		expect(normalized).toContain("samplePlan={samplePlan}");
		expect(normalized).toContain("fieldworkReturnHref( scope,");
		expect(normalized).toContain("rf-fieldwork-return-link");
	});

	test("invalidates a brief when the active scope changes", () => {
		const brief = createDefaultBrief(scope, "research-1");
		const changed = { ...scope, radiusKm: 2 };
		const next = invalidateOutOfScopeConclusions(brief, changed);
		expect(next.scopeKey).toBe(buildScopeKey(changed));
		expect(next.decision).toBe("defer_both");
		expect(next.productSpec.observedPriceVnd).toBeNull();
	});

	test("resolves effective fixed cost without double-counting rent", () => {
		expect(
			resolveEffectiveFixedCostVnd({
				fixedCostVnd: 99_000_000,
				rentVndMonth: 12_000_000,
				otherFixedCostVndMonth: 8_000_000,
				variableCostPerOrderVnd: 10_000,
				openDaysPerMonth: 26,
				maxOrdersPerDay: 100,
			}),
		).toBe(20_000_000);
		expect(
			resolveEffectiveFixedCostVnd({
				fixedCostVnd: 15_000_000,
				rentVndMonth: null,
				otherFixedCostVndMonth: null,
				variableCostPerOrderVnd: 10_000,
				openDaysPerMonth: 26,
				maxOrdersPerDay: 100,
			}),
		).toBe(15_000_000);
	});

	test("saves no local state when consent is off and restores across reload when consent is on", () => {
		const store = storage();
		const state = {
			researchId: "shared-hue-research-1",
			scopeKey: buildScopeKey(scope),
			brief: createDefaultBrief(scope, "shared-hue-research-1"),
			observations: [],
			snapshots: [],
			outcomes: [],
			weightVersions: [],
		};
		expect(saveResearchFlowState(store, state, false)).toBe(false);
		expect(store.writes()).toBe(0);

		expect(saveResearchConsent(store, true)).toBe(true);
		expect(loadResearchConsent(store)).toBe(true);
		expect(saveResearchFlowState(store, state, true)).toBe(true);
		const restored = loadResearchFlowState(store, loadResearchConsent(store));
		expect(restored?.researchId).toBe("shared-hue-research-1");
		expect(restored?.scopeKey).toBe(buildScopeKey(scope));
	});

	test("preserves an unknown storage version", () => {
		const store = storage({
			"hue.research.flow.state": JSON.stringify({
				version: 99,
				state: { stale: true },
			}),
		});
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
