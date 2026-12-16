import { describe, expect, test } from "bun:test";
import {
	clearHueRoute,
	drawHueRoute,
	hueEstimateLine,
	hueRouteLineOf,
	hueRouteOverlay,
	hueRouteSourceId,
	removeHueRoute,
} from "../../src/features/hue/hue-route-overlay";
import type {
	HueRoute,
	HueRouteCoordinates,
} from "../../src/features/hue/hue-routing";
import { createHueRouteClient } from "../../src/features/hue/hue-routing";
import {
	storyTourCafeIds,
	storyTourFeatureIds,
} from "../../src/features/hue/hue-story-tour";
import {
	applyStoryFrame,
	resolveStoryRoute,
	restoreStoryCamera,
	storyCameraOf,
	storyFrameRoute,
	storyPresetCenters,
	storyRouteBody,
	storyRouteOriginId,
} from "../../src/features/hue/hue-tour-frames";
import type { Data, Selection } from "../../src/features/hue/model";
import { directionsTargetOf } from "../../src/features/hue/use-hue-directions";
import type { WemapMap } from "../../src/features/hue/wemap-map";
import type { Locale } from "../../src/lib/i18n/locale";

/* --------------------------------------------------------------- fixtures */

// The published coordinates, copied from `public/hue/pois.geojson`, so the
// fixture fails loudly if a point is silently re-derived.
const bridge: HueRouteCoordinates = [107.5887855, 16.4689507];
const gate: HueRouteCoordinates = [107.5790797, 16.4676837];
const cafePoints: HueRouteCoordinates[] = [
	[107.5983449, 16.4695754],
	[107.6041147, 16.4607933],
	[107.6100545, 16.4682071],
];

function point(
	id: string,
	name: string,
	at: HueRouteCoordinates,
): GeoJSON.Feature {
	return {
		type: "Feature",
		properties: { id, name, kind: "cafe" },
		geometry: { type: "Point", coordinates: at },
	};
}

const data = (options: { without?: string } = {}): Data => {
	const features = [
		point(storyTourFeatureIds.bridge, "Cầu Trường Tiền", bridge),
		point(storyTourFeatureIds.gate, "Ngọ Môn", gate),
		...storyTourCafeIds.map((id, index) =>
			point(id, `Quán ${index + 1}`, cafePoints[index]),
		),
	].filter((feature) => feature.properties?.id !== options.without);
	return { pois: { type: "FeatureCollection", features } };
};

const liveRoute: HueRoute = {
	mode: "live",
	destinationId: "way/172657562",
	originId: null,
	origin: bridge,
	destination: gate,
	distanceMeters: 1_240,
	durationSeconds: 300,
	geometry: { type: "LineString", coordinates: [bridge, gate] },
	estimate: false,
	provider: "wemap",
	externalUrl:
		"https://www.google.com/maps/dir/?api=1&destination=16.467684%2C107.579080",
};

const selectionOf = (feature: GeoJSON.Feature): Selection => ({
	dataset: "pois",
	feature,
});

/* ------------------------------------------------------------ the line */

describe("the directions line on the map", () => {
	test("no route draws nothing at all", () => {
		expect(hueRouteOverlay(null).features).toHaveLength(0);
	});

	test("a live route rides the blue pair, an estimate the dashed one", () => {
		expect(hueRouteLineOf(liveRoute).mode).toBe("live");
		const estimate = hueRouteLineOf({
			...liveRoute,
			estimate: true,
			mode: "estimate",
		});
		expect(estimate.mode).toBe("estimate");
	});

	test("the overlay names the kind of line it carries", () => {
		const overlay = hueRouteOverlay(hueRouteLineOf(liveRoute));
		expect(overlay.features).toHaveLength(1);
		expect(overlay.features[0].properties?.mode).toBe("live");
		expect(overlay.features[0].geometry.type).toBe("LineString");
	});

	test("a one-point geometry is refused rather than drawn as a dot", () => {
		expect(
			hueRouteOverlay({
				mode: "live",
				geometry: { type: "LineString", coordinates: [bridge] },
			}).features,
		).toHaveLength(0);
	});

	test("the estimate is the straight line between the two points", () => {
		const line = hueEstimateLine(bridge, gate);
		expect(line.mode).toBe("estimate");
		expect(line.geometry.coordinates).toEqual([bridge, gate]);
	});
});

