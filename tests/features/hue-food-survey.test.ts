import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FoodSurvey } from "../../src/features/hue/FoodSurvey";
import {
	brandRows,
	candidates,
	chaySummary,
	comparableKey,
	dish,
	dishes,
	dishGroups,
	draftProblem,
	emptyStore,
	type FoodObservation,
	type FoodSurveyStore,
	filterObservations,
	initialDraft,
	initialFilters,
	locateFeature,
	mealWindows,
	observationFrom,
	parseFoodSurvey,
	portions,
	priceBands,
	priceStatistics,
	priceUnits,
	removeObservation,
	saveObservation,
	servingBuckets,
	servingMatches,
} from "../../src/features/hue/food-survey";
import type { Data } from "../../src/features/hue/model";
import { kindLabel } from "../../src/features/hue/points";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const feature = (
	id: string,
	kind: string,
	name: string,
	props: Record<string, unknown> = {},
): GeoJSON.Feature => ({
	type: "Feature",
	properties: { id, kind, name, ward: "19777", ...props },
	geometry: { type: "Point", coordinates: [107.58, 16.46] },
});

const data = (features: GeoJSON.Feature[]): Data => ({
	pois: { type: "FeatureCollection", features },
});

const observation = (
	overrides: Partial<FoodObservation> = {},
): FoodObservation => ({
	id: "o1",
	placeId: "node/1",
	placeName: "Quán Một",
	ward: "19777",
	dishId: "com-hen",
	priceVnd: 30000,
	portion: "vua",
	unit: "to",
	observedOn: "2026-12-01",
	serving: { from: 6, to: 10 },
	evidence: { kind: "thuc-dia", note: "ăn tại quán", at: "2026-12-01" },
	chay: null,
	brand: null,
	note: "",
	...overrides,
});

describe("HUE-31 dish catalogue", () => {
	test("every dish has a group, and ids are unique", () => {
		const ids = new Set(dishes.map((entry) => entry.id));
		expect(ids.size).toBe(dishes.length);
		const groups = new Set(dishGroups.map((entry) => entry.id));
		for (const entry of dishes) {
			expect(groups.has(entry.group)).toBe(true);
			expect(entry.tokens.length).toBeGreaterThan(0);
		}
	});

	test("the BS-01 anchor dish exists with its Cồn Hến context", () => {
		expect(dish("com-hen")?.vi).toBe("Cơm hến");
		expect(dish("com-hen")?.tokens).toContain("com hen");
		expect(dish("khong-co-mon-nay")).toBeNull();
	});

	test("candidates are named food venues, never assigned from kind alone", () => {
		const pois = data([
			feature("node/1", "restaurant", "Cơm hến Hoa Đông", {
				openingHours: "Mo-Su 07:00-21:30",
			}),
			feature("node/2", "restaurant", "Nhà hàng không tên món"),
			feature("node/3", "pharmacy", "Cơm hến không phải quán"),
			feature("node/4", "fast_food", "Cherry Restaurant & Coffee"),
			feature("node/5", "restaurant", "Bánh bèo Út"),
			feature("node/6", "restaurant", "Bánh bèoX"),
		]);
		expect(candidates(pois, ["com-hen"]).map((entry) => entry.id)).toEqual([
			"node/1",
		]);
		const ids = candidates(pois).map((entry) => entry.id);
		expect(ids).toContain("node/5");
		// "Cherry" is not "chè", a missing name invents nothing, and a name that
		// only starts with a dish name is not a whole-word match.
		expect(ids).not.toContain("node/4");
		expect(ids).not.toContain("node/2");
		expect(ids).not.toContain("node/6");
		// A pharmacy is never a food candidate even when its name says "cơm hến".
		expect(ids).not.toContain("node/3");
	});

	test("candidate keeps OSM opening hours apart from serving hours", () => {
		const pois = data([
			feature("node/1", "restaurant", "Com Hen", {
				openingHours: "Mo-Su 07:00-21:30",
			}),
		]);
		const [only] = candidates(pois, ["com-hen"]);
		expect(only.openingHours).toBe("Mo-Su 07:00-21:30");
		expect(only.dishIds).toEqual(["com-hen"]);
		expect(only.selection.dataset).toBe("pois");
	});

	test("every published match carries its original OSM id", () => {
		for (const entry of candidates(data([]))) {
			expect(entry.selection.feature.properties?.id).toBe(entry.id);
		}
	});

	test("kindLabel still describes the OSM kind it matched on", () => {
		expect(kindLabel("restaurant", "vi")).toContain("Nhà hàng");
	});

	test("the published point layer supplies the two venues the note names", () => {
		const published: Data = {
			pois: JSON.parse(readFileSync("public/hue/pois.geojson", "utf8")),
		};
		const matched = candidates(published, ["com-hen"]);
		const ids = matched.map((entry) => entry.id);
		// public/hue/OSM.md and docs/research/hue-site-sourcing: names with "hến".
		expect(ids).toContain("node/7223176485");
		expect(ids).toContain("node/12632050596");
		// 851 food POIs are published; a name match is the only way into this list.
		expect(ids.length).toBeLessThan(20);
		for (const entry of matched) {
			expect(locateFeature(published, entry.id)?.feature.properties?.id).toBe(
				entry.id,
			);
		}
	});
});

