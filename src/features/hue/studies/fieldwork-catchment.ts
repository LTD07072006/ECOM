/**
 * Walking-time catchment helper (5 / 10 / 15 min at 4.5 km/h) for `/hue/fieldwork`.
 *
 * Pure TypeScript module: no React, no DOM. Computes 3 nested walking polygons
 * on Huế's published `roads.geojson` via `computeLocalRoadWalkingIsochrone`,
 * falls back transparently to metric radius circles (375 m / 750 m / 1,125 m)
 * when the road layer is absent or no road is nearby, and assigns every
 * deduplicated POI / sample company to its single innermost ring so
 * `ring5 + ring10 + ring15 === total15` with zero double-counting.
 */

import {
	estimatePolygonAreaKm2,
	pointInGeoJsonGeometry,
} from "../compare-isochrone";
import { type IndustryKey, matchesIndustry } from "../competition";
import {
	computeLocalRoadWalkingIsochrone,
	LOCAL_WALKING_SPEED_KMH,
	type LocalWalkingIsochroneFailureReason,
	type LocalWalkingIsochroneOptions,
} from "../local-walking-isochrone";
import { radiusCircle } from "../map-tools";
import type { Data } from "../model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	pointProperties,
} from "../points";

export const FIELDWORK_CATCHMENT_MINUTES = [5, 10, 15] as const;
export type FieldworkCatchmentMinutes =
	(typeof FIELDWORK_CATCHMENT_MINUTES)[number];

export type FieldworkCatchmentMode = "walking-network" | "radius-fallback";

export type FieldworkCatchmentFallbackReason =
	| LocalWalkingIsochroneFailureReason
	| "invalid_origin";

export type CatchmentRingCounts = {
	competitors: number;
	schools: number;
	companies: number;
};

export type CatchmentRing = {
	minutes: FieldworkCatchmentMinutes;
	/** Equivalent metric radius in metres at 4.5 km/h (75 m/min): 375 / 750 / 1125. */
	radiusM: number;
	geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
	areaKm2: number;
	/** Unique features whose innermost containing ring is this ring (0–5, 5–10, 10–15). */
	incremental: CatchmentRingCounts;
	/** Prefix-sum counts up to this ring (≤5, ≤10, ≤15). */
	cumulative: CatchmentRingCounts;
};

export type FieldworkCatchmentResult = {
	mode: FieldworkCatchmentMode;
	speedKmh: number;
	origin: Coordinates;
	industry: IndustryKey;
	rings: [CatchmentRing, CatchmentRing, CatchmentRing];
	/** Exact unique total within 15 minutes (`ring5 + ring10 + ring15`). */
	total15: CatchmentRingCounts;
	poisLoaded: boolean;
	companiesLoaded: boolean;
	bridgesCrossed: string[];
	fallbackReason: FieldworkCatchmentFallbackReason | null;
	fallbackNotice: { vi: string; en: string } | null;
};

const METERS_PER_MINUTE = (LOCAL_WALKING_SPEED_KMH * 1000) / 60; // 75 m/min
const PREFILTER_MAX_KM = 2.0;

function emptyCounts(): CatchmentRingCounts {
	return { competitors: 0, schools: 0, companies: 0 };
}

function addCounts(
	a: CatchmentRingCounts,
	b: CatchmentRingCounts,
): CatchmentRingCounts {
	return {
		competitors: a.competitors + b.competitors,
		schools: a.schools + b.schools,
		companies: a.companies + b.companies,
	};
}

function isValidOrigin(origin: Coordinates | null | undefined): boolean {
	return Boolean(
		origin &&
			Number.isFinite(origin.lon) &&
			Number.isFinite(origin.lat) &&
			origin.lon >= -180 &&
			origin.lon <= 180 &&
			origin.lat >= -90 &&
			origin.lat <= 90,
	);
}

