/**
 * Huế study — accent-insensitive search, road filtering and selection rules.
 * Pure module: no React, no DOM, safe to unit test.
 */
import type { Data, Dataset, Layer, Selection } from "./model";
import { kindLabel } from "./points";
import { groupRoutes, type RoadRoute } from "./roads";
import {
	type Collections,
	coordinatesLabel,
	featureProperties,
} from "./workspace-data";

export type SearchKind = Dataset;

export type SearchResult = {
	key: string;
	kind: SearchKind;
	name: string;
	detail: string;
	feature: GeoJSON.Feature;
};

export type SearchOptions = {
	/** Roads are excluded when the named-alley filter collapses the layer. */
	roads?: GeoJSON.FeatureCollection | undefined;
	limit?: number;
};

/** Vietnamese-aware normalisation: lower case, no tone marks, single spaces. */
export function normalizeText(value: string): string {
	return value
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/đ/gi, "d")
		.toLowerCase()
		.replace(/\s+/g, " ")
		.trim();
}

const kindDetail = {
	city: "Đường bao thành phố",
	wards: "Phường, xã",
	roads: "Đường, kiệt",
	pois: "Địa điểm",
	companies: "Cơ sở kinh doanh",
} satisfies Record<SearchKind, string>;

function detailFor(kind: SearchKind, feature: GeoJSON.Feature): string {
	const props = featureProperties(feature);
	if (kind === "wards") {
		return props.population === undefined
			? kindDetail.wards
			: `Dân số hồ sơ ${props.population.toLocaleString("vi-VN")}`;
	}
	if (kind === "roads") {
		const base = props.kind ? `Loại ${props.kind}` : kindDetail.roads;
		return props.alley ? `${base} · kiệt/ngõ` : base;
	}
	if (kind === "pois" || kind === "companies") {
		const parts = [props.kind, props.ward].filter((part): part is string =>
			Boolean(part),
		);
		return parts.length ? parts.join(" · ") : kindDetail[kind];
	}
	return kindDetail[kind];
}

/**
 * Build results from the visible datasets. Unnamed features are skipped: a
 * nameless row cannot be selected or described.
 */
export function buildSearchIndex(
	collections: Collections,
	visible: Record<Layer, boolean>,
	options: SearchOptions = {},
): SearchResult[] {
	const results: SearchResult[] = [];
	const push = (kind: Dataset, feature: GeoJSON.Feature) => {
		const props = featureProperties(feature);
		const name = props.name.trim();
		if (!name) return;
		results.push({
			key: `${kind}:${props.id || name}`,
			kind,
			name,
			detail: detailFor(kind, feature),
			feature,
		});
	};
	if (visible.city)
		for (const f of collections.city?.features ?? []) push("city", f);
	if (visible.wards || visible.population)
		for (const f of collections.wards?.features ?? []) push("wards", f);
	if (visible.roads)
		for (const f of options.roads?.features ??
			roadsForDisplay(collections, false).features)
			push("roads", f);
	if (visible.pois)
		for (const f of collections.pois?.features ?? []) push("pois", f);
	if (visible.companies)
		for (const f of collections.companies?.features ?? []) push("companies", f);
	return results;
}

/** Ranked, accent-insensitive filter over a prebuilt index. */
export function searchResults(
	index: readonly SearchResult[],
	query: string,
	limit = 12,
): SearchResult[] {
	const needle = normalizeText(query);
	if (!needle) return index.slice(0, limit);
	const scored: { result: SearchResult; score: number }[] = [];
	for (const result of index) {
		const name = normalizeText(result.name);
		if (result.kind === "wards" && result.feature.properties?.code === needle) {
			scored.push({ result, score: 0 });
			continue;
		}
		if (!name.includes(needle)) continue;
		let score = 2;
		if (name === needle) score = 0;
		else if (name.startsWith(needle)) score = 1;
		scored.push({ result, score });
	}
	scored.sort(
		(a, b) =>
			a.score - b.score ||
			a.result.name.length - b.result.name.length ||
			a.result.name.localeCompare(b.result.name, "vi"),
	);
	return scored.slice(0, limit).map((entry) => entry.result);
}

