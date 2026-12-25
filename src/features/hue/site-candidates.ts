/**
 * Huế Top 5 survey sites — candidate set built from published, named commercial
 * and service POIs.
 *
 * Candidates are named commercial/service POIs from `pois.geojson` (never
 * `companies.geojson`, and excluding non-commercial institutional, religious,
 * civic, burial, utility, and street-furniture landmarks), checked for finite
 * Point geometry, Huế territory, optional ward scope and duplicate
 * ids/coordinates. Duplicate groups keep a deterministic representative so the
 * same snapshot always yields the same candidate set, regardless of feature
 * order. Nothing is invented: no synthesized names, addresses or "verified"
 * labels.
 */

import { normalizeSearch } from "../geography/domain";
import { VERIFIED_RENTAL_PREMISES } from "./case-study-data";
import {
	geometryContains,
	insideTerritory,
	majorRoadKindSet,
} from "./competition";
import type { Data } from "./model";
import { type Coordinates, coordinatesOf, pointProperties } from "./points";
import { EQUATOR_M, flatLineParts, MERIDIAN_M, roadProperties } from "./roads";
import { nearestRoadWithin } from "./site-score";
import { featureProperties } from "./workspace-data";

export const SITE_CANDIDATE_RULES = "hue-site-candidates.v2";

export type SiteCandidateMode = "poi" | "hex_grid" | "verified_premises";

export type FieldStopCandidateInput = {
	id: string;
	name: string;
	lon: number;
	lat: number;
	wardCode?: string;
	rentNote?: string | null;
};

export type BuildSiteCandidatesOptions = {
	mode?: SiteCandidateMode;
	radiusKm?: number;
	hexSpacingM?: number;
	fieldworkStops?: readonly FieldStopCandidateInput[];
};

const HEX_DEFAULT_WARD_SPACING_M = 250;
const HEX_DEFAULT_CITY_SPACING_M = 500;
const HEX_ROAD_ACCESS_M = 250;
const HEX_PACK_OFFSET = 33_554_432;
const HEX_PACK_STRIDE = 67_108_864;
const VERIFIED_PREMISE_STREET_LABEL = "tâm đoạn đường OSM — chưa có số nhà";

type HexKey = number | string;

function hexCellKey(q: number, r: number): HexKey {
	if (
		q >= -HEX_PACK_OFFSET &&
		q < HEX_PACK_OFFSET &&
		r >= -HEX_PACK_OFFSET &&
		r < HEX_PACK_OFFSET
	) {
		return (q + HEX_PACK_OFFSET) * HEX_PACK_STRIDE + (r + HEX_PACK_OFFSET);
	}
	return `${q},${r}`;
}

/**
 * POI kinds excluded from Top 5 candidate generation because they represent
 * non-commercial, institutional, religious, burial, infrastructure, utility,
 * or street-furniture landmarks rather than commercial/service premises.
 * Scoring (`scoreSitesDetailed`) still reads the full POI layer untouched.
 */
export const NON_COMMERCIAL_CANDIDATE_KINDS: ReadonlySet<string> = new Set([
	// Culture / religious / burial / heritage
	"place_of_worship",
	"monastery",
	"stupa",
	"grave_yard",
	"cemetery",
	"cross",
	"ceremonial_gate",
	"memorial",
	"monument",
	"obelisk",
	"museum",
	"gallery",
	"theatre",
	"arts_centre",
	// Non-premises tourism landmarks & notes (keeps travel_agency)
	"attraction",
	"artwork",
	"viewpoint",
	"view",
	"information",
	"ticket",
	"lighthouse",
	// Education
	"school",
	"university",
	"college",
	"kindergarten",
	"library",
	"language_school",
	"driver_training",
	"research_institute",
	// Institutional / non-retail health (keeps pharmacy)
	"hospital",
	"clinic",
	"doctors",
	// Civic / government / emergency
	"townhall",
	"courthouse",
	"police",
	"fire_station",
	"prison",
	"post_office",
	"post_box",
	"register_office",
	"office",
	"ranger_station",
	"monitoring_station",
	// Transport infrastructure / fuel / parking (keeps bicycle_rental, motorcycle_rental, car_rental)
	"bridge",
	"tunnel",
	"bus_station",
	"bus_stop",
	"train_station",
	"aerodrome",
	"ferry_terminal",
	"pier",
	"fuel",
	"charging_station",
	"parking",
	"parking_entrance",
	"motorcycle_parking",
	"bicycle_parking",
	"luggage_locker",
	"taxi",
	// Industrial / utilities
	"works",
	"factory",
	"quarry",
	"warehouse",
	"storage_tank",
	"water_works",
	"water_tower",
	"power_plant",
	"substation",
	"wastewater_plant",
	"mast",
	"communications_tower",
	"tower",
	"beacon",
	"windmill",
	// Street furniture / machines / public amenities
	"atm",
	"vending_machine",
	"toilets",
	"bench",
	"fountain",
	"waste_basket",
	"waste_disposal",
	"recycling",
	"drinking_water",
	"water_tap",
	"water_point",
	"shower",
	"shelter",
	"surveillance",
	"planter",
	"birdhouse",
	"flagpole",
	"advertising",
	"gate",
	"gatehouse",
	"telephone",
	// Non-premises outdoor / civic leisure
	"community_centre",
	"park",
	"playground",
	"picnic_site",
	"camp_site",
	"alpine_hut",
	"game_feeding",
	"fishing",
]);

