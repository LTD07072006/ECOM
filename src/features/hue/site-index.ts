/**
 * Huế site comparison — the checked-in reference set and the compact road box
 * index. Both are pure data keyed to one content digest and formula version, so
 * the comparison can repaint in a frame without rebuilding either from 13 MB of
 * roads.
 *
 * The digest is the one the page already carries: `layerVersion` hashes the five
 * published files on the server and sends it with the markup. A reference set
 * generated from other bytes or another formula version therefore never reaches
 * a click — the guard fails and `site-score.ts` falls back to the direct path
 * on the same layers.
 */

import type { Data } from "./model";
import {
	type GeneratedReferenceCoverage,
	SITE_FORMULA_VERSION,
	SITE_REFERENCE_COUNTS,
	SITE_REFERENCE_COVERAGE,
	SITE_REFERENCE_FORMAT,
	SITE_REFERENCE_SAMPLES,
	SITE_REFERENCE_SUMMARY,
	SITE_REFERENCE_UNIT,
	SITE_REFERENCE_UNIT_INFO,
	SITE_REFERENCE_VERSION,
} from "./site-reference.generated";
import {
	ROAD_BOX_DATA,
	ROAD_BOX_FEATURES,
	ROAD_BOX_FORMAT,
	ROAD_BOX_ORIGIN,
	ROAD_BOX_UNITS,
} from "./site-road-box.generated";
import { datasetOrder } from "./workspace-data";

export {
	SITE_FORMULA_VERSION,
	SITE_REFERENCE_COUNTS,
	SITE_REFERENCE_COVERAGE,
	SITE_REFERENCE_FORMAT,
	SITE_REFERENCE_SUMMARY,
	SITE_REFERENCE_UNIT,
	SITE_REFERENCE_UNIT_INFO,
	SITE_REFERENCE_VERSION,
};

/** One reference ward: a recorded point scored at the same target and radius. */
export type ReferenceSample = {
	ward: string;
	demand: number;
	competition: number;
	access: number;
};

export type ReferenceCoverage = GeneratedReferenceCoverage;

/** A decoded road index: west/south/east/north int16 quads per road feature. */
export type RoadBoxes = {
	quads: Int16Array;
	originLon: number;
	originLat: number;
	/** Quantised units per degree, so a stored value is `degrees * units`. */
	units: number;
	features: number;
};

/** Typed arrays read the platform's byte order, and the file is little endian. */
function littleEndian(): boolean {
	return new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
}

/**
 * True when the layers on this page are the files the index was generated from:
 * the served digest matches, the format matches, and every layer still carries
 * the recorded count. A filtered or hand-built collection keeps the layer's
 * identity but not its size, so it takes the direct path instead.
 */
function usable(data: Data): boolean {
	if (data.version !== SITE_REFERENCE_VERSION) return false;
	if (SITE_REFERENCE_FORMAT !== 2 || ROAD_BOX_FORMAT !== 1) return false;
	return datasetOrder.every(
		(key) => (data[key]?.features.length ?? -1) === SITE_REFERENCE_COUNTS[key],
	);
}

/**
 * The reference set for one industry/sector and radius, or null to score it
 * directly. Covers all 5 exact industries + 3 legacy sectors × 5 radii
 * (`0.25, 0.5, 0.75, 1, 2` km).
 */
export function precomputedSamples(
	data: Data,
	target: string,
	radiusKm: number,
): readonly ReferenceSample[] | null {
	if (!usable(data)) return null;
	return SITE_REFERENCE_SAMPLES[`${target}|${radiusKm}`] ?? null;
}

/**
 * Coverage report entry for one industry/sector and radius when the checked-in
 * reference is active, or null otherwise.
 */
export function precomputedCoverage(
	data: Data,
	target: string,
	radiusKm: number,
): ReferenceCoverage | null {
	if (!usable(data)) return null;
	return SITE_REFERENCE_COVERAGE[`${target}|${radiusKm}`] ?? null;
}

let decoded: RoadBoxes | null | undefined;

/**
 * The road index, decoded once per page, or null when the layers are not the
 * generated ones. Quad values are delta-coded along the feature order so the
 * file stays small; the cumulative sum is exact in int16 because each stored box
 * value itself fits the type.
 */
export function roadBoxes(data: Data): RoadBoxes | null {
	if (!usable(data)) return null;
	if (decoded !== undefined) return decoded;
	const quads = decodeRoadBoxes(ROAD_BOX_DATA);
	decoded =
		quads && quads.length >= ROAD_BOX_FEATURES * 4
			? {
					quads,
					originLon: ROAD_BOX_ORIGIN.lon,
					originLat: ROAD_BOX_ORIGIN.lat,
					units: ROAD_BOX_UNITS,
					features: ROAD_BOX_FEATURES,
				}
			: null;
	return decoded;
}

function decodeRoadBoxes(base64: string): Int16Array | null {
	if (!littleEndian()) return null;
	try {
		const binary = atob(base64);
		const bytes = new Uint8Array(binary.length);
		for (let index = 0; index < binary.length; index += 1)
			bytes[index] = binary.charCodeAt(index);
		const quads = new Int16Array(bytes.buffer, 0, bytes.length >> 1);
		for (let index = 4; index < quads.length; index += 1)
			quads[index] += quads[index - 4];
		return quads;
	} catch {
		// A truncated or rewritten file is a miss, not a crash: score directly.
		return null;
	}
}
