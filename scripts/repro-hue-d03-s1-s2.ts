/**
 * Standalone red reproduction for D03:
 * S1: Sites A & B at 500m with 1 customer survey at A.
 * S2: Same sites & scope after adding 90 people / 15 min traffic at A.
 * Uses the exact candidate construction shape from `Compare.tsx`.
 *
 * Exits with code 1 when the diff erroneously reports no changes.
 */
import {
	createDecisionSnapshot,
	type DecisionCandidate,
	diffDecisionSnapshots,
	snapshotEvidence,
	type ShortlistAction,
} from "../src/features/hue/research-flow/decision-log";
import { evaluateCandidate } from "../src/features/hue/research-flow/evaluation";
import { selectObservationMetrics } from "../src/features/hue/research-flow/evidence-selector";
import type { PrimaryObservation } from "../src/features/hue/research-flow/surveys";

const scopeKey = "repro-hue-d03-500m";
const researchId = "repro-d03";
const datasetVersion = "repro-v1";
const formulaVersion = "repro-f1";
const weights = {
	demand: 0.4,
	competition: 0.35,
	access: 0.25,
};

const siteA = {
	siteId: "107.561601,16.453901",
	letter: "A",
	name: "Cà phê Chân Cầu",
	gisScoreRaw: 62.5,
};

const siteB = {
	siteId: "107.598345,16.469575",
	letter: "B",
	name: "Mọt",
	gisScoreRaw: 58.0,
};

function buildCandidates(
	trafficAtA: {
		people: number;
		durationMinutes: number;
	} | null,
): DecisionCandidate[] {
	return [siteA, siteB].map((site) => {
		const traffic = site.letter === "A" ? trafficAtA : null;
		const base = {
			researchId,
			siteId: site.siteId,
			observedAt: "2026-12-22",
			consentSaved: true,
			sourceType: "field" as const,
		};
		const observations: PrimaryObservation[] = [];
		if (site.letter === "A")
			observations.push({
				...base,
				kind: "customer",
				id: "survey",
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
			});
		if (traffic)
			observations.push({
				...base,
				kind: "traffic",
				id: "count",
				peopleCount: traffic.people,
				durationMinutes: traffic.durationMinutes,
				timeWindow: "08:00–08:15",
				direction: "east",
				weather: "sunny",
				standPoint: "A",
			});
		const ev = evaluateCandidate({
			siteId: site.siteId,
			label: site.letter,
			gisScoreRaw: site.gisScoreRaw,
			activeScopeKey: scopeKey,
			trafficPeoplePerWindow: traffic ? traffic.people : null,
			trafficDurationMinutes: traffic ? traffic.durationMinutes : null,
			surveyed: site.letter === "A",
			sampleCount: site.letter === "A" ? 1 : 0,
			evidence: { thinSample: true },
		});
		const defaultAction: ShortlistAction =
			ev.feasibilityStatus === "shortlisted" ||
			ev.feasibilityStatus === "priority_survey"
				? "keep"
				: "defer";
		return {
			siteId: site.siteId,
			label: `${site.letter} · ${site.name}`,
			gisScoreRaw: site.gisScoreRaw,
			feasibilityStatus: ev.feasibilityStatus,
			recommendation: ev.statusLabel,
			nextAction: ev.missingItems[0] ?? "Xác minh thực địa",
			reasonCodes: ev.reasonCodes,
			ownerAlias: null,
			todoStatus: "todo",
			shortlistAction: defaultAction,
			missingEvidence: ev.missingItems,
			evidence: snapshotEvidence(
				selectObservationMetrics(observations, { minSample: 5 }),
				ev,
			),
		};
	});
}

const s1 = createDecisionSnapshot({
	snapshotId: "s1",
	researchId,
	savedAt: "2026-12-22T12:00:00.000Z",
	scopeKey,
	datasetVersion,
	formulaVersion,
	weights,
	radiusKm: 0.5,
	candidates: buildCandidates(null),
	newEvidenceNote: "S1: 1 customer survey at A",
	idempotencyKey: "repro-d03-s1",
	consent: true,
});

const s2 = createDecisionSnapshot({
	snapshotId: "s2",
	researchId,
	savedAt: "2026-12-22T12:15:00.000Z",
	scopeKey,
	datasetVersion,
	formulaVersion,
	weights,
	radiusKm: 0.5,
	candidates: buildCandidates({ people: 90, durationMinutes: 15 }),
	newEvidenceNote: "S2: added 90/15 traffic observation at A",
	idempotencyKey: "repro-d03-s2",
	consent: true,
});

const diff = diffDecisionSnapshots(s1, s2);
console.log(
	JSON.stringify(
		{
			changedSiteIds: diff.changedSiteIds,
			siteDiffs: diff.siteDiffs,
			unchangedReason: diff.unchangedReason,
		},
		null,
		2,
	),
);

if (
	diff.changedSiteIds.length !== 1 ||
	diff.changedSiteIds[0] !== siteA.siteId ||
	!diff.siteDiffs.find((row) => row.siteId === siteA.siteId)?.evidenceChanged ||
	s2?.candidates[0]?.evidence?.traffic.perHour !== 360 ||
	diff.unchangedReason === "Không có thay đổi giữa hai lần đánh giá."
) {
	process.exit(1);
}
