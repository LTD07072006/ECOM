/**
 * Huế study — HUE-17 ward comparison and HUE-21 ward ranking.
 * Pure module: no React, no DOM, safe to unit test.
 *
 * Figures are read from the layers the page has already filtered, so a
 * comparison and a rank never mix scopes. `wardRecords` supplies population,
 * area, POI, business sites and clipped road length — keeping null for a layer
 * that never loaded apart from a measured zero — and this module adds only what
 * those records do not carry: POI groups, kiệt/ngõ and data coverage.
 */

import type { FeatureCollection } from "geojson";
import type { Locale } from "../../lib/i18n/locale";
import type { Data, Selection } from "./model";
import { poiGroup, poiGroups } from "./points";
import { roadProperties } from "./roads";
import {
	csvCell,
	formatWardNumber,
	type WardMetric,
	type WardRecord,
	wardExportPeriods,
	wardRecords,
	wardValue,
} from "./wards";

/** Five wards is the most the comparison table takes at once. */
export const compareLimit = 5;

/** Two or three wards per table; more splits into another table. */
export const comparePerTable = 3;

export type RankOrder = "desc" | "asc";

export type GroupCount = { id: string; count: number };

/* ------------------------------------------------------------ code selection */

/** Deduped codes in first-seen order, capped at five. */
export function compareCodes(codes: readonly string[]): string[] {
	const unique: string[] = [];
	for (const raw of codes) {
		const code = typeof raw === "string" ? raw.trim() : "";
		if (!code || unique.includes(code)) continue;
		unique.push(code);
	}
	return unique.slice(0, compareLimit);
}

export function canAddCode(codes: readonly string[]): boolean {
	return compareCodes(codes).length < compareLimit;
}

/** Adds one ward while a slot is free; a full list is left untouched. */
export function addCode(codes: readonly string[], code: string): string[] {
	const next = compareCodes(codes);
	const trimmed = code.trim();
	if (!trimmed || next.includes(trimmed) || !canAddCode(next)) return next;
	return [...next, trimmed];
}

/**
 * Removal is never blocked by the cap, the effective scope or the filter class:
 * a ward that a filter dropped can still be taken out (HUE-17 acceptance).
 */
export function removeCode(codes: readonly string[], code: string): string[] {
	const trimmed = code.trim();
	return compareCodes(codes).filter((entry) => entry !== trimmed);
}

/**
 * Replaces one slot, which is how a reader swaps a ward once all five are
 * taken. A ward already compared elsewhere moves into this slot instead of
 * appearing twice.
 */
export function swapCode(
	codes: readonly string[],
	index: number,
	code: string,
): string[] {
	const next = compareCodes(codes);
	const trimmed = code.trim();
	if (!trimmed || index < 0 || index >= next.length) return next;
	if (next[index] === trimmed) return next;
	const result = next.filter((entry) => entry !== trimmed);
	if (index < result.length) result[index] = trimmed;
	else result.push(trimmed);
	return result;
}

/* -------------------------------------------------------------------- ranking */

export type RankedWard = {
	code: string;
	name: string;
	/** Null when the metric has no figure — listed last, never ranked. */
	value: number | null;
	/** Competition rank: equal values share it and the next rank skips. */
	rank: number | null;
};

/**
 * Every ward in scope, ordered by one metric. Equal values share a rank; a ward
 * without a figure is listed after every measured value with no rank, so a
 * missing figure never reads as the smallest measured zero (HUE-21).
 */
export function rankWards(
	records: readonly WardRecord[],
	metricKey: string,
	order: RankOrder = "desc",
): RankedWard[] {
	const measured: { record: WardRecord; value: number }[] = [];
	const missing: WardRecord[] = [];
	for (const record of records) {
		const value = wardValue(record, metricKey);
		if (value === null || !Number.isFinite(value)) missing.push(record);
		else measured.push({ record, value });
	}
	const direction = order === "asc" ? 1 : -1;
	measured.sort(
		(a, b) =>
			direction * (a.value - b.value) ||
			a.record.name.localeCompare(b.record.name, "vi") ||
			a.record.code.localeCompare(b.record.code),
	);
	missing.sort(
		(a, b) =>
			a.name.localeCompare(b.name, "vi") || a.code.localeCompare(b.code),
	);

	const ranked: RankedWard[] = [];
	let previous: number | null = null;
	let rank = 0;
	measured.forEach((entry, position) => {
		if (previous === null || entry.value !== previous) {
			rank = position + 1;
			previous = entry.value;
		}
		ranked.push({
			code: entry.record.code,
			name: entry.record.name,
			value: entry.value,
			rank,
		});
	});
	for (const record of missing)
		ranked.push({
			code: record.code,
			name: record.name,
			value: null,
			rank: null,
		});
	return ranked;
}

