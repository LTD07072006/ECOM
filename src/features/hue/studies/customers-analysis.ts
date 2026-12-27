/**
 * Customers & competition study (Huế) — recorded points inside one circle, kept
 * apart by source.
 *
 * Every figure here is a count of rows in the loaded files at the radius the
 * reader chose. Nothing estimates visitors, footfall, revenue or willingness to
 * pay: a zero is a recorded zero, a missing layer is missing, and a test question
 * is a question to ask people, not a number to display.
 *
 * Pure module: no React, no DOM, no network, safe to unit test.
 */
import { formatNumber } from "../../../lib/i18n";
import {
	type Competitor,
	circleAreaKm2,
	competitorSampleMinimum,
	competitorsWithin,
	dedupeFeaturesById,
	type Industry,
	industries,
	industryLabel,
	matchesIndustry,
} from "../competition";
import type { FoodObservation } from "../food-survey";
import { matchesMarketCategory } from "../market-categories";
import type { Data } from "../model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	osmSnapshot,
	poiGroup,
	pointProperties,
} from "../points";

export type Locale = "vi" | "en";

/** The street-cluster radii the note proposes: 500 m, 1 km, 2 km, 5 km. */
export const customerRadii = [0.5, 1, 2, 5] as const;

/** One measured set and three assumed attraction sources. */
export type CustomerSource = "industry" | "lodging" | "education" | "heritage";
export const customerSources: readonly CustomerSource[] = [
	"industry",
	"lodging",
	"education",
	"heritage",
];
export type SourceToggles = Record<CustomerSource, boolean>;

/** Competitors are the measured set, so only they start on. */
export const defaultSources: SourceToggles = {
	industry: true,
	lodging: false,
	education: false,
	heritage: false,
};

/** Every source, for the readouts that count the point file as a whole. */
export const allSources: SourceToggles = {
	industry: true,
	lodging: true,
	education: true,
	heritage: true,
};

export const sourceLabels = {
	industry: { vi: "Cùng ngành", en: "Same industry" },
	lodging: { vi: "Lưu trú", en: "Lodging" },
	education: { vi: "Trường học", en: "Schools" },
	heritage: { vi: "Di tích, tham quan", en: "Heritage, attractions" },
} satisfies Record<CustomerSource, Record<Locale, string>>;

/**
 * Bucket label aware of the active industry: when the competitor industry is
 * `hotel`, hotels are already counted under `industry`, so `lodging` holds only
 * the remaining lodging types (hostels, guest houses, apartments, etc.).
 */
export function customerSourceLabel(
	source: CustomerSource,
	industry: Industry,
	locale: Locale,
): string {
	if (source === "lodging" && industry === "hotel") {
		return locale === "en" ? "Other lodging" : "Lưu trú khác";
	}
	return sourceLabels[source][locale];
}

const heritageCategories = ["tourism"] as const;

function positiveKm(radiusKm: number): number {
	return Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : 0;
}

/**
 * One bucket per point, in this order: the industry's competitor first, then the
 * lodging, education and heritage proxies. A point lands in one bucket, so the
 * total is the sum and no pin is drawn twice.
 *
 * Heritage follows the shared market category `tourism` (the tourism POI group
 * plus museums and landmarks); it never reads a point's name.
 */
export function sourceBucket(
	feature: GeoJSON.Feature,
	industry: Industry,
	sources: SourceToggles,
): CustomerSource | null {
	const kind = pointProperties(feature).kind;
	if (!kind) return null;
	if (sources.industry && matchesIndustry(feature, industry)) return "industry";
	const group = poiGroup(kind);
	if (sources.lodging && group === "lodging") return "lodging";
	if (sources.education && group === "education") return "education";
	if (sources.heritage && matchesMarketCategory(kind, heritageCategories))
		return "heritage";
	return null;
}

/**
 * The POI layer narrowed to the enabled sources inside the analysed circles, so
 * the pins on screen are the ones the tables counted. Other layers are handed
 * over untouched; with no centre there is no circle, so no pin is drawn.
 */
