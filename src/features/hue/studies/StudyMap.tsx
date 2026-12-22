"use client";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "../../../lib/i18n/provider";
import {
	applyMarketHeat,
	heatDefaults,
	removeMarketHeat,
	setMarketHeatVisible,
} from "../competition";
import { applyImperialHueStyle } from "../engines/imperial-hue-style";
import {
	installOpenFreeMapBasemap,
	loadOpenFreeMapStyle,
	OPENFREEMAP_ATTRIBUTION,
} from "../engines/openfreemap-style";
import { syncIsochroneLayers } from "../engines/valhalla-hue";
import { HueMap, type HueMapStatus } from "../HueMap";
import type { BasemapSource } from "../hue-display-policy";
import { radiusCircle, setToolCollection } from "../map-tools";
import { focusStudyRadius } from "../radius-focus";
import type { Basemap, Data, Layer, MapEngine, MapProps } from "../model";
import { type Coordinates, namedMapPoints, pointProperties } from "../points";
import { streetZoom } from "../roads";
import type { HueBasemapKind, WemapMap } from "../wemap-map";

export type StudyStylePreset = "default" | "openfreemap" | "imperial";
export type StudyRadiusFocus = {
	centers: readonly Coordinates[];
	radiusKm: number;
	/** Changing this token refits even when the circles have not moved. */
	token?: number | string;
};
export type StudyStyleStatus =
	| "loading"
	| "openfreemap"
	| "fallback"
	| "unavailable";

type Props = Partial<Omit<MapProps, "visible">> & {
	data: Data;
	visible?: Partial<Record<Layer, boolean>>;
	centers?: Coordinates[];
	radiusKm?: number;
	/** Fits both radius circles into the visible canvas, below the study toolbar. */
	fitRadius?: StudyRadiusFocus | null;
	focus?: Coordinates;
	zoom?: number;
	onMovePin?: (index: number, point: Coordinates) => void;
	onPick?: (point: Coordinates) => void;
	label?: string;
	pinOffset?: number;
	/** Optional MapLibre style preset; defaults to "default" for backwards compatibility. */
	stylePreset?: StudyStylePreset;
	/** Incrementing key retries the OpenFreeMap style request after a provider failure. */
	styleRetryKey?: number;
	/** Optional Valhalla or fallback isochrone GeoJSON collection drawn over the canvas. */
	isochroneGeoJson?: GeoJSON.FeatureCollection | null;
	/** Optional compact status badge rendered inside the canvas frame. */
	engineBadge?: string;
	/** Reports OpenFreeMap style load or automatic local fallback transitions. */
	onStyleStatusChange?: (status: StudyStyleStatus) => void;
	/** Optional anchor link passed to the WebGL fallback to jump straight to the data table. */
	fallbackHref?: string;
	/** Optional label for the WebGL fallback jump link. */
	fallbackLabel?: string;
	/** Page default source when the caller owns the starting basemap. */
	initialBasemap?: Basemap;
	/**
	 * Controlled engine for a pane that owns its own map-source switcher
	 * (Compare). When omitted, StudyMap/HueMap keep their own source menu.
	 */
	requestedEngine?: MapEngine;
	/** Reports that the controlled engine could not start or fell back. */
	onEngineFailure?: () => void;
	/** Uses the unified source menu instead of the legacy single toggle. */
	unifiedBasemapMenu?: boolean;
	/** Reports the basemap actually drawing, after fallback or a switch. */
	onActiveBasemapChange?: (source: BasemapSource) => void;
};

/**
 * A marker has to come from the library that drew the canvas. The WeMap SDK and
 * MapLibre GL are one API family but not one instance: a marker from the other
 * library projects against a camera it does not own, so its pin lands off its
 * point and its drag end never fires.
 */
export function studyMarkerModule(
	engine: MapEngine,
): "maplibre-gl" | "wemap-gl-js/esm" {
	return engine === "maplibre" ? "maplibre-gl" : "wemap-gl-js/esm";
}

/** The members the study pins use; both libraries' Marker has all of them. */
type StudyMarker = {
	setLngLat(coordinates: [number, number]): StudyMarker;
	addTo(map: WemapMap): StudyMarker;
	on(event: "dragend", listener: () => void): StudyMarker;
	getLngLat(): { lng: number; lat: number };
	remove(): void;
};
type StudyMarkerClass = new (options: {
	element: HTMLElement;
	draggable: boolean;
}) => StudyMarker;

/**
 * Where to lift a city-fit camera once streets are switched on, or null to leave
 * it alone. The road layers draw from `streetZoom`; a whole-city fit sits well
 * below it, so the 14 MB network a study page loaded on demand stayed invisible
 * over an empty canvas.
 */
