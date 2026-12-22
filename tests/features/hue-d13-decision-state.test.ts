import { beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Data } from "../../src/features/hue/model";
import {
	buildExecutiveSummary,
	buildSixQuestions,
	deriveSummaryDecision,
	resolveDeferBothReason,
} from "../../src/features/hue/research-flow/ExecutiveSummaryCard";
import {
	clearDecisionSnapshotsForTest,
	createDecisionSnapshot,
	diffDecisionSnapshots,
	snapshotEvidence,
} from "../../src/features/hue/research-flow/decision-log";
import { selectObservationMetrics } from "../../src/features/hue/research-flow/evidence-selector";
import {
	decisionKeyFrom,
	deriveDecisionState,
	deriveShortlistDecision,
	isStaleDecisionKey,
} from "../../src/features/hue/research-flow/decision-state";
import { evaluateCandidate } from "../../src/features/hue/research-flow/evaluation";
import { Compare } from "../../src/features/hue/studies/Compare";
import {
	demoCenters,
	type StudyScope,
} from "../../src/features/hue/studies/study";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const baseEvaluation = {
	gisScoreRaw: 70.1,
	priceVnd: 35_000,
	variableCostPerOrderVnd: 15_000,
	fixedCostVndPerMonth: 30_000_000,
	openDaysPerMonth: 30,
};

function evaluated(
	siteId: string,
	overrides: Partial<Parameters<typeof evaluateCandidate>[0]> = {},
) {
	const label = overrides.label ?? `${siteId.toUpperCase()} · ${siteId}`;
	return evaluateCandidate({
		...baseEvaluation,
		siteId,
		label,
		maxOrdersPerDay: 40,
		rentConfirmedByUser: true,
		confirmedRentVndMonth: 18_000_000,
		surveyed: true,
		...overrides,
	});
}

function verified(siteId: string, gisScoreRaw = 70.1) {
	return evaluated(siteId, {
		gisScoreRaw,
		maxOrdersPerDay: 80,
		demandOrdersPerMonth: 3200,
		sampleCount: 12,
		verificationChecks: {
			presence: "verified",
			price: "verified",
			rent: "verified",
			access: "verified",
			legal: "verified",
		},
	});
}

function shortlistCandidate(
	siteId: string,
	feasibilityStatus:
		| "deferred_capacity"
		| "deferred_constraint"
		| "undetermined"
		| "priority_survey"
		| "shortlisted",
	shortlistAction?: "keep" | "defer" | "reject",
) {
	return {
		siteId,
		label: `${siteId.toUpperCase()} · ${siteId}`,
		gisScoreRaw: 70,
		feasibilityStatus,
		recommendation: feasibilityStatus,
		nextAction: "Kiểm tra thực địa",
		reasonCodes: [feasibilityStatus],
		ownerAlias: null,
		todoStatus: "todo" as const,
		...(shortlistAction ? { shortlistAction } : {}),
	};
}

function snapshot(
	id: string,
	candidates: ReturnType<typeof shortlistCandidate>[],
	extra: Record<string, unknown> = {},
) {
	const value = createDecisionSnapshot({
		consent: true,
		researchId: "d13-research",
		snapshotId: id,
		scopeKey: "cafe:0.5",
		radiusKm: 0.5,
		datasetVersion: "hue-2026-test",
		formulaVersion: "hue-site-score.v2",
		weights: { demand: 40, competition: 35, access: 25 },
		candidates,
		newEvidenceNote: null,
		idempotencyKey: id,
		...extra,
	});
	if (!value) throw new Error("snapshot not saved");
	return value;
}

