/**
 * Strict walking-time isochrone engine for `/hue/compare` (P1.4).
 *
 * Pure module: no React, no DOM. Strictly separates radius mode from walking
 * time mode (5 / 10 / 15 min), rejects fallback geodesic circles, supports real
 * Polygon (with holes) and MultiPolygon geometries, counts POIs & sample
 * companies strictly inside the polygon, estimates areas & pairwise overlap,
 * and NEVER reuses 500 m radius percentile scores.
 */

import { type IndustryKey, matchesIndustry } from "./competition";
import { type Coordinates, coordinatesOf, pointProperties } from "./points";

/* --------------------------------------------------------------- constants */

export const WALKING_ISOCHRONE_MINUTES = [5, 10, 15] as const;
export type WalkingIsochroneMinutes =
	(typeof WALKING_ISOCHRONE_MINUTES)[number];

export const WALKING_ISOCHRONE_TIMEOUT_MS = 6_000;

export const WALKING_SCORING_NOTE = {
	vi: "Chưa có bộ chuẩn theo thời gian đi bộ — chỉ hiển thị số liệu thô",
	en: "No walking-time benchmark yet — displaying raw figures only",
} as const;

export type CompareCatchmentMode =
	| { kind: "radius"; radiusKm: number }
	| { kind: "walking"; minutes: WalkingIsochroneMinutes };

export function isWalkingIsochroneMinutes(
	value: number,
): value is WalkingIsochroneMinutes {
	return (WALKING_ISOCHRONE_MINUTES as readonly number[]).includes(value);
}

/* -------------------------------------------------------------------- types */

export type WalkingIsochroneErrorCode =
	| "invalid_point"
	| "invalid_minutes"
	| "routing_unconfigured"
	| "routing_unavailable"
	| "fallback_rejected"
	| "empty_polygon"
	| "rate_limited"
	| "timeout"
	| "aborted"
	| "network_error";

export type WalkingIsochroneAvailability = {
	configured: boolean;
	provider: "valhalla" | "none";
	source: "valhalla" | "none";
	reachable: boolean;
};

export type WalkingIsochroneSuccess = {
	ok: true;
	source: "valhalla";
	costing: "pedestrian";
	minutes: WalkingIsochroneMinutes;
	origin: Coordinates;
	geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon;
	areaKm2: number;
	note: { vi: string; en: string };
	/** Walking isochrones NEVER reuse 500 m radius percentile benchmarks. */
	percentileScore: null;
	scoringNote: { vi: string; en: string };
};

export type WalkingIsochroneFailure = {
	ok: false;
	code: WalkingIsochroneErrorCode;
	configured?: boolean;
	retryAfterSeconds?: number | null;
	message: { vi: string; en: string };
	percentileScore: null;
	scoringNote: { vi: string; en: string };
};

export type WalkingIsochroneFetchResult =
	| WalkingIsochroneSuccess
	| WalkingIsochroneFailure;

export type FetchStrictWalkingIsochroneOptions = {
	signal?: AbortSignal;
	fetchImpl?: typeof fetch;
	timeoutMs?: number;
	baseUrl?: string;
};

/* ----------------------------------------------------------------- geometry */

const BOUNDARY_EPS = 1e-12;

function isValidCoord(point: Coordinates | null | undefined): boolean {
	return Boolean(
		point &&
			Number.isFinite(point.lon) &&
			Number.isFinite(point.lat) &&
			point.lon >= -180 &&
			point.lon <= 180 &&
			point.lat >= -90 &&
			point.lat <= 90,
	);
}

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

function isValidRing(ring: unknown): ring is GeoJSON.Position[] {
	return Array.isArray(ring) && ring.length >= 4 && ring.every(isValidPosition);
}

function isValidPolygonGeometry(
	geometry: unknown,
): geometry is GeoJSON.Polygon | GeoJSON.MultiPolygon {
	if (!geometry || typeof geometry !== "object") return false;
	const candidate = geometry as { type?: unknown; coordinates?: unknown };
	if (candidate.type === "Polygon") {
		return (
			Array.isArray(candidate.coordinates) &&
			candidate.coordinates.length > 0 &&
			candidate.coordinates.every(isValidRing)
		);
	}
	if (candidate.type === "MultiPolygon") {
		return (
			Array.isArray(candidate.coordinates) &&
			candidate.coordinates.length > 0 &&
			candidate.coordinates.every(
				(poly) =>
					Array.isArray(poly) && poly.length > 0 && poly.every(isValidRing),
			)
		);
	}
	return false;
}

