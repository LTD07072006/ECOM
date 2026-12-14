import { z } from "zod";
import type { DriveTimeResult } from "./drive-time";
import {
	type DriveContour,
	type DriveMinutes,
	driveMinutes,
} from "./drive-time";

const coordinate = z.tuple([
	z.number().min(-180).max(180),
	z.number().min(-85).max(85),
]);
const ring = z
	.array(coordinate)
	.min(4)
	.max(12_000)
	.refine((points) => {
		const first = points[0];
		const last = points[points.length - 1];
		return Boolean(
			first && last && first[0] === last[0] && first[1] === last[1],
		);
	});
const polygon = z.array(ring).min(1).max(128);
const features = z.object({
	type: z.literal("FeatureCollection"),
	features: z
		.array(
			z.object({
				type: z.literal("Feature"),
				geometry: z.discriminatedUnion("type", [
					z.object({ type: z.literal("Polygon"), coordinates: polygon }),
					z.object({
						type: z.literal("MultiPolygon"),
						coordinates: z.array(polygon).min(1).max(128),
					}),
				]),
				properties: z.object({
					metric: z.literal("time"),
					contour: z.union([z.literal(10), z.literal(20), z.literal(30)]),
				}),
			}),
		)
		.min(3)
		.max(3),
});

const maxResponseBytes = 1_000_000;

export function valhallaConfig() {
	const raw = process.env.ECOM_VALHALLA_URL?.trim();
	const url = raw ? URL.parse(raw) : null;
	if (
		!url ||
		!["http:", "https:"].includes(url.protocol) ||
		url.search ||
		url.hash ||
		url.username ||
		url.password
	)
		return null;
	const demo = url.hostname === "valhalla1.openstreetmap.de";
	// Make the publicly shared demo an explicit option for loopback development.
	if (
		demo &&
		process.env.NODE_ENV === "production" &&
		process.env.ECOM_ALLOW_DIRECT_INGRESS !== "1"
	)
		return null;
	const basePath = url.pathname.replace(/\/+$/, "");
	const statusUrl = new URL(url);
	statusUrl.pathname = `${basePath}/status`;
	statusUrl.searchParams.set("verbose", "true");
	url.pathname = `${basePath}/isochrone`;
	return {
		url,
		token: demo ? undefined : process.env.ECOM_VALHALLA_TOKEN?.trim(),
		demo,
		statusUrl,
		trafficRequested: !demo && process.env.ECOM_VALHALLA_LIVE_TRAFFIC === "1",
	};
}

export async function valhallaHasLiveTraffic(
	config: NonNullable<ReturnType<typeof valhallaConfig>>,
	signal = AbortSignal.timeout(2500),
	fetchImpl: typeof fetch = fetch,
) {
	if (!config.trafficRequested) return false;
	try {
		const response = await fetchImpl(config.statusUrl, {
			cache: "no-store",
			redirect: "error",
			signal,
			headers: config.token ? { Authorization: `Bearer ${config.token}` } : {},
		});
		if (!response.ok) return false;
		const status = z
			.object({ has_live_traffic: z.literal(true) })
			.safeParse(await response.json());
		return status.success;
	} catch {
		return false;
	}
}

export class ValhallaError extends Error {
	constructor(readonly status: 422 | 429 | 502 | 503 | 504) {
		super("Valhalla isochrone request failed");
	}
}

export function parseValhallaContours(value: unknown): DriveContour[] {
	const parsed = features.safeParse(value);
	if (!parsed.success) throw new ValhallaError(502);
	const byMinute = new Map<DriveMinutes, DriveContour>();
	for (const { geometry, properties } of parsed.data.features) {
		byMinute.set(properties.contour, {
			type: "Feature",
			geometry,
			properties: { minutes: properties.contour },
		});
	}
	if (byMinute.size !== driveMinutes.length) throw new ValhallaError(502);
	return [...byMinute.values()].sort(
		(a, b) => b.properties.minutes - a.properties.minutes,
	);
}

export async function loadValhallaContours(
	config: NonNullable<ReturnType<typeof valhallaConfig>>,
	origin: { longitude: number; latitude: number },
	signal: AbortSignal,
	liveTraffic = false,
	fetchImpl: typeof fetch = fetch,
) {
	signal.throwIfAborted();
	const deadline = AbortSignal.timeout(10_000);
	try {
		const response = await fetchImpl(config.url, {
			method: "POST",
			cache: "no-store",
			redirect: "error",
			signal: AbortSignal.any([signal, deadline]),
			headers: {
				"Content-Type": "application/json",
				"X-Client-Id": "ECOM-vietnam-market-intelligence",
				...(config.token ? { Authorization: `Bearer ${config.token}` } : {}),
			},
			body: JSON.stringify({
				locations: [{ lon: origin.longitude, lat: origin.latitude }],
				costing: "auto",
				contours: driveMinutes.map((time) => ({ time })),
				polygons: true,
				denoise: 0.3,
				generalize: 25,
				...(liveTraffic && {
					date_time: { type: 0 },
					costing_options: {
						auto: {
							speed_types: ["current", "predicted", "constrained", "freeflow"],
						},
					},
				}),
			}),
		});
		if (response.status === 429) throw new ValhallaError(429);
		if (response.status === 400 || response.status === 422)
			throw new ValhallaError(422);
		if (!response.ok || !response.body) throw new ValhallaError(502);
		const reader = response.body.getReader();
		const decoder = new TextDecoder("utf-8", { fatal: true });
		let text = "";
		let bytes = 0;
		try {
			for (;;) {
				const { value, done } = await reader.read();
				if (done) break;
				bytes += value.byteLength;
				if (bytes > maxResponseBytes) {
					void reader.cancel().catch(() => {});
					throw new ValhallaError(502);
				}
				text += decoder.decode(value, { stream: true });
			}
		} finally {
			reader.releaseLock();
		}
		return parseValhallaContours(JSON.parse(text + decoder.decode()));
	} catch (cause) {
		signal.throwIfAborted();
		if (cause instanceof ValhallaError) throw cause;
		throw new ValhallaError(deadline.aborted ? 504 : 502);
	}
}

export async function loadDriveTimeWithTraffic(
	config: NonNullable<ReturnType<typeof valhallaConfig>>,
	origin: { longitude: number; latitude: number },
	signal: AbortSignal,
	fetchImpl: typeof fetch = fetch,
): Promise<{
	contours: DriveContour[];
	traffic: NonNullable<DriveTimeResult["traffic"]>;
}> {
	signal.throwIfAborted();
	const deadline = AbortSignal.timeout(12_500);
	const request = AbortSignal.any([signal, deadline]);
	try {
		const live = await valhallaHasLiveTraffic(
			config,
			AbortSignal.any([request, AbortSignal.timeout(2500)]),
			fetchImpl,
		);
		if (live) {
			try {
				return {
					contours: await loadValhallaContours(
						config,
						origin,
						request,
						true,
						fetchImpl,
					),
					traffic: "enabled",
				};
			} catch (error) {
				if (
					request.aborted ||
					!(error instanceof ValhallaError) ||
					(error.status !== 422 && error.status !== 502)
				)
					throw error;
			}
		}
		return {
			contours: await loadValhallaContours(
				config,
				origin,
				request,
				false,
				fetchImpl,
			),
			traffic: config.trafficRequested ? "unavailable" : "model",
		};
	} catch (error) {
		signal.throwIfAborted();
		if (deadline.aborted) throw new ValhallaError(504);
		throw error;
	}
}
