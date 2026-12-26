/**
 * HUE-41 / BS-07 — the Hương river economy seen from its two banks.
 * Pure module: no React, no DOM, no network, safe to unit test.
 *
 * Two honest readings only:
 *  - a ward-level bank proxy, where each bank sums the published ward records of
 *    the wards named in the spec, plus the POI categories inside those wards;
 *  - a straight-line reading of the named bridge roads: span and the points near
 *    each end. Nothing here estimates walking time or draws a route, because the
 *    project ships no routing network (BS-07 acceptance).
 *
 * Periods differ on purpose and are reported apart: ward population/area are the
 * 2025 administrative records, POI counts are the 03/12/2026 OSM snapshot.
 */
import type { Data } from "./model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	type GroupCount,
	poiGroup,
	poiGroups,
} from "./points";
import { wardRecords } from "./wards";

/* ------------------------------------------------------------------- banks */

export type Bank = "north" | "south";

export const bankOrder = ["north", "south"] as const satisfies readonly Bank[];

/**
 * The ward grouping is a research proxy, not a published boundary: each code is
 * one of the four wards the spec places on that bank of the Hương. A ward polygon
 * may still straddle the river or a canal, so a per-point bank is never claimed.
 */
export const bankWardCodes: Record<Bank, readonly string[]> = {
	north: ["19753", "19774"],
	south: ["19777", "19789"],
};

/** The figures the two banks are compared on, each with the period it covers. */
export const bankPeriods = {
	wards: {
		vi: "Hồ sơ hành chính hiện hành",
		en: "Current administrative record",
	},
	pois: { vi: "Ảnh chụp OSM 03/12/2026", en: "OSM snapshot 03/12/2026" },
} as const;

export type BankWard = {
	code: string;
	name: string;
	population: number | null;
	areaKm2: number | null;
	pois: number | null;
};

export type BankGroup = {
	bank: Bank;
	wards: BankWard[];
	/** Codes the layer does not carry, so a sum is never silently partial. */
	missing: string[];
	population: number | null;
	areaKm2: number | null;
	/** Published population over published area; null when either is missing. */
	density: number | null;
	pois: number | null;
	poiGroups: GroupCount[];
	companies: number | null;
};

function ratio(
	numerator: number | null,
	denominator: number | null,
): number | null {
	if (numerator === null || denominator === null) return null;
	if (!Number.isFinite(numerator) || !Number.isFinite(denominator)) return null;
	if (denominator <= 0) return null;
	return numerator / denominator;
}

function wardPoiGroups(data: Data, codes: ReadonlySet<string>): GroupCount[] {
	const counts = new Map<string, number>();
	for (const feature of data.pois?.features ?? []) {
		const ward = String(
			(feature.properties as Record<string, unknown> | null)?.ward ?? "",
		);
		if (!codes.has(ward)) continue;
		const kind = String(
			(feature.properties as Record<string, unknown> | null)?.kind ?? "",
		);
		const group = poiGroup(kind);
		counts.set(group, (counts.get(group) ?? 0) + 1);
	}
	return poiGroups
		.map((group) => ({ id: group.id, count: counts.get(group.id) ?? 0 }))
		.filter((entry) => entry.count > 0)
		.sort(
			(left, right) =>
				right.count - left.count || left.id.localeCompare(right.id),
		);
}

/**
 * Both banks on the same indicators: the ward records behind them, the summed
 * population and area, the density, and the POI categories of the filtered layer.
 */
export function bankComparison(data: Data): BankGroup[] {
	const records = new Map(
		wardRecords(data).map((record) => [record.code, record]),
	);
	return bankOrder.map((bank) => {
		const codes = bankWardCodes[bank];
		const wards: BankWard[] = [];
		const missing: string[] = [];
		for (const code of codes) {
			const record = records.get(code);
			if (!record) {
				missing.push(code);
				continue;
			}
			wards.push({
				code,
				name: record.name,
				population: record.population,
				areaKm2: record.areaKm2,
				pois: record.pois,
			});
		}
		const population = missing.length
			? null
			: sumOrNull(wards.map((ward) => ward.population));
		const areaKm2 = missing.length
			? null
			: sumOrNull(wards.map((ward) => ward.areaKm2));
		// An absent company layer is "no data", never a zero count of points.
		const companies =
			!missing.length && data.companies
				? sumOrNull(
						wards.map((ward) => records.get(ward.code)?.companies ?? null),
					)
				: null;
		return {
			bank,
			wards,
			missing,
			population,
			areaKm2,
			density: ratio(population, areaKm2),
			pois:
				!missing.length && data.pois
					? sumOrNull(wards.map((ward) => ward.pois))
					: null,
			poiGroups: wardPoiGroups(data, new Set(codes)),
			companies,
		};
	});
}