export function isCommercialCandidateKind(kind: string): boolean {
	return !NON_COMMERCIAL_CANDIDATE_KINDS.has(kind.trim().toLowerCase());
}

export type SiteCandidate = {
	id: string;
	source: string;
	name: string;
	lon: number;
	lat: number;
	wardCode: string;
	wardName: string;
};

export type SiteCandidateSet = {
	candidates: SiteCandidate[];
	/** Published POI rows read before any filter. */
	examined: number;
	rejected: Record<string, number>;
	wardCode: string;
	wardName: string;
};

type PoolEntry = SiteCandidate & { review: boolean };

type WardInfo = { name: string; geometry: GeoJSON.Geometry | null };

function bump(counts: Record<string, number>, key: string): void {
	counts[key] = (counts[key] ?? 0) + 1;
}

/** Code-point order, independent of the host locale. */
function stableCompare(a: string, b: string): number {
	return a < b ? -1 : a > b ? 1 : 0;
}

function wardInfo(data: Data): {
	wards: Map<string, WardInfo>;
	order: Map<string, number>;
} {
	const wards = new Map<string, WardInfo>();
	const order = new Map<string, number>();
	for (const feature of data.wards?.features ?? []) {
		const props = featureProperties(feature);
		const code = (props.code || props.id).trim();
		if (!code) continue;
		if (!order.has(code)) order.set(code, order.size);
		wards.set(code, {
			name: props.name.trim(),
			geometry: feature.geometry,
		});
	}
	return { wards, order };
}

/**
 * Stable preference inside a duplicate id/coordinate group: reviewed points
 * last, then source id, coordinates and labels so input order never decides.
 */
function compareNumber(a: number, b: number): number {
	return a < b ? -1 : a > b ? 1 : 0;
}

function preferRepresentative(a: PoolEntry, b: PoolEntry): number {
	if (a.review !== b.review) return a.review ? 1 : -1;
	return (
		stableCompare(a.id, b.id) ||
		compareNumber(a.lon, b.lon) ||
		compareNumber(a.lat, b.lat) ||
		stableCompare(a.name, b.name) ||
		stableCompare(a.source, b.source) ||
		stableCompare(a.wardCode, b.wardCode) ||
		stableCompare(a.wardName, b.wardName)
	);
}

function dedupe(
	entries: readonly PoolEntry[],
	keyOf: (entry: PoolEntry) => string,
	rejection: string,
	rejected: Record<string, number>,
): PoolEntry[] {
	const groups = new Map<string, PoolEntry[]>();
	for (const entry of entries) {
		const key = keyOf(entry);
		const list = groups.get(key);
		if (list) list.push(entry);
		else groups.set(key, [entry]);
	}
	const kept: PoolEntry[] = [];
	for (const group of groups.values()) {
		group.sort(preferRepresentative);
		kept.push(group[0]);
		for (let index = 1; index < group.length; index += 1)
			bump(rejected, rejection);
	}
	return kept;
}

const MISSING_COLLECTION = {} as GeoJSON.FeatureCollection;

const candidateCache = new WeakMap<
	GeoJSON.FeatureCollection,
	WeakMap<
		GeoJSON.FeatureCollection,
		WeakMap<GeoJSON.FeatureCollection, Map<string, SiteCandidateSet>>
	>
>();

const derivedCandidateCache = new WeakMap<
	GeoJSON.FeatureCollection,
	WeakMap<
		GeoJSON.FeatureCollection,
		WeakMap<GeoJSON.FeatureCollection, Map<string, SiteCandidateSet>>
	>
>();

type HexRoadRecord = {
	parts: Float64Array[];
	box: Bbox;
};

const hexRoadCache = new WeakMap<GeoJSON.FeatureCollection, HexRoadRecord[]>();

function scorableHexRoads(roads: GeoJSON.FeatureCollection): HexRoadRecord[] {
	const cached = hexRoadCache.get(roads);
	if (cached) return cached;
	const records: HexRoadRecord[] = [];
	for (const feature of roads.features) {
		const props = roadProperties(feature);
		if (
			!majorRoadKindSet.has(props.kind) &&
			!props.alley &&
			props.kind !== "residential"
		) {
			continue;
		}
		const parts = flatLineParts(feature.geometry);
		let hasSegment = false;
		let box: Bbox | null = null;
		for (const part of parts) {
			if (part.length < 4) continue;
			hasSegment = true;
			for (let idx = 0; idx < part.length; idx += 2) {
				box = extendBbox(box, part[idx], part[idx + 1]);
			}
		}
		if (!hasSegment || !box || !Number.isFinite(box[0])) continue;
		records.push({ parts, box });
	}
	hexRoadCache.set(roads, records);
	return records;
}