/* -------------------------------------------------------------------- alleys */

export type AlleyStats = { segments: number; km: number };

/**
 * Kiệt and ngõ per ward, from each segment's clipped `wardMeters`: a segment
 * crossing two wards adds one segment and its own metres to each, never its
 * whole length to both (EC-32). Null when the road layer is not loaded, so an
 * absent layer is not drawn as a measured zero.
 */
export function alleyByWard(
	roads: FeatureCollection | undefined,
): Map<string, AlleyStats> | null {
	if (!roads) return null;
	const stats = new Map<string, AlleyStats>();
	for (const feature of roads.features) {
		if (feature.properties?.alley !== true) continue;
		const props = roadProperties(feature);
		for (const [code, metres] of Object.entries(props.wardMeters)) {
			if (!Number.isFinite(metres) || metres <= 0) continue;
			const entry = stats.get(code) ?? { segments: 0, km: 0 };
			entry.segments += 1;
			entry.km += metres / 1000;
			stats.set(code, entry);
		}
	}
	return stats;
}

/* ----------------------------------------------------------------- comparison */

export type WardCompare = {
	code: string;
	name: string;
	/** False when a filter dropped the ward from the effective scope. */
	inScope: boolean;
	record: WardRecord | null;
	/** Value of the metric the comparison bars follow. */
	value: number | null;
	pois: number | null;
	namedPois?: number | null;
	poiPer10k: number | null;
	companies: number | null;
	roadsKm: number | null;
	alleySegments: number | null;
	alleyKm: number | null;
	/** Share of the POI groups with at least one point, 0–100. */
	coverage: number | null;
	/** Null when the POI layer is not loaded, not a row of zeros. */
	groups: GroupCount[] | null;
};

/** POI points per group inside one ward, in `poiGroups` order. */
function groupsByWard(
	pois: FeatureCollection | undefined,
): Map<string, Map<string, number>> | null {
	if (!pois) return null;
	const byWard = new Map<string, Map<string, number>>();
	for (const feature of pois.features) {
		const raw = (feature.properties ?? {}) as Record<string, unknown>;
		const ward = typeof raw.ward === "string" ? raw.ward : "";
		if (!ward) continue;
		const kind = typeof raw.kind === "string" ? raw.kind : "";
		const entry = byWard.get(ward) ?? new Map<string, number>();
		const group = poiGroup(kind);
		entry.set(group, (entry.get(group) ?? 0) + 1);
		byWard.set(ward, entry);
	}
	return byWard;
}

/** One ward's POI counts per published group; null when it is not in scope. */
function groupRow(
	groups: Map<string, Map<string, number>> | null,
	code: string,
	inScope: boolean,
): GroupCount[] | null {
	if (!groups || !inScope) return null;
	return poiGroups.map((group) => ({
		id: group.id as string,
		count: groups.get(code)?.get(group.id) ?? 0,
	}));
}

/** Share of the POI groups actually carrying a point, 0–100. */
function coverageOf(groups: GroupCount[] | null): number | null {
	if (!groups) return null;
	const present = groups.filter((group) => group.count > 0).length;
	return (present / poiGroups.length) * 100;
}

/**
 * One row per compared ward, in the order the reader picked them. A code that
 * the effective scope dropped keeps its row with `inScope: false` and no
 * figures, so the reader can still see and remove it.
 */
export function compareWards(
	data: Data,
	codes: readonly string[],
	metricKey: string,
	names?: ReadonlyMap<string, string>,
): WardCompare[] {
	if (!codes.length) return [];
	const records = wardRecords(data);
	const byCode = new Map(records.map((record) => [record.code, record]));
	const groups = groupsByWard(data.pois);
	const alleys = alleyByWard(data.roads);
	return compareCodes(codes).map((code) => {
		const record = byCode.get(code) ?? null;
		const inScope = record !== null;
		const wardGroups = groupRow(groups, code, inScope);
		// A ward in scope with no alley is a measured zero; one outside the scope
		// has no known figure at all.
		const alley =
			inScope && alleys ? (alleys.get(code) ?? { segments: 0, km: 0 }) : null;
		return {
			code,
			name: record?.name ?? names?.get(code) ?? code,
			inScope,
			record,
			value: record ? wardValue(record, metricKey) : null,
			pois: record?.pois ?? null,
			namedPois: record?.namedPois ?? null,
			poiPer10k: record ? wardValue(record, "poiPer10k") : null,
			companies: record?.companies ?? null,
			roadsKm: record?.roadsKm ?? null,
			// A ward outside the scope has no known alleys, not zero metres.
			alleySegments: alley ? alley.segments : null,
			alleyKm: alley ? alley.km : null,
			coverage: coverageOf(wardGroups),
			groups: wardGroups,
		};
	});
}

