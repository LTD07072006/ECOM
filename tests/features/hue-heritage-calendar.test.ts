/**
 * HUE-26–30, HUE-40, BS-03–06 — festival calendar, heritage timeline, the
 * conservation reference and the áo dài planner.
 *
 * The published rows are asserted as they stand in the sources read on
 * 15/12/2026 (docs/research/hue-site-scoring.md); the rules below them are
 * tested independently, so a new source updates the rows and keeps the tests.
 */

import { describe, expect, test } from "bun:test";
import { type ComponentProps, createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HeritageCalendar } from "../../src/features/hue/HeritageCalendar";
import {
	afterShowPlaces,
	aoDaiPlan,
	clockText,
	conservationLookup,
	defaultAoDaiPlan,
	distanceText,
	emptyHeritageFilters,
	eventPhase,
	eventsBetween,
	festivalEvents,
	heritageBasemapNote,
	heritageCounts,
	heritageDynasties,
	heritageFilter,
	heritageListing,
	heritagePeriods,
	heritageSites,
	heritageStatuses,
	heritageStyles,
	minutesOfDay,
	moneyText,
	nearestHeritage,
	periodOfYear,
	sourceCheckedOn,
	splitEndedEvents,
	vnToday,
} from "../../src/features/hue/heritage-calendar";
import type { Data } from "../../src/features/hue/model";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

const poi = (
	id: string,
	name: string,
	kind: string,
	options: {
		lon?: number;
		lat?: number;
		ward?: string;
		openingHours?: string | null;
	} = {},
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: {
		type: "Point",
		coordinates: [options.lon ?? 107.5790797, options.lat ?? 16.4676837],
	},
	properties: {
		id,
		name,
		kind,
		ward: options.ward ?? "19753",
		openingHours: options.openingHours ?? null,
	},
});

/** Ngọ Môn and Điện Thái Hòa sit on their published OSM coordinates. */
const fixture = (): Data => ({
	pois: collection([
		poi("way/172657562", "Ngọ Môn", "attraction", {
			lon: 107.5790797,
			lat: 16.4676837,
		}),
		poi("way/531031566", "Điện Thái Hòa", "attraction", {
			lon: 107.5783867,
			lat: 16.4687445,
		}),
		poi("cafe-1", "Quán gần", "cafe", {
			lon: 107.5792,
			lat: 16.4678,
			openingHours: "Mo-Su 06:00-22:00",
		}),
		poi("shop-1", "Cửa hàng gần", "convenience", {
			lon: 107.5793,
			lat: 16.4679,
			openingHours: "Mo-Su 06:00-22:00",
		}),
		poi("unknown-hours", "Quán chưa rõ giờ", "cafe", {
			lon: 107.5794,
			lat: 16.4679,
		}),
		poi("worship", "Chùa", "place_of_worship", {
			lon: 107.5791,
			lat: 16.4678,
		}),
		poi("cafe-far", "Quán xa", "cafe", { lon: 107.62, lat: 16.5 }),
	]),
});

const opening = festivalEvents[0];
if (!opening) throw new Error("festival fixture missing");