function buildFallbackNotice(reason: FieldworkCatchmentFallbackReason): {
	vi: string;
	en: string;
} {
	if (reason === "roads_missing") {
		return {
			vi: "Chưa tải lớp đường nên tạm hiển thị vòng bán kính ước lượng (375 m / 750 m / 1.125 m ở 4,5 km/h), không phải vùng đi bộ theo mạng đường.",
			en: "Roads layer is not loaded — showing estimated radius rings (375 m / 750 m / 1,125 m at 4.5 km/h) instead of street-network walking polygons.",
		};
	}
	return {
		vi: "Chưa tạo được vùng đi bộ theo mạng đường tại ghim này — tạm hiển thị vòng bán kính ước lượng (375 m / 750 m / 1.125 m ở 4,5 km/h).",
		en: "Could not build a street-network walking polygon at this pin — showing estimated radius rings (375 m / 750 m / 1,125 m at 4.5 km/h).",
	};
}

function innermostRingIndex(
	coords: Coordinates,
	origin: Coordinates,
	geometries: readonly [
		GeoJSON.Polygon | GeoJSON.MultiPolygon | null,
		GeoJSON.Polygon | GeoJSON.MultiPolygon | null,
		GeoJSON.Polygon | GeoJSON.MultiPolygon | null,
	],
): 0 | 1 | 2 | -1 {
	if (distanceKm(origin, coords) > PREFILTER_MAX_KM) return -1;
	if (geometries[0] && pointInGeoJsonGeometry(coords, geometries[0])) return 0;
	if (geometries[1] && pointInGeoJsonGeometry(coords, geometries[1])) return 1;
	if (geometries[2] && pointInGeoJsonGeometry(coords, geometries[2])) return 2;
	return -1;
}

/**
 * Computes the 5 / 10 / 15 minute walking catchment around `origin` for
 * `/hue/fieldwork`, with single-pass innermost-ring deduplicated counting for
 * competitors, schools, and published sample companies.
 */
