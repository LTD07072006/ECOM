"use client";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
	applyMarketHeat,
	heatDefaults,
	removeMarketHeat,
} from "../competition";
import { HueMap } from "../HueMap";
import { radiusCircle, setToolCollection } from "../map-tools";
import type { Data, Layer, MapProps } from "../model";
import { type Coordinates, namedMapPoints, pointProperties } from "../points";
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
	...props
}: Props) {
	const [map, setMap] = useState<WemapMap | null>(null);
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
	useEffect(() => {
		if (!map) return;
		setToolCollection(map, {
			type: "FeatureCollection",
			features: centers.flatMap((p) => radiusCircle(p, radiusKm ?? 0) ?? []),
		});
		if (!centers.length) return;
		let closed = false;
		const markers: import("wemap-gl-js/esm").Marker[] = [];
		void import("wemap-gl-js/esm").then(({ Marker }) => {
			if (closed) return;
			centers.forEach(({ lon, lat }, i) => {
				const element = document.createElement("span");
				element.className = "study-pin";
				element.textContent = String.fromCharCode(65 + i + pinOffset);
				const pin = new Marker({ element, draggable })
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
	}, [map, centers, radiusKm, draggable, pinOffset]);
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
				data={display}
				visible={{
					city: true,
					wards: true,
					population: false,
					roads: !!data.roads,
					pois: true,
					companies: true,
					...visible,
				}}
				selection={selection}
				onSelect={onSelect}
				onMapReady={(m) => {
					setMap(m);
					onMapReady?.(m);
				}}
				pointMode={pointMode}
			/>
		</div>
	);
});
