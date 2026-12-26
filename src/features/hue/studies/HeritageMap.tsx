"use client";

import "../hue-attribution.css";
import type { BBox } from "geojson";
import type { StyleSpecification } from "maplibre-gl";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Locale } from "../../../lib/i18n/locale";
import { hueCoDoPalette } from "../hue-map-palette";
import {
	hueLocalContextLayerIds,
	hueLocalContextLayers,
	hueLocalContextSourceIds,
	hueLocalContextZoom,
} from "../local-context";
import { alleyZoom, streetZoom } from "../roads";
import { SightSeal } from "../SightSeal";
import { type Sight, sights } from "../sights-data";
import styles from "./HeritageMap.module.css";
import { openingSights } from "./heritage-catalog";
import {
	HERITAGE_LANDMARK_BEFORE_LAYER_ID,
	HERITAGE_LANDMARK_LAYER_ID,
	HeritageLandmarkLayer,
	heritageLandmarkFocus,
	heritageLandmarkMarkerLift,
	isHeritageLandmarkId,
} from "./heritage-landmark-layer";

export type HeritageFrame = {
	sights: readonly Sight[];
	all: boolean;
};

export type HeritageMapProps = {
	locale: Locale;
	selected: Sight | null;
	onSelect: (sight: Sight | null) => void;
	frame: HeritageFrame;
	onlineBasemap: boolean;
	/** Owned by the page so the source and tools menus are mutually exclusive. */
	sourceMenuOpen: boolean;
	onSourceMenuOpenChange: (open: boolean) => void;
	/**
	 * The page's slot inside its one right rail. Zoom renders into it so the
	 * rail's buttons and the zoom buttons share a single flow and can never
	 * overlap at any viewport; without a slot (server render) it stays in place.
	 */
	zoomSlot?: HTMLElement | null;
};

type MapMode = "2d" | "3d";
type MapStatus = "loading" | "ready" | "error";
type FallbackReason = "webgl" | "load";
type MapSource = "codoco" | "satellite" | "wemap";
type MapEngine = "maplibre" | "wemap";

/** Both SDKs expose this same camera, projection and lifecycle surface. */
type HeritageMapView = {
	project(coordinates: [number, number]): { x: number; y: number };
	getContainer(): HTMLElement;
	fitBounds(
		bounds: [[number, number], [number, number]],
		options: Record<string, unknown>,
	): void;
	jumpTo(options: Record<string, unknown>): void;
	easeTo(options: Record<string, unknown>): void;
	zoomTo(zoom: number, options?: Record<string, unknown>): void;
	getZoom(): number;
	getBearing(): number;
	getCenter(): { lng: number; lat: number };
	addLayer(layer: unknown, beforeId?: string): void;
	removeLayer(id: string): void;
	triggerRepaint(): void;
	resize(): void;
	loaded(): boolean;
	on(event: string, listener: () => void): void;
	off(event: string, listener: () => void): void;
	setLayoutProperty(id: string, property: string, value: unknown): void;
	setFilter(id: string, filter: unknown[]): void;
	getLayer(id: string): object | undefined;
	getSource(id: string): { setData(data: string): void } | undefined;
	remove(): void;
	addControl(control: unknown, position?: string): void;
};

type HeritageSdk = {
	Map: new (options: Record<string, unknown>) => HeritageMapView;
	ScaleControl: new (options: { maxWidth: number; unit: "metric" }) => object;
};

type SavedView = {
	center: [number, number];
	zoom: number;
	autoFrame: boolean;
};

const HUE_CENTER: [number, number] = [107.58359, 16.4694];
const CITY_ASSET_URL = "/hue/city.geojson";
const ROAD_SOURCE = "hue-roads";
const CITY_SOURCE = "hue-city";

const MAP_LOAD_TIMEOUT_MS = 10_000;
const CLUSTER_DISTANCE_PX = 52;

const THOROUGHFARES = [
	"motorway",
	"motorway_link",
	"trunk",
	"trunk_link",
	"primary",
	"primary_link",
	"secondary",
	"secondary_link",
] as const;

const COPY = {
	vi: {
		sourceLabel: "Nguồn bản đồ",
		sourceCurrent: "Cố đô",
		sourceSatellite: "Vệ tinh",
		sourceWemap2d: "WeMap · 2D",
		sourceWemapNoConfig: "Chưa cấu hình WeMap",
		weMapFailed: "Không tải được WeMap",
		weMapFailedDetail: "Đang dùng bản đồ Cố đô. Kiểm tra kết nối rồi thử lại.",
		modeLabel: "Chế độ hiển thị",
		mode2d: "2D",
		mode3d: "3D",
		mode2dLong: "Chế độ 2D",
		mode3dLong: "Chế độ 3D",
		zoomIn: "Phóng to",
		zoomOut: "Thu nhỏ",
		rotateLeft: "Xoay trái",
		rotateRight: "Xoay phải",
		landmarkApprox:
			"Mô hình địa danh minh họa từ kích thước công bố, không phải bản sao 3D đo đạc.",
		fallbackHeading: "Không vẽ được bản đồ",
		fallbackWebgl:
			"Trình duyệt này không vẽ được bản đồ WebGL. Bạn vẫn có thể chọn địa danh trong danh sách bên dưới hoặc thử lại.",
		fallbackLoad:
			"Bản đồ Cố đô chưa tải được. Kiểm tra kết nối rồi thử lại; các địa danh vẫn chọn được bên dưới.",
		retry: "Thử lại",
		fallbackListLabel: "Địa danh trong khung đang xem",
		cluster: (count: number, names: string) =>
			`Cụm ${count} địa danh: ${names}`,
		attributionLabel: "Ghi công nguồn bản đồ",
		attributionData: "Dữ liệu: © OpenStreetMap contributors · ODbL 1.0",
		attributionEngine: "MapLibre GL · BSD 3-Clause",
		attributionWemap: "Nền: WeMap · © OpenStreetMap contributors",
		attributionCredits: "Nguồn",
	},
	en: {
		sourceLabel: "Map source",
		sourceCurrent: "Cố đô",
		sourceSatellite: "Satellite",
		sourceWemap2d: "WeMap · 2D",
		sourceWemapNoConfig: "WeMap is not configured",
		weMapFailed: "WeMap could not be loaded",
		weMapFailedDetail:
			"Showing the Cố đô map. Check the connection and try again.",
		modeLabel: "Display mode",
		mode2d: "2D",
		mode3d: "3D",
		mode2dLong: "2D mode",
		mode3dLong: "3D mode",
		zoomIn: "Zoom in",
		zoomOut: "Zoom out",
		rotateLeft: "Rotate left",
		rotateRight: "Rotate right",
		landmarkApprox:
			"Landmark models are illustrative, built from published dimensions, not measured 3D scans.",
		fallbackHeading: "Map could not be drawn",
		fallbackWebgl:
			"This browser cannot draw the WebGL map. You can still choose a sight from the list below or try again.",
		fallbackLoad:
			"The Cố đô map did not load. Check the connection and try again; the sights below remain selectable.",
		retry: "Try again",
		fallbackListLabel: "Sights in the current frame",
		cluster: (count: number, names: string) =>
			`Cluster of ${count} sights: ${names}`,
		attributionLabel: "Map source attribution",
		attributionData: "Data: © OpenStreetMap contributors · ODbL 1.0",
		attributionEngine: "MapLibre GL · BSD 3-Clause",
		attributionWemap: "Basemap: WeMap · © OpenStreetMap contributors",
		attributionCredits: "Credits",
	},
} as const;

/* --------------------------------------------------------------- map style */

function thoroughfareFilter(): unknown[] {
	return ["in", ["get", "kind"], ["literal", THOROUGHFARES]];
}

function widthByZoom(stops: readonly [number, number][]): unknown[] {
	const expression: unknown[] = ["interpolate", ["linear"], ["zoom"]];
	for (const [zoom, width] of stops) expression.push(zoom, width);
	return expression;
}

