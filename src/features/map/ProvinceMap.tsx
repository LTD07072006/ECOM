"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type {
	FeatureCollection,
	LineString,
	MultiPolygon,
	Point,
	Polygon,
} from "geojson";
import type {
	ExpressionSpecification,
	GeoJSONSource,
	LngLatBounds as LngLatBoundsType,
	Map as MapLibreMap,
	Popup as MapPopup,
	StyleSpecification,
} from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	indicatorLabel,
	qualityLabel,
	unitLabel,
} from "../../lib/i18n/data-labels";
import { useI18n } from "../../lib/i18n/provider";
import { safeSourceUrl } from "../../lib/source-url";
import type { DatasetMetadata, ProvinceMapData } from "../geography/types";
import type { CustomerNeedsFeatureProperties } from "./customer-needs-overlay";
import { disposeMap } from "./dispose-map";
import { scheduleWhenIdle } from "./idle-scheduler";
import {
	colorScale,
	type InfrastructureLayer,
	infrastructureKindColors,
	layerColor,
	mapCanvasColors,
	missingColor,
	type StatisticalLayer,
} from "./layers";
import type { MapBasemapProvider as BasemapProvider } from "./map-attribution";
import {
	type CommuneOverlayGeoJson,
	type CommuneOverlayProperties,
	computeProvinceRankMap,
	formatCoordinatesHud,
} from "./map-inspector";
import type { RetailPoint } from "./map-research";
import {
	curatedProvinceMicroLocations,
	type MicroLocationCategory,
	type MicroLocationPointProperties,
	type MicroZonePolygonProperties,
	type ProvinceRoadProperties,
	utilityKeys,
} from "./province-detail-locations";
import {
	communeBadge,
	type DistrictBoundary,
	type ProvinceDistrictProfile,
	toDistrictBoundaryGeoJson,
} from "./province-districts";
import { toCatchmentRingsGeoJson } from "./proximity";
import {
	formatWardMetric,
	type WardChoroplethFeatureProperties,
	type WardChoroplethMetric,
} from "./ward-choropleth";
import { loadBasemap, manageBasemap, osmAttribution } from "./wemap-basemap";

const provinceSource = "provinces";
const hatchLayer = "province-missing-hatch";
const fillLayer = "province-fill";
const outlineLayer = "province-outline";
const focusOutlineLayer = "province-focus-outline";
const districtSource = "selected-sub-area";
const districtFillLayer = "selected-sub-area-fill";
const catchmentSource = "site-catchment";
const streetBasemapSource = "osm-street-tiles";
const streetBasemapLayer = "street-basemap";
const airportLayer = "civil-airports";
const retailLayer = "retail-pilot-points";
const microLocationLayer = "province-micro-locations";
const zoneFootprintsSource = "province-zone-footprints";
const zoneBoundaryFillLayer = "province-zone-boundary-fill";
const zoneBoundaryLineLayer = "province-zone-boundary-line";
const buildingBlocksFillLayer = "province-building-blocks-fill";
const buildingBlocksLineLayer = "province-building-blocks-line";
const roadNetworkSource = "province-road-network";
const roadCasingLayer = "province-roads-casing";
const roadLineLayer = "province-roads-line";
const communeOverlayPolySource = "commune-overlay-polygons";
const communeOverlayPolyFillLayer = "commune-overlay-poly-fill";
const communeOverlayPolyLineLayer = "commune-overlay-poly-line";
const communeOverlayPointSource = "commune-overlay-points";
const communeOverlayPointLayer = "commune-overlay-point-circles";
const wardChoroplethPolySource = "ward-choropleth-polygons";
const wardChoroplethPolyFillLayer = "ward-choropleth-poly-fill";
const wardChoroplethPolyLineLayer = "ward-choropleth-poly-line";
const wardChoroplethPointSource = "ward-choropleth-points";
const wardChoroplethPointLayer = "ward-choropleth-point-circles";
const customerNeedsSource = "customer-needs-overlay";
const customerNeedsHaloLayer = "customer-needs-halo";
const customerNeedsCirclesLayer = "customer-needs-circles";
const hatchPatternId = "missing-hatch";

type HoverInspectorData = {
	badge?: string;
	title: string;
	subtitle?: string;
	metric?: string;
	meta?: string;
};

const maplibrePromise =
	typeof window !== "undefined" ? import("maplibre-gl") : null;

type ProvinceMapApiResponse = {
	data: Omit<ProvinceMapData, "dataset">;
	meta: { dataset: DatasetMetadata | null };
};

let cachedProvinceMap: {
	expiresAt: number;
	payload: ProvinceMapApiResponse;
} | null = null;
const CLIENT_PROVINCE_MAP_TTL_MS = 5 * 60_000;

function isRetailHit(view: MapLibreMap, point: { x: number; y: number }) {
	return (
		view.getLayoutProperty(retailLayer, "visibility") === "visible" &&
		view.queryRenderedFeatures([point.x, point.y], { layers: [retailLayer] })
			.length > 0
	);
}

function createHatchPatternData(): {
	width: number;
	height: number;
	data: Uint8ClampedArray;
} {
	const size = 8;
	const canvas = document.createElement("canvas");
	canvas.width = size;
	canvas.height = size;
	const ctx = canvas.getContext("2d");
	if (!ctx) {
		return {
			width: size,
			height: size,
			data: new Uint8ClampedArray(size * size * 4),
		};
	}
	ctx.fillStyle = mapCanvasColors.ground;
	ctx.fillRect(0, 0, size, size);
	ctx.strokeStyle = mapCanvasColors.ink;
	ctx.lineWidth = 1.4;
	ctx.beginPath();
	ctx.moveTo(-1, size - 1);
	ctx.lineTo(size - 1, -1);
	ctx.moveTo(0, size);
	ctx.lineTo(size, 0);
	ctx.moveTo(1, size + 1);
	ctx.lineTo(size + 1, 1);
	ctx.stroke();
	const imageData = ctx.getImageData(0, 0, size, size);
	return {
		width: imageData.width,
		height: imageData.height,
		data: imageData.data,
	};
}

export type FocusedMicroLocation = MicroLocationPointProperties & {
	longitude: number;
	latitude: number;
};

// Keep the full north–south extent in view on short desktop screens, while
// preserving the larger canvas for panning and province detail.
function countryPadding(canvas: HTMLElement) {
	const margin = 16;
	if (!window.matchMedia("(min-width: 64rem)").matches) return margin;
	const rect = canvas.getBoundingClientRect();
	const belowFold = Math.max(
		0,
		rect.bottom + window.scrollY - window.innerHeight,
	);
	return {
		top: margin,
		right: margin,
		left: margin,
		bottom: margin + Math.min(belowFold, rect.height * 0.4),
	};
}

