"use client";

import type GeoJSON from "geojson";
import type OlFeature from "ol/Feature";
import type OlGeometry from "ol/geom/Geometry";
import type OlVectorSource from "ol/source/Vector";
import {
	memo,
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { formatDdHemisphere, nudgeCoordinates, toUtm48N } from "../coordinates";
import { HueBasemapAttribution } from "../HueBasemapAttribution";
import { radiusCircle } from "../map-tools";
import type { Data, Layer, PointMode } from "../model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	namedMapPoints,
	pointProperties,
} from "../points";
import { pointInPolygon } from "../survey";

/* ---------------------------------------------------------------- constants */

export type OpenLayersBasemap = "satellite" | "osm" | "local";
export type OpenLayersBasemapStatus = "ok" | "fallback";
export type MeasureMode = "none" | "distance" | "area";
export type MapInteractionMode =
	| "pan"
	| "pin"
	| "measure-distance"
	| "measure-area";
export type SiteLabel = "A" | "B" | "C";

export type OtherSiteCenter = {
	label: SiteLabel;
	lat: number;
	lon: number;
	name?: string;
};

export const ESRI_WORLD_IMAGERY_URL =
	"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
export const OSM_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const UTM_48N_CODE = "EPSG:32648";
export const UTM_48N_PROJ4 =
	"+proj=utm +zone=48 +datum=WGS84 +units=m +no_defs";
export const TILE_ERROR_FALLBACK_THRESHOLD = 3;
export const CLUSTER_ZOOM_THRESHOLD = 15.5;
export const MEASURE_END_CLICK_GUARD_MS = 400;

const DEFAULT_CENTER: Coordinates = { lon: 107.5847, lat: 16.4637 };
const DEFAULT_ZOOM = 15;

/** Distinct, colorblind-safe palette paired with A/B/C letter badges. */
export const SITE_MARKER_STYLES: Record<
	SiteLabel,
	{
		fill: string;
		stroke: string;
		haloFill: string;
		ringStroke: string;
		ringFill: string;
		satelliteRingStroke: string;
		satelliteRingFill: string;
	}
> = {
	A: {
		fill: "#1d4ed8",
		stroke: "#ffffff",
		haloFill: "rgba(29, 78, 216, 0.16)",
		ringStroke: "#1d4ed8",
		ringFill: "rgba(29, 78, 216, 0.14)",
		satelliteRingStroke: "#38bdf8",
		satelliteRingFill: "rgba(56, 189, 248, 0.18)",
	},
	B: {
		fill: "#b45309",
		stroke: "#ffffff",
		haloFill: "rgba(180, 83, 9, 0.16)",
		ringStroke: "#b45309",
		ringFill: "rgba(217, 119, 6, 0.14)",
		satelliteRingStroke: "#fbbf24",
		satelliteRingFill: "rgba(251, 191, 36, 0.18)",
	},
	C: {
		fill: "#0f766e",
		stroke: "#ffffff",
		haloFill: "rgba(15, 118, 110, 0.16)",
		ringStroke: "#0f766e",
		ringFill: "rgba(13, 148, 136, 0.15)",
		satelliteRingStroke: "#2dd4bf",
		satelliteRingFill: "rgba(45, 212, 191, 0.18)",
	},
};

/**
 * Shared camera handle implemented by both the OpenLayers engine and the
 * MapLibre/WeMap adapter so Compare's dual-pane pan/zoom link works seamlessly
 * across any engine combination.
 */
export type ComparePaneCamera = {
	getCenter: () => { lng: number; lat: number };
	getZoom: () => number;
	jumpTo: (options: { center?: [number, number]; zoom?: number }) => void;
	onMove: (listener: () => void) => () => void;
	onMoveEnd: (listener: () => void) => () => void;
};

export type Utm48NCoordinate = {
	easting: number;
	northing: number;
	formatted: string;
};

type ClusterPopoverItem = {
	id: string;
	name: string;
	kind: string;
	layerKind: "poi" | "company";
};

type ClusterPopoverState = {
	total: number;
	items: ClusterPopoverItem[];
	centerLonLat: [number, number];
};

/* ------------------------------------------------------------- pure helpers */

const numberFormatter = (locale: "vi" | "en", maximumFractionDigits: number) =>
	new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
		maximumFractionDigits,
	});

/** Formats a geodesic distance in metres (< 1 km) or kilometres (>= 1 km). */
export function formatMeasureDistance(
	meters: number,
	locale: "vi" | "en",
): string {
	if (!Number.isFinite(meters) || meters < 0) return "—";
	if (meters < 1000) {
		const digits = meters > 0 && meters < 10 ? 1 : 0;
		return `${numberFormatter(locale, digits).format(meters)} m`;
	}
	return `${numberFormatter(locale, 2).format(meters / 1000)} km`;
}

/** Formats a geodesic area in m² (< 1 ha), ha (< 1 km²), or km² (>= 1 km²). */
export function formatMeasureArea(
	sqMeters: number,
	locale: "vi" | "en",
): string {
	if (!Number.isFinite(sqMeters) || sqMeters < 0) return "—";
	if (sqMeters < 10_000) {
		return `${numberFormatter(locale, 0).format(sqMeters)} m²`;
	}
	if (sqMeters < 1_000_000) {
		return `${numberFormatter(locale, 2).format(sqMeters / 10_000)} ha`;
	}
	return `${numberFormatter(locale, 2).format(sqMeters / 1_000_000)} km²`;
}

/**
 * Projects a WGS84 `(lon, lat)` point to UTM Zone 48N (`EPSG:32648`), reusing
 * `toUtm48N` from `coordinates.ts` so OpenLayers and coordinate readouts match
 * identically with zero projection drift.
 */
export function projectToUtm48N(
	lon: number,
	lat: number,
): Utm48NCoordinate | null {
	const utm = toUtm48N(lon, lat);
	if (!utm) return null;
	return {
		easting: utm.easting,
		northing: utm.northing,
		formatted: `48N ${utm.easting.toFixed(1)}E ${utm.northing.toFixed(1)}N`,
	};
}

/** Deterministic fallback transition when raster tiles fail or go offline. */
export function nextBasemapOnTileError(
	current: OpenLayersBasemap,
): "osm" | "local" {
	if (current === "satellite") return "osm";
	return "local";
}

/**
 * Nudges a WGS84 point by exact ellipsoidal metre offsets along East (`dxMeters`)
 * and North (`dyMeters`), reusing `nudgeCoordinates` from `coordinates.ts`.
 */
export function nudgeByMeters(
	point: Coordinates,
	dxMeters: number,
	dyMeters: number,
): Coordinates {
	const [lon, lat] = nudgeCoordinates(point.lon, point.lat, dyMeters, dxMeters);
	return { lon, lat };
}

/** Resolves the accessible A/B/C site label for a center at `index`. */
export function resolveSiteLabel(
	siteLabel: SiteLabel | undefined,
	index: number,
	pinOffset: number,
): SiteLabel {
	if (siteLabel && index === 0) return siteLabel;
	const letters: readonly SiteLabel[] = ["A", "B", "C"];
	const resolvedIndex = Math.max(0, Math.min(2, index + pinOffset));
	return letters[resolvedIndex] ?? "A";
}

/** Returns the active OpenLayers measure draw kind for an interaction mode. */
export function measureKindForMode(mode: MapInteractionMode): MeasureMode {
	if (mode === "measure-distance") return "distance";
	if (mode === "measure-area") return "area";
	return "none";
}

/**
 * Strict mode guard for map clicks: only `pin` mode may place or move a pin on
 * click, and never while dragging or right after finishing a measurement.
 */
export function canPlacePinOnClick(
	mode: MapInteractionMode,
	isDraggingPin: boolean,
	hasHandler: boolean,
	msSinceMeasureEnd = Number.POSITIVE_INFINITY,
): boolean {
	if (mode !== "pin") return false;
	if (isDraggingPin || !hasHandler) return false;
	return msSinceMeasureEnd >= MEASURE_END_CLICK_GUARD_MS;
}

/** Strict mode guard for pin dragging: only active in `pin` mode. */
export function canDragPin(
	mode: MapInteractionMode,
	hasMovePinHandler: boolean,
): boolean {
	return mode === "pin" && hasMovePinHandler;
}

/** Pure clustering threshold check: visual-only clustering below zoom 15.5. */
export function shouldClusterAtZoom(
	zoom: number,
	pointMode: PointMode,
): boolean {
	return (
		pointMode !== "heat" &&
		Number.isFinite(zoom) &&
		zoom < CLUSTER_ZOOM_THRESHOLD
	);
}

/** Point-in-polygon check for GeoJSON Polygon or MultiPolygon including holes. */
export function pointInIsochroneGeometry(
	point: Coordinates,
	geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon,
): boolean {
	const toRing = (positions: GeoJSON.Position[]): Coordinates[] =>
		positions.map(([lon, lat]) => ({ lon, lat }));

	const polygons =
		geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;

	for (const rings of polygons) {
		const [outer, ...holes] = rings.map(toRing);
		if (outer && pointInPolygon(point, outer, holes)) {
			return true;
		}
	}
	return false;
}

/**
 * Pure display-only filter for "In-radius POIs only" toggle.
 * Never mutates source features or alters underlying scoring counts.
 */
export function filterFeaturesInActiveRegion(
	features: readonly GeoJSON.Feature[],
	options: {
		centers: readonly Coordinates[];
		radiusKm: number;
		isochroneGeometry?: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
	},
): GeoJSON.Feature[] {
	const { centers, radiusKm, isochroneGeometry } = options;
	if (isochroneGeometry) {
		return features.filter((feature) => {
			const coords = coordinatesOf(feature);
			return coords
				? pointInIsochroneGeometry(coords, isochroneGeometry)
				: false;
		});
	}
	if (centers.length === 0) return [...features];
	return features.filter((feature) => {
		const coords = coordinatesOf(feature);
		if (!coords) return false;
		return centers.some((center) => distanceKm(center, coords) <= radiusKm);
	});
}

