/**
 * HUE §4.2 — the tour's contract with the workspace, as pure functions.
 *
 * `hue-story-tour.ts` names a frame's intent by public feature id; this module
 * turns that into the two things the page can actually paint: the three café
 * centres frame 4 circles, and the frame 3 line between the bridge and the
 * gate. Both are resolved from the layers the page has loaded, so a missing
 * point yields nothing instead of a guessed coordinate.
 *
 * The line is the straight-line estimate, drawn dashed and labelled as such,
 * unless the visitor themselves starts the tour: only then may frame 3 ask the
 * server for the one published pair (Cầu Trường Tiền → Ngọ Môn), by record id
 * and a published origin preset, never with a coordinate this page made up.
 */

import type { HueMapMode } from "./hue-basemap";
import {
	type HueRouteLine,
	hueEstimateLine,
	hueRouteLineOf,
} from "./hue-route-overlay";
import type { HueRouteBody, HueRouteClientResult } from "./hue-routing";
import {
	type StoryStopState,
	storyTourCafeIds,
	storyTourFeatureIds,
} from "./hue-story-tour";
import { findSelection } from "./itinerary";
import type { Data, Selection } from "./model";
import { type Coordinates, coordinatesOf, pointProperties } from "./points";
import {
	type Sector,
	type SitePin,
	type SiteResult,
	scoreSites,
	siteWeights,
} from "./site-score";

function pointOf(data: Data, id: string): Coordinates | null {
	const selection = findSelection(data, id);
	return selection ? coordinatesOf(selection.feature) : null;
}

/**
 * The three café survey marks, in script order — or none at all. A partial set
 * is refused so the page never rings two of three and calls it the comparison.
 */
export function storyPresetCenters(data: Data): Coordinates[] {
	const centers: Coordinates[] = [];
	for (const id of storyTourCafeIds) {
		const point = pointOf(data, id);
		if (!point) return [];
		centers.push(point);
	}
	return centers;
}

/** The dashed bridge → gate estimate, or null when either end is unloaded. */
export function storyFrameRoute(
	data: Data,
	route: { from: string; to: string } | null,
): HueRouteLine | null {
	if (!route) return null;
	const from = pointOf(data, route.from);
	const to = pointOf(data, route.to);
	if (!from || !to) return null;
	return hueEstimateLine([from.lon, from.lat], [to.lon, to.lat]);
}

/** The visitor's own view, restored when a frame does not replace it. */
export type StoryRestore = {
	centers: Coordinates[];
	radiusKm: number | null;
};

/** Everything one frame changes on the page, in one plain object. */
export type StoryView = {
	mapMode: HueMapMode;
	selection: Selection | null;
	route: HueRouteLine | null;
	centers: Coordinates[];
	radiusKm: number | null;
};

/**
 * A frame's state resolved against the loaded layers. The frame owns the mode,
 * the selection, the line and — only when it carries presets — the circles; any
 * other frame leaves the visitor's own circles and radius exactly as they were.
 */
export function applyStoryFrame(
	data: Data,
	state: StoryStopState,
	restore: StoryRestore,
): StoryView {
	const presets = state.presets ? storyPresetCenters(data) : [];
	return {
		mapMode: state.mapMode,
		selection: state.selectionId
			? findSelection(data, state.selectionId)
			: null,
		route: storyFrameRoute(data, state.route),
		centers: presets.length ? presets : restore.centers,
		radiusKm: presets.length
			? (state.radiusKm ?? restore.radiusKm)
			: restore.radiusKm,
	};
}

/* ------------------------------------------------- the frame-three route */

/**
 * The published origin preset frame 3 may start from. It is the Cầu Trường Tiền
 * entry in `sights-data.ts`, so the body carries a record id — the visitor's own
 * position never leaves the page for a guided tour.
 */
export const storyRouteOriginId = "truong-tien";

/**
 * The one request the tour may make, or null. Both ends must be the published
 * bridge → gate pair, and the body names records only: no coordinate, no
 * private origin, nothing the server would have to trust from this page.
 */
