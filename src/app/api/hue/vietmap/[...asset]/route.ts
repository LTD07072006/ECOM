import {
	resolveVietmapAsset,
	rewriteVietmapStyle,
	vietmapTilemapConfig,
	vietmapUpstreamUrl,
} from "../../../../../features/hue/vietmap";

export const dynamic = "force-dynamic";

const UPSTREAM_TIMEOUT_MS = 10_000;
const MAX_UPSTREAM_BYTES = 4 * 1024 * 1024;
const CACHE_MAX_ENTRIES = 256;
const CACHE_MAX_BYTES = 12 * 1024 * 1024;
const CACHE_STYLE_TTL_MS = 300_000;
const CACHE_TILE_TTL_MS = 600_000;

type CachedVietmapAsset = {
	status: 200 | 204;
	contentType: string;
	cacheControl: string;
	body: Uint8Array;
	expiresAt: number;
};

const assetCache = new Map<string, CachedVietmapAsset>();
const inFlight = new Map<string, Promise<CachedVietmapAsset | null>>();
let cachedBytes = 0;

function readCachedAsset(key: string): CachedVietmapAsset | null {
	const entry = assetCache.get(key);
	if (!entry) return null;
	if (Date.now() >= entry.expiresAt) {
		assetCache.delete(key);
		cachedBytes = Math.max(0, cachedBytes - entry.body.byteLength);
		return null;
	}
	// Refresh LRU position.
	assetCache.delete(key);
	assetCache.set(key, entry);
	return entry;
}

function writeCachedAsset(key: string, entry: CachedVietmapAsset): void {
	if (entry.body.byteLength > MAX_UPSTREAM_BYTES) return;
	const existing = assetCache.get(key);
	if (existing) {
		assetCache.delete(key);
		cachedBytes = Math.max(0, cachedBytes - existing.body.byteLength);
	}
	while (
		assetCache.size >= CACHE_MAX_ENTRIES ||
		cachedBytes + entry.body.byteLength > CACHE_MAX_BYTES
	) {
		const oldestKey = assetCache.keys().next().value;
		if (oldestKey === undefined) break;
		const oldest = assetCache.get(oldestKey);
		assetCache.delete(oldestKey);
		if (oldest) cachedBytes = Math.max(0, cachedBytes - oldest.body.byteLength);
	}
	assetCache.set(key, entry);
	cachedBytes += entry.body.byteLength;
}

async function readBoundedBytes(
	response: Response,
	maxBytes: number,
): Promise<Uint8Array> {
	const declared = Number(response.headers.get("content-length"));
	if (Number.isFinite(declared) && declared > maxBytes) {
		throw new Error("vietmap-asset-too-large");
	}
	if (!response.body) {
		const buf = new Uint8Array(await response.arrayBuffer());
		if (buf.byteLength > maxBytes) throw new Error("vietmap-asset-too-large");
		return buf;
	}
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			if (!value) continue;
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel();
				throw new Error("vietmap-asset-too-large");
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}
	const merged = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return merged;
}

function toHttpResponse(entry: CachedVietmapAsset): Response {
	if (entry.status === 204) {
		return new Response(null, {
			status: 204,
			headers: {
				"Cache-Control": entry.cacheControl,
				"X-Content-Type-Options": "nosniff",
			},
		});
	}
	const copy = new Uint8Array(entry.body.byteLength);
	copy.set(entry.body);
	return new Response(copy.buffer, {
		status: 200,
		headers: {
			"Content-Type": entry.contentType,
			"Cache-Control": entry.cacheControl,
			"X-Content-Type-Options": "nosniff",
		},
	});
}

function isValidPngPayload(bytes: Uint8Array): boolean {
	return (
		bytes.byteLength >= 4 &&
		bytes[0] === 0x89 &&
		bytes[1] === 0x50 &&
		bytes[2] === 0x4e &&
		bytes[3] === 0x47
	);
}

