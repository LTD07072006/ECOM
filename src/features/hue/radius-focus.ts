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
	wemapBounds,
	wemapFitVisible,
	wemapFraming,
	wemapVisibleFloor,
	type WemapInsets,
	type WemapMap,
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
	return wemapFitVisible(map, bounds, framing, {
		padding: focusPadding,
		maxZoom: 16,
	});
}

/**
 * Add the floating study toolbar to the top inset when it covers the canvas.
 * A toolbar in normal flow sits above the canvas and needs no inset.
 */
export function studyToolbarInsets(
	frame: { x: number; y: number; width: number; height: number },
	insets: WemapInsets,
	toolbarBottom: number | null,
): WemapInsets {
	if (toolbarBottom === null || !Number.isFinite(toolbarBottom)) return insets;
	const covered = toolbarBottom - frame.y;
	if (covered <= 0) return insets;
	const ceiling = Math.max(
		0,
		frame.height - insets.bottom - wemapVisibleFloor,
	);
	return { ...insets, top: Math.max(insets.top, Math.min(covered, ceiling)) };
}

function studyToolbarBottom(map: WemapMap): number | null {
	try {
		const tools = map
			.getCanvas()
			.closest(".study-map")
			?.querySelector<HTMLElement>(".hue-tools");
		return tools ? tools.getBoundingClientRect().bottom : null;
	} catch {
		return null;
	}
}

/**
 * Frame both radius circles in the visible canvas, leaving room for the study
 * toolbar that floats over the top of the Customers map.
 */
export function focusStudyRadius(
	map: WemapMap | null,
	centers: readonly Coordinates[],
	radiusKm: number,
): boolean {
	if (!map) return false;
	const bounds = radiusBounds(centers, radiusKm);
	if (!bounds) return false;
	const framing = wemapFraming(map);
	if (!framing) return false;
	return wemapFitVisible(
		map,
		bounds,
		{
			frame: framing.frame,
			insets: studyToolbarInsets(
				framing.frame,
				framing.insets,
				studyToolbarBottom(map),
			),
		},
		{ padding: focusPadding, maxZoom: 16 },
	);
}