function pointOnSegment(
	px: number,
	py: number,
	ax: number,
	ay: number,
	bx: number,
	by: number,
): boolean {
	const dx = bx - ax;
	const dy = by - ay;
	const lenSq = dx * dx + dy * dy;
	if (lenSq <= BOUNDARY_EPS * BOUNDARY_EPS) {
		return Math.hypot(px - ax, py - ay) <= BOUNDARY_EPS;
	}
	const cross = (py - ay) * dx - (px - ax) * dy;
	if (Math.abs(cross) > BOUNDARY_EPS * Math.sqrt(lenSq)) return false;
	const dot = (px - ax) * dx + (py - ay) * dy;
	return dot >= -BOUNDARY_EPS && dot <= lenSq + BOUNDARY_EPS;
}

/**
 * Ray-casting containment test for a single linear ring. Points lying directly
 * on a ring edge or vertex are treated as contained.
 */
export function pointInRing(
	point: Coordinates,
	ring: readonly GeoJSON.Position[],
): boolean {
	if (!isValidCoord(point) || ring.length < 3) return false;
	const px = point.lon;
	const py = point.lat;
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
		const xi = ring[i]?.[0];
		const yi = ring[i]?.[1];
		const xj = ring[j]?.[0];
		const yj = ring[j]?.[1];
		if (
			typeof xi !== "number" ||
			typeof yi !== "number" ||
			typeof xj !== "number" ||
			typeof yj !== "number"
		) {
			return false;
		}
		if (pointOnSegment(px, py, xi, yi, xj, yj)) return true;
		const intersects =
			yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
		if (intersects) inside = !inside;
	}
	return inside;
}

/**
 * Containment test for a GeoJSON Polygon (`rings[0]` outer shell, `rings[1..]`
 * inner holes). A point inside any inner hole is strictly excluded.
 */
export function pointInPolygonWithHoles(
	point: Coordinates,
	rings: readonly GeoJSON.Position[][],
): boolean {
	if (!rings.length || !pointInRing(point, rings[0])) return false;
	for (let hole = 1; hole < rings.length; hole += 1) {
		if (pointInRing(point, rings[hole])) return false;
	}
	return true;
}

/**
 * Containment test supporting both `Polygon` (with inner holes) and
 * `MultiPolygon` GeoJSON geometries.
 */
export function pointInGeoJsonGeometry(
	point: Coordinates,
	geometry: GeoJSON.Geometry | null | undefined,
): boolean {
	if (!geometry || !isValidCoord(point)) return false;
	if (geometry.type === "Polygon") {
		return pointInPolygonWithHoles(point, geometry.coordinates);
	}
	if (geometry.type === "MultiPolygon") {
		return geometry.coordinates.some((poly) =>
			pointInPolygonWithHoles(point, poly),
		);
	}
	return false;
}

/* ----------------------------------------------------------- area & overlap */

type BBox = {
	minLon: number;
	minLat: number;
	maxLon: number;
	maxLat: number;
};

/** WGS84 local ellipsoidal metre-per-degree factors at latitude `latDeg`. */
function metresPerDegreeAt(latDeg: number): {
	mPerDegLon: number;
	mPerDegLat: number;
} {
	const rad = (latDeg * Math.PI) / 180;
	const mPerDegLat =
		111_132.92 - 559.82 * Math.cos(2 * rad) + 1.175 * Math.cos(4 * rad);
	const mPerDegLon = 111_412.84 * Math.cos(rad) - 93.5 * Math.cos(3 * rad);
	return {
		mPerDegLon: Math.max(0, mPerDegLon),
		mPerDegLat: Math.max(0, mPerDegLat),
	};
}

