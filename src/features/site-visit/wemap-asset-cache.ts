export type CachedWemapAsset = {
	status: 200 | 204;
	body: Uint8Array;
	contentType?: string;
	cacheControl: string;
	expiresAt: number;
};

export const WEMAP_CACHE_MAX_ENTRIES = 512;
export const WEMAP_CACHE_MAX_TOTAL_BYTES = 24 * 1024 * 1024;

const cache = new Map<string, CachedWemapAsset>();
const inFlight = new Map<string, Promise<CachedWemapAsset | null>>();
let totalBytes = 0;

/**
 * Resolve server cache TTL and public HTTP Cache-Control policy for a normalized WeMap asset path.
 */
export function wemapAssetCachePolicy(path: string): {
	ttlMs: number;
	cacheControl: string;
} {
	if (
		path.startsWith("fonts/") ||
		/^sprite(?:\/[\w-]+)?(?:@2x)?\.(?:json|png)$/.test(path)
	) {
		return {
			ttlMs: 24 * 60 * 60 * 1000,
			cacheControl: "public, max-age=86400, stale-while-revalidate=604800",
		};
	}
	if (/^data\/[^/]+\/\d+\/\d+\/\d+\.pbf$/.test(path)) {
		return {
			ttlMs: 30 * 60 * 1000,
			cacheControl: "public, max-age=1800, stale-while-revalidate=86400",
		};
	}
	return {
		ttlMs: 10 * 60 * 1000,
		cacheControl: "public, max-age=600, stale-while-revalidate=3600",
	};
}

function deleteEntry(key: string) {
	const existing = cache.get(key);
	if (!existing) return;
	totalBytes -= existing.body.byteLength;
	cache.delete(key);
}

/**
 * Retrieve a non-expired cached asset and refresh its LRU recency order.
 */
export function getCachedWemapAsset(
	key: string,
	now = Date.now(),
): CachedWemapAsset | null {
	const entry = cache.get(key);
	if (!entry) return null;
	if (entry.expiresAt <= now) {
		deleteEntry(key);
		return null;
	}
	cache.delete(key);
	cache.set(key, entry);
	return entry;
}

/**
 * Store a WeMap asset in the bounded LRU/byte-budget cache.
 */
export function setCachedWemapAsset(
	key: string,
	entry: CachedWemapAsset,
	limits: { maxEntries?: number; maxTotalBytes?: number } = {},
): void {
	const maxEntries = limits.maxEntries ?? WEMAP_CACHE_MAX_ENTRIES;
	const maxTotalBytes = limits.maxTotalBytes ?? WEMAP_CACHE_MAX_TOTAL_BYTES;
	if (entry.body.byteLength > maxTotalBytes) return;

	deleteEntry(key);
	cache.set(key, entry);
	totalBytes += entry.body.byteLength;

	while (cache.size > maxEntries || totalBytes > maxTotalBytes) {
		const oldestKey = cache.keys().next().value;
		if (oldestKey === undefined) break;
		deleteEntry(oldestKey);
	}
}

/**
 * Deduplicate concurrent upstream loads for the same normalized WeMap asset path.
 */
export function coalesceWemapAsset(
	key: string,
	loader: () => Promise<CachedWemapAsset | null>,
): Promise<CachedWemapAsset | null> {
	const pending = inFlight.get(key);
	if (pending) return pending;
	const promise = loader().finally(() => {
		if (inFlight.get(key) === promise) inFlight.delete(key);
	});
	inFlight.set(key, promise);
	return promise;
}

/** Clear all cached assets (used by unit tests). */
export function clearWemapAssetCache(): void {
	cache.clear();
	totalBytes = 0;
}
