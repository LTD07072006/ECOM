"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Locale } from "../../../lib/i18n/locale";
import type { HueRoute } from "../hue-routing";
import type { Data, Dataset, Layer, Selection } from "../model";
import { type Coordinates, pointProperties } from "../points";
import type { FieldPlanRow } from "../studies/fieldwork-plan";
import type { WemapMap, WemapRenderer } from "../wemap-map";
import {
	convertFieldworkZoom,
	FIELDWORK_WEMAP_MOUNT_TIMEOUT_MS,
	type FieldworkMapCamera,
	type FieldworkMapControl,
	normalizeFieldworkCamera,
	normalizeFieldworkMapCoordinates,
	type WeMapFieldworkFailure,
	wemapBoundsOfCamera,
} from "./fieldwork-map-engine";
import {
	DEFAULT_POI_CORRIDOR_RADIUS_KM,
	extractLineSegments,
	filterFieldworkPois,
	type PoiFilterMode,
	routeCoordsToSegments,
	toFieldworkPoiEntries,
} from "./fieldwork-poi-cluster";
import {
	FIELDWORK_WEMAP_OVERLAY_LAYERS,
	FIELDWORK_WEMAP_OVERLAY_SOURCE,
	fieldworkOverlayCollection,
} from "./fieldwork-wemap-overlays";
import type {
	FieldAnchorSelection,
	FieldworkMarkerGroup,
	GpsState,
} from "./LeafletFieldworkMap";

type WemapSdkModule = typeof import("wemap-gl-js/esm");

type SdkMarker = {
	setLngLat(coordinates: [number, number]): SdkMarker;
	addTo(map: WemapMap): SdkMarker;
	on(event: "dragend", listener: () => void): SdkMarker;
	getLngLat(): { lng: number; lat: number };
	remove(): void;
};

type SdkMarkerClass = new (options: {
	element: HTMLElement;
	draggable?: boolean;
	anchor?: string;
}) => SdkMarker;

const DEFAULT_WEMAP_CENTER: [number, number] = [107.5886, 16.469];
const DEFAULT_LABEL_ZOOM = 13;
const EMPTY_COLLECTION: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};
const WEMAP_VISIBLE: Record<Layer, boolean> = {
	city: true,
	wards: true,
	population: false,
	roads: false,
	pois: true,
	companies: false,
};

function deriveMapData(
	data: Data,
	poiFilter: PoiFilterMode,
	corridorFeatures: readonly GeoJSON.Feature[],
	route: HueRoute | null,
	fieldPin: Coordinates,
	selection: Selection | null,
): Data {
	if (!data.pois) return data;
	const selectedId =
		selection?.dataset === "pois"
			? pointProperties(selection.feature).id
			: null;
	const entries = toFieldworkPoiEntries(data.pois.features ?? []);
	const segments = [
		...extractLineSegments(corridorFeatures),
		...routeCoordsToSegments(route?.geometry.coordinates),
	];
	const visible = filterFieldworkPois({
		entries,
		mode: poiFilter,
		segments,
		pin: fieldPin,
		selectedId,
		radiusKm: DEFAULT_POI_CORRIDOR_RADIUS_KM,
	});
	const ids = new Set(visible.map((entry) => entry.id));
	return {
		...data,
		pois: {
			...data.pois,
			features: (data.pois.features ?? []).filter((feature) =>
				ids.has(pointProperties(feature).id),
			),
		},
		companies: { type: "FeatureCollection", features: [] },
	};
}

function initialWeMapCamera(
	camera: FieldworkMapCamera | null,
	focus: Coordinates | null,
	zoom: number | undefined,
): { center: [number, number]; zoom: number } {
	if (camera) {
		return {
			center: camera.center,
			zoom: convertFieldworkZoom(camera.source, "wemap", camera.zoom),
		};
	}
	const leafletZoom =
		typeof zoom === "number" && Number.isFinite(zoom)
			? zoom
			: DEFAULT_LABEL_ZOOM;
	return {
		center: focus ? [focus.lon, focus.lat] : DEFAULT_WEMAP_CENTER,
		zoom: convertFieldworkZoom("leaflet", "wemap", leafletZoom),
	};
}

function weMapFocusZoom(zoom: number | undefined): number {
	const leafletZoom =
		typeof zoom === "number" && Number.isFinite(zoom)
			? zoom
			: DEFAULT_LABEL_ZOOM;
	return convertFieldworkZoom("leaflet", "wemap", leafletZoom);
}

