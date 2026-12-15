/**
 * Huế study — accent-insensitive search, road filtering and selection rules.
 * Pure module: no React, no DOM, safe to unit test.
 */
import type { Dataset, Layer, Selection } from "./model";
import { type Collections, featureProperties } from "./workspace-data";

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
	companies: "Điểm công ty",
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
