import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { type ComponentProps, createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	HueStoryTour,
	type HueStoryTourProps,
	StoryCoffeeInset,
} from "../../src/features/hue/HueStoryTour";
import {
	hueStoryTourPlan,
	storyModeTakenOver,
	storyTourCafeIds,
	storyTourDurationMs,
	storyTourFeatureIds,
	storyTourInitial,
	storyTourProgress,
	storyTourReducer,
	storyTourStepMs,
	storyTourStopIds,
	storyTourTitles,
} from "../../src/features/hue/hue-story-tour";
import {
	storyCoffeeRadiusKm,
	storyPresetResults,
} from "../../src/features/hue/hue-tour-frames";
import { presetIds } from "../../src/features/hue/itinerary";
import type { Data } from "../../src/features/hue/model";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/* --------------------------------------------------------------- fixtures */

function point(
	id: string,
	name: string,
	kind: string,
	lon: number,
	lat: number,
): GeoJSON.Feature {
	return {
		type: "Feature",
		properties: { id, name, kind, ward: "19753" },
		geometry: { type: "Point", coordinates: [lon, lat] },
	};
}

// The published points, copied from `public/hue/pois.geojson` so the fixture
// fails loudly if a coordinate is silently re-derived.
const bridge = point(
	"way/1431129413",
	"Cầu Trường Tiền",
	"bridge",
	107.5887855,
	16.4689507,
);
const gate = point(
	"way/172657562",
	"Ngọ Môn",
	"attraction",
	107.5790797,
	16.4676837,
);
const cafes = [
	point("node/9852477504", "Mọt", "cafe", 107.5983449, 16.4695754),
	point(
		"node/13408519702",
		"Highlands Coffee",
		"cafe",
		107.6041147,
		16.4607933,
	),
	point("node/6328612948", "Mr. Rado", "cafe", 107.6100545, 16.4682071),
];

const cityPolygon: GeoJSON.Feature = {
	type: "Feature",
	properties: {},
	geometry: {
		type: "Polygon",
		coordinates: [
			[
				[107.4, 16.2],
				[107.8, 16.2],
				[107.8, 16.7],
				[107.4, 16.7],
				[107.4, 16.2],
			],
		],
	},
};

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({
	type: "FeatureCollection",
	features,
});

const fullData = (): Data => ({
	city: collection([cityPolygon]),
	pois: collection([bridge, gate, ...cafes]),
});

const readPublished = (name: string): GeoJSON.FeatureCollection =>
	JSON.parse(
		readFileSync(`public/hue/${name}`, "utf8"),
	) as GeoJSON.FeatureCollection;

/* ------------------------------------------------------------------ plan */

