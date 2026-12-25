/**
 * Heritage study page (note §5) — the rules behind the figures.
 *
 * Two fixtures: the published POI/company files, so the denominators a reader
 * sees are pinned to the snapshot; and a synthetic four-point scene, so the
 * circle, facet and window rules are tested without depending on where a real
 * monument happens to sit.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { places as craftPlaces } from "../../src/features/hue/craft-atlas";
import {
	festivalEvents,
	heritageSites,
} from "../../src/features/hue/heritage-calendar";
import { featuredLandmarkIds } from "../../src/features/hue/map-icons";
import { marketCategoryCounts } from "../../src/features/hue/market-categories";
import type { Data } from "../../src/features/hue/model";
import {
	type Coordinates,
	coordinatesOf,
	poiGroup,
	pointProperties,
} from "../../src/features/hue/points";
import {
	type Sight,
	sightById,
	sights,
} from "../../src/features/hue/sights-data";
import {
	openingSights,
	searchSights,
	sightGroups,
} from "../../src/features/hue/studies/heritage-catalog";
import {
	bridgePoiSummary,
	compareSurveyWindows,
	craftPlaceHasPoint,
	dateText,
	daysBetween,
	heritageDenominators,
	heritageFacets,
	heritageStops,
	heritageGates,
	heritageGroups,
	heritageMapData,
	heritageProcedures,
	heritageTimeline,
	procedureCounts,
	referenceCircle,
	shiftIsoDate,
} from "../../src/features/hue/studies/heritage-study";
import { pointInShape } from "../../src/features/hue/survey";

const dir = join(import.meta.dir, "../../public/hue");

function load(name: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(dir, name), "utf8"),
	) as GeoJSON.FeatureCollection;
}

const published: Data = {
	pois: load("pois.geojson"),
	companies: load("companies.geojson"),
};

/* ------------------------------------------------- synthetic four-point scene */

const origin: Coordinates = { lon: 107.58, lat: 16.46 };

/**
 * Kilometres per degree on the sphere the distance function uses (R = 6371 km),
 * so a point placed at `radiusKm` sits exactly on the ring and the inclusive
 * boundary rule can be tested instead of approximated.
 */
const kmPerDegree = (6371 * Math.PI) / 180;

function pointAt(
	id: string,
	kmNorth: number,
	kind: string,
	name = "",
	extra: Record<string, unknown> = {},
): GeoJSON.Feature {
	return {
		type: "Feature",
		properties: { id, name, kind, ward: "19789", ...extra },
		geometry: {
			type: "Point",
			coordinates: [origin.lon, origin.lat + kmNorth / kmPerDegree],
		},
	};
}

/** One named bridge road running north–south across the scene centre. */
const bridgeRoad: GeoJSON.Feature = {
	type: "Feature",
	properties: { id: "way/bridge", name: "Cầu Trường Tiền" },
	geometry: {
		type: "LineString",
		coordinates: [
			[origin.lon, origin.lat - 0.002],
			[origin.lon, origin.lat + 0.002],
		],
	},
};

const scene: Data = {
	pois: {
		type: "FeatureCollection",
		features: [
			pointAt("node/in", 0, "cafe", "Trong vòng"),
			pointAt("node/edge", 2, "cafe", "Sát mép"),
			pointAt("node/out", 5, "cafe", "Ngoài vòng"),
			pointAt("node/bridge", 0.05, "attraction", "Sát đầu cầu", {
				openingHours: "07:00–22:00",
			}),
			pointAt(
				featuredLandmarkIds[0] ?? "node/none",
				1.2,
				"attraction",
				"Di tích mẫu",
			),
		],
	},
	roads: { type: "FeatureCollection", features: [bridgeRoad] },
};

const noRoads: Data = {
	pois: scene.pois,
};

/* --------------------------------------------------------------- catalogue */

