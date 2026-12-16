/**
 * Huế market categories for the /hue map and the market block. One taxonomy for
 * both, so a pin, its legend row and the competitor count can never disagree.
 *
 * Matching is by OSM kind code only; a point's name is never read. Hospitality
 * stays its own category: a guest house is lodging, not a hotel, and no
 * landmark is folded into it. Tourism carries the tourism POI group plus the
 * museums and landmarks that `points.ts` groups under culture.
 *
 * Pure module: no React, no DOM, safe to unit test.
 */
import type { Data } from "./model";

export type Locale = "vi" | "en";

export type MarketCategoryId = "cafe" | "restaurant" | "hotel" | "tourism";

/** The four categories in legend order, café first as on the ground. */
export const marketCategoryIds: readonly MarketCategoryId[] = [
	"cafe",
	"restaurant",
	"hotel",
	"tourism",
];

export type MarketCategory = {
	id: MarketCategoryId;
	/** Pin fill; every category keeps its own hue, none of them the POI blue. */
	color: string;
	label: Record<Locale, string>;
	/** Exact OSM kind codes, expanded so a style expression can match them. */
	kinds: readonly string[];
};

/**
 * `tourism` is the tourism group from `points.ts` (attraction, viewpoint, view,
 * information, ticket, artwork, travel_agency, lighthouse) plus the museums and
 * selected landmarks. It excludes places of worship and other cultural sites.
 */
export const marketCategories: readonly MarketCategory[] = [
	{
		id: "cafe",
		color: "#7a3f10",
		label: { vi: "Quán cà phê", en: "Cafés" },
		kinds: ["cafe"],
	},
	{
		id: "restaurant",
		color: "#b02b4b",
		label: { vi: "Nhà hàng", en: "Restaurants" },
		kinds: ["restaurant"],
	},
	{
		id: "hotel",
		color: "#0f6b7a",
		label: { vi: "Khách sạn", en: "Hotels" },
		kinds: ["hotel"],
	},
	{
		id: "tourism",
		color: "#2d7a3f",
		label: { vi: "Du lịch", en: "Tourism" },
		kinds: [
			"attraction",
			"viewpoint",
			"view",
			"information",
			"ticket",
			"artwork",
			"travel_agency",
			"lighthouse",
			// Museums and landmarks, grouped as culture in `points.ts`.
			"museum",
			"gallery",
			"monument",
			"memorial",
			"ceremonial_gate",
			"obelisk",
			"stupa",
		],
	},
];

const categoryByKind = new Map<string, MarketCategory>(
	marketCategories.flatMap((category) =>
		category.kinds.map((kind) => [kind, category] as const),
	),
);

/** The category a kind belongs to, or null for every other POI. */
export function marketCategoryOf(kind: string): MarketCategoryId | null {
	return categoryByKind.get(kind.trim())?.id ?? null;
}

export function marketCategoryById(id: string): MarketCategory | null {
	return marketCategories.find((category) => category.id === id) ?? null;
}

export function marketCategoryLabel(id: string, locale: Locale): string {
	return marketCategoryById(id)?.label[locale] ?? id;
}

export type MarketCategoryCount = { id: MarketCategoryId; count: number };

/** One pass over the loaded POIs; every category is kept, a zero included. */
export function marketCategoryCounts(data: Data): MarketCategoryCount[] {
	const counts = new Map<MarketCategoryId, number>(
		marketCategoryIds.map((id) => [id, 0]),
	);
	for (const feature of data.pois?.features ?? []) {
		const category = marketCategoryOf(String(feature.properties?.kind ?? ""));
		if (category) counts.set(category, (counts.get(category) ?? 0) + 1);
	}
	return marketCategoryIds.map((id) => ({ id, count: counts.get(id) ?? 0 }));
}

/**
 * Keeps the POIs whose category is on, plus every POI the four categories do
 * not name: a category filter hides its own pins only, so the rest of the file
 * never disappears behind a legend row. Other layers are handed over untouched.
 */
export function filterMarketCategories(
	data: Data,
	categories: readonly string[],
): Data {
	if (!data.pois) return data;
	const on = new Set(
		marketCategories
			.filter((category) => categories.includes(category.id))
			.map((category) => category.id),
	);
	if (on.size === marketCategories.length) return data;
	return {
		...data,
		pois: {
			...data.pois,
			features: data.pois.features.filter((feature) => {
				const category = marketCategoryOf(
					String(feature.properties?.kind ?? ""),
				);
				return category === null || on.has(category);
			}),
		},
	};
}

/**
 * Whether a kind belongs to one of the given categories; an empty list matches
 * nothing, so a filter keeps its meaning when every box is cleared.
 */
export function matchesMarketCategory(
	kind: string,
	categories: readonly string[],
): boolean {
	const category = marketCategoryOf(kind);
	return category !== null && categories.includes(category);
}