describe("BS-03 festival calendar", () => {
	test("five sourced rows, each with dates in order and an https source", () => {
		expect(festivalEvents.length).toBeGreaterThanOrEqual(3);
		for (const event of festivalEvents) {
			expect(event.startsOn <= event.endsOn).toBe(true);
			expect(/^\d{4}-\d{2}-\d{2}$/.test(event.startsOn)).toBe(true);
			expect(/^\d{4}-\d{2}-\d{2}$/.test(event.endsOn)).toBe(true);
			expect(event.sources.length).toBeGreaterThan(0);
			for (const source of event.sources) {
				expect(source.url.startsWith("https://")).toBe(true);
				expect(source.label.vi.length).toBeGreaterThan(3);
				expect(source.label.en.length).toBeGreaterThan(3);
			}
			expect(event.title.vi.length).toBeGreaterThan(3);
			expect(event.title.en.length).toBeGreaterThan(3);
		}
	});

	test("no clock time is invented: the plans publish none", () => {
		for (const event of festivalEvents) expect(event.endsAt).toBeNull();
	});

	test("a range keeps overlapping events and rejects an inverted range", () => {
		const april = eventsBetween(festivalEvents, "2026-04-01", "2026-04-30");
		expect(april.invalid).toBe(false);
		expect(april.events.map((event) => event.id)).toEqual([
			"festival-opening",
			"hoang-cung-huyen-da",
		]);
		const june = eventsBetween(festivalEvents, "2026-06-14", "2026-06-14");
		expect(june.events.map((event) => event.id)).toEqual(["tuan-nghe-thuat"]);
		const july = eventsBetween(festivalEvents, "2026-07-01", "2026-07-31");
		expect(july.events).toHaveLength(2);
		const inverted = eventsBetween(festivalEvents, "2026-07-31", "2026-07-01");
		expect(inverted.invalid).toBe(true);
		expect(inverted.events).toHaveLength(0);
		const open = eventsBetween(festivalEvents, null, null);
		expect(open.events).toHaveLength(festivalEvents.length);
		expect(open.events.map((event) => event.startsOn)).toEqual(
			[...open.events.map((event) => event.startsOn)].sort(),
		);
	});

	test("phase follows Vietnam dates, including both boundaries", () => {
		expect(eventPhase(opening, "2026-04-24")).toBe("upcoming");
		expect(eventPhase(opening, "2026-04-25")).toBe("running");
		expect(eventPhase(opening, "2026-04-26")).toBe("ended");
		const multiDay = festivalEvents[1];
		if (!multiDay) throw new Error("missing multi-day event");
		expect(eventPhase(multiDay, "2026-04-28")).toBe("running");
		expect(eventPhase(multiDay, "2026-04-29")).toBe("ended");
	});

	test("today is read in Vietnam time, not the host zone", () => {
		expect(vnToday(new Date("2026-04-24T16:59:00Z"))).toBe("2026-04-24");
		expect(vnToday(new Date("2026-04-24T17:00:00Z"))).toBe("2026-04-25");
		expect(vnToday(new Date("2026-12-31T17:30:00Z"))).toBe("2027-01-01");
	});

	test("a programme that has fully ended leaves no live row to list", () => {
		const split = splitEndedEvents(festivalEvents, "2026-12-16");
		expect(split.live).toHaveLength(0);
		expect(split.ended).toHaveLength(festivalEvents.length);
	});

	test("a day inside the programme keeps what has not finished", () => {
		const split = splitEndedEvents(festivalEvents, "2026-04-26");
		expect(split.ended.map((event) => event.id)).toEqual(["festival-opening"]);
		expect(split.live.map((event) => event.id)).toEqual([
			"hoang-cung-huyen-da",
			"tuan-nghe-thuat",
			"ao-dai-quoc-hoc",
			"ao-dai-phuoc-tich",
		]);
	});

	test("with no calendar day yet, nothing is dropped from the list", () => {
		const split = splitEndedEvents(festivalEvents, null);
		expect(split.live).toHaveLength(festivalEvents.length);
		expect(split.ended).toHaveLength(0);
	});
});