export function customersMapData(
	data: Data,
	industry: Industry,
	sources: SourceToggles,
	centers: readonly Coordinates[],
	radiusKm: number,
): Data {
	if (!data.pois) return data;
	const radius = positiveKm(radiusKm);
	const features = data.pois.features.filter((feature) => {
		if (sourceBucket(feature, industry, sources) === null) return false;
		const coordinates = coordinatesOf(feature);
		if (!coordinates) return false;
		return centers.some((center) => distanceKm(center, coordinates) <= radius);
	});
	return { ...data, pois: { ...data.pois, features } };
}

export type SourceCounts = Record<CustomerSource, number>;

function zeroCounts(): SourceCounts {
	return { industry: 0, lodging: 0, education: 0, heritage: 0 };
}

export type CenterCensus = {
	center: Coordinates;
	radiusKm: number;
	areaKm2: number;
	counts: SourceCounts;
	/** Sum of the buckets, i.e. the pins drawn for this centre. */
	total: number;
	/** Matched points whose source carries a name; both figures are shown. */
	named: number;
	/** Below the shared competitor minimum, so the readout says "sparse". */
	sparse: boolean;
};

export function centerCensus(
	data: Data,
	industry: Industry,
	center: Coordinates,
	radiusKm: number,
	sources: SourceToggles = defaultSources,
): CenterCensus {
	const radius = positiveKm(radiusKm);
	const counts = zeroCounts();
	let named = 0;
	if (radius > 0) {
		for (const feature of data.pois?.features ?? []) {
			const coordinates = coordinatesOf(feature);
			if (!coordinates) continue;
			if (!(distanceKm(center, coordinates) <= radius)) continue;
			const bucket = sourceBucket(feature, industry, sources);
			if (!bucket) continue;
			counts[bucket] += 1;
			if (pointProperties(feature).name) named += 1;
		}
	}
	return {
		center: { lon: center.lon, lat: center.lat },
		radiusKm: radius,
		areaKm2: circleAreaKm2(radius),
		counts,
		total:
			counts.industry + counts.lodging + counts.education + counts.heritage,
		named,
		sparse: counts.industry < competitorSampleMinimum,
	};
}

/**
 * Competitors that carry a name, nearest first: the cluster-to-point step needs
 * a named place to open, and an unnamed row is never given a made-up label.
 */
export function namedCompetitors(
	data: Data,
	industry: Industry,
	center: Coordinates,
	radiusKm: number,
	limit = 5,
): Competitor[] {
	return competitorsWithin(data, industry, center, radiusKm)
		.filter((row) => row.name !== "")
		.slice(0, limit);
}

export type NearestCompetitorsStatus = "missing-pois" | "empty" | "ok";

export type NearestCompetitorItem = {
	id: string;
	name: string;
	hasName: boolean;
	kind: string;
	ward: string;
	distanceKm: number;
	distanceM: number;
	distanceType: "straight-line";
	sourceLabel: "OSM" | "Overture";
	snapshotDate: string;
	coordinates: Coordinates;
	feature: GeoJSON.Feature;
};

export type NearestCompetitorsResult = {
	status: NearestCompetitorsStatus;
	items: NearestCompetitorItem[];
};

export type NearestCompetitorsInput = {
	data: Data;
	industry: Industry;
	center: Coordinates;
	radiusKm: number;
	limit?: number;
	excludeIds?: readonly string[];
	minDistanceKm?: number;
};