describe("D13 shared decision derivation — 0 / 1 / 2 / 3 states", () => {
	test("0 sites invites A or the A/B sample and never becomes defer-both", () => {
		const decision = deriveDecisionState({ locale: "vi", siteCount: 0 });
		expect(decision.phase).toBe("empty");
		expect(decision.deferBoth).toBe(false);
		expect(decision.deferAll).toBe(false);
		expect(decision.conditions).toEqual([]);

		const summary = buildExecutiveSummary({ locale: "vi", siteCount: 0 });
		expect(summary.decisionStatus).toBe("select_site");
		expect(summary.primaryAction).toContain("Chọn điểm A");
		expect(summary.primaryAction).toContain("A/B");
		expect(summary.primaryAction).not.toContain("Hoãn");
		expect(summary.nextStep.targetTab).toBe("compare");
		const questions = buildSixQuestions({ locale: "vi", siteCount: 0 });
		expect(questions[0]?.answer).not.toContain("Hoãn cả hai");
		expect(questions[0]?.answer).toContain("A/B");
		expect(summary.canDeclareRentReady).toBe(false);

		const en = buildExecutiveSummary({ locale: "en", siteCount: 0 });
		expect(en.decisionStatus).toBe("select_site");
		expect(en.primaryAction).toContain("Choose site A");
		expect(en.primaryAction).not.toContain("Defer both");
	});

	test("1 deferred site is evaluated alone, suggests B, and never says defer both", () => {
		const a = evaluated("a");
		expect(a.feasibilityStatus).toBe("deferred_capacity");
		const decision = deriveDecisionState({
			locale: "vi",
			siteCount: 1,
			siteEvaluations: [a],
		});
		expect(decision.phase).toBe("single");
		expect(decision.deferBoth).toBe(false);
		expect(decision.deferAll).toBe(false);
		expect(resolveDeferBothReason([a], "vi")).toBeNull();

		const summary = buildExecutiveSummary({
			locale: "vi",
			siteCount: 1,
			siteEvaluations: [a],
		});
		expect(summary.decisionStatus).toBe("single_site");
		expect(summary.primaryAction).toContain("đánh giá riêng");
		expect(summary.primaryAction).toContain("Gợi ý thêm điểm B");
		expect(summary.primaryAction).toContain("40");
		expect(summary.primaryAction).toContain("50");
		expect(summary.primaryAction).not.toContain("Hoãn cả hai");
		expect(summary.primaryAction).not.toContain("Tạm hoãn");
		for (const locale of ["vi", "en"] as const) {
			const questions = buildSixQuestions({
				locale,
				siteCount: 1,
				siteEvaluations: [a],
				publicReport: true,
			});
			expect(questions.map((q) => q.answer).join(" ")).not.toMatch(
				/\b(40|50)\b/,
			);
		}
		const questions = buildSixQuestions({
			locale: "vi",
			siteCount: 1,
			siteEvaluations: [a],
		});
		expect(questions[0]?.answer).not.toContain("Hoãn cả hai");
		expect(questions[0]?.answer).toContain("Gợi ý thêm điểm B");
		expect(questions[0]?.answer).toContain("chưa xếp hạng đôi");

		const en = buildExecutiveSummary({
			locale: "en",
			siteCount: 1,
			siteEvaluations: [a],
		});
		expect(en.decisionStatus).toBe("single_site");
		expect(en.primaryAction).toContain("Add site B");
		expect(en.primaryAction).not.toContain("Defer both");
	});

	test("2 deferred sites are defer-both; 3 deferred sites are defer-all with reasons", () => {
		const two = [evaluated("a"), evaluated("b")];
		const decisionTwo = deriveDecisionState({
			locale: "vi",
			siteCount: 2,
			siteEvaluations: two,
		});
		expect(decisionTwo.phase).toBe("defer_all");
		expect(decisionTwo.deferBoth).toBe(true);
		expect(decisionTwo.deferAll).toBe(true);
		const summaryTwo = buildExecutiveSummary({
			locale: "vi",
			siteCount: 2,
			siteEvaluations: two,
		});
		expect(summaryTwo.decisionStatus).toBe("defer_both");
		expect(summaryTwo.primaryAction).toContain("Hoãn cả hai");
		expect(summaryTwo.primaryAction).toContain("40");
		expect(summaryTwo.primaryAction).toContain("50");
		expect(
			buildSixQuestions({ locale: "vi", siteCount: 2, siteEvaluations: two })[0]
				?.answer,
		).toContain("40");

		const three = [evaluated("a"), evaluated("b"), evaluated("c")];
		const decisionThree = deriveDecisionState({
			locale: "vi",
			siteCount: 3,
			siteEvaluations: three,
		});
		expect(decisionThree.phase).toBe("defer_all");
		expect(decisionThree.deferBoth).toBe(true);
		expect(decisionThree.siteCount).toBe(3);
		const summaryThree = buildExecutiveSummary({
			locale: "vi",
			siteCount: 3,
			siteEvaluations: three,
		});
		expect(summaryThree.decisionStatus).toBe("defer_all");
		expect(summaryThree.primaryAction).toContain("Tạm hoãn");
		expect(summaryThree.primaryAction).toContain("A");
		expect(summaryThree.primaryAction).toContain("B");
		expect(summaryThree.primaryAction).toContain("C");

		const enTwo = buildExecutiveSummary({
			locale: "en",
			siteCount: 2,
			siteEvaluations: two,
		});
		expect(enTwo.decisionStatus).toBe("defer_both");
		expect(enTwo.primaryAction).toContain("Defer both");
	});

	test("2–3 sites missing roads or loading name the missing axis and do not defer", () => {
		const a = evaluated("a");
		const b = evaluated("b");
		const roadsMissing = buildExecutiveSummary({
			locale: "vi",
			siteCount: 2,
			siteEvaluations: [a, b],
			roadsLoaded: false,
		});
		expect(roadsMissing.decisionStatus).toBe("blocked_missing_layer");
		expect(roadsMissing.primaryAction).toContain("lớp đường");
		expect(roadsMissing.primaryAction).toContain("tải hoặc thử lại");
		expect(roadsMissing.primaryAction).not.toContain("Hoãn");
		expect(
			buildSixQuestions({
				locale: "vi",
				siteCount: 2,
				siteEvaluations: [a, b],
				roadsLoaded: false,
			})[0]?.status,
		).toBe("blocked");

		const loading = buildExecutiveSummary({
			locale: "vi",
			siteCount: 2,
			siteEvaluations: [],
			loading: true,
		});
		expect(loading.decisionStatus).toBe("blocked_missing_layer");
		expect(loading.primaryAction).toContain("đang tải lớp dữ liệu");
		expect(loading.primaryAction).toContain("thử lại");
		expect(loading.primaryAction).not.toContain("Hoãn");

		const en = buildExecutiveSummary({
			locale: "en",
			siteCount: 3,
			siteEvaluations: [a, b, evaluated("c")],
			poisLoaded: false,
		});
		expect(en.decisionStatus).toBe("blocked_missing_layer");
		expect(en.primaryAction).toContain("POI layer");
		expect(en.primaryAction).not.toContain("Defer");
	});

	test("GIS-ready sites with missing rent/survey show survey order and per-site conditions", () => {
		const a = evaluated("a", {
			gisScoreRaw: 59.9,
			maxOrdersPerDay: null,
			rentConfirmedByUser: false,
			confirmedRentVndMonth: null,
		});
		const b = evaluated("b", {
			gisScoreRaw: 72.4,
			maxOrdersPerDay: null,
			rentConfirmedByUser: false,
			confirmedRentVndMonth: null,
		});
		expect(a.feasibilityStatus).toBe("undetermined");
		expect(b.feasibilityStatus).toBe("undetermined");
		const decision = deriveSummaryDecision({
			locale: "vi",
			siteCount: 2,
			siteEvaluations: [a, b],
		});
		expect(decision.phase).toBe("prioritize_survey");
		expect(decision.deferBoth).toBe(false);
		expect(decision.surveyOrder).toEqual(["B · b", "A · a"]);
		expect(decision.conditions).toHaveLength(2);
		expect(decision.conditions[0]?.condition).toContain("công suất");
		expect(decision.conditions[0]?.condition).toContain("giá thuê");

		const summary = buildExecutiveSummary({
			locale: "vi",
			siteCount: 2,
			siteEvaluations: [a, b],
		});
		expect(summary.decisionStatus).toBe("prioritize_survey");
		expect(summary.primaryAction).toContain("B · b → A · a");
		expect(summary.primaryAction).toContain("Điều kiện cần bổ sung");
		expect(summary.primaryAction).toContain("A · a:");
		expect(summary.primaryAction).toContain("B · b:");
		expect(summary.primaryAction).not.toContain("Hoãn cả hai");
		expect(summary.canDeclareRentReady).toBe(false);

		const questions = buildSixQuestions({
			locale: "vi",
			siteCount: 2,
			siteEvaluations: [a, b],
		});
		expect(questions[0]?.answer).toContain("B · b → A · a");
		expect(questions[0]?.answer).toContain("Điều kiện cần bổ sung");
		expect(questions[5]?.triggers?.length).toBeGreaterThanOrEqual(2);

		const en = buildExecutiveSummary({
			locale: "en",
			siteCount: 2,
			siteEvaluations: [a, b],
		});
		expect(en.decisionStatus).toBe("prioritize_survey");
		expect(en.primaryAction).toContain("Conditions to add");
		expect(en.primaryAction).not.toContain("Defer both");
	});

	test("verified inputs show chosen/rejected reasons, risk, assumption, next step and reconsideration", () => {
		const a = verified("a", 72.1);
		const b = verified("b", 69.4);
		const c = evaluated("c", { maxOrdersPerDay: 40 });
		expect(a.feasibilityStatus).toBe("shortlisted");
		expect(c.feasibilityStatus).toBe("deferred_capacity");
		const decision = deriveSummaryDecision({
			locale: "vi",
			siteCount: 3,
			siteEvaluations: [a, b, c],
		});
		expect(decision.phase).toBe("verified_sufficient");
		expect(decision.selectedSiteIds).toEqual(["a", "b"]);
		expect(decision.rejectedSiteIds).toEqual(["c"]);

		const summary = buildExecutiveSummary({
			locale: "vi",
			siteCount: 3,
			siteEvaluations: [a, b, c],
			brief: {
				researchId: "d13",
				decision: "defer_both",
				targetCustomer: { description: "", isHypothesis: true },
				productSpec: {
					itemName: "",
					servingSize: "",
					channel: "",
					expectedPriceVnd: 35_000,
					observedPriceVnd: null,
				},
				constraints: {
					fixedCostVnd: 30_000_000,
					rentVndMonth: 18_000_000,
					otherFixedCostVndMonth: null,
					variableCostPerOrderVnd: 15_000,
					openDaysPerMonth: 30,
					maxOrdersPerDay: 40,
				},
				switchCondition: "Giá thuê > 25 triệu",
				scopeKey: "v1:test",
				updatedAt: "2026-12-22T00:00:00.000Z",
			},
		});
		expect(summary.decisionStatus).toBe("verified_sufficient");
		expect(summary.primaryAction).toContain("Lý do chọn/loại");
		expect(summary.primaryAction).toContain("rủi ro");
		expect(summary.primaryAction).toContain("Giả định");
		expect(summary.primaryAction).toContain("Bước tiếp theo");
		expect(summary.primaryAction).toContain("Điều kiện xem xét lại");
		expect(summary.primaryAction).toContain("Giá thuê > 25 triệu");
		expect(summary.primaryAction).toContain("C · c");
		expect(summary.primaryAction).not.toContain("Hoãn cả hai");
		expect(summary.canDeclareRentReady).toBe(false);

		const en = buildExecutiveSummary({
			locale: "en",
			siteCount: 3,
			siteEvaluations: [a, b, c],
		});
		expect(en.decisionStatus).toBe("verified_sufficient");
		expect(en.primaryAction).toContain("Risks");
		expect(en.primaryAction).toContain("Assumptions");
		expect(en.primaryAction).toContain("Next step");
		expect(en.primaryAction).toContain("Reconsider when");
	});

	test("stale decision keys change with industry, radius, site set and evidence while score stays equal", () => {
		const a = evaluated("a");
		const b = evaluated("b");
		const base = deriveDecisionState({
			locale: "vi",
			siteCount: 2,
			siteEvaluations: [a, b],
			industry: "cafe",
			radiusKm: 0.5,
		});
		const industry = deriveDecisionState({
			locale: "vi",
			siteCount: 2,
			siteEvaluations: [a, b],
			industry: "restaurant",
			radiusKm: 0.5,
		});
		const radius = deriveDecisionState({
			locale: "vi",
			siteCount: 2,
			siteEvaluations: [a, b],
			industry: "cafe",
			radiusKm: 1,
		});
		const three = deriveDecisionState({
			locale: "vi",
			siteCount: 3,
			siteEvaluations: [a, b, evaluated("c")],
			industry: "cafe",
			radiusKm: 0.5,
		});
		const changedEvidence = deriveDecisionState({
			locale: "vi",
			siteCount: 2,
			siteEvaluations: [a, verified("b", 70.1)],
			industry: "cafe",
			radiusKm: 0.5,
		});
		expect(
			new Set([
				base.key,
				industry.key,
				radius.key,
				three.key,
				changedEvidence.key,
			]).size,
		).toBe(5);
		expect(isStaleDecisionKey(base.key, base)).toBe(false);
		expect(isStaleDecisionKey(base.key, radius)).toBe(true);
		const reversed = deriveDecisionState({
			locale: "vi",
			siteCount: 2,
			siteEvaluations: [b, a],
			industry: "cafe",
			radiusKm: 0.5,
		});
		expect(reversed.key).toBe(base.key);
		expect(decisionKeyFrom({ a: 1 })).not.toBe(decisionKeyFrom({ a: 2 }));
	});
});

