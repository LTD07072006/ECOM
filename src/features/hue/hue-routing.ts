/**
 * Huế directions — the destination allowlist, the request validator, the
 * straight-line estimate and the client that calls `POST /api/hue/route`.
 *
 * Pure module: no React, no DOM and no network of its own. It never reads the
 * browser position (no geolocation) and never builds a log line from a
 * coordinate, an id or a token: an origin is either a published preset or the
 * point the visitor picked on the map, and both leave only through the request
 * body the visitor asked for.
 *
 * The server keeps the provider fixed (WeMap Routing, driving profile). A
 * client cannot name a provider, a profile or a key, and it cannot name a
 * destination point either: a request carries a published record id, which the
 * server resolves from the current `public/hue` files.
 */

import type { Locale } from "../../lib/i18n/locale";
import { formatDistance } from "./map-tools";
import { distanceKm } from "./points";
import { sightById } from "./sights-data";

/** GeoJSON order: longitude first, latitude second. */
export type HueRouteCoordinates = [number, number];

/**
 * The published `hue/city.geojson` extent, rounded outwards. An origin or a
 * point destination outside it is refused, so this endpoint can never be used
 * as a routing proxy for the rest of the country.
 */
export const hueRouteBounds = {
	west: 107,
	south: 15.98,
	east: 108.2,
	north: 16.76,
} as const;

/** Longest origin-to-destination pair accepted inside the city bounds. */
export const hueRouteMaxOriginKm = 60;

/** Longest id accepted, so an over-long string cannot reach a lookup. */
const maxIdLength = 64;
const allowedKeys = new Set([
	"destinationId",
	// Accepted from the panel and then ignored: a destination point is never
	// read from the request. See `readHueRouteRequest`.
	"destination",
	"originId",
	"origin",
]);

/**
 * Published origin presets. Cầu Trường Tiền is the historical centre of Huế
 * and the documented default; the other two are the other places a visitor is
 * most often standing when they ask for directions.
 */
const presetIds = ["truong-tien", "dien-thai-hoa", "cho-dong-ba"] as const;

export type HueRoutePreset = {
	id: string;
	name: Record<Locale, string>;
	coordinates: HueRouteCoordinates;
};

export const hueRoutePresets: readonly HueRoutePreset[] = presetIds.flatMap(
	(id) => {
		const sight = sightById(id);
		return sight
			? [
					{
						id,
						name: sight.name,
						coordinates: [sight.lon, sight.lat] as HueRouteCoordinates,
					},
				]
			: [];
	},
);

export type HueRouteOrigin = {
	/** A preset id, or null when the visitor picked the point themselves. */
	id: string | null;
	coordinates: HueRouteCoordinates;
	custom: boolean;
};

export type HueRouteDestination = {
	id: string;
	coordinates: HueRouteCoordinates;
};

export type HueRouteRequest = {
	destination: HueRouteDestination;
	origin: HueRouteOrigin;
};

export type HueRouteRequestError = {
	error: "shape" | "destination" | "origin";
};

export type HueRouteBody = {
	destinationId: string;
	destination?: HueRouteCoordinates;
	originId?: string;
	origin?: HueRouteCoordinates;
};

/**
 * The body the directions panel sends the moment it opens: the published
 * default origin, by id, and the destination record id. Nothing else — no
 * coordinate, no provider, no token. `null` when the sight catalogue carries no
 * preset, so a page without that file never sends a half-built request.
 */
export function hueRouteOpenBody(destinationId: string): HueRouteBody | null {
	const preset = hueRoutePresets[0];
	if (!preset) return null;
	return { destinationId, originId: preset.id };
}

export function coordinatePair(value: unknown): HueRouteCoordinates | null {
	if (!Array.isArray(value) || value.length !== 2) return null;
	const longitude = Number(value[0]);
	const latitude = Number(value[1]);
	if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null;
	if (longitude < -180 || longitude > 180) return null;
	if (latitude < -90 || latitude > 90) return null;
	return [longitude, latitude];
}