/** A bank total requires a complete set of ward figures. */
function sumOrNull(values: readonly (number | null)[]): number | null {
	if (!values.length) return null;
	let total = 0;
	for (const value of values) {
		if (value === null || !Number.isFinite(value)) return null;
		total += value;
	}
	return total;
}

/* ----------------------------------------------------------------- bridges */

/**
 * Bridges the spec names over the Hương, restricted to those the road layer
 * actually carries. A name with no road feature is reported as absent instead of
 * being drawn from imagination.
 */
export const bridgeCandidateNames: readonly string[] = [
	"Cầu Trường Tiền",
	"Cầu Phú Xuân",
	"Cầu Dã Viên",
	"Cầu Nguyễn Hoàng",
	"Cầu Chợ Dinh",
	"Cầu Bạch Hổ",
];

/** Points within this distance of each bridge end count as the bridgehead. */
export const bridgeScanRadiusKm = 0.25;

type Position = [number, number];

function lineVertices(feature: GeoJSON.Feature): Position[] {
	const geometry = feature.geometry;
	if (!geometry) return [];
	const chains =
		geometry.type === "LineString"
			? [geometry.coordinates]
			: geometry.type === "MultiLineString"
				? geometry.coordinates
				: [];
	const vertices: Position[] = [];
	for (const chain of chains as unknown[]) {
		if (!Array.isArray(chain)) continue;
		for (const entry of chain) {
			if (
				Array.isArray(entry) &&
				typeof entry[0] === "number" &&
				typeof entry[1] === "number" &&
				Number.isFinite(entry[0]) &&
				Number.isFinite(entry[1])
			)
				vertices.push([entry[0], entry[1]]);
		}
	}
	return vertices;
}

function roadName(feature: GeoJSON.Feature): string {
	const name = (feature.properties as Record<string, unknown> | null)?.name;
	return typeof name === "string" ? name.trim() : "";
}

const asPoint = (value: Position): Coordinates => ({
	lon: value[0],
	lat: value[1],
});

export type BridgeSpan = {
	name: string;
	segments: number;
	vertices: number;
	/** The two farthest vertices of the named road geometry. */
	ends: [Coordinates, Coordinates];
	/** Straight distance between those ends; includes the approach segments. */
	spanKm: number;
};

/**
 * The named bridge road as one span: the farthest-apart pair of vertices across
 * every segment carrying that name. Bridge approaches belong to the same name in
 * the source, so the span is a straight reading of the road geometry, not an
 * official structure length.
 */
export function bridgeSpans(
	data: Data,
	names: readonly string[] = bridgeCandidateNames,
): BridgeSpan[] {
	const spans: BridgeSpan[] = [];
	for (const name of names) {
		const vertices: Position[] = [];
		let segments = 0;
		for (const feature of data.roads?.features ?? []) {
			if (roadName(feature) !== name) continue;
			const own = lineVertices(feature);
			if (!own.length) continue;
			segments += 1;
			vertices.push(...own);
		}
		if (!vertices.length) continue;
		let best = { km: -1, a: vertices[0], b: vertices[0] };
		for (let i = 0; i < vertices.length; i += 1) {
			for (let j = i + 1; j < vertices.length; j += 1) {
				const km = distanceKm(asPoint(vertices[i]), asPoint(vertices[j]));
				if (km > best.km) best = { km, a: vertices[i], b: vertices[j] };
			}
		}
		if (!(best.km > 0)) continue;
		spans.push({
			name,
			segments,
			vertices: vertices.length,
			ends: [asPoint(best.a), asPoint(best.b)],
			spanKm: best.km,
		});
	}
	return spans;
}

/** Names the layer does not carry, so the screen can say a bridge is unmeasured. */
export function missingBridges(
	data: Data,
	names: readonly string[] = bridgeCandidateNames,
): string[] {
	const present = new Set(bridgeSpans(data, names).map((span) => span.name));
	return names.filter((name) => !present.has(name));
}

