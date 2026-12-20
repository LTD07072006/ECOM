import type { Map as MapView, StyleSpecification } from "maplibre-gl";
import type { MapBasemapProvider } from "./map-attribution";

// Shared basemap loader. WeMap styles, tiles, glyphs and sprites are read through
// the same-origin proxy at /api/site-visit/wemap so the map key stays server-side;
// maps can still draw their geographic data if all street services fail.
export const wemapStyleUrl = "/api/site-visit/wemap/style.json";
export const basemapTimeoutMs = 8_000;
export const osmAttribution =
	'<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>';
export const wemapAttribution = `${osmAttribution} · WeMap`;

// Same allowlist the proxy serves; a style can only point at these two datasets.
const wemapTileMetadata =
	/^\/api\/site-visit\/wemap\/data\/(?:vietnam|natural-earth)\.json$/;

type BasemapProvider = Exclude<MapBasemapProvider, "local">;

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
	if (!response.ok || response.status === 204)
		throw new Error("WeMap basemap is unavailable");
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
				// The SDK validates present keys even when TileJSON omitted their values.
				...(bounds != null && { bounds }),
				...(minzoom != null && { minzoom }),
				...(maxzoom != null && { maxzoom }),
				attribution: wemapAttribution,
				tiles: tiles.map((path) => sameOrigin(String(path))),
			} as never;
		}),
	);
	return style;
}

// Handle failed provider assets at the MapLibre boundary. Other errors still
// need to reach the console, as they would without an error listener.
function assetProvider(error: unknown) {
	if (!error || typeof error !== "object") return null;
	const { message, url } = error as {
		message?: unknown;
		url?: unknown;
	};
	for (const value of [url, message]) {
		if (typeof value !== "string") continue;
		if (value.includes("/api/site-visit/wemap/")) return "wemap";
		if (value.includes("https://tiles.openfreemap.org/")) return "openfreemap";
		if (value.includes("https://tile.openstreetmap.org/"))
			return "openstreetmap";
	}
	return null;
}

export function manageBasemap(
	map: MapView,
	initial: { style: StyleSpecification; provider: MapBasemapProvider },
	streetStyle: () => StyleSpecification,
	onChange: (provider: MapBasemapProvider) => void,
) {
	let active = initial;
	let removed = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	// Replace just the provider layers. A full style reload would also discard
	// generated images, route layers and the current province's feature state.
	function swap(next: typeof initial) {
		if (removed) return;
		clearTimeout(timer);
		const previous = active;
		active = next;
		for (const { id } of [...previous.style.layers].reverse()) {
			if (map.getLayer(id)) map.removeLayer(id);
		}
		for (const id of Object.keys(previous.style.sources)) {
			if (map.getSource(id)) map.removeSource(id);
		}
		const before = map.getStyle().layers[0]?.id;
		for (const [id, source] of Object.entries(next.style.sources))
			map.addSource(id, source);
		for (const layer of next.style.layers) map.addLayer(layer, before);
		onChange(next.provider);
	}
	function restoreStreets() {
		swap({ style: streetStyle(), provider: "openstreetmap" });
	}
	function handleError({ error }: { error: unknown }) {
		// MapLibre cancels pending requests on pan and source removal.
		if (error instanceof Error && error.name === "AbortError") return;
		const provider = assetProvider(error);
		if (!provider) {
			console.error(error);
			return;
		}
		// In-flight requests from a retired provider can fail as a group.
		if (provider !== active.provider) return;
		if (provider !== "openstreetmap") {
			restoreStreets();
			return;
		}
		swap({
			provider: "local",
			style: {
				version: 8,
				sources: {},
				layers: [
					{
						id: "local-background",
						type: "background",
						paint: { "background-color": "#d6e8ef" },
					},
				],
			},
		});
	}
	map.on("error", handleError);
	if (initial.provider === "wemap") {
		timer = setTimeout(restoreStreets, basemapTimeoutMs);
		map.once("load", () => clearTimeout(timer));
	}
	map.once("remove", () => {
		removed = true;
		clearTimeout(timer);
		map.off("error", handleError);
	});
	return restoreStreets;
}

async function loadOpenFreeMapStyle(
	signal: AbortSignal,
): Promise<StyleSpecification> {
	const styleRes = await fetch("https://tiles.openfreemap.org/styles/bright", {
		signal: AbortSignal.any([signal, AbortSignal.timeout(2_000)]),
	});
	if (!styleRes.ok) throw new Error("OpenFreeMap unavailable");
	const fetched = (await styleRes.json()) as StyleSpecification;
	if (
		fetched.version !== 8 ||
		!fetched.sources ||
		!Array.isArray(fetched.layers) ||
		!fetched.layers.length
	)
		throw new Error("Invalid OpenFreeMap style");
	delete fetched.center;
	delete fetched.zoom;
	// The fallback supplies transliterations; use them instead of a
	// second label line that depends on locally installed glyphs.
	for (const layer of fetched.layers) {
		if (layer.type !== "symbol" || !layer.layout) continue;
		const label = layer.layout["text-field"];
		if (
			Array.isArray(label) &&
			label[0] === "case" &&
			JSON.stringify(label[1]) === '["has","name:nonlatin"]'
		) {
			layer.layout["text-field"] = [
				"coalesce",
				["get", "name:latin"],
				["get", "name_en"],
				["get", "name"],
			];
		}
	}
	return fetched;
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
		if (signal.aborted) return { style: fallback(), provider: "openstreetmap" };
		try {
			return {
				style: await loadOpenFreeMapStyle(signal),
				provider: "openfreemap",
			};
		} catch {
			return { style: fallback(), provider: "openstreetmap" };
		}
	}
}
