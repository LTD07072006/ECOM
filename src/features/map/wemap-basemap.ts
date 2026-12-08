import type { StyleSpecification } from "maplibre-gl";

// Shared basemap loader. WeMap styles, tiles, glyphs and sprites are read through
// the same-origin proxy at /api/site-visit/wemap so the map key stays server-side;
// every caller resolves a bounded provider and falls back to OpenStreetMap.
export const wemapStyleUrl = "/api/site-visit/wemap/style.json";
export const basemapTimeoutMs = 8_000;
export const osmAttribution =
	'<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>';
export const wemapAttribution = `${osmAttribution} · WeMap`;

// Same allowlist the proxy serves; a style can only point at these two datasets.
const wemapTileMetadata =
	/^\/api\/site-visit\/wemap\/data\/(?:vietnam|natural-earth)\.json$/;

export type BasemapProvider = "wemap" | "openstreetmap";

function sameOrigin(path: string) {
	if (!path.startsWith("/") || typeof window === "undefined") return path;
	return `${window.location.origin}${path}`;
}

export async function loadWemapStyle(
	signal: AbortSignal,
	timeoutMs = basemapTimeoutMs,
): Promise<StyleSpecification> {
	const options = {
		signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
	};
	const response = await fetch(wemapStyleUrl, options);
	if (!response.ok) throw new Error("WeMap basemap is unavailable");
	const style = (await response.json()) as StyleSpecification;
	if (
		style.version !== 8 ||
		!style.sources ||
		!Array.isArray(style.layers) ||
		!style.layers.length
	)
		throw new Error("Invalid WeMap basemap style");
	// The map SDKs parse sprite and glyph URLs before making a request.
	if (typeof style.sprite === "string") style.sprite = sameOrigin(style.sprite);
	if (typeof style.glyphs === "string") style.glyphs = sameOrigin(style.glyphs);
	const sources = style.sources as Record<
		string,
		{ type?: string; url?: string }
	>;
	await Promise.all(
		Object.entries(sources).map(async ([id, source]) => {
			if (source.type !== "vector" || !wemapTileMetadata.test(source.url ?? ""))
				return;
			const metadata = await fetch(source.url as string, options);
			if (!metadata.ok) throw new Error("WeMap tile metadata is unavailable");
			const { tiles, bounds, minzoom, maxzoom } = (await metadata.json()) as {
				tiles?: unknown;
				bounds?: unknown;
				minzoom?: unknown;
				maxzoom?: unknown;
			};
			if (!Array.isArray(tiles) || !tiles.length)
				throw new Error("Invalid WeMap tile metadata");
			style.sources[id] = {
				type: "vector",
				bounds,
				minzoom,
				maxzoom,
				attribution: wemapAttribution,
				tiles: tiles.map((path) => sameOrigin(String(path))),
			} as never;
		}),
	);
	return style;
}

export async function loadBasemap<T>(
	signal: AbortSignal,
	fallback: () => T,
	timeoutMs = basemapTimeoutMs,
): Promise<{ style: StyleSpecification | T; provider: BasemapProvider }> {
	try {
		return {
			style: await loadWemapStyle(signal, timeoutMs),
			provider: "wemap",
		};
	} catch {
		return { style: fallback(), provider: "openstreetmap" };
	}
}