function fieldworkStopsSignature(
	stops: readonly FieldStopCandidateInput[] | undefined,
): string {
	if (!stops?.length) return "";
	return stops
		.map(
			(s) =>
				`${s.id}\0${s.name}\0${s.lon}\0${s.lat}\0${s.wardCode ?? ""}\0${s.rentNote ?? ""}`,
		)
		.join("\x01");
}

function readDerivedCache(
	roadsKey: GeoJSON.FeatureCollection,
	wardsKey: GeoJSON.FeatureCollection,
	cityKey: GeoJSON.FeatureCollection,
	cacheKey: string,
): SiteCandidateSet | null {
	const cached = derivedCandidateCache
		.get(roadsKey)
		?.get(wardsKey)
		?.get(cityKey)
		?.get(cacheKey);
	return cached ? cloneCandidateSet(cached) : null;
}

function writeDerivedCache(
	roadsKey: GeoJSON.FeatureCollection,
	wardsKey: GeoJSON.FeatureCollection,
	cityKey: GeoJSON.FeatureCollection,
	cacheKey: string,
	result: SiteCandidateSet,
): SiteCandidateSet {
	let byWards = derivedCandidateCache.get(roadsKey);
	if (!byWards) {
		byWards = new WeakMap();
		derivedCandidateCache.set(roadsKey, byWards);
	}
	let byCity = byWards.get(wardsKey);
	if (!byCity) {
		byCity = new WeakMap();
		byWards.set(wardsKey, byCity);
	}
	let byScope = byCity.get(cityKey);
	if (!byScope) {
		byScope = new Map();
		byCity.set(cityKey, byScope);
	}
	byScope.set(cacheKey, result);
	return cloneCandidateSet(result);
}

function cloneCandidateSet(set: SiteCandidateSet): SiteCandidateSet {
	return {
		candidates: set.candidates.map((candidate) => ({ ...candidate })),
		examined: set.examined,
		rejected: { ...set.rejected },
		wardCode: set.wardCode,
		wardName: set.wardName,
	};
}

type Bbox = [number, number, number, number];

function extendBbox(box: Bbox | null, lon: number, lat: number): Bbox {
	if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
		return (
			box ?? [
				Number.POSITIVE_INFINITY,
				Number.POSITIVE_INFINITY,
				Number.NEGATIVE_INFINITY,
				Number.NEGATIVE_INFINITY,
			]
		);
	}
	if (!box) return [lon, lat, lon, lat];
	if (lon < box[0]) box[0] = lon;
	if (lat < box[1]) box[1] = lat;
	if (lon > box[2]) box[2] = lon;
	if (lat > box[3]) box[3] = lat;
	return box;
}

function geometryBbox(
	geometry: GeoJSON.Geometry | null | undefined,
): Bbox | null {
	if (!geometry) return null;
	let box: Bbox | null = null;
	const walk = (value: unknown): void => {
		if (!Array.isArray(value)) return;
		if (
			value.length >= 2 &&
			typeof value[0] === "number" &&
			typeof value[1] === "number"
		) {
			box = extendBbox(box, value[0], value[1]);
			return;
		}
		for (const item of value) walk(item);
	};
	if ("coordinates" in geometry) walk(geometry.coordinates);
	else if (geometry.type === "GeometryCollection") {
		for (const g of geometry.geometries) {
			const sub = geometryBbox(g);
			if (!sub) continue;
			box = extendBbox(box, sub[0], sub[1]);
			box = extendBbox(box, sub[2], sub[3]);
		}
	}
	if (!box || !Number.isFinite(box[0])) return null;
	return box;
}

function linePartsOf(
	geometry: GeoJSON.Geometry | null | undefined,
): [number, number][][] {
	if (!geometry) return [];
	if (geometry.type === "LineString") {
		const pts = geometry.coordinates.filter(
			(p): p is [number, number] =>
				Array.isArray(p) &&
				p.length >= 2 &&
				Number.isFinite(p[0]) &&
				Number.isFinite(p[1]),
		);
		return pts.length >= 2 ? [pts] : [];
	}
	if (geometry.type === "MultiLineString") {
		const parts: [number, number][][] = [];
		for (const line of geometry.coordinates) {
			const pts = line.filter(
				(p): p is [number, number] =>
					Array.isArray(p) &&
					p.length >= 2 &&
					Number.isFinite(p[0]) &&
					Number.isFinite(p[1]),
			);
			if (pts.length >= 2) parts.push(pts);
		}
		return parts;
	}
	return [];
}

