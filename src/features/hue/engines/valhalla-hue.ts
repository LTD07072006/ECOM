/**
 * Huế-scoped Valhalla isochrone engine with deterministic key-free fallback.
 *
 * Queries a configured Valhalla `/isochrone` endpoint (via `ECOM_VALHALLA_URL`
 * or `ISOCHRONE_URL`) with a strict 4-second timeout, and automatically falls
 * back to realistic geodesic multi-ring catchments scaled by urban Huế travel
 * speeds when unconfigured, unreachable, or erroring.
 *
 * Pure geometry and counting helpers have zero database or DOM dependencies.
 */
import { type Coordinates, coordinatesOf, pointProperties } from "../points";
import type { WemapMap } from "../wemap-map";

/* --------------------------------------------------------------- constants */

export const HUE_ISOCHRONE_BOUNDS = {
	minLat: 15.9,
	maxLat: 16.8,
	minLon: 107.0,
	maxLon: 108.3,
} as const;

export const HUE_ISOCHRONE_COSTINGS = [
	"auto",
	"bicycle",
	"pedestrian",
] as const;
export type HueIsochroneCosting = (typeof HUE_ISOCHRONE_COSTINGS)[number];

export const HUE_DEFAULT_CONTOURS = [5, 10, 15] as const;
export const HUE_MIN_CONTOUR_MIN = 1;
export const HUE_MAX_CONTOUR_MIN = 30;
export const HUE_MAX_CONTOUR_COUNT = 3;
export const HUE_VALHALLA_TIMEOUT_MS = 4_000;

/** Representative urban Huế travel speeds for deterministic fallback rings. */
export const HUE_FALLBACK_SPEED_KMH: Record<HueIsochroneCosting, number> = {
	auto: 24,
	bicycle: 12,
	pedestrian: 4.5,
};

/** Urban road-network circuity ratio (actual road distance vs straight line). */
const HUE_ROAD_DETOUR_FACTOR = 1.25;
const EARTH_RADIUS_KM = 6371.0088;
const FALLBACK_RING_SEGMENTS = 64;

export const HUE_ISOCHRONE_SOURCE_ID = "hue-isochrone";
export const HUE_ISOCHRONE_FILL_LAYER_ID = "hue-isochrone-fill";
export const HUE_ISOCHRONE_LINE_LAYER_ID = "hue-isochrone-line";

const RING_PALETTE = [
	{ color: "#0f766e", fillOpacity: 0.24 }, // innermost (e.g. 5 min)
	{ color: "#d97706", fillOpacity: 0.16 }, // middle (e.g. 10 min)
	{ color: "#2563eb", fillOpacity: 0.11 }, // outermost (e.g. 15 min)
] as const;

export type HueIsochroneRequest = {
	origin: Coordinates;
	costing: HueIsochroneCosting;
	contours: number[];
};

export type HueIsochroneProvider = "valhalla" | "fallback";

export type HueIsochroneFeature = GeoJSON.Feature<
	GeoJSON.Polygon | GeoJSON.MultiPolygon,
	{
		contour: number;
		minutes: number;
		costing: HueIsochroneCosting;
		provider: HueIsochroneProvider;
		color: string;
		fillOpacity: number;
		radiusKm?: number;
	}
>;

export type HueIsochroneCollection = GeoJSON.FeatureCollection<
	GeoJSON.Polygon | GeoJSON.MultiPolygon,
	HueIsochroneFeature["properties"]
>;

export type HueIsochroneResult = {
	provider: HueIsochroneProvider;
	origin: Coordinates;
	costing: HueIsochroneCosting;
	contours: number[];
	note: { vi: string; en: string };
	geojson: HueIsochroneCollection;
};

export type IsochroneBandCount = {
	minutes: number;
	pois: number;
	namedPois: number;
	companies: number;
};

/* --------------------------------------------------------------- validation */

export function isHueCoordinate(lon: number, lat: number): boolean {
	return (
		Number.isFinite(lon) &&
		Number.isFinite(lat) &&
		lon >= HUE_ISOCHRONE_BOUNDS.minLon &&
		lon <= HUE_ISOCHRONE_BOUNDS.maxLon &&
		lat >= HUE_ISOCHRONE_BOUNDS.minLat &&
		lat <= HUE_ISOCHRONE_BOUNDS.maxLat
	);
}