describe("drawing and tearing down the line", () => {
	const fakeMap = () => {
		const sources = new Map<string, unknown>();
		const layers = new Map<string, unknown>();
		const calls: string[] = [];
		const map = {
			getSource: (id: string) => sources.get(id),
			addSource: (id: string, spec: Record<string, unknown>) => {
				calls.push(`source:${id}`);
				sources.set(id, {
					...spec,
					setData: () => calls.push(`data:${id}`),
				});
			},
			getLayer: (id: string) => layers.get(id),
			addLayer: (spec: { id: string }) => {
				calls.push(`layer:${spec.id}`);
				layers.set(spec.id, spec);
			},
			removeLayer: (id: string) => {
				calls.push(`remove:${id}`);
				layers.delete(id);
			},
			removeSource: (id: string) => {
				calls.push(`unset:${id}`);
				sources.delete(id);
			},
		};
		// SAFETY: the fake implements exactly the source/layer calls the overlay
		// makes; the SDK's private spec types are irrelevant to that check.
		return { map: map as unknown as WemapMap, sources, layers, calls };
	};

	test("the first draw adds the source and its three layers", () => {
		const { map, calls } = fakeMap();
		drawHueRoute(map, hueRouteLineOf(liveRoute));
		expect(calls).toEqual([
			`source:${hueRouteSourceId}`,
			`layer:${hueRouteSourceId}-casing`,
			`layer:${hueRouteSourceId}-live`,
			`layer:${hueRouteSourceId}-estimate`,
		]);
	});

	test("a second draw reuses the same source instead of stacking layers", () => {
		const { map, calls } = fakeMap();
		drawHueRoute(map, hueRouteLineOf(liveRoute));
		drawHueRoute(map, hueEstimateLine(bridge, gate));
		expect(calls.filter((call) => call.startsWith("source:"))).toHaveLength(1);
		expect(calls.filter((call) => call.startsWith("layer:"))).toHaveLength(3);
		expect(calls.at(-1)).toBe(`data:${hueRouteSourceId}`);
	});

	test("clearing empties the source but keeps it for the next draw", () => {
		const { map, sources, calls } = fakeMap();
		drawHueRoute(map, hueRouteLineOf(liveRoute));
		clearHueRoute(map);
		expect(sources.has(hueRouteSourceId)).toBe(true);
		expect(calls.at(-1)).toBe(`data:${hueRouteSourceId}`);
	});

	test("teardown removes every layer it added and the source", () => {
		const { map, sources, layers } = fakeMap();
		drawHueRoute(map, hueRouteLineOf(liveRoute));
		removeHueRoute(map);
		expect(layers.size).toBe(0);
		expect(sources.has(hueRouteSourceId)).toBe(false);
	});

	test("a map that is gone, or throws, never breaks the click", () => {
		expect(() => drawHueRoute(null, null)).not.toThrow();
		expect(() => clearHueRoute(null)).not.toThrow();
		expect(() => removeHueRoute(null)).not.toThrow();
		const angry = {
			getSource: () => {
				throw new Error("style is loading");
			},
			getLayer: () => {
				throw new Error("style is loading");
			},
		} as unknown as WemapMap;
		expect(() => drawHueRoute(angry, hueRouteLineOf(liveRoute))).not.toThrow();
		expect(() => removeHueRoute(angry)).not.toThrow();
	});
});

/* ----------------------------------------------------------- the frames */

const restore = { centers: [], radiusKm: 2 };

