import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { resolveHueRoute } from "../../src/features/hue/hue-route-server";
import type { HueRouteRequest } from "../../src/features/hue/hue-routing";
import type { WemapRouteLike } from "../../src/features/site-visit/route-assessment";
import { wemapRoutingToken } from "../../src/features/site-visit/wemap-config";

// A map-only credential must never authorize routing. All provider responses below are synthetic.
const tokenVars = [
	"WEMAP_SERVER_TOKEN",
	"NEXT_PUBLIC_WEMAP_TOKEN",
	"WEMAP_MAP_TOKEN",
	"WEMAP_ROUTING_KEY",
] as const;

const original = Object.fromEntries(
	tokenVars.map((name) => [name, process.env[name]]),
) as Record<(typeof tokenVars)[number], string | undefined>;

function setTokens(
	values: Partial<Record<(typeof tokenVars)[number], string>>,
) {
	for (const name of tokenVars) {
		const next = values[name];
		if (next === undefined) delete process.env[name];
		else process.env[name] = next;
	}
}

beforeEach(() => setTokens({}));

afterEach(() => {
	for (const name of tokenVars) {
		const previous = original[name];
		if (previous === undefined) delete process.env[name];
		else process.env[name] = previous;
	}
});

describe("QA-03.1 routing credentials are separate from the basemap", () => {
	test("WEMAP_MAP_TOKEN alone does not configure routing", () => {
		setTokens({ WEMAP_MAP_TOKEN: "map-only" });
		expect(wemapRoutingToken()).toBeUndefined();
	});

	test("WEMAP_SERVER_TOKEN still wins over every fallback", () => {
		setTokens({
			WEMAP_SERVER_TOKEN: "server",
			WEMAP_MAP_TOKEN: "map",
			NEXT_PUBLIC_WEMAP_TOKEN: "browser",
		});
		expect(wemapRoutingToken()).toBe("server");
	});

	test("the map credential cannot override the configured browser fallback", () => {
		setTokens({ WEMAP_MAP_TOKEN: "map", NEXT_PUBLIC_WEMAP_TOKEN: "browser" });
		expect(wemapRoutingToken()).toBe("browser");
	});

	test("the browser token still routes when no server credential is set", () => {
		setTokens({ NEXT_PUBLIC_WEMAP_TOKEN: "browser" });
		expect(wemapRoutingToken()).toBe("browser");
	});

	test("no credential at all stays unconfigured, and the extra key is not read", () => {
		expect(wemapRoutingToken()).toBeUndefined();
		// The QA report named a key the code has never read: adding it must not
		// change the answer, so no deployment learns a new secret by accident.
		setTokens({ WEMAP_ROUTING_KEY: "routing" });
		expect(wemapRoutingToken()).toBeUndefined();
	});

	test("a blank credential is absent, not an empty token", () => {
		setTokens({ WEMAP_SERVER_TOKEN: "   ", WEMAP_MAP_TOKEN: "" });
		expect(wemapRoutingToken()).toBeUndefined();
	});
});

const request: HueRouteRequest = {
	destination: { id: "ngo-mon", coordinates: [107.5779, 16.4682] },
	origin: {
		id: "truong-tien",
		coordinates: [107.5887855, 16.4689507],
		custom: false,
	},
};

const liveRoute: WemapRouteLike = {
	distance: 1_355.4,
	duration: 262.6,
	geometry: {
		type: "LineString",
		coordinates: [
			[107.5887855, 16.4689507],
			[107.583, 16.4685],
			[107.5779, 16.4682],
		],
	},
	provider: "wemap",
};

describe("QA-03.1 a live provider answer is a real route, not an estimate", () => {
	test("the route keeps the provider geometry and duration", async () => {
		const route = await resolveHueRoute(request, {
			requestRoute: async () => liveRoute,
		});
		expect(route.mode).toBe("live");
		expect(route.estimate).toBe(false);
		expect(route.provider).toBe("wemap");
		expect(route.distanceMeters).toBe(1_355);
		expect(route.durationSeconds).toBe(263);
		expect(route.geometry.coordinates).toEqual(liveRoute.geometry.coordinates);
		expect(route.destinationId).toBe("ngo-mon");
		expect(route.originId).toBe("truong-tien");
	});

	test("the provider is called with the two published points only", async () => {
		const calls: Array<[number, number][]> = [];
		await resolveHueRoute(request, {
			requestRoute: async (origin, destination) => {
				calls.push([origin, destination]);
				return liveRoute;
			},
		});
		expect(calls).toEqual([
			[request.origin.coordinates, request.destination.coordinates],
		]);
	});

	test("an upstream failure keeps the dashed straight-line estimate", async () => {
		const route = await resolveHueRoute(request, {
			requestRoute: async () => {
				throw new Error("routing unavailable");
			},
		});
		expect(route.mode).toBe("estimate");
		expect(route.estimate).toBe(true);
		expect(route.provider).toBe("straight-line");
		expect(route.durationSeconds).toBeNull();
		expect(route.geometry.coordinates).toEqual([
			request.origin.coordinates,
			request.destination.coordinates,
		]);
	});

	test("a malformed provider answer never reaches the panel as a live route", async () => {
		const route = await resolveHueRoute(request, {
			requestRoute: async () => ({ ...liveRoute, distance: 0 }),
		});
		expect(route.mode).toBe("estimate");
		expect(route.provider).toBe("straight-line");
	});
});
