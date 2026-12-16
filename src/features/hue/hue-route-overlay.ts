/**
 * The directions line on the live WeMap instance — the only thing this module
 * touches. It draws exactly the geometry it is handed: a live provider route as
 * the solid blue pair, a straight-line estimate as the dashed grey pair, so a
 * guess can never look like a street route. No request is made here and no
 * coordinate is stored outside the caller's state.
 *
 * The overlay lives in its own source and three layers, all removed on
 * teardown, so closing the panel or leaving the page cannot leave a line behind
 * on a canvas that no longer belongs to this feature.
 */

import {
	type HueRoute,
	hueRouteLineStyle,
	hueRouteStraightLine,
	type HueRouteCoordinates,
} from "./hue-routing";
import type { WemapMap } from "./wemap-map";

/** What the map needs: how honest the line is, and where it runs. */
export type HueRouteLine = {
	mode: "live" | "estimate";
	geometry: GeoJSON.LineString;
};

export const hueRouteSourceId = "hue-directions";
const prefix = "hue-directions";
const emptyCollection: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};

/** A route the provider returned, drawn as the solid blue pair. */
export function hueRouteLineOf(route: HueRoute): HueRouteLine {
	return {
		mode: route.estimate ? "estimate" : "live",
		geometry: route.geometry,
	};
}

/** The dashed estimate between two published points, never a street line. */
export function hueEstimateLine(
	from: HueRouteCoordinates,
	to: HueRouteCoordinates,
): HueRouteLine {
	return { mode: "estimate", geometry: hueRouteStraightLine(from, to) };
}

/**
 * One feature, or none. The `mode` property is what the layers filter on, so a
 * single collection can never paint a live line with the dashed style.
 */
export function hueRouteOverlay(
	line: HueRouteLine | null,
): GeoJSON.FeatureCollection {
	if (!line || line.geometry.coordinates.length < 2) return emptyCollection;
	return {
		type: "FeatureCollection",
		features: [
			{
				type: "Feature",
				properties: { mode: line.mode },
				geometry: line.geometry,
			},
		],
	};
}

type LayerSpec = Parameters<WemapMap["addLayer"]>[0];
type SourceSpec = Parameters<WemapMap["addSource"]>[1];

function lineLayer(
	id: string,
	source: string,
	mode: HueRouteLine["mode"],
	solid: boolean,
): LayerSpec {
	const style = hueRouteLineStyle[mode];
	const paint: Record<string, unknown> = {
		"line-color": solid ? style.outline : style.color,
		"line-width": solid ? style.outlineWidth : style.width,
	};
	if (style.dashArray) paint["line-dasharray"] = style.dashArray;
	// SAFETY: a line layer literal with the documented paint keys, which is what
	// the SDK accepts; its own layer type is not exported.
	return {
		id,
		type: "line",
		source,
		filter: ["==", ["get", "mode"], mode],
		layout: { "line-join": "round", "line-cap": "round" },
		paint,
	} as unknown as LayerSpec;
}

/** Layers this module owns, in draw order: casing under the line it outlines. */
function layerIds(): string[] {
	return [`${prefix}-casing`, `${prefix}-live`, `${prefix}-estimate`];
}

function ensureLayers(map: WemapMap, source: string): void {
	if (!map.getLayer(`${prefix}-casing`))
		map.addLayer(lineLayer(`${prefix}-casing`, source, "live", true) as never);
	if (!map.getLayer(`${prefix}-live`))
		map.addLayer(lineLayer(`${prefix}-live`, source, "live", false) as never);
	if (!map.getLayer(`${prefix}-estimate`))
		map.addLayer(
			lineLayer(`${prefix}-estimate`, source, "estimate", false) as never,
		);
}

/** Draws one line, or clears it when given null. A disposed map is ignored. */
export function drawHueRoute(
	map: WemapMap | null,
	line: HueRouteLine | null,
): void {
	if (!map) return;
	const collection = hueRouteOverlay(line);
	try {
		const existing = map.getSource(hueRouteSourceId) as
			| { setData?: (data: GeoJSON.FeatureCollection) => void }
			| undefined;
		if (existing) {
			existing.setData?.(collection);
			return;
		}
		// SAFETY: a GeoJSON source is exactly what the SDK's addSource takes; only
		// the SDK's matching type is private.
		map.addSource(hueRouteSourceId, {
			type: "geojson",
			data: collection,
		} as unknown as SourceSpec);
		ensureLayers(map, hueRouteSourceId);
	} catch {
		return;
	}
}

/** Clears the line but keeps the source, so drawing again stays instant. */
export function clearHueRoute(map: WemapMap | null): void {
	drawHueRoute(map, null);
}

/** Teardown: removes this module's layers and source from the instance. */
export function removeHueRoute(map: WemapMap | null): void {
	if (!map) return;
	try {
		for (const id of layerIds()) if (map.getLayer(id)) map.removeLayer(id);
		if (map.getSource(hueRouteSourceId)) map.removeSource(hueRouteSourceId);
	} catch {
		return;
	}
}
