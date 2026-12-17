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
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { resolveStops, stopIds } from "../../src/features/hue/fieldwork";
import { featuredLandmarkIds } from "../../src/features/hue/map-icons";
import { mediaPhoto } from "../../src/features/hue/media";
import type { Data, Selection } from "../../src/features/hue/model";
import { SightPhoto, Sights } from "../../src/features/hue/Sights";
import {
	allSightSelections,
	directionsUrl,
	extraSights,
	isSightSelected,
	poiAnchoredSights,
	sightById,
	sightFeature,
	sightSelection,
	sights,
	sightWardName,
} from "../../src/features/hue/sights-data";
import { heritageFacets } from "../../src/features/hue/studies/heritage-study";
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
	"CC BY 3.0",
	"CC BY 2.0",
	"CC BY-SA 4.0",
	"CC BY-SA 3.0",
	"CC0",
	"Public domain (PD-self)",
]);

const poiById = new Map(
	pois.features.map((feature) => [String(feature.properties?.id), feature]),
);

/**
 * The two shelves a card can read: the destination shelf and the bonus shelf.
 * Their record ids are the shelf keys, so one helper names both.
 */
const onShelf = (prefix: string) =>
	sights.filter((sight) => sight.photo.file.startsWith(prefix));

/**
 * Commons publishes the CC0 deed as an `http` URL and the shelf record keeps
 * what the file page states. Every other licence URL must be secure.
 */
