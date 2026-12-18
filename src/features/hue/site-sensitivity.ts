/**
 * Mặt bằng — độ nhạy của thứ hạng theo năm bộ trọng số ba trục.
 *
 * Pure module: no React, no data read. Scores arrive already computed by
 * `scoreSites`; this file only ranks them inside each weight set. Ranks never
 * cross sets, an unplaced site is missing rather than last, and equal scores
 * share a rank.
 */

import type { Pillars } from "./site-score";

/**
 * A fixed stress set, in percent: the three pillars re-weighted five ways.
 * They are a documented view, not evidence about which weight is true.
 */
export const sensitivityWeights: readonly Pillars[] = [
	{ demand: 40, competition: 35, access: 25 },
	{ demand: 60, competition: 20, access: 20 },
	{ demand: 25, competition: 55, access: 20 },
	{ demand: 25, competition: 25, access: 50 },
	{ demand: 34, competition: 33, access: 33 },
];

export type SensitivityPresetMeta = {
	weights: Pillars;
	label: string;
	name: { vi: string; en: string };
};

export const sensitivityPresetMeta: readonly SensitivityPresetMeta[] = [
	{
		weights: sensitivityWeights[0],
		label: "40/35/25",
		name: { vi: "Cân bằng mặc định", en: "Default balanced" },
	},
	{
		weights: sensitivityWeights[1],
		label: "60/20/20",
		name: { vi: "Ưu tiên nhu cầu", en: "Demand-first" },
	},
	{
		weights: sensitivityWeights[2],
		label: "25/55/20",
		name: { vi: "Ưu tiên ít cạnh tranh", en: "Low-competition-first" },
	},
	{
		weights: sensitivityWeights[3],
		label: "25/25/50",
		name: { vi: "Ưu tiên tiếp cận", en: "Access-first" },
	},
	{
		weights: sensitivityWeights[4],
		label: "34/33/33",
		name: { vi: "Gần đều ba trục", en: "Near-equal split" },
	},
];

/** `40/35/25` — the demand / competition / access split as printed. */
export function sensitivityLabel(weights: Pillars): string {
	return `${weights.demand}/${weights.competition}/${weights.access}`;
}

export type SensitivityScenario = {
	weights: Pillars;
	/** One score per site in input order; null is a site the score could not place. */
	scores: readonly (number | null)[];
};

export type SensitivityRow = {
	/** Site order from the input. */
	index: number;
	scores: (number | null)[];
	ranks: (number | null)[];
	/** Weight sets where this site ranked first against at least one other site. */
	wins: number;
	/** Weight sets where this site shared rank 1 with another site. */
	ties: number;
	/** Weight sets where the site could not be placed. */
	missing: number;
	best: number | null;
	worst: number | null;
	/** Worst rank minus best rank over the sets that placed the site. */
	range: number | null;
	/** Placed in every set at exactly one rank. */
	stable: boolean;
};

function emptyRow(index: number): SensitivityRow {
	return {
		index,
		scores: [],
		ranks: [],
		wins: 0,
		ties: 0,
		missing: 0,
		best: null,
		worst: null,
		range: null,
		stable: false,
	};
}

/**
 * Per-site ranks across the weight sets, plus the counts the report prints.
 * A site wins a set only when another site was scored there too; being the sole
 * placeable site is not a win.
 */
export function weightSensitivity(
	scenarios: readonly SensitivityScenario[],
): SensitivityRow[] {
	const siteCount = scenarios.reduce(
		(total, scenario) => Math.max(total, scenario.scores.length),
		0,
	);
	const rows = Array.from({ length: siteCount }, (_, index) => emptyRow(index));

	for (const scenario of scenarios) {
		const scored: { index: number; score: number }[] = [];
		for (let index = 0; index < siteCount; index += 1) {
			const score = scenario.scores[index];
			if (typeof score === "number" && Number.isFinite(score))
				scored.push({ index, score });
		}
		const sorted = [...scored].sort(
			(a, b) => b.score - a.score || a.index - b.index,
		);
		const place = new Map<number, number>();
		let previous: number | null = null;
		let previousRank = 0;
		sorted.forEach((entry, position) => {
			const rank = entry.score === previous ? previousRank : position + 1;
			place.set(entry.index, rank);
			previous = entry.score;
			previousRank = rank;
		});
		const leaders = sorted.filter(
			(entry) => place.get(entry.index) === 1,
		).length;

		for (const row of rows) {
			const rank = place.get(row.index) ?? null;
			const score = scenario.scores[row.index] ?? null;
			row.scores.push(typeof score === "number" ? score : null);
			row.ranks.push(rank);
			if (rank === null) {
				row.missing += 1;
				continue;
			}
			row.best = row.best === null ? rank : Math.min(row.best, rank);
			row.worst = row.worst === null ? rank : Math.max(row.worst, rank);
			if (rank === 1 && scored.length > 1) row.wins += 1;
			if (rank === 1 && leaders > 1) row.ties += 1;
		}
	}

	for (const row of rows) {
		row.range =
			row.best === null || row.worst === null ? null : row.worst - row.best;
		row.stable = row.missing === 0 && row.range === 0;
	}
	return rows;
}