/** Computes layer visibility flags for the "Basemap only" toggle. */
export function computeOverlayVisibility(options: {
	basemap: OpenLayersBasemap;
	basemapOnly: boolean;
	showWards: boolean;
	showCity: boolean;
	showRoads: boolean;
	hasIsochrone: boolean;
}) {
	const { basemap, basemapOnly, showWards, showCity, showRoads, hasIsochrone } =
		options;
	const keepLocalBase = basemap === "local";
	return {
		wards: basemapOnly ? keepLocalBase && showWards : showWards,
		city: basemapOnly ? keepLocalBase && showCity : showCity,
		roads: basemapOnly ? false : showRoads,
		radius: !basemapOnly,
		isochrone: basemapOnly ? false : hasIsochrone,
		points: !basemapOnly,
		measure: !basemapOnly,
		pins: !basemapOnly,
		otherPins: !basemapOnly,
	};
}

/* ----------------------------------------------------- dynamic OL loader */

async function importOpenLayersBundle() {
	const [
		olMapMod,
		olViewMod,
		tileLayerMod,
		vectorLayerMod,
		xyzSourceMod,
		vectorSourceMod,
		clusterSourceMod,
		scaleLineMod,
		geoJsonMod,
		drawMod,
		modifyMod,
		translateMod,
		sphereMod,
		projMod,
		proj4BridgeMod,
		featureMod,
		pointMod,
		polygonMod,
		circleGeomMod,
		styleMod,
		fillMod,
		strokeMod,
		circleStyleMod,
		textMod,
		proj4Mod,
	] = await Promise.all([
		import("ol/Map"),
		import("ol/View"),
		import("ol/layer/Tile"),
		import("ol/layer/Vector"),
		import("ol/source/XYZ"),
		import("ol/source/Vector"),
		import("ol/source/Cluster"),
		import("ol/control/ScaleLine"),
		import("ol/format/GeoJSON"),
		import("ol/interaction/Draw"),
		import("ol/interaction/Modify"),
		import("ol/interaction/Translate"),
		import("ol/sphere"),
		import("ol/proj"),
		import("ol/proj/proj4"),
		import("ol/Feature"),
		import("ol/geom/Point"),
		import("ol/geom/Polygon"),
		import("ol/geom/Circle"),
		import("ol/style/Style"),
		import("ol/style/Fill"),
		import("ol/style/Stroke"),
		import("ol/style/Circle"),
		import("ol/style/Text"),
		import("proj4"),
		// @ts-expect-error -- OpenLayers CSS side-effect import has no type declarations
		import("ol/ol.css"),
	]);

	const proj4Fn = proj4Mod.default;
	proj4Fn.defs(UTM_48N_CODE, UTM_48N_PROJ4);
	proj4BridgeMod.register(proj4Fn);

	return {
		OlMap: olMapMod.default,
		View: olViewMod.default,
		TileLayer: tileLayerMod.default,
		VectorLayer: vectorLayerMod.default,
		XYZ: xyzSourceMod.default,
		VectorSource: vectorSourceMod.default,
		Cluster: clusterSourceMod.default,
		ScaleLine: scaleLineMod.default,
		GeoJSONFormat: geoJsonMod.default,
		Draw: drawMod.default,
		Modify: modifyMod.default,
		Translate: translateMod.default,
		getArea: sphereMod.getArea,
		getLength: sphereMod.getLength,
		fromLonLat: projMod.fromLonLat,
		toLonLat: projMod.toLonLat,
		Feature: featureMod.default,
		Point: pointMod.default,
		Polygon: polygonMod.default,
		CircleGeom: circleGeomMod.default,
		Style: styleMod.default,
		Fill: fillMod.default,
		Stroke: strokeMod.default,
		CircleStyle: circleStyleMod.default,
		TextStyle: textMod.default,
	};
}

type OpenLayersBundle = Awaited<ReturnType<typeof importOpenLayersBundle>>;

let bundlePromise: Promise<OpenLayersBundle> | null = null;
function loadOpenLayers(): Promise<OpenLayersBundle> {
	if (!bundlePromise) {
		bundlePromise = importOpenLayersBundle().catch((error: unknown) => {
			bundlePromise = null;
			throw error;
		});
	}
	return bundlePromise;
}

/* ------------------------------------------------------------------- copy */

const copy = {
	vi: {
		basemapGroup: "Nền bản đồ OpenLayers",
		satellite: "Vệ tinh",
		osm: "OSM",
		local: "Nội bộ",
		modeGroup: "Chế độ thao tác bản đồ",
		modePan: "Di chuyển",
		modePin: "Đặt/Kéo ghim",
		measureDistance: "Đo khoảng cách",
		measureArea: "Đo diện tích",
		clearMeasure: "Xóa đo",
		readabilityGroup: "Tùy chọn hiển thị bản đồ",
		basemapOnly: "Chỉ nền gốc",
		inRadiusOnly: "Chỉ POI trong vùng",
		crosshair: "Dấu tâm",
		fullscreenEnter: "Toàn màn hình",
		fullscreenExit: "Thu gọn",
		retry: "Thử lại",
		switchOsm: "Chuyển OSM",
		switchLocal: "Chuyển nội bộ",
		fallbackSatelliteToOsm: "Nền vệ tinh tạm gián đoạn — đã chuyển sang OSM.",
		fallbackOsmToLocal:
			"Nền ô lưới trực tuyến không tải được — đang hiển thị lớp vector nội bộ.",
		fallbackOffline: "Đang ngoại tuyến — đang hiển thị lớp vector nội bộ Huế.",
		sketchHint: "Nhấp đôi để kết thúc · Esc để hủy",
		distanceLabel: "Khoảng cách",
		areaLabel: "Diện tích",
		hudPin: "Ghim",
		hudCursor: "Con trỏ",
		hudViewCenter: "Tâm nhìn",
		clusterTitle: (count: number) => `Cụm ${count} điểm POI`,
		clusterZoomIn: "Phóng to cụm",
		clusterClose: "Đóng",
		clusterMore: (remaining: number) => `… và ${remaining} điểm khác`,
		clusterUnnamed: "Điểm không tên",
		loading: "Đang tải OpenLayers…",
	},
	en: {
		basemapGroup: "OpenLayers basemap",
		satellite: "Satellite",
		osm: "OSM",
		local: "Local",
		modeGroup: "Map interaction mode",
		modePan: "Pan",
		modePin: "Place/Drag pin",
		measureDistance: "Measure distance",
		measureArea: "Measure area",
		clearMeasure: "Clear",
		readabilityGroup: "Map readability controls",
		basemapOnly: "Basemap only",
		inRadiusOnly: "In-radius POIs only",
		crosshair: "Crosshair",
		fullscreenEnter: "Fullscreen",
		fullscreenExit: "Exit fullscreen",
		retry: "Retry",
		switchOsm: "Switch to OSM",
		switchLocal: "Switch to local",
		fallbackSatelliteToOsm: "Satellite tiles unavailable — switched to OSM.",
		fallbackOsmToLocal:
			"Online tiles unavailable — showing local Huế vector layers.",
		fallbackOffline: "Offline — showing local Huế vector layers.",
		sketchHint: "Double-click to finish · Esc to cancel",
		distanceLabel: "Distance",
		areaLabel: "Area",
		hudPin: "Pin",
		hudCursor: "Cursor",
		hudViewCenter: "View center",
		clusterTitle: (count: number) => `Cluster of ${count} POIs`,
		clusterZoomIn: "Zoom to expand",
		clusterClose: "Close",
		clusterMore: (remaining: number) => `… and ${remaining} more`,
		clusterUnnamed: "Unnamed point",
		loading: "Loading OpenLayers…",
	},
} as const;

/* --------------------------------------------------------------- component */

type FallbackReason = "satellite" | "osm" | "offline" | null;

type MeasurementReading = {
	kind: "distance" | "area";
	value: number;
	sketching: boolean;
};

export type PaneMeasurement = {
	feature: OlFeature<OlGeometry>;
	reading: MeasurementReading;
};
export type OpenLayersCompareMapProps = {
	measurementRef?: { current: PaneMeasurement | null };
	locale: "vi" | "en";
	data: Data;
	visible?: Partial<Record<Layer, boolean>>;
	centers?: Coordinates[];
	radiusKm?: number;
	focus?: Coordinates;
	zoom?: number;
	pointMode?: PointMode;
	pinOffset?: number;
	label?: string;
	onCameraReady?: (camera: ComparePaneCamera | null) => void;
	onMovePin?: (index: number, point: Coordinates) => void;
	onPick?: (point: Coordinates) => void;
	/** Optional walking isochrone Polygon/MultiPolygon (with holes) rendered instead of a radius circle. */
	isochroneGeometry?: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
	/** Explicit site letter badge (A/B/C) with distinct accessible color. */
	siteLabel?: SiteLabel;
	/** Secondary site markers for shared/paired panes, distinguished by letter and color. */
	otherCenters?: OtherSiteCenter[];
	/** Fires when the user switches between pan, pin, distance, or area mode. */
	onActiveModeChange?: (mode: MapInteractionMode) => void;
	/** Preserves the pane's native OpenLayers sub-basemap across engine switches. */
	initialBasemap?: OpenLayersBasemap;
	onBasemapChange?: (basemap: OpenLayersBasemap) => void;
};