export function isHueIsochroneCosting(
	value: string,
): value is HueIsochroneCosting {
	return (HUE_ISOCHRONE_COSTINGS as readonly string[]).includes(value);
}

export type ParseIsochroneParamsResult =
	| { ok: true; value: HueIsochroneRequest }
	| { ok: false; error: string };

/**
 * Parses and validates query parameters for `GET /api/hue/isochrone`.
 * Coordinates must sit inside Huế's bounding box; costing must be allowlisted;
 * contours must be 1–3 distinct integers within 1–30 minutes.
 */
export function parseHueIsochroneParams(
	searchParams: URLSearchParams,
): ParseIsochroneParamsResult {
	const lonRaw = searchParams.get("lon")?.trim() ?? "";
	const latRaw = searchParams.get("lat")?.trim() ?? "";
	if (!lonRaw || !latRaw) {
		return { ok: false, error: "Missing required lon or lat parameter." };
	}
	const lon = Number(lonRaw);
	const lat = Number(latRaw);
	if (!isHueCoordinate(lon, lat)) {
		return {
			ok: false,
			error:
				"Coordinates must be inside Huế bounds (lat 15.9..16.8, lon 107.0..108.3).",
		};
	}

	const costingRaw = searchParams.get("costing")?.trim() ?? "auto";
	if (!isHueIsochroneCosting(costingRaw)) {
		return {
			ok: false,
			error: "Invalid costing; allowed values are auto, bicycle, pedestrian.",
		};
	}

	const contoursRaw = searchParams.get("contours")?.trim();
	let contours: number[] = [...HUE_DEFAULT_CONTOURS];
	if (contoursRaw !== undefined && contoursRaw !== "") {
		const parts = contoursRaw.split(",").map((part) => part.trim());
		if (parts.length === 0 || parts.length > HUE_MAX_CONTOUR_COUNT) {
			return {
				ok: false,
				error: `Contours must list between 1 and ${HUE_MAX_CONTOUR_COUNT} values.`,
			};
		}
		const parsed: number[] = [];
		for (const part of parts) {
			if (!/^\d+$/.test(part)) {
				return {
					ok: false,
					error: "Each contour must be a positive integer in minutes.",
				};
			}
			const minutes = Number(part);
			if (
				!Number.isInteger(minutes) ||
				minutes < HUE_MIN_CONTOUR_MIN ||
				minutes > HUE_MAX_CONTOUR_MIN
			) {
				return {
					ok: false,
					error: `Each contour must be between ${HUE_MIN_CONTOUR_MIN} and ${HUE_MAX_CONTOUR_MIN} minutes.`,
				};
			}
			if (!parsed.includes(minutes)) parsed.push(minutes);
		}
		if (parsed.length === 0) {
			return { ok: false, error: "At least one valid contour is required." };
		}
		contours = parsed.sort((a, b) => a - b);
	}

	return {
		ok: true,
		value: {
			origin: { lon, lat },
			costing: costingRaw,
			contours,
		},
	};
}

/* ----------------------------------------------------------- url validation */

export type ResolvedValhallaConfig = {
	endpoint: string;
	token?: string;
};

/**
 * Resolves a configured Valhalla endpoint from `ECOM_VALHALLA_URL` or
 * `ISOCHRONE_URL`. Allows HTTPS URLs and loopback/compose HTTP URLs only,
 * rejecting embedded credentials, queries, or fragments.
 */
const PUBLIC_DEMO_VALHALLA_HOSTS = new Set(["valhalla1.openstreetmap.de"]);
const MAX_VALHALLA_RESPONSE_BYTES = 1_048_576;

export function resolveValhallaConfig(
	env: Record<string, string | undefined> = process.env,
): ResolvedValhallaConfig | null {
	const raw = env.ECOM_VALHALLA_URL?.trim() || env.ISOCHRONE_URL?.trim();
	if (!raw) return null;
	let parsed: URL;
	try {
		parsed = new URL(raw);
	} catch {
		return null;
	}
	if (parsed.username || parsed.password || parsed.search || parsed.hash) {
		return null;
	}
	const host = parsed.hostname.toLowerCase();
	const isDemoHost = PUBLIC_DEMO_VALHALLA_HOSTS.has(host);
	if (isDemoHost && env.NODE_ENV === "production") {
		return null;
	}
	const isLocalHttp =
		parsed.protocol === "http:" &&
		(host === "localhost" ||
			host === "127.0.0.1" ||
			host === "::1" ||
			host === "[::1]" ||
			host === "valhalla");
	if (parsed.protocol !== "https:" && !isLocalHttp) return null;

	const cleanPath = parsed.pathname.replace(/\/+$/, "");
	const endpoint = cleanPath.endsWith("/isochrone")
		? `${parsed.origin}${cleanPath}`
		: `${parsed.origin}${cleanPath}/isochrone`;
	const token = isDemoHost
		? undefined
		: env.ECOM_VALHALLA_TOKEN?.trim() || undefined;
	return { endpoint, token };
}

