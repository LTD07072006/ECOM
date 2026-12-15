/**
 * HUE-22 — ward-level business-location score for a coffee shop.
 * Pure module: no React, no revenue, safe to unit test.
 *
 * Every criterion is an areal density (count or length per km²) so the weight
 * sum means the same thing for each term. A criterion only earns points from
 * the published layers the page already shows; nothing is interpolated.
 */

import type { Data } from "./model";
import { poiGroup, pointProperties } from "./points";
import { wardAdmin, wardRecords } from "./wards";

export type CoffeeCriterionKey =
	| "density"
	| "schools"
	| "competition"
	| "transport"
	| "tourism"
	| "support";

/** `negative` means a lower value earns more points (competition). */
export type CoffeeDirection = "positive" | "negative";

export type CoffeeCriterion = {
	key: CoffeeCriterionKey;
	label: { vi: string; en: string };
	unit: { vi: string; en: string };
	direction: CoffeeDirection;
	defaultWeight: number;
	/** One-line definition shown beside the weight box. */
	method: { vi: string; en: string };
};

/** The six illustrated weights from HUE-22; they sum to exactly 100. */
export const coffeeCriteria: readonly CoffeeCriterion[] = [
	{
		key: "density",
		label: { vi: "Mật độ dân số", en: "Population density" },
		unit: { vi: "người/km²", en: "people/km²" },
		direction: "positive",
		defaultWeight: 25,
		method: {
			vi: "Dân số hồ sơ chia diện tích hồ sơ.",
			en: "Recorded population over recorded area.",
		},
	},
	{
		key: "schools",
		label: { vi: "Tiếp cận trường học", en: "School access" },
		unit: { vi: "điểm giáo dục/km²", en: "education sites/km²" },
		direction: "positive",
		defaultWeight: 20,
		method: {
			vi: "Điểm nhóm giáo dục trong địa bàn chia diện tích.",
			en: "Education-group points in the ward over its area.",
		},
	},
	{
		key: "competition",
		label: { vi: "Mức cạnh tranh", en: "Competition level" },
		unit: { vi: "quán cà phê/km²", en: "cafés/km²" },
		direction: "negative",
		defaultWeight: 20,
		method: {
			vi: "Quán cà phê (loại cafe) chia diện tích; ít hơn được điểm cao hơn. Địa bàn chưa ghi nhận quán nào bị coi là thiếu dữ liệu.",
			en: "Cafés (kind cafe) over area; fewer earns more. A ward with no recorded café counts as insufficient, not as best.",
		},
	},
	{
		key: "transport",
		label: { vi: "Tiếp cận giao thông", en: "Transport access" },
		unit: { vi: "km đường/km²", en: "road km/km²" },
		direction: "positive",
		defaultWeight: 15,
		method: {
			vi: "Chiều dài đường đã cắt theo địa bàn chia diện tích.",
			en: "Road length clipped into the ward over its area.",
		},
	},
	{
		key: "tourism",
		label: { vi: "Địa điểm du lịch", en: "Tourism places" },
		unit: { vi: "điểm du lịch/km²", en: "tourism sites/km²" },
		direction: "positive",
		defaultWeight: 10,
		method: {
			vi: "Điểm nhóm du lịch trong địa bàn chia diện tích.",
			en: "Tourism-group points in the ward over its area.",
		},
	},
	{
		key: "support",
		label: { vi: "Dịch vụ bổ trợ", en: "Supporting services" },
		unit: { vi: "điểm bán lẻ/km²", en: "retail sites/km²" },
		direction: "positive",
		defaultWeight: 10,
		method: {
			vi: "Điểm nhóm mua sắm, dịch vụ hằng ngày chia diện tích.",
			en: "Shopping-group, everyday-service points over area.",
		},
	},
] as const;

export type CoffeeWeights = Record<CoffeeCriterionKey, number>;

export const coffeeDefaultWeights: CoffeeWeights = {
	density: 25,
	schools: 20,
	competition: 20,
	transport: 15,
	tourism: 10,
	support: 10,
};

/** Weight sums are compared to 100 with this tolerance, never with `===`. */
export const coffeeWeightTolerance = 1e-6;

export function coffeeWeightsTotal(weights: CoffeeWeights): number {
	return coffeeCriteria.reduce(
		(total, criterion) => total + (weights[criterion.key] ?? 0),
		0,
	);
}