function lineMidpoint(
	geometry: GeoJSON.Geometry | null | undefined,
): Coordinates | null {
	const parts = linePartsOf(geometry);
	if (!parts.length) return null;
	let longestPart = parts[0];
	let longestLength = -1;
	for (const part of parts) {
		let len = 0;
		for (let i = 1; i < part.length; i += 1) {
			const [x1, y1] = part[i - 1];
			const [x2, y2] = part[i];
			const latMid = ((y1 + y2) * Math.PI) / 360;
			const dx = (x2 - x1) * EQUATOR_M * Math.cos(latMid);
			const dy = (y2 - y1) * MERIDIAN_M;
			len += Math.hypot(dx, dy);
		}
		if (len > longestLength) {
			longestLength = len;
			longestPart = part;
		}
	}
	if (longestLength <= 0) {
		const first = longestPart[0];
		return { lon: first[0], lat: first[1] };
	}
	const half = longestLength / 2;
	let walked = 0;
	for (let i = 1; i < longestPart.length; i += 1) {
		const [x1, y1] = longestPart[i - 1];
		const [x2, y2] = longestPart[i];
		const latMid = ((y1 + y2) * Math.PI) / 360;
		const dx = (x2 - x1) * EQUATOR_M * Math.cos(latMid);
		const dy = (y2 - y1) * MERIDIAN_M;
		const seg = Math.hypot(dx, dy);
		if (walked + seg >= half && seg > 0) {
			const t = (half - walked) / seg;
			return {
				lon: x1 + (x2 - x1) * t,
				lat: y1 + (y2 - y1) * t,
			};
		}
		walked += seg;
	}
	const last = longestPart[longestPart.length - 1];
	return { lon: last[0], lat: last[1] };
}

function findContainingWard(
	wardsWithBox: readonly {
		code: string;
		name: string;
		geometry: GeoJSON.Geometry;
		box: Bbox;
	}[],
	coords: Coordinates,
): { code: string; name: string } | null {
	for (const ward of wardsWithBox) {
		const [minLon, minLat, maxLon, maxLat] = ward.box;
		if (
			coords.lon < minLon ||
			coords.lon > maxLon ||
			coords.lat < minLat ||
			coords.lat > maxLat
		) {
			continue;
		}
		if (geometryContains(ward.geometry, coords)) {
			return { code: ward.code, name: ward.name };
		}
	}
	return null;
}

function normalizeWardPrefix(raw: string): string {
	const primary = raw.split("(")[0] ?? raw;
	return normalizeSearch(
		primary.replace(/^\s*(p\.|phường|xã|tt\.|thị trấn)\s+/i, ""),
	);
}

function normalizeStreetQuery(raw: string): string {
	const withoutParen = raw.split("(")[0] ?? raw;
	const stripped = withoutParen.replace(/^\s*gần\s+/i, "");
	return normalizeSearch(stripped);
}

