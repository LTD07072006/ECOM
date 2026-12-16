/**
 * The five non-sight discovery fronts on real, credited media.
 *
 * One shelf (`media.ts`) feeds the food survey, the craft atlas, the river
 * study, the heritage calendar and the passport. This suite is the contract
 * that keeps them honest: a dish photo carries the illustration label and the
 * place it was really shot, a craft photo names the craft it decorates, the
 * river header uses the day bridge rather than the night sight, the festival
 * frame states its archive year, and a map button exists only where the
 * photograph has a real anchor in a published layer.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CraftAtlas } from "../../src/features/hue/CraftAtlas";
import {
	DiscoveryPhoto,
	type DiscoveryMediaSlot,
	discoveryMediaSlots,
	discoveryPhoto,
} from "../../src/features/hue/discovery-media";
import { FoodSurvey } from "../../src/features/hue/FoodSurvey";
import { dish } from "../../src/features/hue/food-survey";
import { HeritageCalendar } from "../../src/features/hue/HeritageCalendar";
import { presetSelections } from "../../src/features/hue/itinerary";
import {
	illustrationLabel,
	mediaOfGroup,
	mediaYear,
} from "../../src/features/hue/media";
import type { Data } from "../../src/features/hue/model";
import { Passport } from "../../src/features/hue/Passport";
import { RiverStudy } from "../../src/features/hue/RiverStudy";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const hueDir = join(import.meta.dir, "../../public/hue");
const load = (name: string): GeoJSON.FeatureCollection =>
	JSON.parse(readFileSync(join(hueDir, name), "utf8"));

const data: Data = {
	wards: load("wards.geojson"),
	pois: load("pois.geojson"),
	roads: load("roads.geojson"),
	companies: load("companies.geojson"),
};

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

function wrap(locale: Locale, child: ReactElement): string {
	return renderToStaticMarkup(createElement(Provider, { locale }, child));
}

const common = {
	data,
	selection: null,
	onSelect: () => undefined,
	onShow: () => undefined,
	onSave: () => undefined,
};

const renderFood = (locale: Locale): string =>
	wrap(locale, createElement(FoodSurvey, common));
const renderCraft = (locale: Locale): string =>
	wrap(locale, createElement(CraftAtlas, common));
const renderRiver = (locale: Locale): string =>
	wrap(locale, createElement(RiverStudy, common));
const renderHeritage = (locale: Locale): string =>
	wrap(locale, createElement(HeritageCalendar, common));
const renderPassport = (locale: Locale): string =>
	wrap(
		locale,
		createElement(Passport, {
			...common,
			saved: presetSelections(data).slice(0, 1),
			onChange: () => undefined,
		}),
	);

/** Every `<img>` in the markup, so a card cannot hide a stand-in. */
const images = (html: string): string[] => html.match(/<img [^>]*>/g) ?? [];

/** React escapes apostrophes in text nodes; the location strings contain some. */
const shown = (html: string): string => html.replaceAll("&#x27;", "'");

describe("discovery media slots resolve to the shelf", () => {
	test("every slot points at a credited WebP that is on disk with those bytes", () => {
		for (const [slot] of Object.entries(discoveryMediaSlots)) {
			const photo = discoveryPhoto(slot as DiscoveryMediaSlot);
			if (!photo) throw new Error(`${slot} carries no photograph`);
			expect(photo.file.startsWith("/hue/media/"), slot).toBe(true);
			expect(statSync(join(hueDir, "..", photo.file)).size, slot).toBe(
				photo.bytes,
			);
			expect(photo.author.trim(), slot).not.toBe("");
			expect(photo.license.trim(), slot).not.toBe("");
			expect(
				photo.page.startsWith("https://commons.wikimedia.org/"),
				slot,
			).toBe(true);
		}
	});

	test("an unknown slot renders nothing at all, never a placeholder image", () => {
		const html = wrap(
			"vi",
			createElement(DiscoveryPhoto, {
				slot: "no-such-slot" as DiscoveryMediaSlot,
			}),
		);
		expect(html).toBe("");
	});

	test("every rendered photograph is lazy, async and carries its intrinsic size", () => {
		const html = renderFood("vi") + renderCraft("vi") + renderRiver("vi");
		const tags = images(html);
		expect(tags.length).toBeGreaterThanOrEqual(
			mediaOfGroup("food").length + mediaOfGroup("craft").length + 1,
		);
		for (const tag of tags) {
			expect(tag).toContain('loading="lazy"');
			expect(tag).toContain('decoding="async"');
			expect(tag).toMatch(/width="\d+"/);
			expect(tag).toMatch(/height="\d+"/);
			expect(tag).toContain('src="/hue/media/');
		}
	});
});