export function studyRoadLiftZoom(zoom: number): number | null {
	return zoom < streetZoom ? streetZoom : null;
}

const empty: Coordinates[] = [];
/**
 * Memoised because a keystroke elsewhere on a study page must not rebuild the
 * markers, the circles and the layer set of a WebGL frame it never touched.
 */
export const StudyMap = memo(function StudyMap({
	data,
	visible,
	selection = null,
	onSelect = () => {},
	onMapReady,
	pointMode = "clusters",
	centers = empty,
	radiusKm,
	fitRadius = null,
	focus,
	zoom,
	onMovePin,
	onPick,
	label,
	pinOffset = 0,
	stylePreset = "default",
	styleRetryKey = 0,
	isochroneGeoJson = null,
	engineBadge,
	onStyleStatusChange,
	fallbackHref,
	fallbackLabel,
	onlineBasemap = false,
	initialBasemap,
	requestedEngine,
	onEngineFailure,
	unifiedBasemapMenu = false,
	onActiveBasemapChange,
	/**
	 * A study page keeps the real WeMap SDK when the server has a token and
	 * hands its canvas to the local MapLibre engine for the basemap switch or a
	 * failed tile load, exactly as the general map does. Omitting it keeps one
	 * engine, which only a WebGL-less browser or a test wants.
	 */
	hybrid = true,
	...props
}: Props) {
	const locale = useLocale();
	const [map, setMap] = useState<WemapMap | null>(null);
	/** Which library drew the canvas, for the markers it has to carry. */
	const [engine, setEngine] = useState<MapEngine>("wemap");
	const [mapStatus, setMapStatus] = useState<HueMapStatus>("loading");
	const [openFreeMapActive, setOpenFreeMapActive] = useState(false);
	const openFreeMapSeq = useRef(0);
	/** Synchronous live canvas/engine, so a slow style cannot install on a removed map. */
	const liveMapRef = useRef<WemapMap | null>(null);
	const liveEngineRef = useRef<MapEngine | null>(null);
	const requestedEngineRef = useRef(requestedEngine);
	const handlers = useRef({
		onPick,
		onMovePin,
		onStyleStatusChange,
		onEngineFailure,
		onActiveBasemapChange,
	});
	handlers.current = {
		onPick,
		onMovePin,
		onStyleStatusChange,
		onEngineFailure,
		onActiveBasemapChange,
	};
	requestedEngineRef.current = requestedEngine;
	/**
	 * A requested engine is availability-checked here: WeMap with no server
	 * configuration never gets a child canvas and never loads the SDK. The
	 * parent hears about it through onEngineFailure and keeps its own control.
	 */
	const controlledBasemap: HueBasemapKind | undefined =
		requestedEngine === undefined
			? undefined
			: requestedEngine === "wemap" && onlineBasemap
				? "wemap"
				: "local";
	const handleBasemapFailure = useCallback((source: "wemap" | "vietmap") => {
		if (source === "wemap" && requestedEngineRef.current === "wemap") {
			handlers.current.onEngineFailure?.();
		}
	}, []);
	const handleActiveBasemap = useCallback((source: BasemapSource) => {
		handlers.current.onActiveBasemapChange?.(source);
	}, []);
	const noTokenKey =
		requestedEngine === "wemap" && !onlineBasemap ? "wemap:no-token" : null;
	const noTokenNotified = useRef<string | null>(null);
	useEffect(() => {
		if (!noTokenKey) {
			noTokenNotified.current = null;
			return;
		}
		if (noTokenNotified.current === noTokenKey) return;
		noTokenNotified.current = noTokenKey;
		handlers.current.onEngineFailure?.();
	}, [noTokenKey]);
	const lastMapStatus = useRef<HueMapStatus>("loading");
	useEffect(() => {
		const previous = lastMapStatus.current;
		lastMapStatus.current = mapStatus;
		if (!requestedEngine) return;
		if (
			(mapStatus === "error" || mapStatus === "unsupported") &&
			previous !== mapStatus
		) {
			handlers.current.onEngineFailure?.();
		}
	}, [mapStatus, requestedEngine]);
	const handleStatusChange = useCallback(
		(next: HueMapStatus) => {
			setMapStatus(next);
			if (next === "unsupported" || next === "error") {
				handlers.current.onStyleStatusChange?.("unavailable");
			} else if (next === "loading" && stylePreset === "openfreemap") {
				handlers.current.onStyleStatusChange?.("loading");
			}
		},
		[stylePreset],
	);
	const showEngineBadge =
		Boolean(engineBadge) &&
		mapStatus !== "unsupported" &&
		mapStatus !== "error";
	const draggable = !!onMovePin;
	const lastFocus = useRef<string | null>(null);
	const lastRadiusFit = useRef<{
		map: WemapMap;
		engine: MapEngine;
		fit: StudyRadiusFocus;
	} | null>(null);
	const lon = focus?.lon,
		lat = focus?.lat;
	useEffect(() => {
		if (!map) return;
		const target =
			lon === undefined || lat === undefined
				? null
				: [lon, lat, zoom ?? 14].join(":");
		if (lastFocus.current === target) return;
		lastFocus.current = target;
		if (lon !== undefined && lat !== undefined)
			map.jumpTo({ center: [lon, lat], zoom: zoom ?? 14 });
	}, [map, lon, lat, zoom]);
	useEffect(() => {
		if (!map || !fitRadius) return;
		const last = lastRadiusFit.current;
		if (
			last &&
			last.map === map &&
			last.engine === engine &&
			last.fit === fitRadius
		)
			return;
		lastRadiusFit.current = { map, engine, fit: fitRadius };
		focusStudyRadius(map, fitRadius.centers, fitRadius.radiusKm);
	}, [map, engine, fitRadius]);
	useEffect(() => {
		if (!map) return;
		const pick = (e: { lngLat: { lng: number; lat: number } }) =>
			handlers.current.onPick?.({ lon: e.lngLat.lng, lat: e.lngLat.lat });
		map.on("click", pick);
		return () => {
			map.off("click", pick);
		};
	}, [map]);
	useEffect(() => {
		if (!map) return;
		if (pointMode === "heat") {
			if (applyMarketHeat(map, heatDefaults)) setMarketHeatVisible(map, true);
		} else {
			removeMarketHeat(map);
		}
	}, [map, pointMode]);
	useEffect(() => {
		if (!map) return;
		syncIsochroneLayers(map, isochroneGeoJson);
	}, [map, isochroneGeoJson]);
	useEffect(() => {
		void styleRetryKey;
		const seq = ++openFreeMapSeq.current;
		if (!map || engine !== "maplibre" || stylePreset !== "openfreemap") {
			setOpenFreeMapActive(false);
			return;
		}
		let active = true;
		let teardown: (() => void) | null = null;
		let fellBack = false;
		const abort = new AbortController();
		handlers.current.onStyleStatusChange?.("loading");
		const stillLive = () =>
			active &&
			seq === openFreeMapSeq.current &&
			liveMapRef.current === map &&
			liveEngineRef.current === "maplibre";
		void loadOpenFreeMapStyle({ signal: abort.signal }).then((loaded) => {
			if (!stillLive()) return;
			if (loaded.status === "openfreemap") {
				const cleanup = installOpenFreeMapBasemap(map, loaded, () => {
					if (!stillLive()) return;
					fellBack = true;
					setOpenFreeMapActive(false);
					handlers.current.onStyleStatusChange?.("fallback");
				});
				if (!stillLive() || fellBack) {
					cleanup();
					return;
				}
				teardown = cleanup;
				setOpenFreeMapActive(true);
				handlers.current.onStyleStatusChange?.("openfreemap");
			} else {
				setOpenFreeMapActive(false);
				handlers.current.onStyleStatusChange?.("fallback");
			}
		});
		return () => {
			openFreeMapSeq.current += 1;
			active = false;
			abort.abort();
			teardown?.();
		};
	}, [map, engine, stylePreset, styleRetryKey]);
	useEffect(() => {
		if (!map || engine !== "maplibre" || stylePreset !== "imperial") return;
		const is3d = props.mapMode === "3d";
		let latestCleanup = applyImperialHueStyle(map, { is3d });
		// HueMap updates basemap paints asynchronously on mapMode changes; re-apply
		// once on the next tick and track its cleanup so nothing leaks on unmount.
		const timer = globalThis.setTimeout(() => {
			latestCleanup();
			latestCleanup = applyImperialHueStyle(map, { is3d });
		}, 90);
		return () => {
			globalThis.clearTimeout(timer);
			latestCleanup();
		};
	}, [map, engine, stylePreset, props.mapMode]);
	const layers = useMemo(
		(): Record<Layer, boolean> => ({
			city: true,
			wards: true,
			population: false,
			roads: !!data.roads,
			pois: true,
			companies: true,
			...visible,
		}),
		[data.roads, visible],
	);
	/**
	 * Once per study: streets are off at a city fit, so raising the camera is
	 * what makes the layer the reader just loaded visible. A reader who zooms
	 * back out is never pulled in again, even when the renderer is replaced.
	 */
	const lifted = useRef(false);
	useEffect(() => {
		if (!map || !layers.roads || lifted.current || requestedEngine) return;
		lifted.current = true;
		const lift = studyRoadLiftZoom(map.getZoom());
		if (lift !== null) map.jumpTo({ center: map.getCenter(), zoom: lift });
	}, [map, layers.roads, requestedEngine]);
	useEffect(() => {
		if (!map) return;
		setToolCollection(map, {
			type: "FeatureCollection",
			features: centers.flatMap((p) => radiusCircle(p, radiusKm ?? 0) ?? []),
		});
		if (!centers.length) return;
		let closed = false;
		const markers: StudyMarker[] = [];
		// The pins come from the engine that drew this canvas, so a hybrid study
		// map keeps its draggable A/B centres after the basemap switch.
		const load =
			studyMarkerModule(engine) === "maplibre-gl"
				? import("maplibre-gl")
				: import("wemap-gl-js/esm");
		void load.then(({ Marker }) => {
			if (closed) return;
			// SAFETY: both libraries' Marker takes the same element/draggable options
			// and emits `dragend`; the union this module names is their common half.
			const Pin = Marker as unknown as StudyMarkerClass;
			centers.forEach(({ lon, lat }, i) => {
				const element = document.createElement("span");
				element.className = "study-pin";
				element.textContent = String.fromCharCode(65 + i + pinOffset);
				const pin = new Pin({ element, draggable })
					.setLngLat([lon, lat])
					.addTo(map);
				pin.on("dragend", () => {
					const { lng, lat } = pin.getLngLat();
					handlers.current.onMovePin?.(i, { lon: lng, lat });
				});
				markers.push(pin);
			});
		});
		return () => {
			closed = true;
			for (const pin of markers) {
				try {
					pin.remove();
				} catch {
					// The canvas may already be torn down during a rapid engine switch.
				}
			}
		};
	}, [map, engine, centers, radiusKm, draggable, pinOffset]);
	const display = useMemo(() => {
		const result = pointMode === "heat" ? data : namedMapPoints(data);
		const companies = result.companies;
		return companies
			? {
					...result,
					companies: {
						...companies,
						features: companies.features.filter(
							(f) => pointProperties(f).sample,
						),
					},
				}
			: result;
	}, [data, pointMode]);
	return (
		<div
			className="study-map"
			role="group"
			aria-label={label}
			data-style-preset={stylePreset !== "default" ? stylePreset : undefined}
		>
			<HueMap
				{...props}
				onlineBasemap={onlineBasemap}
				hybrid={hybrid}
				study
				initialBasemap={initialBasemap}
				requestedBasemap={controlledBasemap}
				hideBasemapControls={requestedEngine !== undefined}
				unifiedBasemapMenu={unifiedBasemapMenu}
				onBasemapFailure={handleBasemapFailure}
				onActiveBasemapChange={handleActiveBasemap}
				onStatusChange={handleStatusChange}
				fallbackHref={fallbackHref}
				fallbackLabel={fallbackLabel}
				extraCredits={
					openFreeMapActive
						? [
								{
									label: OPENFREEMAP_ATTRIBUTION[locale],
									href: OPENFREEMAP_ATTRIBUTION.href,
								},
							]
						: undefined
				}
				data={display}
				rawPois={data.pois}
				totalPois={data.pois?.features.length}
				visible={layers}
				selection={selection}
				onSelect={onSelect}
				onMapReady={(m, drew) => {
					liveMapRef.current = m;
					liveEngineRef.current = m ? (drew ?? null) : null;
					if (drew) setEngine(drew);
					setMap(m);
					onMapReady?.(m);
				}}
				pointMode={pointMode}
			>
				{showEngineBadge ? (
					<div
						className="study-engine-badge"
						role="status"
						aria-live="polite"
						style={{
							position: "absolute",
							insetBlockEnd: "0.5rem",
							insetInlineEnd: "0.5rem",
							zIndex: 3,
							pointerEvents: "none",
							maxInlineSize: "calc(100% - 1rem)",
							padding: "0.2rem 0.55rem",
							borderRadius: "999px",
							background: "rgba(20, 45, 67, 0.86)",
							color: "#ffffff",
							fontSize: "0.72rem",
							fontWeight: 600,
							lineHeight: 1.3,
							whiteSpace: "nowrap",
							overflow: "hidden",
							textOverflow: "ellipsis",
							boxShadow: "0 1px 4px rgba(15, 23, 42, 0.25)",
						}}
					>
						{engineBadge}
					</div>
				) : null}
			</HueMap>
		</div>
	);
});
