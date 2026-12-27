/**
 * Huế wards — scope, choropleth classification, adjacency and table export.
 * Pure module: no React, safe to unit test.
 *
 * Reads only published layers. Roads arrive pre-clipped as
 * `properties.wardMeters: Record<wardCode, metres>`; this module never clips or
 * derives geometry, so a road crossing two wards is counted once per ward with
 * the length that actually falls inside each.
 */

import type { Feature, FeatureCollection } from "geojson";
import type { Locale } from "../../lib/i18n/locale";
import type { Data } from "./model";
import { wardRoadTotals } from "./scope-stats";
import {
	countFeaturesByWard,
	featureProperties,
	wardPoiCounts,
} from "./workspace-data";

export type WardAdminType = "all" | "ward" | "commune";
export type WardBinMode = "equal" | "quantile";

export type WardMetricKey =
	| "population"
	| "density"
	| "areaKm2"
	| "pois"
	| "poiDensity"
	| "poiPer10k"
	| "companies"
	| "roadsKm"
	| "roadDensity";

export type WardFilters = {
	/** Ward codes the reader picked. Empty means no code restriction. */
	codes: string[];
	metric: string;
	/** Number of classes, clamped to 5–7. */
	binCount: number;
	binMode: WardBinMode;
	admin: WardAdminType;
	/** Keep only the codes in `codes`. */
	isolate: boolean;
	/** Legend classes to keep. Empty means every class. */
	bins: number[];
	/** Ward fill opacity, 0–1. */
	opacity: number;
	/**
	 * True once the reader explicitly dragged the ward opacity slider.
	 * Distinguishes an untouched default from an explicit manual value (including 0).
	 */
	opacityManual?: boolean;
};

export const initialWards: WardFilters = {
	codes: [],
	metric: "population",
	binCount: 5,
	binMode: "equal",
	admin: "all",
	isolate: false,
	bins: [],
	opacity: 0.82,
	opacityManual: undefined,
};

/** True only when the reader explicitly adjusted ward opacity. */
export function isWardOpacityManual(
	filters: Pick<WardFilters, "opacityManual">,
): boolean {
	return filters.opacityManual === true;
}

export type WardMetric = {
	key: WardMetricKey;
	label: { vi: string; en: string };
	unit: { vi: string; en: string };
	/** Source record or snapshot date, so a figure is never read as a census count. */
	period: { vi: string; en: string };
	decimals: number;
};

export const wardMetrics: readonly WardMetric[] = [
	{
		key: "population",
		label: { vi: "Dân số hồ sơ", en: "Profile population" },
		unit: { vi: "người", en: "people" },
		period: {
			vi: "Hồ sơ sắp xếp đơn vị hành chính",
			en: "Administrative reorganisation profile",
		},
		decimals: 0,
	},
	{
		key: "density",
		label: { vi: "Mật độ dân số", en: "Population density" },
		unit: { vi: "người/km²", en: "people/km²" },
		period: {
			vi: "Hồ sơ sắp xếp đơn vị hành chính",
			en: "Administrative reorganisation profile",
		},
		decimals: 0,
	},
	{
		key: "areaKm2",
		label: { vi: "Diện tích hồ sơ", en: "Profile area" },
		unit: { vi: "km²", en: "km²" },
		period: {
			vi: "Hồ sơ sắp xếp đơn vị hành chính",
			en: "Administrative reorganisation profile",
		},
		decimals: 2,
	},
	{
		key: "pois",
		label: { vi: "Điểm dịch vụ (POI)", en: "Service places (POI)" },
		unit: { vi: "điểm", en: "places" },
		period: { vi: "Ảnh chụp OSM 03/12/2026", en: "OSM snapshot 03/12/2026" },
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
		key: "poiPer10k",
		label: { vi: "POI trên 10.000 dân", en: "POI per 10,000 people" },
		unit: { vi: "điểm", en: "places" },
		period: {
			vi: "POI 03/12/2026 · dân số hồ sơ",
			en: "POI 03/12/2026 · profile population",
		},
		decimals: 1,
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
		key: "roadsKm",
		label: { vi: "Chiều dài đường đã cắt", en: "Clipped road length" },
		unit: { vi: "km", en: "km" },
		period: { vi: "Mạng đường 03/12/2026", en: "Road network 03/12/2026" },
		decimals: 2,
	},
	{
		key: "roadDensity",
		label: { vi: "Mật độ đường", en: "Road density" },
		unit: { vi: "km/km²", en: "km/km²" },
		period: {
			vi: "Đường 03/12/2026 · diện tích hồ sơ",
			en: "Roads 03/12/2026 · profile area",
		},
		decimals: 2,
	},
];

