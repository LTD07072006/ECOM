/**
 * Huế destination sights.
 *
 * The gallery ships photographs with the repository, so this suite checks the
 * shipped bytes, the credit line, the licence, and every coordinate the cards
 * claim to use. Ward labels and POI anchors are read from the published layers
 * rather than duplicated in the fixture.
 */

import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	allSightSelections,
	directionsUrl,
	isSightSelected,
	poiAnchoredSights,
	sightById,
	sightFeature,
	sightSelection,
	sightWardName,
	sights,
} from "../../src/features/hue/sights-data";
import { resolveStops, stopIds } from "../../src/features/hue/fieldwork";
import { Sights, SightPhoto } from "../../src/features/hue/Sights";
import type { Data, Selection } from "../../src/features/hue/model";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const hueDir = join(import.meta.dir, "../../public/hue");
const sightsDir = join(hueDir, "sights");
const load = (name: string): GeoJSON.FeatureCollection =>
	JSON.parse(readFileSync(join(hueDir, name), "utf8"));

const pois = load("pois.geojson");
const wards = load("wards.geojson");
const data: Data = { pois, wards };

const LICENCES = new Set([
	"CC BY 4.0",
	"CC BY 2.0",
	"CC BY-SA 4.0",
	"CC BY-SA 3.0",
	"Public domain (PD-self)",
]);

const poiById = new Map(
	pois.features.map((feature) => [String(feature.properties?.id), feature]),
);

function insideRing(x: number, y: number, ring: number[][]): boolean {
	let hit = false;
	for (let i = 0, n = ring.length; i < n; i += 1) {
		const [x1, y1] = ring[i];
		const [x2, y2] = ring[(i + 1) % n];
		if (y1 > y !== y2 > y) {
			const at = ((x2 - x1) * (y - y1)) / (y2 - y1) + x1;
			if (x < at) hit = !hit;
		}
	}
	return hit;
}

/** Same rule as the published layer: outer ring, minus holes, no snapping. */
function wardAt(lon: number, lat: number): string | null {
	for (const feature of wards.features) {
		const geometry = feature.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon;
		const polygons =
			geometry.type === "Polygon"
				? [geometry.coordinates]
				: geometry.coordinates;
		for (const polygon of polygons) {
			const [outer, ...holes] = polygon;
			if (!insideRing(lon, lat, outer)) continue;
			if (holes.some((hole) => insideRing(lon, lat, hole))) continue;
			return String(feature.properties?.code ?? feature.properties?.id);
		}
	}
	return null;
}

/** 24-bit little-endian canvas size from the WebP header, no decoder needed. */
function webpSize(bytes: Buffer): { width: number; height: number } {
	if (bytes.toString("ascii", 0, 4) !== "RIFF") throw new Error("not a RIFF");
	if (bytes.toString("ascii", 8, 12) !== "WEBP") throw new Error("not WebP");
	const chunk = bytes.toString("ascii", 12, 16);
	if (chunk === "VP8 ") {
		return {
			width: bytes.readUInt16LE(26) & 0x3fff,
			height: bytes.readUInt16LE(28) & 0x3fff,
		};
	}
	if (chunk === "VP8L") {
		const bits = bytes.readUInt32LE(21);
		return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
	}
	if (chunk === "VP8X") {
		return {
			width: bytes.readUIntLE(24, 3) + 1,
			height: bytes.readUIntLE(27, 3) + 1,
		};
	}
	throw new Error(`unhandled WebP chunk ${chunk}`);
}

