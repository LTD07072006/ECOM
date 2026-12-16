/**
 * Huế one-tap map filters (spec §2.4): the five chips above the map, the search
 * rows they browse, and the point subset each one leaves on the canvas.
 *
 * A chip is a **view**, never a filter the reader set: it narrows the named
 * points the renderer draws and nothing else. Ward limits, the alley switch,
 * survey circles and every analysis denominator keep reading the source layers,
 * so pressing a chip cannot silently change a figure.
 *
 * The sights chip is the one that reads the catalogue rather than the layer: a
 * discovery-only anchor (Kỳ Đài, Lăng Tự Đức) is listed and counted, but it is
 * never added to the POI layer or its analytical totals, because no published POI row holds it.
 */
import type { Locale } from "../../lib/i18n/locale";
import { matchesIndustry } from "./competition";
import { featuredLandmarkIds } from "./map-icons";
import { marketCategoryOf } from "./market-categories";
import type { Data } from "./model";
import { coordinatesText, kindLabel, pointProperties } from "./points";
import { type Sight, sightById, sightFeature, sights } from "./sights-data";
import { wemapBounds } from "./wemap-map";
import {
	type HueEntry,
	normalizeText,
	shortAdminName,
} from "./workspace-search";

export type QuickFilterId =
	| "cafe"
	| "restaurant"
	| "hotel"
	| "sights"
	| "companies";

export type QuickFilter = {
	id: QuickFilterId;
	/** Emoji only decorates; the label always carries the meaning. */
	glyph: string;
	label: Record<Locale, string>;
};

/** Chip order as the spec draws it, food first and businesses last. */
export const quickFilters: readonly QuickFilter[] = [
	{ id: "cafe", glyph: "☕", label: { vi: "Cà phê", en: "Cafés" } },
	{
		id: "restaurant",
		glyph: "🍜",
		label: { vi: "Nhà hàng", en: "Restaurants" },
	},
	{ id: "hotel", glyph: "🏨", label: { vi: "Khách sạn", en: "Hotels" } },
	{ id: "sights", glyph: "⛩️", label: { vi: "Di tích", en: "Sights" } },
	{
		id: "companies",
		glyph: "🏢",
		label: { vi: "Doanh nghiệp", en: "Businesses" },
	},
];

/** The three chips that are a market category, matched by OSM kind only. */
const industryChips = ["cafe", "restaurant", "hotel"] as const;

/** Published POI ids of the photographed sights, from the shared catalogue. */
const sightIds: ReadonlySet<string> = new Set(featuredLandmarkIds);

export function isQuickFilterId(value: string): value is QuickFilterId {
	return quickFilters.some((chip) => chip.id === value);
}

function emptyPoints(): GeoJSON.FeatureCollection {
	return { type: "FeatureCollection", features: [] };
}

/**
 * The published points one chip draws. `null` means "no chip pressed", and the
 * caller's own object comes back untouched so nothing downstream re-renders.
 */
export function quickFilterData(
	data: Data,
	filter: QuickFilterId | null,
): Data {
	if (!filter) return data;
	const keep = (feature: GeoJSON.Feature) =>
		matchesQuickFilter(feature, filter);
	return {
		...data,
		pois:
			filter === "companies"
				? emptyPoints()
				: {
						...(data.pois ?? emptyPoints()),
						features: (data.pois?.features ?? []).filter(keep),
					},
		companies:
			filter === "companies"
				? data.companies
				: { ...(data.companies ?? emptyPoints()), features: [] },
	};
}

/**
 * Whether one published point belongs to a chip. The sights chip takes the
 * catalogue's photographed anchors only: a discovery-only label point is not in
 * the layer, so it can never be drawn or counted as one of them.
 */
export function matchesQuickFilter(
	feature: GeoJSON.Feature,
	filter: QuickFilterId,
): boolean {
	if (filter === "companies") return feature.properties?.siteType !== undefined;
	if (filter === "sights") return sightIds.has(pointProperties(feature).id);
	return matchesIndustry(feature, filter);
}

