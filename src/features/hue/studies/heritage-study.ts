/**
 * Di sản, mùa vụ & thủ tục — the heritage study page's pure logic (note §5).
 *
 * The page answers one question: which local event or constraint has to be
 * verified before signing, and what is the evidence behind each row. Three
 * rules shape everything below.
 *
 * 1. Every figure keeps its denominator. The POI layer holds 2.935 rows and the
 *    map draws only the 1.750 named ones; a facet count reads the layer and says
 *    which pool it read, so a chip can never pass for the whole layer.
 * 2. A ring is a reference circle, never a protection boundary. No published
 *    protection or buffer polygon is in this dataset, so the page measures
 *    straight-line distance and states that it cannot draw the legal boundary.
 * 3. A calendar is a published programme, not visitor volume. Only rows with a
 *    dated source appear, an event known only at city level stays on the
 *    calendar, and no month is repeated into another year.
 *
 * Pure module: no React, no DOM, no network.
 */

import { places as craftPlaces } from "../craft-atlas";
import {
	type EventPhase,
	eventPhase,
	type FestivalEvent,
	festivalEvents,
	type Localized,
	pointById,
	sourceCheckedOn,
} from "../heritage-calendar";
import { featuredLandmarkIds } from "../map-icons";
import { matchesMarketCategory } from "../market-categories";
import type { Data } from "../model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	pointProperties,
	poiGroup,
} from "../points";
import { formatDate } from "../../../lib/i18n";
import type { Locale } from "../../../lib/i18n/locale";
import { bridgeScanRadiusKm, bridgeSpans } from "../river";
import { type SurveyCircle, pointInShape, surveyCircles } from "../survey";
import { csvCell } from "../wards";

/* ------------------------------------------------------------------ radius */

/** The note's 1–3 km reference ring; 2 km opens the page. */
export const heritageRadii = [1, 1.5, 2, 3] as const;
export type HeritageRadiusKm = (typeof heritageRadii)[number];
export const defaultHeritageRadiusKm: HeritageRadiusKm = 2;

/** The shared scope radius as a heritage radius, never as an implicit centre. */
export function heritageRadius(value: number): HeritageRadiusKm {
	return (
		heritageRadii.find((radius) => radius === value) ?? defaultHeritageRadiusKm
	);
}

/** One circle for one centre, or null when the centre or radius is unusable. */
export function referenceCircle(
	center: Coordinates | null,
	radiusKm: number,
): SurveyCircle | null {
	if (!center) return null;
	return surveyCircles([center], radiusKm)[0] ?? null;
}

/* ------------------------------------------------------------------ facets */

export type HeritageGroupId =
	| "sights"
	| "tourism"
	| "lodging"
	| "foods"
	| "crafts"
	| "river";

export type HeritageGroup = {
	id: HeritageGroupId;
	label: Localized;
	/** What the facet counts, so the chip cannot be read as the whole layer. */
	definition: Localized;
};

/**
 * The six mapped facets. Each one is a documented predicate over the published
 * layers, not a guess from a similar name; `crafts` is the exception explained
 * in its own definition.
 *
 * `tourism` and `lodging` are two taxonomies, kept apart on purpose: the first
 * reads the market category the map filter and the market block read, the second
 * the POI group, which is wider than the market hotel category. One chip, one
 * rule, so neither figure is read as the other.
 */