function geometryBBox(
	geometry: GeoJSON.Geometry | null | undefined,
): BBox | null {
	if (!geometry) return null;
	const polygons: GeoJSON.Position[][][] =
		geometry.type === "Polygon"
			? [geometry.coordinates]
			: geometry.type === "MultiPolygon"
				? geometry.coordinates
				: [];
	if (!polygons.length) return null;

	let minLon = Number.POSITIVE_INFINITY;
	let minLat = Number.POSITIVE_INFINITY;
	let maxLon = Number.NEGATIVE_INFINITY;
	let maxLat = Number.NEGATIVE_INFINITY;

	for (const polygon of polygons) {
		const outer = polygon[0];
		if (!outer) continue;
		for (const pos of outer) {
			const lon = pos[0];
			const lat = pos[1];
			if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
			if (lon < minLon) minLon = lon;
			if (lon > maxLon) maxLon = lon;
			if (lat < minLat) minLat = lat;
			if (lat > maxLat) maxLat = lat;
		}
	}

	if (
		!Number.isFinite(minLon) ||
		!Number.isFinite(minLat) ||
		!Number.isFinite(maxLon) ||
		!Number.isFinite(maxLat)
	) {
		return null;
	}
	return { minLon, minLat, maxLon, maxLat };
}

function ringAreaKm2(
	ring: readonly GeoJSON.Position[],
	refLon: number,
	refLat: number,
	mPerDegLon: number,
	mPerDegLat: number,
): number {
	if (ring.length < 3) return 0;
	let twiceAreaM2 = 0;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
		const x1 = (ring[j][0] - refLon) * mPerDegLon;
		const y1 = (ring[j][1] - refLat) * mPerDegLat;
		const x2 = (ring[i][0] - refLon) * mPerDegLon;
		const y2 = (ring[i][1] - refLat) * mPerDegLat;
		twiceAreaM2 += x1 * y2 - x2 * y1;
	}
	return Math.abs(twiceAreaM2) / 2_000_000;
}

/**
 * Estimates surface area in km² of a GeoJSON `Polygon` (subtracting inner
 * holes) or `MultiPolygon` using local WGS84 equal-area projection around the
 * geometry's reference latitude.
 */
export function estimatePolygonAreaKm2(
	geometry: GeoJSON.Geometry | null | undefined,
): number {
	if (!geometry) return 0;
	const bbox = geometryBBox(geometry);
	if (!bbox) return 0;
	const refLon = (bbox.minLon + bbox.maxLon) / 2;
	const refLat = (bbox.minLat + bbox.maxLat) / 2;
	const { mPerDegLon, mPerDegLat } = metresPerDegreeAt(refLat);

	const polygons: GeoJSON.Position[][][] =
		geometry.type === "Polygon"
			? [geometry.coordinates]
			: geometry.type === "MultiPolygon"
				? geometry.coordinates
				: [];

	let totalKm2 = 0;
	for (const rings of polygons) {
		if (!rings.length) continue;
		const outer = ringAreaKm2(rings[0], refLon, refLat, mPerDegLon, mPerDegLat);
		let holes = 0;
		for (let h = 1; h < rings.length; h += 1) {
			holes += ringAreaKm2(rings[h], refLon, refLat, mPerDegLon, mPerDegLat);
		}
		totalKm2 += Math.max(0, outer - holes);
	}
	return Number.isFinite(totalKm2) ? totalKm2 : 0;
}

export type IsochroneOverlapResult = {
	areaAKm2: number;
	areaBKm2: number;
	overlapAreaKm2: number;
	unionAreaKm2: number;
	/** Overlap as a ratio (0..1) of A's own walking catchment area. */
	shareOfA: number;
	/** Overlap as a ratio (0..1) of B's own walking catchment area. */
	shareOfB: number;
	/** Overlap as a percentage (0..100) of A's own walking catchment area. */
	percentOfA: number;
	/** Overlap as a percentage (0..100) of B's own walking catchment area. */
	percentOfB: number;
	/** Intersection-over-union ratio (0..1). */
	jaccard: number;
	overlaps: boolean;
};

/**
 * Computes pairwise catchment overlap between two walking polygons (supporting
 * concave shapes, holes, and MultiPolygons) via high-resolution deterministic
 * cell sampling over their bounding-box intersection.
 */
