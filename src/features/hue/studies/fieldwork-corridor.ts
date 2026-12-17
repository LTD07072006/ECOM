/**
 * Fieldwork corridor — the approach to one bridge read from the loaded layers:
 * the actual named road geometry across the Hương, the 250 m ends, the streets
 * and alleys that connect to them, and the point counts inside each end.
 *
 * Pure module: no React, no DOM, no network. A straight line between two points
 * is never called a route here; the only straight figure is the span between the
 * farthest vertices of the published road, labelled as such.
 */

import type { Data } from "../model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	pointProperties,
} from "../points";
import {
	bridgeBearings,
	bridgeheadPois,
	bridgeScanRadiusKm,
	bridgeSpans,
	missingBridges,
} from "../river";
import {
	pointToRoadMetres,
	type RoadProperties,
	roadProperties,
} from "../roads";

/** The published scan radius at each bridge end, in kilometres. */
export const fieldworkScanKm = bridgeScanRadiusKm;

/** Named roads listed per bridge end; the rest stay uncounted, never guessed. */
export const fieldworkRoadLimit = 8;

/** A named road that reaches the bridge end, grouped across its OSM segments. */
export type FieldRoad = {
	name: string;
	kind: string;
	alley: boolean;
	segments: number;
	/** Shortest distance from the end point to this road's centre line. */
	meters: number;
	oneway: string;
	surface: string;
};

export type FieldEnd = {
	side: "north" | "south";
	coordinates: Coordinates;
	/** Every POI of the analysis layer inside the radius, named or not. */
	poiTotal: number;
	/** The named subset of `poiTotal`; the two figures are never merged. */
	poiNamed: number;
	/** Named roads inside the radius, nearest first. */
	roads: FieldRoad[];
	/** Segments inside the radius that carry no name, so cannot be listed. */
	unnamedSegments: number;
};

export type FieldCorridor = {
	name: string;
	/** Straight distance between the two farthest vertices, approach included. */
	spanKm: number;
	segments: number;
	vertices: number;
	north: FieldEnd;
	south: FieldEnd;
	midpoint: Coordinates;
};

type Box = { west: number; south: number; east: number; north: number };

const roadBoxes = new WeakMap<GeoJSON.Feature, Box | null>();

function lineChains(feature: GeoJSON.Feature): unknown[] {
	const geometry = feature.geometry;
	if (geometry?.type === "LineString") return [geometry.coordinates];
	if (geometry?.type === "MultiLineString") return geometry.coordinates;
	return [];
}

/** Vertex extent of one feature, cached: a road segment never moves. */
function featureBox(feature: GeoJSON.Feature): Box | null {
	const cached = roadBoxes.get(feature);
	if (cached !== undefined) return cached;
	let box: Box | null = null;
	for (const chain of lineChains(feature)) {
		if (!Array.isArray(chain)) continue;
		for (const entry of chain) {
			if (
				!Array.isArray(entry) ||
				typeof entry[0] !== "number" ||
				typeof entry[1] !== "number" ||
				!Number.isFinite(entry[0]) ||
				!Number.isFinite(entry[1])
			)
				continue;
			box ??= {
				west: entry[0],
				south: entry[1],
				east: entry[0],
				north: entry[1],
			};
			box.west = Math.min(box.west, entry[0]);
			box.east = Math.max(box.east, entry[0]);
			box.south = Math.min(box.south, entry[1]);
			box.north = Math.max(box.north, entry[1]);
		}
	}
	roadBoxes.set(feature, box);
	return box;
}

const metresPerDegree = 111_320;

/**
 * Named roads within `meters` of one bridge end. The feature box is widened by
 * the same radius before the exact segment distance runs, so a road whose
 * centre line passes near the point can never be skipped by the prefilter.
 */
export function roadsWithin(
	data: Data,
	point: Coordinates,
	meters: number,
	limit: number = fieldworkRoadLimit,
): { roads: FieldRoad[]; unnamedSegments: number } {
	if (!(meters > 0) || limit <= 0) return { roads: [], unnamedSegments: 0 };
	const dLat = meters / metresPerDegree;
	const dLon =
		meters /
		(metresPerDegree * Math.max(0.2, Math.cos((point.lat * Math.PI) / 180)));
	const groups = new Map<string, FieldRoad>();
	let unnamedSegments = 0;
	for (const feature of data.roads?.features ?? []) {
		const box = featureBox(feature);
		if (!box) continue;
		if (box.north < point.lat - dLat || box.south > point.lat + dLat) continue;
		if (box.east < point.lon - dLon || box.west > point.lon + dLon) continue;
		const props = roadProperties(feature);
		const distance = pointToRoadMetres([point.lon, point.lat], feature);
		if (!(distance <= meters)) continue;
		if (!props.name) {
			unnamedSegments += 1;
			continue;
		}
		addRoad(groups, props, distance);
	}
	return {
		roads: [...groups.values()]
			.sort(
				(left, right) =>
					left.meters - right.meters ||
					left.name.localeCompare(right.name, "vi"),
			)
			.slice(0, limit),
		unnamedSegments,
	};
}

