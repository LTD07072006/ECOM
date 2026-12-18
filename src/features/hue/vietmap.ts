/**
 * Server-only VIETMAP integration: runtime env gates, SSRF-safe asset path
 * validation for `/api/hue/vietmap/[...asset]`, style rewriting, and optional
 * VIETMAP routing fallback for `POST /api/hue/route`.
 *
 * Security invariants:
 * - Never imported by client components; API keys never leave the server.
 * - Safe gates: tilemap is active ONLY when `VIETMAP_ENABLED` is truthy AND
 *   `VIETMAP_TILEMAP_KEY` is non-empty; routing is active ONLY when
 *   `VIETMAP_ROUTING_ENABLED` is truthy AND `VIETMAP_SERVICES_KEY` is non-empty.
 * - Upstream hostname is fixed (`https://maps.vietmap.vn`); user-supplied
 *   hostnames, path traversals, and query strings are rejected.
 */

import type { WemapRouteLike } from "../site-visit/route-assessment";

export const VIETMAP_UPSTREAM_ORIGIN = "https://maps.vietmap.vn";
export const VIETMAP_PUBLIC_PREFIX = "/api/hue/vietmap";
export const VIETMAP_MAX_ZOOM = 18;
const VIETMAP_TIMEOUT_MS = 10_000;

export type VietmapGateConfig =
	| { available: true; apiKey: string }
	| { available: false; reason: "disabled" | "unconfigured" };

export type VietmapClientAvailability = {
	tilemapAvailable: boolean;
	routingAvailable: boolean;
};

export type VietmapRouteProfile = "car" | "motorcycle" | "foot" | "bike";

const allowedProfiles = new Set<VietmapRouteProfile>([
	"car",
	"motorcycle",
	"foot",
	"bike",
]);

function isTruthyEnv(value: string | undefined): boolean {
	return /^(?:1|true|yes|on)$/i.test(value?.trim() ?? "");
}

/**
 * Runtime tilemap gate: active ONLY when `VIETMAP_ENABLED` is truthy AND
 * `VIETMAP_TILEMAP_KEY` is non-empty.
 */
export function vietmapTilemapConfig(
	env: Record<string, string | undefined> = process.env,
): VietmapGateConfig {
	if (!isTruthyEnv(env.VIETMAP_ENABLED)) {
		return { available: false, reason: "disabled" };
	}
	const apiKey = env.VIETMAP_TILEMAP_KEY?.trim();
	if (!apiKey) {
		return { available: false, reason: "unconfigured" };
	}
	return { available: true, apiKey };
}

/**
 * Runtime routing gate: active ONLY when `VIETMAP_ROUTING_ENABLED` is truthy
 * AND `VIETMAP_SERVICES_KEY` is non-empty.
 */
export function vietmapRoutingConfig(
	env: Record<string, string | undefined> = process.env,
): VietmapGateConfig {
	if (!isTruthyEnv(env.VIETMAP_ROUTING_ENABLED)) {
		return { available: false, reason: "disabled" };
	}
	const apiKey = env.VIETMAP_SERVICES_KEY?.trim();
	if (!apiKey) {
		return { available: false, reason: "unconfigured" };
	}
	return { available: true, apiKey };
}

/**
 * Browser-safe availability flags only — never exposes keys or failure details.
 */
export function vietmapClientAvailability(
	env: Record<string, string | undefined> = process.env,
): VietmapClientAvailability {
	return {
		tilemapAvailable: vietmapTilemapConfig(env).available,
		routingAvailable: vietmapRoutingConfig(env).available,
	};
}

export type ResolvedVietmapAsset =
	| {
			kind: "style";
			upstreamPath: string;
			contentType: "application/json";
	  }
	| {
			kind: "vector-tile";
			z: number;
			x: number;
			y: number;
			upstreamPath: string;
			contentType: "application/x-protobuf";
	  }
	| {
			kind: "raster-tile";
			z: number;
			x: number;
			y: number;
			upstreamPath: string;
			contentType: "image/png";
	  };

