/**
 * The Heritage "Công cụ" drawer: one closed-by-default rail menu that holds the
 * published-data research sections and the AI entry, instead of three plain
 * navigation links (V5 §10.3, BUG-11).
 *
 * Pure module: section ids and the hash/anchor helpers, no React and no DOM, so
 * the ids a link writes and the ids a section renders are checked in one place.
 */

export const heritageToolSectionIds = [
	"heritage-counts",
	"heritage-timeline",
	"heritage-crafts",
	"heritage-support",
	"heritage-ai",
] as const;

export type HeritageToolSectionId = (typeof heritageToolSectionIds)[number];

/** `#heritage-timeline` → `heritage-timeline`; anything else → null. */
export function heritageHashTarget(hash: string): HeritageToolSectionId | null {
	const id = hash.replace(/^#/, "");
	return (heritageToolSectionIds as readonly string[]).includes(id)
		? (id as HeritageToolSectionId)
		: null;
}

export const sectionForHash = heritageHashTarget;
