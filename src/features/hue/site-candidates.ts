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

import { geometryContains, insideTerritory } from "./competition";
import type { Data } from "./model";
import { type Coordinates, coordinatesOf, pointProperties } from "./points";
import { featureProperties } from "./workspace-data";

export const SITE_CANDIDATE_RULES = "hue-site-candidates.v2";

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

function cloneCandidateSet(set: SiteCandidateSet): SiteCandidateSet {
	return {
		candidates: set.candidates.map((candidate) => ({ ...candidate })),
		examined: set.examined,
		rejected: { ...set.rejected },
		wardCode: set.wardCode,
		wardName: set.wardName,
	};
}

/**
 * Scans every published POI and returns the valid candidate set for the city
 * (`wardCode === ""`) or one administrative unit. City candidates are ordered
 * ward by ward so scoring progress follows the administrative sweep.
 */
export function buildSiteCandidates(
	data: Data,
	wardCode = "",
): SiteCandidateSet {
	const scopeCode = wardCode.trim();
	const poisKey = data.pois ?? MISSING_COLLECTION;
	const wardsKey = data.wards ?? MISSING_COLLECTION;
	const cityKey = data.city ?? MISSING_COLLECTION;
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