export function computeFieldworkCatchment(
	data: Pick<Data, "roads" | "pois" | "companies"> | Data,
	origin: Coordinates,
	industry: IndustryKey,
	options?: LocalWalkingIsochroneOptions,
): FieldworkCatchmentResult {
	const valid = isValidOrigin(origin);
	const hasRoads = Boolean(data.roads?.features?.length);

	let mode: FieldworkCatchmentMode = "radius-fallback";
	let fallbackReason: FieldworkCatchmentFallbackReason | null = !valid
		? "invalid_origin"
		: !hasRoads
			? "roads_missing"
			: null;
	let fallbackNotice: { vi: string; en: string } | null = null;
	const bridgesSet = new Set<string>();

	const geometries: [
		GeoJSON.Polygon | GeoJSON.MultiPolygon | null,
		GeoJSON.Polygon | GeoJSON.MultiPolygon | null,
		GeoJSON.Polygon | GeoJSON.MultiPolygon | null,
	] = [null, null, null];
	const areas: [number, number, number] = [0, 0, 0];

	if (valid && hasRoads) {
		const iso5 = computeLocalRoadWalkingIsochrone(data, origin, 5, options);
		const iso10 = computeLocalRoadWalkingIsochrone(data, origin, 10, options);
		const iso15 = computeLocalRoadWalkingIsochrone(data, origin, 15, options);

		if (iso5.ok && iso10.ok && iso15.ok) {
			mode = "walking-network";
			fallbackReason = null;
			geometries[0] = iso5.geometry;
			geometries[1] = iso10.geometry;
			geometries[2] = iso15.geometry;
			areas[0] = iso5.areaKm2;
			areas[1] = iso10.areaKm2;
			areas[2] = iso15.areaKm2;
			for (const b of iso5.bridgesCrossed) bridgesSet.add(b);
			for (const b of iso10.bridgesCrossed) bridgesSet.add(b);
			for (const b of iso15.bridgesCrossed) bridgesSet.add(b);
		} else {
			fallbackReason = !iso5.ok
				? iso5.reason
				: !iso10.ok
					? iso10.reason
					: !iso15.ok
						? iso15.reason
						: "empty_polygon";
		}
	}

	if (mode === "radius-fallback") {
		const reason: FieldworkCatchmentFallbackReason =
			fallbackReason ?? "roads_missing";
		fallbackReason = reason;
		fallbackNotice = buildFallbackNotice(reason);
		if (valid) {
			FIELDWORK_CATCHMENT_MINUTES.forEach((minutes, index) => {
				const radiusKm = (minutes * METERS_PER_MINUTE) / 1000;
				const circle = radiusCircle(origin, radiusKm);
				const geom = circle?.geometry ?? null;
				geometries[index] = geom;
				areas[index] = geom ? estimatePolygonAreaKm2(geom) : 0;
			});
		}
	}

	const incremental: [
		CatchmentRingCounts,
		CatchmentRingCounts,
		CatchmentRingCounts,
	] = [emptyCounts(), emptyCounts(), emptyCounts()];

	if (valid) {
		const seenPoiIds = new Set<string>();
		for (const feature of data.pois?.features ?? []) {
			const coords = coordinatesOf(feature);
			if (!coords) continue;
			const props = pointProperties(feature);
			if (props.id) {
				if (seenPoiIds.has(props.id)) continue;
				seenPoiIds.add(props.id);
			}
			const ringIdx = innermostRingIndex(coords, origin, geometries);
			if (ringIdx === -1) continue;
			const bucket = incremental[ringIdx];
			if (matchesIndustry(feature, industry)) {
				bucket.competitors += 1;
			}
			if (matchesIndustry(feature, "school")) {
				bucket.schools += 1;
			}
		}

		const seenCompanyIds = new Set<string>();
		for (const feature of data.companies?.features ?? []) {
			const props = pointProperties(feature);
			if (!props.sample) continue;
			const coords = coordinatesOf(feature);
			if (!coords) continue;
			if (props.id) {
				if (seenCompanyIds.has(props.id)) continue;
				seenCompanyIds.add(props.id);
			}
			const ringIdx = innermostRingIndex(coords, origin, geometries);
			if (ringIdx === -1) continue;
			incremental[ringIdx].companies += 1;
		}
	}

	const cum0 = { ...incremental[0] };
	const cum1 = addCounts(cum0, incremental[1]);
	const cum2 = addCounts(cum1, incremental[2]);
	const cumulatives: [
		CatchmentRingCounts,
		CatchmentRingCounts,
		CatchmentRingCounts,
	] = [cum0, cum1, cum2];

	const rings: [CatchmentRing, CatchmentRing, CatchmentRing] = [
		{
			minutes: 5,
			radiusM: Math.round(5 * METERS_PER_MINUTE),
			geometry: geometries[0],
			areaKm2: areas[0],
			incremental: incremental[0],
			cumulative: cumulatives[0],
		},
		{
			minutes: 10,
			radiusM: Math.round(10 * METERS_PER_MINUTE),
			geometry: geometries[1],
			areaKm2: areas[1],
			incremental: incremental[1],
			cumulative: cumulatives[1],
		},
		{
			minutes: 15,
			radiusM: Math.round(15 * METERS_PER_MINUTE),
			geometry: geometries[2],
			areaKm2: areas[2],
			incremental: incremental[2],
			cumulative: cumulatives[2],
		},
	];

	return {
		mode,
		speedKmh: LOCAL_WALKING_SPEED_KMH,
		origin,
		industry,
		rings,
		total15: { ...cum2 },
		poisLoaded: Boolean(data.pois),
		companiesLoaded: Boolean(data.companies),
		bridgesCrossed: Array.from(bridgesSet).sort((a, b) =>
			a.localeCompare(b, "vi"),
		),
		fallbackReason,
		fallbackNotice,
	};
}