export const heritageGroups: readonly HeritageGroup[] = [
	{
		id: "sights",
		label: { vi: "Di tích, danh thắng", en: "Monuments & sights" },
		definition: {
			vi: "Điểm thuộc danh mục di tích có ảnh và đã nằm trong lớp POI. Điểm chỉ có nhãn bản đồ không được tính.",
			en: "Photographed sight-catalogue points that sit in the POI layer. Label-only anchors are not counted.",
		},
	},
	{
		id: "tourism",
		label: { vi: "Du lịch, tham quan", en: "Tourism & attractions" },
		definition: {
			vi: "Danh mục thị trường du lịch trong lớp POI: điểm tham quan, bảo tàng, phòng tranh, cổng nghi lễ và các mốc đã xếp vào nhóm văn hoá. Cùng vị từ với bộ lọc bản đồ và khối thị trường, nên số ở đây khớp số du lịch của hai chỗ đó.",
			en: "The market tourism category of the POI layer: attractions, museums, galleries, ceremonial gates and the landmarks grouped as culture. The same predicate the map filter and the market block use, so this figure matches theirs.",
		},
	},
	{
		id: "lodging",
		label: { vi: "Lưu trú", en: "Lodging" },
		definition: {
			vi: "Nhóm lưu trú trong lớp POI: khách sạn, nhà nghỉ, hostel, căn hộ, khu cắm trại. Rộng hơn danh mục thị trường “Khách sạn” (chỉ mã khách sạn), nên không cộng hai số này với nhau.",
			en: 'The POI lodging group: hotels, guest houses, hostels, apartments, camp sites. Wider than the market "Hotels" category, which counts the hotel code only, so the two figures are never added.',
		},
	},
	{
		id: "foods",
		label: { vi: "Ăn uống", en: "Food & drink" },
		definition: {
			vi: "Nhóm ăn uống trong lớp POI. Số này là điểm đã ghi nhận, không phải số quán đang mở.",
			en: "The food group of the POI layer. The count is recorded points, not open businesses.",
		},
	},
	{
		id: "crafts",
		label: { vi: "Làng nghề", en: "Craft villages" },
		definition: {
			vi: "Bản ghi làng nghề trong sổ tay nghề thủ công, chỉ những bản ghi có mã điểm trong lớp POI đã phát hành. Điểm là mốc đã có tên, không phải xưởng đã xác minh; bản ghi không có điểm thì không được tự thêm tọa độ.",
			en: "Craft-atlas rows that carry an id in the published POI layer. The point is a named landmark, not a verified workshop; a row without a point is never given a coordinate.",
		},
	},
	{
		id: "river",
		label: {
			vi: "Điểm quanh đầu cầu sông Hương (250 m)",
			en: "Points within 250 m of Hương bridgeheads",
		},
		definition: {
			vi: "Số POI nằm trong 250 m quanh đầu các cây cầu có tên trên sông Hương trong lớp đường (không phải số cây cầu hay số đoạn đường). Chỉ tính được sau khi tải lớp đường.",
			en: "Count of POIs within 250 m of named Hương bridge ends in the roads layer (not the count of bridges or road segments). Only measurable once the roads layer is loaded.",
		},
	},
];

export type FacetUnavailable = "layer" | "roads";

export type HeritageFacet = {
	id: HeritageGroupId;
	/** Points the facet draws from the loaded layers; null when unmeasurable. */
	total: number | null;
	/** Of those, the points carrying a name, so the map can label them. */
	named: number | null;
	/** Points inside the reference circle; null when no circle is drawn. */
	inside: number | null;
	unavailable: FacetUnavailable | null;
};

const sightIds: ReadonlySet<string> = new Set(featuredLandmarkIds);

/**
 * Published point ids the craft atlas anchors its rows to. A row whose id is
 * missing here has no point in this snapshot and is never placed by guesswork.
 */
const craftPointIds: ReadonlySet<string> = new Set(
	craftPlaces.flatMap((place) => (place.featureId ? [place.featureId] : [])),
);

/** Whether one craft row resolves to a published point in the loaded layers. */
export function craftPlaceHasPoint(
	place: (typeof craftPlaces)[number],
	data: Data,
): boolean {
	return (
		!!place.featureId &&
		(data.pois?.features ?? []).some(
			(feature) => pointProperties(feature).id === place.featureId,
		)
	);
}

/** One facet's predicate over a published POI. `river` is computed separately. */
function matchesFacet(feature: GeoJSON.Feature, id: HeritageGroupId): boolean {
	const props = pointProperties(feature);
	if (id === "sights") return sightIds.has(props.id);
	if (id === "tourism") return matchesMarketCategory(props.kind, ["tourism"]);
	if (id === "lodging") return poiGroup(props.kind) === "lodging";
	if (id === "foods") return poiGroup(props.kind) === "food";
	if (id === "crafts") return craftPointIds.has(props.id);
	return false;
}