export function ProvinceMap({
	selectedId,
	hoveredId = null,
	onHoverProvince,
	shortlistIds = [],
	regionIds = [],
	onSelect,
	layer,
	matchIds,
	infrastructure,
	retailPoints,
	focusedRetailPoint,
	onRetailSelect,
	microLocations = null,
	zoneFootprints = null,
	roadNetwork = null,
	focusedLocation = null,
	catchment,
	onSiteSelect,
	district = null,
	onResetProvince,
	customerNeeds = null,
	wardChoropleth = null,
	communeOverlay = null,
	wardMetric = "off",
	onWardMetricChange,
	microCategoryFilter = "all",
	onCategoryFilterChange,
	microCounts = null,
	onSelectDistrictById,
}: {
	selectedId: string | null;
	hoveredId?: string | null;
	onHoverProvince?: (id: string | null) => void;
	shortlistIds?: string[];
	regionIds?: string[];
	onSelect: (id: string) => void;
	layer: StatisticalLayer | null;
	matchIds: string[] | null;
	infrastructure: InfrastructureLayer | null;
	retailPoints?: FeatureCollection<Point, { id: string }> | null;
	focusedRetailPoint?: RetailPoint | null;
	onRetailSelect?: (id: string) => void;
	microLocations?: FeatureCollection<
		Point,
		MicroLocationPointProperties
	> | null;
	zoneFootprints?: FeatureCollection<
		Polygon,
		MicroZonePolygonProperties
	> | null;
	roadNetwork?: FeatureCollection<LineString, ProvinceRoadProperties> | null;
	focusedLocation?: FocusedMicroLocation | null;
	catchment?: ReturnType<typeof toCatchmentRingsGeoJson>;
	onSiteSelect?: (selection: FocusedMicroLocation | null) => void;
	district?: ProvinceDistrictProfile | null;
	onResetProvince?: () => void;
	customerNeeds?: FeatureCollection<
		Point,
		CustomerNeedsFeatureProperties
	> | null;
	wardChoropleth?: {
		polygons: FeatureCollection<
			Polygon | MultiPolygon,
			WardChoroplethFeatureProperties
		>;
		points: FeatureCollection<Point, WardChoroplethFeatureProperties>;
	} | null;
	communeOverlay?: CommuneOverlayGeoJson | null;
	wardMetric?: WardChoroplethMetric;
	onWardMetricChange?: (metric: WardChoroplethMetric) => void;
	microCategoryFilter?: "all" | MicroLocationCategory;
	onCategoryFilterChange?: (category: "all" | MicroLocationCategory) => void;
	microCounts?: Record<MicroLocationCategory, number> | null;
	onSelectDistrictById?: (id: string) => void;
}) {
	const { locale, t, formatNumber } = useI18n();
	const siteSelect = useRef(onSiteSelect);
	const retailSelect = useRef(onRetailSelect);
	const selectDistrictRef = useRef(onSelectDistrictById);
	const onHoverProvinceRef = useRef(onHoverProvince);
	retailSelect.current = onRetailSelect;
	siteSelect.current = onSiteSelect;
	selectDistrictRef.current = onSelectDistrictById;
	onHoverProvinceRef.current = onHoverProvince;
	const tRef = useRef(t);
	tRef.current = t;
	const localeRef = useRef(locale);
	localeRef.current = locale;
	const formatNumberRef = useRef(formatNumber);
	formatNumberRef.current = formatNumber;
	const layerRef = useRef(layer);
	layerRef.current = layer;
	const rankMap = useMemo(() => computeProvinceRankMap(layer), [layer]);
	const rankMapRef = useRef(rankMap);
	rankMapRef.current = rankMap;
	const container = useRef<HTMLDivElement>(null);
	const mapRef = useRef<MapLibreMap | null>(null);
	const dataStyleApplied = useRef(false);
	const popupCtorRef = useRef<typeof MapPopup | null>(null);
	const boundsCtorRef = useRef<typeof LngLatBoundsType | null>(null);
	const featuresRef = useRef<ProvinceMapData["features"]>([]);
	const userMoved = useRef(false);
	const countryBoundsRef = useRef<LngLatBoundsType | null>(null);
	const previousSelectedIds = useRef<string[]>([]);
	const previousHoveredId = useRef<string | null>(null);
	const mapHoveredProvinceRef = useRef<string | null>(null);
	const onSelectRef = useRef(onSelect);
	onSelectRef.current = onSelect;
	const popupRef = useRef<MapPopup | null>(null);
	const retailPopupRef = useRef<MapPopup | null>(null);
	const [basemapProvider, setBasemapProvider] =
		useState<BasemapProvider | null>(null);
	const retryStreets = useRef<(() => void) | null>(null);
	const [streetMode, setStreetMode] = useState(true);
	const [showCommunes, setShowCommunes] = useState(true);
	const [showRoads, setShowRoads] = useState(true);
	const [hoverInfo, setHoverInfo] = useState<HoverInspectorData | null>(null);
	const [coordsHud, setCoordsHud] = useState<{
		lng: number;
		lat: number;
		zoom: number;
	} | null>(null);
	const [mapRetry, setMapRetry] = useState(0);
	const [status, setStatus] = useState<
		"loading" | "empty" | "unavailable" | "ready"
	>("loading");
	const [painted, setPainted] = useState(false);
	const visibleStatus = status === "ready" && !painted ? "loading" : status;

	const openMicroLocationPopup = useCallback(
		(
			view: MapLibreMap,
			PopupClass: typeof MapPopup,
			item: MicroLocationPointProperties & { blockLabel?: string },
			longitude: number,
			latitude: number,
		) => {
			const content = document.createElement("div");
			content.className = "airport-popup micro-location-popup";

			const badge = document.createElement("span");
			badge.className = `micro-popup-badge ${item.category}`;
			badge.textContent =
				item.category === "industrial_zone"
					? t("micro.badgeIndustrial")
					: item.category === "residential_zone"
						? t("micro.badgeResidential")
						: t("micro.badgeLogistics");

			const title = document.createElement("strong");
			const displayTitle =
				item.blockLabel && item.blockLabel !== item.name
					? item.blockLabel
					: item.code
						? `${item.name} (${item.code})`
						: item.name;
			title.textContent = displayTitle;

			const district = document.createElement("p");
			district.className = "micro-popup-district";
			district.textContent = `${item.district} · ${item.province}`;

			const scale = document.createElement("p");
			scale.textContent = item.scaleSummary;

			const highlight = document.createElement("p");
			highlight.textContent = item.highlightMetric;

			const fit = document.createElement("p");
			fit.className = "micro-popup-fit";
			fit.textContent = item.targetFit;

			content.append(badge, title, district, scale, highlight, fit);
			if (item.category === "industrial_zone") {
				const heading = document.createElement("strong");
				heading.textContent = t("site.specs");
				const list = document.createElement("dl");
				list.className = "site-specs";
				const specs = curatedProvinceMicroLocations.find(
					({ id }) => id === item.id,
				)?.utilitySpecs;
				for (const key of utilityKeys) {
					const label = document.createElement("dt");
					const value = document.createElement("dd");
					label.textContent = t(`site.${key}`);
					const raw = specs?.[key];
					value.textContent =
						typeof raw === "number"
							? formatNumber(raw)
							: (raw ?? t("district.missing"));
					list.append(label, value);
				}
				content.append(heading, list);
			}

			const url = typeof item.url === "string" ? safeSourceUrl(item.url) : null;
			if (url) {
				const source = document.createElement("a");
				source.textContent = t("infra.sourceRecord");
				source.href = url;
				source.target = "_blank";
				source.rel = "noopener noreferrer";
				content.append(source);
			}
			popupRef.current?.remove();
			popupRef.current = new PopupClass({ maxWidth: "295px" })
				.setLngLat([longitude, latitude])
				.setDOMContent(content)
				.addTo(view);
		},
		[t, formatNumber],
	);
	const openPopupRef = useRef(openMicroLocationPopup);
	openPopupRef.current = openMicroLocationPopup;

	useEffect(() => {
		const request = new AbortController();
		let map: MapLibreMap | null = null;
		let removeLifecycleListeners: (() => void) | undefined;
		let resizeObserver: ResizeObserver | null = null;
		let resizeFrame: number | null = null;
		let removePaintListener: (() => void) | undefined;
		setStatus("loading");
		setPainted(false);
		dataStyleApplied.current = false;

		async function mountMap() {
			const freshCache =
				!mapRetry &&
				cachedProvinceMap &&
				cachedProvinceMap.expiresAt > Date.now()
					? cachedProvinceMap.payload
					: null;
			const [result, maplibre] = await Promise.all([
				freshCache
					? Promise.resolve(freshCache)
					: fetch("/api/map/provinces", {
							cache: mapRetry ? "reload" : "default",
							signal: request.signal,
						}).then(async (response) => {
							if (!response.ok) throw new Error("Boundary request failed");
							return (await response.json()) as ProvinceMapApiResponse;
						}),
				maplibrePromise ?? import("maplibre-gl"),
			]);
			if (request.signal.aborted || !container.current) return;
			if (
				result?.data?.type !== "FeatureCollection" ||
				!Array.isArray(result.data.features)
			)
				throw new Error("Invalid province collection");
			if (!result.meta.dataset || !result.data.features.length) {
				setStatus("empty");
				return;
			}

			const {
				LngLatBounds,
				Map: MapView,
				NavigationControl,
				Popup,
				ScaleControl,
				setWorkerUrl,
			} = maplibre;
			if (request.signal.aborted || !container.current) return;
			popupCtorRef.current = Popup;
			boundsCtorRef.current = LngLatBounds;
			featuresRef.current = result.data.features;

			setWorkerUrl(
				new URL(
					"maplibre-gl/dist/maplibre-gl-worker.mjs",
					import.meta.url,
				).toString(),
			);
			const bounds = new LngLatBounds();
			for (const feature of result.data.features) {
				if (
					!feature.properties?.id ||
					!feature.properties.code ||
					!feature.properties.name ||
					(feature.geometry?.type !== "MultiPolygon" &&
						feature.geometry?.type !== "Polygon")
				)
					throw new Error("Invalid province feature");
				const polygons =
					feature.geometry.type === "MultiPolygon"
						? feature.geometry.coordinates
						: [feature.geometry.coordinates];
				if (!polygons.length) throw new Error("Empty geometry");
				for (const polygon of polygons) {
					if (!polygon.length) throw new Error("Empty polygon");
					for (const ring of polygon) {
						if (ring.length < 4) throw new Error("Invalid ring");
						for (const [longitude, latitude] of ring) {
							if (
								!Number.isFinite(longitude) ||
								!Number.isFinite(latitude) ||
								Math.abs(latitude) > 90 ||
								Math.abs(longitude) > 180
							)
								throw new Error("Invalid coordinate");
							if (ring === polygon[0]) bounds.extend([longitude, latitude]);
						}
					}
				}
			}
			countryBoundsRef.current = bounds;

			const inlineStyle = (): StyleSpecification => ({
				version: 8,
				sources: {
					[streetBasemapSource]: {
						type: "raster",
						tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
						tileSize: 256,
						maxzoom: 19,
						attribution: osmAttribution,
					},
				},
				layers: [
					{
						id: "water",
						type: "background",
						paint: { "background-color": "#132e2c" },
					},
					{
						id: streetBasemapLayer,
						type: "raster",
						source: streetBasemapSource,
						layout: { visibility: "none" },
						paint: {
							"raster-opacity": 1,
							"raster-fade-duration": 150,
						},
					},
				],
			});
			const { style: mapStyle, provider } = await loadBasemap(
				request.signal,
				inlineStyle,
				4_000,
			);
			setBasemapProvider(provider);
			if (request.signal.aborted || !container.current) return;

			const reducedMotion = window.matchMedia(
				"(prefers-reduced-motion: reduce)",
			).matches;
			const transitionMs = reducedMotion ? 0 : 180;

			const view = new MapView({
				container: container.current,
				style: mapStyle,
				bounds,
				// A fixed geographic maxBounds forces an excessive minimum zoom on wide canvases.
				fitBoundsOptions: {
					padding: countryPadding(container.current),
					duration: 0,
				},
				maxZoom: 18,
				dragRotate: false,
				renderWorldCopies: false,
				attributionControl: false,
			});
			map = view;
			mapRef.current = view;
			retryStreets.current = manageBasemap(
				view,
				{ style: mapStyle, provider },
				inlineStyle,
				setBasemapProvider,
			);
			view.touchZoomRotate.disableRotation();
			userMoved.current = false;
			view.on("movestart", (event) => {
				if (event.originalEvent) {
					userMoved.current = true;
				}
			});
			if (typeof ResizeObserver !== "undefined" && container.current) {
				let width = container.current.clientWidth;
				let height = container.current.clientHeight;
				let viewportHeight = window.innerHeight;
				const resize = () => {
					if (request.signal.aborted || mapRef.current !== view) return;
					const nextWidth = container.current?.clientWidth ?? 0;
					const nextHeight = container.current?.clientHeight ?? 0;
					if (
						!nextWidth ||
						!nextHeight ||
						(width === nextWidth &&
							height === nextHeight &&
							viewportHeight === window.innerHeight)
					)
						return;
					viewportHeight = window.innerHeight;
					width = nextWidth;
					height = nextHeight;
					if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
					resizeFrame = requestAnimationFrame(() => {
						resizeFrame = null;
						if (request.signal.aborted || mapRef.current !== view) return;
						view.resize();
						if (!userMoved.current)
							view.fitBounds(bounds, {
								padding: countryPadding(view.getContainer()),
								duration: 0,
							});
					});
				};
				resizeObserver = new ResizeObserver(resize);
				resizeObserver.observe(container.current);
				window.addEventListener("resize", resize, { signal: request.signal });
			}
			let initialized = false;
			removeLifecycleListeners = () => {
				view.off("style.load", handleMapLifecycle);
				view.off("load", handleMapLifecycle);
			};
			const initializeLayers = () => {
				if (
					initialized ||
					request.signal.aborted ||
					!container.current ||
					mapRef.current !== view
				)
					return;
				// A parsed style is sufficient for adding our GeoJSON. External
				// basemap tiles must not hold the analytical layers in loading.
				if (!view.getStyle()) return;
				try {
					if (!view.hasImage(hatchPatternId)) {
						view.addImage(hatchPatternId, createHatchPatternData());
					}
					view.addSource(provinceSource, {
						type: "geojson",
						data: result.data,
						promoteId: "id",
					});
					view.addLayer({
						id: hatchLayer,
						type: "fill",
						source: provinceSource,
						paint: {
							"fill-pattern": hatchPatternId,
							"fill-opacity": 0,
						},
					});
					view.addLayer({
						id: fillLayer,
						type: "fill",
						source: provinceSource,
						paint: {
							"fill-color": mapCanvasColors.ground,
							"fill-opacity": 0.92,
							"fill-color-transition": { duration: transitionMs, delay: 0 },
							"fill-opacity-transition": { duration: transitionMs, delay: 0 },
						},
					});
					view.addLayer({
						id: outlineLayer,
						type: "line",
						source: provinceSource,
						paint: {
							"line-color": mapCanvasColors.ink,
							"line-width": [
								"case",
								["boolean", ["feature-state", "selected"], false],
								3.2,
								2,
							],
						},
					});
					view.addLayer({
						id: focusOutlineLayer,
						type: "line",
						source: provinceSource,
						paint: {
							"line-color": mapCanvasColors.selectedStroke,
							"line-width": [
								"case",
								[
									"any",
									["boolean", ["feature-state", "selected"], false],
									["boolean", ["feature-state", "hovered"], false],
								],
								2.8,
								0,
							],
						},
					});

					// Zone Master-Plan Footprints & Building Blocks (KCN & Khu dân cư)
					view.addSource(zoneFootprintsSource, {
						type: "geojson",
						data: { type: "FeatureCollection", features: [] },
					});
					view.addLayer({
						id: zoneBoundaryFillLayer,
						type: "fill",
						source: zoneFootprintsSource,
						filter: ["==", ["get", "featureKind"], "zone_boundary"],
						layout: { visibility: "none" },
						paint: {
							"fill-color": [
								"match",
								["get", "category"],
								"industrial_zone",
								"#e8590c",
								"residential_zone",
								"#099268",
								"#f08c00",
							],
							"fill-opacity": 0.06,
						},
					});
					view.addLayer({
						id: zoneBoundaryLineLayer,
						type: "line",
						source: zoneFootprintsSource,
						filter: ["==", ["get", "featureKind"], "zone_boundary"],
						layout: { visibility: "none" },
						paint: {
							"line-color": [
								"match",
								["get", "category"],
								"industrial_zone",
								"#d9480f",
								"residential_zone",
								"#087f5b",
								"#e67700",
							],
							"line-width": 2.8,
							"line-dasharray": [3, 1.5],
						},
					});
					view.addLayer({
						id: buildingBlocksFillLayer,
						type: "fill",
						source: zoneFootprintsSource,
						filter: ["==", ["get", "featureKind"], "building_block"],
						layout: { visibility: "none" },
						paint: {
							"fill-color": [
								"match",
								["get", "category"],
								"industrial_zone",
								"#e8590c",
								"residential_zone",
								"#0ca678",
								"#f08c00",
							],
							"fill-opacity": 0.84,
						},
					});
					view.addLayer({
						id: buildingBlocksLineLayer,
						type: "line",
						source: zoneFootprintsSource,
						filter: ["==", ["get", "featureKind"], "building_block"],
						layout: { visibility: "none" },
						paint: {
							"line-color": "#121c1a",
							"line-width": 1.2,
						},
					});

					// Province Road Network (Expressways, Arterials & Internal Zone Streets)
					view.addSource(roadNetworkSource, {
						type: "geojson",
						data: { type: "FeatureCollection", features: [] },
					});
					view.addLayer({
						id: roadCasingLayer,
						type: "line",
						source: roadNetworkSource,
						layout: {
							visibility: "none",
							"line-cap": "round",
							"line-join": "round",
						},
						paint: {
							"line-color": "#121c1a",
							"line-width": [
								"match",
								["get", "roadClass"],
								"highway",
								6.5,
								"arterial",
								4.4,
								2.6,
							],
							"line-opacity": 0.92,
						},
					});
					view.addLayer({
						id: roadLineLayer,
						type: "line",
						source: roadNetworkSource,
						layout: {
							visibility: "none",
							"line-cap": "round",
							"line-join": "round",
						},
						paint: {
							"line-color": [
								"match",
								["get", "roadClass"],
								"highway",
								"#fab005",
								"arterial",
								"#fd7e14",
								"#ffffff",
							],
							"line-width": [
								"match",
								["get", "roadClass"],
								"highway",
								4,
								"arterial",
								2.5,
								1.4,
							],
							"line-opacity": 0.98,
						},
					});

					view.addSource(airportLayer, {
						type: "geojson",
						data: { type: "FeatureCollection", features: [] },
					});
					view.addLayer({
						id: airportLayer,
						type: "circle",
						source: airportLayer,
						layout: { visibility: "none" },
						paint: {
							"circle-radius": 5.5,
							"circle-color": [
								"match",
								["get", "kind"],
								"airport",
								infrastructureKindColors.airport,
								"seaport",
								infrastructureKindColors.seaport,
								"industrial_park",
								infrastructureKindColors.industrial_park,
								"icd",
								infrastructureKindColors.icd,
								"expressway_node",
								infrastructureKindColors.expressway_node,
								infrastructureKindColors.airport,
							],
							"circle-stroke-color": mapCanvasColors.surface,
							"circle-stroke-width": 1.5,
						},
					});
					view.addSource(microLocationLayer, {
						type: "geojson",
						data: { type: "FeatureCollection", features: [] },
					});
					view.addLayer({
						id: microLocationLayer,
						type: "circle",
						source: microLocationLayer,
						layout: { visibility: "none" },
						paint: {
							"circle-radius": [
								"match",
								["get", "category"],
								"industrial_zone",
								7.5,
								"residential_zone",
								7.5,
								6.8,
							],
							"circle-color": [
								"match",
								["get", "category"],
								"industrial_zone",
								"#f78154",
								"residential_zone",
								"#2ec4b6",
								"logistics_hub",
								"#ffd166",
								"#f78154",
							],
							"circle-stroke-color": "#ffffff",
							"circle-stroke-width": 2.2,
						},
					});

					view.addSource(retailLayer, {
						type: "geojson",
						data: { type: "FeatureCollection", features: [] },
					});
					view.addLayer({
						id: retailLayer,
						type: "circle",
						source: retailLayer,
						layout: { visibility: "none" },
						paint: {
							"circle-radius": [
								"interpolate",
								["linear"],
								["zoom"],
								5,
								5,
								12,
								8,
							],
							"circle-color": "#87324e",
							"circle-stroke-color": mapCanvasColors.surface,
							"circle-stroke-width": 2,
						},
					});
					view.on("click", retailLayer, (event) => {
						const id = event.features?.[0]?.properties.id;
						if (typeof id === "string") retailSelect.current?.(id);
					});

					view.addSource(communeOverlayPolySource, {
						type: "geojson",
						data: { type: "FeatureCollection", features: [] },
					});
					view.addLayer(
						{
							id: communeOverlayPolyFillLayer,
							type: "fill",
							source: communeOverlayPolySource,
							layout: { visibility: "none" },
							paint: {
								"fill-color": "#086b60",
								"fill-opacity": 0.04,
							},
						},
						microLocationLayer,
					);
					view.addLayer(
						{
							id: communeOverlayPolyLineLayer,
							type: "line",
							source: communeOverlayPolySource,
							layout: { visibility: "none" },
							paint: {
								"line-color": "#0f5257",
								"line-width": [
									"interpolate",
									["linear"],
									["zoom"],
									8,
									0.7,
									13,
									1.5,
								],
								"line-dasharray": [3, 2],
								"line-opacity": 0.65,
							},
						},
						microLocationLayer,
					);
					view.addSource(communeOverlayPointSource, {
						type: "geojson",
						data: { type: "FeatureCollection", features: [] },
					});
					view.addLayer(
						{
							id: communeOverlayPointLayer,
							type: "circle",
							source: communeOverlayPointSource,
							layout: { visibility: "none" },
							paint: {
								"circle-radius": [
									"interpolate",
									["linear"],
									["zoom"],
									8,
									3.2,
									12,
									5.5,
									15,
									7.5,
								],
								"circle-color": "#086b60",
								"circle-opacity": 0.72,
								"circle-stroke-color": "#ffffff",
								"circle-stroke-width": 1.3,
							},
						},
						microLocationLayer,
					);

					const openCommunePopup = (
						props: CommuneOverlayProperties,
						lng: number,
						lat: number,
					) => {
						const isVi = localeRef.current === "vi";
						const fmt = formatNumberRef.current;
						const content = document.createElement("div");
						content.className = "airport-popup micro-location-popup";
						const title = document.createElement("strong");
						title.textContent = isVi
							? props.nameVi || props.nameEn
							: props.nameEn || props.nameVi;
						content.append(title);
						const popNum =
							props.population !== null && props.population !== undefined
								? Number(props.population)
								: Number.NaN;
						const densNum =
							props.density !== null && props.density !== undefined
								? Number(props.density)
								: Number.NaN;
						const urbanNum =
							props.urbanization !== null && props.urbanization !== undefined
								? Number(props.urbanization)
								: Number.NaN;
						if (Number.isFinite(popNum)) {
							const p = document.createElement("p");
							p.textContent = `${isVi ? "Dân số" : "Population"}: ${fmt(popNum)}`;
							content.append(p);
						}
						if (Number.isFinite(densNum)) {
							const p = document.createElement("p");
							p.textContent = `${isVi ? "Mật độ" : "Density"}: ${fmt(densNum)} /km²`;
							content.append(p);
						}
						if (Number.isFinite(urbanNum)) {
							const p = document.createElement("p");
							p.textContent = `${isVi ? "Cụm đô thị" : "Urban share"}: ${fmt(urbanNum)}%`;
							content.append(p);
						}
						popupRef.current?.remove();
						popupRef.current = new Popup({ maxWidth: "240px" })
							.setLngLat([lng, lat])
							.setDOMContent(content)
							.addTo(view);
					};

					for (const communeLayer of [
						communeOverlayPolyFillLayer,
						communeOverlayPointLayer,
					]) {
						view.on("click", communeLayer, (event) => {
							const feature = event.features?.[0];
							if (!feature) return;
							const props =
								feature.properties as unknown as CommuneOverlayProperties;
							if (typeof props.id === "string") {
								selectDistrictRef.current?.(props.id);
							}
							openCommunePopup(props, event.lngLat.lng, event.lngLat.lat);
						});
					}

					view.addSource(wardChoroplethPolySource, {
						type: "geojson",
						data: { type: "FeatureCollection", features: [] },
					});
					view.addLayer(
						{
							id: wardChoroplethPolyFillLayer,
							type: "fill",
							source: wardChoroplethPolySource,
							layout: { visibility: "none" },
							paint: {
								"fill-color": ["get", "color"],
								"fill-opacity": 0.72,
							},
						},
						microLocationLayer,
					);
					view.addLayer(
						{
							id: wardChoroplethPolyLineLayer,
							type: "line",
							source: wardChoroplethPolySource,
							layout: { visibility: "none" },
							paint: {
								"line-color": "#142d43",
								"line-width": 1.1,
								"line-opacity": 0.7,
							},
						},
						microLocationLayer,
					);
					view.addSource(wardChoroplethPointSource, {
						type: "geojson",
						data: { type: "FeatureCollection", features: [] },
					});
					view.addLayer({
						id: wardChoroplethPointLayer,
						type: "circle",
						source: wardChoroplethPointSource,
						layout: { visibility: "none" },
						paint: {
							"circle-radius": [
								"interpolate",
								["linear"],
								["get", "score"],
								0,
								8,
								100,
								19,
							],
							"circle-color": ["get", "color"],
							"circle-opacity": 0.86,
							"circle-stroke-color": "#142d43",
							"circle-stroke-width": 1.6,
						},
					});

					const openWardPopup = (
						props: WardChoroplethFeatureProperties,
						lng: number,
						lat: number,
					) => {
						const isVi = localeRef.current === "vi";
						const metricLabel =
							props.metric === "density"
								? isVi
									? "Mật độ dân số"
									: "Population density"
								: props.metric === "urbanization"
									? isVi
										? "Dân số trong cụm đô thị · ước tính GHSL 2025"
										: "Urban cluster share · GHSL 2025 estimate"
									: isVi
										? "Sức mua tiêu dùng"
										: "Purchasing power";
						const content = document.createElement("div");
						content.className = "airport-popup micro-location-popup";
						const title = document.createElement("strong");
						title.textContent = isVi
							? props.nameVi || props.nameEn
							: props.nameEn || props.nameVi;
						const metricLine = document.createElement("p");
						metricLine.textContent =
							metricLabel +
							": " +
							(formatWardMetric(props, isVi) ??
								tRef.current("layers.unavailable"));
						content.append(title, metricLine);
						const popNum =
							props.population !== null && props.population !== undefined
								? Number(props.population)
								: Number.NaN;
						if (Number.isFinite(popNum)) {
							const popLine = document.createElement("p");
							popLine.textContent = `${isVi ? "Dân số" : "Population"}: ${popNum.toLocaleString(isVi ? "vi-VN" : "en-US")}`;
							content.append(popLine);
						}
						popupRef.current?.remove();
						popupRef.current = new Popup({ maxWidth: "240px" })
							.setLngLat([lng, lat])
							.setDOMContent(content)
							.addTo(view);
					};

					for (const wardLayer of [
						wardChoroplethPolyFillLayer,
						wardChoroplethPointLayer,
					]) {
						view.on("click", wardLayer, (event) => {
							const feature = event.features?.[0];
							if (!feature) return;
							const props =
								feature.properties as unknown as WardChoroplethFeatureProperties;
							if (typeof props.id === "string") {
								selectDistrictRef.current?.(props.id);
							}
							openWardPopup(props, event.lngLat.lng, event.lngLat.lat);
						});
					}

					view.addSource(customerNeedsSource, {
						type: "geojson",
						data: { type: "FeatureCollection", features: [] },
					});
					view.addLayer({
						id: customerNeedsHaloLayer,
						type: "circle",
						source: customerNeedsSource,
						layout: { visibility: "none" },
						paint: {
							"circle-radius": [
								"interpolate",
								["linear"],
								["get", "totalSampleSize"],
								20,
								17,
								300,
								32,
							],
							"circle-color": ["get", "color"],
							"circle-opacity": 0.22,
						},
					});
					view.addLayer({
						id: customerNeedsCirclesLayer,
						type: "circle",
						source: customerNeedsSource,
						layout: { visibility: "none" },
						paint: {
							"circle-radius": [
								"interpolate",
								["linear"],
								["get", "totalSampleSize"],
								20,
								11,
								300,
								24,
							],
							"circle-color": ["get", "color"],
							"circle-opacity": 0.85,
							"circle-stroke-color": "#ffffff",
							"circle-stroke-width": 2.2,
						},
					});
					view.on("click", customerNeedsCirclesLayer, (event) => {
						const feature = event.features?.[0];
						if (!feature || feature.geometry.type !== "Point") return;
						const props =
							feature.properties as unknown as CustomerNeedsFeatureProperties;
						const [lng, lat] = feature.geometry.coordinates;
						const isVi = localeRef.current === "vi";
						const content = document.createElement("div");
						content.className = "airport-popup customer-needs-popup";
						const rate = props.avgUnmetNeedsRate.toLocaleString(
							isVi ? "vi-VN" : "en-US",
							{ minimumFractionDigits: 1, maximumFractionDigits: 1 },
						);
						const sample = props.totalSampleSize.toLocaleString(
							isVi ? "vi-VN" : "en-US",
						);
						const title = document.createElement("strong");
						title.textContent = isVi
							? `${props.provinceName} (${rate}% nhu cầu chưa đáp ứng)`
							: `${props.provinceName} (${rate}% unmet needs)`;
						const statsLine = document.createElement("p");
						statsLine.textContent = isVi
							? `n=${sample} · ${props.wardCount} cụm/phường · ${props.topChannel ?? "—"}`
							: `n=${sample} · ${props.wardCount} wards · ${props.topChannel ?? "—"}`;
						const wtpLine = document.createElement("p");
						wtpLine.textContent = `WTP: ${props.topWtpBand ?? "—"}`;
						const link = document.createElement("a");
						link.href = "/customer-research";
						link.textContent = isVi
							? "Mở Nghiên cứu khách hàng →"
							: "Open Customer Research →";
						content.append(title, statsLine, wtpLine);
						if (props.topPainPoint) {
							const pain = document.createElement("p");
							pain.textContent = props.topPainPoint;
							content.append(pain);
						}
						content.append(link);
						popupRef.current?.remove();
						popupRef.current = new Popup({ maxWidth: "260px" })
							.setLngLat([lng, lat])
							.setDOMContent(content)
							.addTo(view);
					});

					view.on("click", microLocationLayer, (event) => {
						if (isRetailHit(view, event.point)) return;
						const feature = event.features?.[0];
						if (!feature || feature.geometry.type !== "Point") return;
						const item =
							feature.properties as unknown as MicroLocationPointProperties;
						const [longitude, latitude] = feature.geometry.coordinates;
						openPopupRef.current(view, Popup, item, longitude, latitude);
						siteSelect.current?.({ ...item, longitude, latitude });
					});

					for (const zoneLayer of [
						buildingBlocksFillLayer,
						zoneBoundaryFillLayer,
					]) {
						view.on("click", zoneLayer, (event) => {
							if (isRetailHit(view, event.point)) return;
							const feature = event.features?.[0];
							if (!feature) return;
							const item =
								feature.properties as unknown as MicroZonePolygonProperties;
							const location = curatedProvinceMicroLocations.find(
								({ id }) => id === item.id,
							);
							if (location)
								siteSelect.current?.({
									...item,
									longitude: location.longitude,
									latitude: location.latitude,
								});
							openPopupRef.current(
								view,
								Popup,
								item,
								event.lngLat.lng,
								event.lngLat.lat,
							);
						});
					}

					view.on("click", roadLineLayer, (event) => {
						if (isRetailHit(view, event.point)) return;
						const feature = event.features?.[0];
						if (!feature) return;
						const item =
							feature.properties as unknown as ProvinceRoadProperties;
						const content = document.createElement("div");
						content.className = "airport-popup micro-location-popup";
						const title = document.createElement("strong");
						title.textContent = item.name;
						content.append(title);
						popupRef.current?.remove();
						popupRef.current = new Popup({ maxWidth: "250px" })
							.setLngLat([event.lngLat.lng, event.lngLat.lat])
							.setDOMContent(content)
							.addTo(view);
					});

					view.on("click", airportLayer, (event) => {
						if (isRetailHit(view, event.point)) return;
						const feature = event.features?.[0];
						if (!feature || feature.geometry.type !== "Point") return;
						const item = feature.properties;
						const [longitude, latitude] = feature.geometry.coordinates;
						const content = document.createElement("div");
						content.className = "airport-popup";
						const title = document.createElement("strong");
						title.textContent = item.code
							? `${item.name} (${item.code})`
							: item.name;
						const province = document.createElement("p");
						province.textContent = item.province;
						content.append(title, province);
						const evidence = document.createElement("p");
						if (item.airportClassification) {
							evidence.textContent = `${
								item.airportClassification === "international"
									? tRef.current("infra.international")
									: tRef.current("infra.domestic")
							} · ${
								item.airportOperationalStatus === "operational"
									? tRef.current("infra.operational")
									: item.airportOperationalStatus === "planned"
										? tRef.current("infra.planned")
										: tRef.current("infra.notOperational")
							}`;
							content.append(evidence);
						} else if (item.portType) {
							evidence.textContent = `${tRef.current(
								`infra.port.${item.portType}` as never,
							)} · ${
								item.portOperationalStatus === "operational"
									? tRef.current("infra.operational")
									: item.portOperationalStatus === "planned"
										? tRef.current("infra.planned")
										: tRef.current("infra.notOperational")
							}`;
							content.append(evidence);
						} else {
							evidence.textContent = tRef.current("infra.unverified");
							content.append(evidence);
						}
						const url =
							typeof item.url === "string" ? safeSourceUrl(item.url) : null;
						if (url) {
							const source = document.createElement("a");
							source.textContent = tRef.current("map.airportRecord");
							source.href = url;
							content.append(source);
						}
						popupRef.current?.remove();
						popupRef.current = new Popup({ maxWidth: "240px" })
							.setLngLat([longitude, latitude])
							.setDOMContent(content)
							.addTo(view);
					});
					view.on("click", fillLayer, (event) => {
						const hitLayers: string[] = [];
						for (const candidateLayer of [
							microLocationLayer,
							buildingBlocksFillLayer,
							zoneBoundaryFillLayer,
							roadLineLayer,
							airportLayer,
							retailLayer,
							customerNeedsCirclesLayer,
							wardChoroplethPointLayer,
							wardChoroplethPolyFillLayer,
							communeOverlayPointLayer,
							communeOverlayPolyFillLayer,
						]) {
							if (
								view.getLayer(candidateLayer) &&
								view.getLayoutProperty(candidateLayer, "visibility") ===
									"visible"
							) {
								hitLayers.push(candidateLayer);
							}
						}
						if (
							hitLayers.length > 0 &&
							view.queryRenderedFeatures(event.point, {
								layers: hitLayers,
							}).length
						)
							return;
						const id = event.features?.[0]?.properties.id;
						if (typeof id === "string") onSelectRef.current(id);
					});
					for (const interactiveLayer of [
						fillLayer,
						airportLayer,
						microLocationLayer,
						buildingBlocksFillLayer,
						zoneBoundaryFillLayer,
						roadLineLayer,
						customerNeedsCirclesLayer,
						wardChoroplethPointLayer,
						wardChoroplethPolyFillLayer,
						communeOverlayPointLayer,
						communeOverlayPolyFillLayer,
					]) {
						view.on("mouseenter", interactiveLayer, () => {
							view.getCanvas().style.cursor = "pointer";
						});
						view.on("mouseleave", interactiveLayer, () => {
							view.getCanvas().style.cursor = "";
						});
					}

					const hoverPriorityLayers = [
						customerNeedsCirclesLayer,
						microLocationLayer,
						buildingBlocksFillLayer,
						zoneBoundaryFillLayer,
						airportLayer,
						roadLineLayer,
						wardChoroplethPointLayer,
						wardChoroplethPolyFillLayer,
						communeOverlayPointLayer,
						communeOverlayPolyFillLayer,
						fillLayer,
					];

					view.on("mousemove", (event) => {
						setCoordsHud({
							lng: event.lngLat.lng,
							lat: event.lngLat.lat,
							zoom: view.getZoom(),
						});

						const activeLayers = hoverPriorityLayers.filter(
							(lid) =>
								view.getLayer(lid) &&
								view.getLayoutProperty(lid, "visibility") !== "none",
						);
						if (!activeLayers.length) {
							setHoverInfo(null);
							return;
						}
						const hits = view.queryRenderedFeatures(event.point, {
							layers: activeLayers,
						});
						const top = hits[0];
						if (!top) {
							if (mapHoveredProvinceRef.current) {
								mapHoveredProvinceRef.current = null;
								onHoverProvinceRef.current?.(null);
							}
							setHoverInfo(null);
							return;
						}

						const isVi = localeRef.current === "vi";
						const fmt = formatNumberRef.current;
						const lid = top.layer.id;
						const props = (top.properties ?? {}) as Record<string, unknown>;

						if (lid === fillLayer) {
							const id = typeof props.id === "string" ? props.id : null;
							const name = typeof props.name === "string" ? props.name : "";
							const code = typeof props.code === "string" ? props.code : "";
							if (id !== mapHoveredProvinceRef.current) {
								mapHoveredProvinceRef.current = id;
								onHoverProvinceRef.current?.(id);
							}
							const currentLayer = layerRef.current;
							if (currentLayer && id) {
								const rawVal = currentLayer.values[id];
								const detail = currentLayer.valueDetails?.[id];
								const rankInfo = rankMapRef.current[id];
								const hasValue =
									typeof rawVal === "number" &&
									detail?.quality !== "unavailable";
								const label = indicatorLabel(
									localeRef.current,
									currentLayer.indicator,
									currentLayer.label,
								);
								const unit = unitLabel(localeRef.current, currentLayer.unit);
								const metricText = hasValue
									? `${fmt(rawVal)} ${unit}`
									: tRef.current("layers.unavailable");
								const metaParts: string[] = [currentLayer.period];
								if (rankInfo) {
									metaParts.push(`#${rankInfo.rank}/${rankInfo.total}`);
								}
								if (detail?.quality) {
									metaParts.push(
										qualityLabel(localeRef.current, detail.quality),
									);
								}
								setHoverInfo({
									badge: code ? `${isVi ? "Mã" : "Code"} ${code}` : undefined,
									title: name,
									subtitle: label,
									metric: metricText,
									meta: metaParts.join(" · "),
								});
							} else {
								setHoverInfo({
									badge: code ? `${isVi ? "Mã" : "Code"} ${code}` : undefined,
									title: name,
									subtitle: tRef.current("layers.boundaries"),
								});
							}
							return;
						}

						if (mapHoveredProvinceRef.current) {
							mapHoveredProvinceRef.current = null;
							onHoverProvinceRef.current?.(null);
						}

						if (lid === customerNeedsCirclesLayer) {
							const rate =
								props.avgUnmetNeedsRate == null
									? Number.NaN
									: Number(props.avgUnmetNeedsRate);
							const sample =
								props.totalSampleSize == null
									? Number.NaN
									: Number(props.totalSampleSize);
							setHoverInfo({
								badge: isVi ? "Nhu cầu khách hàng" : "Customer needs",
								title: String(props.provinceName ?? ""),
								metric: Number.isFinite(rate)
									? `${fmt(rate, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}% ${isVi ? "chưa đáp ứng" : "unmet"}`
									: undefined,
								meta: [
									Number.isFinite(sample) ? `n=${fmt(sample)}` : null,
									typeof props.topChannel === "string" && props.topChannel
										? props.topChannel
										: null,
								]
									.filter(Boolean)
									.join(" · "),
							});
							return;
						}

						if (
							lid === microLocationLayer ||
							lid === buildingBlocksFillLayer ||
							lid === zoneBoundaryFillLayer
						) {
							const cat = String(props.category ?? "");
							const badge =
								cat === "industrial_zone"
									? tRef.current("micro.badgeIndustrial")
									: cat === "residential_zone"
										? tRef.current("micro.badgeResidential")
										: tRef.current("micro.badgeLogistics");
							setHoverInfo({
								badge,
								title: String(props.blockLabel || props.name || ""),
								subtitle:
									typeof props.district === "string"
										? props.district
										: undefined,
								meta:
									typeof props.scaleSummary === "string"
										? props.scaleSummary
										: undefined,
							});
							return;
						}

						if (lid === airportLayer) {
							setHoverInfo({
								badge: String(props.code || (isVi ? "Hạ tầng" : "Infra")),
								title: String(props.name ?? ""),
								subtitle:
									typeof props.province === "string"
										? props.province
										: undefined,
							});
							return;
						}

						if (lid === roadLineLayer) {
							const rClass = String(props.roadClass ?? "");
							const badge =
								rClass === "highway"
									? isVi
										? "Cao tốc"
										: "Expressway"
									: rClass === "arterial"
										? isVi
											? "Trục chính"
											: "Arterial"
										: isVi
											? "Đường nội khu"
											: "Internal road";
							setHoverInfo({
								badge,
								title: String(props.name ?? ""),
							});
							return;
						}

						if (
							lid === wardChoroplethPolyFillLayer ||
							lid === wardChoroplethPointLayer ||
							lid === communeOverlayPolyFillLayer ||
							lid === communeOverlayPointLayer
						) {
							const wName = isVi
								? String(props.nameVi || props.nameEn || "")
								: String(props.nameEn || props.nameVi || "");
							const pop = Number(props.population);
							const dens = Number(props.density);
							const metaParts: string[] = [];
							if (Number.isFinite(pop) && pop > 0) {
								metaParts.push(`${isVi ? "Dân số" : "Pop"}: ${fmt(pop)}`);
							}
							if (
								props.metric !== "density" &&
								Number.isFinite(dens) &&
								dens > 0
							) {
								metaParts.push(`${fmt(dens)} /km²`);
							}
							setHoverInfo({
								badge: communeBadge(String(props.nameVi || wName), isVi),
								title: wName,
								metric: props.metric
									? (formatWardMetric(props, isVi) ??
										tRef.current("layers.unavailable"))
									: undefined,
								meta: metaParts.join(" · ") || undefined,
							});
						}
					});

					view.getCanvas().addEventListener("mouseleave", () => {
						if (mapHoveredProvinceRef.current) {
							mapHoveredProvinceRef.current = null;
							onHoverProvinceRef.current?.(null);
						}
						setHoverInfo(null);
					});

					view.on("zoomend", () => {
						const center = view.getCenter();
						setCoordsHud((prev) => ({
							lng: prev?.lng ?? center.lng,
							lat: prev?.lat ?? center.lat,
							zoom: view.getZoom(),
						}));
					});
					initialized = true;
					setStatus("ready");
					removeLifecycleListeners?.();
				} catch {
					setStatus("unavailable");
					removeLifecycleListeners?.();
				}
			};
			function handleMapLifecycle() {
				initializeLayers();
			}
			function recordFirstPaint() {
				if (
					!initialized ||
					!dataStyleApplied.current ||
					request.signal.aborted ||
					mapRef.current !== view ||
					!view.getSource(provinceSource)
				)
					return;
				if (!view.isSourceLoaded(provinceSource)) return;
				if (!view.queryRenderedFeatures({ layers: [fillLayer] }).length) return;
				if (!freshCache && !request.signal.aborted) {
					cachedProvinceMap = {
						expiresAt: Date.now() + CLIENT_PROVINCE_MAP_TTL_MS,
						payload: result,
					};
				}
				setPainted(true);
				view.off("render", recordFirstPaint);
			}
			view.on("render", recordFirstPaint);
			removePaintListener = () => view.off("render", recordFirstPaint);
			view.on("style.load", handleMapLifecycle);
			view.on("load", handleMapLifecycle);
			view.addControl(
				new NavigationControl({ showCompass: false }),
				"top-right",
			);
			view.addControl(
				new ScaleControl({ maxWidth: 110, unit: "metric" }),
				"bottom-right",
			);
			queueMicrotask(handleMapLifecycle);
		}

		const cancelIdle = scheduleWhenIdle(() => {
			void mountMap().catch(() => {
				if (!request.signal.aborted) setStatus("unavailable");
			});
		});
		return () => {
			request.abort();
			cancelIdle();
			resizeObserver?.disconnect();
			if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
			removePaintListener?.();
			removeLifecycleListeners?.();
			disposeMap(map);
			mapRef.current = null;
			previousSelectedIds.current = [];
			previousHoveredId.current = null;
			popupRef.current = null;
			retailPopupRef.current = null;
		};
	}, [mapRetry]);

	useEffect(() => {
		const map = mapRef.current;
		if (status !== "ready" || !map?.getSource(provinceSource)) return;
		for (const id of previousSelectedIds.current) {
			map.setFeatureState({ source: provinceSource, id }, { selected: false });
		}
		const ids = [
			...new Set([
				...regionIds,
				...shortlistIds,
				...(selectedId ? [selectedId] : []),
			]),
		];
		for (const id of ids) {
			map.setFeatureState({ source: provinceSource, id }, { selected: true });
		}
		previousSelectedIds.current = ids;

		const BoundsClass = boundsCtorRef.current;
		if (!BoundsClass) return;
		if (selectedId) {
			userMoved.current = true;
			const feature = featuresRef.current.find(
				(item) => item.properties.id === selectedId,
			);
			if (feature) {
				const provBounds = new BoundsClass();
				const polygons =
					feature.geometry.type === "MultiPolygon"
						? feature.geometry.coordinates
						: [feature.geometry.coordinates];
				for (const polygon of polygons) {
					for (const [longitude, latitude] of polygon[0]) {
						provBounds.extend([longitude, latitude]);
					}
				}
				map.fitBounds(provBounds, {
					padding: 56,
					maxZoom: 11,
					duration: 450,
				});
			}
		} else if (countryBoundsRef.current) {
			userMoved.current = false;
			popupRef.current?.remove();
			map.fitBounds(countryBoundsRef.current, {
				padding: countryPadding(map.getContainer()),
				duration: 400,
			});
		}
	}, [selectedId, regionIds, shortlistIds, status]);

	useEffect(() => {
		const map = mapRef.current;
		if (status !== "ready" || !map?.getSource(provinceSource)) return;
		if (previousHoveredId.current) {
			map.setFeatureState(
				{ source: provinceSource, id: previousHoveredId.current },
				{ hovered: false },
			);
		}
		if (hoveredId) {
			map.setFeatureState(
				{ source: provinceSource, id: hoveredId },
				{ hovered: true },
			);
		}
		previousHoveredId.current = hoveredId;
	}, [hoveredId, status]);

	useEffect(() => {
		const map = mapRef.current;
		if (status !== "ready" || !map?.getLayer(fillLayer)) return;
		let colors: string | ExpressionSpecification = mapCanvasColors.ground;
		if (layer) {
			const bins = colorScale(layer);
			const entries = Object.entries(layer.values);
			colors = entries.length
				? ([
						"match",
						["get", "id"],
						...entries.flatMap(([id, value]) => [id, layerColor(value, bins)]),
						missingColor,
					] as unknown as ExpressionSpecification)
				: missingColor;
		}
		map.setPaintProperty(fillLayer, "fill-color", colors);
		dataStyleApplied.current = true;
	}, [layer, status]);

	useEffect(() => {
		const map = mapRef.current;
		if (status !== "ready" || !map?.getLayer(fillLayer)) return;

		const showDetailStreets = Boolean(
			selectedId && streetMode && basemapProvider !== "local",
		);
		if (
			basemapProvider === "openstreetmap" &&
			map.getLayer(streetBasemapLayer)
		) {
			map.setLayoutProperty(
				streetBasemapLayer,
				"visibility",
				showDetailStreets ? "visible" : "none",
			);
		}
		if (map.getLayer(outlineLayer)) {
			map.setPaintProperty(
				outlineLayer,
				"line-width",
				showDetailStreets ? 3 : 2,
			);
			map.setPaintProperty(
				outlineLayer,
				"line-color",
				showDetailStreets
					? mapCanvasColors.selectedStroke
					: mapCanvasColors.ink,
			);
		}

		if (showDetailStreets && selectedId) {
			if (map.getLayer(hatchLayer)) {
				map.setPaintProperty(hatchLayer, "fill-opacity", 0);
			}
			// 0% tint inside the selected province so streets, road labels, and building blocks are 100% sharp
			const otherOpacity: ExpressionSpecification | number = matchIds
				? ["case", ["in", ["get", "id"], ["literal", matchIds]], 0.18, 0.06]
				: 0.18;
			map.setPaintProperty(fillLayer, "fill-opacity", [
				"case",
				["==", ["get", "id"], selectedId],
				0,
				otherOpacity,
			]);
			return;
		}

		const isMissingFor = (id: string) => {
			if (!layer) return false;
			const val = layer.values[id];
			if (val === null || val === undefined) return true;
			const quality = layer.valueDetails?.[id]?.quality;
			return quality === "unavailable";
		};
		const baseOpacityFor = (id: string) => {
			if (!layer) return 0.92;
			if (isMissingFor(id)) return 0;
			const quality = layer.valueDetails?.[id]?.quality;
			if (quality === "supported") return 0.94;
			return 0.98;
		};
		const keys = layer ? Object.keys(layer.values) : [];
		const hatchOpacity: number | ExpressionSpecification =
			layer && keys.length
				? ([
						"match",
						["get", "id"],
						...keys.flatMap((id) => [id, isMissingFor(id) ? 1 : 0]),
						1,
					] as unknown as ExpressionSpecification)
				: 0;
		if (map.getLayer(hatchLayer)) {
			map.setPaintProperty(hatchLayer, "fill-opacity", hatchOpacity);
		}
		const baseOpacity: number | ExpressionSpecification = keys.length
			? ([
					"match",
					["get", "id"],
					...keys.flatMap((id) => [id, baseOpacityFor(id)]),
					0,
				] as unknown as ExpressionSpecification)
			: 0.92;

		if (matchIds) {
			const expression: ExpressionSpecification = [
				"case",
				["in", ["get", "id"], ["literal", matchIds]],
				baseOpacity,
				0.14,
			];
			map.setPaintProperty(fillLayer, "fill-opacity", expression);
			return;
		}

		const focusTarget = hoveredId ?? selectedId;
		if (focusTarget) {
			const expression: ExpressionSpecification = [
				"case",
				["==", ["get", "id"], focusTarget],
				baseOpacity,
				["case", ["==", baseOpacity, 0], 0, 0.38],
			];
			map.setPaintProperty(fillLayer, "fill-opacity", expression);
			return;
		}

		map.setPaintProperty(fillLayer, "fill-opacity", baseOpacity);
	}, [
		matchIds,
		hoveredId,
		selectedId,
		layer,
		status,
		streetMode,
		basemapProvider,
	]);

	useEffect(() => {
		const map = mapRef.current;
		if (status !== "ready" || !map?.getLayer(airportLayer)) return;
		if (infrastructure) {
			map
				.getSource<GeoJSONSource>(airportLayer)
				?.setData(infrastructure.points);
		} else {
			popupRef.current?.remove();
		}
		map.setLayoutProperty(
			airportLayer,
			"visibility",
			infrastructure ? "visible" : "none",
		);
	}, [infrastructure, status]);

	useEffect(() => {
		const map = mapRef.current;
		if (status !== "ready" || !map?.getLayer(retailLayer)) return;
		map.getSource<GeoJSONSource>(retailLayer)?.setData(
			retailPoints ?? {
				type: "FeatureCollection",
				features: [],
			},
		);
		map.setLayoutProperty(
			retailLayer,
			"visibility",
			retailPoints?.features.length ? "visible" : "none",
		);
	}, [retailPoints, status]);

	useEffect(() => {
		const view = mapRef.current;
		const Popup = popupCtorRef.current;
		retailPopupRef.current?.remove();
		if (
			status !== "ready" ||
			!view ||
			!Popup ||
			!focusedRetailPoint ||
			focusedRetailPoint.geoId !== selectedId
		)
			return;
		const point = focusedRetailPoint;
		const coordinates: [number, number] = [point.longitude, point.latitude];
		const content = document.createElement("div");
		content.className = "airport-popup";
		const title = document.createElement("strong");
		title.textContent = point.name;
		const address = document.createElement("p");
		address.textContent = point.address;
		const source = document.createElement("a");
		source.href = point.sourceUrl;
		source.textContent = tRef.current("mapResearch.retailOperator");
		content.append(title, address, source);
		popupRef.current?.remove();
		view.easeTo({
			center: coordinates,
			zoom: Math.max(view.getZoom(), 12),
			duration: 450,
		});
		retailPopupRef.current = new Popup({ maxWidth: "240px" })
			.setLngLat(coordinates)
			.setDOMContent(content)
			.addTo(view);
	}, [focusedRetailPoint, selectedId, status]);

	useEffect(() => {
		const map = mapRef.current;
		if (status !== "ready" || !map?.getLayer(microLocationLayer)) return;
		const hasPoints = Boolean(
			microLocations && microLocations.features.length > 0,
		);
		if (hasPoints && microLocations) {
			map.getSource<GeoJSONSource>(microLocationLayer)?.setData(microLocations);
		} else {
			map
				.getSource<GeoJSONSource>(microLocationLayer)
				?.setData({ type: "FeatureCollection", features: [] });
		}
		map.setLayoutProperty(
			microLocationLayer,
			"visibility",
			hasPoints ? "visible" : "none",
		);
	}, [microLocations, status]);

	useEffect(() => {
		const map = mapRef.current;
		if (status !== "ready" || !map?.getSource(zoneFootprintsSource)) return;
		const hasZones = Boolean(
			zoneFootprints && zoneFootprints.features.length > 0,
		);
		map
			.getSource<GeoJSONSource>(zoneFootprintsSource)
			?.setData(
				hasZones && zoneFootprints
					? zoneFootprints
					: { type: "FeatureCollection", features: [] },
			);
		for (const layerId of [
			zoneBoundaryFillLayer,
			zoneBoundaryLineLayer,
			buildingBlocksFillLayer,
			buildingBlocksLineLayer,
		]) {
			if (map.getLayer(layerId)) {
				map.setLayoutProperty(
					layerId,
					"visibility",
					hasZones ? "visible" : "none",
				);
			}
		}
	}, [zoneFootprints, status]);

	useEffect(() => {
		const map = mapRef.current;
		if (status !== "ready" || !map?.getSource(roadNetworkSource)) return;
		const hasRoads = Boolean(
			showRoads && roadNetwork && roadNetwork.features.length > 0,
		);
		map
			.getSource<GeoJSONSource>(roadNetworkSource)
			?.setData(
				hasRoads && roadNetwork
					? roadNetwork
					: { type: "FeatureCollection", features: [] },
			);
		for (const layerId of [roadCasingLayer, roadLineLayer]) {
			if (map.getLayer(layerId)) {
				map.setLayoutProperty(
					layerId,
					"visibility",
					hasRoads ? "visible" : "none",
				);
			}
		}
	}, [roadNetwork, showRoads, status]);

	useEffect(() => {
		const map = mapRef.current;
		if (status !== "ready" || !map?.getSource(communeOverlayPolySource)) return;
		const active = showCommunes && wardMetric === "off";
		const hasPolys = Boolean(
			active && communeOverlay && communeOverlay.polygons.features.length > 0,
		);
		const hasPoints = Boolean(
			active && communeOverlay && communeOverlay.points.features.length > 0,
		);
		map
			.getSource<GeoJSONSource>(communeOverlayPolySource)
			?.setData(
				hasPolys && communeOverlay
					? communeOverlay.polygons
					: { type: "FeatureCollection", features: [] },
			);
		map
			.getSource<GeoJSONSource>(communeOverlayPointSource)
			?.setData(
				hasPoints && communeOverlay
					? communeOverlay.points
					: { type: "FeatureCollection", features: [] },
			);
		for (const lid of [
			communeOverlayPolyFillLayer,
			communeOverlayPolyLineLayer,
		]) {
			if (map.getLayer(lid)) {
				map.setLayoutProperty(lid, "visibility", hasPolys ? "visible" : "none");
			}
		}
		if (map.getLayer(communeOverlayPointLayer)) {
			map.setLayoutProperty(
				communeOverlayPointLayer,
				"visibility",
				hasPoints ? "visible" : "none",
			);
		}
	}, [communeOverlay, showCommunes, wardMetric, status]);

	useEffect(() => {
		const map = mapRef.current;
		if (status !== "ready" || !map?.getSource(customerNeedsSource)) return;
		const hasNeeds = Boolean(
			customerNeeds && customerNeeds.features.length > 0,
		);
		map
			.getSource<GeoJSONSource>(customerNeedsSource)
			?.setData(
				hasNeeds && customerNeeds
					? customerNeeds
					: { type: "FeatureCollection", features: [] },
			);
		for (const lid of [customerNeedsHaloLayer, customerNeedsCirclesLayer]) {
			if (map.getLayer(lid)) {
				map.setLayoutProperty(lid, "visibility", hasNeeds ? "visible" : "none");
			}
		}
	}, [customerNeeds, status]);

	useEffect(() => {
		const map = mapRef.current;
		if (status !== "ready" || !map?.getSource(wardChoroplethPolySource)) return;
		const hasPolys = Boolean(
			wardChoropleth && wardChoropleth.polygons.features.length > 0,
		);
		const hasPoints = Boolean(
			wardChoropleth && wardChoropleth.points.features.length > 0,
		);
		map
			.getSource<GeoJSONSource>(wardChoroplethPolySource)
			?.setData(
				hasPolys && wardChoropleth
					? wardChoropleth.polygons
					: { type: "FeatureCollection", features: [] },
			);
		map
			.getSource<GeoJSONSource>(wardChoroplethPointSource)
			?.setData(
				hasPoints && wardChoropleth
					? wardChoropleth.points
					: { type: "FeatureCollection", features: [] },
			);
		for (const lid of [
			wardChoroplethPolyFillLayer,
			wardChoroplethPolyLineLayer,
		]) {
			if (map.getLayer(lid)) {
				map.setLayoutProperty(lid, "visibility", hasPolys ? "visible" : "none");
			}
		}
		if (map.getLayer(wardChoroplethPointLayer)) {
			map.setLayoutProperty(
				wardChoroplethPointLayer,
				"visibility",
				hasPoints ? "visible" : "none",
			);
		}
	}, [wardChoropleth, status]);

	useEffect(() => {
		const map = mapRef.current;
		if (!map || status !== "ready") return;
		if (!map.getSource(districtSource)) {
			map.addSource(districtSource, {
				type: "geojson",
				data: toDistrictBoundaryGeoJson(),
			});
			map.addLayer(
				{
					id: districtFillLayer,
					type: "fill",
					source: districtSource,
					paint: { "fill-color": "#087b75", "fill-opacity": 0.14 },
				},
				microLocationLayer,
			);
			map.addLayer(
				{
					id: districtSource,
					type: "line",
					source: districtSource,
					paint: { "line-color": "#087b75", "line-width": 3.5 },
				},
				microLocationLayer,
			);
		}
		const source = map.getSource<GeoJSONSource>(districtSource);
		source?.setData(toDistrictBoundaryGeoJson());
		if (!district || !selectedId) return;
		popupRef.current?.remove();
		const request = new AbortController();
		if (district.longitude !== null && district.latitude !== null)
			map.flyTo({
				center: [district.longitude, district.latitude],
				zoom: 13.5,
			});
		if (district.scope === "current") {
			void fetch(
				`/api/geographies/${encodeURIComponent(selectedId)}/districts?unit=${encodeURIComponent(district.id)}`,
				{ signal: request.signal },
			)
				.then(async (response) => {
					if (!response.ok) return;
					const result: { data: DistrictBoundary | null } =
						await response.json();
					if (!request.signal.aborted)
						source?.setData(toDistrictBoundaryGeoJson(district, result.data));
				})
				.catch(() => {});
		}
		return () => request.abort();
	}, [district, selectedId, status]);

	useEffect(() => {
		const map = mapRef.current;
		const PopupClass = popupCtorRef.current;
		if (status !== "ready" || !map || !PopupClass || !focusedLocation) return;
		map.flyTo({
			center: [focusedLocation.longitude, focusedLocation.latitude],
			zoom: 14,
			duration: 450,
		});
		openMicroLocationPopup(
			map,
			PopupClass,
			focusedLocation,
			focusedLocation.longitude,
			focusedLocation.latitude,
		);
	}, [focusedLocation, status, openMicroLocationPopup]);

	useEffect(() => {
		const map = mapRef.current;
		if (!map || status !== "ready") return;
		const data = catchment ?? toCatchmentRingsGeoJson(null, []);
		const source = map.getSource<GeoJSONSource>(catchmentSource);
		if (source) {
			source.setData(data);
			return;
		}
		map.addSource(catchmentSource, { type: "geojson", data });
		map.addLayer(
			{
				id: catchmentSource,
				source: catchmentSource,
				type: "line",
				paint: {
					"line-color": "#0d5654",
					"line-width": 2,
					"line-dasharray": [3, 3],
				},
			},
			microLocationLayer,
		);
	}, [catchment, status]);

	const fitCurrentView = useCallback(() => {
		const map = mapRef.current;
		const BoundsClass = boundsCtorRef.current;
		if (!map || !BoundsClass) return;
		if (selectedId) {
			const feature = featuresRef.current.find(
				(item) => item.properties.id === selectedId,
			);
			if (feature) {
				const provBounds = new BoundsClass();
				const polygons =
					feature.geometry.type === "MultiPolygon"
						? feature.geometry.coordinates
						: [feature.geometry.coordinates];
				for (const polygon of polygons) {
					for (const [longitude, latitude] of polygon[0]) {
						provBounds.extend([longitude, latitude]);
					}
				}
				map.fitBounds(provBounds, {
					padding: 56,
					maxZoom: 11,
					duration: 380,
				});
				return;
			}
		}
		if (countryBoundsRef.current) {
			userMoved.current = false;
			map.fitBounds(countryBoundsRef.current, {
				padding: countryPadding(map.getContainer()),
				duration: 380,
			});
		}
	}, [selectedId]);

	const toggleMicroCategory = (cat: MicroLocationCategory) => {
		if (!onCategoryFilterChange) return;
		onCategoryFilterChange(microCategoryFilter === cat ? "all" : cat);
	};

	const isVi = locale === "vi";

	return (
		<>
			{selectedId && status === "ready" && (
				<div className="province-map-overlay-bar">
					{onResetProvince && (
						<button
							type="button"
							className="map-reset-view-btn"
							onClick={() => {
								popupRef.current?.remove();
								onResetProvince();
							}}
						>
							← {t("micro.resetVietnamMap")}
						</button>
					)}
					<button
						type="button"
						className="map-reset-view-btn"
						aria-pressed={streetMode && basemapProvider !== "local"}
						onClick={() => {
							if (basemapProvider === "local") {
								retryStreets.current?.();
								setStreetMode(true);
							} else setStreetMode((current) => !current);
						}}
					>
						{basemapProvider === "local"
							? isVi
								? "Thử tải lại đường phố"
								: "Retry street map"
							: streetMode
								? t("micro.streetModeActive")
								: t("micro.choroplethModeActive")}
					</button>
					<div
						className="micro-map-legend"
						role="group"
						aria-label={t("micro.legendAria")}
					>
						{communeOverlay && communeOverlay.totalCount > 0 && (
							<button
								type="button"
								className="map-layer-chip"
								aria-pressed={showCommunes && wardMetric === "off"}
								onClick={() => {
									if (wardMetric !== "off") {
										onWardMetricChange?.("off");
										setShowCommunes(true);
									} else {
										setShowCommunes((v) => !v);
									}
								}}
							>
								<i className="micro-dot commune_unit" aria-hidden="true" />
								{isVi
									? `Xã/phường (${communeOverlay.totalCount})`
									: `Wards (${communeOverlay.totalCount})`}
							</button>
						)}
						{onWardMetricChange &&
							communeOverlay &&
							communeOverlay.totalCount > 0 && (
								<button
									type="button"
									className="map-layer-chip"
									aria-pressed={wardMetric === "density"}
									onClick={() =>
										onWardMetricChange(
											wardMetric === "density" ? "off" : "density",
										)
									}
								>
									<i className="micro-dot ward_density" aria-hidden="true" />
									{isVi ? "Mật độ cấp xã" : "Ward density"}
								</button>
							)}
						<button
							type="button"
							className="map-layer-chip"
							aria-pressed={
								microCategoryFilter === "all" ||
								microCategoryFilter === "industrial_zone"
							}
							onClick={() => toggleMicroCategory("industrial_zone")}
						>
							<i className="micro-dot industrial_zone" aria-hidden="true" />
							{t("micro.badgeIndustrial")}
							{microCounts ? ` (${microCounts.industrial_zone})` : ""}
						</button>
						<button
							type="button"
							className="map-layer-chip"
							aria-pressed={
								microCategoryFilter === "all" ||
								microCategoryFilter === "residential_zone"
							}
							onClick={() => toggleMicroCategory("residential_zone")}
						>
							<i className="micro-dot residential_zone" aria-hidden="true" />
							{t("micro.badgeResidential")}
							{microCounts ? ` (${microCounts.residential_zone})` : ""}
						</button>
						<button
							type="button"
							className="map-layer-chip"
							aria-pressed={
								microCategoryFilter === "all" ||
								microCategoryFilter === "logistics_hub"
							}
							onClick={() => toggleMicroCategory("logistics_hub")}
						>
							<i className="micro-dot logistics_hub" aria-hidden="true" />
							{t("micro.badgeLogistics")}
							{microCounts ? ` (${microCounts.logistics_hub})` : ""}
						</button>
						<button
							type="button"
							className="map-layer-chip"
							aria-pressed={showRoads}
							onClick={() => setShowRoads((v) => !v)}
						>
							<i className="micro-road-line" aria-hidden="true" />
							{isVi ? "Trục giao thông" : "Roads"}
						</button>
					</div>
				</div>
			)}
			<div className="map-canvas-wrap">
				<div
					className="province-map"
					ref={container}
					role="region"
					aria-label={t("map.aria")}
					data-map-status={visibleStatus}
					data-map-painted={painted ? "true" : "false"}
					data-basemap-provider={basemapProvider ?? undefined}
				/>
				{status === "ready" && hoverInfo && (
					<div
						className="map-hover-card"
						role="status"
						aria-live="off"
						data-testid="map-hover-card"
					>
						<div className="map-hover-card-head">
							<strong>{hoverInfo.title}</strong>
							{hoverInfo.badge && (
								<span className="map-hover-card-badge">{hoverInfo.badge}</span>
							)}
						</div>
						{hoverInfo.subtitle && (
							<span className="map-hover-card-sub">{hoverInfo.subtitle}</span>
						)}
						{hoverInfo.metric && (
							<span className="map-hover-card-metric tabular-nums">
								{hoverInfo.metric}
							</span>
						)}
						{hoverInfo.meta && (
							<span className="map-hover-card-meta tabular-nums">
								{hoverInfo.meta}
							</span>
						)}
					</div>
				)}
				{status === "ready" && (
					<div className="map-hud-bar" data-testid="map-hud-bar">
						<button
							type="button"
							className="map-fit-btn"
							onClick={fitCurrentView}
						>
							{selectedId
								? isVi
									? "Vừa tỉnh"
									: "Fit province"
								: isVi
									? "Toàn Việt Nam"
									: "Fit Vietnam"}
						</button>
						{coordsHud && (
							<span className="map-coords-readout tabular-nums">
								{formatCoordinatesHud(
									coordsHud.lng,
									coordsHud.lat,
									coordsHud.zoom,
								)}
							</span>
						)}
					</div>
				)}
				{visibleStatus === "loading" && (
					<div className="map-stage-skeleton skeleton" aria-hidden="true" />
				)}
				{visibleStatus !== "ready" && (
					<p className="province-map-status" role="status">
						{visibleStatus === "loading"
							? t("map.loading")
							: status === "empty"
								? t("map.empty")
								: t("map.unavailable")}
						{visibleStatus === "unavailable" && (
							<button
								type="button"
								onClick={() => setMapRetry((attempt) => attempt + 1)}
							>
								{t("error.retry")}
							</button>
						)}
					</p>
				)}
			</div>
		</>
	);
}