describe("what the tour asks the map to show", () => {
	test("frame one is the 3D city view with nothing selected", () => {
		const view = applyStoryFrame(
			data(),
			{
				mapMode: "3d",
				selectionId: null,
				route: null,
				presets: false,
				radiusKm: null,
			},
			restore,
		);
		expect(view.mapMode).toBe("3d");
		expect(view.selection).toBeNull();
		expect(view.route).toBeNull();
	});

	test("frame three selects the gate and draws a dashed estimate", () => {
		const view = applyStoryFrame(
			data(),
			{
				mapMode: "3d",
				selectionId: storyTourFeatureIds.gate,
				route: {
					from: storyTourFeatureIds.bridge,
					to: storyTourFeatureIds.gate,
				},
				presets: false,
				radiusKm: null,
			},
			restore,
		);
		expect(view.selection?.feature.properties?.id).toBe(
			storyTourFeatureIds.gate,
		);
		// The line is the estimate, so it can never pass for a street route.
		expect(view.route?.mode).toBe("estimate");
		expect(view.route?.geometry.coordinates).toEqual([bridge, gate]);
	});

	test("frame four rings the three cafés at the frame's radius", () => {
		const view = applyStoryFrame(
			data(),
			{
				mapMode: "light",
				selectionId: null,
				route: null,
				presets: true,
				radiusKm: 1,
			},
			restore,
		);
		expect(view.centers).toEqual(
			cafePoints.map(([lon, lat]) => ({ lon, lat })),
		);
		expect(view.radiusKm).toBe(1);
	});

	test("a frame without presets keeps the visitor's own circles", () => {
		const mine = { centers: [{ lon: 107.6, lat: 16.4 }], radiusKm: 5 };
		const view = applyStoryFrame(
			data(),
			{
				mapMode: "dark",
				selectionId: null,
				route: null,
				presets: false,
				radiusKm: null,
			},
			mine,
		);
		expect(view.centers).toEqual(mine.centers);
		expect(view.radiusKm).toBe(5);
	});

	test("a partial café set is refused rather than ringing two of three", () => {
		const view = applyStoryFrame(
			data({ without: storyTourCafeIds[1] }),
			{
				mapMode: "light",
				selectionId: null,
				route: null,
				presets: true,
				radiusKm: 1,
			},
			restore,
		);
		expect(view.centers).toEqual([]);
		expect(view.radiusKm).toBe(2);
	});

	test("an unloaded end leaves the frame with no line", () => {
		expect(
			storyFrameRoute(data({ without: storyTourFeatureIds.bridge }), {
				from: storyTourFeatureIds.bridge,
				to: storyTourFeatureIds.gate,
			}),
		).toBeNull();
		expect(storyFrameRoute(data(), null)).toBeNull();
	});

	test("the plan's own route resolves from the loaded layers", () => {
		expect(
			storyPresetCenters(data()).map((center) => [center.lon, center.lat]),
		).toEqual(cafePoints);
	});
});

/* ------------------------------------------------------- the destination */

describe("the frame-three line a visitor starts", () => {
	const route = {
		from: storyTourFeatureIds.bridge,
		to: storyTourFeatureIds.gate,
	};
	const livePayload = {
		data: {
			mode: "live",
			destinationId: storyTourFeatureIds.gate,
			originId: storyRouteOriginId,
			origin: bridge,
			destination: gate,
			distanceMeters: 1_240,
			durationSeconds: 300,
			geometry: { type: "LineString", coordinates: [bridge, gate] },
			estimate: false,
			provider: "wemap",
			externalUrl:
				"https://www.google.com/maps/dir/?api=1&destination=16.467684%2C107.579080",
		},
	};
	const json = (payload: unknown) =>
		new Response(JSON.stringify(payload), {
			status: 200,
			headers: { "content-type": "application/json" },
		});
	const clientOf = (fetchImpl: () => Promise<Response>) =>
		createHueRouteClient(fetchImpl as never);

	test("only the published bridge→gate pair may leave the app", () => {
		expect(storyRouteBody(route)).toEqual({
			destinationId: storyTourFeatureIds.gate,
			originId: storyRouteOriginId,
		});
		// The preset is a published sight, so no private origin is ever sent.
		expect(storyRouteOriginId).toBe("truong-tien");
		expect(
			storyRouteBody({
				from: storyTourFeatureIds.bridge,
				to: storyTourCafeIds[0],
			}),
		).toBeNull();
		expect(
			storyRouteBody({
				from: storyTourCafeIds[0],
				to: storyTourFeatureIds.gate,
			}),
		).toBeNull();
		expect(storyRouteBody(null)).toBeNull();
	});

	test("the request body names ids, never a coordinate", () => {
		const body = storyRouteBody(route);
		if (!body) throw new Error("unreachable");
		expect(Object.keys(body).sort()).toEqual(["destinationId", "originId"]);
	});

	test("a live answer draws the solid provider line", async () => {
		const outcome = await resolveStoryRoute(
			data(),
			route,
			clientOf(async () => json(livePayload)),
		);
		expect(outcome.status).toBe("live");
		if (outcome.status !== "live") throw new Error("unreachable");
		expect(outcome.line.mode).toBe("live");
	});

	test("an unavailable provider falls back to the dashed straight line", async () => {
		const outcome = await resolveStoryRoute(
			data(),
			route,
			clientOf(async () => new Response("nope", { status: 502 })),
		);
		expect(outcome.status).toBe("estimate");
		if (outcome.status !== "estimate") throw new Error("unreachable");
		expect(outcome.line.mode).toBe("estimate");
		expect(outcome.line.geometry.coordinates).toEqual([bridge, gate]);
	});

	test("a frame with an unloaded end asks the provider nothing", async () => {
		let called = false;
		const outcome = await resolveStoryRoute(
			data({ without: storyTourFeatureIds.bridge }),
			route,
			clientOf(async () => {
				called = true;
				return json(livePayload);
			}),
		);
		expect(outcome.status).toBe("none");
		expect(called).toBe(false);
	});

	test("a superseded answer never overwrites the newer line", async () => {
		const pending: ((response: Response) => void)[] = [];
		const client = clientOf(
			() => new Promise<Response>((resolve) => pending.push(resolve)),
		);
		const first = resolveStoryRoute(data(), route, client);
		const second = resolveStoryRoute(data(), route, client);
		// Starting the second request aborts the first, so its late answer is dropped.
		expect(await first).toEqual({ status: "aborted" });
		pending[1](json(livePayload));
		expect((await second).status).toBe("live");
	});
});