describe("BS-01 serving hours", () => {
	test("an unknown serving window never satisfies a time filter", () => {
		expect(servingMatches(null, ["morning"])).toBe(false);
		expect(servingMatches({ from: 6, to: 10 }, ["morning"])).toBe(true);
		expect(servingMatches({ from: 6, to: 10 }, ["evening"])).toBe(false);
		expect(servingMatches({ from: 6, to: 10 }, [])).toBe(true);
	});

	test("an overnight window matches only the hours it covers", () => {
		expect(servingMatches({ from: 20, to: 2 }, ["evening"])).toBe(true);
		expect(servingMatches({ from: 20, to: 2 }, ["morning"])).toBe(false);
		expect(servingMatches({ from: 20, to: 2 }, ["lunch"])).toBe(false);
		// 22:00–06:00 does reach the morning window.
		expect(servingMatches({ from: 22, to: 6 }, ["morning"])).toBe(true);
	});

	test("unknown serving hours are reported apart from a match", () => {
		const rows = [
			observation({ id: "morning" }),
			observation({ id: "unknown", serving: null }),
			observation({ id: "midday", serving: { from: 11, to: 13 } }),
		];
		const buckets = servingBuckets(rows, (row) => row.serving, ["morning"]);
		expect(buckets.matched.map((row) => row.id)).toEqual(["morning"]);
		expect(buckets.unknown.map((row) => row.id)).toEqual(["unknown"]);
		expect(buckets.outside.map((row) => row.id)).toEqual(["midday"]);
	});

	test("meal windows are the four the catalogue offers", () => {
		expect(mealWindows.map((entry) => entry.id)).toEqual([
			"morning",
			"lunch",
			"afternoon",
			"evening",
		]);
	});
});