export function hueRouteInsideCity([longitude, latitude]: HueRouteCoordinates) {
	return (
		longitude >= hueRouteBounds.west &&
		longitude <= hueRouteBounds.east &&
		latitude >= hueRouteBounds.south &&
		latitude <= hueRouteBounds.north
	);
}

export function hueRouteDistanceKm(
	a: HueRouteCoordinates,
	b: HueRouteCoordinates,
): number {
	return distanceKm({ lon: a[0], lat: a[1] }, { lon: b[0], lat: b[1] });
}

export function hueRouteStraightLine(
	origin: HueRouteCoordinates,
	destination: HueRouteCoordinates,
): GeoJSON.LineString {
	return { type: "LineString", coordinates: [origin, destination] };
}

/**
 * The last resort when no route can be drawn: the destination only, so a link
 * names a chosen public place and nothing about the reader.
 *
 * The handoff contract, as the tests hold it: `https://www.google.com/maps/dir/`
 * with exactly two parameters, `api=1` and `destination=lat,lng` (six decimals,
 * ≈11 cm). No `origin`, no `waypoints`, no `travelmode`, no `dir_action`, no
 * key — the visitor chooses their own start inside Google Maps, and nothing is
 * requested from any server before they press the link. That is also why the
 * panel can offer it while a picked origin is still on this device: the picked
 * point is never part of a URL.
 */
export function hueRouteExternalUrl(destination: HueRouteCoordinates): string {
	const pair = `${destination[1].toFixed(6)}%2C${destination[0].toFixed(6)}`;
	return `https://www.google.com/maps/dir/?api=1&destination=${pair}`;
}

/**
 * How the parent draws the line. A live route is the Google-blue solid pair; an
 * estimate is thinner, grey and dashed, so a straight-line guess can never be
 * mistaken for a street route.
 */
export const hueRouteLineStyle = {
	live: {
		color: "#1a73e8",
		outline: "#0d47a1",
		width: 6,
		outlineWidth: 10,
		dashArray: null,
	},
	estimate: {
		color: "#5f6b7a",
		outline: "#ffffff",
		width: 3,
		outlineWidth: 0,
		dashArray: [1.5, 1.5],
	},
} as const;

/** The published-record lookup the server injects; `null` means unknown. */
export type HueRouteDestinationResolver = (
	id: string,
) => HueRouteDestination | null;

/**
 * Validates a request body. The destination is a published record id — a sight
 * id, a published POI or a published company record — resolved by the server,
 * which injects `resolve`. Any `destination` coordinates in the body are
 * ignored, so a caller can never hand this endpoint a point of its own. An
 * origin is accepted only as a preset or as a point inside the published city,
 * close enough to the destination to be a real Huế trip.
 */
export function readHueRouteRequest(
	body: unknown,
	resolve: HueRouteDestinationResolver,
): HueRouteRequest | HueRouteRequestError {
	if (typeof body !== "object" || body === null || Array.isArray(body))
		return { error: "shape" };
	const value = body as Record<string, unknown>;
	for (const key of Object.keys(value))
		if (!allowedKeys.has(key)) return { error: "shape" };

	const rawId = value.destinationId;
	if (typeof rawId !== "string") return { error: "destination" };
	const destinationId = rawId.trim();
	if (!destinationId || destinationId.length > maxIdLength)
		return { error: "destination" };
	const resolved = resolve(destinationId);
	if (!resolved || !hueRouteInsideCity(resolved.coordinates))
		return { error: "destination" };
	const destination: HueRouteDestination = {
		id: destinationId,
		coordinates: resolved.coordinates,
	};

	const rawOriginId = value.originId;
	let origin: HueRouteOrigin | null = null;
	if (rawOriginId !== undefined) {
		if (typeof rawOriginId !== "string") return { error: "origin" };
		const preset = hueRoutePresets.find(
			(candidate) => candidate.id === rawOriginId.trim(),
		);
		if (!preset) return { error: "origin" };
		origin = { id: preset.id, coordinates: preset.coordinates, custom: false };
	} else {
		const coordinates = coordinatePair(value.origin);
		if (!coordinates || !hueRouteInsideCity(coordinates))
			return { error: "origin" };
		if (
			hueRouteDistanceKm(coordinates, destination.coordinates) >
			hueRouteMaxOriginKm
		)
			return { error: "origin" };
		origin = { id: null, coordinates, custom: true };
	}

	return { destination, origin };
}