/**
 * Dedicated sight-map style: parchment ground, real local water and measured
 * building footprints, published road lines and their names, and thin boundary
 * outlines. It adds no ward fill, population blocks, POI pins or company dots.
 */
function heritageMapStyle(
	is3d: boolean,
	source: "codoco" | "satellite" = "codoco",
): StyleSpecification {
	const isSatellite = source === "satellite";
	const local = hueLocalContextLayers("light", {
		roadsSource: ROAD_SOURCE,
		heritageTheme: true,
	});
	const geometry = local.slice(0, 4).map((layer) => {
		const next = { ...layer } as Record<string, unknown>;
		if (layer.id === hueLocalContextLayerIds.buildingExtrusion) {
			const layout =
				typeof layer.layout === "object" && layer.layout !== null
					? { ...(layer.layout as Record<string, unknown>) }
					: {};
			layout.visibility = is3d ? "visible" : "none";
			next.layout = layout;
			const paint =
				typeof layer.paint === "object" && layer.paint !== null
					? { ...(layer.paint as Record<string, unknown>) }
					: {};
			paint["fill-extrusion-vertical-gradient"] = true;
			if (isSatellite) {
				paint["fill-extrusion-color"] = "#e8d8b8";
				paint["fill-extrusion-opacity"] = 0.82;
			}
			next.paint = paint;
		} else if (isSatellite) {
			const layout =
				typeof layer.layout === "object" && layer.layout !== null
					? { ...(layer.layout as Record<string, unknown>) }
					: {};
			layout.visibility = "none";
			next.layout = layout;
		}
		return next;
	});
	const labels = local.slice(4).map((layer) => {
		if (!isSatellite) return layer;
		const next = { ...layer } as Record<string, unknown>;
		const paint =
			typeof layer.paint === "object" && layer.paint !== null
				? { ...(layer.paint as Record<string, unknown>) }
				: {};
		paint["text-color"] = "#fffdf7";
		paint["text-halo-color"] = "rgba(18, 16, 14, 0.9)";
		paint["text-halo-width"] = 1.6;
		next.paint = paint;
		return next;
	});

	const palette = hueCoDoPalette;
	const lineLayer = (
		id: string,
		source: string,
		paint: Record<string, unknown>,
		options: { filter?: unknown; minzoom?: number; layout?: unknown } = {},
	): Record<string, unknown> => ({
		id,
		type: "line",
		source,
		...(options.minzoom !== undefined ? { minzoom: options.minzoom } : {}),
		...(options.filter ? { filter: options.filter } : {}),
		layout: options.layout ?? { "line-cap": "round", "line-join": "round" },
		paint,
	});

	const layers: unknown[] = [
		{
			id: "hue-background",
			type: "background",
			paint: { "background-color": isSatellite ? "#1c211d" : palette.paper },
		},
		...(isSatellite
			? [
					{
						id: "hue-satellite-layer",
						type: "raster",
						source: "hue-satellite",
						paint: { "raster-opacity": 1 },
					},
				]
			: []),
		lineLayer("hue-city-line", CITY_SOURCE, {
			"line-color": isSatellite ? "#f5e3ba" : palette.cityLine,
			"line-width": widthByZoom([
				[9, 1],
				[14, 3],
			]),
			"line-opacity": isSatellite ? 0.65 : 0.8,
		}),
		...geometry,
		lineLayer(
			"hue-roads-casing",
			ROAD_SOURCE,
			{
				"line-color": isSatellite
					? "rgba(255, 248, 232, 0.28)"
					: palette.roadCasing,
				"line-width": widthByZoom([
					[8, 1.2],
					[12, 3.4],
					[16, 8],
				]),
				"line-opacity": isSatellite ? 0.45 : 0.92,
			},
			{
				filter: thoroughfareFilter(),
				layout: { "line-cap": "round", "line-join": "round" },
			},
		),
		lineLayer(
			"hue-roads-thoroughfare",
			ROAD_SOURCE,
			{
				"line-color": palette.roadMain,
				"line-width": widthByZoom([
					[8, 1.1],
					[12, 2.5],
					[16, 5.6],
				]),
				"line-opacity": 0.95,
			},
			{
				filter: thoroughfareFilter(),
				layout: { "line-cap": "round", "line-join": "round" },
			},
		),
		lineLayer(
			"hue-roads-street",
			ROAD_SOURCE,
			{
				"line-color": palette.roadMain,
				"line-width": widthByZoom([
					[12, 0.6],
					[16, 2.2],
				]),
				"line-opacity": 0.72,
			},
			{
				minzoom: streetZoom,
				filter: ["!", thoroughfareFilter()],
				layout: { "line-cap": "round", "line-join": "round" },
			},
		),
		lineLayer(
			"hue-roads-alley",
			ROAD_SOURCE,
			{
				"line-color": palette.roadAlley,
				"line-width": widthByZoom([
					[14, 0.8],
					[17, 2.2],
				]),
				"line-dasharray": [2, 1.2],
				"line-opacity": 0.9,
			},
			{
				minzoom: alleyZoom,
				filter: ["==", ["get", "alley"], true],
				layout: { "line-cap": "round", "line-join": "round" },
			},
		),
		...labels,
	];

	return {
		version: 8,
		light: {
			anchor: "viewport",
			color: "#fff4e0",
			intensity: 0.5,
			position: [1.15, 210, 35],
		},
		sources: {
			...(isSatellite
				? {
						"hue-satellite": {
							type: "raster",
							tiles: [
								"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
							],
							tileSize: 256,
							maxzoom: 18,
							attribution: "Tiles © Esri",
						},
					}
				: {}),
			[CITY_SOURCE]: { type: "geojson", data: CITY_ASSET_URL },
			[ROAD_SOURCE]: {
				type: "geojson",
				data: { type: "FeatureCollection", features: [] },
			},
			[hueLocalContextSourceIds.water]: {
				type: "geojson",
				data: "/hue/local/water.geojson",
			},
			[hueLocalContextSourceIds.buildings]: {
				type: "geojson",
				data: { type: "FeatureCollection", features: [] },
			},
		},
		layers: layers as StyleSpecification["layers"],
	};
}

/* ----------------------------------------------------------------- bounds */

function boundsOf(list: readonly Sight[]): BBox | null {
	if (!list.length) return null;
	let west = Number.POSITIVE_INFINITY;
	let south = Number.POSITIVE_INFINITY;
	let east = Number.NEGATIVE_INFINITY;
	let north = Number.NEGATIVE_INFINITY;
	for (const sight of list) {
		if (!Number.isFinite(sight.lon) || !Number.isFinite(sight.lat)) continue;
		west = Math.min(west, sight.lon);
		east = Math.max(east, sight.lon);
		south = Math.min(south, sight.lat);
		north = Math.max(north, sight.lat);
	}
	return west <= east && south <= north ? [west, south, east, north] : null;
}

function boundsOfCollection(value: unknown): BBox | null {
	let west = Number.POSITIVE_INFINITY;
	let south = Number.POSITIVE_INFINITY;
	let east = Number.NEGATIVE_INFINITY;
	let north = Number.NEGATIVE_INFINITY;
	const visit = (coordinates: unknown): void => {
		if (!Array.isArray(coordinates)) return;
		if (
			typeof coordinates[0] === "number" &&
			typeof coordinates[1] === "number"
		) {
			const lng = coordinates[0];
			const lat = coordinates[1];
			if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
			west = Math.min(west, lng);
			east = Math.max(east, lng);
			south = Math.min(south, lat);
			north = Math.max(north, lat);
			return;
		}
		for (const child of coordinates) visit(child);
	};
	const record = value as {
		features?: {
			geometry?: { coordinates?: unknown; geometries?: unknown[] };
		}[];
	};
	for (const feature of record?.features ?? []) {
		const geometry = feature.geometry;
		if (!geometry) continue;
		if (Array.isArray(geometry.geometries)) {
			for (const item of geometry.geometries) {
				visit((item as { coordinates?: unknown })?.coordinates);
			}
		} else {
			visit(geometry.coordinates);
		}
	}
	return west <= east && south <= north ? [west, south, east, north] : null;
}

