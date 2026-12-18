/**
 * Server side of `POST /api/hue/route`. The provider, profile and language are
 * fixed here; a request can choose a destination record and an origin, never a
 * provider and never a destination point. The routing credential is read at
 * request time and never leaves this module: no request body is logged, and an
 * error never echoes a coordinate or an id.
 *
 * A destination id is resolved against the current `public/hue` files per
 * process, not a database: the sights catalogue, every named POI and every
 * published company record (OSM company points and Overture Places). An id the
 * published files do not carry is unknown and is refused, so this endpoint can
 * never be asked to route to a point the app did not publish.
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { resolveRouteAssessment } from "../site-visit/route-assessment";
import { wemapRoutingToken } from "../site-visit/wemap-config";
import { requestWemapRoute } from "../site-visit/wemap-route-provider";
import {
	coordinatePair,
	type HueRoute,
	type HueRouteCoordinates,
	type HueRouteDestination,
	type HueRouteRequest,
	type HueRouteRequestError,
	hueRouteDistanceKm,
	readHueRouteRequest,
	toHueRoute,
} from "./hue-routing";
import { sights } from "./sights-data";
import { requestVietmapRoute, vietmapRoutingConfig } from "./vietmap";

const datasetDir = join(process.cwd(), "public", "hue");

type PublishedFeature = {
	properties?: { id?: unknown; name?: unknown; sample?: unknown } | null;
	geometry?: { coordinates?: unknown } | null;
};

async function readFeatures(file: string): Promise<PublishedFeature[]> {
	const body = JSON.parse(await readFile(join(datasetDir, file), "utf8")) as {
		features?: unknown;
	};
	return Array.isArray(body.features)
		? (body.features as PublishedFeature[])
		: [];
}

function publish(
	index: Map<string, HueRouteDestination>,
	features: readonly PublishedFeature[],
	accept: (feature: PublishedFeature) => boolean,
) {
	for (const feature of features) {
		const id = feature.properties?.id;
		if (typeof id !== "string" || !id || !accept(feature)) continue;
		// A sight keeps its published point when the same object id is listed.
		if (index.has(id)) continue;
		const coordinates = coordinatePair(feature.geometry?.coordinates);
		if (coordinates) index.set(id, { id, coordinates });
	}
}

function named({ properties }: PublishedFeature) {
	const name = properties?.name;
	return typeof name === "string" && name.trim() !== "";
}

async function buildDestinations() {
	const [pois, companies] = await Promise.all([
		readFeatures("pois.geojson"),
		readFeatures("companies.geojson"),
	]);
	const index = new Map<string, HueRouteDestination>();
	for (const sight of sights) {
		const coordinates: HueRouteCoordinates = [sight.lon, sight.lat];
		index.set(sight.id, { id: sight.id, coordinates });
		index.set(sight.anchor.osm, { id: sight.anchor.osm, coordinates });
	}
	// The map hides an unnamed point, so it is not a place a visitor can route to.
	publish(index, pois, named);
	// `sample` marks a published company row; two review-only rows stay private.
	publish(index, companies, (feature) => feature.properties?.sample === true);
	return index;
}

let destinations: Promise<Map<string, HueRouteDestination>> | null = null;

/**
 * The routable ids of the current release, built once per process. A failed
 * read is not cached, so the next request retries instead of staying broken.
 */
export function hueDestinations() {
	destinations ??= buildDestinations().catch((cause: unknown) => {
		destinations = null;
		throw cause;
	});
	return destinations;
}

/** Shape and origin checks plus the published-record lookup for the id. */
export async function resolveHueRouteRequest(
	body: unknown,
): Promise<HueRouteRequest | HueRouteRequestError> {
	const catalog = await hueDestinations();
	return readHueRouteRequest(body, (id) => catalog.get(id) ?? null);
}

/**
 * Server-side routing chain: WeMap Routing first when configured, optional
 * VIETMAP Routing when `VIETMAP_ROUTING_ENABLED` + `VIETMAP_SERVICES_KEY` are
 * configured (either as primary when WeMap token is absent, or fallback when
 * WeMap fails), and `resolveRouteAssessment` falls back cleanly to a dashed
 * straight-line estimate if neither succeeds.
 */
async function requestDefaultHueRoute(
	origin: [number, number],
	destination: [number, number],
) {
	const hasWemap = Boolean(wemapRoutingToken());
	const hasVietmap = vietmapRoutingConfig().available;
	if (hasWemap) {
		try {
			return await requestWemapRoute(origin, destination);
		} catch (error) {
			if (!hasVietmap) throw error;
			return requestVietmapRoute(origin, destination, "car");
		}
	}
	if (hasVietmap) {
		return requestVietmapRoute(origin, destination, "car");
	}
	throw new Error("No routing provider configured");
}

/**
 * A live route when the provider answers, otherwise the dashed straight-line
 * estimate `toHueRoute` builds from the same two points. `requestRoute` is the
 * one seam a test may replace: the route endpoint never passes it, so a caller
 * cannot choose a provider either.
 */
export async function resolveHueRoute(
	request: HueRouteRequest,
	options: { requestRoute?: typeof requestWemapRoute } = {},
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
		requestRoute: options.requestRoute ?? requestDefaultHueRoute,
	});
	return toHueRoute({
		assessment,
		destinationId: destination.id,
		originId: origin.id,
		origin: origin.coordinates,
		destination: destination.coordinates,
	});
}