type MapRuntime = {
	ol: OpenLayersBundle;
	map: InstanceType<OpenLayersBundle["OlMap"]>;
	view: InstanceType<OpenLayersBundle["View"]>;
	satelliteLayer: InstanceType<OpenLayersBundle["TileLayer"]>;
	osmLayer: InstanceType<OpenLayersBundle["TileLayer"]>;
	satelliteSource: InstanceType<OpenLayersBundle["XYZ"]>;
	osmSource: InstanceType<OpenLayersBundle["XYZ"]>;
	wardsLayer: InstanceType<OpenLayersBundle["VectorLayer"]>;
	wardsSource: InstanceType<OpenLayersBundle["VectorSource"]>;
	cityLayer: InstanceType<OpenLayersBundle["VectorLayer"]>;
	citySource: InstanceType<OpenLayersBundle["VectorSource"]>;
	roadsLayer: InstanceType<OpenLayersBundle["VectorLayer"]>;
	roadsSource: InstanceType<OpenLayersBundle["VectorSource"]>;
	radiusLayer: InstanceType<OpenLayersBundle["VectorLayer"]>;
	radiusSource: InstanceType<OpenLayersBundle["VectorSource"]>;
	isochroneLayer: InstanceType<OpenLayersBundle["VectorLayer"]>;
	isochroneSource: InstanceType<OpenLayersBundle["VectorSource"]>;
	pointsLayer: InstanceType<OpenLayersBundle["VectorLayer"]>;
	rawPointsSource: InstanceType<OpenLayersBundle["VectorSource"]>;
	clusterSource: InstanceType<OpenLayersBundle["Cluster"]>;
	measureLayer: InstanceType<OpenLayersBundle["VectorLayer"]>;
	measureSource: OlVectorSource<OlFeature<OlGeometry>>;
	otherPinsLayer: InstanceType<OpenLayersBundle["VectorLayer"]>;
	otherPinsSource: OlVectorSource<OlFeature<OlGeometry>>;
	pinLayer: InstanceType<OpenLayersBundle["VectorLayer"]>;
	pinSource: OlVectorSource<OlFeature<OlGeometry>>;
	translate: InstanceType<OpenLayersBundle["Translate"]>;
	modify: InstanceType<OpenLayersBundle["Modify"]>;
	draw: InstanceType<OpenLayersBundle["Draw"]> | null;
	loadedRoadsRef: GeoJSON.FeatureCollection | null;
	clusteredActive: boolean;
	cleanup: () => void;
};

const emptyCenters: Coordinates[] = [];
const emptyOtherCenters: OtherSiteCenter[] = [];

