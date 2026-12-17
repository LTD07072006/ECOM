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
