/**
 * Huế — bringing a radius analysis into view (HUE-15 follow-up, spec §3.1).
 *
 * Pure geometry plus the two viewport rules a fit needs: the whole circle has to
 * be on screen, and the phone sheet pinned over the map bottom must not hide it.
 * The DOM reads stay in `focusRadius`; every rule below is computed from values.
 */

import { collapsedSheetHeight } from "./hue-detail-panel";
import { surveyOverlays } from "./map-tools";
import type { Data } from "./model";
import type { Coordinates } from "./points";
import { pointInPolygon } from "./survey";
import { wemapBounds, wemapFitOptions, type WemapMap } from "./wemap-map";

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

export type FocusInsets = {
	padding: number;
	offset: [number, number];
};

/**
 * A phone sheet covers the map with `position: fixed`, so a fit has to aim at
 * the part still visible. The renderer applies the same rule for a selection;
 * this is the radius-own version of it, measured on the live canvas.
 */
export function focusInsets(
	canvas: { height: number; bottom: number },
	sheet: { top: number } | null,
	padding = focusPadding,
): FocusInsets {
	const covered = sheet
		? Math.max(
				0,
				Math.min(
					canvas.height - collapsedSheetHeight,
					canvas.bottom - sheet.top,
				),
			)
		: 0;
	return { padding, offset: [0, covered ? -covered / 2 : 0] };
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
	let insets: FocusInsets;
	try {
		const canvas = map.getCanvas();
		const sheet = canvas
			.closest(".hue-stage")
			?.querySelector('.hue-detail[data-filled="true"]');
		const pinned =
			sheet instanceof HTMLElement &&
			getComputedStyle(sheet).position === "fixed";
		// A phone sheet hides the bottom of the map: bring the map to the top of the
		// viewport first, so the fit aims at the part that is really visible.
		if (pinned)
			canvas
				.closest(".hue-map")
				?.scrollIntoView({ block: "start", behavior: "instant" });
		insets = focusInsets(
			canvas.getBoundingClientRect(),
			pinned && sheet ? sheet.getBoundingClientRect() : null,
		);
	} catch {
		return false;
	}
	const fit = wemapFitOptions(bounds, insets.padding);
	try {
		map.fitBounds(
			fit.bounds as never,
			{
				padding: insets.padding,
				offset: insets.offset,
				maxZoom: 16,
				duration: 0,
			} as never,
		);
		return true;
	} catch {
		return false;
	}
}