/**
 * Roads shown on the map. The named-alley filter keeps only named
 * kiệt/ngõ/ngách/ngõ hẻm segments, because unnamed lanes cannot be verified.
 */
export function roadsForDisplay(
	collections: Collections,
	namedAlleyOnly: boolean,
): GeoJSON.FeatureCollection {
	const roads = collections.roads ?? {
		type: "FeatureCollection",
		features: [],
	};
	if (!namedAlleyOnly) return roads;
	return {
		type: "FeatureCollection",
		features: roads.features.filter((feature) => {
			const props = featureProperties(feature);
			return props.alley && props.name.trim() !== "";
		}),
	};
}

/** A selection is only coherent while its dataset stays visible. */
export function isSelectionVisible(
	selection: Selection | null,
	visible: Record<Layer, boolean>,
): boolean {
	if (selection?.dataset === "wards")
		return visible.wards || visible.population;
	return selection ? visible[selection.dataset] !== false : true;
}

export function reconcileSelection(
	selection: Selection | null,
	visible: Record<Layer, boolean>,
): Selection | null {
	return isSelectionVisible(selection, visible) ? selection : null;
}

/** The named-alley filter hides roads, so drop a selection it removes. */
export function reconcileAlleyFilter(
	selection: Selection | null,
	namedAlleyOnly: boolean,
): Selection | null {
	if (!selection || !namedAlleyOnly || selection.dataset !== "roads")
		return selection;
	const props = featureProperties(selection.feature);
	return props.alley && props.name.trim() !== "" ? selection : null;
}

/* ----------------------------------------- grouped and paged search (HUE-09/10) */

/**
 * The six map layers, in the order the rail lists them. One list feeds the
 * switches, their folded count and the `population` exception, so a seventh
 * layer cannot appear in one place and disappear in another.
 */
export const layerKeys: readonly Layer[] = [
	"city",
	"wards",
	"roads",
	"pois",
	"population",
	"companies",
];

/** One page of grouped results; the map keeps the same rows in its own list. */
export const huePageSize = 30;

/** Result groups, in the order a page lists them before relevance breaks ties. */
export type HueRole = "wards" | "roads" | "pois" | "companies" | "city";

/** Why a row matched: a name is a name match, a type word is a type filter. */
export type HueMatch = "name" | "code" | "type" | "address" | "coordinates";

export const hueRoles: readonly HueRole[] = [
	"wards",
	"roads",
	"pois",
	"companies",
	"city",
];

/** Pre-normalised fields, so a keystroke never re-normalises the dataset. */
type HueTerms = {
	name: string;
	/** The name without its administrative prefix, for exact ward matches. */
	short: string;
	codes: string[];
	types: string[];
	address: string;
	coordinates: string;
};

export type HueEntry = {
	key: string;
	role: HueRole;
	dataset: Dataset;
	/** Published name; "" when the source has none, such as 83 unnamed cafés. */
	name: string;
	/** OSM class or dataset role; "" when the source has none. */
	kind: string;
	/** Published ward codes this object sits in. */
	wardCodes: string[];
	/** Connected segments of a route; 0 for anything that is not a route. */
	segments: number;
	/** The grouped route a road row stands for, so its segments can be listed. */
	route: RoadRoute | null;
	/** Segment a route selection points at, or the object itself. */
	feature: GeoJSON.Feature;
	terms: HueTerms;
};

export type HueRow = {
	entry: HueEntry;
	match: HueMatch;
	/** Lower sorts first: exact name, prefix, part of the name, code, type… */
	score: number;
};

export type HueGroup = { role: HueRole; rows: HueRow[] };

export type HueSearchPage = {
	query: string;
	total: number;
	/** Rows remaining after an optional display filter (e.g. photo-only). */
	filteredTotal: number;
	/** 1-based, clamped to the last page; 1 while nothing matches. */
	page: number;
	/** 0 while nothing matches, so a pager can hide itself. */
	pages: number;
	pageSize: number;
	rows: HueRow[];
	/** The same page rows grouped by role, in ranking order. */
	groups: HueGroup[];
};

/**
 * Type words people actually type, mapped to the OSM class they mean. Only
 * documented examples: a word absent here still matches a raw class name.
 */
