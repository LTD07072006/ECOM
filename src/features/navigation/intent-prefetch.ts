/**
 * Policy for App Router intent prefetch. Routes stay cold until the visitor
 * points at or focuses a link, and unstable payloads never enter the router
 * cache. Dependency-free so the shell can call it from any client entry.
 */

export type PrefetchNetwork =
	| {
			saveData?: boolean;
			effectiveType?: string;
	  }
	| null
	| undefined;

/**
 * Stable public content routes only. "/" ships the WeMap bundle, so hovering
 * it would compete with the live map; "/customer-research" renders a dynamic
 * published-survey read that must not be reused after a write. Both still
 * navigate normally, they just never prefetch.
 */
const INTENT_PREFETCH_ROUTES = new Set([
	"/decision",
	"/site-visit",
	"/investor-guide",
]);

export function isIntentPrefetchRoute(href: string): boolean {
	return INTENT_PREFETCH_ROUTES.has(href);
}

export function shouldIntentPrefetch(
	href: string,
	network: PrefetchNetwork,
): boolean {
	if (!isIntentPrefetchRoute(href)) return false;
	if (network?.saveData) return false;
	const effectiveType = network?.effectiveType;
	if (effectiveType === "slow-2g" || effectiveType === "2g") return false;
	return true;
}

/** Reads the Network Information API when the browser exposes it. */
export function prefetchNetwork(): PrefetchNetwork {
	if (typeof navigator === "undefined") return undefined;
	const connection = (navigator as Navigator & { connection?: PrefetchNetwork })
		.connection;
	return connection ?? undefined;
}