function buildHexGridCandidates(
	data: Data,
	scopeCode: string,
	options?: BuildSiteCandidatesOptions,
): SiteCandidateSet {
	const { wards, order } = wardInfo(data);
	const scopeWard = scopeCode ? (wards.get(scopeCode) ?? null) : null;
	const rejected: Record<string, number> = {};
	if (scopeCode && !scopeWard) {
		return {
			candidates: [],
			examined: 0,
			rejected: { "scope:unknown-ward": 1 },
			wardCode: scopeCode,
			wardName: "",
		};
	}
	if (!data.roads) {
		return {
			candidates: [],
			examined: 0,
			rejected: { "hex:roads-unloaded": 1 },
			wardCode: scopeCode,
			wardName: scopeCode ? (scopeWard?.name ?? "") : "",
		};
	}

	const rawSpacing = options?.hexSpacingM;
	const spacingM =
		typeof rawSpacing === "number" &&
		Number.isFinite(rawSpacing) &&
		rawSpacing > 0
			? rawSpacing
			: scopeCode
				? HEX_DEFAULT_WARD_SPACING_M
				: HEX_DEFAULT_CITY_SPACING_M;

	const wardsWithBox: {
		code: string;
		name: string;
		geometry: GeoJSON.Geometry;
		box: Bbox;
	}[] = [];
	let overallBox: Bbox | null = null;
	for (const [code, info] of wards.entries()) {
		if (!info.geometry) continue;
		const box = geometryBbox(info.geometry);
		if (!box) continue;
		wardsWithBox.push({ code, name: info.name, geometry: info.geometry, box });
		overallBox = extendBbox(overallBox, box[0], box[1]);
		overallBox = extendBbox(overallBox, box[2], box[3]);
	}
	wardsWithBox.sort(
		(a, b) =>
			(a.box[2] - a.box[0]) * (a.box[3] - a.box[1]) -
			(b.box[2] - b.box[0]) * (b.box[3] - b.box[1]),
	);
	const scopeBox = scopeWard?.geometry
		? geometryBbox(scopeWard.geometry)
		: null;

	const refBox =
		geometryBbox(data.city?.features[0]?.geometry) ?? overallBox ?? scopeBox;
	const latRef = refBox ? (refBox[1] + refBox[3]) / 2 : 16.4637;
	const lonOrigin = refBox ? Math.floor(refBox[0]) : 107.0;
	const latOrigin = refBox ? Math.floor(refBox[1]) : 16.0;
	const scaleLat = MERIDIAN_M;
	const scaleLon = Math.max(1, EQUATOR_M * Math.cos((latRef * Math.PI) / 180));
	const rowStepY = spacingM * (Math.sqrt(3) / 2);

	const expandedScopeBox: Bbox | null = scopeBox
		? [
				scopeBox[0] - HEX_ROAD_ACCESS_M / scaleLon - 1e-5,
				scopeBox[1] - HEX_ROAD_ACCESS_M / scaleLat - 1e-5,
				scopeBox[2] + HEX_ROAD_ACCESS_M / scaleLon + 1e-5,
				scopeBox[3] + HEX_ROAD_ACCESS_M / scaleLat + 1e-5,
			]
		: null;

	// Seed axial hex coordinates directly from scorable road segments so mountain/forest
	// areas, unbuilt ways and empty bbox corners are skipped without unnecessary PIP/road calls.
	const limitSq = HEX_ROAD_ACCESS_M * HEX_ROAD_ACCESS_M;
	const exactBoundarySq = (HEX_ROAD_ACCESS_M - 3) * (HEX_ROAD_ACCESS_M - 3);
	const verified = new Map<HexKey, [number, number, number]>();
	const candidateKeys = new Set<HexKey>();
	const records = scorableHexRoads(data.roads);

	for (const record of records) {
		const rBox = record.box;
		if (
			expandedScopeBox &&
			(rBox[2] < expandedScopeBox[0] ||
				rBox[0] > expandedScopeBox[2] ||
				rBox[3] < expandedScopeBox[1] ||
				rBox[1] > expandedScopeBox[3])
		) {
			continue;
		}
		for (const part of record.parts) {
			for (let idx = 2; idx < part.length; idx += 2) {
				const lon1 = part[idx - 2];
				const lat1 = part[idx - 1];
				const lon2 = part[idx];
				const lat2 = part[idx + 1];
				const segMinLon = lon1 < lon2 ? lon1 : lon2;
				const segMaxLon = lon1 > lon2 ? lon1 : lon2;
				const segMinLat = lat1 < lat2 ? lat1 : lat2;
				const segMaxLat = lat1 > lat2 ? lat1 : lat2;
				if (
					expandedScopeBox &&
					(segMaxLon < expandedScopeBox[0] ||
						segMinLon > expandedScopeBox[2] ||
						segMaxLat < expandedScopeBox[1] ||
						segMinLat > expandedScopeBox[3])
				) {
					continue;
				}
				const x1 = (lon1 - lonOrigin) * scaleLon;
				const y1 = (lat1 - latOrigin) * scaleLat;
				const x2 = (lon2 - lonOrigin) * scaleLon;
				const y2 = (lat2 - latOrigin) * scaleLat;
				const sx = x2 - x1;
				const sy = y2 - y1;
				const segLenSq = sx * sx + sy * sy;

				const minX = (x1 < x2 ? x1 : x2) - HEX_ROAD_ACCESS_M;
				const maxX = (x1 > x2 ? x1 : x2) + HEX_ROAD_ACCESS_M;
				const minY = (y1 < y2 ? y1 : y2) - HEX_ROAD_ACCESS_M;
				const maxY = (y1 > y2 ? y1 : y2) + HEX_ROAD_ACCESS_M;
				const rMin = Math.floor(minY / rowStepY);
				const rMax = Math.ceil(maxY / rowStepY);
				for (let r = rMin; r <= rMax; r += 1) {
					const cy = r * rowStepY;
					const offset = 0.5 * r;
					const qMin = Math.floor(minX / spacingM - offset);
					const qMax = Math.ceil(maxX / spacingM - offset);
					for (let q = qMin; q <= qMax; q += 1) {
						const key = hexCellKey(q, r);
						const existing = verified.get(key);
						if (existing && existing[2] <= exactBoundarySq) continue;
						candidateKeys.add(key);
						const cx = (q + offset) * spacingM;
						let t = 0;
						if (segLenSq > 0) {
							t = ((cx - x1) * sx + (cy - y1) * sy) / segLenSq;
							if (t < 0) t = 0;
							else if (t > 1) t = 1;
						}
						const px = x1 + t * sx;
						const py = y1 + t * sy;
						const dx = cx - px;
						const dy = cy - py;
						const dSq = dx * dx + dy * dy;
						if (dSq <= limitSq) {
							if (existing) {
								if (dSq < existing[2]) existing[2] = dSq;
							} else {
								verified.set(key, [q, r, dSq]);
							}
						}
					}
				}
			}
		}
	}

	const examined = candidateKeys.size;
	const candidates: SiteCandidate[] = [];
	const seenIds = new Set<string>();
	for (const [q, r, minDSq] of verified.values()) {
		const y = r * rowStepY;
		const x = (q + 0.5 * r) * spacingM;
		const coords: Coordinates = {
			lon: lonOrigin + x / scaleLon,
			lat: latOrigin + y / scaleLat,
		};
		let resolvedWardCode = scopeCode;
		let resolvedWardName = scopeCode ? (scopeWard?.name ?? "") : "";
		if (scopeCode) {
			const geometry = scopeWard?.geometry;
			if (!geometry || !geometryContains(geometry, coords)) {
				bump(rejected, "hex:outside-scope");
				continue;
			}
		} else {
			const matched = findContainingWard(wardsWithBox, coords);
			if (!matched) {
				bump(rejected, "hex:outside-ward");
				continue;
			}
			resolvedWardCode = matched.code;
			resolvedWardName = matched.name;
		}
		if (!wardsWithBox.length && insideTerritory(data, coords) === false) {
			bump(rejected, "hex:outside-territory");
			continue;
		}
		if (minDSq > exactBoundarySq) {
			if (!nearestRoadWithin(data, coords, HEX_ROAD_ACCESS_M)) {
				bump(rejected, "hex:far-from-road");
				continue;
			}
		}
		const id = `hex/${resolvedWardCode}/${q}_${r}`;
		if (seenIds.has(id)) continue;
		seenIds.add(id);
		candidates.push({
			id,
			source: "hex-grid",
			name: `Ô lưới ${q},${r}${resolvedWardName ? ` · ${resolvedWardName}` : ""}`,
			lon: coords.lon,
			lat: coords.lat,
			wardCode: resolvedWardCode,
			wardName: resolvedWardName,
		});
	}

	const last = Number.MAX_SAFE_INTEGER;
	candidates.sort((a, b) => {
		const wardDelta =
			(order.get(a.wardCode) ?? last) - (order.get(b.wardCode) ?? last);
		return wardDelta || stableCompare(a.id, b.id);
	});

	return {
		candidates,
		examined,
		rejected,
		wardCode: scopeCode,
		wardName: scopeCode ? (scopeWard?.name ?? "") : "",
	};
}