/** Chip counts over the points on screen, with the catalogued sight total. */
export function quickFilterCounts(data: Data): Record<QuickFilterId, number> {
	const counts: Record<QuickFilterId, number> = {
		cafe: 0,
		restaurant: 0,
		hotel: 0,
		sights: sights.length,
		companies: data.companies?.features.length ?? 0,
	};
	for (const feature of data.pois?.features ?? [])
		for (const chip of industryChips)
			if (matchesIndustry(feature, chip)) counts[chip] += 1;
	return counts;
}

/** Every catalogue sight as a search row, discovery-only anchors included. */
function catalogSightEntries(): HueEntry[] {
	const rows: HueEntry[] = [];
	for (const sight of sights) {
		if (sight.anchor.inPois) continue;
		const feature = sightFeature(sight, {});
		if (!feature) continue;
		rows.push(entryFor(sight, feature));
	}
	return rows;
}

function entryFor(sight: Sight, feature: GeoJSON.Feature): HueEntry {
	const kind = "attraction";
	const name = sight.name.vi;
	return {
		key: `sight:${sight.id}`,
		role: "pois",
		dataset: "pois",
		name,
		kind,
		wardCodes: sight.ward ? [sight.ward] : [],
		segments: 0,
		route: null,
		feature,
		terms: {
			name: normalizeText(name),
			short: shortAdminName(name),
			codes: [normalizeText(sight.id), normalizeText(sight.anchor.osm)],
			types: [kind, kindLabel(kind, "vi"), kindLabel(kind, "en")].map(
				normalizeText,
			),
			address: "",
			coordinates: normalizeText(coordinatesText(feature) ?? ""),
		},
	};
}

/**
 * The search index one chip browses: its own points, plus the catalogued sights
 * the POI layer cannot hold.
 */
export function quickFilterEntries(
	entries: readonly HueEntry[],
	filter: QuickFilterId | null,
): readonly HueEntry[] {
	if (!filter) return entries;
	if (filter === "companies")
		return entries.filter((entry) => entry.role === "companies");
	const rows = entries.filter(
		(entry) =>
			entry.role === "pois" && matchesQuickFilter(entry.feature, filter),
	);
	return filter === "sights" ? [...rows, ...catalogSightEntries()] : rows;
}

/** The catalogue record behind a sight row, so its name and photo localise. */
export function searchResultSight(
	entry: Pick<HueEntry, "feature"> | null | undefined,
): Sight | null {
	const id = entry?.feature.properties?.id;
	return typeof id === "string" ? sightById(id) : null;
}

const glyphByKind: Record<string, string> = {
	cafe: "☕",
	restaurant: "🍜",
	hotel: "🏨",
	school: "🎓",
	shop: "🛒",
	marketplace: "🛒",
	hospital: "🏥",
	pharmacy: "🏥",
};

const glyphByRole: Record<HueEntry["role"], string> = {
	wards: "🏘",
	roads: "🛣",
	pois: "📍",
	companies: "🏢",
	city: "🏙",
};

/** One glyph per row, so a result list reads without its text. */
export function searchRowGlyph(entry: HueEntry): string {
	if (entry.role === "pois") {
		const kind = pointProperties(entry.feature).kind;
		if (sightIds.has(pointProperties(entry.feature).id)) return "⛩";
		if (marketCategoryOf(kind) === "tourism") return "⛩";
		return glyphByKind[kind] ?? glyphByRole.pois;
	}
	return glyphByRole[entry.role];
}

/**
 * Bounds of the points one chip draws, so the camera can frame the result. The
 * catalogued anchors the layer lacks are deliberately outside it: a fit must
 * cover what a reader can see, not a label this mode does not draw.
 */
export function quickFilterBounds(
	data: Data,
	filter: QuickFilterId,
): ReturnType<typeof wemapBounds> {
	if (filter === "companies") return wemapBounds(data.companies);
	return wemapBounds(quickFilterData(data, filter).pois);
}