/** Teal ramp, light to dark. Five to seven classes sample it evenly. */
export const wardTints = [
	"#eaf6f1",
	"#c9e9dd",
	"#9dd8c6",
	"#69bfae",
	"#3f9e95",
	"#1f7a75",
	"#0f5257",
] as const;

/** A ward whose figure is missing is drawn apart from the ramp. */
export const wardMissingColor = "#d9d5cb";

export type WardRecord = {
	code: string;
	name: string;
	admin: "ward" | "commune";
	population: number | null;
	areaKm2: number | null;
	pois: number | null;
	namedPois?: number | null;
	companies: number | null;
	/** Null when the road layer has not loaded or carries no clipped lengths. */
	roadsKm: number | null;
};

/**
 * shortcut: the 40 published units are only prefixed "Phường" or "Xã", so an
 * unknown prefix is read as a commune. Revisit when another unit type ships.
 */
export function wardAdmin(name: string): "ward" | "commune" {
	return /^Phường\s/.test(name.trim()) ? "ward" : "commune";
}

export function wardMetric(key: string): WardMetric {
	return wardMetrics.find((metric) => metric.key === key) ?? wardMetrics[0];
}

function ratio(
	numerator: number | null,
	denominator: number | null,
): number | null {
	if (numerator === null || denominator === null) return null;
	if (!Number.isFinite(numerator) || !Number.isFinite(denominator)) return null;
	// A zero denominator is "no data", never Infinity (EC-30).
	if (denominator <= 0) return null;
	return numerator / denominator;
}

export function wardValue(record: WardRecord, key: string): number | null {
	switch (key) {
		case "population":
			return record.population;
		case "density":
			return ratio(record.population, record.areaKm2);
		case "areaKm2":
			return record.areaKm2;
		case "pois":
			return record.pois;
		case "poiDensity":
			return ratio(record.pois, record.areaKm2);
		case "poiPer10k":
			return record.pois === null
				? null
				: ratio(record.pois * 10000, record.population);
		case "companies":
			return record.companies;
		case "roadsKm":
			return record.roadsKm;
		case "roadDensity":
			return ratio(record.roadsKm, record.areaKm2);
		default:
			return null;
	}
}

export function wardRecords(data: Data): WardRecord[] {
	const pois = countFeaturesByWard(data.pois);
	const companies = countFeaturesByWard(data.companies);
	const roadMetres = wardRoadTotals(data.roads);
	const records: WardRecord[] = [];
	for (const feature of data.wards?.features ?? []) {
		const props = featureProperties(feature);
		const code = props.code || props.id;
		if (!code) continue;
		const metres = roadMetres?.get(code)?.metres;
		records.push({
			code,
			name: props.name,
			admin: wardAdmin(props.name),
			population: props.population ?? null,
			areaKm2: props.areaKm2 ?? null,
			pois: data.pois ? (pois.get(code) ?? 0) : null,
			namedPois: data.pois ? wardPoiCounts(code, data.pois).named : null,
			companies: data.companies ? (companies.get(code) ?? 0) : null,
			roadsKm: roadMetres ? (metres ?? 0) / 1000 : null,
		});
	}
	return records;
}

export type WardBucket = {
	index: number;
	color: string;
	/** Lowest and highest value actually in the class, null when empty. */
	from: number | null;
	to: number | null;
	codes: string[];
	count: number;
};

export type WardClassification = {
	metric: WardMetric;
	buckets: WardBucket[];
	/** Codes with no value for this metric. Kept apart from a measured zero. */
	missing: string[];
	index: Map<string, number>;
};

export function clampBinCount(value: number): number {
	if (!Number.isFinite(value)) return 5;
	return Math.min(7, Math.max(5, Math.round(value)));
}

export function clampOpacity(value: number): number {
	if (!Number.isFinite(value)) return initialWards.opacity;
	return Math.min(1, Math.max(0.05, value));
}