/** Nearest named stops and the separate travel-service sample. */
export function heritageStops(
	data: Data,
	center: Coordinates,
	radiusKm: number,
) {
	const travel =
		data.companies?.features.filter((feature) => {
			const p = pointProperties(feature),
				point = coordinatesOf(feature);
			return (
				p.sample &&
				p.kind === "travel_service" &&
				point &&
				distanceKm(center, point) <= radiusKm
			);
		}).length ?? null;
	const places = (["tourism", "foods", "lodging"] as const).flatMap((group) => {
		const nearest = (data.pois?.features ?? [])
			.flatMap((feature) => {
				if (!matchesFacet(feature, group)) return [];
				const point = coordinatesOf(feature),
					name = pointProperties(feature).name;
				if (!point || !name) return [];
				const km = distanceKm(center, point);
				return km > 0 && km <= radiusKm
					? [{ group, name, km, point, feature }]
					: [];
			})
			.sort((a, b) => a.km - b.km)[0];
		return nearest ? [nearest] : [];
	});
	return { travel, places };
}

/** Published POI ids within the bridgehead scan radius of a named bridge end. */
function riverPointIds(data: Data): ReadonlySet<string> | null {
	if (!data.roads) return null;
	const ends = bridgeSpans(data).flatMap((span) => span.ends);
	const ids = new Set<string>();
	if (!ends.length) return ids;
	for (const feature of data.pois?.features ?? []) {
		const coordinates = coordinatesOf(feature);
		if (!coordinates) continue;
		for (const end of ends) {
			if (distanceKm(coordinates, end) <= bridgeScanRadiusKm) {
				ids.add(pointProperties(feature).id);
				break;
			}
		}
	}
	return ids;
}

export type BridgePoiSummaryRow = {
	name: string;
	segments: number;
	spanKm: number;
	pois: number;
	namedPois: number;
};

export type BridgePoiSummary = {
	bridges: BridgePoiSummaryRow[];
	totalSegments: number;
	totalPois: number;
	totalNamedPois: number;
};

/**
 * Per-bridge breakdown behind the `river` facet so bridges, road segments,
 * and unique bridgehead POIs can never be mistaken for one another.
 */
export function bridgePoiSummary(data: Data): BridgePoiSummary | null {
	if (!data.roads || !data.pois) return null;
	const spans = bridgeSpans(data);
	const allIds = new Set<string>();
	const allNamedIds = new Set<string>();
	const bridges = spans.map((span) => {
		const ids = new Set<string>();
		const namedIds = new Set<string>();
		for (const feature of data.pois?.features ?? []) {
			const coordinates = coordinatesOf(feature);
			if (!coordinates) continue;
			if (
				span.ends.some(
					(end) => distanceKm(coordinates, end) <= bridgeScanRadiusKm,
				)
			) {
				const props = pointProperties(feature);
				ids.add(props.id);
				allIds.add(props.id);
				if (props.name.trim() !== "") {
					namedIds.add(props.id);
					allNamedIds.add(props.id);
				}
			}
		}
		return {
			name: span.name,
			segments: span.segments,
			spanKm: span.spanKm,
			pois: ids.size,
			namedPois: namedIds.size,
		};
	});
	return {
		bridges,
		totalSegments: bridges.reduce((sum, row) => sum + row.segments, 0),
		totalPois: allIds.size,
		totalNamedPois: allNamedIds.size,
	};
}

export function heritageBridgeSummaryCsv(
	summary: BridgePoiSummary,
	locale: Locale,
): string {
	const header =
		"bridge_name,road_segments_count,unique_pois_250m_total,unique_pois_250m_named,unit_note";
	const unitNote =
		locale === "vi"
			? "Số đoạn đường và POI duy nhất trong 250 m quanh đầu cầu; không phải số cầu."
			: "Road segments and unique POIs within 250 m of bridgeheads; not a bridge count.";
	const rows = summary.bridges.map((row) =>
		[
			csvCell(row.name),
			String(row.segments),
			String(row.pois),
			String(row.namedPois),
			csvCell(unitNote),
		].join(","),
	);
	return [header, ...rows].join("\n");
}

function countInside(
	pool: GeoJSON.Feature[],
	ring: SurveyCircle | null,
): number | null {
	if (!ring) return null;
	return pool.filter((feature) => {
		const coordinates = coordinatesOf(feature);
		return coordinates ? pointInShape(ring, coordinates) : false;
	}).length;
}

/**
 * The six facets over the source layers, with the reference circle when one is
 * drawn. A missing layer is reported as unavailable instead of being counted as
 * zero, so an empty page never reads as "no monuments here".
 */
