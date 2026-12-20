import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HueSearch, photoForResult } from "../../src/features/hue/HueSearch";
import {
	IndustryIllustration,
	PointMedia,
	placePhoto,
	placePhotoSrc,
} from "../../src/features/hue/IndustryArt";
import { companyMediaById, mediaCredits } from "../../src/features/hue/media";
import type { Data, Layer } from "../../src/features/hue/model";
import { poiAnchoredSights, sights } from "../../src/features/hue/sights-data";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const publicDir = join(import.meta.dir, "../../public");
const readGeojson = (name: string): GeoJSON.FeatureCollection =>
	JSON.parse(
		readFileSync(join(publicDir, "hue", `${name}.geojson`), "utf8"),
	) as GeoJSON.FeatureCollection;

const pois = readGeojson("pois");
const companies = readGeojson("companies");

const photoIds = new Set<string>([
	...poiAnchoredSights.map((sight) => sight.anchor.osm),
	...mediaCredits
		.map((photo) => photo.anchorId)
		.filter((id): id is string => typeof id === "string" && id !== ""),
	...companyMediaById.keys(),
]);

const poiIds = new Set(
	pois.features.map((feature) => String(feature.properties?.id)),
);
const companyIds = new Set(
	companies.features.map((feature) => String(feature.properties?.id)),
);

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

const render = (locale: Locale, node: ReactElement): string =>
	renderToStaticMarkup(createElement(Provider, { locale }, node));

const point = (
	id: string,
	name: string,
	kind: string,
	lon = 107.5795,
	lat = 16.4796,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Point", coordinates: [lon, lat] },
	properties: { id, name, kind, ward: "19753", address: null },
});

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

describe("IMG-01 · real media coverage keeps all 968 sample points", () => {
	test("968 sample coordinates, 21 exact POI photo ids, 0 company matches", () => {
		const samples = companies.features.filter(
			(feature) => feature.properties?.sample === true,
		);
		expect(samples).toHaveLength(968);
		expect(companies.features).toHaveLength(970);
		expect(
			samples.every((feature) => {
				if (feature.geometry?.type !== "Point") return false;
				const [lon, lat] = feature.geometry.coordinates;
				return Number.isFinite(lon) && Number.isFinite(lat);
			}),
		).toBe(true);
		expect([...photoIds].filter((id) => poiIds.has(id))).toHaveLength(21);
		expect([...photoIds].filter((id) => companyIds.has(id))).toHaveLength(0);
		// No sight photo is attached by a company id.
		expect(sights.length).toBeGreaterThan(0);
	});
});