export function computeIsochroneOverlap(
	geomA: GeoJSON.Geometry | null | undefined,
	geomB: GeoJSON.Geometry | null | undefined,
	options?: { gridSize?: number },
): IsochroneOverlapResult {
	const areaAKm2 = estimatePolygonAreaKm2(geomA);
	const areaBKm2 = estimatePolygonAreaKm2(geomB);

	const emptyResult = (): IsochroneOverlapResult => ({
		areaAKm2,
		areaBKm2,
		overlapAreaKm2: 0,
		unionAreaKm2: areaAKm2 + areaBKm2,
		shareOfA: 0,
		shareOfB: 0,
		percentOfA: 0,
		percentOfB: 0,
		jaccard: 0,
		overlaps: false,
	});

	if (!geomA || !geomB || areaAKm2 <= 0 || areaBKm2 <= 0) {
		return emptyResult();
	}

	if (geomA === geomB) {
		return {
			areaAKm2,
			areaBKm2,
			overlapAreaKm2: areaAKm2,
			unionAreaKm2: areaAKm2,
			shareOfA: 1,
			shareOfB: 1,
			percentOfA: 100,
			percentOfB: 100,
			jaccard: 1,
			overlaps: true,
		};
	}

	const bboxA = geometryBBox(geomA);
	const bboxB = geometryBBox(geomB);
	if (!bboxA || !bboxB) return emptyResult();

	const minLon = Math.max(bboxA.minLon, bboxB.minLon);
	const maxLon = Math.min(bboxA.maxLon, bboxB.maxLon);
	const minLat = Math.max(bboxA.minLat, bboxB.minLat);
	const maxLat = Math.min(bboxA.maxLat, bboxB.maxLat);

	if (maxLon <= minLon || maxLat <= minLat) {
		return emptyResult();
	}

	const requested = options?.gridSize ?? 96;
	const gridSize = Number.isInteger(requested)
		? Math.min(256, Math.max(16, requested))
		: 96;

	const refLat = (minLat + maxLat) / 2;
	const { mPerDegLon, mPerDegLat } = metresPerDegreeAt(refLat);
	const widthKm = ((maxLon - minLon) * mPerDegLon) / 1000;
	const heightKm = ((maxLat - minLat) * mPerDegLat) / 1000;
	const cellAreaKm2 = (widthKm * heightKm) / (gridSize * gridSize);

	const dLon = (maxLon - minLon) / gridSize;
	const dLat = (maxLat - minLat) / gridSize;

	let insideCount = 0;
	for (let row = 0; row < gridSize; row += 1) {
		const lat = minLat + (row + 0.5) * dLat;
		for (let col = 0; col < gridSize; col += 1) {
			const lon = minLon + (col + 0.5) * dLon;
			const pt = { lon, lat };
			if (
				pointInGeoJsonGeometry(pt, geomA) &&
				pointInGeoJsonGeometry(pt, geomB)
			) {
				insideCount += 1;
			}
		}
	}

	const rawOverlap = insideCount * cellAreaKm2;
	const overlapAreaKm2 = Math.min(rawOverlap, areaAKm2, areaBKm2);
	const unionAreaKm2 = Math.max(0, areaAKm2 + areaBKm2 - overlapAreaKm2);
	const shareOfA = areaAKm2 > 0 ? Math.min(1, overlapAreaKm2 / areaAKm2) : 0;
	const shareOfB = areaBKm2 > 0 ? Math.min(1, overlapAreaKm2 / areaBKm2) : 0;
	const jaccard =
		unionAreaKm2 > 0 ? Math.min(1, overlapAreaKm2 / unionAreaKm2) : 0;

	return {
		areaAKm2,
		areaBKm2,
		overlapAreaKm2,
		unionAreaKm2,
		shareOfA,
		shareOfB,
		percentOfA: shareOfA * 100,
		percentOfB: shareOfB * 100,
		jaccard,
		overlaps: overlapAreaKm2 > 0,
	};
}

/* --------------------------------------------------------- feature counting */

export type IsochroneFeatureList =
	| GeoJSON.FeatureCollection
	| readonly GeoJSON.Feature[]
	| null
	| undefined;