export function heritageFacets(
	data: Data,
	center: Coordinates | null,
	radiusKm: number,
): HeritageFacet[] {
	const ring = referenceCircle(center, radiusKm);
	const pois = data.pois?.features ?? [];
	const riverIds = riverPointIds(data);
	return heritageGroups.map((group) => {
		if (!data.pois)
			return {
				id: group.id,
				total: null,
				named: null,
				inside: null,
				unavailable: "layer" as const,
			};
		if (group.id === "river" && riverIds === null)
			return {
				id: group.id,
				total: null,
				named: null,
				inside: null,
				unavailable: "roads" as const,
			};
		const pool =
			group.id === "river"
				? pois.filter((feature) => riverIds?.has(pointProperties(feature).id))
				: pois.filter((feature) => matchesFacet(feature, group.id));
		return {
			id: group.id,
			total: pool.length,
			named: pool.filter((feature) => pointProperties(feature).name !== "")
				.length,
			inside: countInside(pool, ring),
			unavailable: null,
		};
	});
}

/**
 * The points the pressed facets draw. They narrow the canvas only: every count
 * above still reads the source layers, so a chip cannot move a figure.
 */
export function heritageMapData(
	data: Data,
	groups: readonly HeritageGroupId[],
): Data {
	if (!groups.length) return data;
	const riverIds = groups.includes("river") ? riverPointIds(data) : null;
	const keep = (feature: GeoJSON.Feature) =>
		groups.some((id) =>
			id === "river"
				? (riverIds?.has(pointProperties(feature).id) ?? false)
				: matchesFacet(feature, id),
		);
	return {
		...data,
		pois: {
			type: "FeatureCollection",
			features: (data.pois?.features ?? []).filter(keep),
		},
	};
}

/** A calendar day the page owns; anything else is shown as it was published. */
const isoDay = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A published date as display text. Only an ISO calendar day is reformatted;
 * a source's own notation (`15/12/2026`, `2026`) passes through untouched, so a
 * review date can never become an invalid Date and blank the section.
 */
export function dateText(locale: Locale, value: string | null): string {
	if (!value) return "—";
	if (!isoDay.test(value)) return value;
	const parsed = Date.parse(`${value}T12:00:00Z`);
	if (Number.isNaN(parsed)) return value;
	return formatDate(locale, parsed, { timeZone: "Asia/Ho_Chi_Minh" });
}

/* -------------------------------------------------------------- denominators */

export type HeritageDenominators = {
	/** Every row of the POI layer, named or not. */
	pois: number | null;
	/** The rows a label can be drawn for. */
	namedPois: number | null;
	companies: number | null;
	/** Company rows inside the analytical sample. */
	sampleCompanies: number | null;
	/** Company rows the source flags for review; kept out of the sample. */
	reviewCompanies: number | null;
	/** Craft-atlas rows, mapped into the POI layer or not. */
	craftPlaces: number;
	/** Craft rows that resolve to a published POI, so business as usual on the map. */
	mappedCraftPlaces: number;
	events: number;
	/** Published events whose venue carries a point in the layers. */
	mappedEvents: number;
	/** Layers this page needs and the page load did not deliver. */
	missingLayers: ("pois" | "roads")[];
};

export function heritageDenominators(data: Data): HeritageDenominators {
	const pois = data.pois?.features ?? [];
	const companies = data.companies?.features ?? [];
	return {
		pois: data.pois ? pois.length : null,
		namedPois: data.pois
			? pois.filter((feature) => pointProperties(feature).name !== "").length
			: null,
		companies: data.companies ? companies.length : null,
		sampleCompanies: data.companies
			? companies.filter((feature) => pointProperties(feature).sample).length
			: null,
		reviewCompanies: data.companies
			? companies.filter(
					(feature) => pointProperties(feature).verification === "review",
				).length
			: null,
		craftPlaces: craftPlaces.length,
		mappedCraftPlaces: craftPlaces.filter((place) =>
			craftPlaceHasPoint(place, data),
		).length,
		events: festivalEvents.length,
		mappedEvents: festivalEvents.filter(
			(event) => pointById(data, event.venueRef) !== null,
		).length,
		missingLayers: [
			...(data.pois ? [] : (["pois"] as const)),
			...(data.roads ? [] : (["roads"] as const)),
		],
	};
}

/* ----------------------------------------------------------------- timeline */

export type HeritageTimelineEntry = {
	event: FestivalEvent;
	phase: EventPhase;
	/** False when the venue is known only at city level, so no point is drawn. */
	hasPoint: boolean;
};

