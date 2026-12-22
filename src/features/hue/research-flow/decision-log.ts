import type { EvaluationResult } from "./evaluation";

export type TodoStatus = "todo" | "checked" | "paused";

export type ShortlistAction = "keep" | "defer" | "reject";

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
	shortlistAction?: ShortlistAction;
	missingEvidence?: readonly string[];
	reconsiderCondition?: string | null;
	strengths?: readonly string[];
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
	deferAll?: boolean;
	weightVersionId?: string | null;
};

export type DecisionLogInput = Omit<
	DecisionSnapshot,
	"snapshotId" | "savedAt"
> & {
	snapshotId?: string;
	savedAt?: string;
	consent: boolean;
};

export type SiteSnapshotDiff = {
	siteId: string;
	label: string | null;
	gisScoreBefore: number | null;
	gisScoreAfter: number | null;
	feasibilityBefore: EvaluationResult["feasibilityStatus"] | null;
	feasibilityAfter: EvaluationResult["feasibilityStatus"] | null;
	shortlistBefore: ShortlistAction | null;
	shortlistAfter: ShortlistAction | null;
	recommendationBefore: string | null;
	recommendationAfter: string | null;
	evidenceChanged: boolean;
	recommendationChanged: boolean;
};

export type SnapshotDiff = {
	scopeChanged: boolean;
	weightsChanged: boolean;
	datasetChanged: boolean;
	formulaChanged: boolean;
	changedSiteIds: string[];
	keptReasons: string[];
	deferredReasons: string[];
	siteDiffs: readonly SiteSnapshotDiff[];
	recommendationUnchanged: boolean;
	unchangedReason: string | null;
	comparabilityWarning: string | null;
};

export type WeightVersionRecord = {
	versionId: string;
	researchId?: string;
	savedAt: string;
	weights: Readonly<Record<string, number>>;
	reason: string;
	previousVersionId: string | null;
};

export type OutcomeStatus = "not_opened" | "surveyed" | "operating";

export type OutcomeRecord = {
	outcomeId: string;
	researchId: string;
	snapshotId: string;
	siteId: string;
	period: string;
	status: OutcomeStatus;
	actualOrders: number | null;
	actualRevenueVnd: number | null;
	actualRentVnd: number | null;
	actualCostVnd: number | null;
	expectedOrders?: number | null;
	expectedRevenueVnd?: number | null;
	expectedRentVnd?: number | null;
	expectedCostVnd?: number | null;
	source: string;
	anonymousNote?: string | null;
	recordedAt: string;
};

export type OutcomeMetricKey = "orders" | "revenueVnd" | "rentVnd" | "costVnd";

export type OutcomeMetricComparison = {
	metric: OutcomeMetricKey;
	expected: number | null;
	actual: number | null;
	delta: number | null;
	pctDiff: number | null;
	note:
		| "ok"
		| "not_opened"
		| "missing_expected"
		| "missing_actual"
		| "zero_denominator";
};

export type OutcomeComparison = {
	outcomeId: string;
	status: OutcomeStatus;
	mode: "measurement_plan_only" | "compared";
	zeroOrderRecorded: boolean;
	comparisons: readonly OutcomeMetricComparison[];
	assumptionsToReview: readonly string[];
};

export const decisionSnapshotsStorageKey = "hue.research.decisions.v1";
export const outcomesStorageKey = "hue.research.outcomes.v1";
export const weightVersionsStorageKey = "hue.research.weight_versions.v1";

const STORAGE_VERSION = 1;

type BasicStorage = Pick<Storage, "getItem" | "setItem">;

const memoryKey = Symbol.for("ecom.hueResearchDecisionLog");
type LogMemory = { snapshots: DecisionSnapshot[]; idempotency: Set<string> };

