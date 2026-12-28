/**
 * Huế study — Atlas of the 40 published units, and the shortlist that follows it.
 * Pure module: no React, no DOM, no network, safe to unit test.
 *
 * One metric colours one city per read. Figures come from the layers the page
 * already holds, so a ward block, a bank total and a shortlist row never mix
 * scopes. A layer that never loaded stays null rather than a measured zero, and
 * a ward the reader's exclusion rules dropped is reported with its reason
 * instead of disappearing.
 *
 * Periods differ on purpose and are reported per metric: population and area are
 * the 2025 administrative records, POI counts are the 03/12/2026 OSM snapshot,
 * business sites mix OSM 03/12/2026 with Overture 18/11/2026.
 */

import type { Locale } from "../../../lib/i18n/locale";
import type { Data } from "../model";
import type { GroupCount } from "../points";
import { poiGroup, poiGroups } from "../points";
import { type Bank, bankOrder, bankWardCodes } from "../river";
import { alleyByWard } from "../ward-analysis";
import { wardMissingColor, wardRecords, wardTint } from "../wards";

/** Every published group, in layer order, so gaps are comparable across wards. */
export const atlasGroupIds: readonly string[] = poiGroups.map(
	(group) => group.id,
);

/* -------------------------------------------------------------------- metrics */

export type AtlasMetricKey =
	| "population"
	| "density"
	| "companies"
	| "poiDensity"
	| "sector"
	| "streetDensity"
	| "alleyDensity"
	| "coverage"
	| "gaps";

export type AtlasMetric = {
	key: AtlasMetricKey;
	label: { vi: string; en: string };
	unit: { vi: string; en: string };
	period: { vi: string; en: string };
	decimals: number;
	/** A categorical metric paints a published POI group, not a ramp class. */
	categorical?: boolean;
	/** True when a lower figure is the better one (gaps, missing groups). */
	inverse?: boolean;
};

const profilePeriod = {
	vi: "Hồ sơ hành chính",
	en: "Administrative record",
} as const;
const poiPeriod = {
	vi: "Dữ liệu OSM 03/12/2026",
	en: "OSM data 03/12/2026",
} as const;

export const atlasMetrics: readonly AtlasMetric[] = [
	{
		key: "population",
		label: { vi: "Dân số hồ sơ", en: "Profile population" },
		unit: { vi: "người", en: "people" },
		period: profilePeriod,
		decimals: 0,
	},
	{
		key: "density",
		label: { vi: "Mật độ dân số", en: "Population density" },
		unit: { vi: "người/km²", en: "people/km²" },
		period: profilePeriod,
		decimals: 0,
	},
	{
		key: "companies",
		label: { vi: "Cơ sở kinh doanh (mẫu)", en: "Business sites (sample)" },
		unit: { vi: "điểm", en: "points" },
		period: {
			vi: "OSM 03/12/2026 · Overture 18/11/2026",
			en: "OSM 03/12/2026 · Overture 18/11/2026",
		},
		decimals: 0,
	},
	{
		key: "poiDensity",
		label: { vi: "POI trên km²", en: "POI per km²" },
		unit: { vi: "điểm/km²", en: "places/km²" },
		period: {
			vi: "POI 03/12/2026 · diện tích hồ sơ",
			en: "POI 03/12/2026 · profile area",
		},
		decimals: 1,
	},
	{
		key: "sector",
		label: { vi: "Nhóm dịch vụ trội", en: "Dominant POI sector" },
		unit: { vi: "% số POI", en: "% of POI" },
		period: poiPeriod,
		decimals: 0,
		categorical: true,
	},
	{
		key: "streetDensity",
		label: {
			vi: "Mật độ đường phố (không gồm kiệt, ngõ)",
			en: "Street density (alleys excluded)",
		},
		unit: { vi: "km/km²", en: "km/km²" },
		period: {
			vi: "Đường 03/12/2026 · diện tích hồ sơ",
			en: "Roads 03/12/2026 · profile area",
		},
		decimals: 2,
	},
	{
		key: "alleyDensity",
		label: { vi: "Mật độ kiệt, ngõ", en: "Alley density" },
		unit: { vi: "km/km²", en: "km/km²" },
		period: {
			vi: "Đường 03/12/2026 · diện tích hồ sơ",
			en: "Roads 03/12/2026 · profile area",
		},
		decimals: 2,
	},
	{
		key: "coverage",
		label: { vi: "Độ phủ nhóm POI", en: "POI group coverage" },
		unit: { vi: "% nhóm có điểm", en: "% of groups with a point" },
		period: poiPeriod,
		decimals: 0,
	},
	{
		key: "gaps",
		label: {
			vi: "Nhóm dịch vụ còn thiếu",
			en: "Missing service groups",
		},
		unit: { vi: "nhóm", en: "groups" },
		period: poiPeriod,
		decimals: 0,
		inverse: true,
	},
];