export type HeritageMonthCell = {
	/** `YYYY-MM`, so a cell is one calendar month and never a bucket. */
	key: string;
	month: number;
	label: Localized;
	entries: HeritageTimelineEntry[];
};

export type HeritageYearBand = {
	year: number;
	/** Exactly twelve cells: an empty month is stated, not skipped. */
	months: HeritageMonthCell[];
};

export type HeritageTimeline = {
	bands: HeritageYearBand[];
	/** Rows whose published dates are not a calendar date, so no cell claims them. */
	undated: FestivalEvent[];
	/** Every row the sources date, in start order. */
	sorted: FestivalEvent[];
};

const monthNames: Record<number, Localized> = {
	1: { vi: "Tháng 1", en: "January" },
	2: { vi: "Tháng 2", en: "February" },
	3: { vi: "Tháng 3", en: "March" },
	4: { vi: "Tháng 4", en: "April" },
	5: { vi: "Tháng 5", en: "May" },
	6: { vi: "Tháng 6", en: "June" },
	7: { vi: "Tháng 7", en: "July" },
	8: { vi: "Tháng 8", en: "August" },
	9: { vi: "Tháng 9", en: "September" },
	10: { vi: "Tháng 10", en: "October" },
	11: { vi: "Tháng 11", en: "November" },
	12: { vi: "Tháng 12", en: "December" },
};

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

function monthOf(date: string): { year: number; month: number } | null {
	if (!isoDate.test(date)) return null;
	const year = Number(date.slice(0, 4));
	const month = Number(date.slice(5, 7));
	if (month < 1 || month > 12) return null;
	return { year, month };
}

/** Every `YYYY-MM` between two published dates, inclusive. */
function monthsBetween(from: string, to: string): string[] {
	const start = monthOf(from);
	const end = monthOf(to);
	if (!start || !end) return [];
	const keys: string[] = [];
	let year = start.year;
	let month = start.month;
	for (let guard = 0; guard < 120; guard += 1) {
		const key = `${year}-${String(month).padStart(2, "0")}`;
		keys.push(key);
		if (year === end.year && month === end.month) return keys;
		month += 1;
		if (month > 12) {
			month = 1;
			year += 1;
		}
	}
	return keys;
}

/**
 * Twelve-month bands for the years the published rows actually cover, plus the
 * rows with no usable date. Nothing is repeated into a later year: a year with
 * no sourced row gets no band at all.
 */
export function heritageTimeline(
	events: readonly FestivalEvent[],
	data: Data,
	today: string | null,
): HeritageTimeline {
	const dated = events.filter(
		(event) => monthOf(event.startsOn) && monthOf(event.endsOn),
	);
	const undated = events.filter(
		(event) => !monthOf(event.startsOn) || !monthOf(event.endsOn),
	);
	const years = [
		...new Set(
			dated.flatMap((event) => {
				const keys = monthsBetween(event.startsOn, event.endsOn);
				return keys.map((key) => Number(key.slice(0, 4)));
			}),
		),
	].sort((left, right) => left - right);
	const bands: HeritageYearBand[] = years.map((year) => ({
		year,
		months: Array.from({ length: 12 }, (_, index) => {
			const month = index + 1;
			const key = `${year}-${String(month).padStart(2, "0")}`;
			return {
				key,
				month,
				label: monthNames[month],
				entries: dated
					.filter((event) =>
						monthsBetween(event.startsOn, event.endsOn).includes(key),
					)
					.map((event) => ({
						event,
						phase: today
							? eventPhase(event, today)
							: ("upcoming" as EventPhase),
						hasPoint: pointById(data, event.venueRef) !== null,
					})),
			};
		}),
	}));
	return {
		bands,
		undated,
		sorted: [...dated].sort(
			(left, right) =>
				left.startsOn.localeCompare(right.startsOn) ||
				left.id.localeCompare(right.id),
		),
	};
}

/* ---------------------------------------------------- before/during windows */

const dayMs = 86_400_000;

/** ISO calendar arithmetic on the published `YYYY-MM-DD` rows, or null. */
export function shiftIsoDate(date: string, days: number): string | null {
	if (!isoDate.test(date)) return null;
	if (!Number.isFinite(days)) return null;
	const parsed = Date.parse(`${date}T00:00:00Z`);
	if (Number.isNaN(parsed)) return null;
	return new Date(parsed + Math.round(days) * dayMs).toISOString().slice(0, 10);
}