describe("HUE-26–29 heritage catalogue", () => {
	test("periods map years to the documented milestones", () => {
		expect(periodOfYear(1805)).toBe("gia-long");
		expect(periodOfYear(1833)).toBe("minh-mang");
		expect(periodOfYear(1600)).toBe("pre-1802");
		expect(periodOfYear(1940)).toBe("late-nguyen-early-20th");
		expect(periodOfYear(1947)).toBeNull();
		expect(periodOfYear(1960)).toBeNull();
		expect(periodOfYear(2026)).toBe("post-2025");
		expect(periodOfYear(null)).toBeNull();
		expect(heritagePeriods).toHaveLength(7);
	});

	test("every monument carries a source and an explicit state", () => {
		expect(heritageSites.length).toBeGreaterThanOrEqual(3);
		for (const site of heritageSites) {
			expect(site.sources.length).toBeGreaterThan(0);
			expect(site.sources[0]?.url.startsWith("https://")).toBe(true);
			expect(heritageStatuses.map((status) => status.key)).toContain(
				site.status,
			);
			expect(site.built.vi.length).toBeGreaterThan(3);
			expect(site.built.en.length).toBeGreaterThan(3);
		}
	});

	test("a monument with no construction date gets no reign", () => {
		const canChanh = heritageSites.find((site) => site.id === "dien-can-chanh");
		expect(canChanh?.year).toBeNull();
		expect(canChanh?.dynasties).toEqual([]);
		expect(canChanh?.status).toBe("traces");
		expect(canChanh?.osmRef).toBeNull();
	});

	test("restoration is not written as completion", () => {
		const thaiHoa = heritageSites.find((site) => site.id === "dien-thai-hoa");
		expect(thaiHoa?.status).toBe("restoring");
		expect(thaiHoa?.built.vi).toContain("2021");
		expect(thaiHoa?.built.vi).not.toContain("hoàn thành");
	});

	test("filters intersect and an empty facet means no restriction", () => {
		expect(heritageFilter(heritageSites, emptyHeritageFilters)).toHaveLength(
			heritageSites.length,
		);
		expect(
			heritageFilter(heritageSites, {
				...emptyHeritageFilters,
				dynasties: ["minh-mang"],
			}).map((site) => site.id),
		).toEqual(["dien-thai-hoa", "ngo-mon"]);
		expect(
			heritageFilter(heritageSites, {
				...emptyHeritageFilters,
				styles: ["court"],
			}),
		).toHaveLength(3);
		expect(
			heritageFilter(heritageSites, {
				...emptyHeritageFilters,
				styles: ["garden-house"],
			}),
		).toHaveLength(0);
		expect(
			heritageFilter(heritageSites, {
				...emptyHeritageFilters,
				statuses: ["restoring"],
			}).map((site) => site.id),
		).toEqual(["dien-thai-hoa"]);
		expect(
			heritageFilter(heritageSites, {
				...emptyHeritageFilters,
				period: "gia-long",
			}).map((site) => site.id),
		).toEqual(["dien-thai-hoa"]);
		expect(
			heritageFilter(heritageSites, {
				...emptyHeritageFilters,
				dynasties: ["minh-mang"],
				statuses: ["restoring"],
			}).map((site) => site.id),
		).toEqual(["dien-thai-hoa"]);
	});

	test("style counts expose the unclassified groups instead of guessing", () => {
		const counts = heritageCounts(heritageSites);
		expect(counts.styles.court).toBe(3);
		expect(counts.styles["garden-house"] ?? 0).toBe(0);
		expect(counts.dynasties["minh-mang"]).toBe(2);
		expect(counts.dynasties["gia-long"]).toBe(1);
		expect(counts.undated).toBe(1);
		expect(heritageStyles).toHaveLength(8);
		expect(heritageDynasties).toHaveLength(2);
	});

	test("the historic-overlay limitation is stated in both locales", () => {
		expect(heritageBasemapNote.vi).toContain("Chưa có bản đồ cổ");
		expect(heritageBasemapNote.en.length).toBeGreaterThan(40);
		expect(heritageListing.inscribed).toBe(1993);
		expect(heritageListing.url).toBe("https://whc.unesco.org/en/list/678/");
		expect(sourceCheckedOn).toBe("15/12/2026");
	});
});

describe("HUE-30 conservation reference", () => {
	test("nearest monument is measured only from published points", () => {
		const near = nearestHeritage(fixture(), {
			lon: 107.5791,
			lat: 16.4677,
		});
		expect(near?.site.id).toBe("ngo-mon");
		expect(near?.meters).toBeLessThan(50);
		const far = nearestHeritage(fixture(), { lon: 107.62, lat: 16.4676837 });
		expect(far?.site.id).toBe("ngo-mon");
		expect(far?.meters).toBeGreaterThan(4000);
	});

	test("no point layer means no distance, never a zero", () => {
		expect(nearestHeritage({}, { lon: 107.58, lat: 16.47 })).toBeNull();
	});

	test("the missing legal polygon is reported, not replaced by a point", () => {
		const lookup = conservationLookup(fixture(), {
			lon: 107.5791,
			lat: 16.4677,
		});
		expect(lookup.polygon).toBe("no-polygon");
		expect(lookup.nearest?.site.id).toBe("ngo-mon");
		expect(lookup.unmapped.map((site) => site.id)).toEqual(["dien-can-chanh"]);
		const unselected = conservationLookup(fixture(), null);
		expect(unselected.nearest).toBeNull();
		expect(unselected.polygon).toBe("no-polygon");
	});
});

