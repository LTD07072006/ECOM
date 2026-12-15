/**
 * Market-gap shortlists for the site-comparison panel.
 * Pure module: no React, safe to unit test.
 *
 * Thresholds are read off the recorded rows themselves (median, upper-quartile
 * median) so the panel can print the exact numbers it used. Rows whose status
 * is `missing` or `zero` never enter either list: a ward with no sector POI is
 * not proof of absent supply, and a missing figure is not a low one.
 */

import type { GapRow } from "./site-score";

export type GapPick = {
	code: string;
	name: string;
	population: number;
	count: number;
};

export type GapThresholds = {
	/** Population of the median recorded ward. */
	populationMedian: number;
	/** Sector POI count of the median recorded ward. */
	countMedian: number;
	/** Median of the upper half of recorded ratios. */
	ratioThirdQuartile: number;
};

export type GapShortlists = {
	/** High population, low recorded supply. */
	opportunity: GapPick[];
	/** Dense recorded supply on the same ratio. */
	saturation: GapPick[];
	/** Null when no ward has a recorded figure for this sector. */
	thresholds: GapThresholds | null;
};

export const gapShortlistSize = 5;

function median(sorted: number[]): number {
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 1
		? sorted[middle]
		: (sorted[middle - 1] + sorted[middle]) / 2;
}

function upperMedian(sorted: number[]): number {
	return median(sorted.slice(Math.floor(sorted.length / 2)));
}

function recorded(rows: GapRow[]): GapRow[] {
	return rows.filter(
		(row) =>
			row.status === "known" &&
			typeof row.population === "number" &&
			row.population > 0 &&
			typeof row.count === "number" &&
			Number.isFinite(row.count) &&
			typeof row.ratio === "number" &&
			Number.isFinite(row.ratio),
	);
}

function pick(row: GapRow): GapPick {
	return {
		code: row.code,
		name: row.name,
		population: row.population ?? 0,
		count: row.count ?? 0,
	};
}

export function gapShortlists(rows: GapRow[]): GapShortlists {
	const known = recorded(rows);
	if (!known.length) {
		return { opportunity: [], saturation: [], thresholds: null };
	}

	const populationMedian = median(
		known.map((row) => row.population ?? 0).sort((a, b) => a - b),
	);
	const countMedian = median(
		known.map((row) => row.count ?? 0).sort((a, b) => a - b),
	);
	const ratioThirdQuartile = upperMedian(
		known.map((row) => row.ratio ?? 0).sort((a, b) => a - b),
	);

	const opportunity = known
		.filter(
			(row) =>
				(row.population ?? 0) >= populationMedian &&
				(row.count ?? 0) <= countMedian,
		)
		.sort(
			(a, b) =>
				(b.population ?? 0) - (a.population ?? 0) ||
				(a.count ?? 0) - (b.count ?? 0) ||
				a.name.localeCompare(b.name),
		)
		.slice(0, gapShortlistSize)
		.map(pick);

	const saturation = known
		.filter(
			(row) =>
				(row.ratio ?? 0) >= ratioThirdQuartile &&
				(row.count ?? 0) >= countMedian,
		)
		.sort(
			(a, b) =>
				(b.ratio ?? 0) - (a.ratio ?? 0) ||
				(b.count ?? 0) - (a.count ?? 0) ||
				a.name.localeCompare(b.name),
		)
		.slice(0, gapShortlistSize)
		.map(pick);

	return {
		opportunity,
		saturation,
		thresholds: { populationMedian, countMedian, ratioThirdQuartile },
	};
}
