/**
 * HUE §4.2 — the "Tour Huế 30s" script as pure data: which four frames the
 * camera visits, in order, and what the page should look like on each.
 *
 * Every target is derived from the layers the page has already loaded: the city
 * outline (`city.geojson`, falling back to the ward union), and the three
 * published OSM points the rest of the atlas already uses — Cầu Trường Tiền
 * `way/1431129413`, Ngọ Môn `way/172657562` and the three café survey presets
 * from `itinerary.ts`. A frame whose point the loaded layers do not carry is
 * dropped and reported, never filled with a guessed coordinate, so the tour
 * cannot show a place the data does not have.
 *
 * This module is the whole contract with the parent page. The component in
 * `HueStoryTour.tsx` only flies the camera; the parent applies each frame:
 *
 * ```tsx
 * const plan = useMemo(() => hueStoryTourPlan(data), [data]);
 * // Store the pre-tour view first, then:
 * <HueStoryTour
 *   data={data}
 *   map={map}
 *   locale={locale}
 *   onStop={(index) => {
 *     const frame = plan.stops[index]?.state;
 *     if (!frame) return;
 *     setMapMode(frame.mapMode);            // light | dark | 3d | minimal
 *     setSelection(resolveSelection(frame.selectionId)); // null clears
 *     frame.route ? requestRoute(frame.route.from, frame.route.to) : clearRoute();
 *     frame.presets
 *       ? applyPresetPins(storyTourCafeIds, frame.radiusKm)
 *       : clearPresetPins();
 *   }}
 *   // Optional: restore the stored view before the visitor navigates away.
 *   onExit={() => restorePreTourView()}
 * />
 * ```
 *
 * The parent keeps ownership of mode, route, presets, selection, the share URL
 * and the fieldwork pins; the tour never reads, merges or rewrites point layers
 * — it only hands over an index and flies a camera.
 */

import type { Locale } from "../../lib/i18n/locale";
import { type HueMapMode, hueModeCamera } from "./hue-basemap";
import type { Data } from "./model";
import { type Coordinates, coordinatesOf } from "./points";
import { featureProperties } from "./workspace-data";
import { wemapCityBounds, wemapFitOptions } from "./wemap-map";

/** One 30 s pass over four frames: 7.5 s of dwell per frame. */
export const storyTourDurationMs = 30_000;
export const storyTourStepMs = 7_500;

export const storyTourStopIds = [
	"city",
	"river",
	"heritage",
	"coffee",
] as const;
export type StoryStopId = (typeof storyTourStopIds)[number];

/**
 * Public OSM objects the script is anchored to, exactly as the POI layer names
 * them. The bridge is a `way` in OSM but a point in the published snapshot.
 */
export const storyTourFeatureIds = {
	bridge: "way/1431129413",
	gate: "way/172657562",
} as const;

/**
 * The three café survey marks, in the order `itinerary.ts` publishes them:
 * Mọt (Thuận Hóa), Highlands Coffee (An Cựu), Mr. Rado (Vỹ Dạ). Frame 4 asks the
 * parent for the same preset pins the comparison panel uses.
 */
export const storyTourCafeIds = [
	"node/9852477504",
	"node/13408519702",
	"node/6328612948",
] as const;

export const storyTourTitles: Record<StoryStopId, Record<Locale, string>> = {
	city: {
		vi: "Toàn cảnh 40 phường/xã (3D)",
		en: "All 40 wards (3D)",
	},
	river: {
		vi: "Hai bờ sông Hương · Cầu Trường Tiền",
		en: "Both banks of the Hương · Trường Tiền bridge",
	},
	heritage: {
		vi: "Di sản tiêu biểu · Ngọ Môn",
		en: "Heritage · Ngọ Môn gate",
	},
	coffee: {
		vi: "Bài toán mở quán cà phê",
		en: "Opening a café",
	},
};