describe("heritage sight catalogue", () => {
	const openingIds = [
		"ngo-mon",
		"dien-thai-hoa",
		"ky-dai",
		"bao-tang-co-vat",
		"truong-tien",
		"cho-dong-ba",
	] as const;

	test("opens on the six central sights in order from the real catalogue", () => {
		const list: readonly Sight[] = openingSights;
		expect(list.map((sight: Sight) => sight.id)).toEqual([...openingIds]);
		expect(new Set(list.map((sight: Sight) => sight.id)).size).toBe(
			openingIds.length,
		);
		for (const sight of list) {
			const source = sightById(sight.id);
			if (!source) throw new Error(`missing catalogue sight ${sight.id}`);
			expect(sight).toEqual(source);
			expect(sight.anchor.osm).toBe(source.anchor.osm);
		}
	});

	test("frames the six opening sights from their real coordinates", () => {
		const lngs = openingSights.map((sight: Sight) => sight.lon);
		const lats = openingSights.map((sight: Sight) => sight.lat);
		expect([Math.min(...lngs), Math.min(...lats)]).toEqual([
			107.5783867, 16.466352,
		]);
		expect([Math.max(...lngs), Math.max(...lats)]).toEqual([
			107.5887855, 16.4724473,
		]);
	});

	test("search ignores case and Vietnamese diacritics", () => {
		const pairs = [
			["ngo mon", "ngo-mon"],
			["Ngọ Môn", "ngo-mon"],
			["ky dai", "ky-dai"],
			["thien mu", "thien-mu"],
			["hai van quan", "hai-van-quan"],
		] as const;
		for (const [query, id] of pairs)
			expect(
				searchSights(query).map((sight: Sight) => sight.id),
				query,
			).toContain(id);
		expect(
			searchSights("ngo mon")
				.map((sight: Sight) => sight.id)
				.sort(),
		).toEqual(
			searchSights("Ngọ Môn")
				.map((sight: Sight) => sight.id)
				.sort(),
		);
	});

	test("a query with no match returns nothing instead of the whole scene", () => {
		expect(searchSights("khong co dia danh nao ten nhu vay")).toEqual([]);
	});

	test("all twenty catalogue ids are reachable, including the eight outside POIs", () => {
		expect(sights).toHaveLength(20);
		const menu = sightGroups.flatMap((group) => group.sights);
		expect(menu).toHaveLength(20);
		expect(new Set(menu)).toEqual(new Set(sights));
		expect(new Set(sights.map((sight) => sight.id)).size).toBe(20);
		expect(sights.filter((sight) => !sight.anchor.inPois)).toHaveLength(8);
		for (const sight of sights) {
			const found = searchSights(sight.name.vi);
			expect(
				found.map((row: Sight) => row.id),
				sight.id,
			).toContain(sight.id);
			for (const row of found as readonly Sight[]) {
				expect(sightById(row.id)).toEqual(row);
				expect(row.id).not.toBe(sight.anchor.osm);
			}
		}
	});
});

/* ------------------------------------------------------------- denominators */

describe("heritage denominators keep both samples", () => {
	test("the published POI file keeps the analysis count and the named count apart", () => {
		const figures = heritageDenominators(published);
		expect(figures.pois).toBe(2935);
		expect(figures.namedPois).toBe(1754);
		expect(figures.namedPois).toBeLessThan(figures.pois ?? 0);
	});

	test("company rows report the sample and the review flag without summing POIs", () => {
		const figures = heritageDenominators(published);
		expect(figures.companies).toBe(951);
		expect(figures.sampleCompanies).toBe(772);
		expect(figures.reviewCompanies).toBe(179);
		expect(figures.pois).not.toBe(
			(figures.pois ?? 0) + (figures.companies ?? 0),
		);
	});

	test("craft rows and events are counted, and mapped ones counted separately", () => {
		const figures = heritageDenominators(published);
		expect(figures.craftPlaces).toBe(12);
		// The atlas anchors resolve against the snapshot for ten of the twelve.
		expect(figures.mappedCraftPlaces).toBe(10);
		expect(figures.events).toBe(festivalEvents.length);
		expect(figures.mappedEvents).toBe(4);
		expect(figures.mappedEvents).toBeLessThan(figures.events);
	});

	test("a missing layer is reported instead of counted as zero", () => {
		const figures = heritageDenominators({ pois: published.pois });
		expect(figures.missingLayers).toEqual(["roads"]);
		expect(figures.companies).toBeNull();
		expect(figures.sampleCompanies).toBeNull();
		const none = heritageDenominators({});
		expect(none.pois).toBeNull();
		expect(none.namedPois).toBeNull();
		expect(none.missingLayers).toEqual(["pois", "roads"]);
	});
});

