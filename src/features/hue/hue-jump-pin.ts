/**
 * Huế §4.4 — the temporary pin a pasted coordinate drops on the map.
 *
 * One GeoJSON source and two dot layers, written the same way the map tools
 * write theirs. It is never stored, never shared and never counted: clearing it
 * empties the collection so the next paste is instant, and a reload starts with
 * no pin at all. The map itself is untouched until a point arrives.
 */
import type { Coordinates } from "./points";
import type { WemapMap } from "./wemap-map";

export const jumpPinSourceId = "hue-jump-pin";
const haloLayerId = "hue-jump-pin-halo";
const dotLayerId = "hue-jump-pin-dot";
const pinColor = "#0b6e75";
const emptyCollection: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};

type SourceSpec = Parameters<WemapMap["addSource"]>[1];
type LayerSpec = Parameters<WemapMap["addLayer"]>[0];

/** The pin as one GeoJSON point, or an empty collection for "no pin". */
export function jumpPinCollection(
	point: Coordinates | null,
): GeoJSON.FeatureCollection {
	if (
		!point ||
		!Number.isFinite(point.lon) ||
		!Number.isFinite(point.lat) ||
		Math.abs(point.lat) > 90 ||
		Math.abs(point.lon) > 180
	)
		return emptyCollection;
	return {
		type: "FeatureCollection",
		features: [
			{
				type: "Feature",
				properties: { role: "jump" },
				geometry: { type: "Point", coordinates: [point.lon, point.lat] },
			},
		],
	};
}

/** Circle layer over one source; the SDK keeps its layer type private. */
function circleLayer(
	id: string,
	radius: number,
	opacity: number,
	width: number,
): LayerSpec {
	// SAFETY: a circle layer literal with the documented paint keys, which is what
	// the SDK accepts; its own layer spec type is not exported.
	return {
		id,
		type: "circle",
		source: jumpPinSourceId,
		paint: {
			"circle-color": pinColor,
			"circle-opacity": opacity,
			"circle-radius": radius,
			"circle-stroke-color": "#ffffff",
			"circle-stroke-width": width,
		},
	} as unknown as LayerSpec;
}

/**
 * Points the map at the pin, or empties it. A map that is loading, disposed or
 * already carrying the layers is left alone rather than throwing out of a paste.
 */
export function drawJumpPin(
	map: WemapMap | null,
	point: Coordinates | null,
): void {
	if (!map) return;
	const collection = jumpPinCollection(point);
	try {
		const existing = map.getSource(jumpPinSourceId) as
			| { setData?: (data: GeoJSON.FeatureCollection) => void }
			| undefined;
		if (!point && !existing) return;
		if (existing) {
			existing.setData?.(collection);
			return;
		}
		// SAFETY: the documented GeoJSON source spec; only the SDK's type is private.
		map.addSource(jumpPinSourceId, {
			type: "geojson",
			data: collection,
		} as unknown as SourceSpec);
		if (!map.getLayer(haloLayerId))
			map.addLayer(circleLayer(haloLayerId, 14, 0.2, 2));
		if (!map.getLayer(dotLayerId))
			map.addLayer(circleLayer(dotLayerId, 5, 1, 2));
	} catch {
		return;
	}
}

export function clearJumpPin(map: WemapMap | null): void {
	drawJumpPin(map, null);
}

/** Structural marker shape shared by MapLibre GL and WeMap GL JS. */
export type JumpPinMarker = {
	setLngLat(lngLat: [number, number]): JumpPinMarker;
	addTo(map: WemapMap): JumpPinMarker;
	getLngLat(): { lng: number; lat: number };
	on(event: "drag" | "dragend", listener: () => void): JumpPinMarker;
	off?(event: "drag" | "dragend", listener: () => void): JumpPinMarker;
	remove(): void;
};

/** Structural SDK slice exposing the `Marker` constructor (MapLibre or WeMap). */
export type JumpPinMarkerSdk = {
	Marker: new (options?: {
		draggable?: boolean;
		color?: string;
		element?: HTMLElement;
	}) => JumpPinMarker;
};

export type DraggableJumpPinHandle = {
	marker: JumpPinMarker;
	setPoint: (next: Coordinates) => void;
	remove: () => void;
};

function isValidCoordinates(point: Coordinates | null): point is Coordinates {
	return Boolean(
		point &&
			Number.isFinite(point.lon) &&
			Number.isFinite(point.lat) &&
			Math.abs(point.lat) <= 90 &&
			Math.abs(point.lon) <= 180,
	);
}

function cleanLngLat(raw: {
	lng: number;
	lat: number;
}): [number, number] | null {
	if (
		!Number.isFinite(raw.lng) ||
		!Number.isFinite(raw.lat) ||
		Math.abs(raw.lat) > 90 ||
		Math.abs(raw.lng) > 180
	)
		return null;
	return [Number(raw.lng.toFixed(7)) || 0, Number(raw.lat.toFixed(7)) || 0];
}

/**
 * Drops a draggable marker for the pasted coordinate on a MapLibre or WeMap
 * canvas, syncing the jump-pin halo and emitting `[lng, lat]` updates on drag
 * end (and optionally during live drag). Returns null when the SDK, map or
 * point is unusable.
 */
export function createDraggableJumpPin(
	sdk: JumpPinMarkerSdk | null,
	map: WemapMap | null,
	point: Coordinates | null,
	onDragEnd: (coords: [number, number]) => void,
	onDrag?: (coords: [number, number]) => void,
): DraggableJumpPinHandle | null {
	if (!sdk?.Marker || !map || !isValidCoordinates(point)) return null;
	try {
		const marker = new sdk.Marker({ draggable: true, color: pinColor })
			.setLngLat([point.lon, point.lat])
			.addTo(map);
		drawJumpPin(map, point);

		const handleDrag = () => {
			try {
				const coords = cleanLngLat(marker.getLngLat());
				if (!coords) return;
				drawJumpPin(map, { lon: coords[0], lat: coords[1] });
				onDrag?.(coords);
			} catch {
				return;
			}
		};

		const handleDragEnd = () => {
			try {
				const coords = cleanLngLat(marker.getLngLat());
				if (!coords) return;
				drawJumpPin(map, { lon: coords[0], lat: coords[1] });
				onDragEnd(coords);
			} catch {
				return;
			}
		};

		marker.on("drag", handleDrag);
		marker.on("dragend", handleDragEnd);

		return {
			marker,
			setPoint: (next: Coordinates) => {
				if (!isValidCoordinates(next)) return;
				try {
					marker.setLngLat([next.lon, next.lat]);
					drawJumpPin(map, next);
				} catch {
					return;
				}
			},
			remove: () => {
				try {
					marker.off?.("drag", handleDrag);
					marker.off?.("dragend", handleDragEnd);
					marker.remove();
				} catch {
					return;
				}
			},
		};
	} catch {
		return null;
	}
}
