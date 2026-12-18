"use client";

import type GeoJSON from "geojson";
import type OlFeature from "ol/Feature";
import type OlGeometry from "ol/geom/Geometry";
import type OlVectorSource from "ol/source/Vector";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatLatLng } from "../coordinates";
import { radiusCircle } from "../map-tools";
import type { Data, Layer, PointMode } from "../model";
import { type Coordinates, namedMapPoints, pointProperties } from "../points";

/* ---------------------------------------------------------------- constants */

export type OpenLayersBasemap = "satellite" | "osm" | "local";
export type OpenLayersBasemapStatus = "ok" | "fallback";
export type MeasureMode = "none" | "distance" | "area";

export const ESRI_WORLD_IMAGERY_URL =
	"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
export const OSM_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const UTM_48N_CODE = "EPSG:32648";
export const UTM_48N_PROJ4 =
	"+proj=utm +zone=48 +datum=WGS84 +units=m +no_defs";
export const TILE_ERROR_FALLBACK_THRESHOLD = 3;

const DEFAULT_CENTER: Coordinates = { lon: 107.5847, lat: 16.4637 };
const DEFAULT_ZOOM = 15;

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
 * Pure WGS84 Transverse Mercator projection to UTM Zone 48N (EPSG:32648,
 * central meridian 105°E, k0 = 0.9996, false easting 500,000 m). Matches
 * Proj4js to < 0.05 mm across Vietnam while working synchronously in SSR and
 * unit tests before the dynamic OpenLayers + Proj4js chunk loads.
 */
