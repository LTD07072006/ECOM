import { deriveShortlistDecision } from "./decision-state";
import type { EvaluationResult } from "./evaluation";
import type { ObservationMetrics } from "./evidence-selector";

export type TodoStatus = "todo" | "checked" | "paused";

export type ShortlistAction = "keep" | "defer" | "reject";

// Sort object keys so JSON restored from storage compares like fresh inputs.
function stableKey(value: unknown): string {
	return JSON.stringify(value, (_, item) =>
		isRecord(item)
			? Object.fromEntries(
					Object.keys(item)
						.sort()
						.map((key) => [key, item[key]]),
				)
			: item,
	);
}

// This is a change detector, not an identifier. Keep neither personal
// responses nor raw field notes in the log. Exclude save time and row IDs.
function observationFingerprint(metrics: ObservationMetrics) {
	const rows = [
		...metrics.customerRows.map((r) => [
			"customer",
			r.sourceType,
			r.observedAt,
			r.dayType,
			r.timeSlot,
			r.purpose,
			r.validCount,
			r.askedCount,
			r.weeklyFrequency,
			r.recentSpendVnd,
			r.willingnessToPayVnd,
			r.channel,
			r.tradeoffChoice,
			r.summaryMedianSpendVnd,
		]),
		...metrics.priceRows.map((r) => [
			"price",
			r.sourceType,
			r.observedAt,
			r.matchedPoiId ?? r.shopName,
			r.itemName,
			r.servingSize,
			r.channel,
			r.regularPriceVnd,
			r.promoPriceVnd,
			r.promoCondition,
			r.verificationMethod,
			r.outsideMapList,
		]),
		...metrics.trafficRows.map((r) => [
			"traffic",
			r.sourceType,
			r.observedAt,
			r.timeWindow,
			r.peopleCount,
			r.durationMinutes,
			r.direction,
			r.weather,
			r.standPoint,
		]),
		...(metrics.competitorProfileRows ?? []).map((r) => [
			"competitor_profile",
			r.sourceType,
			r.observedAt,
			r.matchedPoiId ?? r.shopName,
			r.operatingStatus,
			r.priceTier,
			r.typicalPriceVnd,
			r.seatingCapacity,
			r.peakOccupancyPct,
			r.ratingScore,
			r.reviewCount,
			r.ratingPlatform,
			r.distanceM,
			r.outsideMapList,
		]),
	]
		.map((row) => JSON.stringify(row))
		.sort();
	let hash = 2166136261;
	for (const row of rows) {
		for (let i = 0; i < row.length; i++)
			hash = Math.imul(hash ^ row.charCodeAt(i), 16777619);
	}
	return (hash >>> 0).toString(16);
}

/** Compact, site-scoped public metrics and audit facts from this evaluation. */
export function snapshotEvidence(
	metrics: ObservationMetrics,
	evaluation?: EvaluationResult,
) {
	const traffic = metrics.trafficSummary;
	const checks = evaluation?.verificationChecks;
	return {
		fingerprint: observationFingerprint(metrics),
		valid: metrics.individualValidCount,
		asked: metrics.customerAskedCount,
		groupValid: metrics.groupSummaryValidCount,
		checkedShops: metrics.checkedCompetitors.totalUniqueCheckedShops,
		checkedMapShops: metrics.checkedCompetitorsCount,
		outsideMap: metrics.discoveredOutsideMapCount,
		matchingQuotes: metrics.matchingPriceRows.length,
		priceGroups: metrics.priceGroups
			.map((group) => ({
				group: group.groupKey,
				medianVnd: group.medianRegularPriceVnd,
				shopCount: group.uniqueShopCount,
				quotes: group.observationCount,
			}))
			.sort((a, b) => a.group.localeCompare(b.group)),
		traffic: {
			count: traffic.recordCount,
			people: traffic.latestPeopleCount,
			minutes: traffic.latestDurationMinutes,
			perHour: traffic.latestRatePerHour,
			date: traffic.latestObservedAt,
			window: traffic.latestTimeWindow,
		},
		firstObserved: metrics.earliestObservedAt,
		lastObserved: metrics.latestObservedAt,
		slots: structuredClone(metrics.slotCoverage.matrix),
		unknownSlots: metrics.slotCoverage.unknownSlotCount,
		source: metrics.sourceQuality,
		priceVerification: metrics.priceVerificationStatus,
		checks: checks ? { ...checks } : null,
		conflicts: evaluation
			? evaluation.reconciliationRows.filter((row) => row.status === "conflict")
					.length +
				Object.values(evaluation.verificationChecks).filter(
					(status) => status === "conflict",
				).length
			: null,
	};
}

