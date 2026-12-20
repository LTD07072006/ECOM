/**
 * OpenFreeMap Bright key-free style loader with automatic local MapLibre
 * fallback.
 *
 * Fetches and validates `https://tiles.openfreemap.org/styles/bright` with a
 * 5-second timeout. When unreachable, slow, blocked in offline/CI environments,
 * or returning invalid style/tiles, automatically falls back to the local
 * MapLibre style without touching Huế GeoJSON overlays or heatmap layers and
 * without requesting `/hue/fonts/`.
 */
import type { StyleSpecification } from "maplibre-gl";
import type { WemapMap } from "../wemap-map";

export const OPENFREEMAP_BRIGHT_STYLE_URL =
	"https://tiles.openfreemap.org/styles/bright";
export const OPENFREEMAP_ALLOWED_HOST = "tiles.openfreemap.org";
export const OPENFREEMAP_TIMEOUT_MS = 5_000;
export const OPENFREEMAP_SOURCE_PREFIX = "hue-ofm-src-";
export const OPENFREEMAP_LAYER_PREFIX = "hue-ofm-lyr-";

export const OPENFREEMAP_ATTRIBUTION = {
	href: "https://openfreemap.org/",
	vi: "Nền vector: OpenFreeMap · © OpenStreetMap contributors",
	en: "Vector basemap: OpenFreeMap · © OpenStreetMap contributors",
} as const;

export type OpenFreeMapStyleStatus = "openfreemap" | "fallback";

export type OpenFreeMapLoadResult = {
	status: OpenFreeMapStyleStatus;
	style: StyleSpecification;
	basemapSources: Record<string, Record<string, unknown>>;
	basemapLayers: Record<string, unknown>[];
	reason?: string;
};

/**
 * Local MapLibre fallback style: solid neutral paper ground and ZERO `glyphs`
 * URL so local MapLibre never makes a `/hue/fonts/` request.
 */