/**
 * Props for `HueDirections`. They live here, in a module that is not a client
 * entry, so the panel can take callbacks without the server-component rule
 * treating them as serialisable props.
 */
export type HueDirectionsProps = {
	/**
	 * The place to route to: its public id and its published point. Render one
	 * panel per place and pass `key={destination.id}` so a new place starts
	 * clean; the panel clears its own line on unmount.
	 */
	destination: { id: string; name?: string; coordinates: HueRouteCoordinates };
	locale: Locale;
	/**
	 * A point the visitor picked on the map, in GeoJSON order. It only becomes
	 * an origin once the panel's consent box is ticked.
	 */
	pickedOrigin?: HueRouteCoordinates | null;
	/** Ask the parent to put the map into "pick a starting point" mode. */
	onPickOrigin?: () => void;
	/** The line to draw, or null when the parent should clear it. */
	onRoute: (route: HueRoute | null) => void;
	onClose?: () => void;
};

export type HueRoute = {
	mode: "live" | "estimate";
	destinationId: string;
	originId: string | null;
	origin: HueRouteCoordinates;
	destination: HueRouteCoordinates;
	distanceMeters: number;
	/** Null for an estimate: no provider duration is invented. */
	durationSeconds: number | null;
	geometry: GeoJSON.LineString;
	estimate: boolean;
	provider: string;
	externalUrl: string;
};

/** The fields this module reads from the shared route assessment. */
export type HueRouteAssessmentLike = {
	mode: "live" | "baseline" | "unavailable";
	distanceMeters: number;
	durationSeconds: number;
	geometry: GeoJSON.LineString;
	provider: string;
};

/**
 * Maps a provider assessment onto the public shape. Anything but a live route
 * becomes a dashed straight-line estimate measured here, so the client can
 * never draw a street line the provider did not return.
 */
export function toHueRoute({
	assessment,
	destinationId,
	originId,
	origin,
	destination,
}: {
	assessment: HueRouteAssessmentLike;
	destinationId: string;
	originId: string | null;
	origin: HueRouteCoordinates;
	destination: HueRouteCoordinates;
}): HueRoute {
	const live = assessment.mode === "live";
	return {
		mode: live ? "live" : "estimate",
		destinationId,
		originId,
		origin,
		destination,
		distanceMeters: live
			? Math.round(assessment.distanceMeters)
			: Math.round(hueRouteDistanceKm(origin, destination) * 1000),
		durationSeconds: live ? Math.round(assessment.durationSeconds) : null,
		geometry: live
			? assessment.geometry
			: hueRouteStraightLine(origin, destination),
		estimate: !live,
		provider: live ? assessment.provider : "straight-line",
		externalUrl: hueRouteExternalUrl(destination),
	};
}

export function formatHueRouteDuration(
	seconds: number | null,
	locale: Locale,
): string {
	if (seconds === null || !Number.isFinite(seconds)) return "—";
	const minutes = Math.max(1, Math.round(seconds / 60));
	return locale === "vi" ? `${minutes} phút` : `${minutes} min`;
}

export function formatHueRouteSummary(route: HueRoute, locale: Locale): string {
	const distance = formatDistance(route.distanceMeters / 1000, locale);
	if (route.estimate)
		return locale === "vi"
			? `~${distance} theo đường chim bay · chưa có tuyến đường thực tế`
			: `~${distance} straight line · no live route available`;
	const duration = formatHueRouteDuration(route.durationSeconds, locale);
	return locale === "vi"
		? `${distance} · ~${duration} · xe máy/ô tô`
		: `${distance} · ~${duration} · motorbike/car`;
}