export type IsochroneCountInput =
	| IsochroneFeatureList
	| {
			pois?: IsochroneFeatureList;
			companies?: IsochroneFeatureList;
			industry?: IndustryKey;
			excludeIds?: ReadonlySet<string> | readonly string[];
	  };

export type IsochroneFeatureCounts = {
	/** All POI records strictly inside the walking polygon. */
	pois: number;
	/** Named POI records strictly inside the walking polygon. */
	namedPois: number;
	/** Industry-matching POIs inside the polygon (excluding `excludeIds`). */
	competitors: number;
	/** Published sample companies strictly inside the polygon (review-only excluded). */
	companies: number;
	/** Matched competitor POI IDs (deduplicated). */
	matchedPoiIds: string[];
	/** Matched sample company IDs (deduplicated). */
	matchedCompanyIds: string[];
	/** Explicitly null: NEVER reuses 500 m radius percentile scores. */
	percentileScore: null;
	scoringNote: { vi: string; en: string };
};

function unwrapFeatures(
	list: IsochroneFeatureList,
): readonly GeoJSON.Feature[] {
	if (!list) return [];
	if (Array.isArray(list)) return list;
	if ("features" in list && Array.isArray(list.features)) return list.features;
	return [];
}

function isStructuredInput(input: IsochroneCountInput): input is {
	pois?: IsochroneFeatureList;
	companies?: IsochroneFeatureList;
	industry?: IndustryKey;
	excludeIds?: ReadonlySet<string> | readonly string[];
} {
	if (!input || typeof input !== "object" || Array.isArray(input)) return false;
	return !("type" in input && input.type === "FeatureCollection");
}

/**
 * Counts POIs and published sample companies strictly inside a real walking
 * polygon. POIs and companies are NEVER summed together, review-only companies
 * are excluded, and `percentileScore` is always `null` with `WALKING_SCORING_NOTE`.
 */
export function countFeaturesInIsochrone(
	features: IsochroneCountInput,
	geometry: GeoJSON.Geometry | null | undefined,
): IsochroneFeatureCounts {
	const base: IsochroneFeatureCounts = {
		pois: 0,
		namedPois: 0,
		competitors: 0,
		companies: 0,
		matchedPoiIds: [],
		matchedCompanyIds: [],
		percentileScore: null,
		scoringNote: { ...WALKING_SCORING_NOTE },
	};

	if (!geometry) return base;

	const structured = isStructuredInput(features);
	const poiList = unwrapFeatures(structured ? features.pois : features);
	const companyList = unwrapFeatures(structured ? features.companies : null);
	const industry: IndustryKey = structured ? (features.industry ?? "") : "";
	const excluded = new Set<string>(
		structured && features.excludeIds ? Array.from(features.excludeIds) : [],
	);

	const seenPoiIds = new Set<string>();
	const seenCompanyIds = new Set<string>();

	for (const feature of poiList) {
		const coords = coordinatesOf(feature);
		if (!coords || !pointInGeoJsonGeometry(coords, geometry)) continue;
		const props = pointProperties(feature);
		if (props.id && seenPoiIds.has(props.id)) continue;
		if (props.id) seenPoiIds.add(props.id);

		base.pois += 1;
		if (props.name !== "") base.namedPois += 1;

		const isExcluded = Boolean(props.id && excluded.has(props.id));
		if (!isExcluded && matchesIndustry(feature, industry)) {
			base.competitors += 1;
			if (props.id) base.matchedPoiIds.push(props.id);
		}
	}

	for (const feature of companyList) {
		const props = pointProperties(feature);
		if (!props.sample) continue;
		const coords = coordinatesOf(feature);
		if (!coords || !pointInGeoJsonGeometry(coords, geometry)) continue;
		if (props.id && seenCompanyIds.has(props.id)) continue;
		if (props.id) seenCompanyIds.add(props.id);

		base.companies += 1;
		if (props.id) base.matchedCompanyIds.push(props.id);
	}

	return base;
}

/* ----------------------------------------------------------- strict fetching */

const errorMessages: Record<
	WalkingIsochroneErrorCode,
	{ vi: string; en: string }