/* -------------------------------------------------------- fallback geometry */

function wrapLon(lon: number): number {
	return ((((lon + 540) % 360) + 360) % 360) - 180;
}

/**
 * Geodesic destination point given origin, initial bearing (radians) and
 * surface distance in km.
 */
function destinationPoint(
	origin: Coordinates,
	bearingRad: number,
	distanceKm: number,
): [number, number] {
	const angular = distanceKm / EARTH_RADIUS_KM;
	const lat1 = (origin.lat * Math.PI) / 180;
	const lon1 = (origin.lon * Math.PI) / 180;
	const lat2 = Math.asin(
		Math.sin(lat1) * Math.cos(angular) +
			Math.cos(lat1) * Math.sin(angular) * Math.cos(bearingRad),
	);
	const lon2 =
		lon1 +
		Math.atan2(
			Math.sin(bearingRad) * Math.sin(angular) * Math.cos(lat1),
			Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2),
		);
	return [
		Number(wrapLon((lon2 * 180) / Math.PI).toFixed(6)),
		Number(((lat2 * 180) / Math.PI).toFixed(6)),
	];
}

/**
 * Deterministic effective radius (km) for a travel mode and minute contour
 * using urban Huế speeds adjusted by road circuity.
 */
export function fallbackContourRadiusKm(
	costing: HueIsochroneCosting,
	minutes: number,
): number {
	const speed = HUE_FALLBACK_SPEED_KMH[costing];
	return (speed * (minutes / 60)) / HUE_ROAD_DETOUR_FACTOR;
}

function ringStyleFor(contoursAsc: readonly number[], minutes: number) {
	const index = contoursAsc.indexOf(minutes);
	const slot = Math.min(
		RING_PALETTE.length - 1,
		Math.max(0, index === -1 ? 0 : index),
	);
	return RING_PALETTE[slot];
}

/**
 * Builds deterministic geodesic catchment polygons for Huế.
 *
 * A gentle, angle-consistent directional envelope (aligned with Huế's NE–SW
 * Hương River / arterial axis) scales proportionally with contour minutes, so
 * larger contours strictly enclose smaller contours at every bearing.
 */
export function buildFallbackIsochrones(
	request: HueIsochroneRequest,
): HueIsochroneResult {
	const sortedAsc = [...request.contours].sort((a, b) => a - b);
	// Largest contour first so MapLibre paints outer rings beneath inner rings.
	const sortedDesc = [...sortedAsc].reverse();
	const speed = HUE_FALLBACK_SPEED_KMH[request.costing];

	const features: HueIsochroneFeature[] = sortedDesc.map((minutes) => {
		const baseKm = fallbackContourRadiusKm(request.costing, minutes);
		const ring: [number, number][] = [];
		for (let i = 0; i <= FALLBACK_RING_SEGMENTS; i += 1) {
			const theta = (i / FALLBACK_RING_SEGMENTS) * Math.PI * 2;
			// Proportional +/-5% axis modulation keeps contours strictly nested.
			const modulation = 1 + 0.05 * Math.cos(2 * theta - 0.65);
			ring.push(destinationPoint(request.origin, theta, baseKm * modulation));
		}
		// Ensure exact closure.
		ring[ring.length - 1] = [ring[0][0], ring[0][1]];
		const style = ringStyleFor(sortedAsc, minutes);
		return {
			type: "Feature",
			properties: {
				contour: minutes,
				minutes,
				costing: request.costing,
				provider: "fallback",
				color: style.color,
				fillOpacity: style.fillOpacity,
				radiusKm: Number(baseKm.toFixed(3)),
			},
			geometry: {
				type: "Polygon",
				coordinates: [ring],
			},
		};
	});

	const modeLabelVi: Record<HueIsochroneCosting, string> = {
		auto: "ô tô",
		bicycle: "xe đạp",
		pedestrian: "đi bộ",
	};

	return {
		provider: "fallback",
		origin: request.origin,
		costing: request.costing,
		contours: sortedAsc,
		note: {
			vi: `Mô hình vùng tiếp cận cục bộ (không cần khóa API) · tốc độ đô thị Huế tham khảo ${speed} km/h (${modeLabelVi[request.costing]}), không phải lưu lượng giao thông trực tiếp.`,
			en: `Key-free local catchment model · reference urban Huế speed ${speed} km/h (${request.costing}), not live road traffic.`,
		},
		geojson: {
			type: "FeatureCollection",
			features,
		},
	};
}