describe("hue sights · coverage and anchors", () => {
	test("every record is unique and at least eight float on the published POI layer", () => {
		const ids = sights.map((sight) => sight.id);
		expect(new Set(ids).size).toBe(sights.length);
		expect(sights.length).toBeGreaterThanOrEqual(8);
		expect(ids).toContain("ky-dai");
		expect(poiAnchoredSights.length).toBeGreaterThanOrEqual(8);
		expect(poiAnchoredSights.length).toBe(
			sights.filter((sight) => sight.anchor.inPois).length,
		);
	});

	test("a POI anchor resolves to that exact point in pois.geojson", () => {
		for (const sight of poiAnchoredSights) {
			const feature = poiById.get(sight.anchor.osm);
			expect(feature, `${sight.id} anchor ${sight.anchor.osm}`).toBeDefined();
			if (!feature) throw new Error(`${sight.id} has no ${sight.anchor.osm}`);
			const [lon, lat] = (feature.geometry as GeoJSON.Point).coordinates;
			expect(lon).toBeCloseTo(sight.lon, 7);
			expect(lat).toBeCloseTo(sight.lat, 7);
		}
	});

	test("a sight the POI layer lacks is marked as such, not hidden", () => {
		for (const sight of sights.filter((entry) => !entry.anchor.inPois)) {
			expect(sight.anchor.osm).toMatch(/^(node|way|relation)\/\d+$/);
			expect(poiById.has(sight.anchor.osm)).toBe(false);
			expect(sight.facts.some((fact) => /POI/.test(fact.vi))).toBe(true);
		}
	});

	test("each ward code is the polygon that contains the point", () => {
		for (const sight of sights) {
			expect(wardAt(sight.lon, sight.lat), sight.id).toBe(sight.ward);
			expect(sightWardName(sight, data)).not.toBe(sight.ward);
		}
	});

	test("names and facts are bilingual and cite a source that exists", () => {
		for (const sight of sights) {
			expect(sight.name.vi.trim()).not.toBe("");
			expect(sight.name.en.trim()).not.toBe("");
			expect(sight.facts.length).toBeGreaterThanOrEqual(2);
			for (const fact of sight.facts) {
				expect(fact.vi.trim()).not.toBe("");
				expect(fact.en.trim()).not.toBe("");
				expect(fact.source).toBeGreaterThanOrEqual(0);
				expect(fact.source).toBeLessThan(sight.sources.length);
			}
			for (const source of sight.sources) {
				expect(source.url.startsWith("https://")).toBe(true);
				expect(source.label.vi).not.toBe("");
				expect(source.label.en).not.toBe("");
			}
		}
	});
});

describe("hue sights · photographs on disk", () => {
	test("every credited file is the WebP that ships, at the recorded size", () => {
		for (const sight of sights) {
			const photo = sight.photo;
			expect(photo.file).toStartWith("/hue/sights/");
			expect(photo.file.endsWith(".webp")).toBe(true);
			const path = join(hueDir, "..", photo.file);
			const bytes = readFileSync(path);
			expect(bytes.length).toBe(photo.bytes);
			expect(createHash("sha256").update(bytes).digest("hex")).toBe(
				photo.sha256,
			);
			expect(webpSize(bytes)).toEqual({
				width: photo.width,
				height: photo.height,
			});
			expect(bytes.length).toBeLessThan(200_000);
		}
	});

	test("the public photo folder contains matching credits and only licensed files", () => {
		const credits = JSON.parse(
			readFileSync(join(sightsDir, "credits.json"), "utf8"),
		);
		expect(credits).toEqual(sights.map(({ photo }) => photo));
		const names = readdirSync(sightsDir).filter(
			(name) => name !== "credits.json",
		);
		expect(names.filter((name) => !name.endsWith(".webp"))).toEqual([]);
		expect(names.sort()).toEqual(
			sights
				.map((sight) => sight.photo.file.replace("/hue/sights/", ""))
				.sort(),
		);
		expect(names.some((name) => /^14|DO-NOT-PUBLISH/.test(name))).toBe(false);
		const total = names.reduce(
			(sum, name) => sum + statSync(join(sightsDir, name)).size,
			0,
		);
		expect(total).toBeLessThan(2_000_000);
	});

	test("licence, author, file page and the change are stated per file", () => {
		for (const sight of sights) {
			const photo = sight.photo;
			expect(LICENCES.has(photo.license), photo.license).toBe(true);
			expect(photo.licenseUrl.startsWith("https://")).toBe(true);
			expect(photo.author.trim()).not.toBe("");
			expect(photo.commons.startsWith("File:")).toBe(true);
			expect(
				photo.page.startsWith("https://commons.wikimedia.org/wiki/File:"),
			).toBe(true);
			expect(photo.page).toContain(
				photo.commons.slice("File:".length).replaceAll(" ", "_"),
			);
			for (const locale of ["vi", "en"] as const) {
				expect(photo.subject[locale].trim()).not.toBe("");
				expect(photo.change[locale].trim()).not.toBe("");
			}
			// CC BY-SA and CC BY require the change to be stated, not implied.
			expect(photo.change.vi).toContain("WebP");
		}
	});
});