> = {
	invalid_point: {
		vi: "Tọa độ điểm so sánh không hợp lệ.",
		en: "Invalid comparison site coordinates.",
	},
	invalid_minutes: {
		vi: "Chỉ hỗ trợ vùng đi bộ 5, 10 hoặc 15 phút.",
		en: "Only 5, 10, or 15-minute walking catchments are supported.",
	},
	routing_unconfigured: {
		vi: "Chưa cấu hình dịch vụ định tuyến đi bộ trên máy chủ — giữ nguyên chế độ bán kính.",
		en: "Server walking routing is not configured — stay in radius mode.",
	},
	routing_unavailable: {
		vi: "Dịch vụ định tuyến đi bộ tạm không phản hồi — không vẽ vòng tròn thay thế.",
		en: "Walking routing service is temporarily unavailable — no substitute circle drawn.",
	},
	fallback_rejected: {
		vi: "Phản hồi là vòng tròn ước lượng thay thế, không phải vùng đi bộ theo mạng đường nên đã bị từ chối.",
		en: "Response was a substitute geodesic circle rather than a street-network walking polygon and was rejected.",
	},
	empty_polygon: {
		vi: "Dịch vụ định tuyến trả về vùng đi bộ rỗng (ghim có thể quá xa mạng đường).",
		en: "Routing returned an empty walking polygon (pin may be too far from the street network).",
	},
	rate_limited: {
		vi: "Đã vượt giới hạn lượt gọi định tuyến tạm thời. Vui lòng thử lại sau ít giây.",
		en: "Walking routing rate limit reached. Please retry shortly.",
	},
	timeout: {
		vi: "Hết thời gian chờ phản hồi vùng đi bộ từ dịch vụ định tuyến.",
		en: "Walking isochrone request timed out.",
	},
	aborted: {
		vi: "Đã hủy yêu cầu vùng đi bộ do thay đổi lựa chọn.",
		en: "Walking isochrone request was cancelled.",
	},
	network_error: {
		vi: "Mất kết nối mạng khi tải vùng đi bộ. Bạn vẫn dùng được chế độ bán kính.",
		en: "Network error while loading walking isochrone. Radius mode remains available.",
	},
};

function makeFailure(
	code: WalkingIsochroneErrorCode,
	extra?: { configured?: boolean; retryAfterSeconds?: number | null },
): WalkingIsochroneFailure {
	return {
		ok: false,
		code,
		configured: extra?.configured,
		retryAfterSeconds: extra?.retryAfterSeconds,
		message: { ...errorMessages[code] },
		percentileScore: null,
		scoringNote: { ...WALKING_SCORING_NOTE },
	};
}

function normalizeOptions(
	signalOrOptions?: AbortSignal | FetchStrictWalkingIsochroneOptions,
): FetchStrictWalkingIsochroneOptions {
	if (!signalOrOptions) return {};
	if (
		typeof AbortSignal !== "undefined" &&
		signalOrOptions instanceof AbortSignal
	) {
		return { signal: signalOrOptions };
	}
	return signalOrOptions as FetchStrictWalkingIsochroneOptions;
}

function parseRetryAfter(header: string | null): number | null {
	if (!header) return null;
	const seconds = Number(header.trim());
	return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null;
}

/**
 * Probes `GET /api/hue/isochrone?check=1` so `/hue/compare` can hide or disable
 * live walking isochrone controls when Valhalla is unconfigured.
 */
export async function checkWalkingIsochroneAvailability(
	options: FetchStrictWalkingIsochroneOptions = {},
): Promise<WalkingIsochroneAvailability> {
	const fetchFn = options.fetchImpl ?? fetch;
	const timeoutMs = options.timeoutMs ?? WALKING_ISOCHRONE_TIMEOUT_MS;
	const baseUrl = (options.baseUrl ?? "").replace(/\/+$/, "");

	const controller = new AbortController();
	const onExternalAbort = () => controller.abort();
	options.signal?.addEventListener("abort", onExternalAbort, { once: true });
	const timer = setTimeout(() => controller.abort(), timeoutMs);

	try {
		const response = await fetchFn(`${baseUrl}/api/hue/isochrone?check=1`, {
			method: "GET",
			cache: "no-store",
			signal: controller.signal,
		});
		if (!response.ok) {
			return {
				configured: false,
				provider: "none",
				source: "none",
				reachable: false,
			};
		}
		const payload = (await response.json()) as {
			configured?: unknown;
			provider?: unknown;
			source?: unknown;
		};
		const configured = payload?.configured === true;
		return {
			configured,
			provider: configured ? "valhalla" : "none",
			source: configured ? "valhalla" : "none",
			reachable: true,
		};
	} catch {
		return {
			configured: false,
			provider: "none",
			source: "none",
			reachable: false,
		};
	} finally {
		clearTimeout(timer);
		options.signal?.removeEventListener("abort", onExternalAbort);
	}
}

