import type { EvaluationResult } from "./evaluation";

export type TodoStatus = "todo" | "checked" | "paused";

export type DecisionCandidate = {
	siteId: string;
	label: string | null;
	gisScoreRaw: number | null;
	feasibilityStatus: EvaluationResult["feasibilityStatus"];
	recommendation: string;
	nextAction: string;
	reasonCodes: readonly string[];
	ownerAlias: string | null;
	todoStatus: TodoStatus;
};

export type DecisionSnapshot = {
	snapshotId: string;
	researchId: string;
	savedAt: string;
	scopeKey: string;
	datasetVersion: string;
	formulaVersion: string;
	weights: Readonly<Record<string, number>>;
	radiusKm?: number | null;
	candidates: readonly DecisionCandidate[];
	newEvidenceNote: string | null;
	idempotencyKey: string;
};

export type DecisionLogInput = Omit<
	DecisionSnapshot,
	"snapshotId" | "savedAt"
> & {
	snapshotId?: string;
	savedAt?: string;
	consent: boolean;
};

export type SnapshotDiff = {
	scopeChanged: boolean;
	weightsChanged: boolean;
	datasetChanged: boolean;
	formulaChanged: boolean;
	changedSiteIds: string[];
	keptReasons: string[];
	deferredReasons: string[];
};

const memoryKey = Symbol.for("ecom.hueResearchDecisionLog");
type LogMemory = { snapshots: DecisionSnapshot[]; idempotency: Set<string> };

function memory(): LogMemory {
	const root = globalThis as Record<symbol, LogMemory | undefined>;
	if (!root[memoryKey])
		root[memoryKey] = { snapshots: [], idempotency: new Set() };
	return root[memoryKey];
}

function freezeSnapshot(snapshot: DecisionSnapshot): DecisionSnapshot {
	return Object.freeze({
		...snapshot,
		weights: Object.freeze({ ...snapshot.weights }),
		candidates: Object.freeze(
			snapshot.candidates.map((candidate) =>
				Object.freeze({
					...candidate,
					reasonCodes: Object.freeze([...candidate.reasonCodes]),
				}),
			),
		),
	});
}

export function createDecisionSnapshot(
	input: DecisionLogInput,
): DecisionSnapshot | null {
	if (!input.consent) return null;
	const log = memory();
	if (log.idempotency.has(input.idempotencyKey))
		return (
			log.snapshots.find(
				(item) => item.idempotencyKey === input.idempotencyKey,
			) ?? null
		);
	const snapshot = freezeSnapshot({
		...input,
		snapshotId:
			input.snapshotId ??
			`${input.researchId}-${Date.now()}-${log.snapshots.length + 1}`,
		savedAt: input.savedAt ?? new Date().toISOString(),
	});
	log.snapshots.push(snapshot);
	log.idempotency.add(snapshot.idempotencyKey);
	return snapshot;
}

export function listDecisionSnapshots(
	researchId?: string,
): readonly DecisionSnapshot[] {
	const snapshots = memory().snapshots.filter(
		(snapshot) => !researchId || snapshot.researchId === researchId,
	);
	return Object.freeze([...snapshots]);
}

export function deleteDecisionSnapshot(
	snapshotId: string,
	consent: boolean,
): boolean {
	if (!consent) return false;
	const log = memory();
	const index = log.snapshots.findIndex(
		(snapshot) => snapshot.snapshotId === snapshotId,
	);
	if (index < 0) return false;
	log.idempotency.delete(log.snapshots[index].idempotencyKey);
	log.snapshots.splice(index, 1);
	return true;
}

function candidateMap(
	snapshot: DecisionSnapshot,
): Map<string, DecisionCandidate> {
	return new Map(
		snapshot.candidates.map((candidate) => [candidate.siteId, candidate]),
	);
}

export function diffDecisionSnapshots(
	before: DecisionSnapshot | null,
	after: DecisionSnapshot | null,
): SnapshotDiff {
	if (!before || !after)
		return {
			scopeChanged: true,
			weightsChanged: false,
			datasetChanged: false,
			formulaChanged: false,
			changedSiteIds: [],
			keptReasons: [],
			deferredReasons: [],
		};
	const left = candidateMap(before);
	const right = candidateMap(after);
	const changedSiteIds: string[] = [];
	const keptReasons: string[] = [];
	const deferredReasons: string[] = [];
	for (const siteId of new Set([...left.keys(), ...right.keys()])) {
		const previous = left.get(siteId);
		const next = right.get(siteId);
		if (
			previous?.feasibilityStatus !== next?.feasibilityStatus ||
			previous?.gisScoreRaw !== next?.gisScoreRaw
		)
			changedSiteIds.push(siteId);
		if (next?.feasibilityStatus === "shortlisted")
			keptReasons.push(...(next.reasonCodes ?? []));
		if (
			next &&
			[
				"deferred_capacity",
				"deferred_constraint",
				"undetermined",
				"unranked_missing_data",
			].includes(next.feasibilityStatus)
		)
			deferredReasons.push(...(next.reasonCodes ?? []));
	}
	return {
		scopeChanged:
			before.scopeKey !== after.scopeKey || before.radiusKm !== after.radiusKm,
		weightsChanged:
			JSON.stringify(before.weights) !== JSON.stringify(after.weights),
		datasetChanged: before.datasetVersion !== after.datasetVersion,
		formulaChanged: before.formulaVersion !== after.formulaVersion,
		changedSiteIds: [...new Set(changedSiteIds)],
		keptReasons: [...new Set(keptReasons)],
		deferredReasons: [...new Set(deferredReasons)],
	};
}