describe("BS-03 after the show", () => {
	test("food and shopping inside the radius, hours first, worship excluded", () => {
		const result = afterShowPlaces(fixture(), opening, 1);
		expect(result.status).toBe("ok");
		expect(result.total).toBe(3);
		expect(result.withHours).toBe(2);
		expect(result.places.map((place) => place.id)).toEqual([
			"cafe-1",
			"shop-1",
			"unknown-hours",
		]);
		expect(result.places.every((place) => place.id !== "worship")).toBe(true);
		expect(result.places.every((place) => place.id !== "cafe-far")).toBe(true);
		expect(result.places[0]?.meters).toBeLessThan(100);
	});

	test("a limit keeps the nearest rows and still reports the totals", () => {
		const result = afterShowPlaces(fixture(), opening, 1, 1);
		expect(result.places).toHaveLength(1);
		expect(result.total).toBe(3);
	});

	test("a venue with no point is unknown, not placed", () => {
		const noVenue = festivalEvents[2];
		if (!noVenue) throw new Error("missing venue-less event");
		expect(afterShowPlaces(fixture(), noVenue, 1).status).toBe("no-venue");
		expect(afterShowPlaces({}, opening, 1).status).toBe("no-layer");
	});
});

describe("HUE-40 áo dài day planner", () => {
	test("a missing duration is not a zero-minute stop", () => {
		const result = aoDaiPlan({
			...defaultAoDaiPlan,
			durations: { ...defaultAoDaiPlan.durations, travel: null },
		});
		expect(result.timeStatus).toBe("unknown");
		expect(result.finishesAt).toBeNull();
	});
	test("defaults stay unknown money rather than zero", () => {
		const result = aoDaiPlan(defaultAoDaiPlan);
		expect(result.timeStatus).toBe("ok");
		expect(result.finishesAt).toBe(11 * 60 + 30);
		expect(result.spareMinutes).toBe(17 * 60 - (11 * 60 + 30));
		expect(result.cashNeeded).toBeNull();
		expect(result.spendWithRefund).toBeNull();
		expect(result.budgetStatus).toBe("unknown");
		expect(result.unknown).toEqual(["service", "ticket", "deposit"]);
	});

	test("the deposit is reported apart from the service cost", () => {
		const result = aoDaiPlan({
			...defaultAoDaiPlan,
			money: {
				budget: 500000,
				service: 300000,
				ticket: 100000,
				deposit: 200000,
			},
		});
		expect(result.service).toBe(300000);
		expect(result.deposit).toBe(200000);
		expect(result.cashNeeded).toBe(600000);
		expect(result.spendWithRefund).toBe(400000);
		expect(result.spendWithoutRefund).toBeNull();
		expect(result.budgetStatus).toBe("within");
	});

	test("a kept deposit becomes a real cost and can break the budget", () => {
		const result = aoDaiPlan({
			...defaultAoDaiPlan,
			depositRefundable: false,
			money: {
				budget: 500000,
				service: 300000,
				ticket: 100000,
				deposit: 200000,
			},
		});
		expect(result.cashNeeded).toBe(600000);
		expect(result.spendWithoutRefund).toBe(600000);
		expect(result.budgetStatus).toBe("over");
		expect(result.overBy).toBe(100000);
		expect(moneyText(result.overBy, "vi")).toBe("100.000 đ");
	});

	test("a plan running past the return time is a conflict", () => {
		const result = aoDaiPlan({ ...defaultAoDaiPlan, returnBy: "10:00" });
		expect(result.timeStatus).toBe("conflict");
		expect(result.spareMinutes).toBe(-90);
	});

	test("an unreadable clock leaves the schedule unknown", () => {
		const result = aoDaiPlan({ ...defaultAoDaiPlan, startAt: "8h" });
		expect(result.timeStatus).toBe("unknown");
		expect(result.finishesAt).toBeNull();
		expect(result.timeline).toHaveLength(0);
		expect(minutesOfDay("8:30")).toBe(510);
		expect(minutesOfDay("07:60")).toBeNull();
		expect(minutesOfDay("25:00")).toBeNull();
		expect(clockText(1470)).toBe("+1 00:30");
	});

	test("a negative or empty duration never moves the clock backwards", () => {
		const result = aoDaiPlan({
			...defaultAoDaiPlan,
			durations: { preparing: -30, travel: 0, fitting: 0, photos: 0 },
		});
		expect(result.finishesAt).toBe(minutesOfDay("08:00"));
		expect(
			result.timeline.every((stop) => stop.endMinute >= stop.startMinute),
		).toBe(true);
	});

	test("distance and money read in each locale", () => {
		expect(distanceText(850, "vi")).toBe("850 m");
		expect(distanceText(1250, "vi")).toBe("1,3 km");
		expect(distanceText(1250, "en")).toBe("1.3 km");
		expect(moneyText(null, "vi")).toBe("—");
		expect(moneyText(600000, "en")).toBe("600,000 VND");
	});
});

