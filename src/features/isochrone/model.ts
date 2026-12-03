/** Average urban travel speed used by the deterministic fallback model. */
export const AVERAGE_SPEED_KMH = 25;

/** Multiplier which accounts for roads not following a straight-line route. */
export const DETOUR_FACTOR = 1.3;

const EARTH_RADIUS_KM = 6371.0088;
const DEGREES_PER_RADIAN = 180 / Math.PI;
const VERTEX_COUNT = 36;

type Coordinate = { lat: number; lng: number };

export type LngLat = [number, number];

export type IsochroneBand = {
	minutes: 10 | 20 | 30;
	polygon: LngLat[];
};

export type IsochroneResult = {
	origin: { lat: number; lng: number };
	mode: "network" | "simulated";
	provider: string;
	bands: IsochroneBand[];
};

type IsochroneFeature = {
	type: "Feature";
	properties: {
		minutes: IsochroneBand["minutes"];
		mode: IsochroneResult["mode"];
		provider: string;
	};
	geometry: {
		type: "Polygon";
		coordinates: LngLat[][];
	};
};

export type IsochroneGeoJson = {
	type: "FeatureCollection";
	features: IsochroneFeature[];
};

function hashString(value: string): number {
	let hash = 2166136261;
	for (let index = 0; index < value.length; index += 1) {
		hash ^= value.charCodeAt(index);
		hash = Math.imul(hash, 16777619) >>> 0;
	}
	return hash >>> 0;
}

function originPhases(origin: Coordinate): [number, number, number] {
	const roundedLat = Math.round(origin.lat * 100000) / 100000;
	const roundedLng = Math.round(origin.lng * 100000) / 100000;
	const key = `${roundedLat.toFixed(5)},${roundedLng.toFixed(5)}`;
	const toPhase = (value: number) => (value / 4294967296) * Math.PI * 2;
	return [
		toPhase(hashString(key)),
		toPhase(hashString(`${key}:second`)),
		toPhase(hashString(`${key}:third`)),
	];
}

function radialIrregularity(
	theta: number,
	phases: [number, number, number],
): number {
	const value =
		0.95 +
		0.1 * Math.sin(theta + phases[0]) +
		0.04 * Math.sin(2 * theta + phases[1]) +
		0.01 * Math.cos(3 * theta + phases[2]);
	return Math.max(0.75, Math.min(1.15, value));
}

function makeBand(
	origin: Coordinate,
	minutes: 10 | 20 | 30,
	phases: [number, number, number],
	speedKmh: number = AVERAGE_SPEED_KMH,
): IsochroneBand {
	const longitudeScale = Math.max(
		0.01,
		Math.abs(Math.cos((origin.lat * Math.PI) / 180)),
	);
	const radiusAtMinutes = (speedKmh * (minutes / 60)) / DETOUR_FACTOR;
	const polygon: LngLat[] = [];

	for (let index = 0; index < VERTEX_COUNT; index += 1) {
		const theta = (index / VERTEX_COUNT) * Math.PI * 2;
		const radiusKm = radiusAtMinutes * radialIrregularity(theta, phases);
		const eastKm = radiusKm * Math.cos(theta);
		const northKm = radiusKm * Math.sin(theta);
		const latitude =
			origin.lat + (northKm / EARTH_RADIUS_KM) * DEGREES_PER_RADIAN;
		const longitude =
			origin.lng +
			(eastKm / (EARTH_RADIUS_KM * longitudeScale)) * DEGREES_PER_RADIAN;
		polygon.push([longitude, latitude]);
	}

	polygon.push(polygon[0]);
	return { minutes, polygon };
}

/** Build deterministic, irregular travel-time rings around an origin. */
export function simulateIsochrones(
	origin: { lat: number; lng: number },
	minutes: (10 | 20 | 30)[] = [10, 20, 30],
	speedKmh: number = AVERAGE_SPEED_KMH,
): IsochroneResult {
	const phases = originPhases(origin);
	return {
		origin: { lat: origin.lat, lng: origin.lng },
		mode: "simulated",
		provider: "simulated-speed-model",
		bands: minutes.map((bandMinutes) =>
			makeBand(origin, bandMinutes, phases, speedKmh),
		),
	};
}

function pointOnSegment(point: LngLat, start: LngLat, end: LngLat): boolean {
	const cross =
		(point[1] - start[1]) * (end[0] - start[0]) -
		(point[0] - start[0]) * (end[1] - start[1]);
	if (Math.abs(cross) > 1e-10) return false;

	return (
		point[0] >= Math.min(start[0], end[0]) - 1e-10 &&
		point[0] <= Math.max(start[0], end[0]) + 1e-10 &&
		point[1] >= Math.min(start[1], end[1]) - 1e-10 &&
		point[1] <= Math.max(start[1], end[1]) + 1e-10
	);
}