describe("D13 decision log — shared shortlist and stale/empty handling", () => {
	beforeEach(() => {
		clearDecisionSnapshotsForTest();
	});

	test("0 and 1 sites never save deferAll, even with legacy explicit true", () => {
		const zero = snapshot("none", []);
		expect(zero.deferAll).toBe(false);
		const one = snapshot("one", [shortlistCandidate("a", "deferred_capacity")]);
		expect(one.deferAll).toBe(false);
		const legacyOne = snapshot(
			"one-explicit",
			[shortlistCandidate("a", "deferred_capacity")],
			{ deferAll: true },
		);
		expect(legacyOne.deferAll).toBe(false);
	});

	test("2 deferred candidates derive snapshot deferAll; missing-data candidates prioritize survey instead", () => {
		const deferred = snapshot("two-deferred", [
			shortlistCandidate("a", "deferred_capacity", "defer"),
			shortlistCandidate("b", "deferred_capacity", "defer"),
		]);
		expect(deferred.deferAll).toBe(true);

		const missingData = snapshot("two-missing", [
			shortlistCandidate("a", "undetermined", "defer"),
			shortlistCandidate("b", "undetermined", "defer"),
		]);
		expect(missingData.deferAll).toBe(false);
		const derived = deriveShortlistDecision(missingData.candidates);
		expect(derived.phase).toBe("prioritize_survey");
		expect(derived.deferAll).toBe(false);

		const oneKeep = snapshot("two-keep", [
			shortlistCandidate("a", "shortlisted", "keep"),
			shortlistCandidate("b", "deferred_capacity", "defer"),
		]);
		expect(oneKeep.deferAll).toBe(false);
	});

	test("evidence change is recorded even when score and recommendation stay identical", () => {
		const baseEvidence = snapshotEvidence(
			selectObservationMetrics([], { minSample: 5 }),
		);
		const baseCandidate = {
			...shortlistCandidate("a", "priority_survey", "keep"),
			gisScoreRaw: 70.1,
			evidence: { ...baseEvidence, fingerprint: "v1" },
		};
		const before = createDecisionSnapshot({
			consent: true,
			researchId: "d13-evidence",
			snapshotId: "ev-before",
			scopeKey: "cafe:0.5",
			radiusKm: 0.5,
			datasetVersion: "v1",
			formulaVersion: "f1",
			weights: { demand: 40, competition: 35, access: 25 },
			candidates: [baseCandidate],
			newEvidenceNote: null,
			idempotencyKey: "d13-evidence-before",
		});
		const after = createDecisionSnapshot({
			consent: true,
			researchId: "d13-evidence",
			snapshotId: "ev-after",
			scopeKey: "cafe:0.5",
			radiusKm: 0.5,
			datasetVersion: "v1",
			formulaVersion: "f1",
			weights: { demand: 40, competition: 35, access: 25 },
			candidates: [
				{
					...baseCandidate,
					evidence: { ...baseCandidate.evidence, fingerprint: "v2" },
				},
			],
			newEvidenceNote: null,
			idempotencyKey: "d13-evidence-after",
		});
		if (!before || !after) throw new Error("evidence snapshots missing");
		const diff = diffDecisionSnapshots(before, after);
		expect(diff.changedSiteIds).toEqual(["a"]);
		expect(diff.recommendationUnchanged).toBe(true);
		expect(diff.siteDiffs[0]?.evidenceChanged).toBe(true);
		expect(diff.unchangedReason).toContain("Dữ liệu/bằng chứng");
	});
});