export function atlasMetric(key: string): AtlasMetric {
	return atlasMetrics.find((metric) => metric.key === key) ?? atlasMetrics[1];
}

/** Five rank-held classes over the shared ward ramp. */
export const atlasBins = 5;

/** A unit the reader's rules dropped, so it is never read as a low value. */
export const atlasExcludedColor = "#b8b1a2";

/* ----------------------------------------------------------------------- rows */

export type AtlasRow = {
	code: string;
	name: string;
	admin: "ward" | "commune";
	/** One of the four wards in the two-bank proxy, null elsewhere. */
	bank: Bank | null;
	population: number | null;
	areaKm2: number | null;
	pois: number | null;
	companies: number | null;
	/** Clipped length of every road in the ward, alleys included. */
	roadsKm: number | null;
	/** `roadsKm` minus the alley share; null when the road layer did not load. */
	streetKm: number | null;
	alleySegments: number | null;
	alleyKm: number | null;
	/** All published groups with their count, null when the POI layer is absent. */
	groups: GroupCount[] | null;
	/** Share of the published groups holding at least one point, 0–100. */
	coverage: number | null;
	/** Group ids with no point at all in this unit, null without the layer. */
	gaps: string[] | null;
	/** Group carrying the most points, null without the layer or a point. */
	sector: string | null;
	/** The dominant group's share of the unit's POI, 0–100. */
	sectorShare: number | null;
};

function ratio(
	numerator: number | null,
	denominator: number | null,
): number | null {
	if (numerator === null || denominator === null) return null;
	if (!Number.isFinite(numerator) || !Number.isFinite(denominator)) return null;
	// A zero area is "no data", never Infinity.
	if (denominator <= 0) return null;
	return numerator / denominator;
}

const bankOf = new Map<string, Bank>();
for (const bank of bankOrder)
	for (const code of bankWardCodes[bank]) bankOf.set(code, bank);

