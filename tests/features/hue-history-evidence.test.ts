import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	createDecisionSnapshot,
	decisionContentKey,
	diffDecisionSnapshots,
	hasUpdatedEvidence,
	snapshotEvidence,
	type DecisionCandidate,
	type DecisionSnapshot,
} from "../../src/features/hue/research-flow/decision-log";
import {
	DecisionHistoryPanel,
	HistoryDiff,
} from "../../src/features/hue/research-flow/DecisionHistoryPanel";
import { selectObservationMetrics } from "../../src/features/hue/research-flow/evidence-selector";
import type { PrimaryObservation } from "../../src/features/hue/research-flow/surveys";
import {
	loadResearchFlowState,
	saveResearchFlowState,
} from "../../src/features/hue/research-flow/useResearchFlowState";

function site(siteId: string, people: number | null): DecisionCandidate {
	const base = {
		researchId: "history-test",
		siteId,
		sourceType: "field" as const,
		observedAt: "2026-12-22",
		consentSaved: true,
	};
	const rows: PrimaryObservation[] = [];
	if (siteId === "A")
		rows.push({
			...base,
			kind: "customer",
			id: "response",
			purpose: "Học tập",
			weeklyFrequency: 2,
			recentSpendVnd: 35000,
			willingnessToPayVnd: 40000,
			channel: null,
			tradeoffChoice: null,
			validCount: 1,
			askedCount: 1,
			samplingMethod: "fixture QA",
			dayType: "weekday",
			timeSlot: "morning",
			interviewSummaryNote: "private-note",
		});
	if (people !== null)
		rows.push({
			...base,
			kind: "traffic",
			id: "count",
			peopleCount: people,
			durationMinutes: 15,
			timeWindow: "08:00–08:15",
			direction: "east",
			weather: "sunny",
			standPoint: "A",
			anomalyNote: "private-note",
		});
	return {
		siteId,
		label: siteId,
		gisScoreRaw: siteId === "A" ? 70.1 : 59.9,
		rank: siteId === "A" ? 1 : 2,
		feasibilityStatus: "undetermined",
		recommendation: "Chưa đánh giá được",
		nextAction: "Kiểm tra",
		reasonCodes: ["missing"],
		todoStatus: "todo",
		ownerAlias: null,
		effectiveInputs: { maxOrdersPerDay: null },
		evidence: snapshotEvidence(
			selectObservationMetrics(rows, { minSample: 5 }),
		),
	};
}

function save(id: string, candidates: DecisionCandidate[]): DecisionSnapshot {
	const result = createDecisionSnapshot({
		researchId: "history-test",
		scopeKey: "500",
		radiusKm: 0.5,
		datasetVersion: "2026",
		formulaVersion: "v1",
		consent: true,
		idempotencyKey: `history-test-${id}`,
		snapshotId: id,
		candidates,
		weights: { demand: 40, competition: 35, access: 25 },
		newEvidenceNote: "same note",
	});
	if (!result) throw Error("Snapshot was not saved");
	return result;
}
function render(before: DecisionSnapshot, after: DecisionSnapshot) {
	return renderToStaticMarkup(
		createElement(HistoryDiff, { before, after, locale: "vi" }),
	);
}

test("D03 same-note S1/S2/S3 captures an edited traffic count at A, keeps B and original evidence immutable after reload", () => {
	const b = site("B", null);
	const first = save("h-s1", [site("A", null), b]);
	const measured = site("A", 90);
	const second = save("h-s2", [measured, b]);
	const third = save("h-s3", [site("A", 75), b]);
	if (measured.evidence) measured.evidence.traffic.people = 0;
	expect(second.candidates[0]?.evidence?.traffic.people).toBe(90);
	expect(Object.isFrozen(second.candidates[0]?.evidence?.traffic)).toBe(true);
	expect(JSON.stringify(second)).not.toContain("private-note");
	expect(decisionContentKey(second)).not.toBe(decisionContentKey(third));
	expect(decisionContentKey(third)).toBe(
		decisionContentKey({
			...third,
			candidates: [...third.candidates].reverse(),
		}),
	);
	expect(diffDecisionSnapshots(first, second).changedSiteIds).toEqual(["A"]);
	expect(
		diffDecisionSnapshots(second, third).siteDiffs.map(
			(row) => row.evidenceChanged,
		),
	).toEqual([true, false]);
	expect(diffDecisionSnapshots(second, third).recommendationUnchanged).toBe(
		true,
	);
	expect(render(first, second)).toContain(
		"Chưa đo → 90 lượt/15 phút (360 lượt/giờ)",
	);
	expect(render(first, second)).toContain("Phiếu hợp lệ: 1 → 1");
	expect(render(second, third)).toContain(
		"90 lượt/15 phút (360 lượt/giờ) → 75 lượt/15 phút (300 lượt/giờ)",
	);
	expect(render(second, third)).not.toContain("Không có thay đổi");
	let raw: string | null = null;
	const store = {
		getItem: () => raw,
		setItem: (_: string, value: string) => {
			raw = value;
		},
	};
	const state = {
		researchId: first.researchId,
		scopeKey: first.scopeKey,
		brief: null,
		observations: [],
		snapshots: [first, second, third],
	};
	expect(saveResearchFlowState(store, state, true)).toBe(true);
	const restored = loadResearchFlowState(store, true)?.snapshots;
	expect(restored?.[1]?.candidates[0]?.evidence?.traffic.perHour).toBe(360);
	expect(Object.isFrozen(restored?.[1]?.candidates[0]?.evidence?.traffic)).toBe(
		true,
	);
	expect(decisionContentKey(restored?.[2] ?? first)).toEqual(
		decisionContentKey(third),
	);
	expect(
		saveResearchFlowState(
			store,
			{
				...state,
				snapshots: restored?.filter((s) => s.snapshotId !== second.snapshotId),
			},
			true,
		),
	).toBe(true);
	expect(
		loadResearchFlowState(store, true)?.snapshots?.map((s) => s.snapshotId),
	).toEqual(["h-s1", "h-s3"]);
});

