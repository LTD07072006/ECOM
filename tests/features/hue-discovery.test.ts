/**
 * Huế discovery surfaces (§1.1, §3.3–4).
 *
 * The sights card reads photo → name → actions → one credit line, with the
 * provenance, facts and method kept in one disclosure instead of a paragraph
 * above the photograph. The discovery tabs keep their six panels mounted so a
 * tab switch never flashes an empty frame, and the survey frames that have no
 * sourced front move into one folded fieldwork contribution block.
 *
 * Photographs are the ones that already ship, credited from `sights-data`. A
 * slot with no real photograph renders nothing: this file never invents media.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CraftAtlas } from "../../src/features/hue/CraftAtlas";
import { FoodSurvey } from "../../src/features/hue/FoodSurvey";
import { FieldPanel } from "../../src/features/hue/FieldPanel";
import {
	DiscoveryPhoto,
	discoveryMediaSlots,
	discoveryPhoto,
} from "../../src/features/hue/discovery-media";
import type { Data, Selection } from "../../src/features/hue/model";
import { RiverStudy } from "../../src/features/hue/RiverStudy";
import { Sights } from "../../src/features/hue/Sights";
import {
	kindLabels,
	sightById,
	sightSelection,
	sights,
} from "../../src/features/hue/sights-data";
import type { useFieldwork } from "../../src/features/hue/useFieldwork";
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

const renderSights = (
	locale: Locale,
	onDirections?: (selection: Selection) => void,
): string =>
	wrap(
		locale,
		createElement(Sights, {
			data,
			selection: null,
			onSelect: () => undefined,
			onShow: () => undefined,
			onSave: () => undefined,
			onDirections,
		}),
	);

/** The rendered `<article>` slice for one sight, so per-card order is testable. */
function cardOf(html: string, id: string): string {
	const start = html.indexOf(`data-sight="${id}"`);
	if (start < 0) throw new Error(`no card for ${id}`);
	const end = html.indexOf("</article>", start) + "</article>".length;
	return html.slice(start, end);
}

describe("sights card hierarchy (§1.1)", () => {
	test("photo, badge, name, actions and the credit line come in that order", () => {
		const html = renderSights("vi");
		for (const sight of sights) {
			const card = cardOf(html, sight.id);
			const photo = card.indexOf("<img ");
			const badge = card.indexOf('class="hue-media-badge"');
			const name = card.indexOf("</figure>");
			const actions = card.indexOf('class="hue-sight-actions"');
			const credit = card.indexOf('class="hue-sight-credit"');
			expect(photo, sight.id).toBeGreaterThan(-1);
			expect(badge, sight.id).toBeGreaterThan(-1);
			expect(badge, sight.id).toBeLessThan(photo);
			expect(name, sight.id).toBeGreaterThan(photo);
			expect(actions, sight.id).toBeGreaterThan(name);
			expect(credit, sight.id).toBeGreaterThan(actions);
			// The credit is the last thing in the card, below the actions.
			expect(card.indexOf("</article>"), sight.id).toBeGreaterThan(credit);
		}
	});

	test("the badge names the sight kind and the sub-line names ward and kind", () => {
		const html = renderSights("vi");
		for (const sight of sights) {
			const card = cardOf(html, sight.id);
			expect(card, sight.id).toContain(kindLabels[sight.kind].vi);
			expect(card, sight.id).toContain('class="hue-sight-sub"');
		}
	});

	test("the credit line is one short line, never Wikimedia prose in the card", () => {
		const html = renderSights("vi");
		const card = cardOf(html, "ngo-mon");
		const credit = card.slice(
			card.indexOf('class="hue-sight-credit"'),
			card.indexOf("<details"),
		);
		expect(credit).toContain("Ảnh: Chainwit. · CC BY 4.0");
		expect(credit).not.toContain("Wikimedia Commons");
		expect(renderSights("en")).toContain("Photo: Chainwit. · CC BY 4.0");
	});

	test("one ⓘ disclosure keeps the file page, the change and the cited facts", () => {
		for (const locale of ["vi", "en"] as const) {
			const html = renderSights(locale);
			const card = cardOf(html, "ngo-mon");
			const sight = sightById("ngo-mon");
			if (!sight) throw new Error("ngo-mon is missing");
			expect(card).toContain("<details");
			expect(card).toContain("<summary");
			expect(card).toContain("ⓘ");
			expect(card).toContain(sight.photo.page);
			expect(card).toContain(sight.photo.licenseUrl);
			expect(card).toContain(sight.photo.subject[locale]);
			expect(card).toContain(sight.photo.change[locale]);
			for (const fact of sight.facts) {
				expect(card).toContain(locale === "vi" ? fact.vi : fact.en);
			}
		}
	});

	test("every card keeps its own credit, filename and licence reachable", () => {
		const html = renderSights("vi");
		for (const sight of sights) {
			const card = cardOf(html, sight.id);
			expect(card, sight.id).toContain(sight.photo.author);
			expect(card, sight.id).toContain(sight.photo.license);
			expect(card, sight.id).toContain(sight.photo.commons);
			expect(card, sight.id).toContain(sight.photo.licenseUrl);
		}
	});
});

