import type { ResearchBrief, ResearchScope } from "./types";

type BriefStorage = Pick<Storage, "getItem" | "setItem">;

export const researchBriefStorageKey = "hue.research.brief";
const storageVersion = 1;
const scopeKeyVersion = "v1";
const isoTimestamp =
	/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDecision(value: unknown): value is ResearchBrief["decision"] {
	return value === "prioritize_survey" || value === "defer_both";
}

function isNonnegativeNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isOptionalAmount(value: unknown): boolean {
	return value === null || isNonnegativeNumber(value);
}

function isOptionalOrUndefinedAmount(value: unknown): boolean {
	return value === undefined || isOptionalAmount(value);
}

function isOptionalCount(value: unknown, max = Infinity): boolean {
	return (
		value === null ||
		(isNonnegativeNumber(value) && Number.isInteger(value) && value <= max)
	);
}

function isBrief(value: unknown): value is ResearchBrief {
	if (!isRecord(value)) return false;

	const { targetCustomer, productSpec, constraints } = value;
	return (
		typeof value.researchId === "string" &&
		value.researchId.length > 0 &&
		isDecision(value.decision) &&
		isRecord(targetCustomer) &&
		typeof targetCustomer.description === "string" &&
		targetCustomer.isHypothesis === true &&
		isRecord(productSpec) &&
		typeof productSpec.itemName === "string" &&
		typeof productSpec.servingSize === "string" &&
		typeof productSpec.channel === "string" &&
		isOptionalAmount(productSpec.expectedPriceVnd) &&
		isOptionalAmount(productSpec.observedPriceVnd) &&
		isRecord(constraints) &&
		isOptionalAmount(constraints.fixedCostVnd) &&
		isOptionalOrUndefinedAmount(constraints.rentVndMonth) &&
		isOptionalOrUndefinedAmount(constraints.otherFixedCostVndMonth) &&
		isOptionalAmount(constraints.variableCostPerOrderVnd) &&
		isOptionalCount(constraints.openDaysPerMonth, 31) &&
		isOptionalCount(constraints.maxOrdersPerDay) &&
		typeof value.switchCondition === "string" &&
		typeof value.scopeKey === "string" &&
		value.scopeKey.length > 0 &&
		typeof value.updatedAt === "string" &&
		isoTimestamp.test(value.updatedAt) &&
		Number.isFinite(Date.parse(value.updatedAt))
	);
}

function parseStoredBrief(raw: string): ResearchBrief | null {
	const record: unknown = JSON.parse(raw);
	return isRecord(record) &&
		record.version === storageVersion &&
		isBrief(record.brief)
		? record.brief
		: null;
}

export function buildScopeKey(scope: ResearchScope): string {
	const canonical = JSON.stringify([
		scope.industry,
		String(scope.radiusKm),
		[...scope.wardCodes].sort(),
		[...scope.centerIds].sort(),
		scope.datasetVersion,
	]);
	// FNV-1a over the UTF-8 bytes of the canonical scope.
	let hash = BigInt("0xcbf29ce484222325");
	const prime = BigInt("0x100000001b3");
	for (const byte of new TextEncoder().encode(canonical)) {
		hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * prime);
	}
	return `${scopeKeyVersion}:${hash.toString(16).padStart(16, "0")}`;
}

function generatedResearchId(): string {
	if (typeof crypto.randomUUID === "function") return crypto.randomUUID();

	const bytes = crypto.getRandomValues(new Uint8Array(16));
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
		"",
	);
}

function constructDefaultBrief(
	scope: ResearchScope,
	researchId: string,
	updatedAt: string,
): ResearchBrief {
	return {
		researchId,
		decision: "defer_both",
		targetCustomer: { description: "", isHypothesis: true },
		productSpec: {
			itemName: "",
			servingSize: "",
			channel: "",
			expectedPriceVnd: null,
			observedPriceVnd: null,
		},
		constraints: {
			fixedCostVnd: null,
			rentVndMonth: null,
			otherFixedCostVndMonth: null,
			variableCostPerOrderVnd: null,
			openDaysPerMonth: null,
			maxOrdersPerDay: null,
		},
		switchCondition: "",
		scopeKey: buildScopeKey(scope),
		updatedAt,
	};
}

export function createDefaultBrief(
	scope: ResearchScope,
	researchId?: string,
): ResearchBrief {
	return constructDefaultBrief(
		scope,
		researchId ?? generatedResearchId(),
		new Date().toISOString(),
	);
}

export function isBriefAlignedWithScope(
	brief: ResearchBrief,
	scope: ResearchScope,
): boolean {
	return brief.scopeKey === buildScopeKey(scope);
}

export function invalidateOutOfScopeConclusions(
	brief: ResearchBrief,
	scope: ResearchScope,
	updatedAt = brief.updatedAt,
): ResearchBrief {
	return isBriefAlignedWithScope(brief, scope)
		? brief
		: constructDefaultBrief(scope, brief.researchId, updatedAt);
}

export function resolveEffectiveFixedCostVnd(
	constraints: ResearchBrief["constraints"],
): number | null {
	const hasRent = typeof constraints.rentVndMonth === "number";
	const hasOther = typeof constraints.otherFixedCostVndMonth === "number";
	if (hasRent || hasOther) {
		return (
			(hasRent ? (constraints.rentVndMonth ?? 0) : 0) +
			(hasOther ? (constraints.otherFixedCostVndMonth ?? 0) : 0)
		);
	}
	return constraints.fixedCostVnd;
}

export function sanitizeBriefForUrl(
	brief: ResearchBrief,
): Partial<Pick<ResearchBrief, "decision">> {
	return isDecision(brief.decision) ? { decision: brief.decision } : {};
}

export function loadBriefFromStorage(
	getStorage: () => BriefStorage | undefined,
	consent: boolean,
): ResearchBrief | null {
	if (consent !== true) return null;

	try {
		const raw = getStorage()?.getItem(researchBriefStorageKey);
		return raw == null ? null : parseStoredBrief(raw);
	} catch {
		return null;
	}
}

export function saveBriefToStorage(
	getStorage: () => BriefStorage | undefined,
	brief: ResearchBrief,
	consent: boolean,
): boolean {
	if (consent !== true || !isBrief(brief)) return false;

	try {
		const storage = getStorage();
		if (!storage) return false;

		const existing = storage.getItem(researchBriefStorageKey);
		if (existing !== null && parseStoredBrief(existing) === null) return false;

		storage.setItem(
			researchBriefStorageKey,
			JSON.stringify({ version: storageVersion, brief }),
		);
		return true;
	} catch {
		return false;
	}
}
