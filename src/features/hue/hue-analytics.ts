/**
 * HUE §3 — the figures behind the wide analytics deck under the map.
 * Pure module: no React, no DOM, safe to unit test.
 *
 * Every figure reads a layer the page already published, and a layer that never
 * loaded is "no figure" rather than a measured zero: a ward with no POI row for
 * a category has a real 0, a ward whose POI layer is missing has none. Counts
 * are features counted once, review rows stay out of the business sample, and
 * the bank grouping is the four-ward research proxy from `river.ts`, never a
 * boundary drawn from the river.
 */
import type { Locale } from "../../lib/i18n/locale";
import {
	type MarketCategoryId,
	marketCategoryById,
	marketCategoryOf,
} from "./market-categories";
import type { Industry } from "./competition";
import { type MatrixMetricId, matrixRows } from "./market-metrics";
import type { Data } from "./model";
import {
	kindLabel,
	poiGroup,
	poiGroupLabel,
	poiGroups,
	pointProperties,
} from "./points";
import { type Bank, bankWardCodes } from "./river";
import {
	type WardMetricKey,
	wardMetric,
	wardRecords,
	wardValue,
} from "./wards";

/* ------------------------------------------------------------ ward metrics */

/** The seven quick metrics the top-12 chart can be re-ranked on. */
export type DeckMetricKey =
	| "population"
	| "density"
	| "pois"
	| "companies"
	| "cafe"
	| "restaurant"
	| "hotel";

export type DeckMetric = {
	key: DeckMetricKey;
	label: Record<Locale, string>;
	unit: Record<Locale, string>;
	/** The data period, so a figure is never read as a 2026 census count. */
	period: Record<Locale, string>;
	decimals: number;
};

const snapshot: Record<Locale, string> = {
	vi: "Ảnh chụp OSM 03/12/2026",
	en: "OSM snapshot 03/12/2026",
};

function wardMetricOf(key: WardMetricKey): DeckMetric {
	const metric = wardMetric(key);
	return {
		key: key as DeckMetricKey,
		label: metric.label,
		unit: metric.unit,
		period: metric.period,
		decimals: metric.decimals,
	};
}

function categoryMetric(id: MarketCategoryId): DeckMetric {
	const category = marketCategoryById(id);
	return {
		key: id as DeckMetricKey,
		label: category?.label ?? { vi: id, en: id },
		unit: { vi: "điểm", en: "places" },
		period: snapshot,
		decimals: 0,
	};
}

export const deckMetrics: readonly DeckMetric[] = [
	wardMetricOf("population"),
	wardMetricOf("density"),
	wardMetricOf("pois"),
	wardMetricOf("companies"),
	categoryMetric("cafe"),
	categoryMetric("restaurant"),
	categoryMetric("hotel"),
];

export function deckMetric(key: string): DeckMetric {
	return deckMetrics.find((metric) => metric.key === key) ?? deckMetrics[0];
}