/* -------------------------------------------------------- valhalla parsing */

function isValidPosition(value: unknown): value is [number, number] {
	return (
		Array.isArray(value) &&
		value.length >= 2 &&
		typeof value[0] === "number" &&
		typeof value[1] === "number" &&
		Number.isFinite(value[0]) &&
		Number.isFinite(value[1]) &&
		value[0] >= -180 &&
		value[0] <= 180 &&
		value[1] >= -90 &&
		value[1] <= 90
	);
}

function isValidPolygonCoords(coords: unknown): coords is [number, number][][] {
	if (!Array.isArray(coords) || coords.length === 0) return false;
	return coords.every(
		(ring) =>
			Array.isArray(ring) && ring.length >= 4 && ring.every(isValidPosition),
	);
}

function isValidMultiPolygonCoords(
	coords: unknown,
): coords is [number, number][][][] {
	if (!Array.isArray(coords) || coords.length === 0) return false;
	return coords.every(isValidPolygonCoords);
}

/** Parses and normalises a Valhalla `/isochrone` GeoJSON response. */
export function parseValhallaHueResponse(
	payload: unknown,
	request: HueIsochroneRequest,
): HueIsochroneResult | null {
	if (
		typeof payload !== "object" ||
		payload === null ||
		(payload as { type?: unknown }).type !== "FeatureCollection" ||
		!Array.isArray((payload as { features?: unknown }).features)
	) {
		return null;
	}
	const sortedAsc = [...request.contours].sort((a, b) => a - b);
	const byMinutes = new Map<number, HueIsochroneFeature>();

	for (const raw of (payload as { features: unknown[] }).features) {
		if (typeof raw !== "object" || raw === null) continue;
		const feature = raw as {
			type?: unknown;
			properties?: Record<string, unknown>;
			geometry?: { type?: unknown; coordinates?: unknown };
		};
		if (feature.type !== "Feature" || !feature.properties || !feature.geometry)
			continue;
		const rawContour = feature.properties.contour ?? feature.properties.minutes;
		const minutes =
			typeof rawContour === "number" ? rawContour : Number(rawContour);
		if (!sortedAsc.includes(minutes) || byMinutes.has(minutes)) continue;

		let geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon | null = null;
		if (
			feature.geometry.type === "Polygon" &&
			isValidPolygonCoords(feature.geometry.coordinates)
		) {
			geometry = {
				type: "Polygon",
				coordinates: feature.geometry.coordinates,
			};
		} else if (
			feature.geometry.type === "MultiPolygon" &&
			isValidMultiPolygonCoords(feature.geometry.coordinates)
		) {
			geometry = {
				type: "MultiPolygon",
				coordinates: feature.geometry.coordinates,
			};
		}
		if (!geometry) continue;

		const style = ringStyleFor(sortedAsc, minutes);
		byMinutes.set(minutes, {
			type: "Feature",
			properties: {
				contour: minutes,
				minutes,
				costing: request.costing,
				provider: "valhalla",
				color: style.color,
				fillOpacity: style.fillOpacity,
			},
			geometry,
		});
	}

	if (byMinutes.size !== sortedAsc.length) return null;

	const features = [...sortedAsc]
		.reverse()
		.map((minutes) => byMinutes.get(minutes))
		.filter((item): item is HueIsochroneFeature => item !== undefined);

	return {
		provider: "valhalla",
		origin: request.origin,
		costing: request.costing,
		contours: sortedAsc,
		note: {
			vi: "Vùng tiếp cận theo mạng đường từ máy chủ Valhalla đang cấu hình (mô hình tốc độ đường bộ, không phải kẹt xe trực tiếp).",
			en: "Road-network catchment from the configured Valhalla server (road speed model, not live congestion).",
		},
		geojson: {
			type: "FeatureCollection",
			features,
		},
	};
}