/**
 * Fetches a strict real-polygon walking isochrone (5 / 10 / 15 min) from
 * `/api/hue/isochrone?strict=1`.
 *
 * - Handles timeout, HTTP 429 rate-limit, and caller `AbortSignal`.
 * - Strictly rejects any non-Valhalla / fallback circle payload (`source !== "valhalla"`).
 * - Rejects empty or zero-area polygons.
 * - Always returns `percentileScore: null` and `WALKING_SCORING_NOTE`.
 */
export async function fetchStrictWalkingIsochrone(
	point: Coordinates,
	minutes: WalkingIsochroneMinutes,
	signalOrOptions?: AbortSignal | FetchStrictWalkingIsochroneOptions,
): Promise<WalkingIsochroneFetchResult> {
	if (!isValidCoord(point)) return makeFailure("invalid_point");
	if (!isWalkingIsochroneMinutes(minutes)) {
		return makeFailure("invalid_minutes");
	}

	const options = normalizeOptions(signalOrOptions);
	if (options.signal?.aborted) return makeFailure("aborted");

	const fetchFn = options.fetchImpl ?? fetch;
	const timeoutMs = options.timeoutMs ?? WALKING_ISOCHRONE_TIMEOUT_MS;
	const baseUrl = (options.baseUrl ?? "").replace(/\/+$/, "");

	const controller = new AbortController();
	let timedOut = false;
	const onExternalAbort = () => controller.abort();
	options.signal?.addEventListener("abort", onExternalAbort, { once: true });
	const timer = setTimeout(() => {
		timedOut = true;
		controller.abort();
	}, timeoutMs);

	const query = new URLSearchParams({
		lon: String(point.lon),
		lat: String(point.lat),
		costing: "pedestrian",
		contours: String(minutes),
		strict: "1",
	});

	try {
		const response = await fetchFn(
			`${baseUrl}/api/hue/isochrone?${query.toString()}`,
			{
				method: "GET",
				cache: "no-store",
				signal: controller.signal,
			},
		);

		if (response.status === 429) {
			return makeFailure("rate_limited", {
				retryAfterSeconds: parseRetryAfter(response.headers.get("retry-after")),
			});
		}

		let payload: unknown = null;
		try {
			payload = await response.json();
		} catch {
			payload = null;
		}

		if (response.status === 503) {
			const record =
				payload && typeof payload === "object"
					? (payload as { configured?: unknown; error?: unknown })
					: null;
			if (
				record?.error === "routing_unconfigured" ||
				record?.configured === false
			) {
				return makeFailure("routing_unconfigured", { configured: false });
			}
			return makeFailure("routing_unavailable", {
				configured: record?.configured === true,
			});
		}

		if (!response.ok) {
			return makeFailure("routing_unavailable");
		}

		if (!payload || typeof payload !== "object") {
			return makeFailure("empty_polygon");
		}

		const data = payload as {
			source?: unknown;
			provider?: unknown;
			note?: { vi?: unknown; en?: unknown };
			geojson?: { type?: unknown; features?: unknown };
		};

		// Strict rejection of fallback circles or any non-Valhalla source.
		const effectiveSource = data.source ?? data.provider;
		if (effectiveSource !== "valhalla" || data.provider !== "valhalla") {
			return makeFailure("fallback_rejected");
		}

		const features =
			data.geojson?.type === "FeatureCollection" &&
			Array.isArray(data.geojson.features)
				? data.geojson.features
				: [];
		if (!features.length) {
			return makeFailure("empty_polygon");
		}

		let matchedFeature: {
			properties?: Record<string, unknown>;
			geometry?: unknown;
		} | null = null;

		for (const item of features) {
			if (!item || typeof item !== "object") continue;
			const feature = item as {
				properties?: Record<string, unknown>;
				geometry?: unknown;
			};
			const rawMinutes =
				feature.properties?.minutes ?? feature.properties?.contour;
			const parsedMinutes =
				typeof rawMinutes === "number" ? rawMinutes : Number(rawMinutes);
			if (parsedMinutes === minutes) {
				matchedFeature = feature;
				break;
			}
		}

		if (!matchedFeature) {
			return makeFailure("empty_polygon");
		}

		// Double-check feature-level provider tag too.
		const featureProvider = matchedFeature.properties?.provider;
		if (featureProvider !== undefined && featureProvider !== "valhalla") {
			return makeFailure("fallback_rejected");
		}

		if (!isValidPolygonGeometry(matchedFeature.geometry)) {
			return makeFailure("empty_polygon");
		}

		const areaKm2 = estimatePolygonAreaKm2(matchedFeature.geometry);
		if (!(areaKm2 > 0)) {
			return makeFailure("empty_polygon");
		}

		const note = {
			vi:
				typeof data.note?.vi === "string" && data.note.vi.trim()
					? data.note.vi
					: "Vùng đi bộ theo mạng đường từ Valhalla.",
			en:
				typeof data.note?.en === "string" && data.note.en.trim()
					? data.note.en
					: "Street-network walking catchment from Valhalla.",
		};

		return {
			ok: true,
			source: "valhalla",
			costing: "pedestrian",
			minutes,
			origin: { lon: point.lon, lat: point.lat },
			geometry: matchedFeature.geometry,
			areaKm2,
			note,
			percentileScore: null,
			scoringNote: { ...WALKING_SCORING_NOTE },
		};
	} catch (err) {
		if (timedOut) return makeFailure("timeout");
		if (
			options.signal?.aborted ||
			(err instanceof DOMException && err.name === "AbortError")
		) {
			return makeFailure("aborted");
		}
		return makeFailure("network_error");
	} finally {
		clearTimeout(timer);
		options.signal?.removeEventListener("abort", onExternalAbort);
	}
}