describe("the four-frame stop plan", () => {
	test("keeps the script order from §4.2", () => {
		const plan = hueStoryTourPlan(fullData());
		expect(plan.stops.map((stop) => stop.id)).toEqual([
			"city",
			"river",
			"heritage",
			"coffee",
		]);
		expect(plan.missing).toEqual([]);
		expect(plan.complete).toBe(true);
	});

	test("frame 1 frames the whole city on 3D ward blocks", () => {
		const [city] = hueStoryTourPlan(fullData()).stops;
		expect(city.camera).toEqual({
			kind: "bounds",
			bounds: [
				[107.4, 16.2],
				[107.8, 16.7],
			],
			padding: 24,
			maxZoom: 15.5,
			// A bounds fit alone lands flat, so the tilt travels with the frame.
			pitch: 52,
			bearing: -18,
		});
		expect(city.state.mapMode).toBe("3d");
		expect(city.state.presets).toBe(false);
		expect(city.state.route).toBeNull();
	});

	test("the city frame falls back to the ward union when the outline is absent", () => {
		const plan = hueStoryTourPlan({
			wards: collection([cityPolygon]),
			pois: collection([bridge, gate, ...cafes]),
		});
		expect(plan.stops[0].camera).toEqual({
			kind: "bounds",
			bounds: [
				[107.4, 16.2],
				[107.8, 16.7],
			],
			padding: 24,
			maxZoom: 15.5,
			pitch: 52,
			bearing: -18,
		});
	});

	test("frame 2 centres on Cầu Trường Tiền over the dark basemap", () => {
		const [, river] = hueStoryTourPlan(fullData()).stops;
		expect(river.camera).toEqual({
			kind: "center",
			center: [107.5887855, 16.4689507],
			zoom: 14,
			pitch: 0,
			bearing: 0,
		});
		expect(river.state.mapMode).toBe("dark");
	});

	test("frame 3 selects Ngọ Môn and routes the bridge to the gate", () => {
		const [, , heritage] = hueStoryTourPlan(fullData()).stops;
		expect(heritage.camera).toEqual({
			kind: "center",
			center: [107.5790797, 16.4676837],
			zoom: 15.5,
			pitch: 52,
			bearing: -18,
		});
		expect(heritage.state.mapMode).toBe("3d");
		expect(heritage.state.selectionId).toBe(storyTourFeatureIds.gate);
		expect(heritage.state.route).toEqual({
			from: storyTourFeatureIds.bridge,
			to: storyTourFeatureIds.gate,
		});
	});

	test("frame 4 frames the three café presets with one survey radius", () => {
		const [, , , coffee] = hueStoryTourPlan(fullData()).stops;
		expect(coffee.state.presets).toBe(true);
		expect(coffee.state.radiusKm).toBe(1);
		expect(coffee.camera.kind).toBe("bounds");
		if (coffee.camera.kind !== "bounds") throw new Error("unreachable");
		// Frame 4 is the flat survey view, so the tilt is reset with the frame.
		expect([coffee.camera.pitch, coffee.camera.bearing]).toEqual([0, 0]);
		const [[west, south], [east, north]] = coffee.camera.bounds;
		for (const cafe of cafes) {
			const [lon, lat] =
				cafe.geometry.type === "Point"
					? (cafe.geometry.coordinates as [number, number])
					: [0, 0];
			expect(lon).toBeGreaterThanOrEqual(west);
			expect(lon).toBeLessThanOrEqual(east);
			expect(lat).toBeGreaterThanOrEqual(south);
			expect(lat).toBeLessThanOrEqual(north);
		}
	});

	test("the three café ids are the three published survey presets", () => {
		expect([...storyTourCafeIds] as string[]).toEqual(presetIds.slice(0, 3));
	});

	test("a stop whose point is missing is dropped and named, never invented", () => {
		const plan = hueStoryTourPlan({
			city: collection([cityPolygon]),
			pois: collection([gate, ...cafes]),
		});
		expect(plan.stops.map((stop) => stop.id)).toEqual([
			"city",
			"heritage",
			"coffee",
		]);
		expect(plan.missing).toEqual(["river"]);
		expect(plan.complete).toBe(false);
		for (const stop of plan.stops) {
			if (stop.camera.kind !== "center") continue;
			expect(Number.isFinite(stop.camera.center[0])).toBe(true);
			expect(Number.isFinite(stop.camera.center[1])).toBe(true);
		}
	});

	test("one absent café drops the whole coffee frame", () => {
		const plan = hueStoryTourPlan({
			city: collection([cityPolygon]),
			pois: collection([bridge, gate, cafes[0]]),
		});
		expect(plan.stops.map((stop) => stop.id)).toEqual([
			"city",
			"river",
			"heritage",
		]);
		expect(plan.missing).toEqual(["coffee"]);
	});

	test("an empty page plans nothing at all, so the button stays off", () => {
		const plan = hueStoryTourPlan({});
		expect(plan.stops).toEqual([]);
		expect(plan.missing).toEqual([...storyTourStopIds]);
		expect(plan.complete).toBe(false);
	});

	test("the published layers produce the full tour", () => {
		const plan = hueStoryTourPlan({
			city: readPublished("city.geojson"),
			pois: readPublished("pois.geojson"),
		});
		expect(plan.complete).toBe(true);
		const names = plan.stops.flatMap((stop) =>
			stop.camera.kind === "center" ? [stop.camera.center] : [],
		);
		// Cầu Trường Tiền and Ngọ Môn, in that order.
		expect(names[0][0]).toBeCloseTo(107.5887855, 6);
		expect(names[1][0]).toBeCloseTo(107.5790797, 6);
	});

	test("planning reads the layers and never rewrites them", () => {
		const surveyPin = point(
			"survey/2026-03-01-01",
			"Ghim khảo sát",
			"cafe",
			107.6,
			16.47,
		);
		const data = fullData();
		data.pois = collection([...(data.pois?.features ?? []), surveyPin]);
		const before = JSON.stringify(data);
		const plan = hueStoryTourPlan(data);
		expect(JSON.stringify(data)).toBe(before);
		const ids = plan.stops
			.map((stop) => stop.state.selectionId)
			.filter((id): id is string => typeof id === "string");
		expect(ids).not.toContain("survey/2026-03-01-01");
		expect(plan.complete).toBe(true);
	});
});