/** One segment folded into the group for its name and class. */
function addRoad(
	groups: Map<string, FieldRoad>,
	props: RoadProperties,
	distance: number,
) {
	const key = `${props.name}|${props.kind}`;
	const current = groups.get(key);
	if (!current) {
		groups.set(key, {
			name: props.name,
			kind: props.kind,
			alley: props.alley,
			segments: 1,
			meters: distance,
			oneway: props.oneway,
			surface: props.surface,
		});
		return;
	}
	current.segments += 1;
	if (distance < current.meters) {
		current.meters = distance;
		current.oneway = props.oneway;
		current.surface = props.surface;
	}
}

/**
 * One bridge end. The bridge's own road is left out of the connecting list: it
 * is the span the panel already reports, not a street that reaches the end.
 */
function fieldEnd(
	data: Data,
	side: "north" | "south",
	coordinates: Coordinates,
	meters: number,
	spanName: string,
): FieldEnd {
	const { roads, unnamedSegments } = roadsWithin(
		data,
		coordinates,
		meters,
		fieldworkRoadLimit + 1,
	);
	return {
		side,
		coordinates,
		poiTotal: 0,
		poiNamed: 0,
		roads: roads
			.filter((road) => road.name !== spanName)
			.slice(0, fieldworkRoadLimit),
		unnamedSegments,
	};
}

/** One corridor per bridge whose road geometry the layer carries. */
export function fieldCorridors(
	data: Data,
	scanKm: number = fieldworkScanKm,
	meters: number = scanKm * 1000,
): FieldCorridor[] {
	if (!data.roads?.features?.length) return [];
	return bridgeSpans(data).map((span) => {
		const [bearing] = bridgeBearings([span]);
		const heads = bridgeheadPois(data, span, scanKm);
		const north = fieldEnd(data, "north", bearing.north, meters, span.name);
		const south = fieldEnd(data, "south", bearing.south, meters, span.name);
		const named = (features: GeoJSON.Feature[]) =>
			features.filter((feature) => pointProperties(feature).name).length;
		north.poiTotal = heads.north.length;
		north.poiNamed = named(heads.north);
		south.poiTotal = heads.south.length;
		south.poiNamed = named(heads.south);
		return {
			name: span.name,
			spanKm: span.spanKm,
			segments: span.segments,
			vertices: span.vertices,
			north,
			south,
			midpoint: {
				lon: (span.ends[0].lon + span.ends[1].lon) / 2,
				lat: (span.ends[0].lat + span.ends[1].lat) / 2,
			},
		};
	});
}

export function corridorNamed(
	corridors: readonly FieldCorridor[],
	name: string | null,
): FieldCorridor | null {
	if (!name) return null;
	return corridors.find((corridor) => corridor.name === name) ?? null;
}

/**
 * The two bridge ends as the page's survey centres, north first. Only the
 * centres: the 250 m scan radius belongs to this page and never travels into the
 * shared scope, where Customers, Sites and the map keep their own radius.
 */
export function corridorCentres(corridor: FieldCorridor): Coordinates[] {
	return [corridor.north.coordinates, corridor.south.coordinates];
}

/** Bridges the road layer does not carry, so the screen can say so. */
export function corridorsMissing(data: Data): string[] {
	return data.roads?.features?.length ? missingBridges(data) : [];
}

export type FieldStopCandidate = {
	id: string;
	name: string;
	kind: string;
	ward: string;
	/** Straight distance from the bridge end, in kilometres. */
	km: number;
	side: "north" | "south";
	feature: GeoJSON.Feature;
};

/**
 * Named points inside the two 250 m ends, as stops a person can walk to. An
 * unnamed point is not a stopping place: it has no name to write on a sheet and
 * the route endpoint refuses it.
 */
export function stopCandidates(
	data: Data,
	corridor: FieldCorridor,
	limitPerEnd = 4,
): FieldStopCandidate[] {
	const found: FieldStopCandidate[] = [];
	for (const end of [corridor.north, corridor.south]) {
		for (const feature of data.pois?.features ?? []) {
			const point = coordinatesOf(feature);
			if (!point) continue;
			const props = pointProperties(feature);
			if (!props.id || !props.name) continue;
			const km = distanceKm(end.coordinates, point);
			if (!(km <= fieldworkScanKm)) continue;
			found.push({
				id: props.id,
				name: props.name,
				kind: props.kind,
				ward: props.ward,
				km,
				side: end.side,
				feature,
			});
		}
	}
	// A short span can put one point inside both ends; the nearest end wins, so
	// the suggestion list never offers the same stop twice.
	const seen = new Set<string>();
	const perEnd: Record<FieldStopCandidate["side"], number> = {
		north: 0,
		south: 0,
	};
	const candidates: FieldStopCandidate[] = [];
	for (const row of found.sort((left, right) => left.km - right.km)) {
		if (seen.has(row.id) || perEnd[row.side] >= limitPerEnd) continue;
		seen.add(row.id);
		perEnd[row.side] += 1;
		candidates.push(row);
	}
	return candidates;
}