/** Even colour coverage for 5–7 classes over the 7-colour ramp. */
export function wardTint(index: number, count: number): string {
	if (count <= 1) return wardTints[Math.floor(wardTints.length / 2)];
	const position = Math.round((index * (wardTints.length - 1)) / (count - 1));
	return wardTints[Math.min(wardTints.length - 1, Math.max(0, position))];
}

export function classifyWards(
	records: WardRecord[],
	filters: Pick<WardFilters, "metric" | "binCount" | "binMode">,
): WardClassification {
	const metric = wardMetric(filters.metric);
	const count = clampBinCount(filters.binCount);
	const values: { code: string; value: number }[] = [];
	const missing: string[] = [];
	for (const record of records) {
		const value = wardValue(record, metric.key);
		if (value === null || !Number.isFinite(value)) missing.push(record.code);
		else values.push({ code: record.code, value });
	}

	const index = new Map<string, number>();
	if (values.length) {
		if (filters.binMode === "quantile") {
			const sorted = values.map((entry) => entry.value).sort((a, b) => a - b);
			for (const entry of values) {
				let lower = 0;
				for (const other of sorted) if (other < entry.value) lower += 1;
				index.set(
					entry.code,
					Math.min(count - 1, Math.floor((lower * count) / sorted.length)),
				);
			}
		} else {
			let min = Number.POSITIVE_INFINITY;
			let max = Number.NEGATIVE_INFINITY;
			for (const entry of values) {
				min = Math.min(min, entry.value);
				max = Math.max(max, entry.value);
			}
			const span = max - min;
			for (const entry of values) {
				const position = span > 0 ? ((entry.value - min) / span) * count : 0;
				index.set(
					entry.code,
					Math.min(count - 1, Math.max(0, Math.floor(position))),
				);
			}
		}
	}

	const buckets: WardBucket[] = [];
	for (let position = 0; position < count; position += 1) {
		buckets.push({
			index: position,
			color: wardTint(position, count),
			from: null,
			to: null,
			codes: [],
			count: 0,
		});
	}
	for (const entry of values) {
		const bucket = buckets[index.get(entry.code) ?? 0];
		bucket.codes.push(entry.code);
		bucket.count += 1;
		bucket.from =
			bucket.from === null ? entry.value : Math.min(bucket.from, entry.value);
		bucket.to =
			bucket.to === null ? entry.value : Math.max(bucket.to, entry.value);
	}

	return { metric, buckets, missing, index };
}

export type WardView = {
	/** Wards decorated and narrowed; points narrowed; roads left to the caller. */
	data: Data;
	/** Effective included ward codes, all when nothing narrows the scope. */
	codes: string[];
	/** Requested codes that exist in the published wards layer. */
	selected: string[];
	classification: WardClassification;
	records: WardRecord[];
	metric: WardMetric;
	excludedCodes: string[];
};

function codeOf(feature: Feature): string {
	const props = featureProperties(feature);
	return props.code || props.id;
}

export function wardView(data: Data, filters: WardFilters): WardView {
	const records = wardRecords(data);
	const classification = classifyWards(records, filters);
	const known = new Set(records.map((record) => record.code));
	const selected = [
		...new Set(filters.codes.filter((code) => known.has(code))),
	];
	const bins = filters.bins.length
		? new Set(filters.bins.map((bin) => Math.round(bin)))
		: null;
	const isolated =
		filters.isolate && selected.length ? new Set(selected) : null;

	const included = records.filter((record) => {
		if (filters.admin !== "all" && record.admin !== filters.admin) return false;
		if (isolated && !isolated.has(record.code)) return false;
		if (bins && !bins.has(classification.index.get(record.code) ?? -1))
			return false;
		return true;
	});
	const codes = included.map((record) => record.code);
	const includedSet = new Set(codes);
	const opacity = clampOpacity(filters.opacity);

	const wards = data.wards
		? {
				...data.wards,
				features: data.wards.features
					.filter((feature) => includedSet.has(codeOf(feature)))
					.map((feature) => {
						const code = codeOf(feature);
						const bin = classification.index.get(code);
						return {
							...feature,
							properties: {
								...feature.properties,
								fillColor:
									bin === undefined
										? wardMissingColor
										: wardTint(bin, classification.buckets.length),
								fillOpacity: opacity,
							},
						};
					}),
			}
		: undefined;

	// shortcut: a point with no ward code is dropped once the scope narrows; the
	// published layers assign a ward to every POI and company point.
	const narrow = codes.length !== records.length;
	const scope = (collection: FeatureCollection | undefined) => {
		if (!collection || !narrow) return collection;
		return {
			...collection,
			features: collection.features.filter((feature) => {
				const { ward } = featureProperties(feature);
				return Boolean(ward && includedSet.has(ward));
			}),
		};
	};

	return {
		data: {
			...data,
			wards,
			pois: scope(data.pois),
			companies: scope(data.companies),
		},
		codes,
		selected,
		classification,
		records,
		metric: classification.metric,
		excludedCodes: records
			.map((record) => record.code)
			.filter((code) => !includedSet.has(code)),
	};
}

