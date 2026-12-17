import type { HueMapMode } from "./hue-basemap";
import type { WemapMap } from "./wemap-map";
export type Dataset = "city" | "wards" | "roads" | "pois" | "companies";
export type Layer = Dataset | "population";
export type Data = Partial<Record<Dataset, GeoJSON.FeatureCollection>> & {
	/**
	 * Content digest of the five published files, as served with the page. It
	 * names the bytes these layers hold, so derived work can be reused only
	 * while it still describes them.
	 */
	version?: string;
};
export type Selection = { dataset: Dataset; feature: GeoJSON.Feature };
/** The server sends only a flag; all street tiles stay behind its proxy. */
export type Basemap = "local" | "wemap";
/**
 * Which library draws the canvas. `maplibre` is the installed MapLibre GL, used
 * for the general map's built-in basemap and for the engine it falls back to
 * when WeMap cannot draw; `wemap` is the genuine WeMap SDK, kept for the study
 * tabs and for the proxied basemap tile. A renderer of one kind is always torn
 * down before the other one mounts.
 */
export type MapEngine = "maplibre" | "wemap";
/**
 * How point data is drawn: one dot per point, the SDK's counted clusters, or
 * nothing at all so the parent can paint a heat layer over the same source.
 */
export type PointMode = "points" | "clusters" | "heat";

export type MapProps = {
	onlineBasemap?: boolean;
	heritageTheme?: boolean;
	study?: boolean;
	/**
	 * The opt-in Google Maps basemap. Present only on the two routes that offer
	 * it, and only when the server holds a key; the reader still has to tick the
	 * consent box before a single Google request leaves the page.
	 */
	googleMaps?: { available: boolean; apiKey: string };
	/**
	 * The general map page. It opens on the real WeMap SDK when the server has a
	 * token, draws its built-in basemap with MapLibre GL once the toggle asks for
	 * it, and falls back to MapLibre instead of an error when WeMap cannot draw.
	 * Omitting this keeps the whole map on the SDK (every study tab).
	 */
	hybrid?: boolean;
	data: Data;
	visible: Record<Layer, boolean>;
	selection: Selection | null;
	touring?: boolean;
	onSelect: (selection: Selection | null) => void;
	/** Population fill opacity, 0–1. The map keeps its own default when omitted. */
	opacity?: number;
	/** Ward codes or ids outlined together, beside the single selection. */
	selectedCodes?: string[];
	/** Point rendering mode; defaults to one dot per point. */
	pointMode?: PointMode;
	hiddenCategories?: readonly string[];
	/**
	 * The live SDK map once it is drawn, and null when it is torn down. Map tools
	 * live outside this component, so they take the instance from here. The
	 * second argument names the library that drew it: a marker or a popup has to
	 * come from the same one as the canvas it is added to.
	 */
	onMapReady?: (map: WemapMap | null, engine?: MapEngine) => void;
	/**
	 * Basemap mode (§2.3). Omit it to keep the mode inside the map, which starts on
	 * the bright WeMap basemap; pass it to let a parent (a tour, a shared link)
	 * own the mode.
	 */
	mapMode?: HueMapMode;
	/** Every mode change, controlled or not, so a parent can store it. */
	onMapModeChange?: (mode: HueMapMode) => void;
};

export const bands = [
	{ min: 0, color: "#e1f3e8" },
	{ min: 20000, color: "#95d5bd" },
	{ min: 35000, color: "#3aa994" },
	{ min: 50000, color: "#11615e" },
] as const;

export const colors = {
	city: "#142d43",
	wards: "#526478",
	roads: "#a36126",
	alley: "#c22e62",
	pois: "#175fc1",
	companies: "#862bab",
	establishments: "#5546ac",
} as const;
