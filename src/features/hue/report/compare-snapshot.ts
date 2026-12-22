/**
 * Immutable report snapshot shared by the export dialog and the PDF renderer.
 *
 * Pure module: it clones only already-computed results, never reads the DOM,
 * never re-runs scoring, and freezes the result so a run cannot change while
 * the PDF is being created.
 */

import { VIETNAM_REPORT_TIME_ZONE } from "../../inquiries/reporting";
import type {
	CompareAnalysis,
	CompareSiteAnalysis,
	CompareVerdict,
	FinanceDirectionCheck,
} from "../compare-analysis";
import {
	broadGroupOfIndustry,
	competitorTermLabel,
	type Industry,
	industryCompetitorTerm,
	industryLabel,
	type Locale,
} from "../competition";
import type { Data } from "../model";
import type { ResearchReportAddon } from "../research-flow/report-addon";
import type { TopRun, TopSite } from "../site-ranking";
import { type Pillars, validateSiteWeights } from "../site-score";
import { sensitivityLabel } from "../site-sensitivity";
import { buildReportMap, type ReportMap } from "./report-map";

export type ReportSnapshot = {
	title: string;
	/** ISO timestamp; filenames use the Vietnam calendar date. */
	createdAt: string;
	locale: "vi" | "en";
	analysis: CompareAnalysis;
	top: TopRun | null;
	map: ReportMap | null;
	includeComparison: boolean;
	includeMethod: boolean;
	includeFinance: boolean;
	researchAddon?: ResearchReportAddon | null;
};

export type TopCompatibilityReason =
	| "data-version"
	| "formula-version"
	| "industry"
	| "radius"
	| "weights";

export type TopCompatibility = {
	compatible: boolean;
	reasons: TopCompatibilityReason[];
};

export type CompareReportSnapshotInput = {
	data: Data & { water?: GeoJSON.FeatureCollection };
	analysis: CompareAnalysis;
	top: TopRun | null;
	locale: Locale;
	title?: string;
	/** Injection point for deterministic tests; defaults to the current time. */
	createdAt?: Date | string;
	includeComparison?: boolean;
	includeMap?: boolean;
	includeMethod?: boolean;
	/** Finance is opt-in only; omitted means excluded. */
	includeFinance?: boolean;
	researchAddon?: ResearchReportAddon | null;
};

const WEIGHT_EPSILON = 1e-9;
const COORD_EPSILON = 1e-6;

const NEUTRAL_FINANCE_NOTE: Record<Locale, string> = {
	vi: "Không đưa số liệu tài chính vào báo cáo này.",
	en: "Financial inputs are not included in this report.",
};

function sameWeights(a: Pillars, b: Pillars): boolean {
	return (
		Math.abs(a.demand - b.demand) <= WEIGHT_EPSILON &&
		Math.abs(a.competition - b.competition) <= WEIGHT_EPSILON &&
		Math.abs(a.access - b.access) <= WEIGHT_EPSILON
	);
}

function samePoint(
	a: { lon: number; lat: number },
	b: { lon: number; lat: number },
): boolean {
	return (
		Math.abs(a.lon - b.lon) <= COORD_EPSILON &&
		Math.abs(a.lat - b.lat) <= COORD_EPSILON
	);
}

/** True only when both results describe the same scoring session. */
export function topAnalysisCompatibility(
	analysis: CompareAnalysis,
	top: TopRun,
): TopCompatibility {
	const reasons: TopCompatibilityReason[] = [];
	if (top.dataVersion !== analysis.dataVersion) reasons.push("data-version");
	if (top.formulaVersion !== analysis.formulaVersion)
		reasons.push("formula-version");
	if (top.industry !== analysis.industry) reasons.push("industry");
	if (Math.abs(top.radiusKm - analysis.radiusKm) > WEIGHT_EPSILON)
		reasons.push("radius");
	if (!sameWeights(top.weights, analysis.weights)) reasons.push("weights");
	return { compatible: reasons.length === 0, reasons };
}

function formatRadiusLabel(radiusKm: number, locale: Locale): string {
	const meters = Math.round(radiusKm * 1000);
	if (meters < 1000) return `${meters} m`;
	const km = Number.isInteger(radiusKm)
		? String(radiusKm)
		: String(radiusKm).replace(".", locale === "vi" ? "," : ".");
	return `${km} km`;
}