/** Every weight must be a finite number ≥ 0 and the six must total 100. */
export function validCoffeeWeights(weights: CoffeeWeights): boolean {
	const list = coffeeCriteria.map((criterion) => weights[criterion.key]);
	if (
		list.some((value) => typeof value !== "number" || !Number.isFinite(value))
	)
		return false;
	if (list.some((value) => value < 0)) return false;
	return Math.abs(coffeeWeightsTotal(weights) - 100) <= coffeeWeightTolerance;
}

/** Why one ward cannot be ranked. Missing data is never a measured zero. */
export type CoffeeBlocker =
	| "missing-density"
	| "missing-points"
	| "zero-competition"
	| "missing-roads";

export type CoffeeRaw = {
	code: string;
	name: string;
	admin: "ward" | "commune";
	population: number | null;
	areaKm2: number | null;
	/** Every published POI assigned to this ward, the sample size behind it. */
	poiCount: number;
	counts: {
		cafes: number;
		schools: number;
		tourism: number;
		support: number;
	};
	/** Density values; null means the input layer did not provide a figure. */
	values: Record<CoffeeCriterionKey, number | null>;
	blockers: CoffeeBlocker[];
};

function ratio(numerator: number | null, denominator: number | null) {
	if (numerator === null || denominator === null) return null;
	if (!Number.isFinite(numerator) || !Number.isFinite(denominator)) return null;
	if (denominator <= 0) return null;
	return numerator / denominator;
}

/** Raw per-ward inputs, in the published ward order. */
export function coffeeWardRaw(data: Data): CoffeeRaw[] {
	const records = wardRecords(data);
	const counts = new Map<
		string,
		{
			poi: number;
			cafes: number;
			schools: number;
			tourism: number;
			support: number;
		}
	>();
	for (const feature of data.pois?.features ?? []) {
		const props = pointProperties(feature);
		if (!props.ward) continue;
		const entry = counts.get(props.ward) ?? {
			poi: 0,
			cafes: 0,
			schools: 0,
			tourism: 0,
			support: 0,
		};
		entry.poi += 1;
		if (props.kind === "cafe") entry.cafes += 1;
		const group = poiGroup(props.kind);
		if (group === "education") entry.schools += 1;
		if (group === "tourism") entry.tourism += 1;
		if (group === "shopping") entry.support += 1;
		counts.set(props.ward, entry);
	}

	return records.map((record) => {
		const sample = counts.get(record.code) ?? {
			poi: 0,
			cafes: 0,
			schools: 0,
			tourism: 0,
			support: 0,
		};
		// A ward absent from the point layer has an unknown sample, not zero
		// schools and not zero competitors.
		const pointsKnown = Boolean(data.pois);
		const roadsKnown = record.roadsKm !== null;
		const area = record.areaKm2;
		const values: Record<CoffeeCriterionKey, number | null> = {
			density: ratio(record.population, area),
			schools: pointsKnown ? ratio(sample.schools, area) : null,
			competition: pointsKnown ? ratio(sample.cafes, area) : null,
			transport: roadsKnown ? ratio(record.roadsKm, area) : null,
			tourism: pointsKnown ? ratio(sample.tourism, area) : null,
			support: pointsKnown ? ratio(sample.support, area) : null,
		};
		const blockers: CoffeeBlocker[] = [];
		if (values.density === null) blockers.push("missing-density");
		if (!pointsKnown) blockers.push("missing-points");
		else if (sample.cafes === 0) blockers.push("zero-competition");
		if (values.transport === null) blockers.push("missing-roads");
		return {
			code: record.code,
			name: record.name,
			admin: wardAdmin(record.name),
			population: record.population,
			areaKm2: record.areaKm2,
			poiCount: sample.poi,
			counts: {
				cafes: sample.cafes,
				schools: sample.schools,
				tourism: sample.tourism,
				support: sample.support,
			},
			values,
			blockers,
		};
	});
}

export type CoffeeContribution = {
	key: CoffeeCriterionKey;
	direction: CoffeeDirection;
	weight: number;
	/** 0–100 after normalisation, null when the ward was not ranked. */
	component: number | null;
	/** Component × weight ÷ 100, the points this criterion adds to the score. */
	points: number | null;
	value: number | null;
};

/** Equal scores share a rank; the sample size behind the ward decides trust. */
export type CoffeeConfidence = "high" | "medium" | "insufficient";

export type CoffeeRow = CoffeeRaw & {
	/** Null when the ward cannot be ranked. */
	score: number | null;
	/** Standard competition rank (1, 1, 3); null when unrankable. */
	rank: number | null;
	contributions: CoffeeContribution[];
	confidence: CoffeeConfidence;
};