describe("sights route action seam", () => {
	test("without a seam the directions action keeps the external link", () => {
		const html = renderSights("en");
		expect(html).toContain("https://www.google.com/maps/dir/?api=1");
		expect(html).toContain("Directions ↗");
	});

	test("with a seam the directions action is a map button, not an external jump", () => {
		const calls: string[] = [];
		const html = renderSights("en", (selection) => {
			calls.push("called");
			expect(selection).toBeDefined();
		});
		expect(html).toContain("Directions on the map");
		expect(html).not.toContain("google.com/maps/dir");
		expect(calls).toEqual([]);
		expect(renderSights("vi", () => undefined)).toContain(
			"Chỉ đường trên bản đồ",
		);
	});
});

describe("discovery media slots", () => {
	test("a slot with a real photograph points at the credited WebP on disk", () => {
		const photo = discoveryPhoto("river-bank");
		if (!photo) throw new Error("river-bank has no photograph");
		expect(photo.file.startsWith("/hue/")).toBe(true);
		expect(photo.file.endsWith(".webp")).toBe(true);
		expect(photo.author.trim()).not.toBe("");
		expect(photo.license.trim()).not.toBe("");
		expect(photo.page.startsWith("https://commons.wikimedia.org/")).toBe(true);
		const path = join(hueDir, "..", photo.file);
		expect(statSync(path).size).toBe(photo.bytes);
	});

	test("a slot with no real photograph stays empty, never a placeholder image", () => {
		const pending = Object.entries(discoveryMediaSlots).filter(
			([, sight]) => sight === null,
		);
		expect(pending.length).toBeGreaterThan(0);
		for (const [slot] of pending) {
			expect(
				discoveryPhoto(slot as keyof typeof discoveryMediaSlots),
			).toBeNull();
			const html = wrap(
				"vi",
				createElement(DiscoveryPhoto, {
					slot: slot as keyof typeof discoveryMediaSlots,
				}),
			);
			expect(html).toBe("");
		}
	});

	test("an attached slot renders the photograph with author and licence", () => {
		const html = wrap(
			"vi",
			createElement(DiscoveryPhoto, { slot: "river-bank" }),
		);
		const photo = discoveryPhoto("river-bank");
		if (!photo) throw new Error("river-bank has no photograph");
		expect(html).toContain(`src="${photo.file}"`);
		expect(html).toContain('loading="lazy"');
		expect(html).toContain('decoding="async"');
		expect(html).toContain(photo.author);
		expect(html).toContain(photo.license);
	});
});