function addOverlayLayers(map: WemapMap): void {
	if (!map.getSource(FIELDWORK_WEMAP_OVERLAY_SOURCE)) {
		// SAFETY: the SDK's GeoJSON source/layer shapes accept the documented literals.
		map.addSource(FIELDWORK_WEMAP_OVERLAY_SOURCE, {
			type: "geojson",
			data: EMPTY_COLLECTION,
		} as never);
	}
	for (const layer of FIELDWORK_WEMAP_OVERLAY_LAYERS) {
		if (!map.getLayer(layer.id)) map.addLayer(layer as never);
	}
}

function writeOverlay(
	map: WemapMap,
	collection: GeoJSON.FeatureCollection,
): void {
	const source = map.getSource(FIELDWORK_WEMAP_OVERLAY_SOURCE) as
		| { setData?: (data: GeoJSON.FeatureCollection) => void }
		| undefined;
	source?.setData?.(collection);
}

function readWeMapCamera(map: WemapMap): FieldworkMapCamera | null {
	const center = map.getCenter();
	const bounds = map.getBounds();
	return normalizeFieldworkCamera({
		source: "wemap",
		center: [center.lng, center.lat],
		zoom: map.getZoom(),
		bounds: bounds
			? {
					west: bounds.getWest(),
					south: bounds.getSouth(),
					east: bounds.getEast(),
					north: bounds.getNorth(),
				}
			: null,
	});
}

function fitWeMapView(
	map: WemapMap,
	params: {
		centers: readonly Coordinates[];
		stops: readonly FieldPlanRow[];
		fieldPin: Coordinates;
		gps: GpsState;
		focus: Coordinates | null;
		zoom: number | undefined;
	},
): void {
	const points: Coordinates[] = [];
	for (const center of params.centers) points.push(center);
	for (const stop of params.stops) points.push(stop.coordinates);
	points.push(params.fieldPin);
	if (params.gps.status === "active" && params.gps.coords) {
		points.push({
			lat: params.gps.coords[0],
			lon: params.gps.coords[1],
		});
	}
	if (points.length >= 2) {
		let west = points[0]?.lon ?? 0;
		let east = west;
		let south = points[0]?.lat ?? 0;
		let north = south;
		for (const point of points.slice(1)) {
			west = Math.min(west, point.lon);
			east = Math.max(east, point.lon);
			south = Math.min(south, point.lat);
			north = Math.max(north, point.lat);
		}
		map.fitBounds(
			[
				[west, south],
				[east, north],
			] as never,
			{
				padding: 40,
				maxZoom: convertFieldworkZoom("leaflet", "wemap", 16),
				duration: 0,
			} as never,
		);
		return;
	}
	if (params.focus) {
		map.jumpTo({
			center: [params.focus.lon, params.focus.lat],
			zoom: weMapFocusZoom(params.zoom),
		} as never);
	} else {
		map.jumpTo({
			center: DEFAULT_WEMAP_CENTER,
			zoom: weMapFocusZoom(params.zoom),
		} as never);
	}
}

function markerButtonElement(
	group: FieldworkMarkerGroup,
	onSelect: () => void,
): HTMLElement {
	const wrapper = document.createElement("div");
	wrapper.className =
		group.kind === "center"
			? "fieldwork-leaflet-pin-wrap"
			: "fieldwork-stop-pin-wrap";
	wrapper.title = group.tooltip;
	const button = document.createElement("button");
	button.type = "button";
	button.className = [
		"fieldwork-marker-btn",
		group.kind === "center" ? "study-pin" : "fieldwork-stop-pin",
		group.kind === "merged" ? "is-merged" : "",
		group.isTarget ? "is-target" : "",
		group.isActive ? "is-active" : "",
	]
		.filter(Boolean)
		.join(" ");
	button.setAttribute("aria-label", group.ariaLabel);
	button.setAttribute("aria-pressed", group.isActive ? "true" : "false");
	button.textContent = group.badge;
	wrapper.append(button);
	const stop = (event: Event) => {
		event.stopPropagation();
	};
	for (const eventName of ["click", "mousedown", "dblclick", "pointerdown"]) {
		wrapper.addEventListener(eventName, stop);
	}
	button.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		onSelect();
	});
	button.addEventListener("keydown", (event) => {
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			event.stopPropagation();
			onSelect();
		}
	});
	return wrapper;
}