function formatSnapshotDate(iso: string | null): string {
	const raw = (iso ?? osmSnapshot).trim();
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
	if (!match) return raw || "03/12/2026";
	return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Nearest same-industry competitors inside `radiusKm` of `center`, deduplicated
 * by stable feature ID, excluding the centre itself (`distKm < minDistanceKm`
 * or `id` in `excludeIds`), sorted ascending by straight-line distance then ID.
 * Unnamed POIs fall back to their OSM ID and set `hasName: false`.
 */
export function nearestCompetitors(
	input: NearestCompetitorsInput,
): NearestCompetitorsResult {
	const { data, industry, center } = input;
	if (!data.pois) {
		return { status: "missing-pois", items: [] };
	}
	const radius = positiveKm(input.radiusKm);
	const limit =
		input.limit === undefined
			? 5
			: Number.isFinite(input.limit)
				? Math.max(0, Math.floor(input.limit))
				: 5;
	const minDistanceKm =
		input.minDistanceKm === undefined
			? 0.005
			: Number.isFinite(input.minDistanceKm) && input.minDistanceKm >= 0
				? input.minDistanceKm
				: 0.005;

	if (radius <= 0 || limit <= 0) {
		return { status: "empty", items: [] };
	}

	const excluded = new Set(
		(input.excludeIds ?? []).map((id) => id.trim()).filter((id) => id !== ""),
	);

	const unique = dedupeFeaturesById(data.pois.features);
	const items: NearestCompetitorItem[] = [];

	for (const feature of unique) {
		if (!matchesIndustry(feature, industry)) continue;
		const coordinates = coordinatesOf(feature);
		if (!coordinates) continue;
		const distKm = distanceKm(center, coordinates);
		if (!(distKm <= radius) || distKm < minDistanceKm) continue;

		const props = pointProperties(feature);
		if (props.id && excluded.has(props.id)) continue;

		const hasName = props.name !== "";
		const fallbackName = props.id || props.kind || "OSM";
		const sourceLabel: "OSM" | "Overture" =
			props.source?.toLowerCase() === "overture" ? "Overture" : "OSM";

		items.push({
			id: props.id,
			name: hasName ? props.name : fallbackName,
			hasName,
			kind: props.kind,
			ward: props.ward,
			distanceKm: distKm,
			distanceM: Math.round(distKm * 1000),
			distanceType: "straight-line",
			sourceLabel,
			snapshotDate: formatSnapshotDate(props.sourceDate),
			coordinates,
			feature,
		});
	}

	items.sort((a, b) => a.distanceKm - b.distanceKm || a.id.localeCompare(b.id));
	const sliced = items.slice(0, limit);
	return {
		status: sliced.length > 0 ? "ok" : "empty",
		items: sliced,
	};
}

export type GapStatus = "missing" | "zero" | "known";
export type GapRow = {
	industry: Industry;
	/** One entry per centre, in the order the centres are shown. */
	counts: (number | null)[];
	status: GapStatus[];
};

/**
 * Recorded competitors per industry for each centre. `missing` is an absent POI
 * layer and a null count; `zero` is a circle with no point of that industry,
 * which is a recorded zero and never proof the industry is absent on the ground.
 */
export function serviceGaps(
	data: Data,
	centers: readonly Coordinates[],
	radiusKm: number,
): GapRow[] {
	const radius = positiveKm(radiusKm);
	return industries.map((industry) => {
		if (!data.pois) {
			return {
				industry,
				counts: centers.map(() => null),
				status: centers.map(() => "missing" as const),
			};
		}
		const counts = centers.map(
			(center) => competitorsWithin(data, industry, center, radius).length,
		);
		return {
			industry,
			counts,
			status: counts.map(
				(count): GapStatus => (count === 0 ? "zero" : "known"),
			),
		};
	});
}

/**
 * The gap table's row label. Its rows follow the shared competitor rule — an OSM
 * kind code, or the tourism market category — while the count table above groups
 * points by POI group. Only `school` collides: that POI group also holds
 * universities, colleges, kindergartens and libraries, so the gap row states the
 * narrower rule instead of repeating one word over two different figures.
 */
export function gapRowLabel(industry: Industry, locale: Locale): string {
	if (industry === "school")
		return locale === "en" ? "Schools (OSM kind)" : "Trường học (mã OSM)";
	return industryLabel(industry, locale);
}

/* ------------------------------------------------- hypotheses and questions */

const centerLabels = ["A", "B", "C"] as const;

export function centerName(index: number): string {
	return centerLabels[index] ?? String(index + 1);
}

export type CustomerReadout = {
	hypotheses: string[];
	questions: string[];
};

function count(locale: Locale, value: number): string {
	return formatNumber(locale, value);
}

function km(locale: Locale, radiusKm: number): string {
	return `${formatNumber(locale, radiusKm, { maximumFractionDigits: 2 })} km`;
}

/**
 * Deterministic hypotheses from the counts just computed, plus the questions a
 * field visit can answer. Every sentence carries a figure from `censuses`; none
 * of them states a crowd size, a visitor count or a revenue.
 */
export function customerReadout(input: {
	locale: Locale;
	industry: Industry;
	radiusKm: number;
	censuses: readonly CenterCensus[];
	toggles: SourceToggles;
}): CustomerReadout {
	const { locale, industry, radiusKm, censuses, toggles } = input;
	const label = industryLabel(industry, locale);
	const radius = km(locale, radiusKm);
	const hypotheses: string[] = [];
	const first = censuses[0];
	const second = censuses[1];

	if (first) {
		const counts = count(locale, first.counts.industry);
		hypotheses.push(
			locale === "vi"
				? `Trong ${radius} quanh tâm A có ${counts} điểm ${label}; ${count(locale, first.named)} trong số ${count(locale, first.total)} điểm đang đếm có tên trong tệp.`
				: `Within ${radius} of centre A there are ${counts} ${label} points; ${count(locale, first.named)} of the ${count(locale, first.total)} points counted carry a name.`,
		);
	}

	if (first && second) {
		const a = first.counts.industry;
		const b = second.counts.industry;
		const gap = Math.abs(a - b);
		hypotheses.push(
			locale === "vi"
				? `Cùng ${radius}, tâm A có ${count(locale, a)} và tâm B có ${count(locale, b)} điểm cùng ngành, lệch ${count(locale, gap)} điểm.`
				: `At the same ${radius}, centre A has ${count(locale, a)} and centre B has ${count(locale, b)} same-industry points, a gap of ${count(locale, gap)}.`,
		);
	}

	for (const [index, census] of censuses.entries()) {
		for (const source of customerSources) {
			if (source === "industry" || !toggles[source]) continue;
			if (census.counts[source] > 0) continue;
			const proxy = customerSourceLabel(source, industry, locale);
			const name = centerName(index);
			hypotheses.push(
				locale === "vi"
					? `Chưa ghi nhận điểm ${proxy} nào trong ${radius} quanh tâm ${name}: đó là khoảng trống dữ liệu, không phải thiếu nhu cầu.`
					: `No ${proxy} point is recorded within ${radius} of centre ${name}: that is a data gap, not missing demand.`,
			);
		}
	}

	if (first) {
		if (toggles.heritage && first.counts.heritage > 0) {
			hypotheses.push(
				locale === "vi"
					? `Trong ${radius} quanh tâm A có ${count(locale, first.counts.heritage)} điểm di tích/tham quan. Vòng tròn chỉ là khoảng cách, không phải lưu lượng khách.`
					: `Within ${radius} of centre A there are ${count(locale, first.counts.heritage)} heritage or attraction points. The circle is a distance, not visitor traffic.`,
			);
		}
	}

	const questions =
		locale === "vi"
			? [
					"Khách của bạn đến từ nơi lưu trú gần đây, hay đi làm qua đây?",
					"Khung giờ nào đông nhất trong ngày thường, và khác thế nào vào cuối tuần?",
					"Lối vào và chỗ dừng xe nằm ở đâu; xe tải giao hàng vào được không?",
					"Giá thuê mỗi tháng là bao nhiêu và đã gồm những phí nào?",
				]
			: [
					"Do your customers come from nearby lodging, or pass by on their way to work?",
					"Which hours are busiest on a weekday, and how do they differ at the weekend?",
					"Where are the entrance and the parking, and can a delivery truck get in?",
					"What is the monthly rent, and which costs does it include?",
				];

	if (first && first.counts.industry > 0) {
		questions.push(
			locale === "vi"
				? `Với ${count(locale, first.counts.industry)} điểm ${label} trong ${radius}, bao nhiêu điểm còn mở đúng khung giờ bạn định bán?`
				: `Of the ${count(locale, first.counts.industry)} ${label} points within ${radius}, how many are open in the hours you plan to trade?`,
		);
	}

	return { hypotheses, questions };
}

/* ------------------------------------------------------- survey aggregates */

/** Below this many valid, scoped observations no aggregate is shown. */
export const customerSampleMinimum = 5;

export type ScopedSampleRow = {
	dishId: string;
	portion: string;
	unit: string;
	n: number;
	medianVnd: number;
};

export type SampleStatus = "consent" | "scope" | "insufficient" | "ok";

export type ScopedSamples = {
	status: SampleStatus;
	/** Observations that passed every scope test, before the group minimum. */
	eligible: number;
	/** First and last day observed among the eligible rows; null without rows. */
	observedFrom: string | null;
	observedTo: string | null;
	rows: ScopedSampleRow[];
};

function median(values: readonly number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 1
		? sorted[middle]
		: Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/**
 * The on-device survey answers, aggregated only when all three hold: the reader
 * consented to a local aggregate, the scope names a ward or a centre, and at
 * least `customerSampleMinimum` verified observations fall inside it.
 *
 * An observation is placed by its source place id. Without coordinates it is
 * never guessed into a circle. The output carries no place name, no observation
 * id and no respondent field, so a single answer cannot be picked out.
 */
export function scopedSurveySamples(input: {
	observations: readonly FoodObservation[];
	consent: boolean;
	data: Data;
	wards: readonly string[];
	centers: readonly Coordinates[];
	radiusKm: number;
}): ScopedSamples {
	if (!input.consent)
		return {
			status: "consent",
			eligible: 0,
			observedFrom: null,
			observedTo: null,
			rows: [],
		};
	const wards = new Set(input.wards);
	const radius = positiveKm(input.radiusKm);
	if (wards.size === 0 && input.centers.length === 0)
		return {
			status: "scope",
			eligible: 0,
			observedFrom: null,
			observedTo: null,
			rows: [],
		};

	const places = new Map<string, Coordinates>();
	for (const feature of input.data.pois?.features ?? []) {
		const coordinates = coordinatesOf(feature);
		if (!coordinates) continue;
		const id = pointProperties(feature).id;
		if (id) places.set(id, coordinates);
	}

	const groups = new Map<string, number[]>();
	let eligible = 0;
	let observedFrom: string | null = null;
	let observedTo: string | null = null;
	for (const observation of input.observations) {
		if (observation.evidence === null) continue;
		if (!Number.isFinite(observation.priceVnd) || observation.priceVnd <= 0)
			continue;
		if (wards.size > 0 && !wards.has(observation.ward)) continue;
		if (input.centers.length > 0) {
			const coordinates = places.get(observation.placeId);
			if (!coordinates) continue;
			const inside = input.centers.some(
				(center) => distanceKm(center, coordinates) <= radius,
			);
			if (!inside) continue;
		}
		eligible += 1;
		// The window the sample was taken in, never a measure of demand.
		const day = observation.observedOn.trim();
		if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
			if (observedFrom === null || day < observedFrom) observedFrom = day;
			if (observedTo === null || day > observedTo) observedTo = day;
		}
		const key = `${observation.dishId}|${observation.portion}|${observation.unit}`;
		groups.set(key, [...(groups.get(key) ?? []), observation.priceVnd]);
	}

	const rows: ScopedSampleRow[] = [];
	for (const [key, prices] of groups) {
		if (prices.length < customerSampleMinimum) continue;
		const [dishId, portion, unit] = key.split("|");
		rows.push({
			dishId,
			portion,
			unit,
			n: prices.length,
			medianVnd: median(prices),
		});
	}
	rows.sort((a, b) => b.n - a.n || a.dishId.localeCompare(b.dishId));
	if (rows.length === 0)
		return {
			status: "insufficient",
			eligible,
			observedFrom,
			observedTo,
			rows: [],
		};
	return { status: "ok", eligible, observedFrom, observedTo, rows };
}
