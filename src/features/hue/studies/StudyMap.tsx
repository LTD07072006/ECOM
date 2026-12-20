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
import { radiusCircle, setToolCollection } from "../map-tools";
import type { Data, Layer, MapEngine, MapProps } from "../model";
import { type Coordinates, namedMapPoints, pointProperties } from "../points";
import { streetZoom } from "../roads";
import type { WemapMap } from "../wemap-map";

export type StudyStylePreset = "default" | "openfreemap" | "imperial";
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
	focus?: Coordinates;
	zoom?: number;
	onMovePin?: (index: number, point: Coordinates) => void;
	onPick?: (point: Coordinates) => void;
	label?: string;
	pinOffset?: number;
	/** Optional MapLibre style preset; defaults to "default" for backwards compatibility. */
	stylePreset?: StudyStylePreset;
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
	focus,
	zoom,
	onMovePin,
	onPick,
	label,
	pinOffset = 0,
	stylePreset = "default",
	isochroneGeoJson = null,
	engineBadge,
	onStyleStatusChange,
	fallbackHref,
	fallbackLabel,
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
	const handlers = useRef({ onPick, onMovePin, onStyleStatusChange });
	handlers.current = { onPick, onMovePin, onStyleStatusChange };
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
	const lon = focus?.lon,
		lat = focus?.lat;
	useEffect(() => {
		if (map && lon !== undefined && lat !== undefined)
			map.jumpTo({ center: [lon, lat], zoom: zoom ?? 14 });
	}, [map, lon, lat, zoom]);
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
		if (!map || engine !== "maplibre" || stylePreset !== "openfreemap") {
			setOpenFreeMapActive(false);
			return;
		}
		let active = true;
		let teardown: (() => void) | null = null;
		const abort = new AbortController();
		handlers.current.onStyleStatusChange?.("loading");
		void loadOpenFreeMapStyle({ signal: abort.signal }).then((loaded) => {
			if (!active) return;
			if (loaded.status === "openfreemap") {
				teardown = installOpenFreeMapBasemap(map, loaded, () => {
					if (active) {
						setOpenFreeMapActive(false);
						handlers.current.onStyleStatusChange?.("fallback");
					}
				});
				setOpenFreeMapActive(true);
				handlers.current.onStyleStatusChange?.("openfreemap");
			} else {
				setOpenFreeMapActive(false);
				handlers.current.onStyleStatusChange?.("fallback");
			}
		});
		return () => {
			active = false;
			abort.abort();
			teardown?.();
		};
	}, [map, engine, stylePreset]);
	useEffect(() => {
		if (!map || engine !== "maplibre" || stylePreset !== "imperial") return;
		const is3d = props.mapMode === "3d";
		let latestCleanup = applyImperialHueStyle(map, { is3d, moveCamera: true });
		// HueMap updates basemap paints asynchronously on mapMode changes; re-apply
		// once on the next tick and track its cleanup so nothing leaks on unmount.
		const timer = globalThis.setTimeout(() => {
			latestCleanup = applyImperialHueStyle(map, { is3d, moveCamera: true });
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
	 * Once per canvas: streets are off at a city fit, so raising the camera is
	 * what makes the layer the reader just loaded visible. A reader who zooms
	 * back out is never pulled in again, because this runs once per map.
	 */
	const lifted = useRef<WemapMap | null>(null);
	useEffect(() => {
		if (!map || !layers.roads || lifted.current === map) return;
		lifted.current = map;
		const lift = studyRoadLiftZoom(map.getZoom());
		if (lift !== null) map.jumpTo({ center: map.getCenter(), zoom: lift });
	}, [map, layers.roads]);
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
			for (const pin of markers) pin.remove();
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
				hybrid={hybrid}
				study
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