function buildVerifiedPremisesCandidates(
	data: Data,
	scopeCode: string,
	options?: BuildSiteCandidatesOptions,
): SiteCandidateSet {
	const { wards, order } = wardInfo(data);
	const scopeWard = scopeCode ? (wards.get(scopeCode) ?? null) : null;
	const rejected: Record<string, number> = {};
	if (scopeCode && !scopeWard) {
		return {
			candidates: [],
			examined: 0,
			rejected: { "scope:unknown-ward": 1 },
			wardCode: scopeCode,
			wardName: "",
		};
	}

	const wardsWithBox: {
		code: string;
		name: string;
		geometry: GeoJSON.Geometry;
		box: Bbox;
	}[] = [];
	const wardCodeByNormName = new Map<string, string>();
	for (const [code, info] of wards.entries()) {
		wardCodeByNormName.set(normalizeWardPrefix(info.name), code);
		if (!info.geometry) continue;
		const box = geometryBbox(info.geometry);
		if (!box) continue;
		wardsWithBox.push({ code, name: info.name, geometry: info.geometry, box });
	}

	const roads = data.roads?.features ?? [];
	const pool: PoolEntry[] = [];
	const stops = options?.fieldworkStops ?? [];
	const examined = VERIFIED_RENTAL_PREMISES.length + stops.length;

	for (const premise of VERIFIED_RENTAL_PREMISES) {
		const targetNormWard = normalizeWardPrefix(premise.ward);
		const targetWardCode = wardCodeByNormName.get(targetNormWard) ?? "";
		if (!targetWardCode) {
			bump(rejected, "premise:unknown-ward");
			continue;
		}
		if (scopeCode && targetWardCode !== scopeCode) {
			bump(rejected, "premise:outside-scope");
			continue;
		}
		const targetWard = wards.get(targetWardCode);
		const streetQuery = normalizeStreetQuery(premise.street);
		if (!streetQuery || !roads.length) {
			bump(rejected, "premise:no-road-anchor");
			continue;
		}

		let bestAnchor: {
			midpoint: Coordinates;
			insideWard: boolean;
			exactName: boolean;
			lengthM: number;
			roadId: string;
		} | null = null;
		for (const feature of roads) {
			const props = roadProperties(feature);
			const normRoadName = normalizeSearch(props.name);
			if (!normRoadName) continue;
			const exactName = normRoadName === streetQuery;
			if (!exactName && !normRoadName.includes(streetQuery)) continue;
			const wardLen = props.wardMeters[targetWardCode] ?? 0;
			if (!(wardLen > 0)) continue;
			const midpoint = lineMidpoint(feature.geometry);
			if (!midpoint) continue;
			const insideWard = targetWard?.geometry
				? geometryContains(targetWard.geometry, midpoint)
				: true;
			const roadId = props.id || normRoadName;
			const candidate = {
				midpoint,
				insideWard,
				exactName,
				lengthM: wardLen,
				roadId,
			};
			if (
				!bestAnchor ||
				(candidate.insideWard && !bestAnchor.insideWard) ||
				(candidate.insideWard === bestAnchor.insideWard &&
					((candidate.exactName && !bestAnchor.exactName) ||
						(candidate.exactName === bestAnchor.exactName &&
							(candidate.lengthM > bestAnchor.lengthM ||
								(candidate.lengthM === bestAnchor.lengthM &&
									stableCompare(candidate.roadId, bestAnchor.roadId) < 0)))))
			) {
				bestAnchor = candidate;
			}
		}

		if (!bestAnchor) {
			bump(rejected, "premise:no-road-anchor");
			continue;
		}
		pool.push({
			id: `premise/${premise.code}`,
			source: "verified-premise-street-anchor",
			name: `${premise.code} · ${premise.street} (${premise.rentMillionVndPerMonth} tr/th) — ${VERIFIED_PREMISE_STREET_LABEL}`,
			lon: bestAnchor.midpoint.lon,
			lat: bestAnchor.midpoint.lat,
			wardCode: targetWardCode,
			wardName: targetWard?.name ?? "",
			review: false,
		});
	}

	for (const stop of stops) {
		const id = stop.id.trim();
		const name = stop.name.trim();
		if (!id) {
			bump(rejected, "candidate:missing-id");
			continue;
		}
		if (!name) {
			bump(rejected, "candidate:unnamed");
			continue;
		}
		if (!Number.isFinite(stop.lon) || !Number.isFinite(stop.lat)) {
			bump(rejected, "candidate:invalid-coordinate");
			continue;
		}
		const coords: Coordinates = { lon: stop.lon, lat: stop.lat };
		if (insideTerritory(data, coords) === false) {
			bump(rejected, "candidate:outside-territory");
			continue;
		}
		if (scopeCode) {
			const geometry = scopeWard?.geometry;
			if (!geometry || !geometryContains(geometry, coords)) {
				bump(rejected, "candidate:outside-scope");
				continue;
			}
		}
		const providedWard = stop.wardCode?.trim() ?? "";
		const resolved =
			providedWard && wards.has(providedWard)
				? { code: providedWard, name: wards.get(providedWard)?.name ?? "" }
				: findContainingWard(wardsWithBox, coords);
		const rentSuffix = stop.rentNote?.trim();
		pool.push({
			id,
			source: "fieldwork-stop",
			name: rentSuffix ? `${name} (${rentSuffix})` : name,
			lon: coords.lon,
			lat: coords.lat,
			wardCode: resolved?.code ?? providedWard,
			wardName: resolved?.name ?? "",
			review: false,
		});
	}

	const byId = dedupe(
		pool,
		(entry) => entry.id,
		"candidate:duplicate-id",
		rejected,
	);
	const byCoordinate = dedupe(
		byId,
		(entry) => `${entry.lon},${entry.lat}`,
		"candidate:duplicate-coordinate",
		rejected,
	);
	const last = Number.MAX_SAFE_INTEGER;
	byCoordinate.sort((a, b) => {
		const wardDelta =
			(order.get(a.wardCode) ?? last) - (order.get(b.wardCode) ?? last);
		return wardDelta || stableCompare(a.id, b.id);
	});

	return {
		candidates: byCoordinate.map(
			({ review: _review, ...candidate }) => candidate,
		),
		examined,
		rejected,
		wardCode: scopeCode,
		wardName: scopeCode ? (scopeWard?.name ?? "") : "",
	};
}