export function defaultReportTitle(
	analysis: Pick<CompareAnalysis, "industry" | "radiusKm">,
	locale: Locale,
): string {
	return `Huế Market Research — ${industryLabel(analysis.industry, locale)} · ${formatRadiusLabel(analysis.radiusKm, locale)}`;
}

export function reportFileName(
	industry: Industry,
	radiusKm: number,
	createdAt: string | Date,
): string {
	const date = createdAt instanceof Date ? createdAt : new Date(createdAt);
	const safeDate = Number.isNaN(date.getTime()) ? new Date(0) : date;
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: VIETNAM_REPORT_TIME_ZONE,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(safeDate);
	const part = (type: Intl.DateTimeFormatPartTypes) =>
		parts.find((entry) => entry.type === type)?.value ?? "";
	const day = `${part("year")}-${part("month")}-${part("day")}`;
	const slug =
		String(industry)
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "") || "industry";
	const meters = Math.max(0, Math.round(radiusKm * 1000));
	return `Hue-Market-Research_${slug}_${meters}m_${day}.pdf`;
}

function clonePlain<T>(value: T): T {
	if (Array.isArray(value)) {
		// SAFETY: cloning keeps the same element shape, so the mapped array is T.
		return value.map((entry) => clonePlain(entry)) as unknown as T;
	}
	if (value && typeof value === "object") {
		const output: Record<string, unknown> = {};
		for (const [key, entry] of Object.entries(value)) {
			if (entry !== undefined) output[key] = clonePlain(entry);
		}
		return output as T;
	}
	return value;
}

function deepFreeze<T>(value: T): T {
	if (value && typeof value === "object" && !Object.isFrozen(value)) {
		for (const key of Object.keys(value)) {
			deepFreeze((value as Record<string, unknown>)[key]);
		}
		Object.freeze(value);
	}
	return value;
}

function neutralFinanceConflict(
	locationLeader: FinanceDirectionCheck["locationLeader"],
): FinanceDirectionCheck {
	return {
		status: "missing",
		locationLeader,
		financeLeader: null,
		metric: "rentHeadroom",
		note: NEUTRAL_FINANCE_NOTE,
	};
}

function scrubFinance(analysis: CompareAnalysis): void {
	const original = analysis.verdict.financeConflict;
	const financeNotes = new Set([original.note.vi, original.note.en]);
	for (const locale of ["vi", "en"] as const) {
		analysis.verdict.bullets[locale] = analysis.verdict.bullets[locale].filter(
			(line) => !financeNotes.has(line),
		);
	}
	analysis.verdict.financeConflict = neutralFinanceConflict(
		original.locationLeader,
	);
}

function scrubResearchAddonFinance(
	addon: ResearchReportAddon,
	keepFinance: boolean,
): ResearchReportAddon {
	const cloned = clonePlain(addon);
	if (!keepFinance) {
		cloned.financeIncluded = false;
		cloned.financeSummary = null;
	}
	return cloned;
}

function emptyVerdict(): CompareVerdict {
	return {
		state: "empty",
		comparedScope: "",
		missingCNote: false,
		nextSiteSlot: "A",
		willReplaceC: false,
		leader: null,
		runnerUp: null,
		tiedLeaders: [],
		margin: null,
		marginRaw: null,
		thinSampleSites: [],
		hasThinSampleCaveat: false,
		needsRoadsLoad: false,
		missingAxesBySite: [],
		rankReversal: null,
		financeConflict: neutralFinanceConflict(null),
		headline: {
			vi: "Báo cáo này không kèm chi tiết so sánh A/B/C.",
			en: "This report does not include A/B/C comparison details.",
		},
		bullets: { vi: [], en: [] },
	};
}

function applyTopConfig(analysis: CompareAnalysis, top: TopRun): void {
	if (topAnalysisCompatibility(analysis, top).compatible) return;
	analysis.industry = top.industry;
	analysis.industryLabel = {
		vi: industryLabel(top.industry, "vi"),
		en: industryLabel(top.industry, "en"),
	};
	analysis.competitorTerm = industryCompetitorTerm(top.industry);
	analysis.competitorTermLabel = {
		vi: competitorTermLabel(top.industry, "vi"),
		en: competitorTermLabel(top.industry, "en"),
	};
	const broad = broadGroupOfIndustry(top.industry) ?? {
		id: top.industry,
		label: {
			vi: industryLabel(top.industry, "vi"),
			en: industryLabel(top.industry, "en"),
		},
	};
	analysis.broadGroupId = broad.id;
	analysis.broadGroupLabel = broad.label;
	analysis.radiusKm = top.radiusKm;
	analysis.weights = clonePlain(top.weights);
	analysis.weightsLabel = sensitivityLabel(top.weights);
	const validation = validateSiteWeights(top.weights);
	analysis.weightsValid = validation.valid;
	analysis.weightsError = validation.reason;
	analysis.dataVersion = top.dataVersion;
	analysis.formulaVersion = top.formulaVersion;
	analysis.referenceSize = top.sites[0]?.result.referenceSize ?? 0;
	analysis.referenceUnit = top.sites[0]?.result.referenceUnit ?? "—";
}