/** Points per ward per market category, counted by OSM kind only. */
function categoryCounts(
	pois: GeoJSON.FeatureCollection | undefined,
): Map<string, number> | null {
	if (!pois) return null;
	const counts = new Map<string, number>();
	for (const feature of pois.features) {
		const props = pointProperties(feature);
		if (!props.ward || !props.kind) continue;
		const category = marketCategoryOf(props.kind);
		if (!category) continue;
		const key = `${props.ward}:${category}`;
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	return counts;
}

export type DeckWardFigure = {
	code: string;
	name: string;
	/** Null when the metric's layer never loaded: no figure, not a zero. */
	value: number | null;
};

/**
 * One figure per published ward, in the layer's own order. Population, density,
 * POI and business totals are the ward record's; the three hospitality metrics
 * count the points of that market category inside the ward.
 */
function sampleRecords(data: Data) {
	const companies = data.companies;
	return wardRecords(
		companies
			? {
					...data,
					companies: {
						...companies,
						features: companies.features.filter(
							(f) => f.properties?.sample !== false,
						),
					},
				}
			: data,
	);
}
export function deckWardFigures(
	data: Data,
	key: DeckMetricKey,
): DeckWardFigure[] {
	const records = sampleRecords(data);
	const hospitality = deckMetrics.some(
		(metric) =>
			metric.key === key && marketCategoryById(key as MarketCategoryId),
	);
	if (!hospitality)
		return records.map((record) => ({
			code: record.code,
			name: record.name,
			value: wardValue(record, key),
		}));
	const counts = categoryCounts(data.pois);
	return records.map((record) => ({
		code: record.code,
		name: record.name,
		// A missing POI layer leaves no figure at all; a ward the layer skips is 0.
		value: counts ? (counts.get(`${record.code}:${key}`) ?? 0) : null,
	}));
}

/**
 * The measured figures, largest first, capped at `limit`. Equal values fall in
 * name order so the same data always draws the same bars; a ward without a
 * figure is left out instead of being ranked as the smallest zero.
 */
export function topWards(
	figures: readonly DeckWardFigure[],
	limit = 12,
): DeckWardFigure[] {
	if (limit <= 0) return [];
	return figures
		.filter(
			(row): row is DeckWardFigure & { value: number } =>
				row.value !== null && Number.isFinite(row.value),
		)
		.sort(
			(a, b) =>
				b.value - a.value ||
				a.name.localeCompare(b.name, "vi") ||
				a.code.localeCompare(b.code),
		)
		.slice(0, limit);
}

/* ----------------------------------------------------------- POI structure */

export type PoiStructureRow = {
	id: string;
	label: Record<Locale, string>;
	color: string;
	count: number;
	/** Points in the group that carry a name; the rest are unnamed rows. */
	named: number;
};

export type PoiStructure = {
	loaded: boolean;
	total: number;
	named: number;
	/** Every published group, in `poiGroups` order, zero groups included. */
	rows: PoiStructureRow[];
};

/**
 * The whole published POI layer by group, with the named share of each group so
 * the deck can say 2,935 rows of which 1,750 are named. Groups are never
 * dropped: a group with no point is a measured zero and stays in the chart.
 */
const deckGroups = new Set([
	"food",
	"shopping",
	"education",
	"health",
	"tourism",
	"lodging",
	"other",
]);
function deckGroup(kind: string) {
	const group = poiGroup(kind);
	return deckGroups.has(group) ? group : "other";
}
export function poiStructure(data: Data): PoiStructure {
	const counts = new Map<string, { count: number; named: number }>();
	let total = 0;
	let named = 0;
	for (const feature of data.pois?.features ?? []) {
		const props = pointProperties(feature);
		const group = deckGroup(props.kind);
		const entry = counts.get(group) ?? { count: 0, named: 0 };
		entry.count += 1;
		if (props.name) entry.named += 1;
		counts.set(group, entry);
		total += 1;
		if (props.name) named += 1;
	}
	return {
		loaded: Boolean(data.pois),
		total,
		named,
		rows: poiGroups
			.filter((group) => deckGroups.has(group.id))
			.map((group) => {
				const entry = counts.get(group.id) ?? { count: 0, named: 0 };
				return {
					id: group.id,
					label: group.label,
					color: group.color,
					count: entry.count,
					named: entry.named,
				};
			}),
	};
}

/* ----------------------------------------------------------- company kinds */

export type CompanyKindRow = { kind: string; count: number };

export type CompanyKinds = {
	loaded: boolean;
	/** Sample points only: a row flagged for review is never counted. */
	total: number;
	/** Descending by count, then by kind, so the bars never reshuffle. */
	rows: CompanyKindRow[];
};

/**
 * The business sample by source kind. Two same-name branches stay two rows, no
 * enterprise code is read, and a row flagged `sample: false` is out of the
 * analytical sample the deck reports.
 */
export function companyKindCounts(data: Data): CompanyKinds {
	const counts = new Map<string, number>();
	let total = 0;
	for (const feature of data.companies?.features ?? []) {
		const props = pointProperties(feature);
		if (props.sample === false) continue;
		const kind = props.kind.trim();
		if (!kind) continue;
		counts.set(kind, (counts.get(kind) ?? 0) + 1);
		total += 1;
	}
	return {
		loaded: Boolean(data.companies),
		total,
		rows: [...counts]
			.map(([kind, count]) => ({ kind, count }))
			.sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind)),
	};
}

export function topCompanyKinds(data: Data, limit = 10): CompanyKindRow[] {
	if (limit <= 0) return [];
	return companyKindCounts(data).rows.slice(0, limit);
}

/* -------------------------------------------------------- opportunity grid */

export type DeckRegion = Bank | "outside";

const bankOfCode = new Map<string, DeckRegion>([
	...bankWardCodes.north.map((code) => [code, "north"] as const),
	...bankWardCodes.south.map((code) => [code, "south"] as const),
]);