/* --------------------------------------------------- stale-request session */

export type WalkingIsochroneSessionOutcome =
	| { stale: true; result: null }
	| { stale: false; result: WalkingIsochroneFetchResult };

/**
 * Stateful request coordinator for walking isochrone queries. Aborts in-flight
 * requests on every new request or when switching back to radius mode, ensuring
 * out-of-order responses never overwrite newer state or radius mode.
 */
export function createWalkingIsochroneSession(
	defaults: Omit<FetchStrictWalkingIsochroneOptions, "signal"> = {},
) {
	let seq = 0;
	let activeController: AbortController | null = null;
	let activeMode: CompareCatchmentMode = { kind: "radius", radiusKm: 0.5 };

	const cancel = () => {
		seq += 1;
		activeController?.abort();
		activeController = null;
	};

	const switchToRadiusMode = (radiusKm: number): CompareCatchmentMode => {
		cancel();
		activeMode = { kind: "radius", radiusKm };
		return activeMode;
	};

	const fetchWalking = async (
		point: Coordinates,
		minutes: WalkingIsochroneMinutes,
		overrides?: Omit<FetchStrictWalkingIsochroneOptions, "signal">,
	): Promise<WalkingIsochroneSessionOutcome> => {
		cancel();
		const mySeq = seq;
		const controller = new AbortController();
		activeController = controller;
		activeMode = { kind: "walking", minutes };

		const result = await fetchStrictWalkingIsochrone(point, minutes, {
			...defaults,
			...overrides,
			signal: controller.signal,
		});

		if (mySeq !== seq || activeMode.kind !== "walking") {
			return { stale: true, result: null };
		}
		if (activeController === controller) {
			activeController = null;
		}
		return { stale: false, result };
	};

	return {
		fetchWalking,
		switchToRadiusMode,
		cancel,
		getMode: (): CompareCatchmentMode => activeMode,
	};
}