export const hueSynonyms: Readonly<Record<string, string>> = {
	cafe: "cafe",
	coffee: "cafe",
	"ca phe": "cafe",
	"quan ca phe": "cafe",
	hotel: "hotel",
	"khach san": "hotel",
	restaurant: "restaurant",
	"nha hang": "restaurant",
	"quan an": "restaurant",
};

/** Administrative words a ward name carries but a searcher usually leaves out. */
const adminPrefixes = [
	"thi tran",
	"thi xa",
	"thanh pho",
	"phuong",
	"huyen",
	"quan",
	"tinh",
	"xa",
	"tp",
	"p",
	"q",
];

/** Normalised name without its administrative prefix, so `phu xuan` is exact. */
export function shortAdminName(value: string): string {
	let name = normalizeText(value);
	let stripped = true;
	while (stripped) {
		stripped = false;
		for (const prefix of adminPrefixes) {
			if (!name.startsWith(`${prefix} `)) continue;
			name = name.slice(prefix.length + 1);
			stripped = true;
		}
	}
	return name;
}

function hueTerms(
	name: string,
	codes: (string | undefined)[],
	kind: string,
	address: string | null | undefined,
	coordinates: string | null,
): HueTerms {
	return {
		name: normalizeText(name),
		short: shortAdminName(name),
		codes: codes
			.map((code) => normalizeText(code ?? ""))
			.filter((code) => code !== ""),
		types: kind
			? [kind, kindLabel(kind, "vi"), kindLabel(kind, "en")].map(normalizeText)
			: [],
		address: normalizeText(address ?? ""),
		coordinates: normalizeText(coordinates ?? ""),
	};
}

type HueFields = {
	name: string;
	kind?: string;
	wardCodes?: string[];
	segments?: number;
	route?: RoadRoute;
	codes?: (string | undefined)[];
	address?: string;
	/** Routes carry the group key from `groupRoutes`, not an OSM id. */
	key?: string;
};

/**
 * Nothing is deduplicated here: connected same-name segments become one route,
 * while two same-name lanes in different wards stay two routes. Unnamed roads
 * are skipped because a nameless row cannot form a named route.
 */
export function buildHueIndex(
	data: Data,
	visible: Record<Layer, boolean>,
	options: SearchOptions = {},
): HueEntry[] {
	const entries: HueEntry[] = [];
	const push = (
		role: HueRole,
		dataset: Dataset,
		feature: GeoJSON.Feature,
		fields: HueFields,
	) => {
		entries.push({
			key:
				fields.key ??
				`${role}:${featureProperties(feature).id || featureProperties(feature).name}`,
			role,
			dataset,
			name: fields.name,
			kind: fields.kind ?? "",
			wardCodes: fields.wardCodes ?? [],
			segments: fields.segments ?? 0,
			route: fields.route ?? null,
			feature,
			terms: hueTerms(
				fields.name,
				fields.codes ?? [],
				fields.kind ?? "",
				fields.address,
				coordinatesLabel(feature),
			),
		});
	};

	if (visible.city)
		for (const feature of data.city?.features ?? []) {
			const props = featureProperties(feature);
			push("city", "city", feature, { name: props.name, codes: [props.id] });
		}

	if (visible.wards || visible.population)
		for (const feature of data.wards?.features ?? []) {
			const props = featureProperties(feature);
			push("wards", "wards", feature, {
				name: props.name,
				wardCodes: props.code ? [props.code] : [],
				codes: [props.code, props.pcode, props.id],
			});
		}

	if (visible.roads)
		for (const route of groupRoutes({ roads: options.roads ?? data.roads }))
			push("roads", "roads", route.representative, {
				key: `roads:${route.key}`,
				name: route.name,
				kind: route.kind,
				wardCodes: route.wards,
				segments: route.segments.length,
				route,
			});

	for (const [dataset, role] of [
		["pois", "pois"],
		["companies", "companies"],
	] as const) {
		if (!visible[dataset]) continue;
		for (const feature of data[dataset]?.features ?? []) {
			const raw = (feature.properties ?? {}) as Record<string, unknown>;
			const props = featureProperties(feature);
			push(role, dataset, feature, {
				name: props.name,
				kind: props.kind ?? "",
				wardCodes: props.ward ? [props.ward] : [],
				codes: [
					typeof raw.enterpriseCode === "string" ? raw.enterpriseCode : "",
					props.id,
				],
				address: typeof raw.address === "string" ? raw.address : "",
			});
		}
	}

	return entries;
}