/**
 * Fetches Huế isochrones from Valhalla when configured, automatically falling
 * back to deterministic geodesic catchments on missing config, timeout, or error.
 */
async function readBoundedJsonResponse(
	response: Response,
	maxBytes: number,
): Promise<unknown> {
	const declared = Number(response.headers.get("content-length"));
	if (Number.isFinite(declared) && declared > maxBytes) {
		throw new Error("valhalla-response-too-large");
	}
	if (!response.body) {
		const text = await response.text();
		if (new TextEncoder().encode(text).byteLength > maxBytes) {
			throw new Error("valhalla-response-too-large");
		}
		return JSON.parse(text);
	}
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			if (!value) continue;
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel();
				throw new Error("valhalla-response-too-large");
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}
	const merged = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return JSON.parse(new TextDecoder().decode(merged));
}

export async function fetchHueIsochrones(
	request: HueIsochroneRequest,
	options: {
		env?: Record<string, string | undefined>;
		fetchImpl?: typeof fetch;
		timeoutMs?: number;
		signal?: AbortSignal;
	} = {},
): Promise<HueIsochroneResult> {
	const config = resolveValhallaConfig(options.env);
	if (!config) return buildFallbackIsochrones(request);

	const fetchFn = options.fetchImpl ?? fetch;
	const timeoutMs = options.timeoutMs ?? HUE_VALHALLA_TIMEOUT_MS;
	const sortedAsc = [...request.contours].sort((a, b) => a - b);
	const signal = options.signal
		? AbortSignal.any([options.signal, AbortSignal.timeout(timeoutMs)])
		: AbortSignal.timeout(timeoutMs);

	try {
		const response = await fetchFn(config.endpoint, {
			method: "POST",
			cache: "no-store",
			redirect: "error",
			signal,
			headers: {
				"Content-Type": "application/json",
				...(config.token ? { Authorization: `Bearer ${config.token}` } : {}),
			},
			body: JSON.stringify({
				locations: [{ lon: request.origin.lon, lat: request.origin.lat }],
				costing: request.costing,
				contours: sortedAsc.map((time) => ({ time })),
				polygons: true,
				denoise: 0.3,
				generalize: 25,
			}),
		});
		if (!response.ok) return buildFallbackIsochrones(request);
		const raw = await readBoundedJsonResponse(
			response,
			MAX_VALHALLA_RESPONSE_BYTES,
		);
		const parsed = parseValhallaHueResponse(raw, request);
		return parsed ?? buildFallbackIsochrones(request);
	} catch {
		return buildFallbackIsochrones(request);
	}
}

/* -------------------------------------------------------- point-in-polygon */

function ringContainsPoint(
	ring: readonly GeoJSON.Position[],
	point: Coordinates,
): boolean {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
		const xi = ring[i][0];
		const yi = ring[i][1];
		const xj = ring[j][0];
		const yj = ring[j][1];
		const intersects =
			yi > point.lat !== yj > point.lat &&
			point.lon < ((xj - xi) * (point.lat - yi)) / (yj - yi) + xi;
		if (intersects) inside = !inside;
	}
	return inside;
}

function polygonContainsPoint(
	rings: readonly GeoJSON.Position[][],
	point: Coordinates,
): boolean {
	if (rings.length === 0 || !ringContainsPoint(rings[0], point)) return false;
	for (let hole = 1; hole < rings.length; hole += 1) {
		if (ringContainsPoint(rings[hole], point)) return false;
	}
	return true;
}

export function geometryContainsPoint(
	geometry: GeoJSON.Geometry | null | undefined,
	point: Coordinates,
): boolean {
	if (!geometry) return false;
	if (geometry.type === "Polygon") {
		return polygonContainsPoint(geometry.coordinates, point);
	}
	if (geometry.type === "MultiPolygon") {
		return geometry.coordinates.some((poly) =>
			polygonContainsPoint(poly, point),
		);
	}
	return false;
}

/**
 * Counts real POI rows, named POI rows, and sample business rows falling inside
 * each isochrone ring. POIs and companies stay in separate columns and are
 * never summed.
 */