let cityBoundsPromise: Promise<BBox | null> | null = null;

function cityBounds(): Promise<BBox | null> {
	if (!cityBoundsPromise) {
		cityBoundsPromise = fetch(CITY_ASSET_URL)
			.then((response) => {
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				return response.json() as Promise<unknown>;
			})
			.then((json) => boundsOfCollection(json))
			.catch(() => null);
	}
	return cityBoundsPromise;
}

/* ----------------------------------------------------------------- camera */

function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" &&
		typeof window.matchMedia === "function" &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

function fitPadding(width: number, height: number) {
	const narrow = width < 640;
	const left = narrow ? 34 : 48;
	const right = Math.min(narrow ? 124 : 140, Math.max(48, width * 0.34));
	const top = narrow ? Math.min(138, height * 0.32) : 128;
	const bottom = narrow ? Math.min(116, height * 0.24) : 96;
	return {
		top: Math.round(top),
		bottom: Math.round(bottom),
		left: Math.round(left),
		right: Math.round(right),
	};
}

function focusZoom(kind: Sight["kind"]): number {
	switch (kind) {
		case "bridge":
			return 15.6;
		case "market":
			return 16.2;
		case "pagoda":
			return 16;
		case "tomb":
			return 15.8;
		case "station":
			return 16.5;
		case "hill":
		case "pass":
			return 15;
		case "lagoon":
			return 13.8;
		default:
			return 16.8;
	}
}

function cameraPitch(mode: MapMode): number {
	return mode === "3d" ? 52 : 0;
}

function activeViewMode(engine: MapEngine, mode: MapMode): MapMode {
	return engine === "wemap" ? "2d" : mode;
}

function mapSize(map: HeritageMapView): { width: number; height: number } {
	const container = map.getContainer();
	return {
		width: container.clientWidth,
		height: container.clientHeight,
	};
}

function fitBoundsOnMap(
	map: HeritageMapView,
	bounds: BBox,
	mode: MapMode,
	options: { duration?: number; maxZoom?: number } = {},
): boolean {
	const { width, height } = mapSize(map);
	if (!(width > 0 && height > 0)) return false;
	try {
		map.fitBounds(
			[
				[bounds[0], bounds[1]],
				[bounds[2], bounds[3]],
			],
			{
				padding: fitPadding(width, height),
				maxZoom: options.maxZoom ?? 16.5,
				duration: options.duration ?? (prefersReducedMotion() ? 0 : 450),
				pitch: cameraPitch(mode),
				bearing: 0,
			},
		);
		return true;
	} catch {
		return false;
	}
}

function focusSightOnMap(
	map: HeritageMapView,
	sight: Sight,
	mode: MapMode,
	duration: number,
): void {
	try {
		const size = mapSize(map);
		const view =
			mode === "3d" && isHeritageLandmarkId(sight.id)
				? heritageLandmarkFocus(sight.id, size.width, size.height)
				: {
						center: [sight.lon, sight.lat] as [number, number],
						zoom: focusZoom(sight.kind),
						bearing: 0,
					};
		const target = {
			...view,
			pitch:
				mode === "3d" && isHeritageLandmarkId(sight.id)
					? 58
					: cameraPitch(mode),
		};
		const offset =
			mode === "3d" && isHeritageLandmarkId(sight.id)
				? size.width < 640
					? [0, sight.id === "ky-dai" ? 0 : -size.height * 0.09]
					: [size.width * 0.095, sight.id === "ky-dai" ? size.height * 0.13 : 0]
				: [0, 0];
		map.easeTo({ ...target, offset, duration });
	} catch {
		// A map tearing down can reject a camera call.
	}
}

function initialCamera(
	frame: HeritageFrame,
	selected: Sight | null,
	mode: MapMode,
): { center: [number, number]; zoom: number; pitch: number } {
	if (selected) {
		return {
			center: [selected.lon, selected.lat],
			zoom: focusZoom(selected.kind),
			pitch: cameraPitch(mode),
		};
	}
	const bounds = frame.all
		? boundsOf(sights)
		: boundsOf(frame.sights.length ? frame.sights : sights);
	if (bounds) {
		return {
			center: [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2],
			zoom: 14.8,
			pitch: cameraPitch(mode),
		};
	}
	return { center: HUE_CENTER, zoom: 12.5, pitch: cameraPitch(mode) };
}

/* --------------------------------------------------------------- markers */

type ProjectedSight = { sight: Sight; x: number; y: number };
type MarkerCluster = {
	key: string;
	x: number;
	y: number;
	sights: readonly Sight[];
};

/**
 * Greedy collision grouping, highest-priority first (the selected sight, then
 * the frame's sights). A selected sight always keeps its own button. Groups
 * whose centres sit within one touch target fold into a cluster button.
 */
function clusterProjectedSights(
	points: readonly ProjectedSight[],
	selectedId: string | null,
	priority: ReadonlyMap<string, number>,
	distance: number,
): MarkerCluster[] {
	const sorted = [...points].sort((a, b) => {
		if (a.sight.id === selectedId) return -1;
		if (b.sight.id === selectedId) return 1;
		const pa = priority.get(a.sight.id) ?? Number.MAX_SAFE_INTEGER;
		const pb = priority.get(b.sight.id) ?? Number.MAX_SAFE_INTEGER;
		return pa - pb || a.sight.id.localeCompare(b.sight.id);
	});
	const groups: {
		anchorX: number;
		anchorY: number;
		sumX: number;
		sumY: number;
		sights: Sight[];
		locked: boolean;
	}[] = [];
	for (const point of sorted) {
		const locked = point.sight.id === selectedId;
		const found = locked
			? undefined
			: groups.find(
					(group) =>
						!group.locked &&
						Math.hypot(group.anchorX - point.x, group.anchorY - point.y) <
							distance,
				);
		if (found) {
			found.sights.push(point.sight);
			found.sumX += point.x;
			found.sumY += point.y;
		} else {
			groups.push({
				anchorX: point.x,
				anchorY: point.y,
				sumX: point.x,
				sumY: point.y,
				sights: [point.sight],
				locked,
			});
		}
	}
	return groups.map((group) => ({
		key:
			group.sights.length === 1
				? (group.sights[0]?.id ?? "sight")
				: `cluster:${group.sights.map((sight) => sight.id).join("|")}`,
		x: group.sumX / group.sights.length,
		y: group.sumY / group.sights.length,
		sights: group.sights,
	}));
}

type SightLabel = {
	id: string;
	text: string;
	x: number;
	y: number;
	width: number;
	height: number;
};

const LABEL_HEIGHT = 24;
const LABEL_GAP = 6;
const LABEL_MARGIN = 8;

function rectsOverlap(
	a: { x: number; y: number; width: number; height: number },
	b: { x: number; y: number; width: number; height: number },
): number {
	const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
	const overlapY =
		Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
	return overlapX > 0 && overlapY > 0 ? overlapX * overlapY : 0;
}

/**
 * Labels for the selected, hovered or focused sight are anchored beside their
 * marker and choose the side with the least collision against other markers,
 * other labels and the map edges.
 */