test("D03 legacy snapshots do not inherit evidence and a zero count is not unmeasured", () => {
	const a = site("A", null);
	const legacy = save("legacy", [{ ...a, evidence: undefined }]);
	const empty = save("h-none", [a]);
	const zero = save("h-zero", [site("A", 0)]);
	expect(render(legacy, zero)).toContain(
		"Phiên cũ chưa lưu đủ căn cứ để so sánh",
	);
	expect(render(legacy, zero)).not.toContain("Không có thay đổi");
	expect(render(empty, zero)).toContain(
		"Chưa đo → 0 lượt/15 phút (0 lượt/giờ)",
	);
	expect(hasUpdatedEvidence(empty, zero.candidates)).toBe(true);
	expect(hasUpdatedEvidence(legacy, zero.candidates)).toBe(false);
	expect(hasUpdatedEvidence(zero, zero.candidates)).toBe(false);
});

test("D03/D04 distinguish new evidence from a return URL, report blocked storage and avoid overwriting legacy data", () => {
	const first = save("h-initial", [site("A", null)]);
	const props = {
		researchId: first.researchId,
		snapshots: [first],
		consent: true,
		returningFromFieldwork: true,
		candidates: first.candidates,
	};
	expect(
		renderToStaticMarkup(createElement(DecisionHistoryPanel, props)),
	).not.toContain("Có dữ liệu thực địa mới");
	expect(
		renderToStaticMarkup(
			createElement(DecisionHistoryPanel, {
				...props,
				candidates: [site("A", 90)],
			}),
		),
	).toContain("Có dữ liệu thực địa mới");
	expect(
		renderToStaticMarkup(
			createElement(DecisionHistoryPanel, { ...props, storageError: true }),
		),
	).toContain("Không đọc hoặc ghi được bộ nhớ");
	let writes = 0;
	const state = {
		researchId: first.researchId,
		scopeKey: first.scopeKey,
		brief: null,
		observations: [],
		snapshots: [first],
	};
	for (const raw of [
		'{"version":99}',
		'{"version":2,"states":[{"scopeKey":"500","observations":[],"snapshots":[null]}]}',
		"broken",
	]) {
		const store = {
			getItem: () => raw,
			setItem: () => {
				writes++;
			},
		};
		expect(loadResearchFlowState(store, true)).toBeNull();
		expect(saveResearchFlowState(store, state, true)).toBe(false);
	}
	expect(writes).toBe(0);
	expect(
		saveResearchFlowState(
			{
				getItem: () => null,
				setItem: () => {
					throw Error("QuotaExceededError");
				},
			},
			state,
			true,
		),
	).toBe(false);
});

test("D03 compares inputs, GIS, shortlist, formula and membership independently of raw observations", () => {
	const a = site("A", 90);
	const first = save("h-group-1", [a, site("B", null)]);
	const second = save("h-group-2", [
		{
			...a,
			gisScoreRaw: 72,
			rank: 2,
			effectiveInputs: { maxOrdersPerDay: 40 },
			shortlistAction: "reject",
		},
		site("C", null),
	]);
	const diff = diffDecisionSnapshots(first, second);
	expect(diff.siteDiffs[0]).toMatchObject({
		gisChanged: true,
		inputsChanged: true,
		shortlistChanged: true,
		evidenceChanged: false,
		recommendationChanged: false,
	});
	expect(diff.siteDiffs.map((row) => row.change)).toEqual([
		"retained",
		"removed",
		"added",
	]);
	const revised = diffDecisionSnapshots(first, {
		...first,
		datasetVersion: "2027",
		formulaVersion: "v2",
	});
	expect(revised.comparabilityWarning).toContain("phiên bản công thức");
	expect(revised.unchangedReason).not.toContain("Không có thay đổi");
});