const CC0_DEED = "http://creativecommons.org/publicdomain/zero/1.0/deed.en";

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
			expect(photo.file).toMatch(/^\/hue\/(sights|media)\/[a-z0-9-]+\.webp$/);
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

	test("the destination shelf holds exactly the cards that read it", () => {
		const credits = JSON.parse(
			readFileSync(join(sightsDir, "credits.json"), "utf8"),
		);
		expect(credits).toEqual(onShelf("/hue/sights/").map(({ photo }) => photo));
		const names = readdirSync(sightsDir).filter(
			(name) => name !== "credits.json",
		);
		expect(names.filter((name) => !name.endsWith(".webp"))).toEqual([]);
		expect(names.sort()).toEqual(
			onShelf("/hue/sights/")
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

	test("the five bonus landmarks read the media shelf rows they ship with", () => {
		const credits = JSON.parse(
			readFileSync(join(hueDir, "media", "credits.json"), "utf8"),
		) as Record<string, unknown>[];
		const cards = onShelf("/hue/media/");
		expect(cards.length).toBe(5);
		const landmarkRows = credits.filter((row) => row.group === "landmark");
		expect(landmarkRows.map((row) => row.file)).toEqual(
			cards.map((sight) => sight.photo.file),
		);
		// The five rows are the same records the cards read, field for field.
		for (const [index, sight] of cards.entries())
			expect(sight.photo as unknown as Record<string, unknown>).toEqual(
				landmarkRows[index],
			);
		// The card id is the shelf key, so a card can never point at another file.
		for (const sight of cards)
			expect(sight.id).toBe(
				sight.photo.file.replace("/hue/media/", "").replace(".webp", ""),
			);
	});

	test("licence, author, file page and the change are stated per file", () => {
		for (const sight of sights) {
			const photo = sight.photo;
			expect(LICENCES.has(photo.license), photo.license).toBe(true);
			expect(
				photo.licenseUrl.startsWith("https://") ||
					photo.licenseUrl === CC0_DEED,
				photo.licenseUrl,
			).toBe(true);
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
		for (const [index, image] of images.entries()) {
			expect(image).toMatch(/src="\/hue\/(sights|media)\//);
			expect(image).toContain('alt="');
			expect(image).toContain('width="');
			expect(image).toContain('height="');
			// FIX-06: the first screenful is fetched at once so a card never
			// flashes an empty frame; the rest still defer until scrolled to.
			expect(image).toContain(index < 8 ? 'loading="eager"' : 'loading="lazy"');
			expect(image).toContain('decoding="async"');
		}
		expect(
			images.slice(0, 8).every((image) => image.includes('loading="eager"')),
		).toBe(true);
		expect(
			images.slice(8).every((image) => image.includes('loading="lazy"')),
		).toBe(true);
		const external = html.match(/<a [^>]*https:\/\/[^>]*>/g) ?? [];
		expect(external.length).toBeGreaterThan(sights.length);
		for (const anchor of external) {
			expect(anchor).toContain('target="_blank"');
			expect(anchor).toContain('rel="noopener noreferrer"');
		}
		// The one insecure link is the CC0 deed Commons publishes as http.
		expect(html.replaceAll(CC0_DEED, "")).not.toContain("http://");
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

	test("the deep link's POI id renders the bonus shelf photo and the Vietnamese name", () => {
		const html = renderPhoto("node/5614454822");
		expect(html).toContain('src="/hue/media/huyen-khong-son-thuong.webp"');
		expect(html).toContain("Chùa Huyền Không Sơn Thượng");
		expect(html).toContain("Lê Thy");
		expect(html).toContain("CC BY 3.0");
	});
});

describe("hue sights · five bonus landmarks", () => {
	test("the deep link's anchor resolves to the Vietnamese pagoda, not a look-alike", () => {
		const sight = sightById("node/5614454822");
		if (!sight) throw new Error("node/5614454822 resolves to no sight");
		expect(sight.id).toBe("huyen-khong-son-thuong");
		expect(sight.name.vi).toBe("Chùa Huyền Không Sơn Thượng");
		expect(sight.anchor.inPois).toBe(true);
		expect(sight.lon).toBeCloseTo(107.4938092, 7);
		expect(sight.lat).toBeCloseTo(16.4508253, 7);
		// The in-town Sơn Hạ pagoda and the Theravada twin are other objects.
		expect(sightById("way/632173201")).toBeNull();
		expect(sightById("node/5621121121")).toBeNull();
	});

	test("the source's romanised name and the look-alikes stay in the facts", () => {
		const sight = sightById("huyen-khong-son-thuong");
		if (!sight) throw new Error("huyen-khong-son-thuong is missing");
		const facts = sight.facts.map((fact) => fact.vi).join(" ");
		expect(facts).toContain("Huyen Khong Son Thuong Pagoda");
		expect(facts).toContain("Chùa Huyền Không Sơn Hạ");
		expect(facts).toContain("node/5621121121");
	});

	test("Ga Huế and Đồi Vọng Cảnh stay discovery-only label points", () => {
		for (const id of ["ga-hue", "doi-vong-canh"]) {
			const sight = sightById(id);
			if (!sight) throw new Error(`${id} is missing`);
			expect(sight.anchor.inPois).toBe(false);
			const feature = sightFeature(sight, data);
			expect(feature?.properties?.discoveryOnly).toBe(true);
			expect(feature?.properties?.id).toBe(id);
			expect(feature?.geometry).toEqual({
				type: "Point",
				coordinates: [sight.lon, sight.lat],
			});
			// A label point never becomes a scoring input.
			expect(poiAnchoredSights.some((entry) => entry.id === id)).toBe(false);
		}
	});

	test("the 1992 Đồi Vọng Cảnh file ships at its source's 500 px", () => {
		const row = mediaPhoto("doi-vong-canh");
		if (!row) throw new Error("doi-vong-canh is not on the media shelf");
		expect(row.capturedAt).toBe("1992-07-23");
		expect(row.width).toBe(500);
		expect(row.width).toBe(row.sourceWidth);
		expect(row.license).toBe("CC0");
		expect(sightById("doi-vong-canh")?.photo.file).toBe(row.file);
	});
});

/*
 * Four more Huế sites, added as discovery cards: the two Nguyễn tombs, the
 * Nguyễn prince's palace and the Hòn Chén temple. Each one is anchored to an OSM
 * object that the published POI snapshot does not hold, so nothing here moves a
 * POI total or the heritage facet that counts the POI layer.
 */
describe("hue sights · four more Huế sites", () => {
	const added = {
		"lang-minh-mang": {
			osm: "relation/18005955",
			kind: "tomb",
			author: "Chainwit.",
			license: "CC BY 4.0",
			commons: "File:Lăng Minh Mạng - Minh Lâu (2024) - img 02.jpg",
		},
		"cung-an-dinh": {
			osm: "way/1172897446",
			kind: "palace",
			author: "Chainwit.",
			license: "CC BY 4.0",
			commons:
				"File:An Dinh Palace - Cung An Định (2024) - front facade - img 04.jpg",
		},
		"dien-hon-chen": {
			osm: "way/1075014568",
			kind: "pagoda",
			author: "Lưu Ly",
			license: "Public domain (PD-self)",
			commons: "File:Điện Hòn Chén1.jpg",
		},
		"lang-dong-khanh": {
			osm: "relation/17953191",
			kind: "tomb",
			author: "Chainwit.",
			license: "CC BY 4.0",
			commons:
				"File:Mausoleum of Emperor Dong Khanh (Hue) - Lăng Đồng Khánh (2024 July) - img 06.jpg",
		},
	} as const;

	test("each added site keeps its own OSM object, outside the POI layer", () => {
		for (const [id, expected] of Object.entries(added)) {
			const sight = sightById(id);
			if (!sight) throw new Error(`${id} is missing`);
			expect(sight.anchor.osm).toBe(expected.osm);
			expect(sight.anchor.inPois).toBe(false);
			expect(poiById.has(expected.osm)).toBe(false);
			expect(sight.kind).toBe(expected.kind as typeof sight.kind);
			expect(sight.photo.file).toBe(`/hue/sights/${id}.webp`);
		}
	});

	test("the credit records the author, licence and Commons file page", () => {
		for (const [id, expected] of Object.entries(added)) {
			const photo = sightById(id)?.photo;
			if (!photo) throw new Error(`${id} has no photograph`);
			expect(photo.author).toBe(expected.author);
			expect(photo.license).toBe(expected.license);
			expect(photo.commons).toBe(expected.commons);
			expect(photo.page).toBe(
				`https://commons.wikimedia.org/wiki/${expected.commons.replaceAll(" ", "_")}`,
			);
			// The card is drawn at 640 px wide, so no file is bigger than that.
			expect(photo.width).toBe(640);
			expect(photo.height).toBeGreaterThan(0);
			expect(photo.bytes).toBeLessThan(200_000);
		}
	});

	test("the map carries each one as a discovery-only label point", () => {
		const labelIds = new Set(
			extraSights.map((feature) => feature.properties?.id),
		);
		for (const id of Object.keys(added)) expect(labelIds.has(id)).toBe(true);
	});

	test("the heritage facet still counts the published POI layer, not the catalogue", () => {
		// A discovery-only anchor is never a featured landmark, so the sights
		// facet cannot grow when a photographed site is added.
		for (const expected of Object.values(added))
			expect(featuredLandmarkIds).not.toContain(expected.osm);
		const facet = heritageFacets(data, null, 2).find(
			(row) => row.id === "sights",
		);
		expect(facet?.total).toBe(featuredLandmarkIds.length);
		expect(facet?.total).toBe(poiAnchoredSights.length);
	});

	test("both locales draw the four cards with their credit lines", () => {
		for (const locale of ["vi", "en"] as const) {
			const html = render(locale);
			for (const [id, expected] of Object.entries(added)) {
				const sight = sightById(id);
				if (!sight) throw new Error(`${id} is missing`);
				expect(html).toContain(sight.name[locale]);
				expect(html).toContain(expected.author);
				expect(html).toContain(expected.commons);
			}
		}
	});
});