export type WeMapFieldworkCanvasProps = {
	locale: Locale;
	data: Data;
	selectedCodes?: string[];
	corridorFeatures?: readonly GeoJSON.Feature[];
	centers?: readonly Coordinates[];
	radiusKm?: number;
	focus?: Coordinates | null;
	zoom?: number;
	stops?: readonly FieldPlanRow[];
	markerGroups: readonly FieldworkMarkerGroup[];
	selection: Selection | null;
	onSelect: (selection: Selection | null) => void;
	onSelectAnchor?: (anchor: FieldAnchorSelection) => void;
	route?: HueRoute | null;
	fieldPin: Coordinates;
	onFieldPinChange: (point: Coordinates) => void;
	gps: GpsState;
	gpsPannedRef: { current: boolean };
	poiFilter?: PoiFilterMode;
	cameraRef: { current: FieldworkMapCamera | null };
	controlRef?: { current: FieldworkMapControl | null };
	onReady: () => void;
	onFailure: (reason: WeMapFieldworkFailure) => void;
	label: string;
	pinTooltip: string;
};

export default function WeMapFieldworkCanvas(props: WeMapFieldworkCanvasProps) {
	const {
		locale,
		data,
		selectedCodes = [],
		corridorFeatures = [],
		centers = [],
		radiusKm,
		focus = null,
		zoom = DEFAULT_LABEL_ZOOM,
		stops = [],
		markerGroups,
		selection,
		onSelect,
		onSelectAnchor,
		route = null,
		fieldPin,
		onFieldPinChange,
		gps,
		gpsPannedRef,
		poiFilter = "all",
		cameraRef,
		controlRef,
		onReady,
		onFailure,
		label,
		pinTooltip,
	} = props;
	const containerRef = useRef<HTMLDivElement>(null);
	const rendererRef = useRef<WemapRenderer | null>(null);
	const mapRef = useRef<WemapMap | null>(null);
	const sdkRef = useRef<WemapSdkModule | null>(null);
	const pinMarkerRef = useRef<SdkMarker | null>(null);
	const hitFeatureThisClickRef = useRef(false);
	const pointHitLayersRef = useRef<readonly string[]>([]);
	const [ready, setReady] = useState(false);

	const mapData = useMemo(
		() =>
			deriveMapData(
				data,
				poiFilter,
				corridorFeatures,
				route,
				fieldPin,
				selection,
			),
		[data, poiFilter, corridorFeatures, route, fieldPin, selection],
	);
	const overlay = useMemo(
		() =>
			fieldworkOverlayCollection({
				corridorFeatures,
				centers,
				radiusKm,
				route,
				gps,
			}),
		[corridorFeatures, centers, radiusKm, route, gps],
	);

	const latestRef = useRef<{
		data: Data;
		mapData: Data;
		overlay: GeoJSON.FeatureCollection;
		locale: Locale;
		selectedCodes: readonly string[];
		centers: readonly Coordinates[];
		focus: Coordinates | null;
		zoom: number;
		stops: readonly FieldPlanRow[];
		markerGroups: readonly FieldworkMarkerGroup[];
		selection: Selection | null;
		onSelect: (selection: Selection | null) => void;
		onSelectAnchor?: (anchor: FieldAnchorSelection) => void;
		route: HueRoute | null;
		fieldPin: Coordinates;
		onFieldPinChange: (point: Coordinates) => void;
		gps: GpsState;
		cameraRef: { current: FieldworkMapCamera | null };
		controlRef?: { current: FieldworkMapControl | null };
		onReady: () => void;
		onFailure: (reason: WeMapFieldworkFailure) => void;
		pinTooltip: string;
	} | null>(null);
	latestRef.current = {
		data,
		mapData,
		overlay,
		locale,
		selectedCodes,
		centers,
		focus,
		zoom,
		stops,
		markerGroups,
		selection,
		onSelect,
		onSelectAnchor,
		route,
		fieldPin,
		onFieldPinChange,
		gps,
		cameraRef,
		controlRef,
		onReady,
		onFailure,
		pinTooltip,
	};

	const focusKey = focus ? `${focus.lat},${focus.lon},${zoom}` : `none,${zoom}`;
	const lastFocusKeyRef = useRef(focusKey);
	const lastRouteRef = useRef<HueRoute | null>(route);

	// Mount the genuine WeMap SDK lazily; a failed/slow load falls back to the caller.
	useEffect(() => {
		const container = containerRef.current;
		if (!container) return;
		let stopped = false;
		let stage: "sdk" | "basemap" = "sdk";
		let renderer: WemapRenderer | null = null;
		let observer: ResizeObserver | undefined;
		let timeoutId: ReturnType<typeof setTimeout> | undefined;
		let ownControl: FieldworkMapControl | null = null;

		const fail = (reason: WeMapFieldworkFailure) => {
			if (stopped) return;
			stopped = true;
			latestRef.current?.onFailure(reason);
		};

		const remember = () => {
			const map = mapRef.current;
			if (!map) return;
			const camera = readWeMapCamera(map);
			if (camera && latestRef.current?.cameraRef) {
				latestRef.current.cameraRef.current = camera;
			}
		};

		const handleHit = (hit: { dataset: Dataset; id: string }) => {
			const latest = latestRef.current;
			if (!latest) return;
			hitFeatureThisClickRef.current = Boolean(hit.id);
			queueMicrotask(() => {
				hitFeatureThisClickRef.current = false;
			});
			if (!hit.id) return;
			const feature =
				latest.data[hit.dataset]?.features.find(
					(item) => String(item.properties?.id ?? "") === hit.id,
				) ?? null;
			if (feature) latest.onSelect({ dataset: hit.dataset, feature });
		};

		const handleClick = (event: {
			lngLat?: { lng?: number; lat?: number };
			point?: { x?: number; y?: number };
		}) => {
			const map = mapRef.current;
			const point = event?.point;
			if (
				map &&
				point &&
				typeof point.x === "number" &&
				typeof point.y === "number" &&
				pointHitLayersRef.current.length
			) {
				const layers = pointHitLayersRef.current.filter((id) =>
					Boolean(map.getLayer(id)),
				);
				if (layers.length) {
					const hits = map.queryRenderedFeatures(
						[
							[point.x - 6, point.y - 6],
							[point.x + 6, point.y + 6],
						] as never,
						{ layers } as never,
					);
					if (hits.length) return;
				}
			}
			if (hitFeatureThisClickRef.current) {
				hitFeatureThisClickRef.current = false;
				return;
			}
			const lng = event?.lngLat?.lng;
			const lat = event?.lngLat?.lat;
			if (typeof lng !== "number" || typeof lat !== "number") return;
			if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
			latestRef.current?.onFieldPinChange(
				normalizeFieldworkMapCoordinates(lng, lat),
			);
		};

		const timeout = new Promise<never>((_, reject) => {
			timeoutId = setTimeout(() => {
				fail("timeout");
				reject(new Error("WeMap fieldwork load timed out"));
			}, FIELDWORK_WEMAP_MOUNT_TIMEOUT_MS);
		});
		timeout.catch(() => {});

		const init = async () => {
			// Leaflet loads its CSS lazily the same way; the WeMap stylesheet must
			// not be in the route bundle before the reader selects WeMap.
			// @ts-expect-error -- WeMap CSS side-effect chunk resolved by Next.js bundler
			await import("wemap-gl-js/wemap-gl.css");
			if (stopped) return;
			const [sdk, wemap] = await Promise.all([
				import("wemap-gl-js/esm"),
				import("../wemap-map"),
			]);
			if (stopped) return;
			sdkRef.current = sdk;
			const latest = latestRef.current;
			if (!latest) return;
			const initial = initialWeMapCamera(
				latest.cameraRef.current,
				latest.focus,
				latest.zoom,
			);
			const created = await wemap.createWemapRenderer(container, {
				engine: "wemap",
				getData: () => latestRef.current?.mapData ?? latest.data,
				visible: WEMAP_VISIBLE,
				cancelled: () => stopped,
				onHit: handleHit,
				pointMode: "clusters",
				locale: latest.locale,
				initialCamera: initial,
				onBasemapError: () => fail("basemap"),
			});
			if (stopped) {
				created.dispose();
				return;
			}
			renderer = created;
			rendererRef.current = created;
			const map = created.map;
			mapRef.current = map;

			const savedCamera = latest.cameraRef.current;
			const savedBounds = savedCamera ? wemapBoundsOfCamera(savedCamera) : null;
			if (savedBounds) {
				map.fitBounds(
					savedBounds as never,
					{
						duration: 0,
						padding: 0,
					} as never,
				);
			}

			stage = "basemap";
			await created.setBasemap("wemap");
			if (stopped) return;

			addOverlayLayers(map);
			writeOverlay(map, latestRef.current?.overlay ?? EMPTY_COLLECTION);
			pointHitLayersRef.current = wemap.wemapPointHitLayers();
			map.on("moveend", remember as never);
			map.on("zoomend", remember as never);
			map.on("click", handleClick as never);
			remember();
			observer = new ResizeObserver(() => created.resize());
			observer.observe(container);
			ownControl = {
				zoomIn: () => {
					if (!stopped) map.zoomTo(map.getZoom() + 1);
				},
				zoomOut: () => {
					if (!stopped) map.zoomTo(map.getZoom() - 1);
				},
				fitView: () => {
					const current = latestRef.current;
					if (!stopped && current) {
						fitWeMapView(map, {
							centers: current.centers,
							stops: current.stops,
							fieldPin: current.fieldPin,
							gps: current.gps,
							focus: current.focus,
							zoom: current.zoom,
						});
					}
				},
			};
			if (latestRef.current?.controlRef) {
				latestRef.current.controlRef.current = ownControl;
			}
			clearTimeout(timeoutId);
			setReady(true);
			latestRef.current?.onReady();
		};

		void Promise.race([init(), timeout]).catch((error: unknown) => {
			if (stopped) return;
			const unsupported =
				error instanceof Error && error.name === "WemapUnsupportedError";
			fail(
				unsupported ? "unsupported" : stage === "basemap" ? "basemap" : "sdk",
			);
		});

		return () => {
			stopped = true;
			if (timeoutId) clearTimeout(timeoutId);
			observer?.disconnect();
			if (mapRef.current) remember();
			if (ownControl && latestRef.current?.controlRef?.current === ownControl) {
				latestRef.current.controlRef.current = null;
			}
			if (renderer) {
				try {
					renderer.dispose();
				} catch {
					/* ignore teardown races */
				}
			}
			rendererRef.current = null;
			mapRef.current = null;
			sdkRef.current = null;
			pinMarkerRef.current = null;
			pointHitLayersRef.current = [];
			renderer = null;
		};
	}, []);

	// Keep the SDK's data/selection/locale synced without rebuilding the canvas.
	useEffect(() => {
		if (!ready) return;
		rendererRef.current?.setData(mapData);
	}, [ready, mapData]);
	useEffect(() => {
		if (!ready) return;
		rendererRef.current?.setSelection(selection, false);
	}, [ready, selection]);
	useEffect(() => {
		if (!ready) return;
		rendererRef.current?.setSelectedCodes([...selectedCodes]);
	}, [ready, selectedCodes]);
	useEffect(() => {
		if (!ready) return;
		rendererRef.current?.setLocale(locale);
	}, [ready, locale]);
	useEffect(() => {
		if (!ready) return;
		const map = mapRef.current;
		if (map) writeOverlay(map, overlay);
	}, [ready, overlay]);

	// Explicit focus changes re-centre; a switch restores the saved camera instead.
	useEffect(() => {
		if (focusKey === lastFocusKeyRef.current) return;
		lastFocusKeyRef.current = focusKey;
		if (!ready || !mapRef.current || !focus) return;
		mapRef.current.jumpTo({
			center: [focus.lon, focus.lat],
			zoom: weMapFocusZoom(zoom),
		} as never);
	}, [focusKey, ready, focus, zoom]);

	useEffect(() => {
		if (!ready || !mapRef.current) return;
		if (lastRouteRef.current === route) return;
		lastRouteRef.current = route;
		if (!route || route.geometry.coordinates.length < 2) return;
		let west = route.geometry.coordinates[0]?.[0] ?? 0;
		let east = west;
		let south = route.geometry.coordinates[0]?.[1] ?? 0;
		let north = south;
		for (const point of route.geometry.coordinates.slice(1)) {
			west = Math.min(west, point[0] ?? west);
			east = Math.max(east, point[0] ?? east);
			south = Math.min(south, point[1] ?? south);
			north = Math.max(north, point[1] ?? north);
		}
		mapRef.current.fitBounds(
			[
				[west, south],
				[east, north],
			] as never,
			{
				padding: 44,
				maxZoom: convertFieldworkZoom("leaflet", "wemap", 16),
				duration: 0,
			} as never,
		);
	}, [ready, route]);

	useEffect(() => {
		if (!ready || !mapRef.current) return;
		if (gps.status !== "active" || !gps.coords || gpsPannedRef.current) return;
		gpsPannedRef.current = true;
		const [lat, lon] = gps.coords;
		mapRef.current.jumpTo({
			center: [lon, lat],
			zoom: Math.max(mapRef.current.getZoom(), weMapFocusZoom(15)),
		} as never);
	}, [ready, gps, gpsPannedRef]);

	// Center/stop markers are created by the same WeMap SDK that owns the canvas.
	useEffect(() => {
		if (!ready || !mapRef.current) return;
		const sdk = sdkRef.current;
		const map = mapRef.current;
		if (!sdk) return;
		// SAFETY: both the WeMap SDK and study markers share the Marker constructor shape.
		const Marker = sdk.Marker as unknown as SdkMarkerClass;
		const markers: SdkMarker[] = [];
		for (const group of markerGroups) {
			const selectGroup = () => {
				const latest = latestRef.current;
				if (!latest) return;
				if (latest.onSelectAnchor) latest.onSelectAnchor(group.anchor);
				else latest.onFieldPinChange(group.anchor.coordinates);
			};
			const element = markerButtonElement(group, selectGroup);
			try {
				const marker = new Marker({ element, anchor: "center" })
					.setLngLat([
						group.anchor.coordinates.lon,
						group.anchor.coordinates.lat,
					])
					.addTo(map);
				markers.push(marker);
			} catch {
				/* a marker that cannot attach must not take the map down */
			}
		}
		return () => {
			for (const marker of markers) {
				try {
					marker.remove();
				} catch {
					/* ignore teardown races */
				}
			}
		};
	}, [ready, markerGroups]);

	// Draggable fieldwork pin must come from the SDK that drew this canvas.
	useEffect(() => {
		if (!ready || !mapRef.current) return;
		const sdk = sdkRef.current;
		const map = mapRef.current;
		if (!sdk) return;
		// SAFETY: the SDK's Marker accepts an element, draggable flag and anchor as typed above.
		const Marker = sdk.Marker as unknown as SdkMarkerClass;
		const element = document.createElement("div");
		element.className = "fieldwork-drag-pin-wrap";
		element.title = pinTooltip;
		const glyph = document.createElement("span");
		glyph.className = "fieldwork-drag-pin";
		glyph.setAttribute("aria-hidden", "true");
		glyph.textContent = "⌖";
		element.append(glyph);
		const stop = (event: Event) => event.stopPropagation();
		for (const eventName of ["click", "mousedown", "dblclick", "pointerdown"]) {
			element.addEventListener(eventName, stop);
		}
		const initialPin = latestRef.current?.fieldPin;
		if (!initialPin) return;
		const marker = new Marker({
			element,
			draggable: true,
			anchor: "center",
		})
			.setLngLat([initialPin.lon, initialPin.lat])
			.addTo(map);
		marker.on("dragend", () => {
			const position = marker.getLngLat();
			latestRef.current?.onFieldPinChange(
				normalizeFieldworkMapCoordinates(position.lng, position.lat),
			);
		});
		pinMarkerRef.current = marker;
		return () => {
			pinMarkerRef.current = null;
			try {
				marker.remove();
			} catch {
				/* ignore teardown races */
			}
		};
	}, [ready, pinTooltip]);

	useEffect(() => {
		if (!ready) return;
		const marker = pinMarkerRef.current;
		if (!marker) return;
		const current = marker.getLngLat();
		if (
			Math.abs(current.lat - fieldPin.lat) > 1e-9 ||
			Math.abs(current.lng - fieldPin.lon) > 1e-9
		) {
			marker.setLngLat([fieldPin.lon, fieldPin.lat]);
		}
	}, [ready, fieldPin.lat, fieldPin.lon]);

	return (
		<div
			ref={containerRef}
			className="fieldwork-leaflet-canvas fieldwork-wemap-canvas"
			role="group"
			aria-label={label}
			data-map-canvas="wemap"
		/>
	);
}