/* ---------------------------------------------------------------- pacing */

describe("30-second pacing", () => {
	test("four frames fill exactly 30 s", () => {
		expect(storyTourDurationMs).toBe(30_000);
		expect(storyTourStepMs * storyTourStopIds.length).toBe(storyTourDurationMs);
	});

	test("the bar reports the frame it is on", () => {
		expect(storyTourProgress(0, 4)).toBe(0.25);
		expect(storyTourProgress(3, 4)).toBe(1);
		expect(storyTourProgress(9, 4)).toBe(1);
		expect(storyTourProgress(-2, 4)).toBe(0);
		expect(storyTourProgress(0, 0)).toBe(0);
	});
});

/* --------------------------------------------------------------- reducer */

describe("giving the map back when the reader takes over", () => {
	test("the tour's own frame-to-frame mode is not a take-over", () => {
		expect(
			storyModeTakenOver({ mode: "dark", previous: "3d", intent: "dark" }),
		).toBe(false);
	});

	test("a mode nobody asked for stops the tour", () => {
		expect(
			storyModeTakenOver({ mode: "light", previous: "dark", intent: "dark" }),
		).toBe(true);
	});

	test("the first mode seen and a repeated one are never changes", () => {
		expect(
			storyModeTakenOver({ mode: "light", previous: undefined, intent: "3d" }),
		).toBe(false);
		expect(
			storyModeTakenOver({ mode: "dark", previous: "dark", intent: "3d" }),
		).toBe(false);
	});
});

describe("the tour state machine", () => {
	const step = (
		state = storyTourInitial,
		action: Parameters<typeof storyTourReducer>[1],
	) => storyTourReducer(state, action, 4);

	test("start plays the first frame", () => {
		expect(step(storyTourInitial, { type: "start" })).toEqual({
			status: "playing",
			index: 0,
		});
	});

	test("a tick advances one frame and the last tick finishes", () => {
		let state = step(storyTourInitial, { type: "start" });
		for (const index of [1, 2, 3]) {
			state = storyTourReducer(state, { type: "tick" }, 4);
			expect(state).toEqual({ status: "playing", index });
		}
		expect(storyTourReducer(state, { type: "tick" }, 4)).toEqual({
			status: "finished",
			index: 3,
		});
	});

	test("a paused tour does not advance on a tick", () => {
		const paused = storyTourReducer(
			{ status: "paused", index: 1 },
			{ type: "tick" },
			4,
		);
		expect(paused).toEqual({ status: "paused", index: 1 });
	});

	test("pause keeps the frame and resume continues it", () => {
		const paused = storyTourReducer(
			{ status: "playing", index: 2 },
			{ type: "pause" },
			4,
		);
		expect(paused).toEqual({ status: "paused", index: 2 });
		expect(step(paused, { type: "resume" })).toEqual({
			status: "playing",
			index: 2,
		});
	});

	test("next and back clamp, and never start a tour on their own", () => {
		expect(step(storyTourInitial, { type: "next" })).toEqual(storyTourInitial);
		expect(step(storyTourInitial, { type: "back" })).toEqual(storyTourInitial);
		expect(step({ status: "paused", index: 0 }, { type: "back" })).toEqual({
			status: "paused",
			index: 0,
		});
		expect(step({ status: "paused", index: 3 }, { type: "next" })).toEqual({
			status: "finished",
			index: 3,
		});
		expect(step({ status: "playing", index: 1 }, { type: "next" })).toEqual({
			status: "playing",
			index: 2,
		});
	});

	test("back from the end returns to browsing", () => {
		expect(step({ status: "finished", index: 3 }, { type: "back" })).toEqual({
			status: "paused",
			index: 2,
		});
	});

	test("a finished tour replays from the first frame", () => {
		expect(step({ status: "finished", index: 3 }, { type: "resume" })).toEqual({
			status: "playing",
			index: 0,
		});
		expect(step({ status: "finished", index: 3 }, { type: "start" })).toEqual({
			status: "playing",
			index: 0,
		});
	});

	test("stop returns to idle at the first frame", () => {
		expect(step({ status: "playing", index: 2 }, { type: "stop" })).toEqual(
			storyTourInitial,
		);
	});

	test("with no frames nothing can play", () => {
		expect(storyTourReducer(storyTourInitial, { type: "start" }, 0)).toEqual(
			storyTourInitial,
		);
		expect(
			storyTourReducer({ status: "playing", index: 0 }, { type: "tick" }, 0),
		).toEqual(storyTourInitial);
	});
});