describe("IMG-01 · photos resolve by exact id only", () => {
	test("a POI photo uses its own shelf file and a neighbour never borrows it", () => {
		const ngoMon = pois.features.find(
			(feature) => feature.properties?.id === "way/172657562",
		);
		const morin = pois.features.find(
			(feature) => feature.properties?.id === "way/239566031",
		);
		expect(ngoMon).toBeDefined();
		expect(morin).toBeDefined();
		const sightPhoto = ngoMon ? placePhoto(ngoMon) : null;
		const companyPhoto = morin ? placePhoto(morin) : null;
		expect(sightPhoto?.kind).toBe("sight");
		expect(companyPhoto?.kind).toBe("company");
		expect(sightPhoto ? placePhotoSrc(sightPhoto) : "").toBe(
			"/hue/sights/ngo-mon.webp",
		);
		expect(companyPhoto ? placePhotoSrc(companyPhoto) : "").toBe(
			"/hue/business-media/hotel-saigon-morin.webp",
		);
		const neighbour = pois.features.find(
			(feature) => !photoIds.has(String(feature.properties?.id)),
		);
		expect(neighbour).toBeDefined();
		expect(neighbour ? placePhoto(neighbour) : null).toBeNull();
		// A company point never borrows any photo; its shelf has 0 matches.
		expect(
			companies.features.every((feature) => placePhoto(feature) === null),
		).toBe(true);
		for (const feature of pois.features) {
			const photo = placePhoto(feature);
			if (!photo) continue;
			const src = placePhotoSrc(photo);
			expect(src.startsWith("/hue/")).toBe(true);
			expect(
				existsSync(join(publicDir, src.replace(/^\//, ""))),
				`${String(feature.properties?.id)} -> ${src}`,
			).toBe(true);
		}
	});

	test("a missing photo falls back to a named sector icon, not a blank frame", () => {
		const cafe = pois.features.find(
			(feature) => !photoIds.has(String(feature.properties?.id)),
		);
		expect(cafe).toBeDefined();
		const vi = render(
			"vi",
			createElement(PointMedia, {
				feature: cafe as GeoJSON.Feature,
				locale: "vi",
			}),
		);
		expect(vi).toContain('class="hue-art"');
		expect(vi).toContain('role="img"');
		expect(vi).toContain("Biểu tượng nhóm ngành:");
		expect(vi).not.toContain("<img");

		const en = render(
			"en",
			createElement(IndustryIllustration, {
				kind: "cafe",
				locale: "en",
				origin: "OSM",
			}),
		);
		expect(en).toContain('role="img"');
		expect(en).toContain("Sector icon:");
		expect(en).toContain("Sector illustration");
	});

	test("a point with a credited photograph renders that exact image", () => {
		const morin = pois.features.find(
			(feature) => feature.properties?.id === "way/239566031",
		);
		expect(morin).toBeDefined();
		const html = render(
			"vi",
			createElement(PointMedia, {
				feature: morin as GeoJSON.Feature,
				locale: "vi",
			}),
		);
		expect(html).toContain('src="/hue/business-media/hotel-saigon-morin.webp"');
		expect(html).toContain("Ảnh địa điểm công khai");
	});

	test("the media components fall back on load errors instead of blank images", () => {
		const source = readFileSync(
			join(import.meta.dir, "../../src/features/hue/IndustryArt.tsx"),
			"utf8",
		);
		expect(source).toContain("onError={() => setFailed(id)}");
		expect(source).toContain("failed === id ? null : placePhoto(feature)");
		expect(source).toContain("IndustryIllustration");
	});
});

describe("IMG-01 · Có ảnh filter changes only the displayed rows", () => {
	const allVisible: Record<Layer, boolean> = {
		city: true,
		wards: true,
		roads: true,
		pois: true,
		population: true,
		companies: true,
	};
	const fixture: Data = {
		pois: collection([
			point("way/172657562", "Alpha", "attraction"),
			point("node/1", "Beta", "cafe"),
		]),
		companies: collection([]),
	};

	const renderSearch = (
		initialPhotoOnly: boolean,
		locale: Locale = "vi",
		data = fixture,
	) =>
		renderToStaticMarkup(
			createElement(
				Provider,
				{ locale },
				createElement(HueSearch, {
					data,
					visible: allVisible,
					onSelect: () => undefined,
					initialQuery: "a",
					initialPhotoOnly,
				}),
			),
		);

	test("shows all rows and keeps the photo row's exact thumbnail when off", () => {
		const html = renderSearch(false);
		expect(html.match(/role="option"/g) ?? []).toHaveLength(2);
		expect(html).toContain('src="/hue/sights/ngo-mon.webp"');
		expect(html).toContain("Tổng 2 kết quả");
		expect(html).toContain('class="hue-search-icon"');
	});

	test("filters broken/missing-photo rows on screen but keeps totals and data", () => {
		const html = renderSearch(true);
		expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Có ảnh</);
		expect(html.match(/role="option"/g) ?? []).toHaveLength(1);
		expect(html).toContain("Ngọ Môn");
		expect(html).not.toContain("Beta");
		// Display-only: the source fixture stays the same while the label separates
		// filtered rows from the unfiltered total.
		expect(html).toContain("1 kết quả có ảnh trong 2 kết quả");
		expect(html).toContain("Trang 1/1 · 1 dòng");
		expect(html).not.toContain("Tổng 2 kết quả");
		expect(fixture.pois?.features).toHaveLength(2);
	});

	test("photo matches survive pagination and empty lists are not announced", () => {
		const plain = Array.from({ length: 32 }, (_, i) =>
			point(`node/${i}`, "Aardvark", "cafe"),
		);
		const html = renderSearch(true, "vi", {
			pois: collection([
				...plain,
				point("way/172657562", "Zebra", "attraction"),
			]),
		});
		expect(html).toContain("Ngọ Môn");
		expect(html).toContain(
			"1 kết quả có ảnh trong 33 kết quả · Trang 1/1 · 1 dòng",
		);
		const empty = renderSearch(true, "vi", { pois: collection(plain) });
		expect(empty).not.toContain('role="listbox"');
		expect(empty).toContain("0 kết quả có ảnh trong 32 kết quả");
		expect(empty).not.toContain("Trang 1/0");
	});
	test("labels the filter and no-photo icon in English", () => {
		const html = renderSearch(false, "en");
		expect(html).toContain("With photo");
		expect(html).toContain('aria-label="Icon: Beta"');
		const filtered = renderSearch(true, "en");
		expect(filtered).toContain("With photo");
		expect(filtered).toMatch(
			/<button[^>]*aria-pressed="true"[^>]*>With photo</,
		);
		expect(filtered).toContain("1 of 2 results with photos · Page 1/1 · 1 row");
		expect(filtered).not.toContain("2 results in total");
	});

	test("a failed photo resolution removes the image in favour of the named icon", () => {
		const entry = {
			key: "pois:way/172657562",
			feature: point("way/172657562", "Alpha", "attraction"),
		};
		expect(photoForResult(entry, "vi")).toMatchObject({
			src: "/hue/sights/ngo-mon.webp",
		});
		expect(photoForResult(entry, "vi", new Set([entry.key]))).toBeNull();
		const source = readFileSync(
			join(import.meta.dir, "../../src/features/hue/HueSearch.tsx"),
			"utf8",
		);
		expect(source).toContain("setFailedPhotos");
		expect(source).toContain("onError={() =>");
	});
});