export type SnapshotEvidence = ReturnType<typeof snapshotEvidence>;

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
	// Absent on legacy snapshots. Never hydrate history with live observations.
	evidence?: SnapshotEvidence;
	rank?: number | null;
	effectiveInputs?: Readonly<
		Record<string, number | string | boolean | null | undefined>
	>;
	risks?: readonly string[];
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
	change: "added" | "removed" | "retained";
	legacyEvidence: boolean;
	gisChanged: boolean;
	inputsChanged: boolean;
	feasibilityChanged: boolean;
	shortlistChanged: boolean;
	actionChanged: boolean;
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
	const a = [...(left ?? [])].sort();
	const b = [...(right ?? [])].sort();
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

function deepFreeze<T>(value: T): T {
	if (value && typeof value === "object") {
		for (const member of Object.values(value)) deepFreeze(member);
		Object.freeze(value);
	}
	return value;
}

export function freezeSnapshot(snapshot: DecisionSnapshot): DecisionSnapshot {
	return Object.freeze({
		...snapshot,
		weights: Object.freeze({ ...snapshot.weights }),
		candidates: Object.freeze(
			snapshot.candidates.map((candidate) =>
				Object.freeze({
					...candidate,
					evidence: candidate.evidence
						? deepFreeze(structuredClone(candidate.evidence))
						: undefined,
					effectiveInputs: candidate.effectiveInputs
						? Object.freeze({ ...candidate.effectiveInputs })
						: undefined,
					risks: candidate.risks
						? normalizeStringArray(candidate.risks)
						: undefined,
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
	const shortlistDecision = deriveShortlistDecision(input.candidates);
	const deferAll =
		input.candidates.length >= 2
			? (input.deferAll ?? shortlistDecision.deferAll)
			: false;
	const snapshot = freezeSnapshot({
		...rest,
		deferAll,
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

export function hasUpdatedEvidence(
	previous: DecisionSnapshot | undefined,
	current: readonly DecisionCandidate[],
) {
	if (!previous) return false;
	const old = candidateMap(previous);
	return current.some((candidate) => {
		const before = old.get(candidate.siteId)?.evidence;
		return (
			!!before &&
			!!candidate.evidence &&
			stableKey(before) !== stableKey(candidate.evidence)
		);
	});
}

/** Stable across render order and clicks. A changed observation can always be saved. */
export function decisionContentKey(
	input: Pick<
		DecisionSnapshot,
		| "researchId"
		| "scopeKey"
		| "datasetVersion"
		| "formulaVersion"
		| "weights"
		| "radiusKm"
		| "candidates"
	>,
) {
	const {
		researchId,
		scopeKey,
		datasetVersion,
		formulaVersion,
		weights,
		radiusKm,
		candidates,
	} = input;
	return stableKey({
		researchId,
		scopeKey,
		datasetVersion,
		formulaVersion,
		weights,
		radiusKm,
		candidates: [...candidates].sort((a, b) =>
			a.siteId.localeCompare(b.siteId),
		),
	});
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
		const change = !previous ? "added" : !next ? "removed" : "retained";
		const legacyEvidence =
			!!previous && !!next && (!previous.evidence || !next.evidence);
		const evidenceChanged =
			!!previous?.evidence &&
			!!next?.evidence &&
			stableKey(previous.evidence) !== stableKey(next.evidence);
		const gisChanged =
			previous?.gisScoreRaw !== next?.gisScoreRaw ||
			previous?.rank !== next?.rank;
		const inputsChanged =
			stableKey(previous?.effectiveInputs ?? null) !==
			stableKey(next?.effectiveInputs ?? null);
		const feasibilityChanged =
			previous?.feasibilityStatus !== next?.feasibilityStatus;
		const shortlistChanged = shortlistBefore !== shortlistAfter;
		const actionChanged =
			previous?.nextAction !== next?.nextAction ||
			previous?.todoStatus !== next?.todoStatus ||
			previous?.reconsiderCondition !== next?.reconsiderCondition ||
			!arraysEqual(previous?.missingEvidence, next?.missingEvidence) ||
			!arraysEqual(previous?.strengths, next?.strengths) ||
			!arraysEqual(previous?.risks, next?.risks) ||
			!arraysEqual(previous?.reasonCodes, next?.reasonCodes);
		const recommendationChanged =
			previous?.recommendation !== next?.recommendation;
		if (
			change !== "retained" ||
			feasibilityChanged ||
			gisChanged ||
			shortlistChanged ||
			recommendationChanged ||
			evidenceChanged ||
			inputsChanged ||
			actionChanged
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
				change,
				legacyEvidence,
				gisChanged,
				inputsChanged,
				feasibilityChanged,
				shortlistChanged,
				actionChanged,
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
		? changedSiteIds.length > 0 ||
			weightsChanged ||
			scopeChanged ||
			formulaChanged ||
			datasetChanged
			? "Dữ liệu/bằng chứng đã được cập nhật nhưng chưa làm thay đổi khuyến nghị địa điểm."
			: siteDiffs.some((row) => row.legacyEvidence)
				? "Phiên cũ chưa lưu đủ căn cứ để so sánh"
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