/** The research proxy from `river.ts`; every other ward is "outside" it. */
export function deckRegion(code: string): DeckRegion {
	return bankOfCode.get(code.trim()) ?? "outside";
}

export type OpportunityPoint = {
	code: string;
	name: string;
	/** Residents per km² of the published ward area. */
	density: number | null;
	/** Rows recorded for the active matrix metric; null when its layer is absent. */
	count: number | null;
	/** Rows per 10,000 residents of that metric; null when either side is absent. */
	per10k: number | null;
	population: number | null;
	region: DeckRegion;
};

function ratio(
	numerator: number | null,
	denominator: number | null,
): number | null {
	if (numerator === null || denominator === null) return null;
	if (!Number.isFinite(numerator) || !Number.isFinite(denominator)) return null;
	if (denominator <= 0) return null;
	return numerator / denominator;
}

/** Rows of one matrix metric per ward; null when the layer never loaded. */
function matrixCountsByWard(
	data: Data,
	metric: MatrixMetricId,
	industry: Industry,
): Map<string, number> | null {
	const rows = matrixRows(data, metric, industry);
	if (!rows) return null;
	const counts = new Map<string, number>();
	for (const feature of rows) {
		const ward = pointProperties(feature).ward;
		if (!ward) continue;
		counts.set(ward, (counts.get(ward) ?? 0) + 1);
	}
	return counts;
}

/**
 * One row per published ward for the matrix metric the reader switched on. The
 * vertical axis reads that metric alone — never POI plus sample together — and a
 * ward whose layer never loaded carries no figure instead of a zero the reader
 * would read as a measured absence.
 */
export function opportunityPoints(
	data: Data,
	metric: MatrixMetricId = "poi",
	industry: Industry = "cafe",
): OpportunityPoint[] {
	const counts = matrixCountsByWard(data, metric, industry);
	return wardRecords(data).map((record) => {
		const count = counts ? (counts.get(record.code) ?? 0) : null;
		return {
			code: record.code,
			name: record.name,
			density: wardValue(record, "density"),
			count,
			per10k: count === null ? null : ratio(count * 10000, record.population),
			population: record.population,
			region: deckRegion(record.code),
		};
	});
}

/** Middle value of one measured axis; an empty axis has no median at all. */
export function median(values: readonly number[]): number | null {
	const measured = values.filter((value) => Number.isFinite(value));
	if (!measured.length) return null;
	const sorted = [...measured].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2
		? sorted[middle]
		: (sorted[middle - 1] + sorted[middle]) / 2;
}

export type Quadrant = "opportunity" | "saturated" | "oversupplied" | "sparse";

/**
 * Which side of the two medians a ward sits on: many residents and few places
 * is the opening, many of both is the saturated core.
 */
export function quadrantOf(
	density: number,
	per10k: number,
	medianDensity: number,
	medianPer10k: number,
): Quadrant {
	const dense = density >= medianDensity;
	const covered = per10k >= medianPer10k;
	if (dense) return covered ? "saturated" : "opportunity";
	return covered ? "oversupplied" : "sparse";
}

/* ------------------------------------------------------------- deck filters */

/**
 * Narrows the POI layer to one published group for the canvas. A null filter
 * hands the caller's own object back, so pressing and clearing a filter never
 * re-renders the map for nothing.
 */
export function filterPoiGroup(data: Data, group: string | null): Data {
	const id = group?.trim();
	if (!id || !data.pois) return data;
	const features = data.pois.features.filter(
		(feature) => deckGroup(pointProperties(feature).kind) === id,
	);
	if (features.length === data.pois.features.length) return data;
	return { ...data, pois: { ...data.pois, features } };
}

/** Narrows the business sample to one source kind for the canvas. */
export function filterCompanyKind(data: Data, kind: string | null): Data {
	const id = kind?.trim();
	if (!id || !data.companies) return data;
	const features = data.companies.features.filter(
		(feature) => pointProperties(feature).kind.trim() === id,
	);
	if (features.length === data.companies.features.length) return data;
	return { ...data, companies: { ...data.companies, features } };
}

/* ------------------------------------------------------------------ labels */

export function deckPoiLabel(id: string, locale: Locale): string {
	return poiGroupLabel(id, locale);
}

export function deckKindLabel(kind: string, locale: Locale): string {
	return kindLabel(kind, locale);
}