/**
 * The note under a result, and the only place that explains a fallback.
 *
 * A straight line is what the server returns when no routing credential is
 * configured for the deployment, or when the provider answers nothing usable.
 * The panel cannot tell those two apart, so it says both and sends the reader to
 * the external map for real directions, instead of implying a street route
 * exists and the retry was merely unlucky. A live route says only that it is a
 * provider route for orientation.
 */
export function hueRouteNote(route: HueRoute, locale: Locale): string {
	if (!route.estimate)
		return locale === "vi"
			? "Tuyến đường thực tế từ WeMap Routing, chỉ để tham khảo."
			: "A live WeMap Routing route, for orientation only.";
	return locale === "vi"
		? "Chưa có tuyến đường thực tế: máy chủ chưa cấu hình định tuyến, hoặc nhà cung cấp không trả tuyến. Con số trên là khoảng cách đường chim bay — mở bản đồ ngoài để xem chỉ dẫn."
		: "No live route came back: routing is not configured on the server, or the provider returned none. The figure above is the straight-line distance — open the external map for directions.";
}

export type HueRouteClientResult =
	| { status: "ready"; route: HueRoute }
	| { status: "error"; message: "route" }
	| { status: "aborted" };

function parseHueRoute(payload: unknown): HueRoute | null {
	const data = (payload as { data?: unknown } | null)?.data;
	if (typeof data !== "object" || data === null || Array.isArray(data))
		return null;
	const value = data as Partial<HueRoute>;
	if (value.mode !== "live" && value.mode !== "estimate") return null;
	if (
		typeof value.distanceMeters !== "number" ||
		!Number.isFinite(value.distanceMeters) ||
		value.distanceMeters < 0 ||
		(value.mode === "live" && value.distanceMeters === 0)
	)
		return null;
	if (typeof value.destinationId !== "string") return null;
	if (typeof value.originId !== "string" && value.originId !== null)
		return null;
	if (!coordinatePair(value.origin) || !coordinatePair(value.destination))
		return null;
	const geometry = value.geometry;
	if (
		geometry?.type !== "LineString" ||
		!Array.isArray(geometry.coordinates) ||
		geometry.coordinates.length < 2 ||
		!geometry.coordinates.every((point) => coordinatePair(point))
	)
		return null;
	if (
		typeof value.externalUrl !== "string" ||
		!value.externalUrl.startsWith("https://www.google.com/maps/dir/?")
	)
		return null;
	return data as HueRoute;
}

/**
 * One in-flight request at a time. A new request, a clear or an unmount aborts
 * the previous one, and a late answer is dropped by sequence instead of
 * overwriting a newer line. Nothing is retried automatically: a route costs a
 * provider call, so the visitor asks again.
 */
export type HueRouteFetch = (
	url: string,
	init: RequestInit,
) => Promise<Response>;

export function createHueRouteClient(
	fetchImpl: HueRouteFetch = (url, init) => fetch(url, init),
	url = "/api/hue/route",
) {
	let controller: AbortController | null = null;
	let sequence = 0;

	const clear = () => {
		sequence += 1;
		controller?.abort();
		controller = null;
	};

	const run = async (body: HueRouteBody): Promise<HueRouteClientResult> => {
		clear();
		const current = sequence;
		controller = new AbortController();
		const signal = controller.signal;
		// Unknown to the platform's race: a never-settling fetch still resolves
		// the moment the request is aborted.
		const aborted = new Promise<null>((resolve) => {
			signal.addEventListener("abort", () => resolve(null), { once: true });
		});
		try {
			const response = await Promise.race([
				fetchImpl(url, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify(body),
					credentials: "same-origin",
					signal,
				}),
				aborted,
			]);
			if (response === null || current !== sequence)
				return { status: "aborted" };
			if (!response.ok) return { status: "error", message: "route" };
			const route = parseHueRoute(
				(await response.json().catch(() => null)) as unknown,
			);
			if (current !== sequence) return { status: "aborted" };
			return route
				? { status: "ready", route }
				: { status: "error", message: "route" };
		} catch {
			return current === sequence
				? { status: "error", message: "route" }
				: { status: "aborted" };
		}
	};

	return { run, clear };
}