const wardFormats = new Map<string, Intl.NumberFormat>();
export function formatWardNumber(
	value: number | null,
	decimals: number,
	locale: Locale,
): string {
	if (value === null || !Number.isFinite(value)) return "—";
	const key = `${locale}:${decimals}`;
	let formatter = wardFormats.get(key);
	if (!formatter) {
		formatter = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
			minimumFractionDigits: decimals,
			maximumFractionDigits: decimals,
		});
		wardFormats.set(key, formatter);
	}
	return formatter.format(value);
}

/** "12.548 người/km²", or an em dash when the figure is missing. */
export function formatWardValue(
	value: number | null,
	metric: WardMetric,
	locale: Locale,
): string {
	const number = formatWardNumber(value, metric.decimals, locale);
	return number === "—" ? number : `${number} ${metric.unit[locale]}`;
}

/** Descending rank of one ward among published values; missing excluded. */
export function wardRank(
	records: WardRecord[],
	metricKey: string,
	code: string,
): { rank: number | null; total: number } {
	const values: { code: string; value: number }[] = [];
	for (const record of records) {
		const value = wardValue(record, metricKey);
		if (value !== null && Number.isFinite(value))
			values.push({ code: record.code, value });
	}
	values.sort((a, b) => b.value - a.value);
	const position = values.findIndex((entry) => entry.code === code);
	return {
		rank: position === -1 ? null : position + 1,
		total: values.length,
	};
}

const adjacencyCache = new WeakMap<FeatureCollection, Map<string, string[]>>();

function ringsOf(feature: Feature): number[][][] {
	const geometry = feature.geometry;
	if (!geometry) return [];
	if (geometry.type === "Polygon") return geometry.coordinates;
	if (geometry.type === "MultiPolygon") return geometry.coordinates.flat();
	return [];
}

/**
 * Wards that share a boundary, from the published polygons. Coordinates are
 * compared at 5 decimals (about 1 m) and two shared vertices are required, so
 * two wards touching at a single corner are not called neighbours.
 *
 * Cached per collection object: the 40 polygons are stable for a session, and a
 * rebuild costs a pass over ~123k vertices.
 */
export function wardAdjacency(data: Data): Map<string, string[]> {
	const collection = data.wards;
	if (!collection) return new Map();
	const cached = adjacencyCache.get(collection);
	if (cached) return cached;

	const owners = new Map<number, string[]>();
	for (const feature of collection.features) {
		const code = codeOf(feature);
		if (!code) continue;
		const seen = new Set<number>();
		for (const ring of ringsOf(feature)) {
			for (const position of ring) {
				// Latitude spans 18,000,001 cells. Pack both axes into one exact safe integer.
				const key =
					Math.round(position[0] * 1e5) * 20_000_000 +
					Math.round(position[1] * 1e5);
				if (seen.has(key)) continue;
				seen.add(key);
				const codes = owners.get(key);
				if (!codes) owners.set(key, [code]);
				else if (!codes.includes(code)) codes.push(code);
			}
		}
	}

	const shared = new Map<string, number>();
	for (const codes of owners.values()) {
		if (codes.length < 2) continue;
		for (let i = 0; i < codes.length; i += 1) {
			for (let j = i + 1; j < codes.length; j += 1) {
				const pair =
					codes[i] < codes[j]
						? `${codes[i]}|${codes[j]}`
						: `${codes[j]}|${codes[i]}`;
				shared.set(pair, (shared.get(pair) ?? 0) + 1);
			}
		}
	}

	const adjacency = new Map<string, string[]>();
	const link = (code: string, neighbour: string) => {
		const list = adjacency.get(code);
		if (!list) adjacency.set(code, [neighbour]);
		else if (!list.includes(neighbour)) list.push(neighbour);
	};
	for (const [pair, vertices] of shared) {
		if (vertices < 2) continue;
		const [a, b] = pair.split("|");
		link(a, b);
		link(b, a);
	}
	for (const list of adjacency.values()) list.sort();
	adjacencyCache.set(collection, adjacency);
	return adjacency;
}