function layoutSightLabels(
	candidates: readonly { sight: Sight; x: number; y: number }[],
	groups: readonly MarkerCluster[],
	width: number,
	height: number,
	markerHalf: number,
	locale: Locale,
	required: number,
): SightLabel[] {
	const placed: SightLabel[] = [];
	const maxWidth = Math.max(44, width - LABEL_MARGIN * 2);
	for (const candidate of candidates) {
		const text = candidate.sight.name[locale];
		const labelWidth = Math.min(
			maxWidth,
			Math.max(44, Math.ceil(text.length * 7.4 + 18)),
		);
		const markers = groups
			.filter((group) => group.key !== candidate.sight.id)
			.map((group) => ({
				x: group.x - markerHalf - 2,
				y: group.y - markerHalf - 2,
				width: (markerHalf + 2) * 2,
				height: (markerHalf + 2) * 2,
			}));
		const blockers = [
			...markers,
			...placed.map((label) => ({
				x: label.x,
				y: label.y,
				width: label.width,
				height: label.height,
			})),
		];
		const positions = [
			{
				x: candidate.x - labelWidth / 2,
				y: candidate.y + markerHalf + LABEL_GAP,
			},
			{
				x: candidate.x - labelWidth / 2,
				y: candidate.y - markerHalf - LABEL_GAP - LABEL_HEIGHT,
			},
			{
				x: candidate.x + markerHalf + LABEL_GAP,
				y: candidate.y - LABEL_HEIGHT / 2,
			},
			{
				x: candidate.x - markerHalf - LABEL_GAP - labelWidth,
				y: candidate.y - LABEL_HEIGHT / 2,
			},
		];
		let best = { x: 0, y: 0, score: Number.POSITIVE_INFINITY };
		for (const position of positions) {
			const maxX = Math.max(LABEL_MARGIN, width - LABEL_MARGIN - labelWidth);
			const maxY = Math.max(LABEL_MARGIN, height - LABEL_MARGIN - LABEL_HEIGHT);
			const x = Math.min(Math.max(position.x, LABEL_MARGIN), maxX);
			const y = Math.min(Math.max(position.y, LABEL_MARGIN), maxY);
			const rect = { x, y, width: labelWidth, height: LABEL_HEIGHT };
			const score = blockers.reduce(
				(sum, blocker) => sum + rectsOverlap(rect, blocker),
				Math.hypot(x - position.x, y - position.y) * 0.01,
			);
			if (score < best.score) best = { x, y, score };
			if (score === 0) break;
		}
		if (placed.length >= required && best.score > 0) continue;
		placed.push({
			id: candidate.sight.id,
			text,
			x: best.x,
			y: best.y,
			width: labelWidth,
			height: LABEL_HEIGHT,
		});
	}
	return placed;
}

/* ------------------------------------------------------------- map loader */

function hasPositiveSize(element: HTMLElement): boolean {
	const rect = element.getBoundingClientRect();
	return rect.width > 0 && rect.height > 0;
}

function waitForPositiveSize(
	element: HTMLElement,
	signal: AbortSignal,
): Promise<boolean> {
	if (hasPositiveSize(element)) return Promise.resolve(true);
	if (signal.aborted) return Promise.resolve(false);
	return new Promise<boolean>((resolve) => {
		let observer: ResizeObserver | undefined;
		let timer: number | undefined;
		const finish = (ok: boolean) => {
			observer?.disconnect();
			if (timer !== undefined) window.clearTimeout(timer);
			signal.removeEventListener("abort", onAbort);
			resolve(ok);
		};
		const check = () => {
			if (signal.aborted) {
				finish(false);
				return;
			}
			if (hasPositiveSize(element)) finish(true);
		};
		const onAbort = () => finish(false);
		signal.addEventListener("abort", onAbort, { once: true });
		if (typeof ResizeObserver !== "undefined") {
			observer = new ResizeObserver(check);
			observer.observe(element);
		}
		const poll = () => {
			if (signal.aborted) {
				finish(false);
				return;
			}
			if (hasPositiveSize(element)) {
				finish(true);
				return;
			}
			timer = window.setTimeout(poll, 80);
		};
		timer = window.setTimeout(poll, 80);
	});
}

function waitForMapLoad(
	map: HeritageMapView,
	signal: AbortSignal,
	options: { failOnError?: boolean } = {},
): Promise<boolean> {
	if (signal.aborted) return Promise.resolve(false);
	return new Promise<boolean>((resolve) => {
		let done = false;
		const finish = (ok: boolean) => {
			if (done) return;
			done = true;
			window.clearTimeout(timer);
			try {
				map.off("load", onLoad);
			} catch {
				// The map may already be removed.
			}
			if (options.failOnError) {
				try {
					map.off("error", onError);
				} catch {
					// The map may already be removed.
				}
			}
			signal.removeEventListener("abort", onAbort);
			resolve(ok);
		};
		const onLoad = () => finish(true);
		const onAbort = () => finish(false);
		const onError = () => finish(false);
		const timer = window.setTimeout(() => finish(false), MAP_LOAD_TIMEOUT_MS);
		signal.addEventListener("abort", onAbort, { once: true });
		try {
			if (map.loaded()) {
				finish(true);
				return;
			}
		} catch {
			// Fall through to the load listener.
		}
		map.on("load", onLoad);
		if (options.failOnError) map.on("error", onError);
	});
}

function styleScaleControl(host: HTMLElement, source: MapSource): void {
	const prefix = source === "wemap" ? "mapboxgl" : "maplibregl";
	const scaleDock = host.querySelector<HTMLElement>(
		`.${prefix}-ctrl-bottom-right`,
	);
	if (scaleDock) {
		scaleDock.style.bottom = "3.5rem";
		scaleDock.style.right = "max(0.5rem, env(safe-area-inset-right))";
	}
	const scaleElement = host.querySelector<HTMLElement>(`.${prefix}-ctrl-scale`);
	if (scaleElement) {
		scaleElement.style.borderColor = "#8d7350";
		scaleElement.style.background = "rgba(246, 236, 214, 0.92)";
		scaleElement.style.color = "#3a251c";
		scaleElement.style.fontSize = "0.68rem";
	}
}

function setBuildingExtrusion(
	map: HeritageMapView,
	mode: MapMode,
	suppress = false,
): void {
	try {
		if (map.getLayer(hueLocalContextLayerIds.buildingExtrusion)) {
			map.setLayoutProperty(
				hueLocalContextLayerIds.buildingExtrusion,
				"visibility",
				mode === "3d" ? "visible" : "none",
			);
			// Only Ngọ Môn has measured levels under a model in the local snapshot.
			const filter: unknown[] = [
				"all",
				["has", "levels"],
				[">", ["to-number", ["get", "levels"]], 0],
			];
			if (suppress)
				filter.push([
					">",
					[
						"distance",
						{ type: "Point", coordinates: [107.5791654, 16.4677071] },
					],
					12,
				]);
			map.setFilter(hueLocalContextLayerIds.buildingExtrusion, filter);
		}
	} catch {
		// A disposed map or style still loading is safe to ignore here.
	}
}

/**
 * Adds the local Cố đô landmark layer only for MapLibre 3D and suppresses the
 * generic local extrusions that overlap the modelled sights. A failed setup
 * leaves the original 3D extrusion fallback intact; 2D and WeMap stay clean.
 */
function syncHeritageLandmarkLayer(
	map: HeritageMapView,
	mode: MapMode,
	layerRef: { current: HeritageLandmarkLayer | null },
): boolean {
	const hasLayer = (): boolean => {
		try {
			return Boolean(map.getLayer(HERITAGE_LANDMARK_LAYER_ID));
		} catch {
			return false;
		}
	};
	const remove = () => {
		if (hasLayer()) {
			try {
				map.removeLayer(HERITAGE_LANDMARK_LAYER_ID);
			} catch {
				// A map tearing down may already have dropped the layer.
			}
		}
		layerRef.current = null;
	};
	if (mode !== "3d") {
		remove();
		setBuildingExtrusion(map, mode, false);
		return false;
	}
	if (hasLayer() && layerRef.current?.isUsable()) {
		setBuildingExtrusion(map, mode, true);
		return true;
	}
	if (hasLayer()) remove();
	try {
		const layer = new HeritageLandmarkLayer({
			onError: () =>
				queueMicrotask(() => {
					if (layerRef.current === layer) {
						remove();
						setBuildingExtrusion(map, mode);
					}
				}),
		});
		map.addLayer(layer, HERITAGE_LANDMARK_BEFORE_LAYER_ID);
		if (!layer.isUsable()) throw new Error("Landmark layer unavailable");
		layerRef.current = layer;
		setBuildingExtrusion(map, mode, true);
		try {
			map.triggerRepaint();
		} catch {
			// Repaint is optional while styling settles.
		}
		return true;
	} catch {
		remove();
		layerRef.current = null;
		setBuildingExtrusion(map, mode, false);
		return false;
	}
}

/* --------------------------------------------------------------- marker UI */