export type BridgeEndSide = "north" | "south";

export type BridgeBearing = {
	name: string;
	north: Coordinates;
	south: Coordinates;
};

/** Each span's ends labelled by latitude: the larger latitude is the north end. */
export function bridgeBearings(spans: readonly BridgeSpan[]): BridgeBearing[] {
	return spans.map((span) => {
		const [first, second] = span.ends;
		const north = first.lat >= second.lat ? first : second;
		const south = first.lat >= second.lat ? second : first;
		return { name: span.name, north, south };
	});
}

export type Bridgehead = {
	name: string;
	spanKm: number;
	north: number;
	south: number;
	radiusKm: number;
	/** Straight difference between the two bridgeheads; no competition reading. */
	gap: number;
};

/**
 * The bridgehead effect, counted on the filtered POI layer: points within the
 * scan radius of each end. A point close to both ends counts once per end,
 * because the two ends are measured separately.
 */
export function bridgeheads(
	data: Data,
	spans: readonly BridgeSpan[],
	radiusKm: number = bridgeScanRadiusKm,
): Bridgehead[] {
	const points: Coordinates[] = [];
	for (const feature of data.pois?.features ?? []) {
		const coordinates = coordinatesOf(feature);
		if (coordinates) points.push(coordinates);
	}
	const radius = Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : 0;
	return bridgeBearings(spans).map((bearing) => {
		let north = 0;
		let south = 0;
		for (const point of points) {
			if (distanceKm(point, bearing.north) <= radius) north += 1;
			if (distanceKm(point, bearing.south) <= radius) south += 1;
		}
		return {
			name: bearing.name,
			spanKm: spans.find((span) => span.name === bearing.name)?.spanKm ?? 0,
			north,
			south,
			radiusKm: radius,
			gap: north - south,
		};
	});
}

/** The filtered POIs of one bank, in layer order, as selections to highlight. */
export function bankPois(
	data: Data,
	bank: Bank,
): { name: string; feature: GeoJSON.Feature }[] {
	const codes = new Set(bankWardCodes[bank]);
	const found: { name: string; feature: GeoJSON.Feature }[] = [];
	for (const feature of data.pois?.features ?? []) {
		const props = (feature.properties ?? {}) as Record<string, unknown>;
		if (!codes.has(String(props.ward ?? ""))) continue;
		found.push({ name: String(props.name ?? ""), feature });
	}
	return found;
}

/** Filtered POIs within the scan radius of each end of one span. */
export function bridgeheadPois(
	data: Data,
	span: BridgeSpan,
	radiusKm: number = bridgeScanRadiusKm,
): { north: GeoJSON.Feature[]; south: GeoJSON.Feature[] } {
	const [bearing] = bridgeBearings([span]);
	const radius = Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : 0;
	const found: { north: GeoJSON.Feature[]; south: GeoJSON.Feature[] } = {
		north: [],
		south: [],
	};
	for (const feature of data.pois?.features ?? []) {
		const coordinates = coordinatesOf(feature);
		if (!coordinates) continue;
		if (distanceKm(coordinates, bearing.north) <= radius)
			found.north.push(feature);
		if (distanceKm(coordinates, bearing.south) <= radius)
			found.south.push(feature);
	}
	return found;
}

export type CrossBankReach = {
	name: string;
	/** The end on the same bank as the point, by latitude. */
	nearSide: BridgeEndSide;
	nearKm: number;
	farKm: number;
};

/**
 * Straight distance from a point to both ends of each bridge, and the end it sits
 * on. There is no walking time and no routed distance here: the project has no
 * routing network, and BS-07 forbids inventing one.
 */
export function crossBankReach(
	spans: readonly BridgeSpan[],
	point: Coordinates,
): CrossBankReach[] {
	return bridgeBearings(spans)
		.map((bearing) => {
			const toNorth = distanceKm(point, bearing.north);
			const toSouth = distanceKm(point, bearing.south);
			return {
				name: bearing.name,
				nearSide: (toNorth <= toSouth ? "north" : "south") as BridgeEndSide,
				nearKm: Math.min(toNorth, toSouth),
				farKm: Math.max(toNorth, toSouth),
			};
		})
		.sort((left, right) => left.nearKm - right.nearKm);
}