/**
 * Scans every published POI and returns the valid candidate set for the city
 * (`wardCode === ""`) or one administrative unit. City candidates are ordered
 * ward by ward so scoring progress follows the administrative sweep.
 *
 * When `options.mode` is omitted or `"poi"`, executes the exact existing
 * published-POI path untouched.
 */
export function buildSiteCandidates(
	data: Data,
	wardCode = "",
	options?: BuildSiteCandidatesOptions,
): SiteCandidateSet {
	const scopeCode = wardCode.trim();
	const mode: SiteCandidateMode = options?.mode ?? "poi";
	const wardsKey = data.wards ?? MISSING_COLLECTION;
	const cityKey = data.city ?? MISSING_COLLECTION;
	if (mode === "hex_grid") {
		const roadsKey = data.roads ?? MISSING_COLLECTION;
		const spacing =
			typeof options?.hexSpacingM === "number" &&
			Number.isFinite(options.hexSpacingM) &&
			options.hexSpacingM > 0
				? options.hexSpacingM
				: scopeCode
					? HEX_DEFAULT_WARD_SPACING_M
					: HEX_DEFAULT_CITY_SPACING_M;
		const hexCacheKey = `hex_grid|${scopeCode}|s=${spacing}|${data.roads?.features.length ?? -1}:${data.wards?.features.length ?? -1}:${data.city?.features.length ?? -1}`;
		const cached = readDerivedCache(roadsKey, wardsKey, cityKey, hexCacheKey);
		if (cached) return cached;
		return writeDerivedCache(
			roadsKey,
			wardsKey,
			cityKey,
			hexCacheKey,
			buildHexGridCandidates(data, scopeCode, options),
		);
	}
	if (mode === "verified_premises") {
		const roadsKey = data.roads ?? MISSING_COLLECTION;
		const stopsSig = fieldworkStopsSignature(options?.fieldworkStops);
		const premisesCacheKey = `verified_premises|${scopeCode}|stops=${stopsSig}|${data.roads?.features.length ?? -1}:${data.wards?.features.length ?? -1}:${data.city?.features.length ?? -1}`;
		const cached = readDerivedCache(
			roadsKey,
			wardsKey,
			cityKey,
			premisesCacheKey,
		);
		if (cached) return cached;
		return writeDerivedCache(
			roadsKey,
			wardsKey,
			cityKey,
			premisesCacheKey,
			buildVerifiedPremisesCandidates(data, scopeCode, options),
		);
	}
	const poisKey = data.pois ?? MISSING_COLLECTION;
	const cacheKey = `${scopeCode}|${data.pois?.features.length ?? -1}:${data.wards?.features.length ?? -1}:${data.city?.features.length ?? -1}`;

	let byWards = candidateCache.get(poisKey);
	let byCity = byWards?.get(wardsKey);
	let byScope = byCity?.get(cityKey);
	const cached = byScope?.get(cacheKey);
	if (cached) return cloneCandidateSet(cached);

	const { wards, order } = wardInfo(data);
	const scopeWard = scopeCode ? (wards.get(scopeCode) ?? null) : null;
	const examined = data.pois?.features.length ?? 0;
	const rejected: Record<string, number> = {};
	if (scopeCode && !scopeWard) {
		const unknownResult: SiteCandidateSet = {
			candidates: [],
			examined,
			rejected: { "scope:unknown-ward": 1 },
			wardCode: scopeCode,
			wardName: "",
		};
		if (!byWards) {
			byWards = new WeakMap();
			candidateCache.set(poisKey, byWards);
		}
		if (!byCity) {
			byCity = new WeakMap();
			byWards.set(wardsKey, byCity);
		}
		if (!byScope) {
			byScope = new Map();
			byCity.set(cityKey, byScope);
		}
		byScope.set(cacheKey, unknownResult);
		return cloneCandidateSet(unknownResult);
	}

	const pool: PoolEntry[] = [];
	for (const feature of data.pois?.features ?? []) {
		if (feature.geometry?.type !== "Point") {
			bump(rejected, "candidate:invalid-geometry");
			continue;
		}
		const coords: Coordinates | null = coordinatesOf(feature);
		if (
			!coords ||
			!Number.isFinite(coords.lon) ||
			!Number.isFinite(coords.lat)
		) {
			bump(rejected, "candidate:invalid-coordinate");
			continue;
		}
		const props = pointProperties(feature);
		const id = props.id.trim();
		if (!id) {
			bump(rejected, "candidate:missing-id");
			continue;
		}
		const name = props.name.trim();
		if (!name) {
			bump(rejected, "candidate:unnamed");
			continue;
		}
		if (!isCommercialCandidateKind(props.kind)) {
			bump(rejected, "candidate:non-commercial");
			continue;
		}
		if (insideTerritory(data, coords) === false) {
			bump(rejected, "candidate:outside-territory");
			continue;
		}
		if (scopeCode) {
			const geometry = scopeWard?.geometry;
			if (!geometry || !geometryContains(geometry, coords)) {
				bump(rejected, "candidate:outside-scope");
				continue;
			}
		}
		const code = props.ward.trim();
		pool.push({
			id,
			source: props.source?.trim() || "osm",
			name,
			lon: coords.lon,
			lat: coords.lat,
			wardCode: code,
			wardName: code ? (wards.get(code)?.name ?? "") : "",
			review: props.verification === "review",
		});
	}

	const byId = dedupe(
		pool,
		(entry) => entry.id,
		"candidate:duplicate-id",
		rejected,
	);
	const byCoordinate = dedupe(
		byId,
		(entry) => `${entry.lon},${entry.lat}`,
		"candidate:duplicate-coordinate",
		rejected,
	);
	const last = Number.MAX_SAFE_INTEGER;
	byCoordinate.sort((a, b) => {
		const wardDelta =
			(order.get(a.wardCode) ?? last) - (order.get(b.wardCode) ?? last);
		return wardDelta || stableCompare(a.id, b.id);
	});

	const result: SiteCandidateSet = {
		candidates: byCoordinate.map(
			({ review: _review, ...candidate }) => candidate,
		),
		examined,
		rejected,
		wardCode: scopeCode,
		wardName: scopeCode ? (scopeWard?.name ?? "") : "",
	};
	if (!byWards) {
		byWards = new WeakMap();
		candidateCache.set(poisKey, byWards);
	}
	if (!byCity) {
		byCity = new WeakMap();
		byWards.set(wardsKey, byCity);
	}
	if (!byScope) {
		byScope = new Map();
		byCity.set(cityKey, byScope);
	}
	byScope.set(cacheKey, result);
	return cloneCandidateSet(result);
}