function memory(): LogMemory {
	const root = globalThis as Record<symbol, LogMemory | undefined>;
	if (!root[memoryKey])
		root[memoryKey] = { snapshots: [], idempotency: new Set() };
	return root[memoryKey];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function normalizeStringArray(values?: readonly string[]): readonly string[] {
	return Object.freeze([...(values ?? [])]);
}

function arraysEqual(
	left?: readonly string[],
	right?: readonly string[],
): boolean {
	const a = left ?? [];
	const b = right ?? [];
	if (a.length !== b.length) return false;
	return a.every((item, index) => item === b[index]);
}

function defaultShortlistAction(
	candidate: DecisionCandidate | undefined,
): ShortlistAction | null {
	if (!candidate) return null;
	if (candidate.shortlistAction) return candidate.shortlistAction;
	if (
		candidate.feasibilityStatus === "shortlisted" ||
		candidate.feasibilityStatus === "priority_survey"
	) {
		return "keep";
	}
	return "defer";
}

function freezeSnapshot(snapshot: DecisionSnapshot): DecisionSnapshot {
	return Object.freeze({
		...snapshot,
		weights: Object.freeze({ ...snapshot.weights }),
		candidates: Object.freeze(
			snapshot.candidates.map((candidate) =>
				Object.freeze({
					...candidate,
					reasonCodes: normalizeStringArray(candidate.reasonCodes),
					missingEvidence: candidate.missingEvidence
						? normalizeStringArray(candidate.missingEvidence)
						: undefined,
					strengths: candidate.strengths
						? normalizeStringArray(candidate.strengths)
						: undefined,
				}),
			),
		),
	});
}

export function clearDecisionSnapshotsForTest(): void {
	const log = memory();
	log.snapshots.length = 0;
	log.idempotency.clear();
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
	const { consent: _consent, ...rest } = input;
	const snapshot = freezeSnapshot({
		...rest,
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

export function createWeightVersion(input: {
	researchId?: string;
	weights: Readonly<Record<string, number>>;
	reason: string;
	previousVersionId?: string | null;
	versionId?: string;
	savedAt?: string;
}): WeightVersionRecord {
	const savedAt = input.savedAt ?? new Date().toISOString();
	return Object.freeze({
		versionId: input.versionId ?? `wv-${Date.now()}`,
		researchId: input.researchId,
		savedAt,
		weights: Object.freeze({ ...input.weights }),
		reason: input.reason.trim(),
		previousVersionId: input.previousVersionId ?? null,
	});
}

function candidateMap(
	snapshot: DecisionSnapshot,
): Map<string, DecisionCandidate> {
	return new Map(
		snapshot.candidates.map((candidate) => [candidate.siteId, candidate]),
	);
}

function stableWeightsKey(weights: Readonly<Record<string, number>>): string {
	return JSON.stringify(
		Object.keys(weights)
			.sort()
			.map((key) => [key, weights[key]]),
	);
}

function buildComparabilityWarning(flags: {
	scopeChanged: boolean;
	datasetChanged: boolean;
	formulaChanged: boolean;
}): string | null {
	const reasons: string[] = [];
	if (flags.scopeChanged) reasons.push("phạm vi/bán kính");
	if (flags.datasetChanged) reasons.push("phiên bản dữ liệu");
	if (flags.formulaChanged) reasons.push("phiên bản công thức");
	if (reasons.length === 0) return null;
	return `Cảnh báo khả năng so sánh: ${reasons.join(", ")} đã thay đổi giữa hai lần đánh giá.`;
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
			siteDiffs: [],
			recommendationUnchanged: true,
			unchangedReason: "Chưa đủ hai lần đánh giá để so sánh.",
			comparabilityWarning:
				"Cảnh báo khả năng so sánh: thiếu bản chụp trước hoặc sau.",
		};
	const left = candidateMap(before);
	const right = candidateMap(after);
	const changedSiteIds: string[] = [];
	const keptReasons: string[] = [];
	const deferredReasons: string[] = [];
	const siteDiffs: SiteSnapshotDiff[] = [];

	for (const siteId of new Set([...left.keys(), ...right.keys()])) {
		const previous = left.get(siteId);
		const next = right.get(siteId);
		const shortlistBefore = defaultShortlistAction(previous);
		const shortlistAfter = defaultShortlistAction(next);
		const evidenceChanged =
			!previous ||
			!next ||
			!arraysEqual(previous.missingEvidence, next.missingEvidence) ||
			!arraysEqual(previous.strengths, next.strengths) ||
			!arraysEqual(previous.reasonCodes, next.reasonCodes) ||
			(previous.reconsiderCondition ?? null) !==
				(next.reconsiderCondition ?? null) ||
			previous.gisScoreRaw !== next.gisScoreRaw ||
			previous.feasibilityStatus !== next.feasibilityStatus;
		const recommendationChanged =
			previous?.feasibilityStatus !== next?.feasibilityStatus ||
			previous?.recommendation !== next?.recommendation ||
			shortlistBefore !== shortlistAfter;

		if (
			previous?.feasibilityStatus !== next?.feasibilityStatus ||
			previous?.gisScoreRaw !== next?.gisScoreRaw ||
			shortlistBefore !== shortlistAfter ||
			previous?.recommendation !== next?.recommendation ||
			evidenceChanged
		) {
			changedSiteIds.push(siteId);
		}
		if (
			next &&
			(next.feasibilityStatus === "shortlisted" || shortlistAfter === "keep")
		) {
			keptReasons.push(...(next.reasonCodes ?? []));
		}
		if (
			next &&
			(shortlistAfter === "defer" ||
				shortlistAfter === "reject" ||
				[
					"deferred_capacity",
					"deferred_constraint",
					"undetermined",
					"unranked_missing_data",
				].includes(next.feasibilityStatus))
		) {
			deferredReasons.push(...(next.reasonCodes ?? []));
		}

		siteDiffs.push(
			Object.freeze({
				siteId,
				label: next?.label ?? previous?.label ?? null,
				gisScoreBefore: previous?.gisScoreRaw ?? null,
				gisScoreAfter: next?.gisScoreRaw ?? null,
				feasibilityBefore: previous?.feasibilityStatus ?? null,
				feasibilityAfter: next?.feasibilityStatus ?? null,
				shortlistBefore,
				shortlistAfter,
				recommendationBefore: previous?.recommendation ?? null,
				recommendationAfter: next?.recommendation ?? null,
				evidenceChanged,
				recommendationChanged,
			}),
		);
	}

	const scopeChanged =
		before.scopeKey !== after.scopeKey ||
		(before.radiusKm ?? null) !== (after.radiusKm ?? null);
	const weightsChanged =
		stableWeightsKey(before.weights) !== stableWeightsKey(after.weights);
	const datasetChanged = before.datasetVersion !== after.datasetVersion;
	const formulaChanged = before.formulaVersion !== after.formulaVersion;
	const recommendationUnchanged = siteDiffs.every(
		(row) => !row.recommendationChanged,
	);
	const unchangedReason = recommendationUnchanged
		? changedSiteIds.length > 0 || weightsChanged || scopeChanged
			? "Dữ liệu/bằng chứng đã được cập nhật nhưng chưa làm thay đổi khuyến nghị địa điểm."
			: "Không có thay đổi giữa hai lần đánh giá."
		: null;

	return {
		scopeChanged,
		weightsChanged,
		datasetChanged,
		formulaChanged,
		changedSiteIds: [...new Set(changedSiteIds)],
		keptReasons: [...new Set(keptReasons)],
		deferredReasons: [...new Set(deferredReasons)],
		siteDiffs: Object.freeze(siteDiffs),
		recommendationUnchanged,
		unchangedReason,
		comparabilityWarning: buildComparabilityWarning({
			scopeChanged,
			datasetChanged,
			formulaChanged,
		}),
	};
}

function compareMetric(
	metric: OutcomeMetricKey,
	expected: number | null | undefined,
	actual: number | null,
	status: OutcomeStatus,
): OutcomeMetricComparison {
	const exp = isFiniteNumber(expected) ? expected : null;
	const act = isFiniteNumber(actual) ? actual : null;
	if (status !== "operating") {
		return Object.freeze({
			metric,
			expected: exp,
			actual: null,
			delta: null,
			pctDiff: null,
			note: "not_opened",
		});
	}
	if (exp === null) {
		return Object.freeze({
			metric,
			expected: null,
			actual: act,
			delta: null,
			pctDiff: null,
			note: act === null ? "missing_actual" : "missing_expected",
		});
	}
	if (act === null) {
		return Object.freeze({
			metric,
			expected: exp,
			actual: null,
			delta: null,
			pctDiff: null,
			note: "missing_actual",
		});
	}
	const delta = act - exp;
	if (exp === 0) {
		return Object.freeze({
			metric,
			expected: exp,
			actual: act,
			delta,
			pctDiff: null,
			note: "zero_denominator",
		});
	}
	return Object.freeze({
		metric,
		expected: exp,
		actual: act,
		delta,
		pctDiff: (delta / exp) * 100,
		note: "ok",
	});
}

export function compareOutcomeVsExpected(
	record: OutcomeRecord,
): OutcomeComparison {
	if (record.status !== "operating") {
		return Object.freeze({
			outcomeId: record.outcomeId,
			status: record.status,
			mode: "measurement_plan_only",
			zeroOrderRecorded: false,
			comparisons: Object.freeze([
				compareMetric("orders", record.expectedOrders, null, record.status),
				compareMetric(
					"revenueVnd",
					record.expectedRevenueVnd,
					null,
					record.status,
				),
				compareMetric("rentVnd", record.expectedRentVnd, null, record.status),
				compareMetric("costVnd", record.expectedCostVnd, null, record.status),
			]),
			assumptionsToReview: Object.freeze([]),
		});
	}

	const comparisons = [
		compareMetric(
			"orders",
			record.expectedOrders,
			record.actualOrders,
			"operating",
		),
		compareMetric(
			"revenueVnd",
			record.expectedRevenueVnd,
			record.actualRevenueVnd,
			"operating",
		),
		compareMetric(
			"rentVnd",
			record.expectedRentVnd,
			record.actualRentVnd,
			"operating",
		),
		compareMetric(
			"costVnd",
			record.expectedCostVnd,
			record.actualCostVnd,
			"operating",
		),
	];

	const assumptionsToReview: string[] = [];
	for (const item of comparisons) {
		if (item.delta === null) continue;
		const significant =
			item.pctDiff !== null
				? Math.abs(item.pctDiff) >= 10
				: Math.abs(item.delta) > 0;
		if (!significant) continue;
		if (item.metric === "orders" && item.delta < 0) {
			assumptionsToReview.push("Nhu cầu đơn hàng thực tế thấp hơn giả định");
		} else if (item.metric === "revenueVnd" && item.delta < 0) {
			assumptionsToReview.push(
				"Giá bán hoặc sản lượng thấp hơn giả định doanh thu",
			);
		} else if (item.metric === "rentVnd" && item.delta > 0) {
			assumptionsToReview.push("Giá thuê thực tế cao hơn giả định ban đầu");
		} else if (item.metric === "costVnd" && item.delta > 0) {
			assumptionsToReview.push("Chi phí vận hành thực tế cao hơn giả định");
		}
	}

	return Object.freeze({
		outcomeId: record.outcomeId,
		status: record.status,
		mode: "compared",
		zeroOrderRecorded: record.actualOrders === 0,
		comparisons: Object.freeze(comparisons),
		assumptionsToReview: Object.freeze([...new Set(assumptionsToReview)]),
	});
}

function loadVersionedArray<T>(
	storage: BasicStorage | null | undefined,
	key: string,
	consent: boolean,
): T[] {
	if (!consent || !storage) return [];
	try {
		const raw = storage.getItem(key);
		if (!raw) return [];
		const parsed: unknown = JSON.parse(raw);
		if (
			!isRecord(parsed) ||
			parsed.version !== STORAGE_VERSION ||
			!Array.isArray(parsed.items)
		) {
			return [];
		}
		return parsed.items as T[];
	} catch {
		return [];
	}
}

function saveVersionedArray<T>(
	storage: BasicStorage | null | undefined,
	key: string,
	items: readonly T[],
	consent: boolean,
): boolean {
	if (!consent || !storage) return false;
	try {
		const existing = storage.getItem(key);
		if (existing) {
			const parsed: unknown = JSON.parse(existing);
			if (
				!isRecord(parsed) ||
				parsed.version !== STORAGE_VERSION ||
				!Array.isArray(parsed.items)
			) {
				return false;
			}
		}
		storage.setItem(
			key,
			JSON.stringify({ version: STORAGE_VERSION, items: [...items] }),
		);
		return true;
	} catch {
		return false;
	}
}

export function loadDecisionSnapshotsFromStorage(
	storage: BasicStorage | null | undefined,
	consent: boolean,
): DecisionSnapshot[] {
	return loadVersionedArray<DecisionSnapshot>(
		storage,
		decisionSnapshotsStorageKey,
		consent,
	).map(freezeSnapshot);
}

export function saveDecisionSnapshotsToStorage(
	storage: BasicStorage | null | undefined,
	snapshots: readonly DecisionSnapshot[],
	consent: boolean,
): boolean {
	return saveVersionedArray(
		storage,
		decisionSnapshotsStorageKey,
		snapshots,
		consent,
	);
}

export function loadOutcomesFromStorage(
	storage: BasicStorage | null | undefined,
	consent: boolean,
): OutcomeRecord[] {
	return loadVersionedArray<OutcomeRecord>(
		storage,
		outcomesStorageKey,
		consent,
	);
}

export function saveOutcomesToStorage(
	storage: BasicStorage | null | undefined,
	outcomes: readonly OutcomeRecord[],
	consent: boolean,
): boolean {
	return saveVersionedArray(storage, outcomesStorageKey, outcomes, consent);
}

export function loadWeightVersionsFromStorage(
	storage: BasicStorage | null | undefined,
	consent: boolean,
): WeightVersionRecord[] {
	return loadVersionedArray<WeightVersionRecord>(
		storage,
		weightVersionsStorageKey,
		consent,
	);
}

export function saveWeightVersionsToStorage(
	storage: BasicStorage | null | undefined,
	versions: readonly WeightVersionRecord[],
	consent: boolean,
): boolean {
	return saveVersionedArray(
		storage,
		weightVersionsStorageKey,
		versions,
		consent,
	);
}