describe("RiverStudy shows the two-bank chart (§4.1)", () => {
	const render = (locale: Locale, overrides: Partial<Data> = {}): string =>
		wrap(
			locale,
			createElement(RiverStudy, {
				data: { ...data, ...overrides },
				selection: null,
				onSelect: () => undefined,
				onShow: () => undefined,
				onSave: () => undefined,
			}),
		);

	test("the chart mounts under the heading, before the bank table", () => {
		const html = render("vi");
		const heading = html.indexOf("Kinh tế hai bờ sông Hương");
		const chart = html.indexOf("hue-chart-river");
		const table = html.indexOf("hue-river-table");
		expect(heading).toBeGreaterThan(-1);
		expect(chart).toBeGreaterThan(heading);
		expect(table).toBeGreaterThan(chart);
		expect(html).toContain("<svg");
	});

	test("the bridge photograph is credited and the method stays reachable", () => {
		const html = render("vi");
		expect(html).toContain("hue-discovery-photo");
		expect(html).toContain("Cầu Trường Tiền");
		expect(html).toContain("Điểm nằm đúng bán kính vẫn được tính");
		expect(html).toContain("<details");
	});

	test("a missing POI layer keeps the missing-state sentence and no chart claim", () => {
		const missing = render("vi", { pois: undefined });
		expect(missing).toContain("Chưa tải lớp POI");
		expect(missing).toContain("hue-chart-river");
	});
});

describe("discovery tabs keep the six panels mounted", () => {
	const firstStop = sightSelection(sights[0], data);
	if (!firstStop) throw new Error("the first sight has no selection");

	const work = {
		mode: "discover",
		changeMode: () => undefined,
		painted: {},
		placing: false,
		setPlacing: () => undefined,
		gapActive: false,
		sites: {
			pins: [],
			onPins: () => undefined,
			sector: "food",
			onSector: () => undefined,
			radiusKm: 1,
			onRadius: () => undefined,
			gap: false,
			onGap: () => undefined,
			onFit: () => undefined,
		},
		discovery: {
			onShow: () => undefined,
			onSave: () => undefined,
			saved: [firstStop],
			onChange: () => undefined,
			privateSession: false,
		},
	} as unknown as ReturnType<typeof useFieldwork>;

	const html = wrap(
		"vi",
		createElement(FieldPanel, {
			work,
			data,
			selection: null,
			onSelect: () => undefined,
			onMap: () => undefined,
		}),
	);

	test("all six tab buttons stay and five panels wait hidden", () => {
		for (const label of [
			"Di tích và danh thắng",
			"Ẩm thực và giá",
			"Làng nghề và OCOP",
			"Lễ hội và di sản",
			"Hai bờ sông Hương",
			"Hộ chiếu trải nghiệm",
		])
			expect(html).toContain(label);
		expect(html.match(/hidden=""/g)?.length).toBe(5);
	});

	test("the inactive panels are still in the markup, so switching never refetches", () => {
		expect(html).toContain('class="hue-sight"');
		expect(html).toContain("Xem trên bản đồ");
		expect(html).toContain("Cồn Hến");
		expect(html).toContain("Làng cổ Phước Tích");
		expect(html).toContain("Lịch di sản và lễ hội Huế");
		expect(html).toContain("Kinh tế hai bờ sông Hương");
		expect(html).toContain("Hộ chiếu trải nghiệm");
	});

	test("the saved-stop status is stated once, not per tab", () => {
		expect(html.match(/Đã lưu 1 điểm trên thiết bị/g)?.length).toBe(1);
	});
});

describe("empty survey frames fold into fieldwork contribution (§3.4)", () => {
	test("the food survey form sits inside one closed contribution block", () => {
		const html = wrap(
			"vi",
			createElement(FoodSurvey, {
				data,
				selection: null,
				onSelect: () => undefined,
				onShow: () => undefined,
				onSave: () => undefined,
			}),
		);
		const summary = html.indexOf("Đóng góp dữ liệu thực địa (nhập tay)");
		const form = html.indexOf("Phiếu khảo sát");
		expect(summary).toBeGreaterThan(-1);
		expect(form).toBeGreaterThan(summary);
		expect(html).toContain('<details class="hue-contribute">');
		expect(html).not.toContain('<details class="hue-contribute" open');
	});

	test("the craft manual-entry board folds the same way", () => {
		const html = wrap(
			"vi",
			createElement(CraftAtlas, {
				data,
				selection: null,
				onSelect: () => undefined,
				onShow: () => undefined,
				onSave: () => undefined,
			}),
		);
		const summary = html.indexOf("Đóng góp dữ liệu thực địa (nhập tay)");
		const form = html.indexOf('class="hue-craft-note"');
		expect(summary).toBeGreaterThan(-1);
		expect(form).toBeGreaterThan(summary);
		expect(html).not.toContain('<details class="hue-contribute" open');
	});
});