const VIETMAP_TILESET_RE = /^[a-z0-9][a-z0-9._-]{0,47}$/i;
export const VIETMAP_RASTER_VARIANTS = ["tm", "lm", "dm"] as const;
export type VietmapRasterVariant = (typeof VIETMAP_RASTER_VARIANTS)[number];
const allowedRasterVariants = new Set<string>(VIETMAP_RASTER_VARIANTS);

function isSafeSegment(part: string): boolean {
	if (!part || part.length > 64) return false;
	if (part === "." || part === ".." || part.includes("..")) return false;
	return !/[/\\?#@:\s%]/.test(part);
}

function isSafeTileset(part: string): boolean {
	return isSafeSegment(part) && VIETMAP_TILESET_RE.test(part);
}

function isSafeRasterVariant(part: string): part is VietmapRasterVariant {
	return isSafeSegment(part) && allowedRasterVariants.has(part);
}

function extractVietmapRasterVariant(
	tiles: unknown,
): VietmapRasterVariant | null {
	if (!Array.isArray(tiles)) return null;
	for (const candidate of tiles) {
		if (typeof candidate !== "string") continue;
		try {
			const parsed = new URL(candidate);
			if (parsed.origin !== VIETMAP_UPSTREAM_ORIGIN) continue;
			const match = parsed.pathname.match(
				/^\/maps\/tiles\/(tm|lm|dm)\/(?:\{z\}|%7Bz%7D)\/(?:\{x\}|%7Bx%7D)\/(?:\{y\}|%7By%7D)(?:@2x)?\.png$/i,
			);
			const variant = match?.[1]?.toLowerCase();
			if (variant && isSafeRasterVariant(variant)) {
				return variant;
			}
		} catch {
			// Ignore malformed upstream tile templates and fall back safely.
		}
	}
	return null;
}

function parseValidBounds(
	raw: unknown,
): [number, number, number, number] | null {
	if (!Array.isArray(raw) || raw.length !== 4) return null;
	const [west, south, east, north] = raw;
	if (
		typeof west !== "number" ||
		typeof south !== "number" ||
		typeof east !== "number" ||
		typeof north !== "number"
	)
		return null;
	if (
		!Number.isFinite(west) ||
		!Number.isFinite(south) ||
		!Number.isFinite(east) ||
		!Number.isFinite(north)
	)
		return null;
	if (
		west < -180 ||
		east > 180 ||
		west >= east ||
		south < -90 ||
		north > 90 ||
		south >= north
	)
		return null;
	return [west, south, east, north];
}

function extractVietmapVectorTileset(
	source: Record<string, unknown>,
): string | null {
	if (!Array.isArray(source.tiles)) return null;
	for (const candidate of source.tiles) {
		if (typeof candidate !== "string") continue;
		try {
			const parsed = new URL(candidate);
			if (parsed.origin !== VIETMAP_UPSTREAM_ORIGIN) continue;
			const match = parsed.pathname.match(
				/^\/maps\/tiles\/([^/]+)\/(?:\{z\}|%7Bz%7D)\/(?:\{x\}|%7Bx%7D)\/(?:\{y\}|%7By%7D)\.pbf$/i,
			);
			if (match?.[1] && isSafeTileset(match[1])) {
				return match[1];
			}
		} catch {
			// Ignore malformed upstream tile templates and fall back safely.
		}
	}
	return null;
}

function parseTileCoord(
	zoomPart: string,
	xPart: string,
	yPart: string,
	ext: ".pbf" | ".png",
): { z: number; x: number; y: number } | null {
	if (!/^(?:1[0-8]|[0-9])$/.test(zoomPart)) return null;
	if (!/^\d{1,6}$/.test(xPart)) return null;
	if (!yPart.endsWith(ext)) return null;
	const yRaw = yPart.slice(0, -ext.length);
	if (!/^\d{1,6}$/.test(yRaw)) return null;

	const z = Number.parseInt(zoomPart, 10);
	const x = Number.parseInt(xPart, 10);
	const y = Number.parseInt(yRaw, 10);
	const limit = 2 ** z;
	if (z < 0 || z > VIETMAP_MAX_ZOOM) return null;
	if (x < 0 || x >= limit || y < 0 || y >= limit) return null;
	return { z, x, y };
}

/**
 * Strict allowlist validator for `/api/hue/vietmap/[...asset]`.
 * Allows only:
 * - `style.json` (maps to VIETMAP's MapLibre-compatible raster TileJSON `/maps/styles/tm/tiles.json`)
 * - `tiles/{z}/{x}/{y}.pbf` (z in 0..18)
 * - `tiles/{tileset}/{z}/{x}/{y}.pbf` (versioned VIETMAP tilesets such as `vlc-20261217`, z in 0..18)
 * - `raster/{z}/{x}/{y}.png` (defaults to `tm`, z in 0..18)
 * - `raster/{tm|lm|dm}/{z}/{x}/{y}.png` (z in 0..18)
 */
export function resolveVietmapAsset(
	parts: readonly string[],
): ResolvedVietmapAsset | null {
	if (!Array.isArray(parts) || parts.length === 0 || parts.length > 5)
		return null;
	if (!parts.every((part) => typeof part === "string" && isSafeSegment(part)))
		return null;

	if (parts.length === 1 && parts[0] === "style.json") {
		return {
			kind: "style",
			upstreamPath: "/maps/styles/tm/tiles.json",
			contentType: "application/json",
		};
	}

	if (parts.length === 4 && parts[0] === "tiles") {
		const coords = parseTileCoord(parts[1], parts[2], parts[3], ".pbf");
		if (!coords) return null;
		return {
			kind: "vector-tile",
			...coords,
			upstreamPath: `/maps/tiles/${coords.z}/${coords.x}/${coords.y}.pbf`,
			contentType: "application/x-protobuf",
		};
	}

	if (parts.length === 5 && parts[0] === "tiles" && isSafeTileset(parts[1])) {
		const coords = parseTileCoord(parts[2], parts[3], parts[4], ".pbf");
		if (!coords) return null;
		return {
			kind: "vector-tile",
			...coords,
			upstreamPath: `/maps/tiles/${parts[1]}/${coords.z}/${coords.x}/${coords.y}.pbf`,
			contentType: "application/x-protobuf",
		};
	}

	if (parts.length === 4 && parts[0] === "raster") {
		const coords = parseTileCoord(parts[1], parts[2], parts[3], ".png");
		if (!coords) return null;
		return {
			kind: "raster-tile",
			...coords,
			upstreamPath: `/maps/tiles/tm/${coords.z}/${coords.x}/${coords.y}@2x.png`,
			contentType: "image/png",
		};
	}

	if (
		parts.length === 5 &&
		parts[0] === "raster" &&
		isSafeRasterVariant(parts[1])
	) {
		const coords = parseTileCoord(parts[2], parts[3], parts[4], ".png");
		if (!coords) return null;
		return {
			kind: "raster-tile",
			...coords,
			upstreamPath: `/maps/tiles/${parts[1]}/${coords.z}/${coords.x}/${coords.y}@2x.png`,
			contentType: "image/png",
		};
	}

	return null;
}

/**
 * Builds the fixed-origin upstream URL with the server-side API key.
 * Never accepts user-supplied origins or query parameters.
 */
export function vietmapUpstreamUrl(
	asset: ResolvedVietmapAsset,
	apiKey: string,
): URL {
	const key = apiKey.trim();
	if (!key) throw new Error("vietmap-key-missing");
	const url = new URL(asset.upstreamPath, VIETMAP_UPSTREAM_ORIGIN);
	url.searchParams.set("apikey", key);
	return url;
}

/**
 * Rewrites a fetched VIETMAP TileJSON (`/maps/styles/tm/tiles.json`) or
 * Mapbox/MapLibre style so every tile source stays strictly on our same-origin
 * proxy with zero upstream URLs, keys, sprites, or third-party glyph templates.
 */
export function rewriteVietmapStyle(
	style: Record<string, unknown>,
	publicPrefix = VIETMAP_PUBLIC_PREFIX,
): Record<string, unknown> {
	// VIETMAP's MapLibre-compatible raster endpoint returns a TileJSON document.
	// Convert it to a clean MapLibre v8 raster style backed by our same-origin proxy.
	if (style.version !== 8) {
		const rawTiles = style.tiles;
		const hasValidTile =
			Array.isArray(rawTiles) &&
			rawTiles.some(
				(tile) => typeof tile === "string" && tile.trim().length > 0,
			);
		if (!hasValidTile) {
			throw new Error("Invalid VIETMAP style");
		}
		const minzoom =
			typeof style.minzoom === "number" && Number.isFinite(style.minzoom)
				? Math.min(VIETMAP_MAX_ZOOM, Math.max(0, style.minzoom))
				: 0;
		const maxzoom =
			typeof style.maxzoom === "number" && Number.isFinite(style.maxzoom)
				? Math.min(VIETMAP_MAX_ZOOM, Math.max(minzoom, style.maxzoom))
				: VIETMAP_MAX_ZOOM;
		const tileSize =
			typeof style.tileSize === "number" &&
			Number.isFinite(style.tileSize) &&
			style.tileSize > 0
				? style.tileSize
				: 256;
		const variant = extractVietmapRasterVariant(rawTiles);
		const bounds = parseValidBounds(style.bounds);
		const tileTemplate =
			variant && variant !== "tm"
				? `${publicPrefix}/raster/${variant}/{z}/{x}/{y}.png`
				: `${publicPrefix}/raster/{z}/{x}/{y}.png`;
		return {
			version: 8,
			sources: {
				"vietmap-raster": {
					type: "raster",
					tiles: [tileTemplate],
					tileSize,
					minzoom,
					maxzoom,
					...(bounds ? { bounds } : {}),
				},
			},
			layers: [
				{
					id: "vietmap-raster",
					type: "raster",
					source: "vietmap-raster",
					paint: {
						"raster-opacity": 1,
					},
				},
			],
		};
	}

	if (!Array.isArray(style.layers) || style.layers.length === 0) {
		throw new Error("Invalid VIETMAP style");
	}
	const rawSources =
		style.sources && typeof style.sources === "object"
			? (style.sources as Record<string, Record<string, unknown>>)
			: {};
	const sources: Record<string, Record<string, unknown>> = {};
	for (const [id, source] of Object.entries(rawSources)) {
		if (!source || typeof source !== "object") continue;
		const type = source.type;
		const maxzoom =
			typeof source.maxzoom === "number" && Number.isFinite(source.maxzoom)
				? Math.min(VIETMAP_MAX_ZOOM, Math.max(0, source.maxzoom))
				: VIETMAP_MAX_ZOOM;
		const minzoom =
			typeof source.minzoom === "number" && Number.isFinite(source.minzoom)
				? Math.max(0, source.minzoom)
				: 0;
		if (type === "vector") {
			const tileset = extractVietmapVectorTileset(source);
			sources[id] = {
				type: "vector",
				tiles: [
					tileset
						? `${publicPrefix}/tiles/${tileset}/{z}/{x}/{y}.pbf`
						: `${publicPrefix}/tiles/{z}/{x}/{y}.pbf`,
				],
				minzoom,
				maxzoom,
			};
		} else if (type === "raster") {
			const variant = extractVietmapRasterVariant(source.tiles);
			sources[id] = {
				type: "raster",
				tiles: [
					variant && variant !== "tm"
						? `${publicPrefix}/raster/${variant}/{z}/{x}/{y}.png`
						: `${publicPrefix}/raster/{z}/{x}/{y}.png`,
				],
				tileSize:
					typeof source.tileSize === "number" &&
					Number.isFinite(source.tileSize) &&
					source.tileSize > 0
						? source.tileSize
						: 256,
				minzoom,
				maxzoom,
			};
		}
	}
	const layers = style.layers.filter((layer) => {
		if (!layer || typeof layer !== "object") return false;
		const candidate = layer as { type?: unknown; source?: unknown };
		if (candidate.type === "symbol") return false;
		if (candidate.type === "background") return true;
		return (
			typeof candidate.source === "string" &&
			Object.hasOwn(sources, candidate.source)
		);
	});
	if (!layers.length) {
		throw new Error("No usable VIETMAP style layers");
	}
	return {
		version: 8,
		sources,
		layers,
	};
}

function isFiniteCoordinate(pair: readonly [number, number]): boolean {
	return (
		Array.isArray(pair) &&
		pair.length === 2 &&
		Number.isFinite(pair[0]) &&
		Number.isFinite(pair[1]) &&
		pair[0] >= -180 &&
		pair[0] <= 180 &&
		pair[1] >= -90 &&
		pair[1] <= 90
	);
}

/**
 * Optional server-side VIETMAP Routing call. Only runs when
 * `VIETMAP_ROUTING_ENABLED` is truthy AND `VIETMAP_SERVICES_KEY` is non-empty.
 * Returns `WemapRouteLike` with `provider: "vietmap"` so it integrates directly
 * with `resolveRouteAssessment` and `toHueRoute`.
 */
export async function requestVietmapRoute(
	origin: [number, number],
	destination: [number, number],
	profile: VietmapRouteProfile | "driving" = "car",
	options: {
		env?: Record<string, string | undefined>;
		fetchImpl?: typeof fetch;
		timeoutMs?: number;
	} = {},
): Promise<WemapRouteLike> {
	const config = vietmapRoutingConfig(options.env);
	if (!config.available) {
		throw new Error("VIETMAP routing is unavailable");
	}
	if (!isFiniteCoordinate(origin) || !isFiniteCoordinate(destination)) {
		throw new Error("Invalid route coordinates");
	}
	const vehicle: VietmapRouteProfile =
		profile === "driving"
			? "car"
			: allowedProfiles.has(profile)
				? profile
				: "car";
	const url = new URL("/api/route", VIETMAP_UPSTREAM_ORIGIN);
	url.searchParams.set("api-version", "1.1");
	url.searchParams.set("apikey", config.apiKey);
	// VIETMAP expects lat,lon order for `point` parameters.
	url.searchParams.append("point", `${origin[1]},${origin[0]}`);
	url.searchParams.append("point", `${destination[1]},${destination[0]}`);
	url.searchParams.set("points_encoded", "false");
	url.searchParams.set("vehicle", vehicle);

	const fetchFn = options.fetchImpl ?? fetch;
	const timeoutMs = options.timeoutMs ?? VIETMAP_TIMEOUT_MS;
	const response = await fetchFn(url, {
		cache: "no-store",
		redirect: "error",
		signal: AbortSignal.timeout(timeoutMs),
	});
	if (!response.ok) {
		throw new Error(`VIETMAP routing HTTP ${response.status}`);
	}
	const body = (await response.json()) as {
		paths?: Array<{
			distance?: unknown;
			time?: unknown;
			points?: { type?: unknown; coordinates?: unknown };
		}>;
	};
	const first = Array.isArray(body?.paths) ? body.paths[0] : undefined;
	const distance = typeof first?.distance === "number" ? first.distance : 0;
	const timeMs = typeof first?.time === "number" ? first.time : 0;
	const coords = first?.points?.coordinates;
	if (
		!Number.isFinite(distance) ||
		distance <= 0 ||
		!Number.isFinite(timeMs) ||
		timeMs <= 0 ||
		first?.points?.type !== "LineString" ||
		!Array.isArray(coords) ||
		coords.length < 2
	) {
		throw new Error("Invalid VIETMAP route payload");
	}
	return {
		distance,
		duration: timeMs / 1000,
		geometry: {
			type: "LineString",
			coordinates: coords as [number, number][],
		},
		provider: "vietmap",
	};
}