function groupsByWard(
	pois: GeoJSON.FeatureCollection | undefined,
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

/** One row per published ward or commune, in the wards layer's order. */
export function atlasRows(data: Data): AtlasRow[] {
	const counts = groupsByWard(data.pois);
	const alleys = alleyByWard(data.roads);
	const sampleData: Data = data.companies
		? {
				...data,
				companies: {
					...data.companies,
					features: data.companies.features.filter(
						(f) => f.properties?.sample !== false,
					),
				},
			}
		: data;
	return wardRecords(sampleData).map((record) => {
		const own = counts?.get(record.code);
		const groups: GroupCount[] | null = counts
			? poiGroups.map((group) => ({
					id: group.id,
					count: own?.get(group.id) ?? 0,
				}))
			: null;
		const present = groups?.filter((group) => group.count > 0) ?? [];
		const leader = groups
			? [...groups].sort(
					(left, right) =>
						right.count - left.count || left.id.localeCompare(right.id),
				)[0]
			: undefined;
		const total = groups
			? groups.reduce((sum, group) => sum + group.count, 0)
			: 0;
		const alleyKm = data.roads ? (alleys?.get(record.code)?.km ?? 0) : null;
		return {
			code: record.code,
			name: record.name,
			admin: record.admin,
			bank: bankOf.get(record.code) ?? null,
			population: record.population,
			areaKm2: record.areaKm2,
			pois: record.pois,
			companies: record.companies,
			roadsKm: record.roadsKm,
			streetKm:
				record.roadsKm === null
					? null
					: Math.max(0, record.roadsKm - (alleyKm ?? 0)),
			alleySegments: data.roads
				? (alleys?.get(record.code)?.segments ?? 0)
				: null,
			alleyKm,
			groups,
			coverage: groups ? (present.length / poiGroups.length) * 100 : null,
			gaps: groups
				? groups.filter((group) => group.count === 0).map((group) => group.id)
				: null,
			sector:
				groups && total > 0 && leader && leader.count > 0 ? leader.id : null,
			sectorShare:
				groups && total > 0 && leader ? (leader.count / total) * 100 : null,
		};
	});
}

/** The figure a metric colours, ranks and scales by; null when unmeasured. */
export function atlasValue(row: AtlasRow, key: AtlasMetricKey): number | null {
	switch (key) {
		case "population":
			return row.population;
		case "density":
			return ratio(row.population, row.areaKm2);
		case "companies":
			return row.companies;
		case "poiDensity":
			return ratio(row.pois, row.areaKm2);
		case "sector":
			return row.sectorShare;
		case "streetDensity":
			return ratio(row.streetKm, row.areaKm2);
		case "alleyDensity":
			return ratio(row.alleyKm, row.areaKm2);
		case "coverage":
			return row.coverage;
		case "gaps":
			return row.gaps === null ? null : row.gaps.length;
	}
}

export type AtlasCellStatus =
	| "missing-layer"
	| "not-recorded-in-sample"
	| "recorded";

/**
 * Distinguishes an unloaded layer / invalid denominator (`missing-layer`) from
 * a loaded layer that records zero observations in the ward sample
 * (`not-recorded-in-sample`).
 */
export function atlasCellStatus(
	row: AtlasRow,
	key: AtlasMetricKey,
): AtlasCellStatus {
	if (key === "sector") {
		if (row.groups === null) return "missing-layer";
		return row.pois === 0 || !row.sector
			? "not-recorded-in-sample"
			: "recorded";
	}
	const value = atlasValue(row, key);
	if (value === null || !Number.isFinite(value)) return "missing-layer";
	if (key === "alleyDensity") {
		return (row.alleySegments ?? 0) === 0 || (row.alleyKm ?? 0) === 0
			? "not-recorded-in-sample"
			: "recorded";
	}
	if (key === "companies") {
		return row.companies === 0 ? "not-recorded-in-sample" : "recorded";
	}
	if (key === "poiDensity" || key === "coverage" || key === "gaps") {
		return row.pois === 0 ? "not-recorded-in-sample" : "recorded";
	}
	return "recorded";
}

/* -------------------------------------------------------------- classification */

export type AtlasBucket = {
	index: number;
	color: string;
	/** Lowest and highest value actually in the class, null when empty. */
	from: number | null;
	to: number | null;
	count: number;
};

export type AtlasSectorClass = { id: string; color: string; count: number };

export type AtlasClassification = {
	metric: AtlasMetric;
	buckets: AtlasBucket[];
	/** Groups acting as a ward's dominant sector, heaviest first. */
	sectors: AtlasSectorClass[];
	/** Fill colour per measured unit; an unmeasured unit is absent from the map. */
	fill: Map<string, string>;
	/** Codes with no figure for this metric, kept apart from a measured zero. */
	missing: string[];
	/** Loaded-layer codes with zero recorded sample observations for this metric. */
	notRecorded: string[];
};

export function sectorColor(id: string): string {
	return poiGroups.find((group) => group.id === id)?.color ?? wardMissingColor;
}

/**
 * Five rank-held classes over the measured units: equal-interval classes leave
 * three of five empty once one unit leads the rest by an order of magnitude,
 * while a ranked split keeps every class readable. Each class still reports the
 * real value range it covers. A categorical metric paints the published group
 * colour and reports how many units it leads, so the legend never invents a
 * share.
 */
export function classifyAtlas(
	rows: readonly AtlasRow[],
	key: AtlasMetricKey,
	bins: number = atlasBins,
): AtlasClassification {
	const metric = atlasMetric(key);
	const measured: { code: string; value: number }[] = [];
	const missing: string[] = [];
	const notRecorded: string[] = [];
	for (const row of rows) {
		const status = atlasCellStatus(row, key);
		const value = atlasValue(row, key);
		if (status === "not-recorded-in-sample") {
			notRecorded.push(row.code);
			if (value === null || !Number.isFinite(value)) missing.push(row.code);
			continue;
		}
		if (status === "missing-layer" || value === null || !Number.isFinite(value))
			missing.push(row.code);
		else measured.push({ code: row.code, value });
	}

	const fill = new Map<string, string>();
	if (metric.categorical) {
		const counts = new Map<string, number>();
		for (const row of rows) {
			if (!row.sector || atlasCellStatus(row, key) !== "recorded") continue;
			fill.set(row.code, sectorColor(row.sector));
			counts.set(row.sector, (counts.get(row.sector) ?? 0) + 1);
		}
		const sectors = poiGroups
			.map((group) => ({
				id: group.id,
				color: group.color,
				count: counts.get(group.id) ?? 0,
			}))
			.filter((sector) => sector.count > 0)
			.sort(
				(left, right) =>
					right.count - left.count || left.id.localeCompare(right.id),
			);
		return { metric, buckets: [], sectors, fill, missing, notRecorded };
	}

	const count = Math.min(7, Math.max(3, Math.round(bins)));
	const buckets: AtlasBucket[] = [];
	for (let index = 0; index < count; index += 1)
		buckets.push({
			index,
			color: wardTint(index, count),
			from: null,
			to: null,
			count: 0,
		});
	if (measured.length) {
		const sorted = measured.map((entry) => entry.value).sort((a, b) => a - b);
		for (const entry of measured) {
			// Rank-held classes: ties share a class instead of straddling two.
			let lower = 0;
			for (const other of sorted) if (other < entry.value) lower += 1;
			const index = Math.min(
				count - 1,
				Math.floor((lower * count) / sorted.length),
			);
			const bucket = buckets[index];
			bucket.count += 1;
			bucket.from =
				bucket.from === null ? entry.value : Math.min(bucket.from, entry.value);
			bucket.to =
				bucket.to === null ? entry.value : Math.max(bucket.to, entry.value);
			fill.set(entry.code, bucket.color);
		}
	}
	return { metric, buckets, sectors: [], fill, missing, notRecorded };
}

/* ------------------------------------------------------------------- ranking */

export type AtlasRanked = {
	row: AtlasRow;
	value: number | null;
	/** Competition rank; equal figures share it and the next rank skips. */
	rank: number | null;
};

/** Measured units first on the reader's order, then the unmeasured ones. */
export function rankAtlasRows(
	rows: readonly AtlasRow[],
	key: AtlasMetricKey,
	order: "desc" | "asc" = "desc",
): AtlasRanked[] {
	const value = (row: AtlasRow) => atlasValue(row, key);
	const measured = rows
		.filter((row) => {
			const figure = value(row);
			return figure !== null && Number.isFinite(figure);
		})
		.sort((left, right) => {
			const a = value(left) as number;
			const b = value(right) as number;
			const direction = order === "asc" ? 1 : -1;
			return (
				direction * (a - b) ||
				left.name.localeCompare(right.name, "vi") ||
				left.code.localeCompare(right.code)
			);
		});
	const unmeasured = rows
		.filter((row) => !measured.includes(row))
		.sort(
			(left, right) =>
				left.name.localeCompare(right.name, "vi") ||
				left.code.localeCompare(right.code),
		);

	const ranked: AtlasRanked[] = [];
	let previous: number | null = null;
	let rank = 0;
	measured.forEach((row, position) => {
		const figure = value(row) as number;
		if (previous === null || figure !== previous) {
			rank = position + 1;
			previous = figure;
		}
		ranked.push({ row, value: figure, rank });
	});
	for (const row of unmeasured) ranked.push({ row, value: null, rank: null });
	return ranked;
}

/* ---------------------------------------------------------------- exclusions */

export type AtlasThresholdKey =
	| "population"
	| "density"
	| "poiDensity"
	| "coverage";

export type AtlasExclusions = {
	/** Keep units at or above this figure; null means the rule is off. */
	population: number | null;
	density: number | null;
	poiDensity: number | null;
	coverage: number | null;
	/** Drop units with no figure at all on the active metric. */
	requireData: boolean;
};

export const noExclusions: AtlasExclusions = {
	population: null,
	density: null,
	poiDensity: null,
	coverage: null,
	requireData: false,
};

export function hasExclusions(rules: AtlasExclusions): boolean {
	if (rules.requireData) return true;
	for (const key of [
		"population",
		"density",
		"poiDensity",
		"coverage",
	] as const)
		if (typeof rules[key] === "number" && Number.isFinite(rules[key]))
			return true;
	return false;
}

/** A threshold that is off, or not a number, never drops anything. */
function threshold(value: number | null): number | null {
	if (typeof value !== "number" || !Number.isFinite(value)) return null;
	return value;
}

export type ExclusionReason = {
	id: AtlasThresholdKey | "missing";
	/** The reader's limit, null for the missing-figure rule. */
	limit: number | null;
	/** The unit's own figure, null when it has none. */
	value: number | null;
};

export type AtlasExcluded = {
	code: string;
	name: string;
	reasons: ExclusionReason[];
};

const thresholdKeys: readonly AtlasThresholdKey[] = [
	"population",
	"density",
	"poiDensity",
	"coverage",
];

/**
 * Splits the units by the reader's rules. A rule only drops a unit that carries
 * a figure below its limit: an unmeasured unit is "unknown", so it falls only to
 * the explicit missing-figure rule and is never read as the lowest value.
 */
export function applyExclusions(
	rows: readonly AtlasRow[],
	rules: AtlasExclusions,
	key: AtlasMetricKey,
): { kept: AtlasRow[]; excluded: AtlasExcluded[] } {
	const kept: AtlasRow[] = [];
	const excluded: AtlasExcluded[] = [];
	for (const row of rows) {
		const reasons: ExclusionReason[] = [];
		for (const rule of thresholdKeys) {
			const limit = threshold(rules[rule]);
			if (limit === null) continue;
			const value = atlasValue(row, rule);
			if (value === null) continue;
			if (value < limit) reasons.push({ id: rule, limit, value });
		}
		if (rules.requireData && atlasValue(row, key) === null)
			reasons.push({ id: "missing", limit: null, value: null });
		if (reasons.length)
			excluded.push({ code: row.code, name: row.name, reasons });
		else kept.push(row);
	}
	return { kept, excluded };
}

/* -------------------------------------------------------------------- banks */

export type AtlasBank = {
	bank: Bank;
	/** Codes the conventional bank list names, and the ones it does not carry. */
	codes: string[];
	missing: string[];
	rows: AtlasRow[];
	population: number | null;
	areaKm2: number | null;
	density: number | null;
	pois: number | null;
	poiDensity: number | null;
	companies: number | null;
	streetKm: number | null;
	alleyKm: number | null;
	groups: GroupCount[] | null;
	coverage: number | null;
	sector: string | null;
	sectorShare: number | null;
};

function sumOrNull(values: readonly (number | null)[]): number | null {
	if (!values.length) return null;
	let total = 0;
	for (const value of values) {
		if (value === null || !Number.isFinite(value)) return null;
		total += value;
	}
	return total;
}

/**
 * The two banks on the same indicators. This is the conventional four-ward proxy
 * from `river.ts`, not a published boundary and never a per-point bank: a ward
 * polygon can still straddle the river or a canal.
 */
export function atlasBanks(rows: readonly AtlasRow[]): AtlasBank[] {
	const byCode = new Map(rows.map((row) => [row.code, row]));
	return bankOrder.map((bank) => {
		const codes = [...bankWardCodes[bank]];
		const own: AtlasRow[] = [];
		const missing: string[] = [];
		for (const code of codes) {
			const row = byCode.get(code);
			if (row) own.push(row);
			else missing.push(code);
		}
		const complete = missing.length === 0;
		const total = (pick: (row: AtlasRow) => number | null) =>
			complete ? sumOrNull(own.map(pick)) : null;
		const groups = complete
			? poiGroups.map((group) => ({
					id: group.id,
					count: own.reduce(
						(sum, row) =>
							sum +
							(row.groups?.find((entry) => entry.id === group.id)?.count ?? 0),
						0,
					),
				}))
			: null;
		const present = groups?.filter((group) => group.count > 0) ?? [];
		const leader = groups
			? [...groups].sort(
					(left, right) =>
						right.count - left.count || left.id.localeCompare(right.id),
				)[0]
			: undefined;
		const pois = total((row) => row.pois);
		return {
			bank,
			codes,
			missing,
			rows: own,
			population: total((row) => row.population),
			areaKm2: total((row) => row.areaKm2),
			density: ratio(
				total((row) => row.population),
				total((row) => row.areaKm2),
			),
			pois,
			poiDensity: ratio(
				pois,
				total((row) => row.areaKm2),
			),
			companies: total((row) => row.companies),
			streetKm: total((row) => row.streetKm),
			alleyKm: total((row) => row.alleyKm),
			groups,
			coverage: groups ? (present.length / poiGroups.length) * 100 : null,
			sector:
				groups && pois !== null && pois > 0 && leader && leader.count > 0
					? leader.id
					: null,
			sectorShare:
				groups && pois !== null && pois > 0 && leader
					? (leader.count / pois) * 100
					: null,
		};
	});
}

/** The same metric read on a bank aggregate, with a ratio of the sums. */
export function atlasBankValue(
	bank: AtlasBank,
	key: AtlasMetricKey,
): number | null {
	switch (key) {
		case "population":
			return bank.population;
		case "density":
			return bank.density;
		case "companies":
			return bank.companies;
		case "poiDensity":
			return bank.poiDensity;
		case "sector":
			return bank.sectorShare;
		case "streetDensity":
			return ratio(bank.streetKm, bank.areaKm2);
		case "alleyDensity":
			return ratio(bank.alleyKm, bank.areaKm2);
		case "coverage":
			return bank.coverage;
		case "gaps":
			return bank.groups
				? bank.groups.filter((group) => group.count === 0).length
				: null;
	}
}

/* ------------------------------------------------------------ group coverage */

export type AtlasGroupRead = {
	id: string;
	total: number;
	/** Units holding at least one point of this group. */
	units: number;
	/** Units in `units` order that hold none, so a gap names its reader. */
	missing: string[];
};

/** One row per published group, across the units passed in (the kept set). */
export function atlasGroupCoverage(
	rows: readonly AtlasRow[],
): AtlasGroupRead[] | null {
	if (!rows.length || rows.some((row) => row.groups === null)) return null;
	return poiGroups.map((group) => {
		let total = 0;
		const missing: string[] = [];
		for (const row of rows) {
			const count =
				row.groups?.find((entry) => entry.id === group.id)?.count ?? 0;
			total += count;
			if (count === 0) missing.push(row.name);
		}
		return {
			id: group.id,
			total,
			units: rows.length - missing.length,
			missing,
		};
	});
}

/* --------------------------------------------------------------------- scope */

/** The map scope holds at most three units, as the page states. */
export const scopeLimit = 3;

/**
 * Adds a unit to the map scope while a slot is free. A code the scope already
 * holds and a full scope are both left untouched: the ward name press locates
 * a unit, it never removes one.
 */
export function scopeAdd(
	wards: readonly string[],
	code: string,
	limit: number = scopeLimit,
): string[] {
	const trimmed = code.trim();
	if (!trimmed || wards.includes(trimmed) || wards.length >= limit)
		return [...wards];
	return [...wards, trimmed];
}

/* ----------------------------------------------------------------- shortlist */

/** Two reasons are the point of the exercise; three is the ceiling. */
export const shortlistMin = 2;
export const shortlistMax = 3;

export type ShortlistEntry = { code: string; reason: string };

/** Adds a unit while a slot is free; a full list is left untouched. */
export function shortlistAdd(
	list: readonly ShortlistEntry[],
	code: string,
): ShortlistEntry[] {
	const next = normalizeShortlist(list);
	const trimmed = code.trim();
	if (!trimmed || next.some((entry) => entry.code === trimmed)) return next;
	if (next.length >= shortlistMax) return next;
	return [...next, { code: trimmed, reason: "" }];
}

export function shortlistRemove(
	list: readonly ShortlistEntry[],
	code: string,
): ShortlistEntry[] {
	return normalizeShortlist(list).filter((entry) => entry.code !== code);
}

export function shortlistHas(
	list: readonly ShortlistEntry[],
	code: string,
): boolean {
	return list.some((entry) => entry.code === code);
}

/** Writes the reason for one unit; text is kept as typed, only trimmed of edges. */
export function shortlistReason(
	list: readonly ShortlistEntry[],
	code: string,
	reason: string,
): ShortlistEntry[] {
	return normalizeShortlist(list).map((entry) =>
		entry.code === code ? { ...entry, reason } : entry,
	);
}

/** Compare opens once two units carry a written reason. */
export function shortlistReady(list: readonly ShortlistEntry[]): boolean {
	const next = normalizeShortlist(list);
	return (
		next.length >= shortlistMin &&
		next.every((entry) => entry.reason.trim().length > 0)
	);
}

function normalizeShortlist(list: readonly ShortlistEntry[]): ShortlistEntry[] {
	const seen = new Set<string>();
	const next: ShortlistEntry[] = [];
	for (const entry of list) {
		const code = typeof entry?.code === "string" ? entry.code.trim() : "";
		if (!code || seen.has(code)) continue;
		seen.add(code);
		next.push({
			code,
			reason: typeof entry.reason === "string" ? entry.reason : "",
		});
		if (next.length >= shortlistMax) break;
	}
	return next;
}

/** The storage key the study keeps its shortlist under, in this tab's origin. */
export const shortlistStorageKey = "hue.atlas.shortlist.v1";

export function encodeShortlist(list: readonly ShortlistEntry[]): string {
	return JSON.stringify(normalizeShortlist(list));
}

/** Anything unreadable reads as an empty shortlist, never as a crash. */
export function decodeShortlist(
	raw: string | null | undefined,
): ShortlistEntry[] {
	if (typeof raw !== "string" || !raw.trim()) return [];
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return [];
	}
	if (!Array.isArray(parsed)) return [];
	const entries: ShortlistEntry[] = [];
	for (const entry of parsed) {
		if (!entry || typeof entry !== "object") continue;
		const { code, reason } = entry as { code?: unknown; reason?: unknown };
		if (typeof code !== "string") continue;
		entries.push({
			code,
			reason: typeof reason === "string" ? reason : "",
		});
	}
	return normalizeShortlist(entries);
}