/* ---------------------------------------------------------- Compare UI */

function loadLayer(name: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(
			join(import.meta.dir, `../../public/hue/${name}.geojson`),
			"utf8",
		),
	) as GeoJSON.FeatureCollection;
}

const publishedData: Data = {
	version: "hue-d13-test",
	city: loadLayer("city"),
	wards: loadLayer("wards"),
	roads: loadLayer("roads"),
	pois: loadLayer("pois"),
	companies: loadLayer("companies"),
};

function renderCompare(
	locale: "vi" | "en",
	scope: StudyScope,
	data: Data = publishedData,
) {
	const element = createElement(Compare, {
		locale,
		onlineBasemap: false,
		data,
		scope,
		update: () => {},
		loadRoads: () => {},
	});
	return renderToStaticMarkup(
		createElement(
			LocaleProvider,
			{ locale } as ComponentProps<typeof LocaleProvider>,
			element,
		),
	);
}

describe("D13 Compare surfaces share the derived state", () => {
	test("0 sites shows a working prompt instead of an empty result table", () => {
		const html = renderCompare("vi", {
			wards: [],
			centers: [],
			industry: "cafe",
			radiusKm: 0.5,
		});
		expect(html).toContain('data-verdict-state="empty"');
		expect(html).toContain('data-decision-phase="empty"');
		expect(html).toContain('data-empty-comparison-prompt="true"');
		expect(html).toContain("Chọn điểm A");
		const verdict = html.slice(
			html.indexOf('class="study-compare-verdict"'),
			html.indexOf('class="study-compare-toolbar'),
		);
		expect(verdict).not.toContain("Hoãn cả hai");
	});

	test("1 site renders single evaluation and asks for B, not defer-both", () => {
		const html = renderCompare("vi", {
			wards: [],
			centers: [demoCenters[0]],
			industry: "cafe",
			radiusKm: 0.5,
		});
		expect(html).toContain('data-verdict-state="single"');
		expect(html).toContain('data-decision-phase="single"');
		expect(html).toContain("Thêm điểm B");
		const verdict = html.slice(
			html.indexOf('class="study-compare-verdict"'),
			html.indexOf('class="study-compare-toolbar'),
		);
		expect(verdict).not.toContain("Hoãn cả hai");
	});

	test("2 sites without roads names the missing layer and keeps load/retry CTA", () => {
		const noRoads: Data = {
			...publishedData,
			roads: undefined,
		};
		const html = renderCompare(
			"vi",
			{
				wards: ["19789"],
				centers: demoCenters,
				industry: "cafe",
				radiusKm: 0.5,
			},
			noRoads,
		);
		expect(html).toContain('data-verdict-state="roads-unloaded"');
		expect(html).toContain('data-decision-missing="true"');
		expect(html).toContain("Lớp còn thiếu");
		expect(html).toContain("Tải lớp đường");
		expect(html).toContain("Tải hoặc thử lại");
	});
});