/** A camera move, in the shape the SDK's `flyTo`/`fitBounds` take. */
export type StoryCamera =
	| {
			kind: "bounds";
			/** `fitBounds` corners: south-west, then north-east. */
			bounds: [[number, number], [number, number]];
			padding: number;
			maxZoom: number;
			/** Carried with the fit: a bounds fit alone lands flat. */
			pitch: number;
			bearing: number;
	  }
	| {
			kind: "center";
			center: [number, number];
			zoom: number;
			pitch: number;
			bearing: number;
	  };

/** What the parent applies to the map, the route, the presets and the selection. */
export type StoryStopState = {
	mapMode: HueMapMode;
	/** Public feature id to select, or null to clear the selection. */
	selectionId: string | null;
	/** Route to draw, both ends as public feature ids, or null to clear it. */
	route: { from: string; to: string } | null;
	/** True when the parent should apply the three café presets. */
	presets: boolean;
	/** Survey radius in km that goes with the presets, or null. */
	radiusKm: number | null;
};

export type StoryStop = {
	id: StoryStopId;
	title: Record<Locale, string>;
	camera: StoryCamera;
	state: StoryStopState;
};

export type StoryTourPlan = {
	/** Frames the loaded layers support, in script order. */
	stops: StoryStop[];
	/** Frames dropped for want of data, in script order. */
	missing: StoryStopId[];
	/** True only when all four frames have their targets. */
	complete: boolean;
};

function poiPoints(data: Data): Map<string, Coordinates> {
	const points = new Map<string, Coordinates>();
	for (const feature of data.pois?.features ?? []) {
		const id = featureProperties(feature).id;
		if (!id || points.has(id)) continue;
		const coordinates = coordinatesOf(feature);
		if (coordinates) points.set(id, coordinates);
	}
	return points;
}

/** BBox for a set of points, in the corner order `fitBounds` wants. */
function boundsOf(
	points: readonly Coordinates[],
): [[number, number], [number, number]] | null {
	if (!points.length) return null;
	let west = points[0].lon;
	let east = west;
	let south = points[0].lat;
	let north = south;
	for (const { lon, lat } of points) {
		west = Math.min(west, lon);
		east = Math.max(east, lon);
		south = Math.min(south, lat);
		north = Math.max(north, lat);
	}
	return [
		[west, south],
		[east, north],
	];
}

const baseState: StoryStopState = {
	mapMode: "light",
	selectionId: null,
	route: null,
	presets: false,
	radiusKm: null,
};

/**
 * The four-frame script against one set of loaded layers. Deterministic and
 * read-only: planning twice returns the same plan and leaves `data` untouched.
 */
export function hueStoryTourPlan(data: Data): StoryTourPlan {
	const points = poiPoints(data);
	const cityBounds = wemapCityBounds(data);
	const bridge = points.get(storyTourFeatureIds.bridge) ?? null;
	const gate = points.get(storyTourFeatureIds.gate) ?? null;
	const cafePoints: Coordinates[] = [];
	for (const id of storyTourCafeIds) {
		const coordinates = points.get(id);
		if (coordinates) cafePoints.push(coordinates);
	}
	const cafeBounds =
		cafePoints.length === storyTourCafeIds.length ? boundsOf(cafePoints) : null;

	const stops: StoryStop[] = [];
	const missing: StoryStopId[] = [];

	const push = (
		id: StoryStopId,
		camera: StoryCamera,
		state: Partial<StoryStopState>,
	) => {
		stops.push({
			id,
			title: storyTourTitles[id],
			camera,
			state: { ...baseState, ...state },
		});
	};

	if (!cityBounds) {
		missing.push("city");
	} else {
		// Same framing helper the map's own reset uses, with a wider margin so the
		// extruded ward blocks are not clipped at the screen edge. The tilt rides
		// with the fit, so the 3D frame is actually seen in 3D.
		push(
			"city",
			{
				kind: "bounds",
				...wemapFitOptions(cityBounds, 24),
				...hueModeCamera("3d"),
			},
			{ mapMode: "3d" },
		);
	}

	if (!bridge) {
		missing.push("river");
	} else {
		push(
			"river",
			{
				kind: "center",
				center: [bridge.lon, bridge.lat],
				zoom: 14,
				...hueModeCamera("dark"),
			},
			{ mapMode: "dark" },
		);
	}

	if (!gate) {
		missing.push("heritage");
	} else {
		push(
			"heritage",
			{
				kind: "center",
				center: [gate.lon, gate.lat],
				zoom: 15.5,
				...hueModeCamera("3d"),
			},
			{
				mapMode: "3d",
				selectionId: storyTourFeatureIds.gate,
				route: {
					from: storyTourFeatureIds.bridge,
					to: storyTourFeatureIds.gate,
				},
			},
		);
	}

	if (!cafeBounds) {
		missing.push("coffee");
	} else {
		push(
			"coffee",
			{
				kind: "bounds",
				bounds: cafeBounds,
				padding: 48,
				maxZoom: 14.5,
				...hueModeCamera("light"),
			},
			{ mapMode: "light", presets: true, radiusKm: 1 },
		);
	}

	return { stops, missing, complete: missing.length === 0 };
}