function wgs84ToUtm48NMath(lon: number, lat: number): [number, number] {
	const a = 6378137.0;
	const f = 1 / 298.257223563;
	const e2 = f * (2 - f);
	const ep2 = e2 / (1 - e2);
	const k0 = 0.9996;
	const lon0 = (105 * Math.PI) / 180;
	const phi = (lat * Math.PI) / 180;
	const lam = (lon * Math.PI) / 180;

	const sinPhi = Math.sin(phi);
	const cosPhi = Math.cos(phi);
	const tanPhi = Math.tan(phi);

	const N = a / Math.sqrt(1 - e2 * sinPhi * sinPhi);
	const T = tanPhi * tanPhi;
	const C = ep2 * cosPhi * cosPhi;
	const A = cosPhi * (lam - lon0);

	const e4 = e2 * e2;
	const e6 = e4 * e2;
	const M =
		a *
		((1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
			((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
			((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
			((35 * e6) / 3072) * Math.sin(6 * phi));

	const A2 = A * A;
	const A3 = A2 * A;
	const A4 = A2 * A2;
	const A5 = A4 * A;
	const A6 = A4 * A2;

	const easting =
		500_000 +
		k0 *
			N *
			(A +
				((1 - T + C) * A3) / 6 +
				((5 - 18 * T + T * T + 72 * C - 58 * ep2) * A5) / 120);
	const northing =
		k0 *
		(M +
			N *
				tanPhi *
				(A2 / 2 +
					((5 - T + 9 * C + 4 * C * C) * A4) / 24 +
					((61 - 58 * T + T * T + 600 * C - 330 * ep2) * A6) / 720));

	return [easting, northing];
}

let cachedProj4:
	| ((from: string, to: string, coords: [number, number]) => [number, number])
	| null = null;

/**
 * Projects a WGS84 `(lon, lat)` point to UTM Zone 48N (`EPSG:32648`).
 * Returns `null` for non-finite or out-of-range coordinates.
 */
export function projectToUtm48N(
	lon: number,
	lat: number,
): Utm48NCoordinate | null {
	if (
		!Number.isFinite(lon) ||
		!Number.isFinite(lat) ||
		lon < -180 ||
		lon > 180 ||
		lat < -80 ||
		lat > 84
	) {
		return null;
	}
	const [easting, northing] = cachedProj4
		? cachedProj4("EPSG:4326", UTM_48N_CODE, [lon, lat])
		: wgs84ToUtm48NMath(lon, lat);
	if (!Number.isFinite(easting) || !Number.isFinite(northing)) return null;
	return {
		easting,
		northing,
		formatted: `48N ${easting.toFixed(1)}E ${northing.toFixed(1)}N`,
	};
}

/** Deterministic fallback transition when raster tiles fail or go offline. */
export function nextBasemapOnTileError(
	current: OpenLayersBasemap,
): "osm" | "local" {
	if (current === "satellite") return "osm";
	return "local";
}

/** Nudges a WGS84 point by exact metre offsets along East (dx) and North (dy). */
export function nudgeByMeters(
	point: Coordinates,
	dxMeters: number,
	dyMeters: number,
): Coordinates {
	const metersPerDegLat = 111_320;
	const cosLat = Math.max(0.01, Math.cos((point.lat * Math.PI) / 180));
	const metersPerDegLon = metersPerDegLat * cosLat;
	const nextLat = Math.max(
		-89.99999,
		Math.min(89.99999, point.lat + dyMeters / metersPerDegLat),
	);
	const nextLon = Math.max(
		-180,
		Math.min(180, point.lon + dxMeters / metersPerDegLon),
	);
	return {
		lon: Number(nextLon.toFixed(7)),
		lat: Number(nextLat.toFixed(7)),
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
	cachedProj4 = (from, to, coords) => proj4Fn(from, to, coords);

	return {
		OlMap: olMapMod.default,
		View: olViewMod.default,
		TileLayer: tileLayerMod.default,
		VectorLayer: vectorLayerMod.default,
		XYZ: xyzSourceMod.default,
		VectorSource: vectorSourceMod.default,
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
		measureGroup: "Công cụ đo đạc",
		measureDistance: "Đo khoảng cách",
		measureArea: "Đo diện tích",
		clearMeasure: "Xóa đo",
		retry: "Thử lại",
		fallbackSatelliteToOsm: "Nền vệ tinh tạm gián đoạn — đã chuyển sang OSM.",
		fallbackOsmToLocal:
			"Nền ô lưới trực tuyến không tải được — đang hiển thị lớp vector nội bộ.",
		fallbackOffline: "Đang ngoại tuyến — đang hiển thị lớp vector nội bộ Huế.",
		sketchHint: "Nhấp đôi để kết thúc",
		distanceLabel: "Khoảng cách",
		areaLabel: "Diện tích",
		dragHint: "Kéo ghim trên bản đồ để đổi tọa độ",
		loading: "Đang tải OpenLayers…",
		credits:
			"OpenLayers · Esri World Imagery / OpenStreetMap · UTM 48N (Proj4js)",
	},
	en: {
		basemapGroup: "OpenLayers basemap",
		satellite: "Satellite",
		osm: "OSM",
		local: "Local",
		measureGroup: "Measurement tools",
		measureDistance: "Measure distance",
		measureArea: "Measure area",
		clearMeasure: "Clear",
		retry: "Retry",
		fallbackSatelliteToOsm: "Satellite tiles unavailable — switched to OSM.",
		fallbackOsmToLocal:
			"Online tiles unavailable — showing local Huế vector layers.",
		fallbackOffline: "Offline — showing local Huế vector layers.",
		sketchHint: "Double-click to finish",
		distanceLabel: "Distance",
		areaLabel: "Area",
		dragHint: "Drag the site pin to reposition",
		loading: "Loading OpenLayers…",
		credits:
			"OpenLayers · Esri World Imagery / OpenStreetMap · UTM 48N (Proj4js)",
	},
} as const;

/* --------------------------------------------------------------- component */

type FallbackReason = "satellite" | "osm" | "offline" | null;

type MeasurementReading = {
	kind: "distance" | "area";
	value: number;
	sketching: boolean;
};

export type OpenLayersCompareMapProps = {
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
	citySource: InstanceType<OpenLayersBundle["VectorSource"]>;
	roadsLayer: InstanceType<OpenLayersBundle["VectorLayer"]>;
	roadsSource: InstanceType<OpenLayersBundle["VectorSource"]>;
	radiusLayer: InstanceType<OpenLayersBundle["VectorLayer"]>;
	radiusSource: InstanceType<OpenLayersBundle["VectorSource"]>;
	pointsLayer: InstanceType<OpenLayersBundle["VectorLayer"]>;
	pointsSource: InstanceType<OpenLayersBundle["VectorSource"]>;
	measureLayer: InstanceType<OpenLayersBundle["VectorLayer"]>;
	measureSource: OlVectorSource<OlFeature<OlGeometry>>;
	pinLayer: InstanceType<OpenLayersBundle["VectorLayer"]>;
	pinSource: OlVectorSource<OlFeature<OlGeometry>>;
	translate: InstanceType<OpenLayersBundle["Translate"]>;
	modify: InstanceType<OpenLayersBundle["Modify"]>;
	draw: InstanceType<OpenLayersBundle["Draw"]> | null;
	loadedRoadsRef: GeoJSON.FeatureCollection | null;
};

const emptyCenters: Coordinates[] = [];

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
}: OpenLayersCompareMapProps) {
	const text = copy[locale];
	const targetRef = useRef<HTMLDivElement | null>(null);
	const runtimeRef = useRef<MapRuntime | null>(null);

	const [ready, setReady] = useState(false);
	const [basemap, setBasemap] = useState<OpenLayersBasemap>("satellite");
	const [basemapStatus, setBasemapStatus] =
		useState<OpenLayersBasemapStatus>("ok");
	const [fallbackReason, setFallbackReason] = useState<FallbackReason>(null);
	const [measureMode, setMeasureMode] = useState<MeasureMode>("none");
	const [measurement, setMeasurement] = useState<MeasurementReading | null>(
		null,
	);
	const [pointerCoords, setPointerCoords] = useState<Coordinates | null>(null);

	const basemapRef = useRef<OpenLayersBasemap>(basemap);
	basemapRef.current = basemap;
	const measureModeRef = useRef<MeasureMode>(measureMode);
	measureModeRef.current = measureMode;
	const tileErrorCountsRef = useRef<{ satellite: number; osm: number }>({
		satellite: 0,
		osm: 0,
	});
	const draggingPinRef = useRef(false);
	const handlersRef = useRef({ onCameraReady, onMovePin, onPick });
	handlersRef.current = { onCameraReady, onMovePin, onPick };
	const radiusKmRef = useRef(radiusKm);
	radiusKmRef.current = radiusKm;
	const initialViewRef = useRef({
		center: focus ?? centers[0] ?? DEFAULT_CENTER,
		zoom,
	});
	const lastFocusRef = useRef<string>("");

	const primaryCenter = centers[0] ?? focus ?? DEFAULT_CENTER;
	const activeCoords = pointerCoords ?? primaryCenter;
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

	const selectBasemap = useCallback((next: OpenLayersBasemap) => {
		tileErrorCountsRef.current = { satellite: 0, osm: 0 };
		setBasemap(next);
		setBasemapStatus("ok");
		setFallbackReason(null);
		const rt = runtimeRef.current;
		if (!rt) return;
		if (next === "satellite") rt.satelliteSource.refresh();
		if (next === "osm") rt.osmSource.refresh();
	}, []);

	const retrySatellite = useCallback(() => {
		selectBasemap("satellite");
	}, [selectBasemap]);

	const clearMeasurements = useCallback(() => {
		const rt = runtimeRef.current;
		rt?.measureSource.clear();
		setMeasureMode("none");
		setMeasurement(null);
	}, []);

	const toggleMeasureMode = useCallback((mode: "distance" | "area") => {
		setMeasureMode((current) => (current === mode ? "none" : mode));
	}, []);

	/* -------------------------------------------------------- map bootstrap */

	useEffect(() => {
		const container = targetRef.current;
		if (!container) return;
		let disposed = false;
		let resizeObserver: ResizeObserver | null = null;
		let handleOffline: (() => void) | null = null;

		void loadOpenLayers().then((ol) => {
			if (disposed || !targetRef.current) return;

			const satelliteSource = new ol.XYZ({
				url: ESRI_WORLD_IMAGERY_URL,
				maxZoom: 19,
				attributions: "Tiles © Esri",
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

			satelliteSource.on("tileloadend", () => {
				tileErrorCountsRef.current.satellite = 0;
			});
			satelliteSource.on("tileloaderror", () => {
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
				}
			});

			osmSource.on("tileloadend", () => {
				tileErrorCountsRef.current.osm = 0;
			});
			osmSource.on("tileloaderror", () => {
				if (basemapRef.current !== "osm") return;
				tileErrorCountsRef.current.osm += 1;
				if (tileErrorCountsRef.current.osm >= TILE_ERROR_FALLBACK_THRESHOLD) {
					tileErrorCountsRef.current.osm = 0;
					const next = nextBasemapOnTileError("osm");
					setBasemap(next);
					setBasemapStatus("fallback");
					setFallbackReason("osm");
				}
			});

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

			const pointsSource = new ol.VectorSource();
			const pointsLayer = new ol.VectorLayer({
				source: pointsSource,
				zIndex: 4,
			});

			const measureSource = new ol.VectorSource<OlFeature<OlGeometry>>();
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

			const pinSource = new ol.VectorSource<OlFeature<OlGeometry>>();
			const pinLayer = new ol.VectorLayer({
				source: pinSource,
				zIndex: 6,
			});

			const initialCenter = initialViewRef.current.center;
			lastFocusRef.current = `${initialCenter.lon},${initialCenter.lat}`;

			const view = new ol.View({
				center: ol.fromLonLat([initialCenter.lon, initialCenter.lat]),
				zoom: initialViewRef.current.zoom,
				minZoom: 8,
				maxZoom: 20,
			});

			const map = new ol.OlMap({
				target: container,
				controls: [],
				layers: [
					satelliteLayer,
					osmLayer,
					wardsLayer,
					cityLayer,
					roadsLayer,
					radiusLayer,
					pointsLayer,
					measureLayer,
					pinLayer,
				],
				view,
			});

			const translate = new ol.Translate({
				layers: [pinLayer],
				hitTolerance: 12,
			});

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

				// Keep the radius ring visually attached to the dragged pin.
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
			});

			translate.on("translateend", (event) => {
				draggingPinRef.current = false;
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
				if (geom instanceof ol.Polygon) {
					setMeasurement({
						kind: "area",
						value: ol.getArea(geom),
						sketching: false,
					});
				} else {
					setMeasurement({
						kind: "distance",
						value: ol.getLength(geom),
						sketching: false,
					});
				}
			});

			map.addInteraction(translate);
			map.addInteraction(modify);

			map.on("pointermove", (event) => {
				if (event.dragging && !draggingPinRef.current) return;
				const [lon, lat] = ol.toLonLat(event.coordinate);
				if (Number.isFinite(lon) && Number.isFinite(lat)) {
					setPointerCoords({ lon, lat });
				}
				const targetEl = map.getTargetElement();
				if (!targetEl) return;
				if (measureModeRef.current !== "none" || handlersRef.current.onPick) {
					targetEl.style.cursor = "crosshair";
				} else {
					const hitPin = map.hasFeatureAtPixel(event.pixel, {
						layerFilter: (candidate) => candidate === pinLayer,
						hitTolerance: 10,
					});
					targetEl.style.cursor = hitPin ? "grab" : "";
				}
			});

			map.on("singleclick", (event) => {
				if (measureModeRef.current !== "none" || draggingPinRef.current) return;
				const onPickHandler = handlersRef.current.onPick;
				if (!onPickHandler) return;
				const [lon, lat] = ol.toLonLat(event.coordinate);
				if (Number.isFinite(lon) && Number.isFinite(lat)) {
					onPickHandler({
						lon: Number(lon.toFixed(7)),
						lat: Number(lat.toFixed(7)),
					});
				}
			});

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
				citySource,
				roadsLayer,
				roadsSource,
				radiusLayer,
				radiusSource,
				pointsLayer,
				pointsSource,
				measureLayer,
				measureSource,
				pinLayer,
				pinSource,
				translate,
				modify,
				draw: null,
				loadedRoadsRef: null,
			};

			setReady(true);
			handlersRef.current.onCameraReady?.(camera);

			const cleanupLeave = () =>
				container.removeEventListener("pointerleave", handlePointerLeave);
			(map as unknown as { __cleanupLeave?: () => void }).__cleanupLeave =
				cleanupLeave;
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
				const leaveCleanup = (
					rt.map as unknown as { __cleanupLeave?: () => void }
				).__cleanupLeave;
				leaveCleanup?.();
				rt.map.setTarget(undefined);
				rt.map.dispose();
			}
		};
	}, []);

	/* ------------------------------------------------- basemap & styling sync */

	useEffect(() => {
		const rt = runtimeRef.current;
		if (!rt || !ready) return;
		const { ol } = rt;

		rt.satelliteLayer.setVisible(basemap === "satellite");
		rt.osmLayer.setVisible(basemap === "osm");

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
							? "rgba(56, 189, 248, 0.16)"
							: "rgba(23, 95, 193, 0.13)",
				}),
				stroke: new ol.Stroke({
					color: basemap === "satellite" ? "#38bdf8" : "#175fc1",
					width: 2.25,
				}),
			}),
		);
	}, [ready, basemap]);

	/* --------------------------------------------------------- focus syncing */

	useEffect(() => {
		const rt = runtimeRef.current;
		if (!rt || !ready || !focus) return;
		const key = `${focus.lon},${focus.lat}`;
		if (key === lastFocusRef.current) return;
		lastFocusRef.current = key;
		rt.view.setCenter(rt.ol.fromLonLat([focus.lon, focus.lat]));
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
		rt.roadsLayer.setVisible(showRoads);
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
	}, [ready, data.roads, layers.roads]);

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

		rt.pointsSource.clear();

		if (layers.pois && displayData.pois?.features.length) {
			const features = fmt.readFeatures(displayData.pois, {
				dataProjection: "EPSG:4326",
				featureProjection: "EPSG:3857",
			});
			for (const feature of features) feature.set("__layerKind", "poi");
			rt.pointsSource.addFeatures(features);
		}

		if (layers.companies && displayData.companies?.features.length) {
			const features = fmt.readFeatures(displayData.companies, {
				dataProjection: "EPSG:4326",
				featureProjection: "EPSG:3857",
			});
			for (const feature of features) feature.set("__layerKind", "company");
			rt.pointsSource.addFeatures(features);
		}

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
			rt.pointsLayer.setStyle((feature) =>
				feature.get("__layerKind") === "company" ? companyStyle : poiStyle,
			);
		}
	}, [ready, displayData, layers.pois, layers.companies, pointMode]);

	/* ------------------------------------------------ radius ring & site pin */

	useEffect(() => {
		const rt = runtimeRef.current;
		if (!rt || !ready) return;
		const { ol } = rt;
		const fmt = new ol.GeoJSONFormat();

		rt.radiusSource.clear();
		rt.pinSource.clear();

		centers.forEach((center, index) => {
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

			const projected = ol.fromLonLat([center.lon, center.lat]);
			const halo = new ol.Feature({
				geometry: new ol.CircleGeom(projected, 18),
			});
			halo.setStyle(
				new ol.Style({
					fill: new ol.Fill({ color: "rgba(20, 45, 67, 0.12)" }),
					stroke: new ol.Stroke({
						color: "rgba(255, 255, 255, 0.55)",
						width: 1,
					}),
				}),
			);
			rt.radiusSource.addFeature(halo);

			const letter = String.fromCharCode(65 + index + pinOffset);
			const pinFeature = new ol.Feature({
				geometry: new ol.Point(projected),
				pinIndex: index,
				letter,
			});
			pinFeature.setStyle(
				new ol.Style({
					image: new ol.CircleStyle({
						radius: 14,
						fill: new ol.Fill({ color: "#142d43" }),
						stroke: new ol.Stroke({ color: "#ffffff", width: 2.5 }),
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

		rt.translate.setActive(Boolean(onMovePin) && measureMode === "none");
	}, [ready, centers, radiusKm, pinOffset, onMovePin, measureMode]);

	/* ------------------------------------------------- measurement draw tool */

	useEffect(() => {
		const rt = runtimeRef.current;
		if (!rt || !ready) return;
		const { ol } = rt;

		if (rt.draw) {
			rt.map.removeInteraction(rt.draw);
			rt.draw = null;
		}

		rt.translate.setActive(Boolean(onMovePin) && measureMode === "none");
		rt.modify.setActive(measureMode === "none");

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
			const geom = event.feature.getGeometry();
			if (geom) {
				const value =
					measureMode === "area" ? ol.getArea(geom) : ol.getLength(geom);
				setMeasurement({ kind: measureMode, value, sketching: false });
			}
		});

		draw.on("drawabort", () => {
			detachChange();
		});

		rt.map.addInteraction(draw);
		rt.draw = draw;

		return () => {
			detachChange();
			rt.map.removeInteraction(draw);
			if (rt.draw === draw) rt.draw = null;
		};
	}, [ready, measureMode, onMovePin]);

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

	return (
		<div
			className="study-map ol-compare-map"
			role="group"
			aria-label={label}
			data-map-engine="openlayers"
			data-map-basemap={basemap}
			data-basemap-status={basemapStatus}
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
					aria-label={text.measureGroup}
				>
					<button
						type="button"
						aria-pressed={measureMode === "distance"}
						onClick={() => toggleMeasureMode("distance")}
					>
						{text.measureDistance}
					</button>
					<button
						type="button"
						aria-pressed={measureMode === "area"}
						onClick={() => toggleMeasureMode("area")}
					>
						{text.measureArea}
					</button>
					<button
						type="button"
						onClick={clearMeasurements}
						disabled={measureMode === "none" && measurement === null}
					>
						{text.clearMeasure}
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
					<button type="button" onClick={retrySatellite}>
						{text.retry}
					</button>
				</div>
			) : null}

			<div className="ol-compare-viewport">
				<div ref={targetRef} className="ol-compare-canvas" />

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

				<output className="ol-compare-coords-bar" aria-label="WGS84 & UTM 48N">
					<span className="ol-compare-coord-item">
						WGS84 {formatLatLng(activeCoords.lon, activeCoords.lat, 5)}
					</span>
					{utmReadout ? (
						<span className="ol-compare-coord-item ol-compare-coord-utm">
							UTM {utmReadout.formatted}
						</span>
					) : null}
				</output>
			</div>

			<p className="hue-map-credits">{text.credits}</p>
		</div>
	);
});
