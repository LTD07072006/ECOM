/**
 * PMTiles protocol registration, Microsoft Buildings / local OSM building
 * footprint overlay config, and real-address house-number extraction for Huế.
 *
 * Honesty invariants:
 * - `wemap-gl-js` does NOT support `addProtocol`, so PMTiles mounts only on
 *   MapLibre GL and gracefully falls back to `public/hue/local/buildings.geojson`
 *   (6,037 real OSM polygons) on WeMap or whenever PMTiles is absent/unavailable.
 * - House numbers are extracted strictly from real existing `address` fields in
 *   `public/hue/pois.geojson` and published rows of `public/hue/companies.geojson`;
 *   no house number or address is ever fabricated.
 */

import type { Feature, FeatureCollection, Point } from "geojson";
import { Protocol } from "pmtiles";
import type { HueMapMode } from "./hue-basemap";
import type { HueDisplayPolicyResult } from "./hue-display-policy";
import { hueLocalContextPaint } from "./local-context";
import type { MapEngine } from "./model";
import type { WemapMap } from "./wemap-map";

export const huePmtilesSourceId = "hue-ms-buildings-pmtiles";
export const hueHouseNumberSourceId = "hue-house-numbers";
export const hueLocalBuildingsAssetUrl = "/hue/local/buildings.geojson";
export const hueLocalBuildingsPmtilesPath = "/hue/local/hue-buildings.pmtiles";
export const hueHouseNumberMinZoom = 16;

export const hueDetailLayerIds = {
	pmtilesBuildingFill: "hue-ms-buildings-fill",
	pmtilesBuildingExtrusion: "hue-ms-buildings-extrusion",
	houseNumbers: "hue-house-numbers-label",
} as const;

export const hueBuildingsAttribution = {
	href: "https://github.com/microsoft/GlobalMLBuildingFootprints",
	vi: "Khối nhà: Microsoft Buildings (PMTiles) · dự phòng OSM nội bộ",
	en: "Buildings: Microsoft Buildings (PMTiles) · local OSM fallback",
} as const;

/** Minimal MapLibre-like SDK surface needed to register `pmtiles://`. */
export type PmtilesProtocolHost = {
	addProtocol?: (customProtocol: string, loadFn: Protocol["tile"]) => void;
};

let sharedProtocol: Protocol | null = null;
const registeredHosts = new WeakSet<object>();

/**
 * Registers the `pmtiles://` protocol idempotently on a MapLibre SDK object.
 * Returns `false` for runtimes without `addProtocol` (such as `wemap-gl-js`).
 */
export function registerPmtilesProtocol(
	sdk: PmtilesProtocolHost | null | undefined,
): boolean {
	if (!sdk || typeof sdk.addProtocol !== "function") return false;
	if (registeredHosts.has(sdk)) return true;
	sharedProtocol ??= new Protocol();
	sdk.addProtocol("pmtiles", sharedProtocol.tile);
	registeredHosts.add(sdk);
	return true;
}

export type HueBuildingSourceConfig =
	| {
			kind: "pmtiles";
			url: string;
			archiveUrl: string;
			sourceLayer: string;
			fallbackUrl: string;
			label: { vi: string; en: string };
	  }
	| {
			kind: "geojson";
			url: string;
			label: { vi: string; en: string };
	  };

/**
 * Accepts only same-origin `/hue/local/*.pmtiles` paths or HTTPS `.pmtiles`
 * URLs (with or without a leading `pmtiles://` prefix). Rejects javascript:,
 * data:, http:, or non-pmtiles URLs.
 */