/** The ward's own feature, so a row can locate it on the map. */
export function wardSelection(data: Data, code: string): Selection | null {
	const feature = data.wards?.features.find((entry) => {
		const raw = (entry.properties ?? {}) as Record<string, unknown>;
		const own = typeof raw.code === "string" ? raw.code : "";
		const id = typeof raw.id === "string" ? raw.id : "";
		return (own || id) === code;
	});
	return feature ? { dataset: "wards", feature } : null;
}

/* ---------------------------------------------------------------------- export */

/** Numbers stay machine-readable: dot decimals, no grouping, no quotes. */
function csvNumber(value: number | null): string {
	if (value === null || !Number.isFinite(value)) return "";
	return String(Number(value.toFixed(6)));
}

export type CompareScope = {
	/** Human summary of the active filters, or the all-city default. */
	filterLabel: string;
};

/**
 * CSV of the wards on screen — the compared set only, so the file keeps the
 * scope the reader chose. Unit and period sit in the headers; POI groups get one
 * column each so the table stays machine-readable.
 */
export function compareCsv(
	rows: readonly WardCompare[],
	metric: WardMetric,
	locale: Locale,
	scope: CompareScope,
): string {
	const headers =
		locale === "vi"
			? [
					"Mã",
					"Phường, xã",
					"Trong phạm vi lọc hiện tại",
					"Dân số hồ sơ (người)",
					"Diện tích (km²)",
					"Mật độ (người/km²)",
					"POI (điểm)",
					"POI/10.000 dân (điểm)",
					"Cơ sở kinh doanh (mẫu)",
					"Đường đã cắt (km)",
					"Kiệt, ngõ (đoạn)",
					"Kiệt, ngõ (km)",
					"Độ phủ nhóm POI (%)",
				]
			: [
					"Code",
					"Ward or commune",
					"In current filter scope",
					"Profile population (people)",
					"Area (km²)",
					"Density (people/km²)",
					"POI (places)",
					"POI per 10,000 people (places)",
					"Business sites (sample)",
					"Clipped road length (km)",
					"Kiệt/ngõ segments",
					"Kiệt/ngõ (km)",
					"POI group coverage (%)",
				];
	for (const group of poiGroups)
		headers.push(
			`${group.label[locale]} (${locale === "vi" ? "điểm" : "places"})`,
		);
	headers.push(
		"named_pois",
		locale === "vi"
			? `Kỳ dữ liệu — ${metric.label.vi}`
			: `Data period — ${metric.label.en}`,
		locale === "vi" ? "Phạm vi lọc" : "Filter scope",
	);

	const yes = locale === "vi" ? "Có" : "Yes";
	const no = locale === "vi" ? "Không" : "No";
	const body = rows.map((row) =>
		[
			csvCell(row.code),
			csvCell(row.name),
			csvCell(row.inScope ? yes : no),
			csvNumber(row.record?.population ?? null),
			csvNumber(row.record?.areaKm2 ?? null),
			csvNumber(row.record ? wardValue(row.record, "density") : null),
			csvNumber(row.pois),
			csvNumber(row.poiPer10k),
			csvNumber(row.companies),
			csvNumber(row.roadsKm),
			csvNumber(row.alleySegments),
			csvNumber(row.alleyKm),
			csvNumber(row.coverage),
			...(row.groups ?? poiGroups.map(() => null)).map((group) =>
				csvNumber(group?.count ?? null),
			),
			csvNumber(row.namedPois ?? row.record?.namedPois ?? null),
			csvCell(wardExportPeriods(locale)),
			csvCell(scope.filterLabel),
		].join(","),
	);
	return [headers.map(csvCell).join(","), ...body].join("\n");
}

/** Figure for a comparison cell; a missing layer stays an em dash. */
export function formatFigure(
	value: number | null,
	decimals: number,
	locale: Locale,
): string {
	return formatWardNumber(value, decimals, locale);
}