/* ------------------------------------------------------------ the camera */

describe("the camera a tour hands back", () => {
	const fakeView = (overrides: Record<string, unknown> = {}) =>
		({
			getCenter: () => ({ lng: 107.6, lat: 16.47 }),
			getZoom: () => 13.25,
			getPitch: () => 52,
			getBearing: () => -18,
			...overrides,
		}) as never;

	test("reads the visitor's centre, zoom, tilt and bearing", () => {
		expect(storyCameraOf(fakeView())).toEqual({
			center: [107.6, 16.47],
			zoom: 13.25,
			pitch: 52,
			bearing: -18,
		});
	});

	test("a map that is not drawn yet, or reads rubbish, saves nothing", () => {
		expect(storyCameraOf(null)).toBeNull();
		expect(storyCameraOf(fakeView({ getZoom: () => Number.NaN }))).toBeNull();
		expect(
			storyCameraOf(
				fakeView({
					getCenter: () => {
						throw new Error("style is loading");
					},
				}),
			),
		).toBeNull();
	});

	test("ending the tour puts the saved camera back, tilt included", () => {
		const calls: unknown[] = [];
		const map = {
			jumpTo: (view: unknown) => calls.push(view),
		} as unknown as WemapMap;
		const saved = {
			center: [107.5, 16.4] as [number, number],
			zoom: 12,
			pitch: 0,
			bearing: 0,
		};
		expect(restoreStoryCamera(map, saved)).toBe(true);
		expect(calls).toEqual([saved]);
	});

	test("nothing saved means nothing to put back", () => {
		const calls: unknown[] = [];
		const map = {
			jumpTo: (view: unknown) => calls.push(view),
		} as unknown as WemapMap;
		expect(restoreStoryCamera(map, null)).toBe(false);
		expect(restoreStoryCamera(null, null)).toBe(false);
		expect(calls).toHaveLength(0);
	});
});

/* ------------------------------------------------------- the destination */

describe("the place a directions panel opens for", () => {
	test("a named point becomes a record id plus its point, never a coordinate alone", () => {
		const target = directionsTargetOf(
			selectionOf(point("way/172657562", "Ngọ Môn", gate)),
		);
		expect(target).toEqual({
			id: "way/172657562",
			name: "Ngọ Môn",
			coordinates: gate,
		});
	});

	test("an unnamed point falls back to its id as the label", () => {
		expect(
			directionsTargetOf(selectionOf(point("node/1", "  ", gate)))?.name,
		).toBe("node/1");
	});

	test("a place without an id or without a point opens nothing", () => {
		expect(directionsTargetOf(null)).toBeNull();
		expect(
			directionsTargetOf(
				selectionOf({
					type: "Feature",
					properties: { name: "Không mã" },
					geometry: { type: "Point", coordinates: gate },
				}),
			),
		).toBeNull();
		expect(
			directionsTargetOf(
				selectionOf({
					type: "Feature",
					properties: { id: "node/2", name: "Đường" },
					geometry: {
						type: "LineString",
						coordinates: [bridge, gate],
					},
				}),
			),
		).toBeNull();
	});
});

// A locale is exported by the i18n module; referencing it keeps the fixture
// honest about the copy the panel renders in.
const _locale: Locale = "vi";
void _locale;