describe("HUE-33 price statistics", () => {
	test("unverified rows never enter a statistic", () => {
		const rows = [
			observation({ id: "a", priceVnd: 30000 }),
			observation({ id: "b", priceVnd: 90000, evidence: null }),
		];
		const [stats] = priceStatistics(rows);
		expect(stats.n).toBe(1);
		expect(stats.maxVnd).toBe(30000);
	});

	test("unequal portions and units are never pooled", () => {
		const rows = [
			observation({ id: "a", priceVnd: 30000 }),
			observation({ id: "b", priceVnd: 50000, portion: "lon" }),
			observation({ id: "c", priceVnd: 10000, unit: "ly" }),
		];
		const keys = priceStatistics(rows)
			.map((entry) => entry.key)
			.sort();
		expect(keys).toEqual(
			[
				comparableKey({ dishId: "com-hen", portion: "vua", unit: "to" }),
				comparableKey({ dishId: "com-hen", portion: "lon", unit: "to" }),
				comparableKey({ dishId: "com-hen", portion: "vua", unit: "ly" }),
			].sort(),
		);
	});

	test("mean, median, quartiles and span come from the sample alone", () => {
		const rows = [20000, 30000, 40000, 50000].map((priceVnd, index) =>
			observation({
				id: `p${index}`,
				priceVnd,
				observedOn: `2026-12-0${index + 1}`,
			}),
		);
		const [stats] = priceStatistics(rows);
		expect(stats.n).toBe(4);
		expect(stats.minVnd).toBe(20000);
		expect(stats.maxVnd).toBe(50000);
		expect(stats.medianVnd).toBe(35000);
		expect(stats.p25Vnd).toBe(27500);
		expect(stats.p75Vnd).toBe(42500);
		expect(stats.meanVnd).toBe(35000);
		expect(stats.firstObservedOn).toBe("2026-12-01");
		expect(stats.lastObservedOn).toBe("2026-12-04");
	});

	test("wards are compared only inside one comparable key", () => {
		const rows = [
			observation({ id: "a", priceVnd: 30000, ward: "19777" }),
			observation({
				id: "b",
				priceVnd: 50000,
				ward: "19777",
				observedOn: "2026-12-02",
			}),
			observation({ id: "c", priceVnd: 70000, ward: "19789" }),
		];
		const [stats] = priceStatistics(rows);
		expect(stats.wards).toEqual([
			{ ward: "19777", n: 2, medianVnd: 40000, minVnd: 30000, maxVnd: 50000 },
			{ ward: "19789", n: 1, medianVnd: 70000, minVnd: 70000, maxVnd: 70000 },
		]);
	});

	test("a since date keeps an older campaign out of the figures", () => {
		const rows = [
			observation({ id: "old", observedOn: "2026-11-01", priceVnd: 20000 }),
			observation({ id: "new", observedOn: "2026-12-05", priceVnd: 40000 }),
		];
		const [stats] = priceStatistics(rows, { since: "2026-12-01" });
		expect(stats.n).toBe(1);
		expect(stats.medianVnd).toBe(40000);
	});
});

describe("HUE-33 filters", () => {
	test("a price band is half-open except the last one", () => {
		const prices = priceBands.map((band) => band.id);
		expect(prices).toContain("duoi-30");
		const under = filterObservations(
			[
				observation({ priceVnd: 29999 }),
				observation({ id: "b", priceVnd: 30000 }),
			],
			{ ...initialFilters, priceBandId: "duoi-30" },
		);
		expect(under.rows.map((row) => row.priceVnd)).toEqual([29999]);
		const top = filterObservations(
			[
				observation({ priceVnd: 150000 }),
				observation({ id: "b", priceVnd: 149999 }),
			],
			{ ...initialFilters, priceBandId: "tren-150" },
		);
		expect(top.rows.map((row) => row.priceVnd)).toEqual([150000]);
	});

	test("dish, chay and verification scopes narrow the rows", () => {
		const rows = [
			observation({ id: "a" }),
			observation({ id: "b", dishId: "banh-beo" }),
			observation({
				id: "c",
				chay: { kind: "thuan-chay", days: "hang-ngay" },
			}),
			observation({ id: "d", evidence: null }),
		];
		const byDish = filterObservations(rows, {
			...initialFilters,
			dishIds: ["banh-beo"],
		});
		expect(byDish.rows.map((row) => row.id)).toEqual(["b"]);
		const chay = filterObservations(rows, {
			...initialFilters,
			chayOnly: true,
		});
		expect(chay.rows.map((row) => row.id)).toEqual(["c"]);
		const unverified = filterObservations(rows, {
			...initialFilters,
			verifiedOnly: false,
		});
		expect(unverified.rows.map((row) => row.id)).toEqual(["a", "b", "c", "d"]);
	});
});

