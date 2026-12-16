/**
 * HUE §4.2 — the tour's contract with the workspace, as pure functions.
 *
 * `hue-story-tour.ts` names a frame's intent by public feature id; this module
 * turns that into the two things the page can actually paint: the three café
 * centres frame 4 circles, and the frame 3 line between the bridge and the
 * gate. Both are resolved from the layers the page has loaded, so a missing
 * point yields nothing instead of a guessed coordinate.
 *
 * The line is the straight-line estimate, drawn dashed and labelled as such:
 * this slice never calls the routing endpoint, so a frame can show the two
 * places it talks about but can never pretend to have a street route.
 */

import type { HueMapMode } from "./hue-basemap";
import { findSelection } from "./itinerary";
import type { Data, Selection } from "./model";
import { type Coordinates, coordinatesOf } from "./points";
import { storyTourCafeIds, type StoryStopState } from "./hue-story-tour";
import { type HueRouteLine, hueEstimateLine } from "./hue-route-overlay";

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