/* -------------------------------------------------------------- playback */

export type StoryTourStatus = "idle" | "playing" | "paused" | "finished";

export type StoryTourState = { status: StoryTourStatus; index: number };

export const storyTourInitial: StoryTourState = { status: "idle", index: 0 };

export type StoryTourAction = {
	type: "start" | "resume" | "pause" | "next" | "back" | "tick" | "stop";
};

const clampIndex = (index: number, last: number) =>
	Math.min(last, Math.max(0, Math.trunc(index)));

/**
 * Playback for a fixed script. The component owns the timer and dispatches
 * `tick`; everything here is synchronous so pacing is unit testable.
 *
 * `start`/`resume` replay from the first frame after a finished tour, from the
 * current frame after a pause, and are idempotent while playing. `next`/`back`
 * never start a tour from idle, clamp at the ends, and keep the play status
 * (from `finished`, `back` returns to paused browsing).
 */
export function storyTourReducer(
	state: StoryTourState,
	action: StoryTourAction,
	stopCount: number,
): StoryTourState {
	const count = Math.max(0, Math.trunc(stopCount));
	if (count < 1) return storyTourInitial;
	const last = count - 1;
	const index = clampIndex(state.index, last);
	const at = (status: StoryTourStatus, next: number): StoryTourState => ({
		status,
		index: next,
	});

	switch (action.type) {
		case "stop":
			return storyTourInitial;
		case "start":
		case "resume":
			return at(
				"playing",
				state.status === "idle" || state.status === "finished" ? 0 : index,
			);
		case "pause":
			return state.status === "playing" ? at("paused", index) : state;
		case "next":
			if (state.status === "idle") return state;
			return index >= last ? at("finished", last) : at(state.status, index + 1);
		case "back":
			if (state.status === "idle" || index <= 0) return state;
			return at(
				state.status === "finished" ? "paused" : state.status,
				index - 1,
			);
		case "tick":
			if (state.status !== "playing") return state;
			return index >= last ? at("finished", last) : at("playing", index + 1);
		default:
			return state;
	}
}

/** How far through the script a frame is, 0–1; the panel paints it as a bar. */
export function storyTourProgress(index: number, stopCount: number): number {
	if (!(stopCount > 0)) return 0;
	return clampIndex(Math.trunc(index) + 1, Math.trunc(stopCount)) / stopCount;
}

/**
 * Whether a basemap mode the page is showing means the reader took over. The
 * tour sets the mode itself frame by frame, so its own commit — the mode it last
 * asked for — is never a take-over, and neither is the mode the page held before
 * the tour started. Any other transition stops the tour.
 */
export function storyModeTakenOver({
	mode,
	previous,
	intent,
}: {
	/** The mode the page is showing now. */
	mode: HueMapMode;
	/** The mode the page showed on the previous render, if any. */
	previous: HueMapMode | undefined;
	/** The mode this tour last asked the page for, or null. */
	intent: HueMapMode | null;
}): boolean {
	if (previous === undefined || previous === mode) return false;
	return mode !== intent;
}