/** Inclusive day count between two ISO dates, or null when either is invalid. */
export function daysBetween(from: string, to: string): number | null {
	if (!isoDate.test(from) || !isoDate.test(to)) return null;
	const start = Date.parse(`${from}T00:00:00Z`);
	const end = Date.parse(`${to}T00:00:00Z`);
	if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
	return Math.round((end - start) / dayMs) + 1;
}

export type HeritageWindow = {
	key: "before" | "during";
	from: string | null;
	to: string | null;
	days: number | null;
	/** Published events overlapping the window, so a clash is visible. */
	eventIds: string[];
};

export type HeritageWindowComparison = {
	eventId: string;
	before: HeritageWindow;
	during: HeritageWindow;
	/** Points of the reference circle that state opening hours; equal by design. */
	withHours: number | null;
	inside: number | null;
	/** The POI file is one snapshot, so these figures cannot differ by window. */
	staticAcrossWindows: boolean;
};

function windowOf(
	key: HeritageWindow["key"],
	from: string | null,
	to: string | null,
	events: readonly FestivalEvent[],
): HeritageWindow {
	return {
		key,
		from,
		to,
		days: from && to ? daysBetween(from, to) : null,
		eventIds:
			from && to
				? events
						.filter((event) => event.startsOn <= to && event.endsOn >= from)
						.map((event) => event.id)
				: [],
	};
}

/**
 * The survey window before and during one published event. The comparison is
 * about the calendar only: the POI file is a single snapshot, so the same points
 * and the same opening-hours coverage are reported in both windows instead of a
 * made-up difference.
 */
export function compareSurveyWindows(input: {
	event: FestivalEvent;
	events?: readonly FestivalEvent[];
	data: Data;
	center: Coordinates | null;
	radiusKm: number;
	beforeDays?: number;
}): HeritageWindowComparison {
	const events = input.events ?? festivalEvents;
	const beforeDays = input.beforeDays ?? 7;
	const ring = referenceCircle(input.center, input.radiusKm);
	const hours = ring
		? (input.data.pois?.features ?? []).filter((feature) => {
				const coordinates = coordinatesOf(feature);
				if (!coordinates || !pointInShape(ring, coordinates)) return false;
				return pointProperties(feature).openingHours !== null;
			})
		: [];
	const inside = ring
		? (input.data.pois?.features ?? []).filter((feature) => {
				const coordinates = coordinatesOf(feature);
				return coordinates ? pointInShape(ring, coordinates) : false;
			})
		: [];
	const beforeFrom = shiftIsoDate(input.event.startsOn, -beforeDays);
	const beforeTo = shiftIsoDate(input.event.startsOn, -1);
	return {
		eventId: input.event.id,
		before: windowOf("before", beforeFrom, beforeTo, events),
		during: windowOf(
			"during",
			input.event.startsOn,
			input.event.endsOn,
			events,
		),
		withHours: ring ? hours.length : null,
		inside: ring ? inside.length : null,
		staticAcrossWindows: true,
	};
}

/* ------------------------------------------------------------- procedures */

export type HeritageProcedure = {
	id: "signage" | "premises" | "delivery" | "protection" | "fees";
	topic: Localized;
	/** The question put to the competent body, not a legal conclusion. */
	question: Localized;
	agency: Localized;
	/** Official page read for the row; never a shortened or guessed URL. */
	url: string;
	/** Date this row was compared to that page, or null when nothing was read. */
	checkedOn: string | null;
	status: "sourced" | "unverified";
	note: Localized;
};

/**
 * The five checks a reader must settle with a named body before signing. Two
 * rows rest on a page read on `sourceCheckedOn`; three name the body and the
 * portal while staying unverified, because no procedure document was read for
 * them here. The map is not a permit and this table does not replace one.
 */