describe("HUE-33 verification, consent and deletion", () => {
	const draft = (overrides: Partial<ReturnType<typeof initialDraft>> = {}) => ({
		...initialDraft("2026-12-15"),
		placeId: "node/1",
		dishId: "com-hen",
		price: "45000",
		evidenceNote: "chụp thực đơn tại quán",
		...overrides,
	});

	test("a price correction replaces one comparable row but a new portion stays distinct", () => {
		const place = { placeId: "node/1", placeName: "A", ward: "19777" };
		const initial = observationFrom(draft(), place);
		const changed = observationFrom(draft({ price: "50000" }), place);
		const large = observationFrom(draft({ portion: "lon" }), place);
		expect(initial.id).toBe(changed.id);
		expect(initial.id).not.toBe(large.id);
		const stored = saveObservation(
			{
				consent: true,
				observations: Array.from({ length: 500 }, (_, i) => ({
					...initial,
					id: String(i),
				})),
			},
			large,
		);
		expect(stored.observations).toHaveLength(501);
		expect(parseFoodSurvey(JSON.stringify(stored)).observations).toHaveLength(
			501,
		);
	});
	test("every missing field is its own refusal", () => {
		expect(draftProblem(draft({ price: "-10000" }), true)).toBe("price");
		expect(draftProblem(draft({ observedOn: "2026-02-29" }), true)).toBe(
			"observedOn",
		);
		expect(draftProblem(draft({ placeId: "" }), true)).toBe("place");
		expect(draftProblem(draft({ dishId: "" }), true)).toBe("dish");
		expect(draftProblem(draft({ price: "0" }), true)).toBe("price");
		expect(draftProblem(draft({ observedOn: "15/12/2026" }), true)).toBe(
			"observedOn",
		);
		expect(draftProblem(draft({ servingFrom: "7" }), true)).toBe("serving");
		expect(draftProblem(draft({ evidenceNote: "  " }), true)).toBe("evidence");
		expect(draftProblem(draft(), false)).toBe("consent");
		expect(draftProblem(draft(), true)).toBeNull();
	});

	test("the stored row keeps its portion, unit, date and evidence", () => {
		const row = observationFrom(draft(), {
			placeId: "node/1",
			placeName: "Com Hen",
			ward: "19777",
		});
		expect(row.priceVnd).toBe(45000);
		expect(row.portion).toBe("vua");
		expect(row.unit).toBe("to");
		expect(row.observedOn).toBe("2026-12-15");
		expect(row.serving).toBeNull();
		expect(row.evidence?.kind).toBe("thuc-dia");
		expect(row.evidence?.at).toBe("2026-12-15");
	});

	test("saving twice on the same day replaces one row, deleting removes it", () => {
		const row = observationFrom(draft(), {
			placeId: "node/1",
			placeName: "Com Hen",
			ward: "19777",
		});
		let store: FoodSurveyStore = { consent: false, observations: [] };
		store = saveObservation(store, row);
		store = saveObservation(store, { ...row, priceVnd: 50000 });
		expect(store.observations).toHaveLength(1);
		expect(store.observations[0].priceVnd).toBe(50000);
		expect(store.consent).toBe(true);
		store = removeObservation(store, row.id);
		expect(store.observations).toHaveLength(0);
	});

	test("a corrupt or foreign store parses to an empty local store", () => {
		expect(parseFoodSurvey(null)).toEqual(emptyStore());
		expect(parseFoodSurvey("{not json")).toEqual(emptyStore());
		expect(parseFoodSurvey('{"consent":true,"observations":[{}]}')).toEqual({
			consent: true,
			observations: [],
		});
		const saved = parseFoodSurvey(
			JSON.stringify({ consent: true, observations: [observation()] }),
		);
		expect(saved.observations[0].dishId).toBe("com-hen");
	});
});