describe("hue sights · map focus helpers", () => {
	test("a POI-anchored sight reuses the published feature, never a copy", () => {
		for (const sight of poiAnchoredSights) {
			expect(sightFeature(sight, data)).toBe(
				poiById.get(sight.anchor.osm) ?? null,
			);
			expect(sightSelection(sight, data)?.dataset).toBe("pois");
		}
	});

	test("a sight without a POI gets a label point at its own coordinates", () => {
		const sight = sightById("ky-dai");
		if (!sight) throw new Error("ky-dai is missing");
		const feature = sightFeature(sight, data);
		expect(feature?.geometry).toEqual({
			type: "Point",
			coordinates: [sight.lon, sight.lat],
		});
		expect(feature?.properties?.id).toBe(sight.id);
		expect(feature?.properties?.sourceIds).toEqual([sight.anchor.osm]);
		expect(isSightSelected(sight, sightSelection(sight, data))).toBe(true);
	});

	test("onShow receives one selection per sight, and only POIs for POI ids", () => {
		const targets = allSightSelections(data);
		expect(targets.length).toBe(sights.length);
		expect(resolveStops(stopIds(targets), data)).toEqual(targets);
		expect(targets.every((target) => target.dataset === "pois")).toBe(true);
		expect(isSightSelected(poiAnchoredSights[0], targets[0])).toBe(true);
		expect(isSightSelected(poiAnchoredSights[0], null)).toBe(false);
	});

	test("directions carry only the sight's own numbers", () => {
		for (const sight of sights) {
			const url = directionsUrl(sight);
			expect(url.startsWith("https://www.google.com/maps/dir/?api=1")).toBe(
				true,
			);
			expect(url).toContain(sight.lat.toFixed(6));
			expect(decodeURIComponent(url)).toContain(sight.lon.toFixed(6));
			expect(
				url.slice("https://www.google.com/maps/dir/?api=1".length),
			).toMatch(/^&destination=-?\d+\.\d+%2C-?\d+\.\d+$/);
		}
	});
});

/* ------------------------------------------------------------------- render */

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

function render(locale: Locale, selection: Selection | null = null): string {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale },
			createElement(Sights, {
				data,
				selection,
				onSelect: () => undefined,
				onShow: () => undefined,
				onSave: () => undefined,
			}),
		),
	);
}

describe("hue sights · rendered gallery", () => {
	test("both locales name every sight and credit every photograph", () => {
		for (const locale of ["vi", "en"] as const) {
			const html = render(locale);
			for (const sight of sights) {
				expect(html).toContain(sight.name[locale]);
				expect(html).toContain(sight.photo.author);
				expect(html).toContain(sight.photo.license);
				expect(html).toContain(sight.photo.commons);
			}
			expect(html).toContain(sights[0].photo.change[locale]);
		}
		const vi = render("vi");
		expect(vi).toContain("Điểm tham quan nổi bật");
		expect(vi).toContain("Chỉ đường");
		expect(vi).toContain("không xác nhận giờ mở cửa");
		const en = render("en");
		expect(en).toContain("Landmark sights");
		expect(en).toContain("Directions");
		expect(en).toContain("never opening hours");
	});

	test("images are local, sized and described; links open safely", () => {
		const html = render("vi");
		const images = html.match(/<img [^>]+>/g) ?? [];
		expect(images.length).toBe(sights.length);
		for (const image of images) {
			expect(image).toContain('src="/hue/sights/');
			expect(image).toContain('alt="');
			expect(image).toContain('width="');
			expect(image).toContain('height="');
			expect(image).toContain('loading="lazy"');
			expect(image).toContain('decoding="async"');
		}
		const external = html.match(/<a [^>]*https:\/\/[^>]*>/g) ?? [];
		expect(external.length).toBeGreaterThan(sights.length);
		for (const anchor of external) {
			expect(anchor).toContain('target="_blank"');
			expect(anchor).toContain('rel="noopener noreferrer"');
		}
		expect(html).not.toContain("http://");
	});

	test("the selected sight is marked and its map button is pressed", () => {
		const target = sightSelection(poiAnchoredSights[0], data);
		const html = render("en", target);
		expect(html).toContain(
			`data-selected="true" aria-labelledby="hue-sight-${poiAnchoredSights[0].id}"`,
		);
		expect(html).toContain('aria-pressed="true"');
		expect(render("en", null)).toContain('data-selected="false"');
	});
});

describe("hue sights · SightPhoto", () => {
	const renderPhoto = (id: string): string =>
		renderToStaticMarkup(
			createElement(
				Provider,
				{ locale: "vi" },
				createElement(SightPhoto, { id }),
			),
		);

	test("an unknown id renders nothing", () => {
		expect(renderPhoto("khong-co-diem-nay")).toBe("");
	});

	test("a known id renders the photograph with its credit", () => {
		const html = renderPhoto("lang-khai-dinh");
		expect(html).toContain('class="hue-sight-photo"');
		expect(html).toContain('src="/hue/sights/lang-khai-dinh.webp"');
		expect(html).toContain("NKSTTSSHNVN");
		expect(html).toContain("CC BY-SA 4.0");
		expect(html).toContain("https://commons.wikimedia.org/wiki/File:");
	});
});