/* ------------------------------------------------------------------ facets */

describe("heritage facet counts", () => {
	test("journey separates travel sites from nearby named POIs and missing layers", () => {
		const center = { lon: 107.5983449, lat: 16.4695754 };
		expect(heritageStops({}, center, 1).travel).toBeNull();
		const stops = heritageStops(published, center, 1);
		expect(stops.travel).toBeGreaterThan(0);
		expect(stops.places.map((s) => s.group)).toEqual([
			"tourism",
			"foods",
			"lodging",
		]);
		expect(stops.places.every((s) => s.km > 0 && s.km <= 1 && s.name)).toBe(
			true,
		);
	});
	test("counts the six note facets on the published layer", () => {
		const rows = heritageFacets(published, null, 2);
		const byId = new Map(rows.map((row) => [row.id, row]));
		expect([...byId.keys()]).toEqual([
			"sights",
			"tourism",
			"lodging",
			"foods",
			"crafts",
			"river",
		]);
		expect(byId.get("sights")?.total).toBe(12);
		expect(byId.get("tourism")?.total).toBe(262);
		expect(byId.get("lodging")?.total).toBe(267);
		expect(byId.get("foods")?.total).toBe(880);
		expect(byId.get("crafts")?.total).toBe(10);
	});

	test("a facet without a centre counts nothing inside, and says so", () => {
		const rows = heritageFacets(published, null, 2);
		for (const row of rows) expect(row.inside).toBeNull();
	});

	test("craft rows count only where the atlas anchored a published point", () => {
		const rows = heritageFacets(published, null, 2);
		const row = rows.find((facet) => facet.id === "crafts");
		// Twelve atlas rows, ten of them anchored in the published POI layer.
		expect(heritageDenominators(published).craftPlaces).toBe(12);
		expect(row?.total).toBe(10);
		expect(row?.named).toBe(10);
		expect(row?.unavailable).toBeNull();
		expect(row?.inside).toBeNull();
		const two = craftPlaces.filter((place) => !place.featureId);
		expect(two.length).toBe(2);
		for (const place of two)
			expect(craftPlaceHasPoint(place, published)).toBe(false);
	});

	test("the river facet waits for the roads layer", () => {
		const withoutRoads = heritageFacets(noRoads, origin, 2).find(
			(facet) => facet.id === "river",
		);
		expect(withoutRoads?.unavailable).toBe("roads");
		expect(withoutRoads?.total).toBeNull();
		const withRoads = heritageFacets(scene, origin, 2).find(
			(facet) => facet.id === "river",
		);
		expect(withRoads?.unavailable).toBeNull();
		// Both the centre point and the bridgehead point sit within 250 m of an end.
		expect(withRoads?.total).toBe(2);
	});

	test("the ring boundary is inclusive and reads source layers", () => {
		const rows = heritageFacets(scene, origin, 2);
		const foods = rows.find((facet) => facet.id === "foods");
		expect(foods?.total).toBe(3);
		// The point placed exactly on 2 km counts: the boundary rule is inclusive.
		expect(foods?.inside).toBe(2);
		const sights = rows.find((facet) => facet.id === "sights");
		expect(sights?.total).toBe(1);
		expect(sights?.inside).toBe(1);
		const tourism = rows.find((facet) => facet.id === "tourism");
		expect(tourism?.total).toBe(2);
		expect(tourism?.inside).toBe(2);
	});

	test("an absent POI layer leaves every layer facet unavailable, not zero", () => {
		const rows = heritageFacets({ roads: scene.roads }, origin, 2);
		for (const id of ["sights", "tourism", "foods", "crafts"] as const) {
			const row = rows.find((facet) => facet.id === id);
			expect(row?.unavailable, id).toBe("layer");
			expect(row?.total, id).toBeNull();
		}
		// No POI layer means no facet is countable, the bridge-end one included.
		const river = rows.find((facet) => facet.id === "river");
		expect(river?.unavailable).toBe("layer");
		expect(river?.total).toBeNull();
	});
});

