import {
	type CachedWemapAsset,
	coalesceWemapAsset,
	getCachedWemapAsset,
	setCachedWemapAsset,
	wemapAssetCachePolicy,
} from "../../../../../features/site-visit/wemap-asset-cache";
import { wemapMapToken } from "../../../../../features/site-visit/wemap-config";

const publicPath = "/api/site-visit/wemap";
const WEMAP_UPSTREAM_ORIGIN = "https://apis.wemap.asia";
const datasets = new Set(["vietnam", "natural-earth"]);
const UPSTREAM_TIMEOUT_MS = 12_000;

function allowedSpritePath(value: unknown): string | null {
	if (typeof value !== "string") return null;
	let url: URL;
	try {
		url = new URL(value, WEMAP_UPSTREAM_ORIGIN);
	} catch {
		return null;
	}
	if (url.protocol !== "https:" || url.hostname !== "apis.wemap.asia")
		return null;
	const pathname = url.pathname;
	if (
		!/^\/v2\/[A-Za-z0-9._/-]+$/.test(pathname) ||
		pathname.includes("..") ||
		pathname.includes("//")
	)
		return null;
	return pathname;
}

function encodeSpritePath(pathname: string): string {
	return Buffer.from(pathname, "utf8").toString("base64url");
}

function decodeSpritePath(token: string): string | null {
	try {
		return allowedSpritePath(Buffer.from(token, "base64url").toString("utf8"));
	} catch {
		return null;
	}
}

function resolveAsset(parts: string[]) {
	const path = parts.join("/");
	if (path === "style.json") return "/v2/styles/osm-bright/style.json";
	if (/^data\/(vietnam|natural-earth)\.json$/.test(path)) return `/v2/${path}`;
	if (/^fonts\/[\w ,.-]{1,180}\/\d{1,5}-\d{1,5}\.pbf$/.test(path))
		return `/v2/${parts.map(encodeURIComponent).join("/")}`;
	const [group, dataset, zoom, column, row] = parts;
	if (
		parts.length !== 5 ||
		group !== "data" ||
		!datasets.has(dataset) ||
		!/^\d{1,2}$/.test(zoom) ||
		!/^\d{1,5}$/.test(column) ||
		!/^\d{1,5}\.pbf$/.test(row)
	)
		return null;
	const z = Number(zoom);
	if (z > 14 || Number(column) >= 2 ** z || Number(row.slice(0, -4)) >= 2 ** z)
		return null;
	return `/v2/${path}`;
}

function rewriteStyle(style: Record<string, unknown>) {
	if (
		style.version !== 8 ||
		!Array.isArray(style.layers) ||
		!style.layers.length
	)
		throw new Error("Invalid WeMap style");
	const sprite = allowedSpritePath(style.sprite);
	return {
		version: 8,
		layers: style.layers,
		...(sprite && {
			sprite: `${publicPath}/sprite/${encodeSpritePath(sprite)}`,
		}),
		glyphs: `${publicPath}/fonts/{fontstack}/{range}.pbf`,
		sources: {
			openmaptiles: { type: "vector", url: `${publicPath}/data/vietnam.json` },
			"natural-earth": {
				type: "vector",
				url: `${publicPath}/data/natural-earth.json`,
			},
		},
	};
}

function assetResponse(entry: CachedWemapAsset): Response {
	const headers: Record<string, string> = {
		"Cache-Control": entry.cacheControl,
		"X-Content-Type-Options": "nosniff",
	};
	if (entry.status === 204) {
		return new Response(null, { status: 204, headers });
	}
	if (entry.contentType) headers["Content-Type"] = entry.contentType;
	return new Response(new Uint8Array(entry.body), {
		status: 200,
		headers,
	});
}

async function fetchUpstreamAsset(
	asset: string[],
	path: string,
	url: URL,
	signal: AbortSignal,
): Promise<CachedWemapAsset | null> {
	const upstream = await fetch(url, {
		cache: "no-store",
		redirect: "error",
		signal,
	});
	if (upstream.status === 204) {
		const policy = wemapAssetCachePolicy(path);
		return {
			status: 204,
			body: new Uint8Array(0),
			cacheControl: policy.cacheControl,
			expiresAt: Date.now() + policy.ttlMs,
		};
	}
	if (!upstream.ok) return null;

	const policy = wemapAssetCachePolicy(path);
	const expiresAt = Date.now() + policy.ttlMs;

	if (path === "style.json") {
		const rewritten = JSON.stringify(
			rewriteStyle((await upstream.json()) as Record<string, unknown>),
		);
		return {
			status: 200,
			body: new TextEncoder().encode(rewritten),
			contentType: "application/json",
			cacheControl: policy.cacheControl,
			expiresAt,
		};
	}

	if (/^data\/.+\.json$/.test(path)) {
		const { bounds, minzoom, maxzoom, vector_layers } =
			(await upstream.json()) as {
				bounds?: unknown;
				minzoom?: unknown;
				maxzoom?: unknown;
				vector_layers?: unknown;
			};
		const dataset = asset[1].slice(0, -5);
		const rewritten = JSON.stringify({
			tilejson: "2.2.0",
			bounds,
			minzoom,
			maxzoom,
			vector_layers,
			tiles: [`${publicPath}/data/${dataset}/{z}/{x}/{y}.pbf`],
		});
		return {
			status: 200,
			body: new TextEncoder().encode(rewritten),
			contentType: "application/json",
			cacheControl: policy.cacheControl,
			expiresAt,
		};
	}

	const bytes = new Uint8Array(await upstream.arrayBuffer());
	return {
		status: 200,
		body: bytes,
		contentType: path.endsWith(".png")
			? "image/png"
			: path.endsWith(".json")
				? "application/json"
				: "application/x-protobuf",
		cacheControl: policy.cacheControl,
		expiresAt,
	};
}

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ asset: string[] }> },
) {
	const { asset } = await params;
	if (asset.some((part) => part.includes("/")))
		return new Response(null, { status: 404 });
	const path = asset.join("/");
	const spriteRequest = /^sprite\/([\w-]+)(@2x)?\.(json|png)$/.exec(path);
	const spritePath = spriteRequest ? decodeSpritePath(spriteRequest[1]) : null;
	const upstreamPath = spriteRequest
		? spritePath && `${spritePath}${spriteRequest[2] ?? ""}.${spriteRequest[3]}`
		: resolveAsset(asset);
	if (!upstreamPath || new URL(request.url).search)
		return new Response(null, { status: 404 });
	const token = wemapMapToken();
	if (!token) {
		return new Response(null, {
			status: path === "style.json" ? 204 : 503,
			headers: { "Cache-Control": "no-store" },
		});
	}

	const useCache = process.env.NODE_ENV !== "test";
	if (useCache) {
		const cached = getCachedWemapAsset(path);
		if (cached) return assetResponse(cached);
	}

	const url = new URL(upstreamPath, WEMAP_UPSTREAM_ORIGIN);
	url.searchParams.set("key", token);

	try {
		const entry = useCache
			? await coalesceWemapAsset(path, async () => {
					const loaded = await fetchUpstreamAsset(
						asset,
						path,
						url,
						AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
					);
					if (loaded) setCachedWemapAsset(path, loaded);
					return loaded;
				})
			: await fetchUpstreamAsset(
					asset,
					path,
					url,
					AbortSignal.any([
						request.signal,
						AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
					]),
				);
		if (!entry) return new Response(null, { status: 502 });
		return assetResponse(entry);
	} catch {
		return new Response(null, { status: 502 });
	}
}
