"use client";

import type * as LeafletNS from "leaflet";
import {
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import type { Locale } from "../../../lib/i18n/locale";
import { formatDecimal, toUtm48N } from "../coordinates";
import { HueBasemapAttribution } from "../HueBasemapAttribution";
import type { HueRoute } from "../hue-routing";
import { colors, type Data, type Selection } from "../model";
import { type Coordinates, distanceKm, pointProperties } from "../points";
import { roadProperties } from "../roads";
import type { FieldworkCatchmentResult } from "../studies/fieldwork-catchment";
import type { FieldCorridor } from "../studies/fieldwork-corridor";
import type { FieldPlanRow } from "../studies/fieldwork-plan";
import { formatPointDD, formatPointDMS } from "../studies/point-readout";
import {
	convertFieldworkZoom,
	type FieldworkMapCamera,
	type FieldworkMapControl,
	type FieldworkMapEngine,
	leafletBoundsOfCamera,
	normalizeFieldworkCamera,
	type WeMapFieldworkFailure,
} from "./fieldwork-map-engine";
import {
	clusterFieldworkPois,
	DEFAULT_POI_CLUSTER_CELL_PX,
	DEFAULT_POI_CORRIDOR_RADIUS_KM,
	extractLineSegments,
	filterFieldworkPois,
	type PoiFilterMode,
	routeCoordsToSegments,
	toFieldworkPoiEntries,
} from "./fieldwork-poi-cluster";
import WeMapFieldworkCanvas from "./WeMapFieldworkCanvas";

export type LeafletBasemap = "osm" | "satellite" | "local";
export type LeafletBasemapStatus = "loading" | "ready" | "fallback";

export type GpsState = {
	status: "idle" | "locating" | "active" | "denied" | "unavailable" | "error";
	/** `[lat, lon]` WGS84 coordinates from browser geolocation. */
	coords?: [number, number];
	accuracyMeters?: number;
	updatedAt?: number;
	message?: string;
};

/** Tile error threshold before surfacing a source error (never an automatic switch). */
export const LEAFLET_TILE_ERROR_THRESHOLD = 3;

const DEFAULT_CENTER: [number, number] = [16.469, 107.5886];
const OSM_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_FALLBACK_TILE_URL = "https://tile.openstreetmap.de/{z}/{x}/{y}.png";
const ESRI_SATELLITE_URL =
	"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

function escapeHtml(text: string): string {
	return text
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}
const METRES_PER_DEGREE_LAT = 111_320;
const MAJOR_ROAD_KINDS = new Set([
	"motorway",
	"motorway_link",
	"trunk",
	"trunk_link",
	"primary",
	"primary_link",
	"secondary",
	"secondary_link",
	"tertiary",
	"tertiary_link",
]);
const PIN_LETTERS = ["A", "B", "C"] as const;

const copy = {
	vi: {
		osm: "OSM",
		satellite: "Vệ tinh",
		local: "Nền cục bộ",
		basemapGroup: "Chọn nền bản đồ Leaflet",
		wemap: "WeMap",
		wemapUnavailable: "WeMap chưa cấu hình: thiếu khóa bản đồ phía máy chủ.",
		wemapLoading: "Đang tải WeMap SDK…",
		wemapFailed: "Không tải được WeMap. Đã quay lại nền bản đồ đang dùng.",
		retryWemap: "Thử lại WeMap",
		zoomIn: "Phóng to",
		zoomOut: "Thu nhỏ",
		fitView: "Khớp vùng",
		gpsStart: "Định vị GPS",
		gpsStop: "Dừng GPS",
		gpsLocating: "Đang định vị…",
		gpsWaiting: "Đang chờ tín hiệu GPS từ trình duyệt…",
		gpsUnsupported:
			"Trình duyệt này không hỗ trợ định vị GPS. Bạn vẫn có thể kéo ghim thực địa thủ công.",
		gpsDenied:
			"Trình duyệt đã từ chối quyền định vị GPS. Hãy bật quyền vị trí hoặc kéo ghim thực địa thủ công.",
		gpsUnavailable:
			"Không lấy được tín hiệu GPS hiện tại. Kiểm tra định vị thiết bị hoặc kéo ghim thực địa thủ công.",
		gpsTimeout:
			"Hết thời gian chờ tín hiệu GPS. Thử lại hoặc kéo ghim thực địa thủ công.",
		gpsUnknown:
			"Không đọc được vị trí GPS từ thiết bị. Bạn vẫn có thể kéo ghim thực địa thủ công.",
		gpsUseOrigin: "Dùng vị trí GPS làm điểm xuất phát",
		gpsAccuracy: (m: number) => `±${m} m`,
		sourceError: "Không tải được nền bản đồ. Thử lại hoặc chọn nền khác.",
		retryTiles: "Thử lại",
		pinTooltip: "Ghim thực địa — kéo hoặc bấm trên bản đồ để chỉnh tọa độ",
		gpsTooltip: "Vị trí GPS trực tiếp",
		poiFilterGroup: "Lọc điểm POI hiển thị",
		poiCorridor: "Quanh tuyến",
		poiFocus: "Tập trung điểm",
		poiAll: "Tất cả",
		poiHidden: "Ẩn POI",
		poiClusterTooltip: (count: number) => `${count} POI — bấm để phóng to`,
	},
	en: {
		osm: "OSM",
		satellite: "Satellite",
		local: "Local vector",
		basemapGroup: "Choose Leaflet basemap",
		wemap: "WeMap",
		wemapUnavailable:
			"WeMap is unavailable: the server map key is not configured.",
		wemapLoading: "Loading the WeMap SDK…",
		wemapFailed: "WeMap did not load. Restored the working basemap.",
		retryWemap: "Retry WeMap",
		zoomIn: "Zoom in",
		zoomOut: "Zoom out",
		fitView: "Fit view",
		gpsStart: "Live GPS",
		gpsStop: "Stop GPS",
		gpsLocating: "Locating…",
		gpsWaiting: "Waiting for browser GPS fix…",
		gpsUnsupported:
			"Browser GPS geolocation is unavailable on this device. You can still drag the fieldwork pin manually.",
		gpsDenied:
			"Location permission was denied. Enable GPS access in browser settings or drag the fieldwork pin manually.",
		gpsUnavailable:
			"Current GPS position is unavailable. Check device location services or drag the fieldwork pin manually.",
		gpsTimeout:
			"GPS location request timed out. Try again or drag the fieldwork pin manually.",
		gpsUnknown:
			"Could not read GPS coordinates from this device. You can still drag the fieldwork pin manually.",
		gpsUseOrigin: "Use GPS as route origin",
		gpsAccuracy: (m: number) => `±${m} m`,
		sourceError: "Could not load map tiles. Retry or choose another basemap.",
		retryTiles: "Retry",
		pinTooltip: "Fieldwork pin — drag or click map to fine-tune coordinates",
		gpsTooltip: "Live GPS location",
		poiFilterGroup: "Filter displayed POIs",
		poiCorridor: "Near corridor",
		poiFocus: "Focus point",
		poiAll: "All",
		poiHidden: "Hide POIs",
		poiClusterTooltip: (count: number) => `${count} POIs — click to zoom in`,
	},
} as const;

/** Maps standard W3C GeolocationPositionError codes into calm VI/EN statuses. */
export function mapGeolocationError(
	code: number,
	locale: "vi" | "en",
): { status: "denied" | "unavailable" | "error"; message: string } {
	const t = copy[locale];
	if (code === 1) return { status: "denied", message: t.gpsDenied };
	if (code === 2) return { status: "unavailable", message: t.gpsUnavailable };
	if (code === 3) return { status: "error", message: t.gpsTimeout };
	return { status: "error", message: t.gpsUnknown };
}

/**
 * Normalizes a coordinate pair into `[lat, lon]`. Accepts `[lat, lon]`
 * canonically and also swaps GeoJSON `[lon, lat]` pairs when `|first| > 90`.
 */
function toLatLonPair(pair: [number, number]): [number, number] {
	const [first, second] = pair;
	if (Math.abs(first) > 90 && Math.abs(second) <= 90) {
		return [second, first];
	}
	return [first, second];
}

/** Key-free Google Maps Search deep link (zero API key, zero billing). */
export function buildGoogleMapsPlaceUrl(
	lat: number,
	lon: number,
	label?: string,
): string {
	const pair = `${formatDecimal(lat, 6)},${formatDecimal(lon, 6)}`;
	const cleanLabel = label?.trim();
	const query = cleanLabel ? `${pair} (${cleanLabel})` : pair;
	const params = new URLSearchParams({ api: "1", query });
	return `https://www.google.com/maps/search/?${params.toString()}`;
}

/**
 * Key-free Google Maps Directions deep link (zero API key, zero billing).
 * `dest` and `origin` follow `[lat, lon]` order (Huế GeoJSON `[lon, lat]` pairs
 * with `|first| > 90` are automatically normalized).
 */
export function buildGoogleMapsDirectionsUrl(
	dest: [number, number],
	origin?: [number, number] | null,
	mode: "driving" | "walking" = "driving",
): string {
	const [destLat, destLon] = toLatLonPair(dest);
	const params = new URLSearchParams({ api: "1" });
	if (origin && Number.isFinite(origin[0]) && Number.isFinite(origin[1])) {
		const [origLat, origLon] = toLatLonPair(origin);
		params.set(
			"origin",
			`${formatDecimal(origLat, 6)},${formatDecimal(origLon, 6)}`,
		);
	}
	params.set(
		"destination",
		`${formatDecimal(destLat, 6)},${formatDecimal(destLon, 6)}`,
	);
	params.set("travelmode", mode);
	return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/** Fallback order for explicit basemap changes; tile errors never switch automatically. */
export function nextLeafletBasemap(
	current: "osm" | "satellite" | "local",
): "satellite" | "local" {
	if (current === "osm") return "satellite";
	return "local";
}

/** Projects WGS84 `[lon, lat]` to UTM Zone 48N (EPSG:32648) for Huế fieldwork. */
export function formatUtm48N(lon: number, lat: number): string {
	const utm = toUtm48N(lon, lat);
	if (!utm) return "—";
	return `48N ${Math.round(utm.easting)}E ${Math.round(utm.northing)}N`;
}

/** Nudges a WGS84 point by exact north/east meter offsets for on-site fine-tuning. */
export function nudgeCoordinates(
	point: Coordinates,
	northMeters: number,
	eastMeters: number,
): Coordinates {
	const dLat = northMeters / METRES_PER_DEGREE_LAT;
	const cosLat = Math.max(0.2, Math.cos((point.lat * Math.PI) / 180));
	const dLon = eastMeters / (METRES_PER_DEGREE_LAT * cosLat);
	const lat = Math.max(-89.999999, Math.min(89.999999, point.lat + dLat));
	const lon = Math.max(-180, Math.min(180, point.lon + dLon));
	return {
		lat: Number(lat.toFixed(7)),
		lon: Number(lon.toFixed(7)),
	};
}

function firstCoord(feature: GeoJSON.Feature): [number, number] | null {
	const geom = feature.geometry;
	if (!geom) return null;
	if (geom.type === "LineString" && geom.coordinates.length) {
		const c = geom.coordinates[0];
		return typeof c?.[0] === "number" && typeof c?.[1] === "number"
			? [c[0], c[1]]
			: null;
	}
	if (geom.type === "MultiLineString" && geom.coordinates[0]?.length) {
		const c = geom.coordinates[0][0];
		return typeof c?.[0] === "number" && typeof c?.[1] === "number"
			? [c[0], c[1]]
			: null;
	}
	return null;
}

export type FieldAnchorSelection = {
	kind: "center" | "stop" | "merged";
	id: string;
	slot?: string;
	stopId?: string;
	stopIndex?: number;
	label: string;
	coordinates: Coordinates;
};

export type FieldworkMarkerGroup = {
	key: string;
	kind: "center" | "stop" | "merged";
	badge: string;
	ariaLabel: string;
	tooltip: string;
	anchor: FieldAnchorSelection;
	isTarget: boolean;
	isActive: boolean;
	centerIndices: number[];
	stopIds: string[];
};

export const FIELDWORK_MARKER_MERGE_KM = 0.002;
export const FIELDWORK_MARKER_STOP_EVENTS = [
	"click",
	"mousedown",
	"dblclick",
	"pointerdown",
] as const;

/**
 * Groups colocated A/B/C centers and numbered fieldwork stops strictly by
 * source coordinates (<= 2 m), never pixel positions.
 */
export function buildFieldworkMarkerGroups(params: {
	centers: readonly Coordinates[];
	stops: readonly FieldPlanRow[];
	targetStopId?: string | null;
	activeAnchorId?: string | null;
	locale: Locale;
}): FieldworkMarkerGroup[] {
	const {
		centers,
		stops,
		targetStopId = null,
		activeAnchorId = null,
		locale,
	} = params;
	const vi = locale === "vi";

	type RawCluster = {
		coordinates: Coordinates;
		centers: Array<{ index: number; letter: string; coords: Coordinates }>;
		stops: Array<{ index: number; row: FieldPlanRow }>;
	};
	const clusters: RawCluster[] = [];

	const attachToCluster = (coords: Coordinates): RawCluster => {
		const found = clusters.find(
			(cluster) =>
				distanceKm(cluster.coordinates, coords) <= FIELDWORK_MARKER_MERGE_KM,
		);
		if (found) return found;
		const created: RawCluster = { coordinates: coords, centers: [], stops: [] };
		clusters.push(created);
		return created;
	};

	centers.forEach((coords, index) => {
		const letter = PIN_LETTERS[index] ?? String(index + 1);
		attachToCluster(coords).centers.push({ index, letter, coords });
	});

	stops.forEach((row, index) => {
		const cluster = attachToCluster(row.coordinates);
		if (cluster.stops.length === 0) {
			// Prefer the exact stop source coordinate when merging a center and stop.
			cluster.coordinates = row.coordinates;
		}
		cluster.stops.push({ index, row });
	});

	return clusters.map((cluster) => {
		const hasCenters = cluster.centers.length > 0;
		const hasStops = cluster.stops.length > 0;
		const primaryStop = cluster.stops[0];
		const primaryCenter = cluster.centers[0];
		const coords = cluster.coordinates;
		const coordLabel = formatPointDD(coords);

		const centerBadges = cluster.centers.map((c) => c.letter);
		const stopBadges = cluster.stops.map((s) => String(s.index + 1));
		const badge = [...centerBadges, ...stopBadges].join("·");

		const kind: "center" | "stop" | "merged" =
			hasCenters && hasStops
				? "merged"
				: hasStops
					? cluster.stops.length > 1
						? "merged"
						: "stop"
					: cluster.centers.length > 1
						? "merged"
						: "center";

		const stopIdList = cluster.stops.map((s) => s.row.id);
		const centerIdList = cluster.centers.map((c) => `center:${c.index}`);
		const isTarget = Boolean(targetStopId && stopIdList.includes(targetStopId));
		const isActive = Boolean(
			activeAnchorId &&
				(stopIdList.includes(activeAnchorId) ||
					centerIdList.includes(activeAnchorId)),
		);

		const primaryId = primaryStop
			? primaryStop.row.id
			: `center:${primaryCenter?.index ?? 0}`;
		const primarySlot =
			primaryStop?.row.mapSource.slot ?? primaryCenter?.letter;
		const primaryLabel = primaryStop
			? primaryStop.row.name
			: vi
				? `Điểm ${primaryCenter?.letter ?? ""}`
				: `Site ${primaryCenter?.letter ?? ""}`;

		const ariaParts: string[] = [];
		if (hasCenters) {
			ariaParts.push(
				vi
					? `Điểm ${centerBadges.join("/")}`
					: `Site ${centerBadges.join("/")}`,
			);
		}
		if (hasStops) {
			ariaParts.push(
				vi ? `Dừng ${stopBadges.join("/")}` : `Stop ${stopBadges.join("/")}`,
			);
		}
		const nameText = cluster.stops.map((s) => s.row.name).join(" / ");
		const ariaLabel = nameText
			? `${ariaParts.join(" · ")}: ${nameText} · ${coordLabel}`
			: `${ariaParts.join(" · ")} · ${coordLabel}`;
		const tooltip = nameText
			? `${badge} · ${nameText}`
			: `${ariaParts.join(" · ")}`;

		return {
			key: [...centerIdList, ...stopIdList].join("|"),
			kind,
			badge,
			ariaLabel,
			tooltip,
			anchor: {
				kind,
				id: primaryId,
				...(primarySlot ? { slot: primarySlot } : {}),
				...(primaryStop
					? { stopId: primaryStop.row.id, stopIndex: primaryStop.index }
					: {}),
				label: primaryLabel,
				coordinates: { lat: coords.lat, lon: coords.lon },
			},
			isTarget,
			isActive,
			centerIndices: cluster.centers.map((c) => c.index),
			stopIds: stopIdList,
		};
	});
}

/** Accessible `<button type="button">` markup for A/B/C, stop, and merged pins. */
export function renderFieldworkMarkerButtonHtml(
	group: FieldworkMarkerGroup,
): string {
	const classes = [
		"fieldwork-marker-btn",
		group.kind === "center" ? "study-pin" : "fieldwork-stop-pin",
		group.kind === "merged" ? "is-merged" : "",
		group.isTarget ? "is-target" : "",
		group.isActive ? "is-active" : "",
	]
		.filter(Boolean)
		.join(" ");
	const label = escapeHtml(group.ariaLabel);
	const badge = escapeHtml(group.badge);
	const pressed = group.isActive ? "true" : "false";
	return `<button type="button" class="${classes}" aria-label="${label}" aria-pressed="${pressed}">${badge}</button>`;
}

export type LeafletFieldworkMapProps = {
	locale: Locale;
	data: Data;
	/** Server-side WeMap map token availability; never an automatic engine choice. */
	wemapAvailable?: boolean;
	selectedCodes?: string[];
	corridor?: FieldCorridor | null;
	centers?: Coordinates[];
	radiusKm?: number;
	focus?: Coordinates | null;
	zoom?: number;
	stops?: readonly FieldPlanRow[];
	targetStopId?: string | null;
	activeAnchorId?: string | null;
	selection: Selection | null;
	onSelect: (selection: Selection | null) => void;
	onSelectAnchor?: (anchor: FieldAnchorSelection) => void;
	route?: HueRoute | null;
	walkingCatchment?: FieldworkCatchmentResult | null;
	showWalkingCatchment?: boolean;
	fieldPin: Coordinates;
	onFieldPinChange: (point: Coordinates) => void;
	gps: GpsState;
	onGpsChange: (next: GpsState) => void;
	onUseGpsAsOrigin?: (coords: Coordinates) => void;
	label: string;
};

export function LeafletFieldworkMap({
	locale,
	data,
	wemapAvailable = false,
	selectedCodes = [],
	corridor = null,
	centers = [],
	radiusKm,
	focus = null,
	zoom = 14,
	stops = [],
	targetStopId = null,
	activeAnchorId = null,
	selection,
	onSelect,
	onSelectAnchor,
	route = null,
	walkingCatchment = null,
	showWalkingCatchment = true,
	fieldPin,
	onFieldPinChange,
	gps,
	onGpsChange,
	onUseGpsAsOrigin,
	label,
}: LeafletFieldworkMapProps) {
	const t = copy[locale];
	const containerRef = useRef<HTMLDivElement>(null);
	const leafletRef = useRef<typeof LeafletNS | null>(null);
	const mapRef = useRef<LeafletNS.Map | null>(null);
	const canvasRendererRef = useRef<LeafletNS.Canvas | null>(null);
	const baseRendererRef = useRef<LeafletNS.Canvas | null>(null);
	const catchmentRendererRef = useRef<LeafletNS.Canvas | null>(null);
	const poiRendererRef = useRef<LeafletNS.Canvas | null>(null);
	const routeRendererRef = useRef<LeafletNS.Canvas | null>(null);
	const gpsRendererRef = useRef<LeafletNS.Canvas | null>(null);
	const tileLayerRef = useRef<LeafletNS.GridLayer | null>(null);
	const baseGroupRef = useRef<LeafletNS.LayerGroup | null>(null);
	const catchmentGroupRef = useRef<LeafletNS.LayerGroup | null>(null);
	const poiGroupRef = useRef<LeafletNS.LayerGroup | null>(null);
	const corridorGroupRef = useRef<LeafletNS.LayerGroup | null>(null);
	const routeGroupRef = useRef<LeafletNS.LayerGroup | null>(null);
	const gpsGroupRef = useRef<LeafletNS.LayerGroup | null>(null);
	const pinMarkerRef = useRef<LeafletNS.Marker | null>(null);
	const watchIdRef = useRef<number | null>(null);
	const gpsPannedRef = useRef(false);

	const [mapReady, setMapReady] = useState(false);
	const [basemap, setBasemap] = useState<LeafletBasemap>("osm");
	const [basemapStatus, setBasemapStatus] =
		useState<LeafletBasemapStatus>("loading");
	const [engine, setEngine] = useState<FieldworkMapEngine>(() =>
		wemapAvailable ? "wemap" : "leaflet",
	);
	const [wemapStatus, setWemapStatus] = useState<
		"idle" | "loading" | "ready" | "error"
	>(() => (wemapAvailable ? "loading" : "idle"));
	const [wemapError, setWemapError] = useState<WeMapFieldworkFailure | null>(
		null,
	);
	const [retryNonce, setRetryNonce] = useState(0);
	const [viewportNonce, setViewportNonce] = useState(0);
	const [poiFilterOverride, setPoiFilterOverride] =
		useState<PoiFilterMode | null>(null);
	const effectivePoiFilter: PoiFilterMode =
		poiFilterOverride ?? (corridor || route ? "corridor" : "focus");
	const cameraRef = useRef<FieldworkMapCamera | null>(null);
	const weMapControlRef = useRef<FieldworkMapControl | null>(null);
	const engineRef = useRef<FieldworkMapEngine>(engine);
	engineRef.current = engine;
	const wemapActiveRef = useRef(Boolean(wemapAvailable));
	const wemapReasonId = useId();
	const focusKey = focus ? `${focus.lat},${focus.lon},${zoom}` : `none,${zoom}`;
	const lastFocusKeyRef = useRef(focusKey);
	const lastRouteRef = useRef<HueRoute | null>(route);
	const initialFocusRef = useRef(focus);
	initialFocusRef.current = focus;
	const initialZoomRef = useRef(zoom);
	initialZoomRef.current = zoom;

	const rememberLeafletCamera = useCallback((map: LeafletNS.Map) => {
		const center = map.getCenter();
		const bounds = map.getBounds();
		const camera = normalizeFieldworkCamera({
			source: "leaflet",
			center: [center.lng, center.lat],
			zoom: map.getZoom(),
			bounds: {
				west: bounds.getWest(),
				south: bounds.getSouth(),
				east: bounds.getEast(),
				north: bounds.getNorth(),
			},
		});
		if (camera) cameraRef.current = camera;
	}, []);
	const markerGroups = useMemo(
		() =>
			buildFieldworkMarkerGroups({
				centers,
				stops,
				targetStopId,
				activeAnchorId,
				locale,
			}),
		[centers, stops, targetStopId, activeAnchorId, locale],
	);
	const callbacksRef = useRef({
		onSelect,
		onSelectAnchor,
		onFieldPinChange,
		onGpsChange,
	});
	callbacksRef.current = {
		onSelect,
		onSelectAnchor,
		onFieldPinChange,
		onGpsChange,
	};

	// Pre-filter roads into corridor highlight segments + local/major network for fast Canvas rendering.
	const roadSlices = useMemo(() => {
		const features = data.roads?.features ?? [];
		if (!features.length) {
			return {
				corridorFeatures: [] as GeoJSON.Feature[],
				networkFeatures: [] as GeoJSON.Feature[],
			};
		}
		const anchor = corridor?.midpoint ?? focus ?? fieldPin;
		const corridorFeatures: GeoJSON.Feature[] = [];
		const networkFeatures: GeoJSON.Feature[] = [];
		for (const feature of features) {
			const props = roadProperties(feature);
			if (corridor && props.name === corridor.name) {
				corridorFeatures.push(feature);
			}
			if (MAJOR_ROAD_KINDS.has(props.kind)) {
				networkFeatures.push(feature);
				continue;
			}
			const sample = firstCoord(feature);
			if (
				sample &&
				distanceKm(anchor, { lon: sample[0], lat: sample[1] }) <= 1.2
			) {
				networkFeatures.push(feature);
			}
		}
		return { corridorFeatures, networkFeatures };
	}, [data.roads, corridor, focus, fieldPin]);

	const poiEntries = useMemo(() => {
		return toFieldworkPoiEntries(data.pois?.features ?? []);
	}, [data.pois]);

	const activeCorridorSegments = useMemo(() => {
		return [
			...extractLineSegments(roadSlices.corridorFeatures),
			...routeCoordsToSegments(route?.geometry.coordinates),
		];
	}, [roadSlices.corridorFeatures, route]);

	// Initialize Leaflet map strictly on the client with dynamic import.
	useEffect(() => {
		if (engine !== "leaflet" || typeof window === "undefined") return;
		const element = containerRef.current;
		if (!element) return;
		let disposed = false;
		const savedCamera = cameraRef.current;
		const initialFocus = initialFocusRef.current;
		const initialCenter: [number, number] = savedCamera
			? [savedCamera.center[1], savedCamera.center[0]]
			: initialFocus
				? [initialFocus.lat, initialFocus.lon]
				: DEFAULT_CENTER;
		const initialZoom = savedCamera
			? convertFieldworkZoom(savedCamera.source, "leaflet", savedCamera.zoom)
			: initialZoomRef.current;
		lastFocusKeyRef.current = initialFocus
			? `${initialFocus.lat},${initialFocus.lon},${initialZoomRef.current}`
			: `none,${initialZoomRef.current}`;

		const init = async () => {
			const [leafletModule] = await Promise.all([
				import("leaflet"),
				// @ts-expect-error -- Leaflet CSS side-effect chunk resolved by Next.js bundler
				import("leaflet/dist/leaflet.css"),
			]);
			if (disposed || !containerRef.current) return;
			const L = (leafletModule.default ?? leafletModule) as typeof LeafletNS;
			leafletRef.current = L;

			const renderer = L.canvas({ padding: 0.5 });
			canvasRendererRef.current = renderer;

			const map = L.map(containerRef.current, {
				center: initialCenter,
				zoom: initialZoom,
				zoomControl: false,
				attributionControl: false,
				preferCanvas: true,
				renderer,
			});
			if (savedCamera) {
				const bounds = leafletBoundsOfCamera(savedCamera);
				if (bounds) {
					try {
						map.fitBounds(bounds, { animate: false });
					} catch {
						/* ignore fit errors on a zero-size container */
					}
				}
			}

			// Dedicated z-order panes so stops & draggable pin (markerPane 600+)
			// always sit cleanly above POIs, corridor lines, route, and GPS.
			const basePane = map.createPane("basePane");
			basePane.style.zIndex = "350";
			const catchmentPane = map.createPane("catchmentPane");
			catchmentPane.style.zIndex = "390";
			const poiPane = map.createPane("poiPane");
			poiPane.style.zIndex = "410";
			const corridorPane = map.createPane("corridorPane");
			corridorPane.style.zIndex = "430";
			const routePane = map.createPane("routePane");
			routePane.style.zIndex = "450";
			const gpsPane = map.createPane("gpsPane");
			gpsPane.style.zIndex = "470";

			baseRendererRef.current = L.canvas({ padding: 0.5, pane: "basePane" });
			catchmentRendererRef.current = L.canvas({
				padding: 0.5,
				pane: "catchmentPane",
			});
			poiRendererRef.current = L.canvas({ padding: 0.5, pane: "poiPane" });
			canvasRendererRef.current = L.canvas({
				padding: 0.5,
				pane: "corridorPane",
			});
			routeRendererRef.current = L.canvas({ padding: 0.5, pane: "routePane" });
			gpsRendererRef.current = L.canvas({ padding: 0.5, pane: "gpsPane" });

			baseGroupRef.current = L.layerGroup().addTo(map);
			catchmentGroupRef.current = L.layerGroup().addTo(map);
			poiGroupRef.current = L.layerGroup().addTo(map);
			corridorGroupRef.current = L.layerGroup().addTo(map);
			routeGroupRef.current = L.layerGroup().addTo(map);
			gpsGroupRef.current = L.layerGroup().addTo(map);

			map.on("moveend zoomend", () => {
				rememberLeafletCamera(map);
				setViewportNonce((n) => n + 1);
			});

			map.on("click", (event: LeafletNS.LeafletMouseEvent) => {
				callbacksRef.current.onFieldPinChange({
					lat: Number(event.latlng.lat.toFixed(7)),
					lon: Number(event.latlng.lng.toFixed(7)),
				});
			});

			mapRef.current = map;
			setMapReady(true);

			if (typeof ResizeObserver !== "undefined" && containerRef.current) {
				const resizeObserver = new ResizeObserver(() => {
					try {
						map.invalidateSize({ animate: false, pan: false });
					} catch {
						/* ignore disposed map */
					}
				});
				resizeObserver.observe(containerRef.current);
				map.once("unload", () => resizeObserver.disconnect());
			}
		};

		void init().catch(() => {
			if (!disposed) {
				setBasemapStatus("fallback");
			}
		});

		return () => {
			disposed = true;
			try {
				if (mapRef.current) rememberLeafletCamera(mapRef.current);
				pinMarkerRef.current?.remove();
				pinMarkerRef.current = null;
				mapRef.current?.remove();
			} catch {
				/* ignore teardown races */
			}
			mapRef.current = null;
			leafletRef.current = null;
			tileLayerRef.current = null;
			baseGroupRef.current = null;
			catchmentGroupRef.current = null;
			catchmentRendererRef.current = null;
			poiGroupRef.current = null;
			corridorGroupRef.current = null;
			routeGroupRef.current = null;
			gpsGroupRef.current = null;
			setMapReady(false);
		};
	}, [engine, rememberLeafletCamera]);

	// GPS watch stays alive across engine switches and only stops on unmount.
	useEffect(
		() => () => {
			if (
				watchIdRef.current !== null &&
				typeof navigator !== "undefined" &&
				navigator.geolocation
			) {
				navigator.geolocation.clearWatch(watchIdRef.current);
				watchIdRef.current = null;
			}
		},
		[],
	);

	// Sync the selected tile basemap; tile errors surface an error instead of switching source.
	useEffect(() => {
		const L = leafletRef.current;
		const map = mapRef.current;
		if (!mapReady || !L || !map || retryNonce < 0) return;

		if (tileLayerRef.current) {
			try {
				map.removeLayer(tileLayerRef.current);
			} catch {
				/* ignore */
			}
			tileLayerRef.current = null;
		}

		if (basemap === "local") {
			setBasemapStatus("ready");
			return;
		}

		if (typeof navigator !== "undefined" && navigator.onLine === false) {
			setBasemapStatus("fallback");
			return;
		}

		const url = basemap === "satellite" ? ESRI_SATELLITE_URL : OSM_TILE_URL;
		let tileErrors = 0;
		const onOffline = () => setBasemapStatus("fallback");
		setBasemapStatus("loading");

		// Render remote raster tiles onto off-DOM-decoded `<canvas>` tiles via
		// Leaflet GridLayer so blocked/offline tiles never leave undecodable
		// `<img>` nodes in the DOM while still emitting Leaflet tileload/tileerror.
		const inflight = new Map<HTMLElement, HTMLImageElement>();
		// SAFETY: Leaflet extend preserves the GridLayer constructor; only createTile changes.
		const CanvasTileLayer = L.GridLayer.extend({
			createTile(
				this: LeafletNS.GridLayer,
				coords: LeafletNS.Coords,
				done: LeafletNS.DoneCallback,
			) {
				const tile = document.createElement("canvas");
				const size = this.getTileSize();
				tile.width = size.x;
				tile.height = size.y;
				const img = new Image();
				img.crossOrigin = "anonymous";
				let triedFallback = false;
				inflight.set(tile, img);
				img.onload = () => {
					inflight.delete(tile);
					const ctx = tile.getContext("2d");
					if (ctx) ctx.drawImage(img, 0, 0, size.x, size.y);
					done(undefined, tile);
				};
				img.onerror = () => {
					if (basemap === "osm" && !triedFallback) {
						triedFallback = true;
						img.src = L.Util.template(OSM_FALLBACK_TILE_URL, {
							x: coords.x,
							y: coords.y,
							z: coords.z,
						});
						return;
					}
					inflight.delete(tile);
					// Leaflet hides failed tiles. Mark the missing imagery under the local vector overlays.
					const ctx = tile.getContext("2d");
					if (ctx) {
						ctx.fillStyle = "#edf3f2";
						ctx.fillRect(0, 0, size.x, size.y);
						ctx.strokeStyle = "#dce8e6";
						ctx.strokeRect(0, 0, size.x, size.y);
						tile.style.visibility = "visible";
					}
					done(new Error("leaflet-tile-error"), tile);
				};
				img.src = L.Util.template(url, {
					x: coords.x,
					y: coords.y,
					z: coords.z,
				});
				return tile;
			},
		}) as unknown as new (
			options?: LeafletNS.GridLayerOptions,
		) => LeafletNS.GridLayer;

		const layer = new CanvasTileLayer({
			maxZoom: 19,
		});

		layer.on("tileunload", (event: LeafletNS.TileEvent) => {
			const pending = inflight.get(event.tile);
			if (pending) {
				pending.onload = null;
				pending.onerror = null;
				pending.src = "";
				inflight.delete(event.tile);
			}
		});

		layer.on("tileload", () => {
			tileErrors = 0;
			setBasemapStatus("ready");
		});

		layer.on("tileerror", () => {
			tileErrors += 1;
			if (tileErrors === LEAFLET_TILE_ERROR_THRESHOLD) {
				setBasemapStatus("fallback");
			}
		});

		layer.addTo(map);
		layer.bringToBack();
		tileLayerRef.current = layer;
		window.addEventListener("offline", onOffline);

		return () => {
			window.removeEventListener("offline", onOffline);
			for (const img of inflight.values()) {
				img.onload = null;
				img.onerror = null;
				img.src = "";
			}
			inflight.clear();
			layer.off("tileunload");
			layer.off("tileload");
			layer.off("tileerror");
			try {
				map.removeLayer(layer);
			} catch {
				/* ignore */
			}
			if (tileLayerRef.current === layer) tileLayerRef.current = null;
		};
	}, [mapReady, basemap, retryNonce]);

	// Sync base vector layers: city boundary, wards, and road network.
	useEffect(() => {
		const L = leafletRef.current;
		const group = baseGroupRef.current;
		const renderer = baseRendererRef.current ?? canvasRendererRef.current;
		if (!mapReady || !L || !group || !renderer) return;

		group.clearLayers();
		const selectedSet = new Set(selectedCodes);
		const isLocal = basemap === "local";
		const isSatellite = basemap === "satellite";

		if (data.city?.features?.length) {
			L.geoJSON(data.city, {
				interactive: false,
				style: {
					renderer,
					color: isSatellite ? "#f8fafc" : colors.city,
					weight: isLocal ? 2 : 1.5,
					opacity: 0.75,
					fillOpacity: isLocal ? 0.25 : 0,
					fillColor: "#f7f2e8",
				},
			}).addTo(group);
		}

		if (data.wards?.features?.length) {
			L.geoJSON(data.wards, {
				style: (feature) => {
					const props = (feature?.properties ?? {}) as Record<string, unknown>;
					const code = String(props.code ?? props.id ?? "");
					const active = selectedSet.has(code);
					return {
						renderer,
						color: active
							? "#0f766e"
							: isSatellite
								? "#cbd5e1"
								: isLocal
									? "#8f816a"
									: colors.wards,
						weight: active ? 2.4 : isLocal ? 1.15 : 0.9,
						opacity: active ? 0.95 : isLocal ? 0.85 : 0.55,
						fillColor: active ? "#0f766e" : "#efe7d8",
						fillOpacity: active ? 0.18 : isLocal ? 0.72 : 0.02,
					};
				},
				onEachFeature: (feature, layer) => {
					const props = (feature.properties ?? {}) as Record<string, unknown>;
					if (typeof props.name === "string" && props.name) {
						layer.bindTooltip(escapeHtml(props.name), {
							sticky: true,
							direction: "top",
						});
					}
				},
			}).addTo(group);
		}

		if (roadSlices.networkFeatures.length) {
			const networkCollection: GeoJSON.FeatureCollection = {
				type: "FeatureCollection",
				features: roadSlices.networkFeatures,
			};
			L.geoJSON(networkCollection, {
				interactive: false,
				style: (feature) => {
					const props = feature ? roadProperties(feature) : null;
					const major = props ? MAJOR_ROAD_KINDS.has(props.kind) : false;
					if (isLocal) {
						return {
							renderer,
							color: props?.alley
								? colors.alley
								: major
									? colors.roads
									: "#b8ab96",
							weight: major ? 2.1 : 1.15,
							opacity: major ? 0.85 : 0.65,
						};
					}
					return {
						renderer,
						color: props?.alley ? colors.alley : colors.roads,
						weight: major ? 1.4 : 1,
						opacity: props?.alley ? 0.5 : 0.25,
					};
				},
			}).addTo(group);
		}
	}, [mapReady, data.city, data.wards, roadSlices, selectedCodes, basemap]);

	// Sync 5 / 10 / 15 min walking catchment rings outer-to-inner (15 → 10 → 5).
	useEffect(() => {
		const L = leafletRef.current;
		const group = catchmentGroupRef.current;
		const renderer = catchmentRendererRef.current ?? canvasRendererRef.current;
		if (!mapReady || !L || !group || !renderer) return;

		group.clearLayers();
		if (!showWalkingCatchment || !walkingCatchment) return;

		const isFallback = walkingCatchment.mode === "radius-fallback";
		const ringStyles: Record<
			5 | 10 | 15,
			{ color: string; weight: number; opacity: number; fillOpacity: number }
		> = {
			15: { color: "#0f766e", weight: 1.5, opacity: 0.72, fillOpacity: 0.07 },
			10: { color: "#0b6e75", weight: 1.8, opacity: 0.82, fillOpacity: 0.11 },
			5: { color: "#0a5a54", weight: 2.2, opacity: 0.92, fillOpacity: 0.16 },
		};

		const orderedRings = [...walkingCatchment.rings].sort(
			(a, b) => b.minutes - a.minutes,
		);
		for (const ring of orderedRings) {
			if (!ring.geometry) continue;
			const visual = ringStyles[ring.minutes];
			const feature: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon> = {
				type: "Feature",
				properties: { minutes: ring.minutes, mode: walkingCatchment.mode },
				geometry: ring.geometry,
			};
			L.geoJSON(feature, {
				interactive: false,
				style: {
					renderer,
					pane: "catchmentPane",
					color: visual.color,
					weight: visual.weight,
					opacity: visual.opacity,
					fillColor: visual.color,
					fillOpacity: visual.fillOpacity,
					dashArray: isFallback ? "6 5" : undefined,
				},
			}).addTo(group);
		}
	}, [mapReady, walkingCatchment, showWalkingCatchment]);

	// Sync named POI markers with corridor filtering & screen-grid clustering.
	useEffect(() => {
		const L = leafletRef.current;
		const map = mapRef.current;
		const group = poiGroupRef.current;
		const renderer = poiRendererRef.current ?? canvasRendererRef.current;
		if (!mapReady || !L || !map || !group || !renderer || viewportNonce < 0)
			return;

		group.clearLayers();
		const selectedId =
			selection?.dataset === "pois"
				? pointProperties(selection.feature).id
				: null;

		const visibleEntries = filterFieldworkPois({
			entries: poiEntries,
			mode: effectivePoiFilter,
			segments: activeCorridorSegments,
			pin: fieldPin,
			selectedId,
			radiusKm: DEFAULT_POI_CORRIDOR_RADIUS_KM,
		});
		if (!visibleEntries.length) return;

		const clustered = clusterFieldworkPois({
			entries: visibleEntries,
			project: (coords) => {
				const pt = map.latLngToContainerPoint([coords.lat, coords.lon]);
				return { x: pt.x, y: pt.y };
			},
			cellSizePx: DEFAULT_POI_CLUSTER_CELL_PX,
			selectedId,
		});

		for (const item of clustered) {
			if (item.kind === "single") {
				const { feature, coords, id, name } = item.entry;
				const isSelected = selectedId !== null && id === selectedId;
				const marker = L.circleMarker([coords.lat, coords.lon], {
					renderer,
					pane: "poiPane",
					radius: isSelected ? 7.5 : 4.5,
					color: isSelected ? "#c22e62" : "#ffffff",
					weight: isSelected ? 2.5 : 1.2,
					fillColor: isSelected ? "#ffffff" : colors.pois,
					fillOpacity: isSelected ? 1 : 0.85,
				});
				marker.bindTooltip(escapeHtml(name), {
					direction: "top",
					offset: [0, -6],
				});
				marker.on("click", (event: LeafletNS.LeafletMouseEvent) => {
					L.DomEvent.stopPropagation(event);
					callbacksRef.current.onSelect({ dataset: "pois", feature });
				});
				marker.addTo(group);
			} else {
				const clusterLabel = t.poiClusterTooltip(item.count);
				const pill = L.marker([item.coords.lat, item.coords.lon], {
					pane: "poiPane",
					zIndexOffset: 0,
					keyboard: true,
					icon: L.divIcon({
						className: "fieldwork-poi-cluster-wrap",
						html: `<button type="button" class="fieldwork-poi-cluster-pill" aria-label="${escapeHtml(clusterLabel)}" style="display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:24px;padding:0 6px;border-radius:999px;background:#0f766e;color:#ffffff;border:1.5px solid #ffffff;font-size:12px;font-weight:700;cursor:pointer;box-shadow:0 1px 3px rgba(0,0,0,0.3);">${item.count}</button>`,
						iconSize: [28, 24],
						iconAnchor: [14, 12],
					}),
				});
				const zoomCluster = () => {
					const nextZoom = Math.min(
						map.getMaxZoom?.() ?? 19,
						map.getZoom() + 2,
					);
					map.setView([item.coords.lat, item.coords.lon], nextZoom);
				};
				pill.bindTooltip(escapeHtml(clusterLabel), {
					direction: "top",
					offset: [0, -10],
				});
				pill.on("add", () => {
					const el = pill.getElement();
					if (!el) return;
					L.DomEvent.disableClickPropagation(el);
					const btn = el.querySelector("button");
					if (btn) {
						btn.addEventListener("keydown", (e: KeyboardEvent) => {
							if (e.key === "Enter" || e.key === " ") {
								e.preventDefault();
								e.stopPropagation();
								zoomCluster();
							}
						});
					}
				});
				pill.on("click", (event: LeafletNS.LeafletMouseEvent) => {
					L.DomEvent.stopPropagation(event);
					zoomCluster();
				});
				pill.addTo(group);
			}
		}
	}, [
		mapReady,
		poiEntries,
		selection,
		effectivePoiFilter,
		activeCorridorSegments,
		fieldPin,
		viewportNonce,
		t,
	]);

	// Sync corridor geometry, bridge end circles/pins, and numbered fieldwork stops.
	useEffect(() => {
		const L = leafletRef.current;
		const group = corridorGroupRef.current;
		const renderer = canvasRendererRef.current;
		if (!mapReady || !L || !group || !renderer) return;

		group.clearLayers();

		if (roadSlices.corridorFeatures.length) {
			L.geoJSON(
				{
					type: "FeatureCollection",
					features: roadSlices.corridorFeatures,
				} as GeoJSON.FeatureCollection,
				{
					interactive: false,
					style: {
						renderer,
						color: "#0f766e",
						weight: 6,
						opacity: 0.9,
						lineCap: "round",
					},
				},
			).addTo(group);
		}

		const scanMeters = Math.max(0, (radiusKm ?? 0) * 1000);
		centers.forEach((center) => {
			if (scanMeters > 0) {
				L.circle([center.lat, center.lon], {
					renderer,
					radius: scanMeters,
					color: "#0f766e",
					weight: 1.8,
					dashArray: "6 6",
					fillColor: "#0f766e",
					fillOpacity: 0.08,
					interactive: false,
				}).addTo(group);
			}
		});

		const markerGroups = buildFieldworkMarkerGroups({
			centers,
			stops,
			targetStopId,
			activeAnchorId,
			locale,
		});

		markerGroups.forEach((markerGroup) => {
			const isMerged = markerGroup.kind === "merged";
			const size: [number, number] = isMerged
				? [Math.max(40, markerGroup.badge.length * 9 + 14), 32]
				: markerGroup.kind === "center"
					? [32, 32]
					: [28, 28];
			const zIndexOffset = markerGroup.isActive
				? 820
				: markerGroup.isTarget
					? 760
					: markerGroup.kind === "merged"
						? 700
						: markerGroup.kind === "stop"
							? 650
							: 420;
			const marker = L.marker(
				[
					markerGroup.anchor.coordinates.lat,
					markerGroup.anchor.coordinates.lon,
				],
				{
					interactive: true,
					keyboard: false,
					zIndexOffset,
					icon: L.divIcon({
						className:
							markerGroup.kind === "center"
								? "fieldwork-leaflet-pin-wrap"
								: "fieldwork-stop-pin-wrap",
						html: renderFieldworkMarkerButtonHtml(markerGroup),
						iconSize: size,
						iconAnchor: [size[0] / 2, size[1] / 2],
					}),
				},
			);
			marker.bindTooltip(escapeHtml(markerGroup.tooltip), {
				direction: "top",
				offset: [0, -Math.round(size[1] / 2)],
			});
			const selectMarkerGroup = () => {
				if (callbacksRef.current.onSelectAnchor) {
					callbacksRef.current.onSelectAnchor(markerGroup.anchor);
				} else {
					callbacksRef.current.onFieldPinChange({
						lat: markerGroup.anchor.coordinates.lat,
						lon: markerGroup.anchor.coordinates.lon,
					});
				}
			};
			for (const eventName of FIELDWORK_MARKER_STOP_EVENTS) {
				marker.on(eventName, (event: LeafletNS.LeafletEvent) => {
					L.DomEvent.stopPropagation(event);
					if (eventName === "click") selectMarkerGroup();
				});
			}
			marker.addTo(group);
			const element = marker.getElement();
			if (element) {
				L.DomEvent.disableClickPropagation(element);
				for (const domEvent of FIELDWORK_MARKER_STOP_EVENTS) {
					element.addEventListener(domEvent, (event) => {
						event.stopPropagation();
					});
				}
				const button = element.querySelector<HTMLButtonElement>(
					"button.fieldwork-marker-btn",
				);
				if (button) {
					button.addEventListener("click", (event) => {
						event.preventDefault();
						event.stopPropagation();
						selectMarkerGroup();
					});
					button.addEventListener("keydown", (event) => {
						if (event.key === "Enter" || event.key === " ") {
							event.preventDefault();
							event.stopPropagation();
							selectMarkerGroup();
						}
					});
				}
			}
		});
	}, [
		mapReady,
		roadSlices.corridorFeatures,
		centers,
		radiusKm,
		stops,
		targetStopId,
		activeAnchorId,
		locale,
	]);

	// Sync active route polyline: solid road line vs dashed straight-line fallback.
	useEffect(() => {
		const L = leafletRef.current;
		const map = mapRef.current;
		const group = routeGroupRef.current;
		if (!mapReady || !L || !map || !group) return;

		group.clearLayers();
		const shouldFit = lastRouteRef.current !== route;
		lastRouteRef.current = route;
		if (!route || route.geometry.coordinates.length < 2) return;

		const latLngs: [number, number][] = route.geometry.coordinates.map(
			([lon, lat]) => [lat, lon],
		);

		const renderer =
			routeRendererRef.current ?? canvasRendererRef.current ?? undefined;
		let primaryLine: LeafletNS.Polyline;
		if (route.estimate) {
			primaryLine = L.polyline(latLngs, {
				renderer,
				color: "#5f6b7a",
				weight: 3.5,
				opacity: 0.95,
				dashArray: "8 8",
				lineCap: "round",
			}).addTo(group);
		} else {
			L.polyline(latLngs, {
				renderer,
				color: "#0d47a1",
				weight: 8,
				opacity: 0.85,
				lineCap: "round",
				lineJoin: "round",
			}).addTo(group);
			primaryLine = L.polyline(latLngs, {
				renderer,
				color: "#1a73e8",
				weight: 5,
				opacity: 1,
				lineCap: "round",
				lineJoin: "round",
			}).addTo(group);
		}

		if (shouldFit) {
			try {
				const bounds = primaryLine.getBounds();
				if (bounds.isValid()) {
					map.fitBounds(bounds, { padding: [44, 44], maxZoom: 16 });
				}
			} catch {
				/* ignore fitBounds errors on zero-area routes */
			}
		}
	}, [mapReady, route]);

	// Sync draggable fieldwork pin.
	useEffect(() => {
		const L = leafletRef.current;
		const map = mapRef.current;
		if (!mapReady || !L || !map) return;

		if (!pinMarkerRef.current) {
			const marker = L.marker([fieldPin.lat, fieldPin.lon], {
				draggable: true,
				autoPan: true,
				zIndexOffset: 900,
				icon: L.divIcon({
					className: "fieldwork-drag-pin-wrap",
					html: '<span class="fieldwork-drag-pin" aria-hidden="true">⌖</span>',
					iconSize: [34, 34],
					iconAnchor: [17, 17],
				}),
			});
			marker.bindTooltip(t.pinTooltip, {
				direction: "top",
				offset: [0, -18],
			});
			marker.on("dragend", () => {
				const pos = marker.getLatLng();
				callbacksRef.current.onFieldPinChange({
					lat: Number(pos.lat.toFixed(7)),
					lon: Number(pos.lng.toFixed(7)),
				});
			});
			marker.addTo(map);
			pinMarkerRef.current = marker;
		} else {
			const current = pinMarkerRef.current.getLatLng();
			if (
				Math.abs(current.lat - fieldPin.lat) > 1e-7 ||
				Math.abs(current.lng - fieldPin.lon) > 1e-7
			) {
				pinMarkerRef.current.setLatLng([fieldPin.lat, fieldPin.lon]);
			}
			pinMarkerRef.current.setTooltipContent(t.pinTooltip);
		}
	}, [mapReady, fieldPin.lat, fieldPin.lon, t.pinTooltip]);

	// Sync live GPS marker & accuracy circle.
	useEffect(() => {
		const L = leafletRef.current;
		const map = mapRef.current;
		const group = gpsGroupRef.current;
		if (!mapReady || !L || !map || !group) return;

		group.clearLayers();
		if (gps.status !== "active" || !gps.coords) return;

		const renderer =
			gpsRendererRef.current ?? canvasRendererRef.current ?? undefined;
		const [lat, lon] = gps.coords;
		const radius = Math.max(5, Math.min(2000, gps.accuracyMeters ?? 15));
		L.circle([lat, lon], {
			renderer,
			radius,
			color: "#1a73e8",
			weight: 1.5,
			fillColor: "#1a73e8",
			fillOpacity: 0.14,
			interactive: false,
		}).addTo(group);

		const pulse = L.circleMarker([lat, lon], {
			renderer,
			radius: 8,
			color: "#ffffff",
			weight: 2.5,
			fillColor: "#1a73e8",
			fillOpacity: 1,
			className: "fieldwork-gps-pulse",
		}).addTo(group);
		pulse.bindTooltip(t.gpsTooltip, { direction: "top", offset: [0, -10] });

		if (!gpsPannedRef.current) {
			gpsPannedRef.current = true;
			map.setView([lat, lon], Math.max(map.getZoom(), 15));
		}
	}, [mapReady, gps, t.gpsTooltip]);

	// Re-center map only when focus changes explicitly, never on an engine switch.
	const focusLat = focus?.lat;
	const focusLon = focus?.lon;
	useEffect(() => {
		if (focusKey === lastFocusKeyRef.current) return;
		lastFocusKeyRef.current = focusKey;
		const map = mapRef.current;
		if (!mapReady || !map || focusLat === undefined || focusLon === undefined)
			return;
		map.setView([focusLat, focusLon], zoom);
	}, [mapReady, focusKey, focusLat, focusLon, zoom]);

	const stopGpsWatch = useCallback(() => {
		if (
			watchIdRef.current !== null &&
			typeof navigator !== "undefined" &&
			navigator.geolocation
		) {
			navigator.geolocation.clearWatch(watchIdRef.current);
			watchIdRef.current = null;
		}
		gpsPannedRef.current = false;
	}, []);

	const toggleGps = () => {
		if (gps.status === "active" || gps.status === "locating") {
			stopGpsWatch();
			onGpsChange({ status: "idle" });
			return;
		}
		if (
			typeof navigator === "undefined" ||
			!("geolocation" in navigator) ||
			!navigator.geolocation
		) {
			onGpsChange({ status: "unavailable", message: t.gpsUnsupported });
			return;
		}
		stopGpsWatch();
		gpsPannedRef.current = false;
		onGpsChange({ status: "locating", message: t.gpsWaiting });
		try {
			watchIdRef.current = navigator.geolocation.watchPosition(
				(position) => {
					const lat = Number(position.coords.latitude.toFixed(7));
					const lon = Number(position.coords.longitude.toFixed(7));
					const accuracyMeters = Number.isFinite(position.coords.accuracy)
						? Math.round(position.coords.accuracy)
						: undefined;
					callbacksRef.current.onGpsChange({
						status: "active",
						coords: [lat, lon],
						accuracyMeters,
						updatedAt: position.timestamp || Date.now(),
					});
				},
				(err) => {
					const mapped = mapGeolocationError(err.code, locale);
					stopGpsWatch();
					callbacksRef.current.onGpsChange(mapped);
				},
				{
					enableHighAccuracy: true,
					timeout: 12_000,
					maximumAge: 5_000,
				},
			);
		} catch {
			onGpsChange({ status: "error", message: t.gpsUnknown });
		}
	};

	const fitMapView = () => {
		if (engine === "wemap") {
			weMapControlRef.current?.fitView();
			return;
		}
		const L = leafletRef.current;
		const map = mapRef.current;
		if (!L || !map) return;
		const points: [number, number][] = [];
		for (const center of centers) points.push([center.lat, center.lon]);
		for (const stop of stops)
			points.push([stop.coordinates.lat, stop.coordinates.lon]);
		points.push([fieldPin.lat, fieldPin.lon]);
		if (gps.status === "active" && gps.coords) points.push(gps.coords);
		if (points.length >= 2) {
			map.fitBounds(L.latLngBounds(points), {
				padding: [40, 40],
				maxZoom: 16,
			});
		} else if (focus) {
			map.setView([focus.lat, focus.lon], zoom);
		} else {
			map.setView(DEFAULT_CENTER, 13);
		}
	};

	const selectBasemap = (next: LeafletBasemap) => {
		wemapActiveRef.current = false;
		setEngine("leaflet");
		setBasemap(next);
		setBasemapStatus(next === "local" ? "ready" : "loading");
		setRetryNonce((n) => n + 1);
		setWemapStatus("idle");
		setWemapError(null);
	};

	const startWeMap = () => {
		if (!wemapAvailable || engineRef.current === "wemap") return;
		wemapActiveRef.current = true;
		setWemapError(null);
		setWemapStatus("loading");
		setEngine("wemap");
	};

	const handleWeMapReady = useCallback(() => {
		if (!wemapActiveRef.current || engineRef.current !== "wemap") return;
		setWemapStatus("ready");
	}, []);

	const handleWeMapFailure = useCallback((reason: WeMapFieldworkFailure) => {
		if (!wemapActiveRef.current || engineRef.current !== "wemap") return;
		wemapActiveRef.current = false;
		setWemapError(reason);
		setWemapStatus("error");
		setEngine("leaflet");
	}, []);

	const retryOnlineTiles = () => {
		setBasemapStatus("loading");
		setRetryNonce((n) => n + 1);
	};

	const gpsActiveCoords: Coordinates | null =
		gps.status === "active" && gps.coords
			? { lat: gps.coords[0], lon: gps.coords[1] }
			: null;

	return (
		<div
			className="study-map fieldwork-leaflet-frame"
			role="group"
			aria-label={label}
			data-map-engine={engine}
			data-map-basemap={engine === "wemap" ? "wemap" : basemap}
			data-basemap-status={
				engine === "wemap"
					? wemapStatus === "ready"
						? "ready"
						: wemapStatus === "error"
							? "fallback"
							: "loading"
					: basemapStatus
			}
			data-wemap-error={wemapError ?? undefined}
		>
			<div className="fieldwork-leaflet-toolbar">
				<div
					className="fieldwork-leaflet-group"
					role="group"
					aria-label={t.basemapGroup}
				>
					<button
						type="button"
						aria-pressed={engine === "leaflet" && basemap === "osm"}
						onClick={() => selectBasemap("osm")}
					>
						{t.osm}
					</button>
					<button
						type="button"
						aria-pressed={engine === "leaflet" && basemap === "satellite"}
						onClick={() => selectBasemap("satellite")}
					>
						{t.satellite}
					</button>
					<button
						type="button"
						aria-pressed={engine === "leaflet" && basemap === "local"}
						onClick={() => selectBasemap("local")}
					>
						{t.local}
					</button>
					<button
						type="button"
						aria-pressed={engine === "wemap"}
						disabled={!wemapAvailable}
						title={!wemapAvailable ? t.wemapUnavailable : undefined}
						aria-describedby={!wemapAvailable ? wemapReasonId : undefined}
						onClick={startWeMap}
					>
						{t.wemap}
					</button>
				</div>
				<div
					className="fieldwork-leaflet-group"
					role="group"
					aria-label={t.poiFilterGroup}
				>
					<button
						type="button"
						aria-pressed={effectivePoiFilter === "corridor"}
						onClick={() => setPoiFilterOverride("corridor")}
					>
						{t.poiCorridor}
					</button>
					<button
						type="button"
						aria-pressed={effectivePoiFilter === "focus"}
						onClick={() => setPoiFilterOverride("focus")}
					>
						{t.poiFocus}
					</button>
					<button
						type="button"
						aria-pressed={effectivePoiFilter === "all"}
						onClick={() => setPoiFilterOverride("all")}
					>
						{t.poiAll}
					</button>
					<button
						type="button"
						aria-pressed={effectivePoiFilter === "hidden"}
						onClick={() => setPoiFilterOverride("hidden")}
					>
						{t.poiHidden}
					</button>
				</div>
				<div className="fieldwork-leaflet-group">
					<button
						type="button"
						aria-pressed={gps.status === "active" || gps.status === "locating"}
						onClick={toggleGps}
					>
						{gps.status === "active"
							? t.gpsStop
							: gps.status === "locating"
								? t.gpsLocating
								: t.gpsStart}
					</button>
					<button
						type="button"
						className="fieldwork-zoom"
						aria-label={t.zoomIn}
						onClick={() =>
							engine === "wemap"
								? weMapControlRef.current?.zoomIn()
								: mapRef.current?.zoomIn()
						}
					>
						+
					</button>
					<button
						type="button"
						className="fieldwork-zoom"
						aria-label={t.zoomOut}
						onClick={() =>
							engine === "wemap"
								? weMapControlRef.current?.zoomOut()
								: mapRef.current?.zoomOut()
						}
					>
						−
					</button>
					<button type="button" onClick={fitMapView}>
						{t.fitView}
					</button>
				</div>
			</div>

			{!wemapAvailable && (
				<div
					className="fieldwork-leaflet-banner"
					role="status"
					data-wemap-disabled="true"
				>
					<span id={wemapReasonId}>{t.wemapUnavailable}</span>
				</div>
			)}

			{wemapError && engine === "leaflet" && (
				<div
					className="fieldwork-leaflet-banner"
					role="status"
					data-wemap-error="true"
				>
					<span>{t.wemapFailed}</span>
					<button type="button" onClick={startWeMap}>
						{t.retryWemap}
					</button>
				</div>
			)}

			{engine === "wemap" && wemapStatus !== "ready" && (
				<div
					className="fieldwork-leaflet-banner"
					role="status"
					data-wemap-loading="true"
				>
					<span>{t.wemapLoading}</span>
				</div>
			)}

			{engine === "leaflet" && basemapStatus === "fallback" && (
				<div
					className="fieldwork-leaflet-banner"
					role="status"
					data-basemap-error="true"
				>
					<span>
						{basemap === "osm"
							? "OSM"
							: basemap === "satellite"
								? t.satellite
								: t.local}
						: {t.sourceError}
					</span>
					<button type="button" onClick={retryOnlineTiles}>
						{t.retryTiles}
					</button>
				</div>
			)}

			{gps.status !== "idle" && (
				<div className="fieldwork-gps-bar" role="status" aria-live="polite">
					{gpsActiveCoords ? (
						<>
							<span className="fieldwork-gps-coords">
								<strong>GPS</strong>{" "}
								<code>{formatPointDD(gpsActiveCoords)}</code> ·{" "}
								<code>{formatPointDMS(gpsActiveCoords)}</code> ·{" "}
								<code>
									{formatUtm48N(gpsActiveCoords.lon, gpsActiveCoords.lat)}
								</code>
								{gps.accuracyMeters !== undefined
									? ` · ${t.gpsAccuracy(gps.accuracyMeters)}`
									: ""}
							</span>
							{onUseGpsAsOrigin && (
								<button
									type="button"
									onClick={() => onUseGpsAsOrigin(gpsActiveCoords)}
								>
									{t.gpsUseOrigin}
								</button>
							)}
						</>
					) : (
						<span>{gps.message ?? t.gpsWaiting}</span>
					)}
				</div>
			)}

			<div className="fieldwork-leaflet-viewport">
				{engine === "wemap" ? (
					<WeMapFieldworkCanvas
						locale={locale}
						data={data}
						selectedCodes={selectedCodes}
						corridorFeatures={roadSlices.corridorFeatures}
						centers={centers}
						radiusKm={radiusKm}
						focus={focus}
						zoom={zoom}
						stops={stops}
						markerGroups={markerGroups}
						selection={selection}
						onSelect={onSelect}
						onSelectAnchor={onSelectAnchor}
						route={route}
						fieldPin={fieldPin}
						onFieldPinChange={onFieldPinChange}
						gps={gps}
						gpsPannedRef={gpsPannedRef}
						poiFilter={effectivePoiFilter}
						cameraRef={cameraRef}
						controlRef={weMapControlRef}
						onReady={handleWeMapReady}
						onFailure={handleWeMapFailure}
						label={label}
						pinTooltip={t.pinTooltip}
					/>
				) : (
					<div ref={containerRef} className="fieldwork-leaflet-canvas" />
				)}
				<HueBasemapAttribution
					provider={
						engine === "wemap"
							? wemapStatus === "ready"
								? "wemap"
								: "local"
							: basemap
					}
					locale={locale}
				/>
			</div>
		</div>
	);
}