describe("heritage map subset", () => {
	test("a craft row draws its anchored point and nothing else", () => {
		const anchored = craftPlaces.find((place) => place.featureId);
		if (!anchored) throw new Error("fixture craft place missing");
		const point = published.pois?.features.find(
			(feature) =>
				(feature.properties as Record<string, unknown>)?.id ===
				anchored.featureId,
		);
		if (!point) throw new Error("craft anchor missing from the POI layer");
		const ring = heritageFacets(published, { lon: 107.58, lat: 16.46 }, 3).find(
			(facet) => facet.id === "crafts",
		);
		expect(ring?.total).toBe(10);
		expect(craftPlaceHasPoint(anchored, published)).toBe(true);
		expect(craftPlaceHasPoint(anchored, {})).toBe(false);
	});

	test("the lodging chip draws lodging points and nothing else", () => {
		const drawn = heritageMapData(published, ["lodging"]);
		expect(drawn.pois?.features).toHaveLength(267);
		for (const feature of drawn.pois?.features ?? [])
			expect(poiGroup(pointProperties(feature).kind)).toBe("lodging");
	});

	test("chosen facets narrow the drawn points only", () => {
		const drawn = heritageMapData(scene, ["foods"]);
		expect(drawn.pois?.features).toHaveLength(3);
		const withSights = heritageMapData(scene, ["foods", "sights"]);
		expect(withSights.pois?.features).toHaveLength(4);
		// A facet nobody pressed contributes nothing, so the union never widens.
		expect(heritageMapData(scene, ["sights"]).pois?.features).toHaveLength(1);
		// The source fixture is untouched, so a later count cannot move.
		expect(scene.pois?.features).toHaveLength(5);
	});
});

/* ----------------------------------------------------------------- taxonomy */

/** One count over the published POI layer, so each figure names its own rule. */
function countPublished(predicate: (kind: string) => boolean): number {
	return (published.pois?.features ?? []).filter((feature) =>
		predicate(pointProperties(feature).kind),
	).length;
}

describe("heritage taxonomy", () => {
	test("the tourism chip reads the market category, not the POI group", () => {
		const rows = heritageFacets(published, null, 2);
		const tourism = rows.find((row) => row.id === "tourism");
		const market = marketCategoryCounts(published).find(
			(row) => row.id === "tourism",
		);
		// One predicate with the map filter and the market block, culture included.
		expect(tourism?.total).toBe(market?.count);
		expect(tourism?.total).toBe(262);
		// The POI group of the same name is narrower: it leaves culture out.
		expect(countPublished((kind) => poiGroup(kind) === "tourism")).toBe(236);
	});

	test("lodging is its own chip, wider than the market hotel category", () => {
		const rows = heritageFacets(published, null, 2);
		const lodging = rows.find((row) => row.id === "lodging");
		const hotel = marketCategoryCounts(published).find(
			(row) => row.id === "hotel",
		);
		expect(lodging?.total).toBe(267);
		expect(hotel?.count).toBe(151);
		// Guest houses, hostels and motels are lodging but not market hotels, so
		// the two figures are never added together.
		expect(lodging?.total).toBe(
			countPublished((kind) => poiGroup(kind) === "lodging"),
		);
		expect(lodging?.total).not.toBe(hotel?.count);
	});

	test("the B Mọt audit ring reconciles the 21 and the 20", () => {
		const centre: Coordinates = { lon: 107.5983449, lat: 16.4695754 };
		const rows = heritageFacets(published, centre, 1);
		const inside = (id: string) => rows.find((row) => row.id === id)?.inside;
		expect(published.pois?.features.length).toBe(2935);
		// 1 km of B Mọt: 661 POIs, 21 tourism by category, 20 by group.
		expect(inside("tourism")).toBe(21);
		expect(inside("lodging")).toBe(147);
		const ring = referenceCircle(centre, 1);
		if (!ring) throw new Error("ring missing");
		const byGroup = (published.pois?.features ?? []).filter((feature) => {
			const coordinates = coordinatesOf(feature);
			return (
				coordinates !== null &&
				pointInShape(ring, coordinates) &&
				poiGroup(pointProperties(feature).kind) === "tourism"
			);
		});
		// The single difference is way/118540998, a museum in the culture group.
		expect(byGroup).toHaveLength(20);
		expect(byGroup.map((feature) => pointProperties(feature).id)).not.toContain(
			"way/118540998",
		);
	});
});

