import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { type ComponentProps, createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { IndustryIllustration } from "../../src/features/hue/IndustryArt";
import type { Data } from "../../src/features/hue/model";
import { PointDetail } from "../../src/features/hue/PointControls";
import {
	industrySector,
	kindLabel,
	type Locale,
	pointProperties,
} from "../../src/features/hue/points";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/** The published file, so the coverage tests fail when a new sector arrives. */
const published = JSON.parse(
	readFileSync(
		new URL("../../public/hue/companies.geojson", import.meta.url),
		"utf8",
	),
) as GeoJSON.FeatureCollection;

const kinds = [
	...new Set(
		published.features.map((feature) => String(feature.properties?.kind)),
	),
].sort();

const overture = published.features.find(
	(feature) => feature.properties?.source === "overture",
) as GeoJSON.Feature;
const osm = published.features.find(
	(feature) => !feature.properties?.source,
) as GeoJSON.Feature;

const poi: GeoJSON.Feature = {
	type: "Feature",
	geometry: { type: "Point", coordinates: [107.58, 16.46] },
	properties: {
		id: "node/1",
		name: "Cà phê Một",
		kind: "cafe",
		ward: "19753",
		address: null,
		openingHours: null,
		representative: false,
		verification: "unverified",
		sample: true,
		establishment: true,
	},
};

const data: Data = { companies: published };

const render = (locale: Locale, node: ReactElement): string =>
	renderToStaticMarkup(
		createElement(
			LocaleProvider,
			{ locale } as ComponentProps<typeof LocaleProvider>,
			node,
		),
	);

const detail = (
	locale: Locale,
	feature: GeoJSON.Feature,
	dataset: "companies" | "pois" = "companies",
): string =>
	render(
		locale,
		createElement(PointDetail, { selection: { dataset, feature }, data }),
	);

describe("published business kinds", () => {
	test("carry a distinct bilingual label for every source kind", () => {
		expect(kinds).toHaveLength(29);
		for (const kind of kinds) {
			const vi = kindLabel(kind, "vi");
			const en = kindLabel(kind, "en");
			expect(vi).not.toBe(kind);
			expect(en).not.toBe(kind);
			expect(vi).not.toBe(en);
			expect(vi.length).toBeGreaterThan(2);
			expect(en.length).toBeGreaterThan(2);
			// The English labels stay free of Vietnamese-only letters.
			expect(en).not.toMatch(/[àáảãạăâđêôơư]/i);
		}
	});

	test("illustrate every sector with distinct art labelled as an illustration", () => {
		const sectors = new Set(kinds.map((kind) => industrySector(kind)));
		expect(sectors.size).toBeGreaterThanOrEqual(12);
		expect(sectors.has("general")).toBe(false);
		const art = new Map<string, string>();
		for (const kind of kinds) {
			const sector = industrySector(kind);
			const vi = render(
				"vi",
				createElement(IndustryIllustration, { kind, locale: "vi" }),
			);
			const en = render(
				"en",
				createElement(IndustryIllustration, { kind, locale: "en" }),
			);
			expect(vi).toContain(`data-sector="${sector}"`);
			expect(vi).toContain('aria-hidden="true"');
			expect(vi).toContain("Minh họa nhóm ngành");
			expect(vi).toContain("không phải mặt bằng thực tế");
			expect(en).toContain("Sector illustration");
			expect(en).toContain("not the actual premises");
			const previous = art.get(sector);
			if (previous) expect(vi).toBe(previous);
			else art.set(sector, vi);
		}
		// One drawing per sector, never two sectors sharing the same markup.
		expect(new Set(art.values()).size).toBe(sectors.size);
	});

	test("falls back to a neutral drawing for an unknown kind", () => {
		const html = render(
			"vi",
			createElement(IndustryIllustration, {
				kind: "kind_from_the_future",
				locale: "vi",
			}),
		);
		expect(html).toContain('data-sector="general"');
		expect(html).toContain("không phải mặt bằng thực tế");
	});
});

describe("business detail", () => {
	test("shows an Overture site with its source, date, GERS id and confidence, never an OSM link", () => {
		const props = pointProperties(overture);
		expect(props.source).toBe("overture");
		expect(props.sourceDate).toBe("2026-11-18");
		expect(props.confidence).not.toBeNull();
		const html = detail("vi", overture);
		expect(html).toContain("Overture Maps Places");
		expect(html).toContain("docs.overturemaps.org/guides/places");
		expect(html).toContain("18/11/2026");
		expect(html).toContain("CDLA-Permissive-2.0");
		expect(html).toContain("/hue/CDLA-Permissive-2.0.txt");
		expect(html).toContain(String(overture.properties?.id));
		expect(html).toContain("Mã GERS (Overture)");
		expect(html).toContain("Cơ sở Overture");
		expect(html).toContain("Độ tin cậy của nguồn");
		expect(html).toContain(
			new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 4 }).format(
				props.confidence as number,
			),
		);
		expect(html).toContain("không phải hồ sơ đăng ký kinh doanh");
		expect(html).toContain("không phải mặt bằng thực tế");
		expect(html).not.toContain("openstreetmap.org");
	});

	test("keeps the OSM id links and snapshot date on an OSM company", () => {
		const html = detail("vi", osm);
		expect(html).toContain("openstreetmap.org/node/");
		expect(html).toContain("03/12/2026");
		expect(html).toContain("OpenStreetMap");
		expect(html).toContain("Minh họa nhóm ngành");
		expect(html).toContain("Điểm công ty OSM");
		expect(html).not.toContain("Overture Maps Places");
		expect(html).not.toContain("Mã GERS");
	});

	test("preserves the OSM source and date on a service point", () => {
		const html = detail("vi", poi, "pois");
		expect(html).toContain("OpenStreetMap");
		expect(html).toContain("03/12/2026");
		expect(html).toContain("openstreetmap.org/node/1");
		// A service point now carries the labelled sector sketch too (HUE §1.2):
		// the card header is media for every point, never a photograph borrowed
		// from somewhere else.
		expect(html).toContain("Minh họa nhóm ngành");
		expect(html).not.toContain("hue-sight-photo");
	});

	test("switches the Overture detail to English", () => {
		const html = detail("en", overture);
		expect(html).toContain("Overture Maps Places");
		expect(html).toContain("GERS ID (Overture)");
		expect(html).toContain("Source confidence");
		expect(html).toContain("not the actual premises");
		expect(html).toContain("not a business-registry record");
	});
});