/** Test a [longitude, latitude] point using the ray-casting algorithm. */
export function pointInPolygon(point: LngLat, ring: LngLat[]): boolean {
	if (ring.length < 3) return false;

	let inside = false;
	const closed =
		ring.length > 1 &&
		ring[0][0] === ring[ring.length - 1][0] &&
		ring[0][1] === ring[ring.length - 1][1];
	const edgeCount = closed ? ring.length - 1 : ring.length;

	for (
		let index = 0, previous = edgeCount - 1;
		index < edgeCount;
		previous = index++
	) {
		const currentPoint = ring[index];
		const previousPoint = ring[previous];
		if (pointOnSegment(point, previousPoint, currentPoint)) return true;

		const crossesLatitude =
			currentPoint[1] > point[1] !== previousPoint[1] > point[1];
		if (crossesLatitude) {
			const crossingLongitude =
				((previousPoint[0] - currentPoint[0]) * (point[1] - currentPoint[1])) /
					(previousPoint[1] - currentPoint[1]) +
				currentPoint[0];
			if (point[0] < crossingLongitude) inside = !inside;
		}
	}

	return inside;
}

/** Count items cumulatively in ascending travel-time bands. */
export function countWithinBands<T extends { lat: number; lng: number }>(
	bands: IsochroneBand[],
	items: T[],
): { minutes: number; count: number; items: T[] }[] {
	const sortedBands = [...bands].sort(
		(left, right) => left.minutes - right.minutes,
	);
	const firstContainingBand = new Map<T, number>();

	for (const item of items) {
		for (const band of sortedBands) {
			if (pointInPolygon([item.lng, item.lat], band.polygon)) {
				firstContainingBand.set(item, band.minutes);
				break;
			}
		}
	}

	return sortedBands.map((band) => {
		const contained = items.filter((item) => {
			const firstMinutes = firstContainingBand.get(item);
			return firstMinutes !== undefined && firstMinutes <= band.minutes;
		});
		return { minutes: band.minutes, count: contained.length, items: contained };
	});
}

/** Calculate area using an equirectangular projection around the centroid. */
export function polygonAreaKm2(ring: LngLat[]): number {
	if (ring.length < 3) return 0;
	const closed =
		ring.length > 1 &&
		ring[0][0] === ring[ring.length - 1][0] &&
		ring[0][1] === ring[ring.length - 1][1];
	const pointCount = closed ? ring.length - 1 : ring.length;
	if (pointCount < 3) return 0;

	let centroidLng = 0;
	let centroidLat = 0;
	for (let index = 0; index < pointCount; index += 1) {
		centroidLng += ring[index][0];
		centroidLat += ring[index][1];
	}
	centroidLng /= pointCount;
	centroidLat /= pointCount;

	const latitudeScale = Math.cos((centroidLat * Math.PI) / 180);
	let twiceArea = 0;
	for (let index = 0; index < pointCount; index += 1) {
		const next = (index + 1) % pointCount;
		const x1 =
			(((ring[index][0] - centroidLng) * Math.PI) / 180) * latitudeScale;
		const y1 = ((ring[index][1] - centroidLat) * Math.PI) / 180;
		const x2 =
			(((ring[next][0] - centroidLng) * Math.PI) / 180) * latitudeScale;
		const y2 = ((ring[next][1] - centroidLat) * Math.PI) / 180;
		twiceArea += x1 * y2 - x2 * y1;
	}

	return (Math.abs(twiceArea) / 2) * EARTH_RADIUS_KM * EARTH_RADIUS_KM;
}

/** Return southwest and northeast corners enclosing all band polygons. */
export function bandBounds(
	bands: IsochroneBand[],
): [[number, number], [number, number]] {
	const points = bands.flatMap((band) => band.polygon);
	if (points.length === 0)
		return [
			[0, 0],
			[0, 0],
		];

	let minLng = points[0][0];
	let minLat = points[0][1];
	let maxLng = points[0][0];
	let maxLat = points[0][1];
	for (const [lng, lat] of points.slice(1)) {
		minLng = Math.min(minLng, lng);
		minLat = Math.min(minLat, lat);
		maxLng = Math.max(maxLng, lng);
		maxLat = Math.max(maxLat, lat);
	}
	return [
		[minLng, minLat],
		[maxLng, maxLat],
	];
}

/** Convert an isochrone result to GeoJSON, largest ring first. */
export function toGeoJson(result: IsochroneResult): IsochroneGeoJson {
	const bands = [...result.bands].sort(
		(left, right) => right.minutes - left.minutes,
	);
	return {
		type: "FeatureCollection",
		features: bands.map((band) => ({
			type: "Feature",
			properties: {
				minutes: band.minutes,
				mode: result.mode,
				provider: result.provider,
			},
			geometry: {
				type: "Polygon",
				coordinates: [band.polygon],
			},
		})),
	};
}