describe("HUE-34 vegetarian layer and HUE-35 long-standing brands", () => {
	test("vegetarian-only venues stay apart from every-day ones", () => {
		const rows = [
			observation({
				id: "a",
				chay: { kind: "thuan-chay", days: "chi-ngay-chay" },
			}),
			observation({
				id: "b",
				placeId: "node/2",
				chay: { kind: "co-mon-chay", days: "hang-ngay" },
			}),
			observation({ id: "c" }),
		];
		const summary = chaySummary(rows);
		const rowsOf = summary
			.map((row) => [row.kind, row.days, row.n, row.places.join("|")])
			.sort();
		expect(rowsOf).toEqual([
			["co-mon-chay", "hang-ngay", 1, "node/2"],
			["thuan-chay", "chi-ngay-chay", 1, "node/1"],
		]);
	});

	test("a self-declared founding year never outranks an independent document", () => {
		const rows = [
			observation({
				id: "a",
				brand: { foundedYear: 1954, source: "tu-cong-bo" },
			}),
			observation({
				id: "b",
				brand: { foundedYear: 1953, source: "tai-lieu-doc-lap" },
			}),
		];
		const brands = brandRows(rows);
		expect(brands).toHaveLength(1);
		expect(brands[0].source).toBe("tai-lieu-doc-lap");
		expect(brands[0].foundedYear).toBe(1953);
		expect(brands[0].evidenceNote).toBe("ăn tại quán");
	});

	test("unverified observations never claim a founding year", () => {
		const rows = [
			observation({
				id: "a",
				evidence: null,
				brand: { foundedYear: 1900, source: "tu-cong-bo" },
			}),
		];
		expect(brandRows(rows)).toEqual([]);
		expect(chaySummary(rows)).toEqual([]);
	});
});

describe("BS-01 locating a real feature", () => {
	test("an observation id resolves to the original POI for the details panel", () => {
		const pois = data([
			feature("node/7223176485", "restaurant", "Cơm hến Hoa Đông"),
		]);
		const selection = locateFeature(pois, "node/7223176485");
		expect(selection?.dataset).toBe("pois");
		expect(selection?.feature.properties?.id).toBe("node/7223176485");
		expect(locateFeature(pois, "node/khong-co")).toBeNull();
	});
});

const Provider = LocaleProvider as unknown as (props: {
	locale: "vi" | "en";
}) => ReactElement;

const render = (locale: "vi" | "en"): string =>
	renderToStaticMarkup(
		createElement(
			Provider,
			{ locale },
			createElement(FoodSurvey, {
				data: data([
					feature("node/7223176485", "restaurant", "Cơm hến Hoa Đông", {
						openingHours: "Mo-Su 07:00-21:30",
					}),
				]),
				selection: null,
				onSelect: () => undefined,
				onShow: () => undefined,
				onSave: () => undefined,
			}),
		),
	);

describe("FoodSurvey section", () => {
	test("renders one full-width section, never a form around the panel", () => {
		const html = render("vi");
		expect(html.startsWith("<section")).toBe(true);
		expect(html).not.toContain("<form");
		expect(html).toContain('aria-labelledby="');
	});

	test("tells the Cồn Hến story and links the survey", () => {
		const html = render("vi");
		expect(html).toContain("Cồn Hến");
		expect(html).toContain("huetourism.gov.vn");
		expect(html).toContain("Khảo sát");
	});

	test("says a name match is a candidate, not a confirmed menu", () => {
		expect(render("vi")).toContain("chưa xác minh");
		expect(render("en")).toContain("not confirmed");
	});

	test("an empty store shows no price table and no empty statistic block", () => {
		const html = render("vi");
		expect(html).not.toContain("<table");
		expect(html).not.toContain("HUE-33");
		expect(html).not.toContain("HUE-34");
		expect(html).not.toContain("HUE-35");
		expect(html).not.toContain("Chưa có quan sát giá nào được xác minh");
		expect(html).toContain("Phiếu khảo sát");
		expect(html).toContain("Chưa có quan sát nào khớp bộ lọc");
	});

	test("English copy covers the same mechanics", () => {
		const html = render("en");
		for (const text of [
			"candidate · not confirmed",
			"Opening hours (OSM)",
			"Surveyed serving hours",
			"Evidence",
			"Save on this device",
		]) {
			expect(html).toContain(text);
		}
	});

	test("the four portion units offered to a surveyor are labelled", () => {
		expect(portions.length).toBeGreaterThanOrEqual(4);
		expect(priceUnits.map((entry) => entry.id)).toContain("to");
	});
});
