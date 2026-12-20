import { beforeEach, expect, test } from "bun:test";
import {
	clearWemapAssetCache,
	coalesceWemapAsset,
	getCachedWemapAsset,
	setCachedWemapAsset,
	wemapAssetCachePolicy,
} from "../../src/features/site-visit/wemap-asset-cache";

beforeEach(() => {
	clearWemapAssetCache();
});

test("wemapAssetCachePolicy assigns longer TTLs to fonts/sprites than tiles and styles", () => {
	const font = wemapAssetCachePolicy("fonts/Noto Sans Regular/0-255.pbf");
	const sprite = wemapAssetCachePolicy("sprite@2x.png");
	const proxiedSprite = wemapAssetCachePolicy("sprite/L3YyL3N0eWxlcw@2x.json");
	const tile = wemapAssetCachePolicy("data/vietnam/6/50/28.pbf");
	const style = wemapAssetCachePolicy("style.json");

	expect(font.ttlMs).toBeGreaterThan(tile.ttlMs);
	expect(sprite.ttlMs).toBe(font.ttlMs);
	expect(proxiedSprite.ttlMs).toBe(font.ttlMs);
	expect(tile.ttlMs).toBeGreaterThan(style.ttlMs);
	expect(font.cacheControl).toContain("max-age=86400");
	expect(tile.cacheControl).toContain("max-age=1800");
	expect(style.cacheControl).toContain("max-age=600");
});

test("WeMap asset cache enforces LRU entry eviction and TTL expiration", () => {
	const now = 1_000_000;
	setCachedWemapAsset(
		"a",
		{
			status: 200,
			body: new Uint8Array([1, 2]),
			cacheControl: "public, max-age=600",
			expiresAt: now + 5_000,
		},
		{ maxEntries: 2, maxTotalBytes: 1024 },
	);
	setCachedWemapAsset(
		"b",
		{
			status: 200,
			body: new Uint8Array([3, 4]),
			cacheControl: "public, max-age=600",
			expiresAt: now + 5_000,
		},
		{ maxEntries: 2, maxTotalBytes: 1024 },
	);
	// Touch "a" so "b" becomes least recently used.
	expect(getCachedWemapAsset("a", now)?.status).toBe(200);

	setCachedWemapAsset(
		"c",
		{
			status: 204,
			body: new Uint8Array(0),
			cacheControl: "public, max-age=1800",
			expiresAt: now + 5_000,
		},
		{ maxEntries: 2, maxTotalBytes: 1024 },
	);

	expect(getCachedWemapAsset("b", now)).toBeNull();
	expect(getCachedWemapAsset("a", now)?.status).toBe(200);
	expect(getCachedWemapAsset("c", now)?.status).toBe(204);
	// Expired entries return null.
	expect(getCachedWemapAsset("a", now + 6_000)).toBeNull();
});

test("WeMap asset cache respects byte budget eviction", () => {
	const now = 1_000_000;
	setCachedWemapAsset(
		"tile-1",
		{
			status: 200,
			body: new Uint8Array(60),
			cacheControl: "public, max-age=1800",
			expiresAt: now + 5_000,
		},
		{ maxEntries: 10, maxTotalBytes: 100 },
	);
	setCachedWemapAsset(
		"tile-2",
		{
			status: 200,
			body: new Uint8Array(60),
			cacheControl: "public, max-age=1800",
			expiresAt: now + 5_000,
		},
		{ maxEntries: 10, maxTotalBytes: 100 },
	);
	expect(getCachedWemapAsset("tile-1", now)).toBeNull();
	expect(getCachedWemapAsset("tile-2", now)?.body.byteLength).toBe(60);
});

test("coalesceWemapAsset deduplicates concurrent in-flight requests", async () => {
	let calls = 0;
	const loader = async () => {
		calls += 1;
		await Bun.sleep(15);
		return {
			status: 200 as const,
			body: new Uint8Array([9, 8, 7]),
			contentType: "application/x-protobuf",
			cacheControl: "public, max-age=1800",
			expiresAt: Date.now() + 60_000,
		};
	};

	const [first, second, third] = await Promise.all([
		coalesceWemapAsset("shared-key", loader),
		coalesceWemapAsset("shared-key", loader),
		coalesceWemapAsset("shared-key", loader),
	]);

	expect(calls).toBe(1);
	expect(first?.body).toEqual(new Uint8Array([9, 8, 7]));
	expect(second?.body).toEqual(new Uint8Array([9, 8, 7]));
	expect(third?.body).toEqual(new Uint8Array([9, 8, 7]));
});
