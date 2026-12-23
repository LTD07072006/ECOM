/**
 * Huế — bringing a radius analysis into view (HUE-15 follow-up, spec §3.1).
 *
 * Pure geometry plus the one viewport rule a fit needs: the whole circle has to be
 * on the visible part of the canvas. The measurement lives in `wemapFraming` and
 * the move in `wemapFitVisible`, so a phone sheet, the sticky header and the
 * desktop place card are compensated exactly as the selection fit compensates
 * them — and the renderer's own selection fit can never shift the map twice.
 */

import { surveyOverlays } from "./map-tools";
import type { Data } from "./model";
import type { Coordinates } from "./points";
import { pointInPolygon } from "./survey";
import {
	type WemapFrame,
	type WemapInsets,
	type WemapMap,
	wemapBounds,
	wemapFitVisible,
	wemapFrameInsets,
	wemapFraming,
} from "./wemap-map";

/** Room a fitted circle keeps from the canvas edge, in canvas pixels. */
export const focusPadding = 48;

type Ring = Coordinates[];

function toRing(raw: GeoJSON.Position[]): Ring {
	return raw.map(([lon, lat]) => ({ lon, lat }));
}

/** Every polygon of a geometry as `[outer, ...holes]`; other shapes have none. */
function polygonsOf(geometry: GeoJSON.Geometry | null | undefined): Ring[][] {
	if (!geometry) return [];
	const family =
		geometry.type === "Polygon"
			? [geometry.coordinates]
			: geometry.type === "MultiPolygon"
				? geometry.coordinates
				: [];
	return family.map((rings) => rings.map(toRing));
}

/**
 * WGS84 box around the circles, which is what a fit needs to include them all.
 * Typed from `wemapBounds`; the project does not declare the geojson types.
 */
export function radiusBounds(
	centers: readonly Coordinates[],
	radiusKm: number,
): ReturnType<typeof wemapBounds> {
	return wemapBounds(surveyOverlays({ centers, radiusKm }));
}

/** The ward whose boundary holds the point, by code and then by id. */
function wardAt(data: Data, point: Coordinates): string {
	for (const feature of data.wards?.features ?? []) {
		for (const [outer, ...holes] of polygonsOf(feature.geometry)) {
			if (!outer || !pointInPolygon(point, outer, holes)) continue;
			const code = feature.properties?.code ?? feature.properties?.id;
			return typeof code === "string" ? code : "";
		}
	}
	return "";
}

/**
 * Ward codes holding the analysis centres, once each. Highlighting the ward a
 * circle sits in is what tells a reader which boundary the figures describe.
 */
export function wardCodesAt(
	data: Data,
	centers: readonly Coordinates[],
): string[] {
	const codes: string[] = [];
	for (const center of centers) {
		const code = wardAt(data, center);
		if (code && !codes.includes(code)) codes.push(code);
	}
	return codes;
}

/**
 * Fit the circles into the visible canvas. Runs after the renderer has fitted its
 * own selection, so the circle — not the pin — decides the camera. Returns false
 * when the map is not ready or nothing is drawable.
 */
export function focusRadius(
	map: WemapMap | null,
	centers: readonly Coordinates[],
	radiusKm: number,
): boolean {
	if (!map) return false;
	const bounds = radiusBounds(centers, radiusKm);
	if (!bounds) return false;
	const framing = wemapFraming(map);
	if (!framing) return false;
	const tools = map
		.getCanvas()
		.closest?.(".hue-map")
		?.querySelector(".hue-tools")
		?.getBoundingClientRect();
	if (tools?.height)
		framing.insets = studyToolbarInsets(
			framing.frame,
			framing.insets,
			tools.bottom,
		);
	return wemapFitVisible(map, bounds, framing, {
		padding: focusPadding,
		maxZoom: 16,
	});
}

/** Both floating control strips can hide the circles on short desktops. */
export function studyToolbarInsets(
	frame: WemapFrame,
	insets: WemapInsets,
	toolbarBottom: number | null,
	modesTop?: number,
): WemapInsets {
	const { top, bottom } = wemapFrameInsets(frame, {
		headerBottom: Math.max(frame.y + insets.top, toolbarBottom ?? frame.y),
		sheetTop: Math.min(
			frame.y + frame.height - insets.bottom,
			modesTop ?? Infinity,
		),
	});
	return { ...insets, top, bottom };
}

export function focusStudyRadius(
	map: WemapMap,
	centers: readonly Coordinates[],
	radiusKm: number,
): boolean {
	const framing = wemapFraming(map);
	const bounds = radiusBounds(centers, radiusKm);
	if (!framing || !bounds) return false;
	const study = map.getCanvas().closest(".study-map");
	const tools = study?.querySelector(".hue-tools")?.getBoundingClientRect();
	const modes = study?.querySelector(".hue-map-modes")?.getBoundingClientRect();
	framing.insets = studyToolbarInsets(
		framing.frame,
		framing.insets,
		tools?.bottom ?? null,
		modes?.height ? modes.top : undefined,
	);
	return wemapFitVisible(map, bounds, framing, {
		padding: focusPadding,
		maxZoom: 16,
	});
}