function SightMarker({
	sight,
	locale,
	selected,
	x,
	y,
	lift = 0,
	onSelect,
	onHover,
	onFocusChange,
}: {
	sight: Sight;
	locale: Locale;
	selected: boolean;
	x: number;
	y: number;
	lift?: number;
	onSelect: (sight: Sight) => void;
	onHover: (id: string | null) => void;
	onFocusChange: (id: string | null) => void;
}) {
	const [photoFailed, setPhotoFailed] = useState(false);
	return (
		<button
			type="button"
			className={
				photoFailed
					? `${styles.marker} ${styles.markerNoPhoto}`
					: `${styles.marker} ${styles.markerWithPhoto}`
			}
			data-sight-id={sight.id}
			aria-label={sight.name[locale]}
			aria-pressed={selected}
			title={sight.name[locale]}
			style={{
				transform:
					lift > 0
						? `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) translateY(-${lift}px)`
						: `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`,
			}}
			onPointerEnter={() => onHover(sight.id)}
			onPointerLeave={() => onHover(null)}
			onFocus={() => onFocusChange(sight.id)}
			onBlur={() => onFocusChange(null)}
			onClick={(event) => {
				event.stopPropagation();
				onSelect(sight);
			}}
		>
			{lift > 0 ? (
				<span
					className={styles.markerLeader}
					data-testid="heritage-marker-leader"
					aria-hidden="true"
					style={{ height: `${Math.max(0, lift - 26)}px` }}
				/>
			) : null}
			{photoFailed ? null : (
				<Image
					unoptimized
					className={styles.markerPhoto}
					src={sight.photo.file}
					alt=""
					width={sight.photo.width}
					height={sight.photo.height}
					loading="lazy"
					decoding="async"
					draggable={false}
					onError={() => setPhotoFailed(true)}
				/>
			)}
			<span className={styles.markerSeal} aria-hidden="true">
				<SightSeal id={sight.id} />
			</span>
		</button>
	);
}

/* ---------------------------------------------------------------- component */