export const OpenLayersCompareMap = memo(function OpenLayersCompareMap({
	locale,
	data,
	visible,
	centers = emptyCenters,
	radiusKm = 0.5,
	focus,
	zoom = DEFAULT_ZOOM,
	pointMode = "points",
	pinOffset = 0,
	label,
	onCameraReady,
	onMovePin,
	onPick,
	isochroneGeometry = null,
	siteLabel,
	otherCenters = emptyOtherCenters,
	onActiveModeChange,
	measurementRef,
	initialBasemap = "satellite",
	onBasemapChange,
}: OpenLayersCompareMapProps) {
	const text = copy[locale];
	const toolsId = useId();
	const rootRef = useRef<HTMLDivElement | null>(null);
	const targetRef = useRef<HTMLDivElement | null>(null);
	const scaleTargetRef = useRef<HTMLDivElement | null>(null);
	const runtimeRef = useRef<MapRuntime | null>(null);

	const [ready, setReady] = useState(false);
	const [basemap, setBasemap] = useState<OpenLayersBasemap>(initialBasemap);
	const [basemapStatus, setBasemapStatus] =
		useState<OpenLayersBasemapStatus>("ok");
	const [fallbackReason, setFallbackReason] = useState<FallbackReason>(null);
	const [activeMode, setActiveMode] = useState<MapInteractionMode>("pan");
	const [measurement, setMeasurement] = useState<MeasurementReading | null>(
		measurementRef?.current?.reading ?? null,
	);
	const [pointerCoords, setPointerCoords] = useState<Coordinates | null>(null);
	const [viewCenter, setViewCenter] = useState<Coordinates>(
		() => focus ?? centers[0] ?? DEFAULT_CENTER,
	);
	const [showCrosshair, setShowCrosshair] = useState(true);
	const [basemapOnly, setBasemapOnly] = useState(false);
	const [inRadiusOnly, setInRadiusOnly] = useState(false);
	const [isFullscreen, setIsFullscreen] = useState(false);
	const [cssFullscreen, setCssFullscreen] = useState(false);
	const [clusterPopover, setClusterPopover] =
		useState<ClusterPopoverState | null>(null);

	const measureMode = measureKindForMode(activeMode);
	const primaryLabel = resolveSiteLabel(siteLabel, 0, pinOffset);

	const basemapRef = useRef<OpenLayersBasemap>(basemap);
	basemapRef.current = basemap;
	const activeModeRef = useRef<MapInteractionMode>(activeMode);
	activeModeRef.current = activeMode;
	const pointModeRef = useRef<PointMode>(pointMode);
	pointModeRef.current = pointMode;
	const isochroneRef = useRef<GeoJSON.Polygon | GeoJSON.MultiPolygon | null>(
		isochroneGeometry,
	);
	isochroneRef.current = isochroneGeometry;
	const tileErrorCountsRef = useRef<{ satellite: number; osm: number }>({
		satellite: 0,
		osm: 0,
	});
	const draggingPinRef = useRef(false);
	const recentMeasureEndAtRef = useRef(0);
	const handlersRef = useRef({
		onCameraReady,
		onMovePin,
		onPick,
		onActiveModeChange,
		onBasemapChange,
	});
	handlersRef.current = {
		onCameraReady,
		onMovePin,
		onPick,
		onActiveModeChange,
		onBasemapChange,
	};

	useEffect(() => {
		handlersRef.current.onBasemapChange?.(basemap);
	}, [basemap]);
	const radiusKmRef = useRef(radiusKm);
	radiusKmRef.current = radiusKm;
	const initialViewRef = useRef({
		center: focus ?? centers[0] ?? DEFAULT_CENTER,
		zoom,
	});
	const lastFocusRef = useRef<string>("");
	const prevHasOnPickRef = useRef(Boolean(onPick));

	const updateActiveMode = useCallback((next: MapInteractionMode) => {
		setActiveMode((current) => {
			if (current === next) return current;
			handlersRef.current.onActiveModeChange?.(next);
			return next;
		});
		if (next !== "pan") {
			setClusterPopover(null);
		}
	}, []);

	// If parent explicitly toggles external picking on/off, sync pin/pan mode cleanly
	// without interrupting an active measurement.
	useEffect(() => {
		const hasPick = Boolean(onPick);
		if (
			hasPick &&
			!prevHasOnPickRef.current &&
			activeModeRef.current === "pan"
		) {
			updateActiveMode("pin");
		} else if (
			!hasPick &&
			prevHasOnPickRef.current &&
			activeModeRef.current === "pin"
		) {
			updateActiveMode("pan");
		}
		prevHasOnPickRef.current = hasPick;
	}, [onPick, updateActiveMode]);

	const pinCoords = centers[0] ?? null;
	const activeCoords = pointerCoords ?? pinCoords ?? viewCenter;
	const utmReadout = useMemo(
		() => projectToUtm48N(activeCoords.lon, activeCoords.lat),
		[activeCoords.lon, activeCoords.lat],
	);

	const layers = useMemo(
		(): Record<Layer, boolean> => ({
			city: true,
			wards: true,
			population: false,
			roads: Boolean(data.roads),
			pois: true,
			companies: true,
			...visible,
		}),
		[data.roads, visible],
	);

	const scheduleMapResize = useCallback(() => {
		const rt = runtimeRef.current;
		if (!rt) return;
		rt.map.updateSize();
		if (typeof requestAnimationFrame === "function") {
			requestAnimationFrame(() => {
				runtimeRef.current?.map.updateSize();
			});
		}
	}, []);

	const selectBasemap = useCallback(
		(next: OpenLayersBasemap) => {
			tileErrorCountsRef.current = { satellite: 0, osm: 0 };
			const rt = runtimeRef.current;
			const savedCenter = rt?.view.getCenter();
			const savedZoom = rt?.view.getZoom();

			setBasemap(next);
			setBasemapStatus("ok");
			setFallbackReason(null);

			if (!rt) return;
			if (next === "satellite") rt.satelliteSource.refresh();
			if (next === "osm") rt.osmSource.refresh();
			if (savedCenter) rt.view.setCenter(savedCenter);
			if (typeof savedZoom === "number" && Number.isFinite(savedZoom)) {
				rt.view.setZoom(savedZoom);
			}
			scheduleMapResize();
		},
		[scheduleMapResize],
	);

	const retrySatellite = useCallback(() => {
		selectBasemap("satellite");
	}, [selectBasemap]);

	const clearMeasurements = useCallback(() => {
		const rt = runtimeRef.current;
		rt?.measureSource.clear();
		if (measurementRef) measurementRef.current = null;
		recentMeasureEndAtRef.current = Date.now();
		setMeasurement(null);
		if (
			activeModeRef.current === "measure-distance" ||
			activeModeRef.current === "measure-area"
		) {
			updateActiveMode("pan");
		}
	}, [updateActiveMode, measurementRef]);

	const toggleMeasureMode = useCallback(
		(mode: "distance" | "area") => {
			const targetMode: MapInteractionMode =
				mode === "distance" ? "measure-distance" : "measure-area";
			updateActiveMode(
				activeModeRef.current === targetMode ? "pan" : targetMode,
			);
		},
		[updateActiveMode],
	);

	const toggleFullscreen = useCallback(() => {
		const root = rootRef.current;
		if (!root) return;

		if (
			typeof document !== "undefined" &&
			document.fullscreenElement === root
		) {
			void Promise.resolve(document.exitFullscreen?.())
				.catch(() => {
					setIsFullscreen(false);
					setCssFullscreen(false);
				})
				.finally(() => scheduleMapResize());
			return;
		}

		if (cssFullscreen) {
			setCssFullscreen(false);
			setIsFullscreen(false);
			scheduleMapResize();
			return;
		}

		if (typeof root.requestFullscreen === "function") {
			void Promise.resolve(root.requestFullscreen())
				.then(() => {
					setIsFullscreen(true);
					setCssFullscreen(false);
					scheduleMapResize();
				})
				.catch(() => {
					setCssFullscreen(true);
					setIsFullscreen(true);
					scheduleMapResize();
				});
			return;
		}

		setCssFullscreen(true);
		setIsFullscreen(true);
		scheduleMapResize();
	}, [cssFullscreen, scheduleMapResize]);

	const zoomToCluster = useCallback(() => {
		const rt = runtimeRef.current;
		if (!rt || !clusterPopover) return;
		const currentZoom = rt.view.getZoom() ?? DEFAULT_ZOOM;
		const nextZoom = Math.min(
			19,
			Math.max(currentZoom + 1.5, CLUSTER_ZOOM_THRESHOLD + 0.5),
		);
		rt.view.animate({
			center: rt.ol.fromLonLat(clusterPopover.centerLonLat),
			zoom: nextZoom,
			duration: 220,
		});
		setClusterPopover(null);
	}, [clusterPopover]);

	/* ------------------------------------------- fullscreen & Escape listeners */

	useEffect(() => {
		if (typeof document === "undefined") return;
		const handleFullscreenChange = () => {
			const active = document.fullscreenElement === rootRef.current;
			setIsFullscreen(active || cssFullscreen);
			if (!active && !cssFullscreen) {
				scheduleMapResize();
			} else if (active) {
				scheduleMapResize();
			}
		};
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			const rt = runtimeRef.current;
			if (
				activeModeRef.current === "measure-distance" ||
				activeModeRef.current === "measure-area"
			) {
				recentMeasureEndAtRef.current = Date.now();
				rt?.draw?.abortDrawing();
				updateActiveMode("pan");
				return;
			}
			if (clusterPopover) {
				setClusterPopover(null);
				return;
			}
			if (cssFullscreen) {
				setCssFullscreen(false);
				setIsFullscreen(false);
				scheduleMapResize();
			}
		};
		document.addEventListener("fullscreenchange", handleFullscreenChange);
		window.addEventListener("keydown", handleKeyDown);
		return () => {
			document.removeEventListener("fullscreenchange", handleFullscreenChange);
			window.removeEventListener("keydown", handleKeyDown);
		};
	}, [clusterPopover, cssFullscreen, scheduleMapResize, updateActiveMode]);

	/* -------------------------------------------------------- map bootstrap */

	useEffect(() => {
		const container = targetRef.current;
		if (!container) return;
		let disposed = false;
		let resizeObserver: ResizeObserver | null = null;
		let handleOffline: (() => void) | null = null;
		let pointerRaf: number | null = null;
		let viewRaf: number | null = null;

		void loadOpenLayers().then((ol) => {
			if (disposed || !targetRef.current) return;

			const satelliteSource = new ol.XYZ({
				url: ESRI_WORLD_IMAGERY_URL,
				maxZoom: 19,
				attributions:
					"Sources: Esri, Maxar, Earthstar Geographics, and the GIS User Community",
			});
			const osmSource = new ol.XYZ({
				url: OSM_TILE_URL,
				maxZoom: 19,
				attributions: "© OpenStreetMap contributors",
			});

			const satelliteLayer = new ol.TileLayer({
				source: satelliteSource,
				visible: basemapRef.current === "satellite",
				zIndex: 0,
			});
			const osmLayer = new ol.TileLayer({
				source: osmSource,
				visible: basemapRef.current === "osm",
				zIndex: 0,
			});

			const onSatLoadEnd = () => {
				tileErrorCountsRef.current.satellite = 0;
			};
			const onSatLoadError = () => {
				if (basemapRef.current !== "satellite") return;
				tileErrorCountsRef.current.satellite += 1;
				if (
					tileErrorCountsRef.current.satellite >= TILE_ERROR_FALLBACK_THRESHOLD
				) {
					tileErrorCountsRef.current.satellite = 0;
					const next = nextBasemapOnTileError("satellite");
					setBasemap(next);
					setBasemapStatus("fallback");
					setFallbackReason("satellite");
					map.updateSize();
				}
			};
			const onOsmLoadEnd = () => {
				tileErrorCountsRef.current.osm = 0;
			};
			const onOsmLoadError = () => {
				if (basemapRef.current !== "osm") return;
				tileErrorCountsRef.current.osm += 1;
				if (tileErrorCountsRef.current.osm >= TILE_ERROR_FALLBACK_THRESHOLD) {
					tileErrorCountsRef.current.osm = 0;
					const next = nextBasemapOnTileError("osm");
					setBasemap(next);
					setBasemapStatus("fallback");
					setFallbackReason("osm");
					map.updateSize();
				}
			};

			satelliteSource.on("tileloadend", onSatLoadEnd);
			satelliteSource.on("tileloaderror", onSatLoadError);
			osmSource.on("tileloadend", onOsmLoadEnd);
			osmSource.on("tileloaderror", onOsmLoadError);

			const wardsSource = new ol.VectorSource();
			const citySource = new ol.VectorSource();
			const wardsLayer = new ol.VectorLayer({
				source: wardsSource,
				zIndex: 1,
			});
			const cityLayer = new ol.VectorLayer({
				source: citySource,
				zIndex: 1,
				style: new ol.Style({
					stroke: new ol.Stroke({
						color: "#142d43",
						width: 2,
					}),
				}),
			});

			const roadsSource = new ol.VectorSource();
			const roadsLayer = new ol.VectorLayer({
				source: roadsSource,
				visible: false,
				zIndex: 2,
			});

			const radiusSource = new ol.VectorSource();
			const radiusLayer = new ol.VectorLayer({
				source: radiusSource,
				zIndex: 3,
			});

			const isochroneSource = new ol.VectorSource();
			const isochroneLayer = new ol.VectorLayer({
				source: isochroneSource,
				visible: false,
				zIndex: 3,
			});

			const rawPointsSource = new ol.VectorSource();
			const clusterSource = new ol.Cluster({
				distance: 38,
				minDistance: 16,
				source: rawPointsSource,
			});
			const initialClustered = shouldClusterAtZoom(
				initialViewRef.current.zoom,
				pointModeRef.current,
			);
			const pointsLayer = new ol.VectorLayer({
				source: initialClustered ? clusterSource : rawPointsSource,
				zIndex: 4,
			});

			const measureSource = new ol.VectorSource<OlFeature<OlGeometry>>();
			if (measurementRef?.current)
				measureSource.addFeature(measurementRef.current.feature.clone());
			const measureLayer = new ol.VectorLayer({
				source: measureSource,
				zIndex: 5,
				style: new ol.Style({
					fill: new ol.Fill({ color: "rgba(6, 182, 212, 0.2)" }),
					stroke: new ol.Stroke({
						color: "#f59e0b",
						width: 3,
						lineDash: [8, 6],
					}),
					image: new ol.CircleStyle({
						radius: 5,
						fill: new ol.Fill({ color: "#f59e0b" }),
						stroke: new ol.Stroke({ color: "#ffffff", width: 2 }),
					}),
				}),
			});

			const otherPinsSource = new ol.VectorSource<OlFeature<OlGeometry>>();
			const otherPinsLayer = new ol.VectorLayer({
				source: otherPinsSource,
				zIndex: 6,
			});

			const pinSource = new ol.VectorSource<OlFeature<OlGeometry>>();
			const pinLayer = new ol.VectorLayer({
				source: pinSource,
				zIndex: 7,
			});

			const initialCenter = initialViewRef.current.center;
			lastFocusRef.current = `${initialCenter.lon},${initialCenter.lat}`;

			const view = new ol.View({
				center: ol.fromLonLat([initialCenter.lon, initialCenter.lat]),
				zoom: initialViewRef.current.zoom,
				minZoom: 8,
				maxZoom: 20,
			});

			const scaleLine = new ol.ScaleLine({
				units: "metric",
				target: scaleTargetRef.current ?? undefined,
			});

			const map = new ol.OlMap({
				target: container,
				controls: [scaleLine],
				layers: [
					satelliteLayer,
					osmLayer,
					wardsLayer,
					cityLayer,
					roadsLayer,
					radiusLayer,
					isochroneLayer,
					pointsLayer,
					measureLayer,
					otherPinsLayer,
					pinLayer,
				],
				view,
			});

			const translate = new ol.Translate({
				layers: [pinLayer],
				hitTolerance: 12,
			});
			translate.setActive(false);

			translate.on("translatestart", () => {
				draggingPinRef.current = true;
			});

			translate.on("translating", (event) => {
				const feature = event.features.item(0);
				const geom = feature?.getGeometry();
				if (!geom || !(geom instanceof ol.Point)) return;
				const [lon, lat] = ol.toLonLat(geom.getCoordinates());
				const livePoint = { lon, lat };
				setPointerCoords(livePoint);

				// Keep the radius ring visually attached to the dragged pin when not in
				// walking-isochrone mode (never replace an isochrone with a circle).
				if (!isochroneRef.current) {
					const ring = radiusCircle(livePoint, radiusKmRef.current);
					radiusSource.clear();
					if (ring) {
						const fmt = new ol.GeoJSONFormat();
						const ringFeatures = fmt.readFeatures(
							{ type: "FeatureCollection", features: [ring] },
							{
								dataProjection: "EPSG:4326",
								featureProjection: "EPSG:3857",
							},
						);
						radiusSource.addFeatures(ringFeatures);
					}
				}
			});

			translate.on("translateend", (event) => {
				draggingPinRef.current = false;
				if (
					!canDragPin(
						activeModeRef.current,
						Boolean(handlersRef.current.onMovePin),
					)
				) {
					return;
				}
				const feature = event.features.item(0);
				const geom = feature?.getGeometry();
				if (!geom || !(geom instanceof ol.Point)) return;
				const [lon, lat] = ol.toLonLat(geom.getCoordinates());
				const pinIndex = Number(feature.get("pinIndex") ?? 0);
				const nextLon = Number(lon.toFixed(7));
				const nextLat = Number(lat.toFixed(7));
				// Prevent the focus sync effect from snapping the viewport onto the
				// freshly dragged pin.
				lastFocusRef.current = `${nextLon},${nextLat}`;
				handlersRef.current.onMovePin?.(pinIndex, {
					lon: nextLon,
					lat: nextLat,
				});
			});

			const modify = new ol.Modify({ source: measureSource });
			modify.on("modifyend", () => {
				const feature = measureSource.getFeatures()[0];
				const geom = feature?.getGeometry();
				if (!geom) return;
				const area = geom instanceof ol.Polygon;
				const reading: MeasurementReading = {
					kind: area ? "area" : "distance",
					value: area ? ol.getArea(geom) : ol.getLength(geom),
					sketching: false,
				};
				setMeasurement(reading);
				if (measurementRef)
					measurementRef.current = { feature: feature.clone(), reading };
			});

			map.addInteraction(translate);
			map.addInteraction(modify);

			const syncClusterSourceForZoom = () => {
				const rt = runtimeRef.current;
				if (!rt) return;
				const z = rt.view.getZoom() ?? DEFAULT_ZOOM;
				const nextClustered = shouldClusterAtZoom(z, pointModeRef.current);
				if (nextClustered !== rt.clusteredActive) {
					rt.clusteredActive = nextClustered;
					rt.pointsLayer.setSource(
						nextClustered ? rt.clusterSource : rt.rawPointsSource,
					);
					if (!nextClustered) setClusterPopover(null);
				}
			};

			const scheduleViewCenterSync = () => {
				if (viewRaf !== null) return;
				const sync = () => {
					viewRaf = null;
					const centerCoord = view.getCenter();
					if (!centerCoord) return;
					const [lon, lat] = ol.toLonLat(centerCoord);
					if (Number.isFinite(lon) && Number.isFinite(lat)) {
						setViewCenter({ lon, lat });
					}
				};
				if (typeof requestAnimationFrame === "function") {
					viewRaf = requestAnimationFrame(sync);
				} else {
					sync();
				}
			};

			const onResolutionChange = () => {
				syncClusterSourceForZoom();
			};
			const onCenterChange = () => {
				scheduleViewCenterSync();
			};
			const onMoveEnd = () => {
				syncClusterSourceForZoom();
				scheduleViewCenterSync();
			};
			view.on("change:resolution", onResolutionChange);
			view.on("change:center", onCenterChange);
			map.on("moveend", onMoveEnd);

			let pendingPointer: Coordinates | null = null;
			const onPointerMove = (event: {
				dragging: boolean;
				coordinate: number[];
				pixel: number[];
			}) => {
				if (event.dragging && !draggingPinRef.current) return;
				const [lon, lat] = ol.toLonLat(event.coordinate);
				if (Number.isFinite(lon) && Number.isFinite(lat)) {
					pendingPointer = { lon, lat };
					if (pointerRaf === null) {
						const flush = () => {
							pointerRaf = null;
							if (pendingPointer) {
								setPointerCoords(pendingPointer);
							}
						};
						if (typeof requestAnimationFrame === "function") {
							pointerRaf = requestAnimationFrame(flush);
						} else {
							flush();
						}
					}
				}
				const targetEl = map.getTargetElement();
				if (!targetEl) return;
				const mode = activeModeRef.current;
				if (mode === "measure-distance" || mode === "measure-area") {
					targetEl.style.cursor = "crosshair";
				} else if (mode === "pin") {
					// Check only the tiny pinLayer (1-3 features), never scan all POIs.
					const hitPin = map.hasFeatureAtPixel(event.pixel, {
						layerFilter: (candidate) => candidate === pinLayer,
						hitTolerance: 10,
					});
					targetEl.style.cursor = hitPin ? "grab" : "crosshair";
				} else {
					targetEl.style.cursor = "";
				}
			};
			map.on("pointermove", onPointerMove);

			const onSingleClick = (event: {
				coordinate: number[];
				pixel: number[];
			}) => {
				const mode = activeModeRef.current;
				const msSinceMeasureEnd = Date.now() - recentMeasureEndAtRef.current;

				if (mode === "measure-distance" || mode === "measure-area") {
					return;
				}

				if (mode === "pan") {
					// In pan mode, clicking NEVER moves the pin. Check if user clicked a
					// cluster marker to open the lightweight cluster POI list popover.
					let clusterFeature: OlFeature<OlGeometry> | null = null;
					map.forEachFeatureAtPixel(
						event.pixel,
						(candidate) => {
							const members = candidate.get("features") as
								| OlFeature<OlGeometry>[]
								| undefined;
							if (Array.isArray(members) && members.length > 1) {
								clusterFeature = candidate as OlFeature<OlGeometry>;
								return true;
							}
							return false;
						},
						{
							layerFilter: (candidate) => candidate === pointsLayer,
							hitTolerance: 8,
						},
					);
					if (clusterFeature) {
						const cf = clusterFeature as OlFeature<OlGeometry>;
						const members = (cf.get("features") ??
							[]) as OlFeature<OlGeometry>[];
						const geom = cf.getGeometry();
						const centerCoord =
							geom instanceof ol.Point
								? ol.toLonLat(geom.getCoordinates())
								: ol.toLonLat(event.coordinate);
						const items: ClusterPopoverItem[] = members
							.slice(0, 25)
							.map((member, idx) => ({
								id: String(member.get("id") ?? `cluster-${idx}`),
								name: String(member.get("name") ?? ""),
								kind: String(member.get("kind") ?? ""),
								layerKind:
									member.get("__layerKind") === "company" ? "company" : "poi",
							}));
						setClusterPopover({
							total: members.length,
							items,
							centerLonLat: [centerCoord[0], centerCoord[1]],
						});
					} else {
						setClusterPopover(null);
					}
					return;
				}

				// Pin mode: strictly guarded against dragging or trailing measure clicks.
				const onPickHandler = handlersRef.current.onPick;
				const onMovePinHandler = handlersRef.current.onMovePin;
				if (
					!canPlacePinOnClick(
						mode,
						draggingPinRef.current,
						Boolean(onPickHandler || onMovePinHandler),
						msSinceMeasureEnd,
					)
				) {
					return;
				}
				const [lon, lat] = ol.toLonLat(event.coordinate);
				if (!Number.isFinite(lon) || !Number.isFinite(lat)) return;
				const nextPoint: Coordinates = {
					lon: Number(lon.toFixed(7)),
					lat: Number(lat.toFixed(7)),
				};
				lastFocusRef.current = `${nextPoint.lon},${nextPoint.lat}`;
				if (onPickHandler) {
					onPickHandler(nextPoint);
				} else if (onMovePinHandler) {
					onMovePinHandler(0, nextPoint);
				}
			};
			map.on("singleclick", onSingleClick);

			const handlePointerLeave = () => {
				if (!draggingPinRef.current) setPointerCoords(null);
			};
			container.addEventListener("pointerleave", handlePointerLeave);

			if (typeof navigator !== "undefined" && navigator.onLine === false) {
				setBasemap("local");
				setBasemapStatus("fallback");
				setFallbackReason("offline");
			}

			handleOffline = () => {
				if (basemapRef.current !== "local") {
					setBasemap("local");
					setBasemapStatus("fallback");
					setFallbackReason("offline");
					map.updateSize();
				}
			};
			window.addEventListener("offline", handleOffline);

			if (typeof ResizeObserver !== "undefined") {
				resizeObserver = new ResizeObserver(() => {
					map.updateSize();
				});
				resizeObserver.observe(container);
			}

			const camera: ComparePaneCamera = {
				getCenter: () => {
					const centerCoord = view.getCenter();
					if (!centerCoord) {
						return { lng: DEFAULT_CENTER.lon, lat: DEFAULT_CENTER.lat };
					}
					const [lng, lat] = ol.toLonLat(centerCoord);
					return { lng, lat };
				},
				getZoom: () => view.getZoom() ?? DEFAULT_ZOOM,
				jumpTo: (options) => {
					if (options.center) {
						const [targetLng, targetLat] = options.center;
						const current = view.getCenter();
						const [curLng, curLat] = current
							? ol.toLonLat(current)
							: [Number.NaN, Number.NaN];
						if (
							Math.abs(curLng - targetLng) > 1e-9 ||
							Math.abs(curLat - targetLat) > 1e-9
						) {
							view.setCenter(ol.fromLonLat([targetLng, targetLat]));
						}
					}
					if (
						typeof options.zoom === "number" &&
						Number.isFinite(options.zoom)
					) {
						const curZoom = view.getZoom() ?? DEFAULT_ZOOM;
						if (Math.abs(curZoom - options.zoom) > 1e-6) {
							view.setZoom(Math.max(8, Math.min(19, options.zoom)));
						}
					}
				},
				onMove: (listener) => {
					view.on("change:center", listener);
					view.on("change:resolution", listener);
					return () => {
						view.un("change:center", listener);
						view.un("change:resolution", listener);
					};
				},
				onMoveEnd: (listener) => {
					map.on("moveend", listener);
					return () => {
						map.un("moveend", listener);
					};
				},
			};

			const cleanup = () => {
				if (pointerRaf !== null && typeof cancelAnimationFrame === "function") {
					cancelAnimationFrame(pointerRaf);
					pointerRaf = null;
				}
				if (viewRaf !== null && typeof cancelAnimationFrame === "function") {
					cancelAnimationFrame(viewRaf);
					viewRaf = null;
				}
				satelliteSource.un("tileloadend", onSatLoadEnd);
				satelliteSource.un("tileloaderror", onSatLoadError);
				osmSource.un("tileloadend", onOsmLoadEnd);
				osmSource.un("tileloaderror", onOsmLoadError);
				view.un("change:resolution", onResolutionChange);
				view.un("change:center", onCenterChange);
				map.un("moveend", onMoveEnd);
				map.un("pointermove", onPointerMove);
				map.un("singleclick", onSingleClick);
				container.removeEventListener("pointerleave", handlePointerLeave);
				map.removeInteraction(translate);
				map.removeInteraction(modify);
			};

			runtimeRef.current = {
				ol,
				map,
				view,
				satelliteLayer,
				osmLayer,
				satelliteSource,
				osmSource,
				wardsLayer,
				wardsSource,
				cityLayer,
				citySource,
				roadsLayer,
				roadsSource,
				radiusLayer,
				radiusSource,
				isochroneLayer,
				isochroneSource,
				pointsLayer,
				rawPointsSource,
				clusterSource,
				measureLayer,
				measureSource,
				otherPinsLayer,
				otherPinsSource,
				pinLayer,
				pinSource,
				translate,
				modify,
				draw: null,
				loadedRoadsRef: null,
				clusteredActive: initialClustered,
				cleanup,
			};

			setReady(true);
			handlersRef.current.onCameraReady?.(camera);
		});

		return () => {
			disposed = true;
			resizeObserver?.disconnect();
			if (handleOffline) window.removeEventListener("offline", handleOffline);
			const rt = runtimeRef.current;
			runtimeRef.current = null;
			setReady(false);
			handlersRef.current.onCameraReady?.(null);
			if (rt) {
				if (rt.draw) {
					rt.map.removeInteraction(rt.draw);
					rt.draw = null;
				}
				rt.cleanup();
				rt.map.setTarget(undefined);
				rt.map.dispose();
			}
		};
	}, [measurementRef]);

	/* ----------------------------------------- basemap, styling & visibility */

	useEffect(() => {
		const rt = runtimeRef.current;
		if (!rt || !ready) return;
		const { ol } = rt;

		rt.satelliteLayer.setVisible(basemap === "satellite");
		rt.osmLayer.setVisible(basemap === "osm");

		const siteStyle = SITE_MARKER_STYLES[primaryLabel];

		rt.wardsLayer.setStyle(
			new ol.Style({
				fill: new ol.Fill({
					color:
						basemap === "local"
							? "rgba(235, 230, 218, 0.92)"
							: "rgba(255, 255, 255, 0.04)",
				}),
				stroke: new ol.Stroke({
					color:
						basemap === "satellite"
							? "rgba(255, 255, 255, 0.62)"
							: "rgba(82, 100, 120, 0.55)",
					width: basemap === "local" ? 1.2 : 1,
				}),
			}),
		);

		rt.roadsLayer.setStyle(
			new ol.Style({
				stroke: new ol.Stroke({
					color:
						basemap === "satellite"
							? "rgba(251, 191, 36, 0.8)"
							: "rgba(163, 97, 38, 0.72)",
					width: 1.4,
				}),
			}),
		);

		rt.radiusLayer.setStyle(
			new ol.Style({
				fill: new ol.Fill({
					color:
						basemap === "satellite"
							? siteStyle.satelliteRingFill
							: siteStyle.ringFill,
				}),
				stroke: new ol.Stroke({
					color:
						basemap === "satellite"
							? siteStyle.satelliteRingStroke
							: siteStyle.ringStroke,
					width: 2.25,
				}),
			}),
		);

		rt.isochroneLayer.setStyle(
			new ol.Style({
				fill: new ol.Fill({
					color:
						basemap === "satellite"
							? siteStyle.satelliteRingFill
							: siteStyle.ringFill,
				}),
				stroke: new ol.Stroke({
					color:
						basemap === "satellite"
							? siteStyle.satelliteRingStroke
							: siteStyle.ringStroke,
					width: 2.5,
				}),
			}),
		);

		const overlayVis = computeOverlayVisibility({
			basemap,
			basemapOnly,
			showWards: layers.wards,
			showCity: layers.city,
			showRoads: Boolean(layers.roads && data.roads),
			hasIsochrone: Boolean(isochroneGeometry),
		});

		rt.wardsLayer.setVisible(overlayVis.wards);
		rt.cityLayer.setVisible(overlayVis.city);
		rt.roadsLayer.setVisible(overlayVis.roads);
		rt.radiusLayer.setVisible(overlayVis.radius);
		rt.isochroneLayer.setVisible(overlayVis.isochrone);
		rt.pointsLayer.setVisible(overlayVis.points);
		rt.measureLayer.setVisible(overlayVis.measure);
		rt.pinLayer.setVisible(overlayVis.pins);
		rt.otherPinsLayer.setVisible(overlayVis.otherPins);

		rt.map.updateSize();
	}, [
		ready,
		basemap,
		basemapOnly,
		primaryLabel,
		layers.wards,
		layers.city,
		layers.roads,
		data.roads,
		isochroneGeometry,
	]);

	/* --------------------------------------------------------- focus syncing */

	useEffect(() => {
		const rt = runtimeRef.current;
		if (!rt || !ready || !focus) return;
		const key = `${focus.lon},${focus.lat}`;
		if (key === lastFocusRef.current) return;
		lastFocusRef.current = key;
		rt.view.setCenter(rt.ol.fromLonLat([focus.lon, focus.lat]));
		setViewCenter(focus);
	}, [ready, focus]);

	/* --------------------------------------------------------- vector layers */

	useEffect(() => {
		const rt = runtimeRef.current;
		if (!rt || !ready) return;
		const fmt = new rt.ol.GeoJSONFormat();

		rt.wardsSource.clear();
		if (layers.wards && data.wards?.features.length) {
			rt.wardsSource.addFeatures(
				fmt.readFeatures(data.wards, {
					dataProjection: "EPSG:4326",
					featureProjection: "EPSG:3857",
				}),
			);
		}

		rt.citySource.clear();
		if (layers.city && data.city?.features.length) {
			rt.citySource.addFeatures(
				fmt.readFeatures(data.city, {
					dataProjection: "EPSG:4326",
					featureProjection: "EPSG:3857",
				}),
			);
		}
	}, [ready, data.wards, data.city, layers.wards, layers.city]);

	useEffect(() => {
		const rt = runtimeRef.current;
		if (!rt || !ready) return;
		const showRoads = Boolean(layers.roads && data.roads);
		rt.roadsLayer.setVisible(basemapOnly ? false : showRoads);
		if (showRoads && data.roads && rt.loadedRoadsRef !== data.roads) {
			const fmt = new rt.ol.GeoJSONFormat();
			rt.roadsSource.clear();
			rt.roadsSource.addFeatures(
				fmt.readFeatures(data.roads, {
					dataProjection: "EPSG:4326",
					featureProjection: "EPSG:3857",
				}),
			);
			rt.loadedRoadsRef = data.roads;
		}
	}, [ready, data.roads, layers.roads, basemapOnly]);

	const displayData = useMemo(() => {
		const base = pointMode === "heat" ? data : namedMapPoints(data);
		const companies = base.companies;
		return companies
			? {
					...base,
					companies: {
						...companies,
						features: companies.features.filter(
							(feature) => pointProperties(feature).sample,
						),
					},
				}
			: base;
	}, [data, pointMode]);

	useEffect(() => {
		const rt = runtimeRef.current;
		if (!rt || !ready) return;
		const { ol } = rt;
		const fmt = new ol.GeoJSONFormat();

		rt.rawPointsSource.clear();

		if (layers.pois && displayData.pois?.features.length) {
			const filtered = inRadiusOnly
				? filterFeaturesInActiveRegion(displayData.pois.features, {
						centers,
						radiusKm,
						isochroneGeometry,
					})
				: displayData.pois.features;
			if (filtered.length > 0) {
				const features = fmt.readFeatures(
					{ type: "FeatureCollection", features: filtered },
					{
						dataProjection: "EPSG:4326",
						featureProjection: "EPSG:3857",
					},
				);
				for (const feature of features) feature.set("__layerKind", "poi");
				rt.rawPointsSource.addFeatures(features);
			}
		}

		if (layers.companies && displayData.companies?.features.length) {
			const filtered = inRadiusOnly
				? filterFeaturesInActiveRegion(displayData.companies.features, {
						centers,
						radiusKm,
						isochroneGeometry,
					})
				: displayData.companies.features;
			if (filtered.length > 0) {
				const features = fmt.readFeatures(
					{ type: "FeatureCollection", features: filtered },
					{
						dataProjection: "EPSG:4326",
						featureProjection: "EPSG:3857",
					},
				);
				for (const feature of features) feature.set("__layerKind", "company");
				rt.rawPointsSource.addFeatures(features);
			}
		}

		const currentZoom = rt.view.getZoom() ?? DEFAULT_ZOOM;
		const useCluster = shouldClusterAtZoom(currentZoom, pointMode);
		rt.clusteredActive = useCluster;
		rt.pointsLayer.setSource(
			useCluster ? rt.clusterSource : rt.rawPointsSource,
		);

		if (pointMode === "heat") {
			// Pure 2D canvas heat glow — works cleanly even when WebGL is disabled.
			const heatStyles = [
				new ol.Style({
					image: new ol.CircleStyle({
						radius: 18,
						fill: new ol.Fill({ color: "rgba(234, 88, 12, 0.14)" }),
					}),
				}),
				new ol.Style({
					image: new ol.CircleStyle({
						radius: 8,
						fill: new ol.Fill({ color: "rgba(220, 38, 38, 0.24)" }),
					}),
				}),
			];
			rt.pointsLayer.setStyle(heatStyles);
		} else {
			const poiStyle = new ol.Style({
				image: new ol.CircleStyle({
					radius: 4.5,
					fill: new ol.Fill({ color: "#2563eb" }),
					stroke: new ol.Stroke({ color: "#ffffff", width: 1.5 }),
				}),
			});
			const companyStyle = new ol.Style({
				image: new ol.CircleStyle({
					radius: 5,
					fill: new ol.Fill({ color: "#9333ea" }),
					stroke: new ol.Stroke({ color: "#ffffff", width: 1.5 }),
				}),
			});
			const clusterStyleCache = new Map<
				number,
				InstanceType<OpenLayersBundle["Style"]>
			>();
			rt.pointsLayer.setStyle((feature) => {
				const members = feature.get("features") as
					| OlFeature<OlGeometry>[]
					| undefined;
				if (Array.isArray(members)) {
					if (members.length === 1) {
						return members[0]?.get("__layerKind") === "company"
							? companyStyle
							: poiStyle;
					}
					const count = members.length;
					let cached = clusterStyleCache.get(count);
					if (!cached) {
						const radius = count >= 50 ? 18 : count >= 15 ? 15 : 12;
						cached = new ol.Style({
							image: new ol.CircleStyle({
								radius,
								fill: new ol.Fill({ color: "rgba(30, 58, 138, 0.9)" }),
								stroke: new ol.Stroke({ color: "#ffffff", width: 2 }),
							}),
							text: new ol.TextStyle({
								text: String(count),
								fill: new ol.Fill({ color: "#ffffff" }),
								font: "700 11px system-ui, -apple-system, sans-serif",
								textAlign: "center",
								textBaseline: "middle",
							}),
						});
						clusterStyleCache.set(count, cached);
					}
					return cached;
				}
				return feature.get("__layerKind") === "company"
					? companyStyle
					: poiStyle;
			});
		}
	}, [
		ready,
		displayData,
		layers.pois,
		layers.companies,
		pointMode,
		inRadiusOnly,
		centers,
		radiusKm,
		isochroneGeometry,
	]);

	/* ----------------------------------- radius ring, isochrone & site pins */

	useEffect(() => {
		const rt = runtimeRef.current;
		if (!rt || !ready) return;
		const { ol } = rt;
		const fmt = new ol.GeoJSONFormat();

		rt.radiusSource.clear();
		rt.isochroneSource.clear();
		rt.pinSource.clear();
		rt.otherPinsSource.clear();

		if (isochroneGeometry) {
			const isoFeature: GeoJSON.Feature<
				GeoJSON.Polygon | GeoJSON.MultiPolygon
			> = {
				type: "Feature",
				geometry: isochroneGeometry,
				properties: {},
			};
			rt.isochroneSource.addFeatures(
				fmt.readFeatures(isoFeature, {
					dataProjection: "EPSG:4326",
					featureProjection: "EPSG:3857",
				}),
			);
		}

		centers.forEach((center, index) => {
			const letter = resolveSiteLabel(siteLabel, index, pinOffset);
			const palette = SITE_MARKER_STYLES[letter];

			if (!isochroneGeometry && radiusKm > 0) {
				const ring = radiusCircle(center, radiusKm);
				if (ring) {
					rt.radiusSource.addFeatures(
						fmt.readFeatures(
							{ type: "FeatureCollection", features: [ring] },
							{
								dataProjection: "EPSG:4326",
								featureProjection: "EPSG:3857",
							},
						),
					);
				}
			}

			const projected = ol.fromLonLat([center.lon, center.lat]);
			const halo = new ol.Feature({
				geometry: new ol.CircleGeom(projected, 18),
			});
			halo.setStyle(
				new ol.Style({
					fill: new ol.Fill({ color: palette.haloFill }),
					stroke: new ol.Stroke({
						color: "rgba(255, 255, 255, 0.65)",
						width: 1.25,
					}),
				}),
			);
			rt.radiusSource.addFeature(halo);

			const pinFeature = new ol.Feature({
				geometry: new ol.Point(projected),
				pinIndex: index,
				letter,
			});
			pinFeature.setStyle(
				new ol.Style({
					image: new ol.CircleStyle({
						radius: 14,
						fill: new ol.Fill({ color: palette.fill }),
						stroke: new ol.Stroke({ color: palette.stroke, width: 2.5 }),
					}),
					text: new ol.TextStyle({
						text: letter,
						fill: new ol.Fill({ color: "#ffffff" }),
						font: "700 13px system-ui, -apple-system, sans-serif",
						textAlign: "center",
						textBaseline: "middle",
					}),
				}),
			);
			rt.pinSource.addFeature(pinFeature);
		});

		for (const other of otherCenters) {
			if (!Number.isFinite(other.lon) || !Number.isFinite(other.lat)) continue;
			const palette = SITE_MARKER_STYLES[other.label] ?? SITE_MARKER_STYLES.A;
			const projected = ol.fromLonLat([other.lon, other.lat]);
			const secondaryPin = new ol.Feature({
				geometry: new ol.Point(projected),
				letter: other.label,
				name: other.name ?? "",
			});
			secondaryPin.setStyle(
				new ol.Style({
					image: new ol.CircleStyle({
						radius: 11,
						fill: new ol.Fill({ color: "#ffffff" }),
						stroke: new ol.Stroke({ color: palette.fill, width: 3 }),
					}),
					text: new ol.TextStyle({
						text: other.label,
						fill: new ol.Fill({ color: palette.fill }),
						font: "700 11px system-ui, -apple-system, sans-serif",
						textAlign: "center",
						textBaseline: "middle",
					}),
				}),
			);
			rt.otherPinsSource.addFeature(secondaryPin);
		}

		rt.translate.setActive(canDragPin(activeMode, Boolean(onMovePin)));
	}, [
		ready,
		centers,
		radiusKm,
		pinOffset,
		siteLabel,
		otherCenters,
		isochroneGeometry,
		onMovePin,
		activeMode,
	]);

	/* ------------------------------------------------- measurement draw tool */

	useEffect(() => {
		const rt = runtimeRef.current;
		if (!rt || !ready) return;
		const { ol } = rt;

		if (rt.draw) {
			rt.map.removeInteraction(rt.draw);
			rt.draw = null;
		}

		rt.translate.setActive(canDragPin(activeMode, Boolean(onMovePin)));
		rt.modify.setActive(activeMode === "pan");

		if (measureMode === "none") return;

		const drawType = measureMode === "distance" ? "LineString" : "Polygon";
		const draw = new ol.Draw({
			source: rt.measureSource,
			type: drawType,
		});

		let changeKey: (() => void) | null = null;
		const detachChange = () => {
			changeKey?.();
			changeKey = null;
		};

		draw.on("drawstart", (event) => {
			rt.measureSource.clear();
			const geom = event.feature.getGeometry();
			if (!geom) return;
			const listener = () => {
				const value =
					measureMode === "area" ? ol.getArea(geom) : ol.getLength(geom);
				setMeasurement({ kind: measureMode, value, sketching: true });
			};
			geom.on("change", listener);
			changeKey = () => geom.un("change", listener);
			listener();
		});

		draw.on("drawend", (event) => {
			detachChange();
			recentMeasureEndAtRef.current = Date.now();
			const geom = event.feature.getGeometry();
			if (geom) {
				const value =
					measureMode === "area" ? ol.getArea(geom) : ol.getLength(geom);
				const reading = { kind: measureMode, value, sketching: false };
				setMeasurement(reading);
				if (measurementRef)
					measurementRef.current = { feature: event.feature.clone(), reading };
			}
		});

		draw.on("drawabort", () => {
			detachChange();
			recentMeasureEndAtRef.current = Date.now();
		});

		rt.map.addInteraction(draw);
		rt.draw = draw;

		return () => {
			detachChange();
			rt.map.removeInteraction(draw);
			if (rt.draw === draw) rt.draw = null;
		};
	}, [ready, activeMode, measureMode, onMovePin, measurementRef]);

	/* ---------------------------------------------------------------- render */

	const fallbackMessage =
		fallbackReason === "satellite"
			? text.fallbackSatelliteToOsm
			: fallbackReason === "osm"
				? text.fallbackOsmToLocal
				: fallbackReason === "offline"
					? text.fallbackOffline
					: null;

	const formattedMeasure = measurement
		? measurement.kind === "distance"
			? formatMeasureDistance(measurement.value, locale)
			: formatMeasureArea(measurement.value, locale)
		: null;

	const pinHudText = pinCoords
		? formatDdHemisphere(pinCoords.lon, pinCoords.lat, 5)
		: null;
	const viewCenterHudText = formatDdHemisphere(
		viewCenter.lon,
		viewCenter.lat,
		5,
	);
	const cursorHudText = pointerCoords
		? formatDdHemisphere(pointerCoords.lon, pointerCoords.lat, 5)
		: "—";

	const rootStyle = cssFullscreen
		? ({
				position: "fixed",
				inset: 0,
				zIndex: 9999,
				inlineSize: "100vw",
				blockSize: "100dvh",
				background: "var(--lane-card, #ffffff)",
				borderRadius: 0,
			} as const)
		: undefined;

	return (
		<div
			ref={rootRef}
			className={
				isFullscreen
					? "study-map ol-compare-map ol-compare-map--fullscreen"
					: "study-map ol-compare-map"
			}
			style={rootStyle}
			role="group"
			aria-label={label}
			data-map-engine="openlayers"
			data-map-basemap={basemap}
			data-basemap-status={basemapStatus}
			data-map-mode={activeMode}
			data-site-label={primaryLabel}
			data-basemap-only={basemapOnly ? "true" : "false"}
			data-in-radius-only={inRadiusOnly ? "true" : "false"}
			data-isochrone={isochroneGeometry ? "true" : "false"}
		>
			<div className="ol-compare-toolbar">
				<div
					className="ol-compare-toolgroup"
					role="group"
					aria-label={text.basemapGroup}
				>
					<button
						type="button"
						aria-pressed={basemap === "satellite"}
						onClick={() => selectBasemap("satellite")}
					>
						{text.satellite}
					</button>
					<button
						type="button"
						aria-pressed={basemap === "osm"}
						onClick={() => selectBasemap("osm")}
					>
						{text.osm}
					</button>
					<button
						type="button"
						aria-pressed={basemap === "local"}
						onClick={() => selectBasemap("local")}
					>
						{text.local}
					</button>
				</div>

				<div
					className="ol-compare-toolgroup"
					role="group"
					aria-label={text.modeGroup}
				>
					<button
						type="button"
						aria-pressed={activeMode === "pan"}
						onClick={() => updateActiveMode("pan")}
					>
						{text.modePan}
					</button>
					<button
						type="button"
						aria-pressed={activeMode === "pin"}
						onClick={() => updateActiveMode("pin")}
					>
						{text.modePin}
					</button>
				</div>

				<button type="button" popoverTarget={toolsId}>
					{locale === "vi" ? "Thêm" : "More"}
				</button>
				<div id={toolsId} popover="auto" className="ol-compare-more">
					<button
						type="button"
						aria-pressed={activeMode === "measure-distance"}
						onClick={(event) => {
							event.currentTarget
								.closest<HTMLElement>("[popover]")
								?.hidePopover();
							toggleMeasureMode("distance");
						}}
					>
						{text.measureDistance}
					</button>
					<button
						type="button"
						aria-pressed={activeMode === "measure-area"}
						onClick={(event) => {
							event.currentTarget
								.closest<HTMLElement>("[popover]")
								?.hidePopover();
							toggleMeasureMode("area");
						}}
					>
						{text.measureArea}
					</button>

					<div
						className="ol-compare-toolgroup"
						role="group"
						aria-label={text.readabilityGroup}
					>
						<button
							type="button"
							onClick={clearMeasurements}
							disabled={measureMode === "none" && measurement === null}
						>
							{text.clearMeasure}
						</button>
						<button
							type="button"
							aria-pressed={basemapOnly}
							onClick={() => setBasemapOnly((current) => !current)}
						>
							{text.basemapOnly}
						</button>
						<button
							type="button"
							aria-pressed={inRadiusOnly}
							onClick={() => setInRadiusOnly((current) => !current)}
						>
							{text.inRadiusOnly}
						</button>
						<button
							type="button"
							aria-pressed={showCrosshair}
							onClick={() => setShowCrosshair((current) => !current)}
						>
							{text.crosshair}
						</button>
					</div>
				</div>
				<div className="ol-compare-toolgroup">
					<button
						type="button"
						aria-pressed={isFullscreen}
						aria-label={
							isFullscreen ? text.fullscreenExit : text.fullscreenEnter
						}
						title={isFullscreen ? text.fullscreenExit : text.fullscreenEnter}
						onClick={toggleFullscreen}
					>
						<svg
							width="16"
							height="16"
							viewBox="0 0 16 16"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.5"
							aria-hidden="true"
						>
							<path
								d={
									isFullscreen
										? "M1 5h4V1m6 0v4h4m0 6h-4v4m-6 0v-4H1"
										: "M1 5V1h4m6 0h4v4m0 6v4h-4m-6 0H1v-4"
								}
							/>
						</svg>
					</button>
				</div>
			</div>

			{basemapStatus === "fallback" && fallbackMessage ? (
				<div
					className="ol-compare-status"
					role="status"
					data-basemap-status="fallback"
				>
					<span>{fallbackMessage}</span>
					<div
						className="ol-compare-toolgroup"
						style={{ display: "flex", flexWrap: "wrap", gap: "0.25rem" }}
					>
						{basemap !== "osm" ? (
							<button type="button" onClick={() => selectBasemap("osm")}>
								{text.switchOsm}
							</button>
						) : null}
						{basemap !== "local" ? (
							<button type="button" onClick={() => selectBasemap("local")}>
								{text.switchLocal}
							</button>
						) : null}
						<button type="button" onClick={retrySatellite}>
							{text.retry}
						</button>
					</div>
				</div>
			) : null}

			<div className="ol-compare-viewport">
				<div ref={targetRef} className="ol-compare-canvas" />

				{showCrosshair ? (
					<div
						className="ol-compare-crosshair"
						aria-hidden="true"
						data-testid="ol-center-crosshair"
						style={{
							position: "absolute",
							inset: 0,
							display: "grid",
							placeItems: "center",
							pointerEvents: "none",
							zIndex: 3,
						}}
					>
						<svg
							width="22"
							height="22"
							viewBox="0 0 22 22"
							fill="none"
							aria-hidden="true"
						>
							<path
								d="M11 2V8M11 14V20M2 11H8M14 11H20"
								stroke="rgba(255, 255, 255, 0.9)"
								strokeWidth="3"
								strokeLinecap="round"
							/>
							<path
								d="M11 2V8M11 14V20M2 11H8M14 11H20"
								stroke="#0f172a"
								strokeWidth="1.5"
								strokeLinecap="round"
							/>
						</svg>
					</div>
				) : null}

				{!ready ? (
					<div className="ol-compare-loading" aria-live="polite">
						{text.loading}
					</div>
				) : null}

				{measurement && formattedMeasure ? (
					<div className="ol-compare-measure-badge" aria-live="polite">
						<strong>
							{measurement.kind === "distance"
								? text.distanceLabel
								: text.areaLabel}
							:
						</strong>{" "}
						<span>{formattedMeasure}</span>
						{measurement.sketching ? (
							<span className="ol-compare-measure-hint">
								{" "}
								· {text.sketchHint}
							</span>
						) : null}
					</div>
				) : null}

				{clusterPopover ? (
					<div
						className="ol-compare-cluster-popover"
						role="dialog"
						aria-label={text.clusterTitle(clusterPopover.total)}
						style={{
							position: "absolute",
							insetBlockStart: "0.5rem",
							insetInlineStart: "0.5rem",
							zIndex: 5,
							maxInlineSize: "min(18rem, calc(100% - 1rem))",
							maxBlockSize: "13rem",
							display: "grid",
							gridTemplateRows: "auto minmax(0, 1fr) auto",
							gap: "0.35rem",
							padding: "0.5rem 0.65rem",
							borderRadius: "0.5rem",
							border: "1px solid var(--lane-rule-strong, #cbd5e1)",
							background: "rgba(255, 255, 255, 0.96)",
							color: "#0f172a",
							fontSize: "0.75rem",
							boxShadow: "0 4px 16px rgba(15, 23, 42, 0.22)",
						}}
					>
						<div
							style={{
								display: "flex",
								alignItems: "center",
								justifyContent: "space-between",
								gap: "0.5rem",
								fontWeight: 700,
							}}
						>
							<span>{text.clusterTitle(clusterPopover.total)}</span>
							<button
								type="button"
								onClick={() => setClusterPopover(null)}
								aria-label={text.clusterClose}
							>
								×
							</button>
						</div>
						<ul
							style={{
								margin: 0,
								paddingInlineStart: "1rem",
								overflowY: "auto",
								display: "grid",
								gap: "0.15rem",
							}}
						>
							{clusterPopover.items.map((item) => (
								<li key={item.id}>
									<span>{item.name || text.clusterUnnamed}</span>
									{item.kind ? (
										<span style={{ color: "#475569" }}> ({item.kind})</span>
									) : null}
								</li>
							))}
							{clusterPopover.total > clusterPopover.items.length ? (
								<li style={{ color: "#475569", listStyle: "none" }}>
									{text.clusterMore(
										clusterPopover.total - clusterPopover.items.length,
									)}
								</li>
							) : null}
						</ul>
						<div style={{ display: "flex", gap: "0.35rem" }}>
							<button type="button" onClick={zoomToCluster}>
								{text.clusterZoomIn}
							</button>
						</div>
					</div>
				) : null}

				<div className="ol-compare-bottom-dock">
					<div className="ol-compare-map-info">
						<div ref={scaleTargetRef} className="ol-compare-scaleline" />
						<HueBasemapAttribution provider={basemap} locale={locale} />
					</div>
					<output
						className="ol-compare-coords-bar"
						aria-label="WGS84 & UTM 48N"
					>
						{pinHudText ? (
							<span className="ol-compare-coord-item" data-coord-role="pin">
								{text.hudPin} {primaryLabel}: {pinHudText}
							</span>
						) : null}
						<span
							className="ol-compare-coord-item"
							data-coord-role="view-center"
						>
							{text.hudViewCenter}: {viewCenterHudText}
						</span>
						<span className="ol-compare-coord-item" data-coord-role="cursor">
							{text.hudCursor}: {cursorHudText}
						</span>
						{utmReadout ? (
							<span className="ol-compare-coord-item ol-compare-coord-utm">
								UTM {utmReadout.formatted}
							</span>
						) : null}
					</output>
				</div>
			</div>
		</div>
	);
});
