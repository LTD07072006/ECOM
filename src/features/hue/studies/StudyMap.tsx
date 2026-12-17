"use client";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
	applyMarketHeat,
	heatDefaults,
	removeMarketHeat,
} from "../competition";
import { HueMap } from "../HueMap";
import { radiusCircle, setToolCollection } from "../map-tools";
import type { Data, Layer, MapEngine, MapProps } from "../model";
import { type Coordinates, namedMapPoints, pointProperties } from "../points";
import { streetZoom } from "../roads";
import type { WemapMap } from "../wemap-map";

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
	/**
	 * A study page keeps the real WeMap SDK when the server has a token and
	 * hands its canvas to the local MapLibre engine for the basemap switch or a
	 * failed tile load, exactly as the general map does. Omitting it keeps one
	 * engine, which only a WebGL-less browser or a test wants.
	 */
	hybrid = true,
	...props
}: Props) {
	const [map, setMap] = useState<WemapMap | null>(null);
	/** Which library drew the canvas, for the markers it has to carry. */
	const [engine, setEngine] = useState<MapEngine>("wemap");
	const handlers = useRef({ onPick, onMovePin });
	handlers.current = { onPick, onMovePin };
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
		if (pointMode === "heat") applyMarketHeat(map, heatDefaults);
		else removeMarketHeat(map);
	}, [map, pointMode]);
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
		<div className="study-map" role="group" aria-label={label}>
			<HueMap
				{...props}
				hybrid={hybrid}
				study
				data={display}
				visible={layers}
				selection={selection}
				onSelect={onSelect}
				onMapReady={(m, drew) => {
					if (drew) setEngine(drew);
					setMap(m);
					onMapReady?.(m);
				}}
				pointMode={pointMode}
			/>
		</div>
	);
});