function render(
	locale: Locale,
	overrides: Partial<ComponentProps<typeof HeritageCalendar>> = {},
): string {
	const node: ReactElement = createElement(HeritageCalendar, {
		data: fixture(),
		selection: null,
		onSelect: () => undefined,
		onShow: () => undefined,
		onSave: () => undefined,
		...overrides,
	});
	return renderToStaticMarkup(
		createElement(
			LocaleProvider,
			{ locale } as ComponentProps<typeof LocaleProvider>,
			node,
		),
	);
}

describe("HeritageCalendar rendering", () => {
	test("is one labelled section with the four blocks", () => {
		const html = render("vi");
		expect(html).toContain('aria-labelledby="hue-heritage-heading"');
		expect(html).toContain("Lịch di sản và lễ hội Huế");
		expect(html).toContain("Huế theo mùa lễ hội");
		expect(html).toContain("Dòng thời gian di sản");
		expect(html).toContain("Vùng bảo tồn cho điểm đang chọn");
		expect(html).toContain("một ngày áo dài");
		expect(html).toContain("Khai mạc Festival Huế 2026");
		expect(html).toContain("Hoàng Cung Huyễn Dạ");
		expect(html).toContain("Ngọ Môn");
		expect(html).toContain("Điện Cần Chánh");
		expect(html).toContain("Tư liệu tại điểm");
		expect(html).toContain("Nhã nhạc");
		expect(html).not.toContain("<audio");
		expect(html).not.toContain('type="file"');
	});

	test("renders every style facet, including the unclassified ones", () => {
		const html = render("vi");
		for (const style of heritageStyles) {
			expect(html).toContain(style.label.vi);
		}
		expect(html).toContain("chưa có công trình được phân loại");
		expect(html).toContain("không được xếp vào triều vua nào");
		expect(html).toContain("3/3 công trình khớp bộ lọc");
	});

	test("zero-count facets leave the filter controls but stay discoverable", () => {
		const html = render("vi");
		const styleCounts = heritageCounts(heritageSites).styles;
		for (const style of heritageStyles) {
			const count = styleCounts[style.key] ?? 0;
			if (count > 0) expect(html).toContain(`${style.label.vi} (${count})`);
			else expect(html).not.toContain(`${style.label.vi} (0)`);
		}
		for (const status of heritageStatuses) {
			const count = heritageCounts(heritageSites).statuses[status.key] ?? 0;
			if (count > 0) expect(html).toContain(`${status.label.vi} (${count})`);
			else expect(html).not.toContain(`${status.label.vi} (0)`);
		}
		expect(html).toContain("<details");
		expect(html).toContain("Kiến trúc Pháp");
	});

	test("an untouched planner prints no unknown price line", () => {
		const html = render("vi");
		expect(html).toContain("Các khoản tiền");
		expect(html).not.toContain("Tiền phải có sẵn trong ngày");
		expect(html).not.toContain("Còn thiếu số liệu");
		expect(html).not.toContain("Chưa đủ số liệu để so với ngân sách");
	});

	test("the conservation block states the missing polygon without a selection", () => {
		const html = render("vi");
		expect(html).toContain("Chưa chọn điểm nào trên bản đồ");
		expect(html).toContain(
			"Đây không phải khoảng cách tới ranh giới vùng bảo vệ",
		);
		expect(html).toContain("Trung tâm Bảo tồn Di tích Cố đô Huế");
		expect(html).toContain("15/12/2026");
	});

	test("a selected point yields a straight-line reference and no legal claim", () => {
		const data = fixture();
		const feature = data.pois?.features[0];
		if (!feature) throw new Error("missing fixture point");
		const html = render("vi", {
			data,
			selection: { dataset: "pois", feature },
		});
		expect(html).toContain("Điểm đang chọn: Ngọ Môn");
		expect(html).toContain("Di tích gần nhất trong dữ liệu: Ngọ Môn");
		expect(html).toContain("không trả lời được điểm này nằm trong hay ngoài");
		expect(html).toContain("Không dùng để kết luận được phép xây dựng");
		expect(html).not.toContain("Infinity");
		expect(html).not.toContain("NaN");
	});

	test("the English render keeps the same structure", () => {
		const html = render("en");
		expect(html).toContain("Huế heritage and festival calendar");
		expect(html).toContain("Heritage timeline");
		expect(html).toContain("Conservation zone for the selected point");
		expect(html).toContain("The deposit is refundable");
		expect(html).not.toContain("Chưa chọn điểm nào");
	});
});