export function HeritageMap({
	locale,
	selected,
	onSelect,
	frame,
	onlineBasemap,
	sourceMenuOpen: menuOpen,
	onSourceMenuOpenChange: setMenuOpen,
	zoomSlot,
}: HeritageMapProps) {
	const copy = COPY[locale];
	const rootRef = useRef<HTMLDivElement>(null);
	const mapHostRef = useRef<HTMLDivElement>(null);
	const mapRef = useRef<HeritageMapView | null>(null);
	const mapEngineRef = useRef<MapEngine>("maplibre");
	const landmarkLayerRef = useRef<HeritageLandmarkLayer | null>(null);
	const requestSeqRef = useRef(0);
	const lastViewRef = useRef<SavedView | null>(null);
	const onSelectRef = useRef(onSelect);
	onSelectRef.current = onSelect;
	const frameRef = useRef(frame);
	frameRef.current = frame;
	const selectedRef = useRef(selected);
	selectedRef.current = selected;
	const modeRef = useRef<MapMode>("3d");
	const lastFrameRef = useRef<HeritageFrame | null>(null);
	const lastSelectedIdRef = useRef<string | null>(null);
	const autoFrameRef = useRef(true);
	const cameraSeqRef = useRef(0);
	const [map, setMap] = useState<HeritageMapView | null>(null);
	const [status, setStatus] = useState<MapStatus>("loading");
	const [fallbackReason, setFallbackReason] = useState<FallbackReason>("load");
	const [attempt, setAttempt] = useState(0);
	const [requestedSource, setRequestedSource] = useState<MapSource>("codoco");
	const [activeSource, setActiveSource] = useState<MapSource>("codoco");
	const [weMapFailed, setWeMapFailed] = useState(false);
	const [mode, setMode] = useState<MapMode>("3d");
	const [cluster, setCluster] = useState<readonly Sight[]>([]);
	const chooser = useRef<HTMLDialogElement>(null);
	const [layout, setLayout] = useState<MarkerCluster[]>([]);
	const [hoveredLabelId, setHoveredLabelId] = useState<string | null>(null);
	const [focusedLabelId, setFocusedLabelId] = useState<string | null>(null);
	const sourceRef = useRef<HTMLDivElement>(null);
	const sourceTriggerRef = useRef<HTMLButtonElement>(null);

	const requestFrame = useCallback(() => {
		const live = mapRef.current;
		if (!live) return;
		const host = mapHostRef.current;
		if (!host) return;
		const width = host.clientWidth;
		const height = host.clientHeight;
		if (!(width > 0 && height > 0)) {
			setLayout([]);
			return;
		}
		const currentFrame = frameRef.current;
		const priority = new Map(
			currentFrame.sights.map((sight, index) => [sight.id, index]),
		);
		const margin = 72;
		const projected: ProjectedSight[] = [];
		for (const sight of sights) {
			let point: { x: number; y: number };
			try {
				point = live.project([sight.lon, sight.lat]);
			} catch {
				continue;
			}
			if (
				point.x < -margin ||
				point.y < -margin ||
				point.x > width + margin ||
				point.y > height + margin
			)
				continue;
			projected.push({ sight, x: point.x, y: point.y });
		}
		const selectedId = selectedRef.current?.id ?? null;
		const distance = width < 640 ? 48 : CLUSTER_DISTANCE_PX;
		setLayout(
			clusterProjectedSights(projected, selectedId, priority, distance),
		);
	}, []);

	const rawLandmarkLift =
		activeSource !== "wemap" &&
		mode === "3d" &&
		status === "ready" &&
		selected &&
		isHeritageLandmarkId(selected.id)
			? heritageLandmarkMarkerLift(selected.id, map?.getZoom() ?? 0)
			: 0;
	const hostHeight = mapHostRef.current?.clientHeight ?? 0;
	const selectedLandmarkLift =
		hostHeight > 0
			? Math.min(
					rawLandmarkLift + 30,
					Math.round(
						hostHeight *
							(hostHeight > 600 && (mapHostRef.current?.clientWidth ?? 0) >= 640
								? 0.5
								: 0.3),
					),
				)
			: rawLandmarkLift;

	const labels = useMemo(() => {
		const host = rootRef.current;
		const width = host?.clientWidth ?? 0;
		const height = host?.clientHeight ?? 0;
		if (!width || !height || !layout.length) return [];
		const candidates: { sight: Sight; x: number; y: number }[] = [];
		const addCandidate = (id: string | null) => {
			if (!id || candidates.some((item) => item.sight.id === id)) return;
			const group = layout.find(
				(item) => item.sights.length === 1 && item.sights[0]?.id === id,
			);
			const sight = group?.sights[0];
			if (group && sight)
				candidates.push({
					sight,
					x: group.x,
					y: group.y - (selected?.id === id ? selectedLandmarkLift : 0),
				});
		};
		addCandidate(selected?.id ?? null);
		addCandidate(hoveredLabelId);
		addCandidate(focusedLabelId);
		const required = candidates.length;
		if (!selected) for (const sight of openingSights) addCandidate(sight.id);
		if (!candidates.length) return [];
		const markerHalf = width < 640 ? 22 : 26;
		return layoutSightLabels(
			candidates,
			layout,
			width,
			height,
			markerHalf,
			locale,
			required,
		);
	}, [
		focusedLabelId,
		hoveredLabelId,
		layout,
		locale,
		selected,
		selectedLandmarkLift,
	]);

	/* Create one canvas at a time; WeMap is a manual 2D source and loads lazily. */
	useEffect(() => {
		// The retry nonce is read so this effect mounts a fresh canvas.
		void attempt;
		const source = requestedSource;
		const host = mapHostRef.current;
		const root = rootRef.current;
		if (!host || !root) return;
		const abort = new AbortController();
		const requestId = ++requestSeqRef.current;
		let localMap: HeritageMapView | null = null;
		let resizeObserver: ResizeObserver | null = null;
		let layoutFrame = 0;
		let removeMapListeners: () => void = () => {};
		let disposed = false;
		let lastWidth = root.clientWidth;
		let lastHeight = root.clientHeight;

		const isStale = () =>
			disposed || abort.signal.aborted || requestSeqRef.current !== requestId;
		const mapMode = (): MapMode =>
			activeViewMode(
				source === "wemap" ? "wemap" : "maplibre",
				modeRef.current,
			);

		const clearLocal = () => {
			if (!localMap) return;
			try {
				if (
					landmarkLayerRef.current &&
					localMap.getLayer(HERITAGE_LANDMARK_LAYER_ID)
				)
					localMap.removeLayer(HERITAGE_LANDMARK_LAYER_ID);
			} catch {
				// The style may already be gone during teardown.
			}
			landmarkLayerRef.current = null;
			try {
				localMap.remove();
			} catch {
				// ignore
			}
			localMap = null;
		};

		const failWeMap = () => {
			if (isStale()) return;
			removeMapListeners();
			resizeObserver?.disconnect();
			resizeObserver = null;
			clearLocal();
			try {
				host.replaceChildren();
			} catch {
				// ignore
			}
			mapRef.current = null;
			setMap(null);
			setLayout([]);
			setStatus("loading");
			setActiveSource("codoco");
			setRequestedSource("codoco");
			setWeMapFailed(true);
		};

		const markUserMove = () => {
			autoFrameRef.current = false;
		};
		const scheduleLayout = () => {
			if (layoutFrame !== 0) return;
			layoutFrame = window.requestAnimationFrame(() => {
				layoutFrame = 0;
				if (!disposed) requestFrame();
			});
		};

		const start = async () => {
			setStatus("loading");
			setMap(null);
			mapRef.current = null;
			setLayout([]);
			const positive = await waitForPositiveSize(root, abort.signal);
			if (!positive || isStale()) return;
			const saved = lastViewRef.current;
			let sdk: HeritageSdk;
			let mapOptions: Record<string, unknown>;
			if (source === "wemap") {
				if (!onlineBasemap) {
					failWeMap();
					return;
				}
				try {
					const [wemapSdk, wemapCss, style] = await Promise.all([
						import("wemap-gl-js/esm"),
						import("../hue-wemap-css"),
						import("../../map/wemap-basemap").then((module) =>
							module.loadWemapStyle(abort.signal),
						),
					]);
					if (isStale()) return;
					await wemapCss.waitForWemapCss();
					if (isStale()) return;
					// SAFETY: both SDKs share the camera, projection and lifecycle methods in HeritageMapView.
					sdk = wemapSdk as unknown as HeritageSdk;
					const initial = saved
						? { center: saved.center, zoom: saved.zoom }
						: initialCamera(frameRef.current, selectedRef.current, "2d");
					mapOptions = {
						container: host,
						style,
						center: initial.center,
						zoom: initial.zoom,
						pitch: 0,
						bearing: 0,
						maxPitch: 0,
						dragRotate: false,
						pitchWithRotate: false,
						touchPitch: false,
						renderWorldCopies: false,
						attributionControl: false,
						fadeDuration: 0,
						localFontFamily: "Arial, sans-serif",
						respectPrefersReducedMotion: prefersReducedMotion(),
					};
				} catch {
					failWeMap();
					return;
				}
			} else {
				let maplibreSdk: typeof import("maplibre-gl");
				try {
					const [loaded] = await Promise.all([
						import("maplibre-gl"),
						import("../hue-maplibre-css"),
					]);
					maplibreSdk = loaded;
				} catch {
					if (!isStale()) {
						setFallbackReason("load");
						setStatus("error");
					}
					return;
				}
				if (isStale()) return;
				try {
					maplibreSdk.setWorkerUrl(
						new URL(
							"maplibre-gl/dist/maplibre-gl-worker.mjs",
							import.meta.url,
						).toString(),
					);
				} catch {
					// A bundler with an external worker URL keeps its default.
				}
				// SAFETY: both SDKs share the camera, projection and lifecycle methods in HeritageMapView.
				sdk = maplibreSdk as unknown as HeritageSdk;
				const currentMode = modeRef.current;
				const initial = saved
					? {
							center: saved.center,
							zoom: saved.zoom,
							pitch: cameraPitch(currentMode),
						}
					: initialCamera(frameRef.current, selectedRef.current, currentMode);
				mapOptions = {
					container: host,
					style: heritageMapStyle(
						currentMode === "3d",
						source === "satellite" ? "satellite" : "codoco",
					),
					center: initial.center,
					zoom: initial.zoom,
					pitch: initial.pitch,
					bearing: 0,
					maxPitch: 60,
					attributionControl: false,
					maplibreLogo: false,
					dragRotate: true,
					pitchWithRotate: true,
					renderWorldCopies: false,
					fadeDuration: 0,
					reduceMotion: prefersReducedMotion(),
					localIdeographFontFamily: "Arial, sans-serif",
				};
			}
			const stillPositive = await waitForPositiveSize(root, abort.signal);
			if (!stillPositive || isStale()) return;
			try {
				// An earlier unsupported attempt may have left partial DOM behind.
				host.replaceChildren();
				localMap = new sdk.Map(mapOptions);
			} catch {
				if (!isStale()) {
					if (source === "wemap") {
						failWeMap();
					} else {
						setFallbackReason("webgl");
						setStatus("error");
					}
				}
				return;
			}
			const live = localMap;
			mapRef.current = live;
			mapEngineRef.current = source === "wemap" ? "wemap" : "maplibre";

			// One camera: deep-linked sight first, otherwise the six-sight frame.
			lastFrameRef.current = frameRef.current;
			lastSelectedIdRef.current = selectedRef.current?.id ?? null;
			const initialSelected = selectedRef.current;
			if (saved) {
				autoFrameRef.current = saved.autoFrame;
			} else if (initialSelected) {
				autoFrameRef.current = false;
				focusSightOnMap(live, initialSelected, mapMode(), 0);
			} else {
				autoFrameRef.current = true;
				const currentFrame = frameRef.current;
				if (currentFrame.all) {
					const seq = ++cameraSeqRef.current;
					void cityBounds().then((bounds) => {
						if (seq !== cameraSeqRef.current || mapRef.current !== live) return;
						const target = bounds ?? boundsOf(sights);
						if (target)
							fitBoundsOnMap(live, target, mapMode(), { duration: 0 });
					});
				} else {
					const target = boundsOf(
						currentFrame.sights.length ? currentFrame.sights : sights,
					);
					if (target) fitBoundsOnMap(live, target, mapMode(), { duration: 0 });
				}
			}

			try {
				const scale = new sdk.ScaleControl({ maxWidth: 96, unit: "metric" });
				live.addControl(scale, "bottom-right");
				styleScaleControl(host, source);
			} catch {
				// Scale is informative; a failed control must not take the map down.
			}

			const onMapClick = () => {
				onSelectRef.current(null);
			};
			// Roads and footprints are optional detail, not prerequisites for a usable map.
			const pending = new Map<string, [number, string]>([
				[ROAD_SOURCE, [12, "/hue/roads.geojson"]],
				[
					hueLocalContextSourceIds.buildings,
					[hueLocalContextZoom.buildings, "/hue/local/buildings.geojson"],
				],
			]);
			const loadDetail = () => {
				if (source === "wemap" || isStale()) return;
				for (const [id, [zoom, url]] of pending) {
					if (live.getZoom() < zoom) continue;
					const layer = live.getSource(id);
					if (!layer) continue;
					pending.delete(id);
					layer.setData(url);
				}
			};
			const restoreModels = () => {
				if (
					source !== "wemap" &&
					!isStale() &&
					live.getLayer(HERITAGE_LANDMARK_BEFORE_LAYER_ID)
				)
					syncHeritageLandmarkLayer(live, modeRef.current, landmarkLayerRef);
			};
			live.on("style.load", restoreModels);
			live.on("webglcontextrestored", restoreModels);
			live.on("click", onMapClick);
			live.on("move", scheduleLayout);
			live.on("resize", scheduleLayout);
			live.on("dragstart", markUserMove);
			const onRootKeyDown = (event: KeyboardEvent) => {
				if (
					event.key.startsWith("Arrow") ||
					["+", "=", "-", "_"].includes(event.key)
				)
					markUserMove();
			};
			root.addEventListener("pointerdown", markUserMove);
			root.addEventListener("wheel", markUserMove, { passive: true });
			root.addEventListener("keydown", onRootKeyDown);
			removeMapListeners = () => {
				try {
					live.off("zoomend", loadDetail);
					live.off("style.load", restoreModels);
					live.off("webglcontextrestored", restoreModels);
					live.off("click", onMapClick);
					live.off("move", scheduleLayout);
					live.off("resize", scheduleLayout);
					live.off("dragstart", markUserMove);
				} catch {
					// ignore
				}
				root.removeEventListener("pointerdown", markUserMove);
				root.removeEventListener("wheel", markUserMove);
				root.removeEventListener("keydown", onRootKeyDown);
			};

			if (typeof ResizeObserver !== "undefined") {
				resizeObserver = new ResizeObserver(() => {
					const width = root.clientWidth;
					const height = root.clientHeight;
					if (width === lastWidth && height === lastHeight) return;
					lastWidth = width;
					lastHeight = height;
					const active = mapRef.current;
					if (!active) return;
					active.resize();
					if (autoFrameRef.current && !selectedRef.current) {
						const seq = ++cameraSeqRef.current;
						const currentFrame = frameRef.current;
						if (currentFrame.all) {
							void cityBounds().then((bounds) => {
								if (seq !== cameraSeqRef.current || mapRef.current !== active)
									return;
								const target = bounds ?? boundsOf(sights);
								if (target)
									fitBoundsOnMap(active, target, mapMode(), {
										duration: 0,
									});
							});
						} else {
							const target = boundsOf(
								currentFrame.sights.length ? currentFrame.sights : sights,
							);
							if (target)
								fitBoundsOnMap(active, target, mapMode(), {
									duration: 0,
								});
						}
					}
					scheduleLayout();
				});
				resizeObserver.observe(root);
			}

			setMap(live);
			requestFrame();
			const loaded = await waitForMapLoad(live, abort.signal, {
				failOnError: source === "wemap",
			});
			if (isStale()) return;
			if (!loaded) {
				if (source === "wemap") {
					failWeMap();
				} else {
					setFallbackReason("load");
					setStatus("error");
				}
				return;
			}
			setStatus("ready");
			setActiveSource(source);
			if (source === "wemap") setWeMapFailed(false);
			if (source !== "wemap") {
				setBuildingExtrusion(live, modeRef.current);
				live.on("zoomend", loadDetail);
				loadDetail();
				syncHeritageLandmarkLayer(live, modeRef.current, landmarkLayerRef);
			}
			live.resize();
			scheduleLayout();
		};

		void start();

		return () => {
			disposed = true;
			abort.abort();
			if (layoutFrame !== 0) window.cancelAnimationFrame(layoutFrame);
			resizeObserver?.disconnect();
			removeMapListeners();
			if (localMap) {
				try {
					const center = localMap.getCenter();
					const zoom = localMap.getZoom();
					if (
						Number.isFinite(center.lng) &&
						Number.isFinite(center.lat) &&
						Number.isFinite(zoom)
					)
						lastViewRef.current = {
							center: [center.lng, center.lat],
							zoom,
							autoFrame: autoFrameRef.current,
						};
				} catch {
					// A map that failed before load may not expose a camera.
				}
				clearLocal();
			}
			try {
				host.replaceChildren();
			} catch {
				// Container may already be gone during unmount.
			}
			mapRef.current = null;
			setMap(null);
			setLayout([]);
		};
	}, [attempt, onlineBasemap, requestFrame, requestedSource]);

	/* A frame identity change is the only automatic re-fit. */
	useEffect(() => {
		if (!map || status === "error") return;
		const live = map;
		if (frame === lastFrameRef.current) return;
		lastFrameRef.current = frame;
		autoFrameRef.current = true;
		const seq = ++cameraSeqRef.current;
		const mode = activeViewMode(mapEngineRef.current, modeRef.current);
		if (frame.all) {
			void cityBounds().then((bounds) => {
				if (seq !== cameraSeqRef.current || mapRef.current !== live) return;
				const target = bounds ?? boundsOf(sights);
				if (target)
					fitBoundsOnMap(
						live,
						target,
						activeViewMode(mapEngineRef.current, modeRef.current),
						{
							duration: prefersReducedMotion() ? 0 : 420,
							maxZoom: 14,
						},
					);
			});
			return;
		}
		const target = boundsOf(frame.sights.length ? frame.sights : sights);
		if (target)
			fitBoundsOnMap(live, target, mode, {
				duration: prefersReducedMotion() ? 0 : 420,
			});
	}, [map, frame, status]);

	/* A new non-null selection focuses its sight; closing a popup keeps camera. */
	useEffect(() => {
		if (!map) return;
		const live = map;
		const id = selected?.id ?? null;
		if (id === lastSelectedIdRef.current) return;
		lastSelectedIdRef.current = id;
		if (!selected) return;
		autoFrameRef.current = false;
		++cameraSeqRef.current;
		focusSightOnMap(
			live,
			selected,
			activeViewMode(mapEngineRef.current, modeRef.current),
			prefersReducedMotion() ? 0 : 500,
		);
	}, [map, selected]);

	/* Close the source menu on outside press or Escape. */
	useEffect(() => {
		if (!menuOpen) return;
		const onPointerDown = (event: PointerEvent) => {
			if (
				event.target instanceof Node &&
				sourceRef.current &&
				!sourceRef.current.contains(event.target)
			)
				setMenuOpen(false);
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			event.stopPropagation(); // The page handles Escape on window to close the selected sight.
			setMenuOpen(false);
			sourceTriggerRef.current?.focus();
		};
		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown);
		};
	}, [menuOpen, setMenuOpen]);

	function chooseSource(next: MapSource) {
		if (next === "wemap" && !onlineBasemap) return;
		setMenuOpen(false);
		sourceTriggerRef.current?.focus({ preventScroll: true });
		setWeMapFailed(false);
		if (next === requestedSource) return;
		setRequestedSource(next);
	}

	function retryWeMap() {
		setWeMapFailed(false);
		setRequestedSource("wemap");
		setAttempt((value) => value + 1);
	}

	function changeMode(next: MapMode) {
		if (next === mode || mapEngineRef.current === "wemap") return;
		const live = mapRef.current;
		modeRef.current = next;
		setMode(next);
		if (!live) return;
		setBuildingExtrusion(live, next);
		syncHeritageLandmarkLayer(live, next, landmarkLayerRef);
		try {
			live.easeTo({
				pitch: cameraPitch(next),
				bearing: 0,
				duration: prefersReducedMotion() ? 0 : 350,
			});
		} catch {
			// ignore
		}
	}

	function zoomBy(delta: number) {
		const live = mapRef.current;
		if (!live || status !== "ready") return;
		autoFrameRef.current = false;
		++cameraSeqRef.current;
		try {
			live.zoomTo(live.getZoom() + delta, {
				duration: prefersReducedMotion() ? 0 : 220,
			});
		} catch {
			// ignore
		}
	}

	function rotateBy(delta: number) {
		const live = mapRef.current;
		if (!live || status !== "ready" || mapEngineRef.current === "wemap") return;
		autoFrameRef.current = false;
		++cameraSeqRef.current;
		try {
			const bearing =
				typeof live.getBearing === "function" ? live.getBearing() : 0;
			live.easeTo({
				bearing: bearing + delta,
				duration: prefersReducedMotion() ? 0 : 220,
			});
		} catch {
			// ignore
		}
	}

	function selectSight(sight: Sight) {
		onSelectRef.current(sight);
	}

	function splitCluster(group: MarkerCluster) {
		const live = mapRef.current;
		if (!live || group.sights.length < 2) return;
		if (live.getContainer().clientWidth < 640) {
			setCluster(group.sights);
			chooser.current?.showModal();
			return;
		}
		const target = boundsOf(group.sights);
		if (!target) return;
		autoFrameRef.current = false;
		++cameraSeqRef.current;
		fitBoundsOnMap(
			live,
			target,
			activeViewMode(mapEngineRef.current, modeRef.current),
			{
				duration: prefersReducedMotion() ? 0 : 420,
				maxZoom: 17,
			},
		);
	}

	const zoomDock =
		map && status !== "error" ? (
			<div
				className={styles.zoomDock}
				role="group"
				aria-label={locale === "vi" ? "Thu phóng" : "Zoom"}
			>
				<button
					type="button"
					className={styles.zoomButton}
					aria-label={copy.zoomIn}
					disabled={status !== "ready"}
					onClick={() => zoomBy(1)}
				>
					<span aria-hidden="true">+</span>
				</button>
				<button
					type="button"
					className={styles.zoomButton}
					aria-label={copy.zoomOut}
					disabled={status !== "ready"}
					onClick={() => zoomBy(-1)}
				>
					<span aria-hidden="true">−</span>
				</button>
				{activeSource !== "wemap" ? (
					<>
						<button
							type="button"
							className={styles.zoomButton}
							aria-label={copy.rotateLeft}
							disabled={status !== "ready"}
							onClick={() => rotateBy(-15)}
						>
							<span aria-hidden="true">⟲</span>
						</button>
						<button
							type="button"
							className={styles.zoomButton}
							aria-label={copy.rotateRight}
							disabled={status !== "ready"}
							onClick={() => rotateBy(15)}
						>
							<span aria-hidden="true">⟳</span>
						</button>
					</>
				) : null}
			</div>
		) : null;

	const activeLabel =
		activeSource === "wemap"
			? copy.sourceWemap2d
			: activeSource === "satellite"
				? copy.sourceSatellite
				: copy.sourceCurrent;
	const weMapReason = copy.sourceWemapNoConfig;

	return (
		<div
			ref={rootRef}
			className={styles.root}
			data-map-engine={activeSource === "wemap" ? "wemap" : "maplibre"}
			data-map-source={activeSource}
			data-map-mode={activeSource === "wemap" ? "2d" : mode}
			data-map-status={status}
			data-source-menu-open={menuOpen ? "true" : undefined}
			role="region"
			aria-label={locale === "vi" ? "Bản đồ địa danh Huế" : "Huế sight map"}
		>
			<div ref={mapHostRef} className={styles.mapHost} />

			{weMapFailed ? (
				<div
					className={styles.sourceFailure}
					data-testid="heritage-wemap-failure"
					role="alert"
				>
					<strong>{copy.weMapFailed}</strong>
					<p>{copy.weMapFailedDetail}</p>
					<button
						type="button"
						className={styles.sourceFailureRetry}
						onClick={retryWeMap}
					>
						{copy.retry}
					</button>
				</div>
			) : null}

			{status === "error" ? (
				<div
					className={styles.fallback}
					data-testid="heritage-map-fallback"
					role="alert"
				>
					<strong>{copy.fallbackHeading}</strong>
					<p>
						{fallbackReason === "webgl"
							? copy.fallbackWebgl
							: copy.fallbackLoad}
					</p>
					<ul
						className={styles.fallbackList}
						aria-label={copy.fallbackListLabel}
					>
						{(frame.sights.length ? frame.sights : sights).map((sight) => (
							<li key={sight.id}>
								<button
									type="button"
									aria-pressed={selected?.id === sight.id}
									onClick={() => selectSight(sight)}
								>
									{sight.name[locale]}
								</button>
							</li>
						))}
					</ul>
					<button
						type="button"
						className={styles.fallbackRetry}
						onClick={() => setAttempt((value) => value + 1)}
					>
						{copy.retry}
					</button>
				</div>
			) : null}

			<div ref={sourceRef} className={styles.sourceDock}>
				<button
					ref={sourceTriggerRef}
					type="button"
					className={styles.sourceTrigger}
					aria-label={`${copy.sourceLabel}: ${activeLabel}`}
					aria-haspopup="menu"
					aria-expanded={menuOpen}
					onClick={() => setMenuOpen(!menuOpen)}
				>
					<span>{activeLabel}</span>
					<span aria-hidden="true">▾</span>
				</button>
				{menuOpen ? (
					<div className={styles.sourceMenu} role="menu">
						<button
							type="button"
							role="menuitemradio"
							aria-checked={activeSource === "codoco"}
							className={styles.sourceOption}
							onClick={() => chooseSource("codoco")}
						>
							{copy.sourceCurrent}
						</button>
						<button
							type="button"
							role="menuitemradio"
							aria-checked={activeSource === "satellite"}
							className={styles.sourceOption}
							onClick={() => chooseSource("satellite")}
						>
							{copy.sourceSatellite}
						</button>
						<button
							type="button"
							role="menuitemradio"
							aria-checked={activeSource === "wemap"}
							aria-disabled={onlineBasemap ? undefined : "true"}
							disabled={!onlineBasemap}
							className={styles.sourceOption}
							title={onlineBasemap ? undefined : weMapReason}
							onClick={() => chooseSource("wemap")}
						>
							{copy.sourceWemap2d}
						</button>
						{onlineBasemap ? null : (
							<span className={styles.sourceDisabledReason}>{weMapReason}</span>
						)}
					</div>
				) : null}
				{status === "ready" && activeSource !== "wemap" ? (
					<div
						className={styles.modeDock}
						role="group"
						aria-label={copy.modeLabel}
					>
						<button
							type="button"
							className={styles.modeButton}
							aria-pressed={mode === "2d"}
							aria-label={copy.mode2dLong}
							onClick={() => changeMode("2d")}
						>
							{copy.mode2d}
						</button>
						<button
							type="button"
							className={styles.modeButton}
							aria-pressed={mode === "3d"}
							aria-label={copy.mode3dLong}
							onClick={() => changeMode("3d")}
						>
							{copy.mode3d}
						</button>
					</div>
				) : null}
			</div>

			{zoomSlot ? createPortal(zoomDock, zoomSlot) : zoomDock}

			<div className={styles.markerLayer}>
				{layout.map((group) =>
					group.sights.length === 1 && group.sights[0] ? (
						<SightMarker
							key={group.key}
							sight={group.sights[0]}
							locale={locale}
							selected={selected?.id === group.sights[0].id}
							x={group.x}
							y={group.y}
							lift={
								selected?.id === group.sights[0].id ? selectedLandmarkLift : 0
							}
							onSelect={selectSight}
							onHover={setHoveredLabelId}
							onFocusChange={setFocusedLabelId}
						/>
					) : (
						<button
							key={group.key}
							type="button"
							className={styles.cluster}
							data-cluster-count={group.sights.length}
							aria-label={copy.cluster(
								group.sights.length,
								group.sights.map((sight) => sight.name[locale]).join(", "),
							)}
							style={{
								transform: `translate3d(${group.x}px, ${group.y}px, 0) translate(-50%, -50%)`,
							}}
							onClick={(event) => {
								event.stopPropagation();
								splitCluster(group);
							}}
						>
							<span aria-hidden="true">{group.sights.length}</span>
						</button>
					),
				)}
				{labels.map((label) => (
					<span
						key={label.id}
						className={styles.markerLabel}
						data-sight-label={label.id}
						aria-hidden="true"
						style={{
							transform: `translate3d(${label.x}px, ${label.y}px, 0)`,
							inlineSize: `${label.width}px`,
							blockSize: `${label.height}px`,
						}}
					>
						{label.text}
					</span>
				))}
			</div>

			<dialog
				ref={chooser}
				className={styles.chooser}
				aria-label={locale === "vi" ? "Chọn địa danh" : "Choose a sight"}
			>
				<button type="button" onClick={() => chooser.current?.close()}>
					{locale === "vi" ? "Đóng" : "Close"}
				</button>
				{cluster.map((sight) => (
					<button
						type="button"
						key={sight.id}
						onClick={() => {
							chooser.current?.close();
							selectSight(sight);
						}}
					>
						{sight.name[locale]}
					</button>
				))}
			</dialog>
		</div>
	);
}