export function wardNeighbours(data: Data, code: string): string[] {
	return wardAdjacency(data).get(code) ?? [];
}

export function csvCell(value: string): string {
	const guarded = /^[=+\-@\t\r\n]/.test(value) ? `'${value}` : value;
	return `"${guarded.replace(/"/g, '""')}"`;
}
/** The page leaves the profile year out; a file read on its own keeps it. */
export function wardExportPeriods(locale: Locale) {
	return [
		`${wardMetric("population").period[locale]} 2025`,
		wardMetric("pois").period[locale],
		"Overture 18/11/2026",
	].join(" · ");
}

function csvNumber(value: number | null): string {
	return value === null || !Number.isFinite(value) ? "" : String(value);
}

/** Actual value range of the ward's legend class; empty when it has no figure. */
function wardClassLabel(view: WardView, code: string): string {
	const index = view.classification.index.get(code);
	if (index === undefined) return "";
	const bucket = view.classification.buckets[index];
	if (!bucket || bucket.from === null || bucket.to === null) return "";
	return bucket.from === bucket.to
		? String(bucket.from)
		: `${bucket.from}\u2013${bucket.to}`;
}

/**
 * CSV of the wards in scope, for the table export in HUE-17/HUE-04. Numbers stay
 * machine-readable (dot decimals, no grouping); unit and period sit in headers.
 */
export function wardScopeCsv(
	view: WardView,
	locale: Locale,
	filterLabel = "",
): string {
	const metric = view.metric;
	const headers =
		locale === "vi"
			? [
					"Mã",
					"Phường, xã",
					"Loại",
					"Dân số hồ sơ (người)",
					"Diện tích (km²)",
					"Mật độ (người/km²)",
					"POI",
					"POI/10.000 dân",
					"POI/km²",
					"Cơ sở kinh doanh (mẫu)",
					"Đường đã cắt (km)",
					"Mật độ đường (km/km²)",
					`Khoảng chú giải — ${metric.label.vi}`,
					"Kỳ dữ liệu",
					"Phạm vi lọc",
					"named_pois",
				]
			: [
					"Code",
					"Ward or commune",
					"Type",
					"Profile population (people)",
					"Area (km²)",
					"Density (people/km²)",
					"POI",
					"POI per 10,000 people",
					"POI per km²",
					"Business sites (sample)",
					"Clipped road length (km)",
					"Road density (km/km²)",
					`Legend class — ${metric.label.en}`,
					"Data period",
					"Filter scope",
					"named_pois",
				];
	const inScope = new Set(view.codes);
	const rows: string[] = [];
	for (const record of view.records) {
		if (!inScope.has(record.code)) continue;
		rows.push(
			[
				csvCell(record.code),
				csvCell(record.name),
				csvCell(
					record.admin === "ward"
						? locale === "vi"
							? "Phường"
							: "Ward"
						: locale === "vi"
							? "Xã"
							: "Commune",
				),
				csvNumber(record.population),
				csvNumber(record.areaKm2),
				csvNumber(wardValue(record, "density")),
				csvNumber(record.pois),
				csvNumber(wardValue(record, "poiPer10k")),
				csvNumber(wardValue(record, "poiDensity")),
				csvNumber(record.companies),
				csvNumber(record.roadsKm),
				csvNumber(wardValue(record, "roadDensity")),
				csvCell(wardClassLabel(view, record.code)),
				csvCell(wardExportPeriods(locale)),
				csvCell(filterLabel),
				csvNumber(record.namedPois ?? null),
			].join(","),
		);
	}
	// Quote every header cell: one of them holds a comma ("Phường, xã").
	return [headers.map(csvCell).join(","), ...rows].join("\n");
}
