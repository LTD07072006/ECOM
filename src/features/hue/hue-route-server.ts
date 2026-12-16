/**
 * Server side of `POST /api/hue/route`. The provider, profile and language are
 * fixed here; a request can choose a destination and an origin, never a
 * provider. The routing credential is read at request time and never leaves
 * this module: no coordinate, id or token is logged or echoed.
 */

import {
	resolveRouteAssessment,
	type WemapRouteLike,
} from "../site-visit/route-assessment";
import { wemapRoutingToken } from "../site-visit/wemap-config";
import {
	type HueRoute,
	type HueRouteCoordinates,
	type HueRouteRequest,
	hueRouteDistanceKm,
	toHueRoute,
} from "./hue-routing";

const ROUTING_TIMEOUT_MS = 12_000;
const PROFILE = "driving";
const LANGUAGE = "vi";

let wemapSdkPromise: Promise<typeof import("wemap-gl-js")> | null = null;

function loadWemapSdk() {
	wemapSdkPromise ??= import("wemap-gl-js");
	return wemapSdkPromise;
}

async function requestWemapRoute(
	origin: HueRouteCoordinates,
	target: HueRouteCoordinates,
): Promise<WemapRouteLike> {
	const token = wemapRoutingToken();
	if (!token) throw new Error("WeMap routing is unavailable");
	const { default: wemap } = await loadWemapSdk();
	const provider = wemap.weRoutingProvider({ version: 2, apiKey: token });
	let timeoutId: ReturnType<typeof setTimeout> | undefined;
	try {
		const routes = await Promise.race([
			provider.getRoute([origin, target], {
				profile: PROFILE,
				language: LANGUAGE,
				apiKey: token,
			}),
			new Promise<never>((_, reject) => {
				timeoutId = setTimeout(
					() => reject(new Error("Routing request timed out")),
					ROUTING_TIMEOUT_MS,
				);
			}),
		]);
		const result = Array.isArray(routes)
			? (routes[0] as WemapRouteLike | undefined)
			: undefined;
		if (!result) throw new Error("No route");
		return result;
	} finally {
		if (timeoutId) clearTimeout(timeoutId);
	}
}

/**
 * A live route when the provider answers, otherwise the dashed straight-line
 * estimate `toHueRoute` builds from the same two points.
 */
export async function resolveHueRoute(
	request: HueRouteRequest,
): Promise<HueRoute> {
	const { destination, origin } = request;
	const assessment = await resolveRouteAssessment({
		origin: origin.coordinates,
		destination: {
			code: destination.id,
			name: destination.id,
			coordinates: destination.coordinates,
		},
		baseline: {
			distanceMeters:
				hueRouteDistanceKm(origin.coordinates, destination.coordinates) * 1000,
			// Unused: an estimate carries no duration at all.
			durationSeconds: 0,
			observedOn: new Date().toISOString().slice(0, 10),
			sourceUrl: "https://www.openstreetmap.org/",
		},
		requestRoute: requestWemapRoute,
	});
	return toHueRoute({
		assessment,
		destinationId: destination.id,
		originId: origin.id,
		origin: origin.coordinates,
		destination: destination.coordinates,
	});
}
