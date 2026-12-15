/**
 * Huế basemap: the WeMap bright style read through the existing same-origin
 * proxy at /api/site-visit/wemap, so no token or third-party host reaches the
 * browser. Only geometry layers are kept; see `hueBasemapLayers`.
 */
import type { StyleSpecification } from "maplibre-gl";
import { loadWemapStyle } from "../map/wemap-basemap";

/**
 * The proxy rejects vector tiles above z14, so every source stops there:
 * asking for z15 would only produce 404s and blank streets.
 */
export const hueBasemapMaxZoom = 14;

export const hueBasemapAttribution = {
	href: "https://docs.wemap.asia/web-sdk",
	vi: "Nền: WeMap · © OpenStreetMap contributors",
	en: "Basemap: WeMap · © OpenStreetMap contributors",
} as const;

type StyleLayer = StyleSpecification["layers"][number];
type StyleSource = Record<string, unknown>;

/** Vector sources only, capped at the proxy's tile zoom limit. */
export function hueBasemapSources(
	style: StyleSpecification,
): Record<string, StyleSource> {
	const sources: Record<string, StyleSource> = {};
	for (const [id, source] of Object.entries(
		style.sources as Record<string, StyleSource>,
	)) {
		if (
			source.type !== "vector" ||
			source.url ||
			!Array.isArray(source.tiles) ||
			!source.tiles.length
		)
			continue;
		const origin = typeof window === "undefined" ? "" : window.location.origin;
		if (
			!source.tiles.every(
				(tile: unknown) =>
					typeof tile === "string" &&
					/^\/api\/site-visit\/wemap\/data\/(vietnam|natural-earth)\/\{z\}\/\{x\}\/\{y\}\.pbf$/.test(
						origin && tile.startsWith(origin)
							? tile.slice(origin.length)
							: tile,
					),
			)
		)
			continue;
		const maxzoom =
			typeof source.maxzoom === "number" ? source.maxzoom : hueBasemapMaxZoom;
		sources[id] = {
			// The SDK treats a present but undefined bounds property as an invalid tile extent.
			...Object.fromEntries(
				Object.entries(source).filter(([, value]) => value !== undefined),
			),
			maxzoom: Math.min(hueBasemapMaxZoom, maxzoom),
		};
	}
	return sources;
}

/**
 * Street geometry only: the bright style's own labels are dropped so ward,
 * street, POI and company labels never appear twice on the same map, and a
 * symbol-free basemap needs no sprite sheet.
 */
export function hueBasemapLayers(style: StyleSpecification): StyleLayer[] {
	return style.layers.filter(
		(layer) => layer.type !== "symbol" && layer.type !== "background",
	);
}

export type HueBasemapStyle = {
	sources: Record<string, StyleSource>;
	layers: StyleLayer[];
};

/** Loads the proxied style and keeps only what the local data map can draw. */
export async function loadHueBasemap(
	signal?: AbortSignal,
): Promise<HueBasemapStyle> {
	const style = await loadWemapStyle(signal ?? new AbortController().signal);
	const sources = hueBasemapSources(style);
	const layers = hueBasemapLayers(style).filter(
		(layer) =>
			"source" in layer &&
			typeof layer.source === "string" &&
			Object.hasOwn(sources, layer.source),
	);
	if (!layers.length) throw new Error("No proxied basemap layers");
	return { sources, layers };
}