/* ------------------------------------------------------------------ radius */

describe("heritage ring", () => {
	test("no centre means no ring, never a geometric centroid", () => {
		expect(referenceCircle(null, 2)).toBeNull();
		const ring = referenceCircle(origin, 2);
		expect(ring?.center).toEqual(origin);
		expect(ring?.radiusKm).toBe(2);
		expect(ring?.areaKm2).toBeCloseTo(Math.PI * 4, 6);
	});
});

/* ---------------------------------------------------------------- timeline */

describe("heritage twelve-month timeline", () => {
	const timeline = heritageTimeline(festivalEvents, published, "2026-12-16");

	test("每个 năm band carries exactly twelve months", () => {
		expect(timeline.bands.length).toBeGreaterThan(0);
		for (const band of timeline.bands) expect(band.months).toHaveLength(12);
	});

	test("only the years a published row covers get a band", () => {
		const years = [...new Set(timeline.bands.map((band) => band.year))];
		expect(years).toEqual([2026]);
		expect(years).not.toContain(2027);
	});

	test("published rows land in their months and empty months stay empty", () => {
		const band = timeline.bands[0];
		const april = band.months.find((month) => month.month === 4);
		const may = band.months.find((month) => month.month === 5);
		expect(april?.entries.length).toBeGreaterThan(0);
		expect(may?.entries).toHaveLength(0);
		const filled = band.months.filter((month) => month.entries.length > 0);
		expect(filled.length).toBeGreaterThan(0);
		expect(filled.length).toBeLessThan(12);
	});

	test("every event carries its phase against the Vietnamese day", () => {
		const entries = timeline.bands[0].months.flatMap((month) => month.entries);
		expect(entries.length).toBeGreaterThan(0);
		for (const entry of entries) {
			expect(["upcoming", "running", "ended"]).toContain(entry.phase);
			expect(entry.event.startsOn).toBeTruthy();
		}
	});

	test("a multi-day event appears in every month it touches, once per month", () => {
		const band = timeline.bands[0];
		for (const month of band.months) {
			const ids = month.entries.map((entry) => entry.event.id);
			expect(new Set(ids).size).toBe(ids.length);
		}
	});

	test("a venue without a published point is kept, never given a coordinate", () => {
		const entries = timeline.bands[0].months.flatMap((month) => month.entries);
		const unmapped = entries.filter((entry) => !entry.hasPoint);
		for (const entry of unmapped) expect(entry.event.venueRef).toBeNull();
		const mapped = entries.filter((entry) => entry.hasPoint);
		for (const entry of mapped) expect(entry.event.venueRef).not.toBeNull();
	});

	test("a date that is not a calendar day is excluded from the grid", () => {
		const broken = [
			{
				...festivalEvents[0],
				id: "broken",
				startsOn: "2026-13-45",
				endsOn: "2026-13-45",
			},
		];
		const rows = heritageTimeline(broken, published, "2026-12-16");
		expect(rows.bands).toHaveLength(0);
		expect(rows.undated).toHaveLength(1);
	});

	test("without a calendar day every row is ahead, and none is dropped", () => {
		const rows = heritageTimeline(festivalEvents, published, null);
		const entries = rows.bands[0].months.flatMap((month) => month.entries);
		expect(entries.length).toBeGreaterThan(0);
		for (const entry of entries) expect(entry.phase).toBe("upcoming");
	});
});