export function storyRouteBody(
	route: { from: string; to: string } | null,
): HueRouteBody | null {
	if (!route) return null;
	if (route.from !== storyTourFeatureIds.bridge) return null;
	if (route.to !== storyTourFeatureIds.gate) return null;
	return {
		destinationId: storyTourFeatureIds.gate,
		originId: storyRouteOriginId,
	};
}

/** The slice of the route client a frame needs; the real one fits as is. */
export type StoryRouteClient = {
	run(body: HueRouteBody): Promise<HueRouteClientResult>;
	clear(): void;
};

export type StoryRouteResult =
	| { status: "live"; line: HueRouteLine }
	| { status: "estimate"; line: HueRouteLine }
	/** Nothing to draw: the frame has no line, or an end is not loaded. */
	| { status: "none" }
	/** Superseded by a newer frame before the answer arrived. */
	| { status: "aborted" };

/**
 * Asks the provider once for the frame's published pair. A live answer becomes
 * the solid line; an unavailable or refused one becomes the dashed estimate the
 * frame already drew, so the page never upgrades a guess to a street route. The
 * client aborts its own previous request, so a late answer cannot land.
 */
export async function resolveStoryRoute(
	data: Data,
	route: { from: string; to: string } | null,
	client: StoryRouteClient,
): Promise<StoryRouteResult> {
	const estimate = storyFrameRoute(data, route);
	const body = storyRouteBody(route);
	if (!estimate || !body) return { status: "none" };
	const result = await client.run(body);
	if (result.status === "aborted") return { status: "aborted" };
	if (result.status === "ready")
		return { status: "live", line: hueRouteLineOf(result.route) };
	return { status: "estimate", line: estimate };
}

/* --------------------------------------------------- the coffee-frame inset */

/** The comparison panel's preset button defaults: the food sector, 1 km. */
export const storyCoffeeSector: Sector = "food";
export const storyCoffeeRadiusKm = 1;

/**
 * The three café presets scored exactly as the comparison panel scores them, so
 * the tour's radar and the panel's table can never drift apart. A partial set is
 * refused: two of three is not the comparison. Read-only — no pin is written.
 */
export function storyPresetResults(data: Data): SiteResult[] {
	const pins: SitePin[] = [];
	for (const id of storyTourCafeIds) {
		const selection = findSelection(data, id);
		const point = selection ? coordinatesOf(selection.feature) : null;
		if (!selection || !point) return [];
		const properties = pointProperties(selection.feature);
		pins.push({
			lon: point.lon,
			lat: point.lat,
			name: properties.name || properties.id || id,
		});
	}
	return scoreSites(
		data,
		pins,
		storyCoffeeSector,
		storyCoffeeRadiusKm,
		siteWeights[storyCoffeeSector],
	);
}

/* ----------------------------------------------------------- the camera */

/** A camera the tour can put back verbatim, tilt included. */
export type StoryCameraView = {
	center: [number, number];
	zoom: number;
	pitch: number;
	bearing: number;
};

type StoryCameraReader = {
	getCenter(): { lng: number; lat: number };
	getZoom(): number;
	getPitch(): number;
	getBearing(): number;
};

type StoryCameraWriter = StoryCameraReader & {
	jumpTo(view: StoryCameraView): void;
};

/**
 * The visitor's camera before the tour, or null when the map is not drawn or
 * answers with something that is not a position. Saving nothing is deliberate:
 * a half-read camera would be restored as a broken view.
 */
export function storyCameraOf(
	map: StoryCameraReader | null,
): StoryCameraView | null {
	if (!map) return null;
	try {
		const { lng, lat } = map.getCenter();
		const zoom = map.getZoom();
		const pitch = map.getPitch();
		const bearing = map.getBearing();
		const values = [lng, lat, zoom, pitch, bearing];
		if (!values.every((value) => Number.isFinite(value))) return null;
		return { center: [lng, lat], zoom, pitch, bearing };
	} catch {
		return null;
	}
}

/**
 * Puts a saved camera back in one step. The tour's own flight may still be in
 * the way, so the caller stops it first; this only writes the view.
 */
export function restoreStoryCamera(
	map: StoryCameraWriter | null,
	view: StoryCameraView | null,
): boolean {
	if (!map || !view) return false;
	try {
		map.jumpTo(view);
		return true;
	} catch {
		return false;
	}
}