export type CoffeeCoverage = {
	wards: number;
	ranked: number;
	unrankable: number;
	/** Published POIs and cafés the sample actually contains. */
	pois: number;
	cafes: number;
};

export type CoffeeAssessment =
	| { status: "invalid-weights"; total: number; wards: CoffeeRaw[] }
	| {
			status: "ok";
			weights: CoffeeWeights;
			/** Every ward, ranked first, then unrankable, each block by name. */
			wards: CoffeeRow[];
			ranked: CoffeeRow[];
			unrankable: CoffeeRow[];
			coverage: CoffeeCoverage;
	  };

/** Scores are compared at this precision, so a tie is repeatable. */
export const coffeeScorePrecision = 2;

function round(value: number, decimals: number): number {
	const factor = 10 ** decimals;
	return Math.round(value * factor) / factor;
}

/** Minimum published POIs behind a ward for high confidence. */
export const coffeeHighConfidenceSample = 20;

function normalise(
	values: Map<string, number>,
	code: string,
	direction: CoffeeDirection,
): number | null {
	const value = values.get(code);
	if (value === undefined) return null;
	const all = [...values.values()];
	const min = Math.min(...all);
	const max = Math.max(...all);
	// One identical value everywhere carries no discriminating information.
	if (max === min) return 50;
	const span = max - min;
	return direction === "positive"
		? (100 * (value - min)) / span
		: (100 * (max - value)) / span;
}

/**
 * Ward scores for a coffee shop. Returns nothing but the inputs and the
 * arithmetic: the caller decides how to explain it. No revenue is modelled.
 */
export function coffeeAssessment(
	data: Data,
	weights: CoffeeWeights = coffeeDefaultWeights,
): CoffeeAssessment {
	const wards = coffeeWardRaw(data);
	if (!validCoffeeWeights(weights))
		return {
			status: "invalid-weights",
			total: coffeeWeightsTotal(weights),
			wards,
		};

	const rankable = wards.filter((ward) => ward.blockers.length === 0);
	// The scale is built from ranked wards only, so an excluded ward cannot
	// stretch the range it is not scored on.
	const scales = new Map<CoffeeCriterionKey, Map<string, number>>();
	for (const criterion of coffeeCriteria) {
		const values = new Map<string, number>();
		for (const ward of rankable) {
			const value = ward.values[criterion.key];
			if (value !== null) values.set(ward.code, value);
		}
		scales.set(criterion.key, values);
	}

	const scored: CoffeeRow[] = wards.map((ward) => {
		const contributions = coffeeCriteria.map((criterion) => {
			const value = ward.values[criterion.key];
			const component =
				ward.blockers.length === 0
					? normalise(
							scales.get(criterion.key) ?? new Map(),
							ward.code,
							criterion.direction,
						)
					: null;
			const weight = weights[criterion.key];
			return {
				key: criterion.key,
				direction: criterion.direction,
				weight,
				component,
				points:
					component === null ? null : round((component * weight) / 100, 4),
				value,
			};
		});
		const total = contributions.reduce(
			(sum, entry) => sum + (entry.points ?? 0),
			0,
		);
		const ranked = ward.blockers.length === 0;
		return {
			...ward,
			score: ranked ? round(total, coffeeScorePrecision) : null,
			rank: null,
			contributions,
			confidence: ranked
				? ward.poiCount >= coffeeHighConfidenceSample
					? "high"
					: "medium"
				: "insufficient",
		};
	});

	const ranked = scored
		.filter((ward) => ward.score !== null)
		.sort(
			(a, b) =>
				(b.score ?? 0) - (a.score ?? 0) || a.name.localeCompare(b.name, "vi"),
		);
	let previous: number | null = null;
	let previousRank = 0;
	ranked.forEach((ward, index) => {
		const score = ward.score ?? 0;
		ward.rank =
			previous !== null && score === previous ? previousRank : index + 1;
		previous = score;
		previousRank = ward.rank;
	});

	const unrankable = scored
		.filter((ward) => ward.score === null)
		.sort((a, b) => a.name.localeCompare(b.name, "vi"));

	return {
		status: "ok",
		weights,
		wards: [...ranked, ...unrankable],
		ranked,
		unrankable,
		coverage: {
			wards: wards.length,
			ranked: ranked.length,
			unrankable: unrankable.length,
			pois: wards.reduce((sum, ward) => sum + ward.poiCount, 0),
			cafes: wards.reduce((sum, ward) => sum + ward.counts.cafes, 0),
		},
	};
}
