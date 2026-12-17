/**
 * Huế §4.4 — "jump to a lat, lng" typed or pasted into the search box: the
 * city bounds, the ward that actually holds the point, and the nearest five
 * places and five business sites in metres.
 *
 * Pure module: no React, no DOM, no map instance and no network. The parser is
 * the peer slice's `./coordinates`, so this file holds only the rules a paste
 * has to satisfy.
 */

import type { Locale } from "../../lib/i18n/locale";
import { parseCoordinates } from "./coordinates";
import type { Data } from "./model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	pointProperties,
} from "./points";
import { wardCodesAt } from "./radius-focus";
import { wardNames } from "./roads";

/** The box a pasted point must fall inside (spec §4.4): 15.9–16.8 N, 107.0–108.3 E. */
export const hueCoordinateBounds = {
	south: 15.9,
	north: 16.8,
	west: 107,
	east: 108.3,
} as const;

/** How many places and how many business sites one jump lists. */
export const jumpNeighbourCount = 5;

export type JumpNeighbour = {
	dataset: "pois" | "companies";
	feature: GeoJSON.Feature;
	distanceKm: number;
};

export type CoordinateJump = {
	point: Coordinates;
	/** False for a readable coordinate outside the city: no ward, no list. */
	inside: boolean;
	wardCode: string;
	wardName: string;
	/** The five nearest places, then the five nearest business sites. */
	neighbours: JumpNeighbour[];
};

export function inHueBounds(point: Coordinates): boolean {
	return (
		point.lat >= hueCoordinateBounds.south &&
		point.lat <= hueCoordinateBounds.north &&
		point.lon >= hueCoordinateBounds.west &&
		point.lon <= hueCoordinateBounds.east
	);
}

/**
 * Nearest points to a centre, `count` of each dataset, nearest first. Ties break
 * on the published id, so two runs of the same data list the same ten rows.
 */
export function jumpNeighbours(
	data: Data,
	point: Coordinates,
	count = jumpNeighbourCount,
): JumpNeighbour[] {
	const limit = Math.max(0, Math.floor(count));
	const rows: JumpNeighbour[] = [];
	for (const dataset of ["pois", "companies"] as const) {
		const nearest: JumpNeighbour[] = [];
		for (const feature of data[dataset]?.features ?? []) {
			if (dataset === "companies" && !pointProperties(feature).sample) continue;
			const at = coordinatesOf(feature);
			if (!at) continue;
			nearest.push({
				dataset,
				feature,
				distanceKm: distanceKm(point, at),
			});
		}
		nearest.sort(
			(a, b) =>
				a.distanceKm - b.distanceKm ||
				pointProperties(a.feature).id.localeCompare(
					pointProperties(b.feature).id,
				),
		);
		rows.push(...nearest.slice(0, limit));
	}
	return rows;
}

/**
 * One pasted coordinate as a jump target, or null when the text is not a
 * coordinate at all (an ordinary name query must keep searching by name).
 * A point outside the city keeps its camera answer but lists nothing.
 */
export function coordinateJump(
	data: Data,
	text: string,
): CoordinateJump | null {
	const parsed = parseCoordinates(text);
	if (!parsed) return null;
	const [lon, lat] = parsed;
	const point = { lon, lat };
	const inside = inHueBounds(point);
	const wardCode = inside ? (wardCodesAt(data, [point])[0] ?? "") : "";
	return {
		point,
		inside,
		wardCode,
		wardName: wardCode ? (wardNames(data).get(wardCode) ?? "") : "",
		neighbours: inside ? jumpNeighbours(data, point) : [],
	};
}

/** Metres, which is how a jump list states a walk: `142 m`, not `0,14 km`. */
export function formatJumpDistance(distanceKm: number, locale: Locale): string {
	if (!Number.isFinite(distanceKm) || distanceKm < 0) return "—";
	const metres = distanceKm * 1000;
	const text = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
		maximumFractionDigits: metres < 100 ? 1 : 0,
	}).format(metres);
	return `${text} m`;
}