export function createLocalMapLibreFallbackStyle(): StyleSpecification {
	return {
		version: 8,
		sources: {},
		layers: [
			{
				id: "hue-background",
				type: "background",
				paint: { "background-color": "#edf3f6" },
			},
		],
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAllowedOpenFreeMapUrl(raw: unknown): boolean {
	if (typeof raw !== "string") return false;
	try {
		const url = new URL(raw);
		return (
			url.protocol === "https:" && url.hostname === OPENFREEMAP_ALLOWED_HOST
		);
	} catch {
		return false;
	}
}

function isValidVectorSource(
	source: unknown,
): source is Record<string, unknown> {
	if (!isRecord(source) || source.type !== "vector") return false;
	if (typeof source.url === "string") {
		return isAllowedOpenFreeMapUrl(source.url);
	}
	if (Array.isArray(source.tiles) && source.tiles.length > 0) {
		return source.tiles.every(isAllowedOpenFreeMapUrl);
	}
	return false;
}

const GEOMETRY_LAYER_TYPES = new Set(["fill", "line", "fill-extrusion"]);

/**
 * Extracts validated, prefixed OpenFreeMap geometry sources and layers suitable
 * for insertion *under* Huế's analytical GeoJSON and heatmap layers.
 *
 * Symbol, background, and sprite-pattern properties are stripped so:
 * - Huế's Vietnamese street/ward/POI labels never duplicate;
 * - MapLibre never requests external fonts or missing sprites;
 * - Huế GeoJSON overlays and heatmap layers stay completely intact.
 */
export function extractOpenFreeMapOverlay(style: StyleSpecification): {
	basemapSources: Record<string, Record<string, unknown>>;
	basemapLayers: Record<string, unknown>[];
} {
	const rawSources = isRecord(style.sources) ? style.sources : {};
	const sourceIdMap = new Map<string, string>();
	const basemapSources: Record<string, Record<string, unknown>> = {};

	for (const [id, spec] of Object.entries(rawSources)) {
		if (!isValidVectorSource(spec)) continue;
		const prefixed = `${OPENFREEMAP_SOURCE_PREFIX}${id}`;
		sourceIdMap.set(id, prefixed);
		basemapSources[prefixed] = { ...spec };
	}

	const basemapLayers: Record<string, unknown>[] = [];
	const seenLayerIds = new Set<string>();

	for (const layer of style.layers) {
		if (!isRecord(layer)) continue;
		const entry = layer as Record<string, unknown>;
		const type = typeof entry.type === "string" ? entry.type : "";
		if (!GEOMETRY_LAYER_TYPES.has(type)) continue;
		const rawSource = typeof entry.source === "string" ? entry.source : "";
		const mappedSource = sourceIdMap.get(rawSource);
		if (!mappedSource) continue;
		const rawId = typeof entry.id === "string" ? entry.id : "";
		if (!rawId) continue;
		const prefixedId = `${OPENFREEMAP_LAYER_PREFIX}${rawId}`;
		if (seenLayerIds.has(prefixedId)) continue;
		seenLayerIds.add(prefixedId);

		const copy: Record<string, unknown> = {
			...entry,
			id: prefixedId,
			source: mappedSource,
		};
		if (isRecord(copy.paint)) {
			const cleanPaint: Record<string, unknown> = {};
			for (const [key, value] of Object.entries(copy.paint)) {
				if (key === "fill-pattern" || key === "line-pattern") continue;
				cleanPaint[key] = value;
			}
			copy.paint = cleanPaint;
		}
		basemapLayers.push(copy);
	}

	return { basemapSources, basemapLayers };
}

export function isValidOpenFreeMapStyle(
	value: unknown,
): value is StyleSpecification {
	if (!isRecord(value)) return false;
	if (value.version !== 8) return false;
	if (!isRecord(value.sources) || !Array.isArray(value.layers)) return false;
	const { basemapSources, basemapLayers } = extractOpenFreeMapOverlay(
		// SAFETY: the guard above checked the style is an object with sources and a layers array; the extractor reads fields defensively.
		value as unknown as StyleSpecification,
	);
	return Object.keys(basemapSources).length > 0 && basemapLayers.length > 0;
}

/**
 * Fetches and validates the OpenFreeMap Bright style with a 5-second timeout.
 * Never throws; returns `{ status: "fallback", style }` on any network,
 * timeout, HTTP, or validation error.
 */
export async function loadOpenFreeMapStyle(
	options: {
		url?: string;
		timeoutMs?: number;
		fetchImpl?: typeof fetch;
		signal?: AbortSignal;
	} = {},
): Promise<OpenFreeMapLoadResult> {
	const url = options.url ?? OPENFREEMAP_BRIGHT_STYLE_URL;
	const timeoutMs = options.timeoutMs ?? OPENFREEMAP_TIMEOUT_MS;
	const fetchFn = options.fetchImpl ?? fetch;

	const fallback = (reason: string): OpenFreeMapLoadResult => ({
		status: "fallback",
		style: createLocalMapLibreFallbackStyle(),
		basemapSources: {},
		basemapLayers: [],
		reason,
	});

	if (!isAllowedOpenFreeMapUrl(url)) {
		return fallback("disallowed_url");
	}

	const controller = new AbortController();
	const timer = globalThis.setTimeout(() => {
		controller.abort(new Error("openfreemap_timeout"));
	}, timeoutMs);

	const onParentAbort = () => controller.abort(options.signal?.reason);
	if (options.signal) {
		if (options.signal.aborted) {
			globalThis.clearTimeout(timer);
			return fallback("aborted");
		}
		options.signal.addEventListener("abort", onParentAbort, { once: true });
	}

	try {
		const response = await fetchFn(url, {
			method: "GET",
			mode: "cors",
			signal: controller.signal,
			headers: { Accept: "application/json" },
		});
		if (!response.ok) return fallback(`http_${response.status}`);
		const json = (await response.json()) as unknown;
		if (!isValidOpenFreeMapStyle(json)) return fallback("invalid_style");

		const { basemapSources, basemapLayers } = extractOpenFreeMapOverlay(json);
		return {
			status: "openfreemap",
			style: json,
			basemapSources,
			basemapLayers,
		};
	} catch (err) {
		if (options.signal?.aborted) return fallback("aborted");
		if (controller.signal.aborted) return fallback("timeout");
		return fallback(err instanceof Error ? err.message : "network_error");
	} finally {
		globalThis.clearTimeout(timer);
		options.signal?.removeEventListener("abort", onParentAbort);
	}
}

const OVERLAY_ANCHORS = [
	"hue-wards-fill",
	"hue-isochrone-fill",
	"hue-market-heat",
	"hue-roads-casing",
	"hue-pois-pin",
] as const;

function basemapBeforeLayer(map: WemapMap): string | undefined {
	for (const id of OVERLAY_ANCHORS) {
		if (map.getLayer(id)) return id;
	}
	return undefined;
}

/**
 * Installs validated OpenFreeMap vector layers underneath Huế's GeoJSON and
 * heatmap layers on an already-mounted MapLibre instance, and listens for tile
 * errors to gracefully fall back to the local MapLibre style.
 */
export function installOpenFreeMapBasemap(
	map: WemapMap,
	loaded: OpenFreeMapLoadResult,
	onTileFallback?: () => void,
): () => void {
	if (loaded.status !== "openfreemap" || loaded.basemapLayers.length === 0) {
		return () => {};
	}

	const addedSources: string[] = [];
	const addedLayers: string[] = [];
	let tornDown = false;

	const cleanupLayers = () => {
		if (tornDown) return;
		tornDown = true;
		try {
			for (const id of [...addedLayers].reverse()) {
				if (map.getLayer(id)) map.removeLayer(id);
			}
			for (const id of addedSources) {
				if (map.getSource(id)) map.removeSource(id);
			}
		} catch {
			// Map already disposed.
		}
		addedLayers.length = 0;
		addedSources.length = 0;
	};

	try {
		for (const [id, spec] of Object.entries(loaded.basemapSources)) {
			if (!map.getSource(id)) {
				map.addSource(id, spec as never);
				addedSources.push(id);
			}
		}
		const before = basemapBeforeLayer(map);
		for (const layer of loaded.basemapLayers) {
			const id = String(layer.id);
			if (!map.getLayer(id)) {
				map.addLayer(layer as never, before as never);
				addedLayers.push(id);
			}
		}
	} catch {
		cleanupLayers();
		onTileFallback?.();
		return () => {};
	}

	const onError = (event: unknown) => {
		if (tornDown) return;
		const payload = event as {
			sourceId?: string;
			error?: { message?: string; url?: string; name?: string };
		};
		if (payload.error?.name === "AbortError") return;
		const isOfmError =
			(typeof payload.sourceId === "string" &&
				payload.sourceId.startsWith(OPENFREEMAP_SOURCE_PREFIX)) ||
			payload.error?.url?.includes(OPENFREEMAP_ALLOWED_HOST) ||
			payload.error?.message?.includes(OPENFREEMAP_ALLOWED_HOST);
		if (!isOfmError) return;
		cleanupLayers();
		onTileFallback?.();
	};

	map.on("error", onError as never);

	return () => {
		try {
			map.off("error", onError as never);
		} catch {
			// Map already disposed.
		}
		cleanupLayers();
	};
}
