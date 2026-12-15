import type { GapRow } from "./site-score";

export const gapShortlistSize = 5;
type Recorded = GapRow & { population: number; count: number; ratio: number };

// Zero recorded outlets is not evidence of an empty market. Never divide by it.
export function gapShortlists(rows: GapRow[]) {
	const known = rows.filter(
		(row): row is Recorded =>
			row.status === "known" &&
			!!row.population &&
			!!row.count &&
			row.ratio !== null &&
			Number.isFinite(row.ratio),
	);
	const populations = known.map((row) => row.population).sort((a, b) => a - b);
	const mid = Math.floor(populations.length / 2);
	const populationMedian =
		populations.length % 2
			? populations[mid]
			: (populations[mid - 1] + populations[mid]) / 2;
	const opportunity = known
		.filter((row) => row.population >= populationMedian)
		.sort(
			(a, b) =>
				b.ratio - a.ratio ||
				b.population - a.population ||
				a.code.localeCompare(b.code),
		)
		.slice(0, gapShortlistSize);
	const saturation = known
		.sort(
			(a, b) =>
				a.ratio - b.ratio || b.count - a.count || a.code.localeCompare(b.code),
		)
		.slice(0, gapShortlistSize);
	return {
		opportunity,
		saturation,
		thresholds: known.length ? { populationMedian } : null,
	};
}