/** Best reason one index entry answers a normalised query, or null. */
export function hueMatch(
	entry: HueEntry,
	needle: string,
): { match: HueMatch; score: number } | null {
	if (!needle) return null;
	const term = hueSynonyms[needle] ?? needle;
	const { name, short, codes, types, address, coordinates } = entry.terms;
	if (short !== "" && short === needle) return { match: "name", score: 0 };
	if (name !== "" && name === needle) return { match: "name", score: 0 };
	if (name.startsWith(needle) || short.startsWith(needle))
		return { match: "name", score: 1 };
	if (name.includes(needle)) return { match: "name", score: 2 };
	if (codes.includes(needle)) return { match: "code", score: 3 };
	if (types.includes(term)) return { match: "type", score: 4 };
	if (types.some((type) => type.startsWith(term)))
		return { match: "type", score: 5 };
	if (address.includes(needle)) return { match: "address", score: 6 };
	if (coordinates.includes(needle)) return { match: "coordinates", score: 7 };
	return null;
}

function roleRank(role: HueRole): number {
	return hueRoles.indexOf(role);
}

function groupRows(rows: readonly HueRow[]): HueGroup[] {
	const groups: HueGroup[] = [];
	for (const row of rows) {
		const last = groups.at(-1);
		if (last?.role === row.entry.role) last.rows.push(row);
		else groups.push({ role: row.entry.role, rows: [row] });
	}
	return groups;
}

/**
 * Ranked, accent-insensitive, type-aware search over a page. An exact name wins
 * over a name prefix, then a name substring, then a code, a type word, an
 * address and finally a coordinate. Ties follow the role order, so a ward keeps
 * its place above a bridge route of the same name.
 */
export function searchHue(
	index: readonly HueEntry[],
	query: string,
	options: {
		page?: number;
		pageSize?: number;
		scope?: "pois" | "companies";
		include?: ((entry: HueEntry) => boolean) | undefined;
	} = {},
): HueSearchPage {
	const pageSize = Math.max(1, Math.floor(options.pageSize ?? huePageSize));
	const normalized = normalizeText(query);
	const needle =
		normalized === "company" || normalized === "companies"
			? "cong ty"
			: normalized;
	const rows: HueRow[] = [];
	if (needle || options.scope)
		for (const entry of index) {
			if (options.scope && entry.role !== options.scope) continue;
			const hit = needle
				? hueMatch(entry, needle)
				: { match: "name" as const, score: 0 };
			if (hit) rows.push({ entry, ...hit });
		}
	rows.sort(
		(a, b) =>
			a.score - b.score ||
			roleRank(a.entry.role) - roleRank(b.entry.role) ||
			a.entry.name.localeCompare(b.entry.name, "vi") ||
			a.entry.kind.localeCompare(b.entry.kind, "vi") ||
			(a.entry.wardCodes[0] ?? "").localeCompare(
				b.entry.wardCodes[0] ?? "",
				"vi",
			) ||
			a.entry.key.localeCompare(b.entry.key),
	);
	const total = rows.length;
	const displayed = options.include
		? rows.filter(({ entry }) => options.include?.(entry))
		: rows;
	const filteredTotal = displayed.length;
	const pages = Math.ceil(displayed.length / pageSize);
	const page =
		pages === 0
			? 1
			: Math.min(Math.max(1, Math.floor(options.page ?? 1)), pages);
	const paged = displayed.slice((page - 1) * pageSize, page * pageSize);
	return {
		query,
		total,
		filteredTotal,
		page,
		pages,
		pageSize,
		rows: paged,
		groups: groupRows(paged),
	};
}

/** Keyboard step for a listbox: wraps at both ends, ignores empty lists. */
export function stepIndex(
	current: number,
	delta: number,
	size: number,
): number {
	if (size <= 0) return -1;
	if (current < 0) return delta > 0 ? 0 : size - 1;
	return (current + delta + size) % size;
}

export function toggleLayer(
	visible: Record<Layer, boolean>,
	layer: Layer,
): Record<Layer, boolean> {
	return { ...visible, [layer]: !visible[layer] };
}