/* ------------------------------------------------------------------- numbers */

const formats = new Map<string, Intl.NumberFormat>();

export function atlasNumber(
	value: number | null,
	decimals: number,
	locale: Locale,
): string {
	if (value === null || !Number.isFinite(value)) return "—";
	const key = `${locale}:${decimals}`;
	let formatter = formats.get(key);
	if (!formatter) {
		formatter = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
			minimumFractionDigits: decimals,
			maximumFractionDigits: decimals,
		});
		formats.set(key, formatter);
	}
	return formatter.format(value);
}

/** "12.548 người/km²", or an em dash when the figure is missing. */
export function atlasFigure(
	value: number | null,
	metric: AtlasMetric,
	locale: Locale,
): string {
	const number = atlasNumber(value, metric.decimals, locale);
	return number === "—" ? number : `${number} ${metric.unit[locale]}`;
}

/**
 * Keeps only populated legend classes with a real range, so a filtered view
 * with one kept unit does not display empty `—` intervals while `classifyAtlas`
 * still preserves the full class table.
 */
export function visibleAtlasBuckets(
	buckets: readonly AtlasBucket[],
): AtlasBucket[] {
	return buckets.filter(
		(bucket) => bucket.count > 0 && bucket.from !== null && bucket.to !== null,
	);
}

/**
 * Formats a legend bucket range; returns a single formatted value when both
 * ends display identically (single unit or ties), avoiding `X–X`.
 */
export function atlasBucketRange(
	bucket: AtlasBucket,
	metric: AtlasMetric,
	locale: Locale,
): string {
	if (bucket.from === null || bucket.to === null) return "—";
	const from = atlasNumber(bucket.from, metric.decimals, locale);
	const to = atlasNumber(bucket.to, metric.decimals, locale);
	return from === to ? from : `${from}–${to}`;
}