function buildPins(
	sites: readonly CompareSiteAnalysis[],
	topSites: readonly TopSite[],
): { lon: number; lat: number; label: string }[] {
	const used = new Set<number>();
	const pins: { lon: number; lat: number; label: string }[] = [];
	for (const [index, topSite] of topSites.entries()) {
		const matchIndex = sites.findIndex(
			(site, index) => !used.has(index) && samePoint(site.coords, topSite),
		);
		if (matchIndex >= 0) {
			used.add(matchIndex);
			const site = sites[matchIndex];
			pins.push({
				lon: topSite.lon,
				lat: topSite.lat,
				label: `#${index + 1} · ${site.letter}`,
			});
		} else {
			pins.push({
				lon: topSite.lon,
				lat: topSite.lat,
				label: `#${index + 1}`,
			});
		}
	}
	sites.forEach((site, index) => {
		if (used.has(index)) return;
		pins.push({
			lon: site.coords.lon,
			lat: site.coords.lat,
			label: site.letter,
		});
	});
	return pins;
}

export function buildCompareReportSnapshot(
	input: CompareReportSnapshotInput,
): ReportSnapshot {
	const { data, analysis, top, locale } = input;
	const hasComparison = analysis.sites.length > 0;
	const requestedComparison = input.includeComparison ?? hasComparison;
	const includeComparison = requestedComparison && hasComparison;
	const staleCombined =
		top !== null &&
		includeComparison &&
		!topAnalysisCompatibility(analysis, top).compatible;
	// Never mix a stale Top 5 run with the live comparison; the dialog offers
	// two separate exports when this happens.
	const includedTop = staleCombined ? null : top;

	const scrubbed = clonePlain(analysis);
	scrubbed.cacheKeys = [];

	if (!includeComparison) {
		scrubbed.sites = [];
		scrubbed.verdict = emptyVerdict();
		scrubbed.matrix = {
			...scrubbed.matrix,
			rows: [],
			cells: [],
			winsBySite: [],
			ties: 0,
			validConfigs: 0,
			activeRadiusSensitivity: [],
		};
		scrubbed.multiRadiusSeries = {
			...scrubbed.multiRadiusSeries,
			sites: [],
		};
	}

	const keepFinance = input.includeFinance === true && includeComparison;
	if (!keepFinance && includeComparison) scrubFinance(scrubbed);
	if (!includeComparison && includedTop) applyTopConfig(scrubbed, includedTop);

	const topSites =
		includeComparison && includedTop ? (includedTop.sites ?? []) : [];
	const sitesForMap = includeComparison ? scrubbed.sites : [];
	const pins = buildPins(
		sitesForMap,
		includedTop && !includeComparison ? (includedTop.sites ?? []) : topSites,
	);
	const includeMap = input.includeMap !== false;
	const map =
		includeMap && pins.length > 0
			? buildReportMap(
					data,
					pins,
					!includeComparison && includedTop
						? includedTop.radiusKm
						: scrubbed.radiusKm,
				)
			: null;

	const rawCreatedAt =
		input.createdAt instanceof Date
			? input.createdAt
			: input.createdAt
				? new Date(input.createdAt)
				: new Date();
	const createdAt = (
		Number.isNaN(rawCreatedAt.getTime()) ? new Date() : rawCreatedAt
	).toISOString();
	const title = input.title?.trim() || defaultReportTitle(scrubbed, locale);

	const snapshot: ReportSnapshot = {
		title,
		createdAt,
		locale,
		analysis: scrubbed,
		top: includedTop ? clonePlain(includedTop) : null,
		map: map ? clonePlain(map) : null,
		includeComparison,
		includeMethod: input.includeMethod !== false,
		includeFinance: keepFinance,
		researchAddon: input.researchAddon
			? scrubResearchAddonFinance(input.researchAddon, keepFinance)
			: null,
	};
	return deepFreeze(snapshot);
}
