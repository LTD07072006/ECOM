import {
	simulateIsochrones,
	type IsochroneBand,
	type IsochroneResult,
	type LngLat,
} from "./model";

type Coordinate = [number, number];
type GeoJsonFeature = {
	type?: unknown;
	properties?: unknown;
	geometry?: unknown;
};

const CONTOURS = [10, 20, 30] as const;
const MAX_RING_VERTICES = 5000;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function contourMinutes(value: unknown): IsochroneBand["minutes"] | null {
	const numberValue =
		typeof value === "number"
			? value
			: typeof value === "string" && value.trim() !== ""
				? Number(value)
				: Number.NaN;
	return CONTOURS.includes(numberValue as (typeof CONTOURS)[number])
		? (numberValue as IsochroneBand["minutes"])
		: null;
}

function validCoordinate(value: unknown): value is Coordinate {
	if (
		!Array.isArray(value) ||
		value.length < 2 ||
		typeof value[0] !== "number" ||
		typeof value[1] !== "number" ||
		!Number.isFinite(value[0]) ||
		!Number.isFinite(value[1])
	)
		return false;
	return value[0] >= 101 && value[0] <= 111 && value[1] >= 7 && value[1] <= 25;
}

function ringArea(ring: Coordinate[]): number {
	let area = 0;
	for (let index = 0; index < ring.length; index += 1) {
		const next = (index + 1) % ring.length;
		area += ring[index][0] * ring[next][1] - ring[next][0] * ring[index][1];
	}
	return Math.abs(area) / 2;
}

function decimateRing(ring: Coordinate[]): LngLat[] | null {
	if (ring.length < 3) return null;
	const closed =
		ring.length > 1 &&
		ring[0][0] === ring[ring.length - 1][0] &&
		ring[0][1] === ring[ring.length - 1][1];
	const unique = closed ? ring.slice(0, -1) : ring;
	if (unique.length < 3) return null;

	const maxUniqueVertices = MAX_RING_VERTICES - 1;
	const sampled: Coordinate[] = [];
	if (unique.length <= maxUniqueVertices) sampled.push(...unique);
	else {
		for (let index = 0; index < maxUniqueVertices; index += 1) {
			const sourceIndex = Math.floor(
				(index * unique.length) / maxUniqueVertices,
			);
			sampled.push(unique[sourceIndex]);
		}
	}
	if (sampled.length < 3 || ringArea(sampled) === 0) return null;
	return [...sampled, sampled[0]];
}

function outerRings(geometry: unknown): unknown[][] | null {
	if (!isRecord(geometry) || typeof geometry.type !== "string") return null;
	if (geometry.type === "Polygon") {
		return Array.isArray(geometry.coordinates) &&
			Array.isArray(geometry.coordinates[0])
			? [geometry.coordinates[0] as unknown[]]
			: null;
	}
	if (geometry.type !== "MultiPolygon" || !Array.isArray(geometry.coordinates))
		return null;
	return geometry.coordinates.flatMap((polygon) => {
		if (!Array.isArray(polygon) || !Array.isArray(polygon[0])) return [];
		return [polygon[0] as unknown[]];
	});
}

function parseFeature(feature: GeoJsonFeature): IsochroneBand | null {
	if (feature.type !== "Feature" || !isRecord(feature.properties)) return null;
	const minutes = contourMinutes(
		feature.properties.contour ?? feature.properties.minutes,
	);
	if (minutes === null) return null;
	const candidates = outerRings(feature.geometry);
	if (!candidates) return null;

	let largest: LngLat[] | null = null;
	let largestArea = -1;
	for (const candidate of candidates) {
		if (!Array.isArray(candidate)) continue;
		if (!candidate.every(validCoordinate)) continue;
		const normalized = candidate.map(
			(value) => [value[0], value[1]] as Coordinate,
		);
		const polygon = decimateRing(normalized);
		if (!polygon) continue;
		const area = ringArea(polygon.slice(0, -1));
		if (area > largestArea) {
			largestArea = area;
			largest = polygon;
		}
	}
	return largest ? { minutes, polygon: largest } : null;
}

/** Parse the GeoJSON response returned by a Valhalla-compatible service. */
export function parseValhallaIsochrones(
	json: unknown,
	origin: { lat: number; lng: number },
): IsochroneResult | null {
	if (!isRecord(json) || json.type !== "FeatureCollection") return null;
	if (!Array.isArray(json.features)) return null;

	const byMinutes = new Map<IsochroneBand["minutes"], IsochroneBand>();
	for (const value of json.features) {
		if (!isRecord(value)) continue;
		const band = parseFeature(value as GeoJsonFeature);
		if (band && !byMinutes.has(band.minutes)) byMinutes.set(band.minutes, band);
	}
	const bands = CONTOURS.map((minutes) => byMinutes.get(minutes)).filter(
		(band): band is IsochroneBand => band !== undefined,
	);
	if (bands.length !== CONTOURS.length) return null;
	return {
		origin: { lat: origin.lat, lng: origin.lng },
		mode: "network",
		provider: "valhalla",
		bands,
	};
}