export const heritageProcedures: readonly HeritageProcedure[] = [
	{
		id: "signage",
		topic: { vi: "Biển hiệu, quảng cáo", en: "Signage and advertising" },
		question: {
			vi: "Mặt tiền được gắn biển hiệu cỡ nào, nội dung gì, ai duyệt trước khi mở?",
			en: "Which sign size and wording is allowed, and who approves it before opening?",
		},
		agency: {
			vi: "UBND phường nơi có mặt bằng",
			en: "The commune or ward people's committee of the site",
		},
		url: "https://hue.gov.vn/",
		checkedOn: null,
		status: "unverified",
		note: {
			vi: "Chưa đọc được văn bản cụ thể về biển hiệu trong đợt rà soát này, nên chỉ ghi cơ quan và cổng thông tin để hỏi. Không suy từ bản đồ hay từ diện tích mặt bằng trên dữ liệu.",
			en: "No signage document was read in this review, so only the body and its portal are recorded to ask. Nothing is inferred from the map or from a premises area in the data.",
		},
	},
	{
		id: "premises",
		topic: { vi: "Mục đích sử dụng mặt bằng", en: "Premises use" },
		question: {
			vi: "Địa chỉ này có được dùng làm ăn uống hoặc dịch vụ, hay đang là đất ở, đất công?",
			en: "May this address be used for food or services, or is it residential or public land?",
		},
		agency: {
			vi: "Phòng Quản lý đô thị thành phố Huế",
			en: "Huế City urban management division",
		},
		url: "https://hue.gov.vn/",
		checkedOn: null,
		status: "unverified",
		note: {
			vi: "Diện tích và hình dạng trên bản đồ không nói gì về mục đích sử dụng hợp pháp của thửa đất. Đây là câu phải hỏi, không phải kết luận.",
			en: "A shape and an area on a map say nothing about the lawful use of the parcel. This is a question to ask, not a conclusion.",
		},
	},
	{
		id: "delivery",
		topic: { vi: "Tổ chức giao hàng", en: "Delivery organisation" },
		question: {
			vi: "Khung giờ được dừng xe, bốc xếp; kiệt hoặc hẻm trước nhà có cấm tải trọng nào?",
			en: "Which hours allow loading, and does the alley in front carry any weight restriction?",
		},
		agency: {
			vi: "Phòng Quản lý đô thị và Công an thành phố Huế",
			en: "Huế City urban management and traffic police",
		},
		url: "https://hue.gov.vn/",
		checkedOn: null,
		status: "unverified",
		note: {
			vi: "Nhãn loại đường và tên kiệt trong dữ liệu không nói được khả năng đi qua của xe tải; phải đọc biển tại chỗ hoặc hỏi cơ quan.",
			en: "A road type or alley label in the data cannot state what a truck can pass; read the signs on site or ask the body.",
		},
	},
	{
		id: "protection",
		topic: {
			vi: "Ranh bảo vệ và vùng đệm di tích",
			en: "Protection and buffer boundaries of a monument",
		},
		question: {
			vi: "Mặt bằng nằm trong vùng đệm hay vùng bảo vệ nào của di tích đã được phê duyệt?",
			en: "Does the premises fall inside an approved buffer or protection zone?",
		},
		agency: {
			vi: "Trung tâm Bảo tồn Di tích Cố đô Huế",
			en: "Huế Monuments Conservation Centre",
		},
		url: "https://hueworldheritage.org.vn/",
		checkedOn: sourceCheckedOn,
		status: "sourced",
		note: {
			vi: "Ghi danh UNESCO 1993 hiệu lực cho quần thể, không cho mọi công trình. Bộ dữ liệu chưa có đa giác vùng bảo vệ được công bố, nên vòng trên trang là vòng tham chiếu: chỉ đo khoảng cách thẳng, không phải ranh giới pháp lý.",
			en: "The 1993 UNESCO inscription covers the complex, not every monument. The dataset holds no published protection polygon, so the on-page ring is a reference circle measuring straight-line distance, not a legal boundary.",
		},
	},
	{
		id: "fees",
		topic: {
			vi: "Giờ mở và giá vé tham quan",
			en: "Opening hours and visitor fees",
		},
		question: {
			vi: "Di tích gần nhất mở những giờ nào, giá vé hiện hành ra sao khi tổ chức đón khách?",
			en: "Which hours does the nearest monument keep, and what is the current fee when bringing guests?",
		},
		agency: {
			vi: "Trung tâm Bảo tồn Di tích Cố đô Huế · thông tin tham quan",
			en: "Huế Monuments Conservation Centre · visitor information",
		},
		url: "https://hueworldheritage.org.vn/Thong-tin-tham-quan/Gia-ve",
		checkedOn: null,
		status: "unverified",
		note: {
			vi: "Trang giá vé là đầu mối để hỏi; chưa đọc từng mức giá hay giờ mở cho từng di tích trong đợt rà soát này. Giờ mở cửa của điểm OSM gần đó không phải giờ của di tích.",
			en: "The fee page is where to ask; no individual price or monument hours were read for this review. Opening hours on a nearby OSM point are not the monument's hours.",
		},
	},
];