export function normalizePmtilesUrl(raw: string | undefined): string | null {
	if (typeof raw !== "string") return null;
	const trimmed = raw.trim();
	if (!trimmed) return null;
	const withoutScheme = trimmed.startsWith("pmtiles://")
		? trimmed.slice("pmtiles://".length)
		: trimmed;
	if (
		withoutScheme.startsWith("/hue/local/") &&
		withoutScheme.endsWith(".pmtiles") &&
		!withoutScheme.includes("..") &&
		!/[\s?#]/.test(withoutScheme)
	) {
		return withoutScheme;
	}
	try {
		const parsed = new URL(withoutScheme);
		if (parsed.protocol !== "https:") return null;
		if (!parsed.pathname.endsWith(".pmtiles")) return null;
		return parsed.toString();
	} catch {
		return null;
	}
}

/**
 * Resolves the building footprints source for the active renderer.
 * - On `wemap`, always falls back to local OSM GeoJSON (WeMap SDK lacks `addProtocol`).
 * - On `maplibre`, uses configured `NEXT_PUBLIC_HUE_PMTILES_URL` (or local
 *   `/hue/local/hue-buildings.pmtiles` when explicitly flagged present), and
 *   automatically falls back to `public/hue/local/buildings.geojson` otherwise.
 */
export function resolveHueBuildingsConfig(options: {
	engine: MapEngine;
	pmtilesUrl?: string;
	localPmtilesAvailable?: boolean;
}): HueBuildingSourceConfig {
	const geojsonFallback: HueBuildingSourceConfig = {
		kind: "geojson",
		url: hueLocalBuildingsAssetUrl,
		label: {
			vi: "Khối nhà OSM nội bộ (6.037 đa giác · dự phòng PMTiles)",
			en: "Local OSM footprints (6,037 polygons · PMTiles fallback)",
		},
	};
	if (options.engine !== "maplibre") {
		return geojsonFallback;
	}
	const rawUrl =
		options.pmtilesUrl ??
		(typeof process !== "undefined"
			? process.env.NEXT_PUBLIC_HUE_PMTILES_URL
			: undefined);
	const normalized = normalizePmtilesUrl(rawUrl);
	const archiveUrl =
		normalized ??
		(options.localPmtilesAvailable ? hueLocalBuildingsPmtilesPath : null);
	if (!archiveUrl) {
		return geojsonFallback;
	}
	return {
		kind: "pmtiles",
		url: `pmtiles://${archiveUrl}`,
		archiveUrl,
		sourceLayer: "buildings",
		fallbackUrl: hueLocalBuildingsAssetUrl,
		label: {
			vi: "Microsoft Buildings (PMTiles) · dự phòng OSM nội bộ",
			en: "Microsoft Buildings (PMTiles) · local OSM fallback",
		},
	};
}

export type PmtilesPolicyMapTarget = {
	getLayer?(id: string): unknown;
	setLayoutProperty(layerId: string, name: string, value: unknown): void;
	setPaintProperty(layerId: string, name: string, value: unknown): void;
};

type PmtilesPolicyRecord = {
	policy: HueDisplayPolicyResult;
	labelsOn: boolean;
	surfaceFillsVisible: boolean;
};

const pmtilesPolicyByMap = new WeakMap<object, PmtilesPolicyRecord>();

/**
 * Applies the active Hue display policy to PMTiles building layers and
 * house-number labels, remembering it per map so late-loading PMTiles layers
 * never pop back visible over VIETMAP and cleanly restore on Local/WeMap.
 */
export function applyPmtilesDisplayPolicy(
	map: PmtilesPolicyMapTarget,
	policy: HueDisplayPolicyResult,
	options: { labelsOn?: boolean; surfaceFillsVisible?: boolean } = {},
): void {
	const labelsOn = options.labelsOn ?? true;
	const surfaceFillsVisible = policy.policyActive
		? false
		: (options.surfaceFillsVisible ?? policy.activeBasemap === "local");
	pmtilesPolicyByMap.set(map, { policy, labelsOn, surfaceFillsVisible });

	const hasLayer = (id: string) =>
		typeof map.getLayer === "function" ? Boolean(map.getLayer(id)) : true;
	const setVis = (id: string, visible: boolean) => {
		if (hasLayer(id)) {
			map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
		}
	};
	const setPaint = (id: string, prop: string, value: unknown) => {
		if (hasLayer(id)) map.setPaintProperty(id, prop, value);
	};

	const mode = policy.effectiveStyle;
	const paint = hueLocalContextPaint(mode);

	if (hasLayer(hueDetailLayerIds.pmtilesBuildingFill)) {
		setVis(hueDetailLayerIds.pmtilesBuildingFill, surfaceFillsVisible);
		setPaint(
			hueDetailLayerIds.pmtilesBuildingFill,
			"fill-color",
			paint.building,
		);
		setPaint(
			hueDetailLayerIds.pmtilesBuildingFill,
			"fill-outline-color",
			paint.buildingEdge,
		);
	}
	if (hasLayer(hueDetailLayerIds.pmtilesBuildingExtrusion)) {
		setVis(hueDetailLayerIds.pmtilesBuildingExtrusion, mode === "3d");
		setPaint(
			hueDetailLayerIds.pmtilesBuildingExtrusion,
			"fill-extrusion-color",
			[
				"interpolate",
				["linear"],
				["zoom"],
				15,
				paint.buildingEdge,
				18,
				paint.building,
			],
		);
	}
	if (hasLayer(hueDetailLayerIds.houseNumbers)) {
		if (policy.policyActive) {
			setVis(hueDetailLayerIds.houseNumbers, policy.showHouseNumbers);
			const isDark = mode === "dark";
			setPaint(
				hueDetailLayerIds.houseNumbers,
				"text-color",
				isDark ? "#e2e8f0" : "#334155",
			);
			setPaint(
				hueDetailLayerIds.houseNumbers,
				"text-halo-color",
				isDark ? "#0f172a" : "#ffffff",
			);
			setPaint(hueDetailLayerIds.houseNumbers, "text-halo-width", 1.2);
		} else {
			setVis(
				hueDetailLayerIds.houseNumbers,
				policy.effectiveVisible.roads && labelsOn,
			);
			const housePaint = hueHouseNumberPaint(mode);
			setPaint(
				hueDetailLayerIds.houseNumbers,
				"text-color",
				housePaint["text-color"],
			);
			setPaint(
				hueDetailLayerIds.houseNumbers,
				"text-halo-color",
				housePaint["text-halo-color"],
			);
			setPaint(hueDetailLayerIds.houseNumbers, "text-halo-width", 1.6);
		}
	}
}

/**
 * MapLibre layer specs for the optional Microsoft Buildings PMTiles archive:
 * flat footprints from z15 and 3D extrusions (only when height/levels exist) in 3D mode.
 */
export function huePmtilesBuildingLayers(
	mode: HueMapMode,
	sourceLayer = "buildings",
	options: {
		displayPolicy?: HueDisplayPolicyResult | null;
		surfaceFillsVisible?: boolean;
	} = {},
): Record<string, unknown>[] {
	const policy = options.displayPolicy ?? null;
	const effectiveMode = policy ? policy.effectiveStyle : mode;
	const paint = hueLocalContextPaint(effectiveMode);
	const fillHidden =
		options.surfaceFillsVisible === false || policy?.policyActive === true;
	return [
		{
			id: hueDetailLayerIds.pmtilesBuildingFill,
			type: "fill",
			source: huePmtilesSourceId,
			"source-layer": sourceLayer,
			minzoom: 15,
			...(fillHidden ? { layout: { visibility: "none" } } : {}),
			paint: {
				"fill-color": paint.building,
				"fill-outline-color": paint.buildingEdge,
				"fill-opacity": [
					"interpolate",
					["linear"],
					["zoom"],
					15,
					0.45,
					17,
					0.85,
				],
			},
		},
		{
			id: hueDetailLayerIds.pmtilesBuildingExtrusion,
			type: "fill-extrusion",
			source: huePmtilesSourceId,
			"source-layer": sourceLayer,
			minzoom: 15,
			filter: [
				"any",
				[">", ["to-number", ["coalesce", ["get", "height"], 0]], 0],
				[">", ["to-number", ["coalesce", ["get", "levels"], 0]], 0],
			],
			layout: { visibility: effectiveMode === "3d" ? "visible" : "none" },
			paint: {
				"fill-extrusion-color": [
					"interpolate",
					["linear"],
					["zoom"],
					15,
					paint.buildingEdge,
					18,
					paint.building,
				],
				"fill-extrusion-height": [
					"case",
					[">", ["to-number", ["coalesce", ["get", "height"], 0]], 0],
					["to-number", ["get", "height"]],
					["*", ["to-number", ["coalesce", ["get", "levels"], 0]], 3.2],
				],
				"fill-extrusion-base": 0,
				"fill-extrusion-opacity": 0.85,
			},
		},
	];
}

/**
 * Installs (once) or repaints the optional PMTiles building source & layers on
 * MapLibre. Returns `true` while PMTiles is mounted, `false` when using local
 * OSM GeoJSON fallback.
 */
export function installPmtilesBuildings(
	map: WemapMap,
	engine: MapEngine,
	mode: HueMapMode,
	options: {
		pmtilesUrl?: string;
		localPmtilesAvailable?: boolean;
		displayPolicy?: HueDisplayPolicyResult | null;
		labelsOn?: boolean;
		surfaceFillsVisible?: boolean;
	} = {},
): boolean {
	const config = resolveHueBuildingsConfig({
		engine,
		pmtilesUrl: options.pmtilesUrl,
		localPmtilesAvailable: options.localPmtilesAvailable,
	});
	if (config.kind !== "pmtiles") return false;

	const recorded = pmtilesPolicyByMap.get(map);
	const activePolicy =
		options.displayPolicy !== undefined
			? options.displayPolicy
			: (recorded?.policy ?? null);
	const effectiveLabelsOn = options.labelsOn ?? recorded?.labelsOn ?? true;
	const effectiveSurfaceFills =
		options.surfaceFillsVisible ?? recorded?.surfaceFillsVisible;

	if (!map.getSource(huePmtilesSourceId)) {
		map.addSource(
			huePmtilesSourceId as never,
			{
				type: "vector",
				url: config.url,
			} as never,
		);
	}
	const anchor =
		["hue-roads-casing", "hue-roads-thoroughfare", "hue-roads-street"].find(
			(id) => map.getLayer(id),
		) ?? undefined;
	for (const spec of huePmtilesBuildingLayers(mode, config.sourceLayer, {
		displayPolicy: activePolicy,
		surfaceFillsVisible: effectiveSurfaceFills,
	})) {
		const id = spec.id as string;
		if (!map.getLayer(id)) {
			map.addLayer(spec as never, anchor as never);
		}
	}
	if (activePolicy) {
		applyPmtilesDisplayPolicy(
			map as unknown as PmtilesPolicyMapTarget,
			activePolicy,
			{
				labelsOn: effectiveLabelsOn,
				surfaceFillsVisible: effectiveSurfaceFills,
			},
		);
		return true;
	}
	const paint = hueLocalContextPaint(mode);
	if (map.getLayer(hueDetailLayerIds.pmtilesBuildingFill)) {
		map.setPaintProperty(
			hueDetailLayerIds.pmtilesBuildingFill,
			"fill-color",
			paint.building,
		);
		map.setPaintProperty(
			hueDetailLayerIds.pmtilesBuildingFill,
			"fill-outline-color",
			paint.buildingEdge,
		);
	}
	if (map.getLayer(hueDetailLayerIds.pmtilesBuildingExtrusion)) {
		map.setPaintProperty(
			hueDetailLayerIds.pmtilesBuildingExtrusion,
			"fill-extrusion-color",
			[
				"interpolate",
				["linear"],
				["zoom"],
				15,
				paint.buildingEdge,
				18,
				paint.building,
			] as never,
		);
		map.setLayoutProperty(
			hueDetailLayerIds.pmtilesBuildingExtrusion,
			"visibility",
			mode === "3d" ? "visible" : "none",
		);
	}
	return true;
}

/** Cleanly removes PMTiles layers & source on load error so OSM GeoJSON stays active. */
export function removePmtilesBuildings(map: WemapMap): void {
	for (const id of [
		hueDetailLayerIds.pmtilesBuildingExtrusion,
		hueDetailLayerIds.pmtilesBuildingFill,
	]) {
		if (map.getLayer(id)) map.removeLayer(id);
	}
	if (map.getSource(huePmtilesSourceId)) map.removeSource(huePmtilesSourceId);
}

/**
 * Extracts a genuine leading house number (e.g. `02`, `15/3`, `5/604`, `42A`,
 * `12-14`, `Số 4`) from a real Huế `address` string. Returns `null` whenever
 * the address has no real leading house number (e.g. street-only, hamlet, ward,
 * river, or year). Never fabricates a number.
 */
export function extractHouseNumber(address: unknown): string | null {
	if (typeof address !== "string") return null;
	const trimmed = address.trim();
	if (!trimmed) return null;
	const normalized = trimmed.replace(/^s[ốo]\s+/i, "");
	const match = normalized.match(
		/^(\d{1,4}[A-Za-z]?(?:[/-]\d{1,4}[A-Za-z]?){0,2})(?=[\s,]+[^\d,\s]|[\s,]+Đường\s+số)/i,
	);
	if (!match) return null;
	const candidate = match[1];
	if (
		/^\d{4}$/.test(candidate) &&
		Number(candidate) >= 1900 &&
		Number(candidate) <= 2100
	) {
		return null;
	}
	return candidate;
}

/**
 * Builds a Point FeatureCollection of real house numbers extracted from the
 * existing `address` property of `pois.geojson` and published `companies.geojson`.
 * Deduplicates identical `(houseNumber, lon, lat)` pairs to avoid label clutter.
 */
export function extractHouseNumberFeatureCollection(
	pois?: FeatureCollection,
	companies?: FeatureCollection,
): FeatureCollection<Point> {
	const features: Feature<Point>[] = [];
	const seen = new Set<string>();

	const collect = (
		collection: FeatureCollection | undefined,
		dataset: "pois" | "companies",
	) => {
		for (const feature of collection?.features ?? []) {
			if (feature.geometry?.type !== "Point") continue;
			const props = (feature.properties ?? {}) as Record<string, unknown>;
			if (dataset === "companies" && props.sample === false) continue;
			const houseNumber = extractHouseNumber(props.address);
			if (!houseNumber) continue;
			const [lon, lat] = feature.geometry.coordinates;
			if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
			const key = `${houseNumber}|${lon.toFixed(6)},${lat.toFixed(6)}`;
			if (seen.has(key)) continue;
			seen.add(key);
			features.push({
				type: "Feature",
				geometry: { type: "Point", coordinates: [lon, lat] },
				properties: {
					houseNumber,
					address: String(props.address).trim(),
					sourceDataset: dataset,
				},
			});
		}
	};

	collect(pois, "pois");
	collect(companies, "companies");
	return { type: "FeatureCollection", features };
}

/** Paint colours for zoom >= 16 house-number detail labels per map mode. */
export function hueHouseNumberPaint(mode: HueMapMode): {
	"text-color": string;
	"text-halo-color": string;
} {
	if (mode === "dark") {
		return { "text-color": "#cbd5e1", "text-halo-color": "#0f172a" };
	}
	if (mode === "minimal") {
		return { "text-color": "#5f635c", "text-halo-color": "#fbfbf9" };
	}
	return { "text-color": "#3d4c5c", "text-halo-color": "#ffffff" };
}

/** Subtle z16+ symbol layer showing real extracted house numbers alongside streets. */
export function hueHouseNumberLayerSpec(
	mode: HueMapMode,
	visible = true,
	displayPolicy?: HueDisplayPolicyResult | null,
): Record<string, unknown> {
	const activePolicy =
		displayPolicy?.policyActive === true ? displayPolicy : null;
	const effectiveMode = activePolicy ? activePolicy.effectiveStyle : mode;
	const isVisible = activePolicy ? activePolicy.showHouseNumbers : visible;
	const paint = activePolicy
		? effectiveMode === "dark"
			? { "text-color": "#e2e8f0", "text-halo-color": "#0f172a" }
			: { "text-color": "#334155", "text-halo-color": "#ffffff" }
		: hueHouseNumberPaint(effectiveMode);
	return {
		id: hueDetailLayerIds.houseNumbers,
		type: "symbol",
		source: hueHouseNumberSourceId,
		minzoom: hueHouseNumberMinZoom,
		layout: {
			visibility: isVisible ? "visible" : "none",
			"text-field": ["get", "houseNumber"],
			"text-font": ["Arial"],
			"text-size": ["interpolate", ["linear"], ["zoom"], 16, 10, 18, 12],
			"text-allow-overlap": false,
			"text-ignore-placement": false,
			"text-padding": 6,
			"symbol-sort-key": 9,
		},
		paint: {
			"text-color": paint["text-color"],
			"text-halo-color": paint["text-halo-color"],
			"text-halo-width": activePolicy ? 1.2 : 1.6,
		},
	};
}