describe("the coffee-frame radar inset", () => {
	const published: Data = {
		city: readPublished("city.geojson"),
		wards: readPublished("wards.geojson"),
		roads: readPublished("roads.geojson"),
		pois: readPublished("pois.geojson"),
		companies: readPublished("companies.geojson"),
	};

	test("scores the three presets at the comparison panel's own defaults", () => {
		// The panel's preset button sets sector "food" and a 1 km circle; the inset
		// reads the same defaults so the two figures can never disagree.
		expect(storyCoffeeRadiusKm).toBe(1);
		expect(storyPresetResults(published).map((result) => result.score)).toEqual(
			[64.21, 64.61, 63.95],
		);
	});

	test("draws one polygon per preset from the published layers", () => {
		const html = renderToStaticMarkup(
			createElement(
				LocaleProvider,
				{ locale: "vi" } as ComponentProps<typeof LocaleProvider>,
				createElement(StoryCoffeeInset, { data: published, locale: "vi" }),
			),
		);
		expect(html.match(/class="hue-chart-poly/g) ?? []).toHaveLength(3);
		expect(html).toContain("A · Mọt");
		expect(html).toContain("B · Highlands Coffee");
		expect(html).toContain("C · Mr. Rado");
		expect(html).toContain("hue-story-tour-inset");
	});

	test("no radar at all when a preset is not in the loaded layers", () => {
		const partial: Data = {
			...published,
			pois: collection(
				readPublished("pois.geojson").features.filter(
					(feature) => feature.properties?.id !== storyTourCafeIds[1],
				),
			),
		};
		expect(storyPresetResults(partial)).toEqual([]);
		expect(
			renderToStaticMarkup(
				createElement(StoryCoffeeInset, { data: partial, locale: "vi" }),
			),
		).toBe("");
	});
});

/* ---------------------------------------------------------------- markup */

const noop = () => undefined;

// React 19 types put `children` in the provider props, but the linter requires
// the third createElement argument. Widening once keeps both.
const Tour = HueStoryTour as unknown as (
	props: HueStoryTourProps,
) => ReactElement;

function render(
	locale: Locale,
	props: Partial<HueStoryTourProps> = {},
): string {
	return renderToStaticMarkup(
		createElement(Tour, {
			data: fullData(),
			map: null,
			locale,
			onStop: noop,
			...props,
		}),
	);
}

describe("the tour panel", () => {
	test("offers the 30-second tour before it starts", () => {
		const html = render("vi");
		expect(html).toContain("Tour Huế 30s");
		expect(html).toContain('data-tour-status="idle"');
		expect(html).toContain("30 giây");
		expect(html).not.toContain("disabled");
	});

	test("English copy for an English reader", () => {
		const html = render("en");
		expect(html).toContain("Huế tour, 30 s");
		expect(html).toContain("four frames");
		expect(html).not.toContain("Tour Huế 30s");
	});

	test("nothing to show disables the button and says why", () => {
		const html = render("vi", { data: {} });
		expect(html).toContain("disabled");
		expect(html).toContain("Chưa tải đủ dữ liệu");
	});

	test("a partial plan names the frame it cannot show", () => {
		const html = render("vi", {
			data: {
				city: collection([cityPolygon]),
				pois: collection([gate, ...cafes]),
			},
		});
		expect(html).toContain(storyTourTitles.river.vi);
		expect(html).toContain("1 khung hình");
	});

	test("names the four frames for a screen reader", () => {
		const html = render("vi");
		expect(html).toContain('aria-label="Tour dẫn chuyện TP. Huế"');
		expect(html).toContain("Điểm 1/4");
	});
});