export function procedureCounts(procedures: readonly HeritageProcedure[]): {
	sourced: number;
	unverified: number;
} {
	let sourced = 0;
	for (const row of procedures) if (row.status === "sourced") sourced += 1;
	return { sourced, unverified: procedures.length - sourced };
}

/* ------------------------------------------------------------------- gates */

/**
 * The limits printed next to the figures. Each one exists because a reader could
 * otherwise take the circle, the calendar or the sample for something it is not.
 */
export const heritageGates = {
	circleNotBoundary: {
		vi: "Vòng trên bản đồ là vòng tham chiếu để đếm và đo khoảng cách thẳng. Dữ liệu chưa có đa giác vùng bảo vệ hay vùng đệm được công bố, nên đây không phải ranh giới pháp lý.",
		en: "The ring on the map marks a counting and straight-line reference. The dataset holds no published protection or buffer polygon, so it is not a legal boundary.",
	},
	calendarNotTraffic: {
		vi: "Lịch dưới đây là chương trình đã công bố, không phải lưu lượng khách. Một tháng trống nghĩa là chưa có dòng nào được công bố và đọc, không phải tháng không có lễ hội.",
		en: "The calendar below is a published programme, not visitor volume. An empty month means no row was published and read, not that no festival takes place.",
	},
	snapshotStatic: {
		vi: "Lớp POI là một ảnh chụp: số điểm và số điểm có giờ mở cửa không đổi giữa khoảng trước và trong sự kiện. Chỉ ngày của sự kiện thay đổi.",
		en: "The POI layer is one snapshot: the point count and the opening-hours coverage are the same before and during the event. Only the event dates change.",
	},
	noCircle: {
		vi: "Chưa chọn tâm, nên chưa có vòng nào để đếm. Chọn một di tích trong danh sách hoặc bấm lên bản đồ; không tự lấy tâm hình học.",
		en: "No centre is chosen yet, so nothing is counted inside a ring. Pick a monument in the list or click the map; no geometric centroid is assumed.",
	},
	noHours: {
		vi: "Không điểm nào trong vòng có giờ mở cửa được công bố, nên chỉ có thể so ngày chứ không so khung giờ mở cửa.",
		en: "No point in the ring states opening hours, so only dates can be compared, not opening windows.",
	},
	missingLayer: {
		vi: "Thiếu lớp dữ liệu cần để đếm. Số liệu để trống thay vì hiện 0, vì 0 sẽ bị đọc là không có gì ở đó.",
		en: "A layer needed for a count did not load. The figure stays blank instead of showing 0, because 0 would read as nothing being there.",
	},
	roadsMissing: {
		vi: "Chưa tải lớp đường nên chưa đo được đầu cầu. Bấm tải lớp đường khi cần đếm điểm quanh đầu cầu; trang không tự tải gần 14 MB.",
		en: "The roads layer is not loaded, so bridge ends cannot be measured. Load it when you need bridgehead counts; the page does not fetch ~14 MB on its own.",
	},
	craftsNotWorkshops: {
		vi: "Một điểm làng nghề trên bản đồ là mốc đã có tên trong lớp POI, không phải xưởng đã xác minh đang mở cửa. Bản ghi không có điểm thì chỉ có tên và nguồn, không được tự thêm tọa độ và không suy từ tên gần giống.",
		en: "A craft village on the map is a named point in the POI layer, not a verified workshop that is open. A row without a point keeps only its name and source: no coordinate is invented and nothing is guessed from a similar name.",
	},
	planYearsOnly: {
		vi: "Lịch chỉ vẽ những năm có dòng đã công bố. Không lặp chương trình sang năm sau và không suy ngày cho năm chưa có văn bản.",
		en: "The calendar draws only the years a published row covers. No programme is repeated into a later year and no date is assumed for a year without a document.",
	},
	venueUnknown: {
		vi: "Sự kiện chỉ biết cấp thành phố được giữ trên lịch và không gán tọa độ giả. Điểm diễn chỉ hiện khi mã điểm có trong lớp dữ liệu.",
		en: "An event known only at city level stays on the calendar and gets no invented coordinate. A venue point appears only when its id is in the data layer.",
	},
} satisfies Record<string, Localized>;