describe("food survey (§1.2): five dishes as labelled illustrations", () => {
	test("every dish carries its photograph, name, shooting place and the label", () => {
		for (const locale of ["vi", "en"] as const) {
			const html = shown(renderFood(locale));
			for (const photo of mediaOfGroup("food")) {
				const entry = dish(photo.anchorId ?? "");
				if (!entry) throw new Error(`${photo.file} has no dish`);
				expect(html, photo.file).toContain(`src="${photo.file}"`);
				expect(html, photo.file).toContain(entry[locale]);
				expect(html, photo.file).toContain(photo.location[locale]);
				expect(html, photo.file).toContain(illustrationLabel[locale]);
			}
		}
	});

	test("the two photographs shot outside Huế say so in the card", () => {
		const html = renderFood("vi");
		expect(html).toContain("Quảng Trị, không phải Huế");
		expect(html).toContain("Brighton, Anh, không phải Huế");
	});

	test("no dish photograph carries a venue map button", () => {
		const html = renderFood("vi");
		const figure = html.slice(
			html.indexOf('class="hue-food-media"'),
			html.indexOf("</section>", html.indexOf('class="hue-food-media"')),
		);
		expect(figure).not.toContain("hue-media-anchor");
	});
});

describe("craft atlas (§1.2): four credited craft photographs in cards", () => {
	test("each craft photograph renders as a card with name, place and credit", () => {
		const html = shown(renderCraft("vi"));
		for (const photo of mediaOfGroup("craft")) {
			expect(html, photo.file).toContain(`src="${photo.file}"`);
			expect(html, photo.file).toContain(photo.location.vi);
			expect(html, photo.file).toContain(photo.author);
			expect(html, photo.file).toContain(photo.license);
		}
		expect(html.match(/hue-craft-photo-card/g)?.length).toBe(
			mediaOfGroup("craft").length,
		);
	});

	test("the conical-hat card is the plain nón lá, never the poem hat", () => {
		const html = renderCraft("en");
		expect(html).toContain("not a nón bài thơ");
		expect(html).toContain("Plain nón lá");
	});

	test("only the card with a published anchor gets a map action", () => {
		const html = renderCraft("vi");
		const action = html.match(/class="hue-media-anchor"[^>]*>[^<]*/g) ?? [];
		expect(action.length).toBe(1);
		expect(html).toContain("Làng cổ Phước Tích");
	});
});

describe("river study (§4.1): the bridge by day", () => {
	test("the header uses the day frame from the shelf, not the night sight", () => {
		const html = renderRiver("vi");
		const photo = discoveryPhoto("river-bank");
		if (!photo) throw new Error("river-bank has no photograph");
		expect(photo.file).toBe("/hue/media/cau-truong-tien-ngay.webp");
		expect(html).toContain(`src="${photo.file}"`);
		expect(html).not.toContain('src="/hue/sights/truong-tien.webp"');
	});

	test("the bridge keeps a map action because its sight is in the POI layer", () => {
		const html = renderRiver("vi");
		expect(html).toContain('class="hue-media-anchor"');
		expect(html).toContain("Xem trên bản đồ");
	});

	test("the two-bank chart and the tables stay", () => {
		const html = renderRiver("vi");
		expect(html).toContain("hue-chart-river");
		expect(html).toContain("hue-river-table");
		expect(html).toContain("Kinh tế hai bờ sông Hương");
	});
});

describe("heritage calendar: the 2007 festival archive frame", () => {
	test("the frame states its year and stays an archive, not a programme", () => {
		const html = renderHeritage("vi");
		const photo = mediaOfGroup("festival")[0];
		expect(html).toContain(`src="${photo.file}"`);
		expect(mediaYear(photo)).toBe("2007");
		expect(html).toContain("2007");
		expect(shown(html)).toContain(photo.location.vi);
		expect(html).toContain(photo.author);
	});

	test("no map button is invented for a frame with no anchor", () => {
		const html = renderHeritage("vi");
		const start = html.indexOf("hue-heritage-archive");
		expect(start).toBeGreaterThan(-1);
		const block = html.slice(start, html.indexOf("</figure>", start));
		expect(block).not.toContain("hue-media-anchor");
	});

	test("the festival form and the ended-events fold stay", () => {
		const html = renderHeritage("vi");
		expect(html).toContain("hue-heritage-dates");
		expect(html).toContain("hue-heritage-list");
	});
});

describe("passport: the photograph of a stop in the suggested itinerary", () => {
	test("Phước Tích is shown, credited, and locates the real village", () => {
		const html = renderPassport("vi");
		for (const photo of mediaOfGroup("craft")) {
			if (photo.anchorId !== "phuoc-tich") continue;
			expect(html).toContain(`src="${photo.file}"`);
			expect(html).toContain(photo.author);
			expect(html).toContain("Làng cổ Phước Tích");
		}
		expect(html).toContain('class="hue-media-anchor"');
	});

	test("the saved list, the rain mode and the feedback form are untouched", () => {
		const html = renderPassport("vi");
		expect(html).toContain("Hành trình đã lưu");
		expect(html).toContain("Chế độ ngày mưa");
		expect(html).toContain("Phản hồi tự nguyện");
	});
});