export function countPointsInIsochrones(
	isochrones: GeoJSON.FeatureCollection | HueIsochroneResult | null | undefined,
	pois?: GeoJSON.FeatureCollection | null,
	companies?: GeoJSON.FeatureCollection | null,
): IsochroneBandCount[] {
	if (!isochrones) return [];
	const collection: GeoJSON.FeatureCollection =
		"geojson" in isochrones ? isochrones.geojson : isochrones;

	const poiCoords = (pois?.features ?? [])
		.map((feature) => {
			const coords = coordinatesOf(feature);
			if (!coords) return null;
			const name = pointProperties(feature).name;
			return { coords, named: name !== "" };
		})
		.filter((entry): entry is { coords: Coordinates; named: boolean } =>
			Boolean(entry),
		);

	const companyCoords = (companies?.features ?? [])
		.filter((feature) => pointProperties(feature).sample)
		.map((feature) => coordinatesOf(feature))
		.filter((coords): coords is Coordinates => coords !== null);

	const bands: IsochroneBandCount[] = [];
	for (const feature of collection.features) {
		const props = (feature.properties ?? {}) as Record<string, unknown>;
		const rawMinutes = props.minutes ?? props.contour;
		const minutes =
			typeof rawMinutes === "number" ? rawMinutes : Number(rawMinutes);
		if (!Number.isFinite(minutes) || minutes <= 0) continue;

		let poiCount = 0;
		let namedPoiCount = 0;
		for (const item of poiCoords) {
			if (geometryContainsPoint(feature.geometry, item.coords)) {
				poiCount += 1;
				if (item.named) namedPoiCount += 1;
			}
		}

		let companyCount = 0;
		for (const coords of companyCoords) {
			if (geometryContainsPoint(feature.geometry, coords)) {
				companyCount += 1;
			}
		}

		bands.push({
			minutes,
			pois: poiCount,
			namedPois: namedPoiCount,
			companies: companyCount,
		});
	}

	return bands.sort((a, b) => a.minutes - b.minutes);
}

/* ----------------------------------------------------- maplibre overlay sync */

const EMPTY_COLLECTION: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};

const ISOCHRONE_ANCHORS = [
	"hue-market-heat",
	"hue-roads-casing",
	"hue-roads-thoroughfare",
	"hue-tools-fill",
	"hue-pois-pin",
] as const;

function isochroneAnchor(map: WemapMap): string | undefined {
	for (const id of ISOCHRONE_ANCHORS) {
		if (map.getLayer(id)) return id;
	}
	return undefined;
}

/** Draws or updates the isochrone catchment rings on a live MapLibre/WeMap map. */
export function syncIsochroneLayers(
	map: WemapMap | null,
	collection: GeoJSON.FeatureCollection | null,
): void {
	if (!map) return;
	const data = collection ?? EMPTY_COLLECTION;
	try {
		const existing = map.getSource(HUE_ISOCHRONE_SOURCE_ID) as
			| { setData?: (next: GeoJSON.FeatureCollection) => void }
			| undefined;
		if (existing) {
			existing.setData?.(data);
			return;
		}
		if (data.features.length === 0) return;

		map.addSource(HUE_ISOCHRONE_SOURCE_ID, {
			type: "geojson",
			data,
		} as never);

		const before = isochroneAnchor(map);
		if (!map.getLayer(HUE_ISOCHRONE_FILL_LAYER_ID)) {
			map.addLayer(
				{
					id: HUE_ISOCHRONE_FILL_LAYER_ID,
					type: "fill",
					source: HUE_ISOCHRONE_SOURCE_ID,
					paint: {
						"fill-color": ["coalesce", ["get", "color"], "#0f766e"],
						"fill-opacity": ["coalesce", ["get", "fillOpacity"], 0.16],
					},
				} as never,
				before as never,
			);
		}
		if (!map.getLayer(HUE_ISOCHRONE_LINE_LAYER_ID)) {
			map.addLayer(
				{
					id: HUE_ISOCHRONE_LINE_LAYER_ID,
					type: "line",
					source: HUE_ISOCHRONE_SOURCE_ID,
					layout: { "line-join": "round", "line-cap": "round" },
					paint: {
						"line-color": ["coalesce", ["get", "color"], "#0f766e"],
						"line-width": 2,
						"line-dasharray": [3, 2],
						"line-opacity": 0.9,
					},
				} as never,
				before as never,
			);
		}
	} catch {
		// Ignore disposed or mid-teardown maps.
	}
}

export function clearIsochroneLayers(map: WemapMap | null): void {
	syncIsochroneLayers(map, EMPTY_COLLECTION);
}