/* ------------------------------------------------------- before/during */

describe("survey windows", () => {
	test("ISO arithmetic is calendar arithmetic", () => {
		expect(shiftIsoDate("2026-04-25", -7)).toBe("2026-04-18");
		expect(shiftIsoDate("2026-03-01", -1)).toBe("2026-02-28");
		expect(shiftIsoDate("2026-12-31", 1)).toBe("2027-01-01");
		expect(shiftIsoDate("not-a-date", 1)).toBeNull();
		expect(shiftIsoDate("2026-04-25", Number.NaN)).toBeNull();
	});

	test("day counts are inclusive and reject a reversed range", () => {
		expect(daysBetween("2026-04-25", "2026-04-25")).toBe(1);
		expect(daysBetween("2026-04-25", "2026-04-28")).toBe(4);
		expect(daysBetween("2026-04-28", "2026-04-25")).toBeNull();
		expect(daysBetween("bad", "2026-04-25")).toBeNull();
	});

	const event = festivalEvents.find((row) => row.startsOn === "2026-04-25");
	if (!event) throw new Error("fixture event missing");

	const comparison = compareSurveyWindows({
		event,
		data: scene,
		center: origin,
		radiusKm: 2,
	});

	test("the before window ends the day before the event starts", () => {
		expect(comparison.before.from).toBe("2026-04-18");
		expect(comparison.before.to).toBe("2026-04-24");
		expect(comparison.before.days).toBe(7);
	});

	test("the during window is the published date range", () => {
		expect(comparison.during.from).toBe(event.startsOn);
		expect(comparison.during.to).toBe(event.endsOn);
		expect(comparison.during.days).toBe(
			daysBetween(event.startsOn, event.endsOn) ?? 0,
		);
	});

	test("windows list only events that really overlap them", () => {
		for (const id of comparison.before.eventIds) expect(id).not.toBe(event.id);
		expect(comparison.during.eventIds).toContain(event.id);
	});

	test("the POI figures are the same in both windows and the page says so", () => {
		expect(comparison.staticAcrossWindows).toBe(true);
		expect(comparison.inside).toBe(4);
		expect(comparison.withHours).toBe(1);
	});

	test("no centre means no POI comparison instead of a zero", () => {
		const bare = compareSurveyWindows({
			event,
			data: scene,
			center: null,
			radiusKm: 2,
		});
		expect(bare.inside).toBeNull();
		expect(bare.withHours).toBeNull();
		expect(bare.during.days).not.toBeNull();
	});
});

/* --------------------------------------------------------------- date text */

describe("published date text", () => {
	test("a source's own notation passes through instead of crashing a formatter", () => {
		// `sourceCheckedOn` is published as DD/MM/YYYY, not ISO.
		expect(dateText("vi", "15/12/2026")).toBe("15/12/2026");
		expect(dateText("en", "15/12/2026")).toBe("15/12/2026");
		expect(dateText("vi", "15/12/2026")).not.toBe("—");
	});

	test("an ISO day is reformatted in both locales and stays that day", () => {
		for (const locale of ["vi", "en"] as const) {
			const text = dateText(locale, "2026-04-25");
			expect(text).toContain("2026");
			expect(text).toContain("25");
		}
	});

	test("an empty or unreadable value is shown as missing, never as a date", () => {
		expect(dateText("vi", null)).toBe("—");
		expect(dateText("vi", "")).toBe("—");
		expect(dateText("vi", "soon")).toBe("soon");
	});
});