function unavailableResponse() {
	return Response.json(
		{ error: "vietmap-unavailable" },
		{
			status: 503,
			headers: {
				"Cache-Control": "no-store",
				"X-Content-Type-Options": "nosniff",
			},
		},
	);
}

/**
 * Same-origin proxy for VIETMAP tilemap assets (`style.json`, vector tiles,
 * raster tiles). Keys stay strictly server-side; unknown paths or user query
 * strings are rejected; unconfigured or failed upstreams return clean 503 JSON
 * so the browser falls back to WeMap/MapLibre without uncaught errors.
 */
export async function GET(
	request: Request,
	{ params }: { params: Promise<{ asset: string[] }> },
) {
	const { asset } = await params;
	if (new URL(request.url).search !== "") {
		return Response.json(
			{ error: "invalid-vietmap-asset" },
			{
				status: 404,
				headers: {
					"Cache-Control": "no-store",
					"X-Content-Type-Options": "nosniff",
				},
			},
		);
	}

	const resolved = resolveVietmapAsset(asset);
	if (!resolved) {
		return Response.json(
			{ error: "invalid-vietmap-asset" },
			{
				status: 404,
				headers: {
					"Cache-Control": "no-store",
					"X-Content-Type-Options": "nosniff",
				},
			},
		);
	}

	const config = vietmapTilemapConfig();
	if (!config.available) {
		return unavailableResponse();
	}

	let upstreamUrl: URL;
	try {
		upstreamUrl = vietmapUpstreamUrl(resolved, config.apiKey);
	} catch {
		return unavailableResponse();
	}

	const cacheKey = `${resolved.kind}:${asset.join("/")}`;
	const hit = readCachedAsset(cacheKey);
	if (hit) {
		return toHttpResponse(hit);
	}

	let pending = inFlight.get(cacheKey);
	if (!pending) {
		pending = (async (): Promise<CachedVietmapAsset | null> => {
			try {
				const upstream = await fetch(upstreamUrl, {
					cache: "no-store",
					redirect: "error",
					signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
				});

				if (
					(upstream.status === 204 || upstream.status === 404) &&
					resolved.kind !== "style"
				) {
					const entry: CachedVietmapAsset = {
						status: 204,
						contentType: resolved.contentType,
						cacheControl: "public, max-age=3600",
						body: new Uint8Array(0),
						expiresAt: Date.now() + CACHE_TILE_TTL_MS,
					};
					writeCachedAsset(cacheKey, entry);
					return entry;
				}

				if (!upstream.ok) {
					return null;
				}

				const rawBytes = await readBoundedBytes(upstream, MAX_UPSTREAM_BYTES);
				if (resolved.kind === "style") {
					const payload = JSON.parse(
						new TextDecoder().decode(rawBytes),
					) as Record<string, unknown>;
					const rewritten = rewriteVietmapStyle(payload);
					const encoded = new TextEncoder().encode(JSON.stringify(rewritten));
					const entry: CachedVietmapAsset = {
						status: 200,
						contentType: "application/json; charset=utf-8",
						cacheControl: "public, max-age=300",
						body: encoded,
						expiresAt: Date.now() + CACHE_STYLE_TTL_MS,
					};
					writeCachedAsset(cacheKey, entry);
					return entry;
				}

				if (resolved.kind === "raster-tile" && !isValidPngPayload(rawBytes)) {
					return null;
				}

				const entry: CachedVietmapAsset = {
					status: 200,
					contentType: resolved.contentType,
					cacheControl: "public, max-age=3600",
					body: rawBytes,
					expiresAt: Date.now() + CACHE_TILE_TTL_MS,
				};
				writeCachedAsset(cacheKey, entry);
				return entry;
			} catch {
				return null;
			} finally {
				inFlight.delete(cacheKey);
			}
		})();
		inFlight.set(cacheKey, pending);
	}

	const entry = await pending;
	return entry ? toHttpResponse(entry) : unavailableResponse();
}