function serviceUrl(): string | null {
	const configured = process.env.ISOCHRONE_URL?.trim();
	if (!configured) return null;
	try {
		const url = new URL(configured);
		if (url.username || url.password) return null;
		const localHttp =
			url.protocol === "http:" &&
			(url.hostname === "localhost" ||
				url.hostname === "127.0.0.1" ||
				url.hostname === "valhalla"); // compose service on the private network
		if (url.protocol !== "https:" && !localHttp) return null;
		return configured.replace(/\/$/, "");
	} catch {
		return null;
	}
}

export type Costing = "auto" | "truck";

// 40-ft container semi-trailer (Vietnam road limits: 4.2 m height, 40 t gross).
export const CONTAINER_TRUCK = {
	height: 4.2,
	width: 2.55,
	length: 16.5,
	weight: 40,
	axle_load: 10,
} as const;

// Fallback speeds when no routing engine is configured (labelled "simulated").
export const SIMULATED_SPEED_KMH: Record<Costing, number> = {
	auto: 25,
	truck: 45,
};
const SIMULATED_DETOUR = 1.3;

function costingBody(costing: Costing) {
	return costing === "truck"
		? { costing: "truck", costing_options: { truck: CONTAINER_TRUCK } }
		: { costing: "auto" };
}

/** Fetch road-network isochrones, falling back to the deterministic model. */
export async function fetchIsochrones(
	origin: { lat: number; lng: number },
	costing: Costing = "auto",
): Promise<IsochroneResult> {
	const baseUrl = serviceUrl();
	if (!baseUrl)
		return simulateIsochrones(origin, undefined, SIMULATED_SPEED_KMH[costing]);
	try {
		const response = await fetch(`${baseUrl}/isochrone`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				locations: [{ lat: origin.lat, lon: origin.lng }],
				...costingBody(costing),
				contours: CONTOURS.map((time) => ({ time })),
				polygons: true,
			}),
			signal: AbortSignal.timeout(6000),
		});
		if (!response.ok) throw new Error(`isochrone_http_${response.status}`);
		const parsed = parseValhallaIsochrones(await response.json(), origin);
		return (
			parsed ??
			simulateIsochrones(origin, undefined, SIMULATED_SPEED_KMH[costing])
		);
	} catch {
		return simulateIsochrones(origin, undefined, SIMULATED_SPEED_KMH[costing]);
	}
}

export type TravelTarget = {
	id: string;
	name: string;
	kind: string;
	lat: number;
	lng: number;
};
export type TravelTime = TravelTarget & {
	minutes: number | null;
	km: number | null;
};
export type TravelTimesResult = {
	mode: "network" | "simulated";
	provider: string;
	costing: Costing;
	rows: TravelTime[];
};

function straightKm(
	a: { lat: number; lng: number },
	b: { lat: number; lng: number },
) {
	const r = Math.PI / 180;
	const dLat = (b.lat - a.lat) * r;
	const dLng = (b.lng - a.lng) * r;
	const h =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
	return 2 * 6371.0088 * Math.asin(Math.sqrt(h));
}

export function simulateTravelTimes(
	origin: { lat: number; lng: number },
	targets: TravelTarget[],
	costing: Costing,
): TravelTimesResult {
	return {
		mode: "simulated",
		provider: "simulated-speed-model",
		costing,
		rows: targets.map((t) => {
			const km = straightKm(origin, t) * SIMULATED_DETOUR;
			return {
				...t,
				km: Math.round(km * 10) / 10,
				minutes: Math.round((km / SIMULATED_SPEED_KMH[costing]) * 60),
			};
		}),
	};
}

/** Parse a Valhalla /sources_to_targets response for a single source. */
export function parseValhallaMatrix(
	json: unknown,
	targets: TravelTarget[],
	costing: Costing,
): TravelTimesResult | null {
	const rows =
		isRecord(json) && Array.isArray(json.sources_to_targets)
			? json.sources_to_targets[0]
			: null;
	if (!Array.isArray(rows) || rows.length !== targets.length) return null;
	return {
		mode: "network",
		provider: "valhalla",
		costing,
		rows: targets.map((t, i) => {
			const cell = isRecord(rows[i]) ? rows[i] : {};
			const time = typeof cell.time === "number" ? cell.time : null;
			const distance = typeof cell.distance === "number" ? cell.distance : null;
			return {
				...t,
				minutes: time === null ? null : Math.round(time / 60),
				km: distance === null ? null : Math.round(distance * 10) / 10,
			};
		}),
	};
}

/** Road travel time from one origin to many targets (Valhalla matrix or simulated). */
export async function fetchTravelTimes(
	origin: { lat: number; lng: number },
	targets: TravelTarget[],
	costing: Costing = "truck",
): Promise<TravelTimesResult> {
	const baseUrl = serviceUrl();
	if (!baseUrl || targets.length === 0)
		return simulateTravelTimes(origin, targets, costing);
	try {
		const response = await fetch(`${baseUrl}/sources_to_targets`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				sources: [{ lat: origin.lat, lon: origin.lng }],
				targets: targets.map((t) => ({ lat: t.lat, lon: t.lng })),
				...costingBody(costing),
				units: "kilometers",
			}),
			signal: AbortSignal.timeout(8000),
		});
		if (!response.ok) throw new Error(`matrix_http_${response.status}`);
		return (
			parseValhallaMatrix(await response.json(), targets, costing) ??
			simulateTravelTimes(origin, targets, costing)
		);
	} catch {
		return simulateTravelTimes(origin, targets, costing);
	}
}