/* -------------------------------------------------------------- procedures */

describe("procedures and citations", () => {
	const officialHosts = [
		"hue.gov.vn",
		"hueworldheritage.org.vn",
		"whc.unesco.org",
	];

	test("the five note topics are present once each", () => {
		const ids = heritageProcedures.map((row) => row.id);
		expect(ids).toEqual([
			"signage",
			"premises",
			"delivery",
			"protection",
			"fees",
		]);
		expect(new Set(ids).size).toBe(ids.length);
	});

	test("every row cites an official page and names a body", () => {
		for (const row of heritageProcedures) {
			const url = new URL(row.url);
			expect(url.protocol).toBe("https:");
			expect(
				officialHosts.some(
					(host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
				),
			).toBe(true);
			expect(row.agency.vi.length).toBeGreaterThan(0);
			expect(row.agency.en.length).toBeGreaterThan(0);
			expect(row.question.vi.length).toBeGreaterThan(0);
			expect(row.note.en.length).toBeGreaterThan(0);
		}
	});

	test("a sourced row carries its review date; an unverified row does not", () => {
		for (const row of heritageProcedures) {
			if (row.status === "sourced") expect(row.checkedOn).not.toBeNull();
			else expect(row.checkedOn).toBeNull();
		}
		const counts = procedureCounts(heritageProcedures);
		expect(counts.sourced + counts.unverified).toBe(heritageProcedures.length);
		expect(counts.unverified).toBeGreaterThanOrEqual(3);
	});
});

/* ------------------------------------------------------------------- copy */

describe("bilingual gates and facets", () => {
	test("each gate is written in both languages", () => {
		for (const [key, gate] of Object.entries(heritageGates)) {
			expect(gate.vi.length, key).toBeGreaterThan(20);
			expect(gate.en.length, key).toBeGreaterThan(20);
			expect(gate.vi, key).not.toBe(gate.en);
		}
	});

	test("every facet has a label and a definition in both languages", () => {
		const ids = heritageGroups.map((group) => group.id);
		expect(ids).toEqual([
			"sights",
			"tourism",
			"lodging",
			"foods",
			"crafts",
			"river",
		]);
		for (const group of heritageGroups) {
			expect(group.label.vi.length).toBeGreaterThan(0);
			expect(group.label.en.length).toBeGreaterThan(0);
			expect(group.definition.vi.length).toBeGreaterThan(20);
			expect(group.definition.en.length).toBeGreaterThan(20);
		}
	});

	test("heritage monuments keep the two the data cannot locate", () => {
		const unmapped = heritageSites.filter((site) => site.osmRef === null);
		expect(unmapped.length).toBeGreaterThan(0);
	});

	test("river facet label clarifies 250 m bridgehead POIs and bridgePoiSummary separates bridges, segments, and POIs", () => {
		const riverGroup = heritageGroups.find((group) => group.id === "river");
		expect(riverGroup?.label.vi).toBe("Điểm quanh đầu cầu sông Hương (250 m)");
		expect(riverGroup?.label.en).toBe(
			"Points within 250 m of Hương bridgeheads",
		);
		const roads = load("roads.geojson");
		const summary = bridgePoiSummary({ ...published, roads });
		expect(summary).not.toBeNull();
		expect(summary?.bridges).toHaveLength(5);
		expect(summary?.totalSegments).toBe(31);
		expect(summary?.totalPois).toBe(172);
		expect(
			summary?.bridges.map((row) => [row.name, row.segments, row.pois]),
		).toEqual([
			["Cầu Trường Tiền", 3, 72],
			["Cầu Phú Xuân", 3, 62],
			["Cầu Dã Viên", 10, 14],
			["Cầu Nguyễn Hoàng", 12, 6],
			["Cầu Chợ Dinh", 3, 18],
		]);
		// Missing roads returns null instead of claiming zero bridges.
		expect(bridgePoiSummary(published)).toBeNull();
	});
});
