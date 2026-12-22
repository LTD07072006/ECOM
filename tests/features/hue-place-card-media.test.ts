import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type ComponentProps, createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HueDetailPanel } from "../../src/features/hue/hue-detail-panel";
import { creditedPhoto, PointMedia } from "../../src/features/hue/IndustryArt";
import {
	type CompanyMedia,
	companyMediaById,
	companyMediaCredit,
	companyMediaSrc,
} from "../../src/features/hue/media";
import type { Data, Layer, Selection } from "../../src/features/hue/model";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/**
 * QA-01 / QA-02 — the place card's media header and the map dock.
 *
 * What the card promises after the review: the cover is a real credited
 * photograph when one exists for this exact point and a labelled, coloured
 * sector card otherwise; the six quick actions stay in the pinned head while
 * the cover and the facts scroll; a scan preset is only pressed for the place
 * whose circle is actually on the map; and opening directions starts the dock
 * at its own top instead of wherever the card was scrolled to.
 */

const feature = (
	properties: Record<string, unknown>,
	coordinates: [number, number],
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Point", coordinates },
	properties,
});

/** Huong Giang Tourist JSC, the company the review measured. */
const huongGiang = feature(
	{
		id: "overture/2332cccb-ae4c-41c8-9333-da0057e96c20",
		name: "Huong Giang Tourist JSC",
		kind: "professional_service",
		ward: "19753",
		source: "overture",
		confidence: 0.755,
		verification: "unverified",
	},
	[107.57525, 16.46419],
);

/** An OSM point: no Overture confidence exists to print. */
const sysme = feature(
	{
		id: "node/14305328588",
		name: "Công Ty TNHH Mỹ Hoàng",
		kind: "electronics_store",
		ward: "19777",
	},
	[107.5807, 16.4632],
);

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

const data: Data = {
	pois: collection([huongGiang, sysme]),
	companies: collection([huongGiang, sysme]),
};

const visible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

const wardFilters = {
	admin: "all",
	codes: [],
	bins: [],
	metric: "population",
	binMode: "equal",
	binCount: 4,
	opacity: 0.35,
} as never;

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

const render = (locale: Locale, node: ReactElement): string =>
	renderToStaticMarkup(createElement(Provider, { locale }, node));

type PanelProps = ComponentProps<typeof HueDetailPanel>;

function renderCard(
	locale: Locale,
	overrides: Partial<PanelProps> = {},
): string {
	return render(
		locale,
		createElement(HueDetailPanel, {
			selection: { dataset: "companies", feature: huongGiang } as Selection,
			visible,
			collections: data,
			raw: data,
			points: data,
			wardFilters,
			sheet: "half",
			onSheet: () => undefined,
			onClear: () => undefined,
			...overrides,
		}),
	);
}

const css = readFileSync(
	join(import.meta.dir, "../../src/app/styles/hue-place-card.css"),
	"utf8",
);

const artCss = readFileSync(
	join(import.meta.dir, "../../src/app/styles/hue-workspace.css"),
	"utf8",
);

const workspaceSource = readFileSync(
	join(import.meta.dir, "../../src/features/hue/HueWorkspace.tsx"),
	"utf8",
);

const panelSource = readFileSync(
	join(import.meta.dir, "../../src/features/hue/hue-detail-panel.tsx"),
	"utf8",
);

/** The body of the first rule whose prelude is exactly `needle`. */
function block(source: string, needle: string): string {
	const start = source.indexOf(needle);
	if (start < 0) throw new Error(`missing ${needle}`);
	const open = source.indexOf("{", start);
	let depth = 0;
	for (let index = open; index < source.length; index++) {
		if (source[index] === "{") depth++;
		else if (source[index] === "}") {
			depth--;
			if (depth === 0) return source.slice(open + 1, index);
		}
	}
	throw new Error(`unclosed ${needle}`);
}

const credited: CompanyMedia = {
	id: "overture/2332cccb-ae4c-41c8-9333-da0057e96c20",
	file: "huong-giang-tourist.webp",
	author: "Nguyễn Văn A",
	license: "CC BY-SA 4.0",
	source: "https://commons.wikimedia.org/wiki/File:Huong_Giang_Hue.jpg",
	licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
};

describe("QA-01 · the place cover scrolls above the facts, actions stay pinned", () => {
	test("the cover is the first thing in the scrolling body, not the head", () => {
		const card = renderCard("vi", {
			selection: {
				dataset: "pois",
				feature: feature(
					{ id: "way/239566031", name: "Hotel Saigon Morin" },
					[107.59, 16.46],
				),
			} as Selection,
		});
		const head = card.indexOf('class="hue-detail-head"');
		const body = card.indexOf('id="hue-detail-body"');
		const cover = card.indexOf("hue-place-cover");
		const actions = card.indexOf("hue-place-actions");
		const facts = card.indexOf("hue-facts");
		expect(head).toBeGreaterThan(-1);
		expect(body).toBeGreaterThan(head);
		// Pinned: the action row sits in the head, before the body opens.
		expect(actions).toBeGreaterThan(head);
		expect(actions).toBeLessThan(body);
		// Scrolling: the cover and the facts live inside the body.
		expect(cover).toBeGreaterThan(body);
		expect(cover).toBeLessThan(facts);
	});

	test("all six quick actions are in the pinned head", () => {
		const card = renderCard("vi", {
			onScan: () => undefined,
			onDirections: () => undefined,
		});
		const head = card.slice(0, card.indexOf('id="hue-detail-body"'));
		for (const label of [
			">Chỉ đường<",
			">Quét 1 km<",
			">Quét 2 km<",
			">Quét 5 km<",
			">Lưu<",
			">Chia sẻ<",
		])
			expect(head).toContain(label);
	});

	test("the stylesheet no longer squeezes the cover or hides its caption", () => {
		expect(css).not.toContain("3.25rem");
		expect(css).not.toContain("2.875rem");
		expect(css).not.toMatch(
			/\.hue-place-cover figcaption[^{]*\{[^}]*display:\s*none/,
		);
		// A photograph gets 8.5rem (136 px) on screen and a sector card at least
		// 6.75rem (108 px) — the review's floor for a readable cover.
		expect(
			block(
				css,
				".hue-place-cover :is(.hue-sight-photo, .hue-company-photo) img {",
			),
		).toContain("block-size: 8.5rem");
		expect(parseFloat("8.5") * 16).toBeGreaterThanOrEqual(136);
		expect(css).toMatch(
			/\.hue-place-cover \.hue-art \{\s*min-block-size: 6\.75rem/,
		);
		expect(parseFloat("6.75") * 16).toBeGreaterThanOrEqual(108);
	});

	test("the head keeps its own height for the actions instead of scrolling", () => {
		expect(css).not.toMatch(
			/\.hue-detail-head:has\(\.hue-place-card\) \{[^}]*overflow-y:\s*auto/,
		);
	});
});

describe("QA-01 · credited company photographs", () => {
	test("the shipped credits file is the agreed six-field record", () => {
		const rows: unknown = JSON.parse(
			readFileSync(
				join(import.meta.dir, "../../public/hue/business-media/credits.json"),
				"utf8",
			),
		);
		expect(Array.isArray(rows)).toBe(true);
		for (const row of rows as Record<string, unknown>[]) {
			for (const field of [
				"id",
				"file",
				"author",
				"license",
				"source",
				"licenseUrl",
			])
				expect(typeof row[field], `${field} of ${row.id}`).toBe("string");
			// The file is a basename; the shelf path is added by this module.
			expect(String(row.file)).not.toContain("/");
			expect(String(row.source)).toStartWith("https://commons.wikimedia.org/");
		}
		// Every lookup key is the point id the credits row names.
		for (const media of companyMediaById.values())
			expect(companyMediaById.get(media.id)).toBe(media);
	});

	test("a basename becomes the shelf URL and a one-line credit", () => {
		expect(companyMediaSrc(credited)).toBe(
			"/hue/business-media/huong-giang-tourist.webp",
		);
		expect(companyMediaCredit(credited, "vi")).toBe(
			"Ảnh địa điểm công khai · Nguyễn Văn A · CC BY-SA 4.0 · Wikimedia Commons",
		);
		expect(companyMediaCredit(credited, "en")).toBe(
			"Public photo of the place · Nguyễn Văn A · CC BY-SA 4.0 · Wikimedia Commons",
		);
	});
});

describe("QA-01 · one shelf, both published layers, exact ids only", () => {
	/** Hotel Saigon Morin, a POI row in pois.geojson. */
	const morin = feature(
		{
			id: "way/239566031",
			name: "Hotel Saigon Morin",
			kind: "hotel",
			ward: "19753",
		},
		[107.5801, 16.4638],
	);

	/** The credits map as shipped, with the two rows the review asked for. */
	const shelf: ReadonlyMap<string, CompanyMedia> = new Map([
		[
			"way/239566031",
			{ ...credited, id: "way/239566031", file: "saigon-morin.webp" },
		],
		[credited.id, credited],
	]);

	test("a POI id and a company id both resolve, each to its own photo", () => {
		expect(creditedPhoto(morin, shelf)?.file).toBe("saigon-morin.webp");
		expect(creditedPhoto(huongGiang, shelf)?.file).toBe(
			"huong-giang-tourist.webp",
		);
		// The hotel photo never lands on the tour company, or the other way round.
		expect(creditedPhoto(huongGiang, shelf)?.author).toBe(credited.author);
		expect(creditedPhoto(morin, shelf)?.file).not.toBe(credited.file);
	});

	test("a point with no row of its own stays uncredited", () => {
		expect(creditedPhoto(sysme, shelf)).toBeUndefined();
		expect(
			creditedPhoto(feature({ name: "Không mã" }, [107.5, 16.4]), shelf),
		).toBeUndefined();
	});

	test("the shipped rows name real points in the published layers", () => {
		const pointIds = new Set<string>();
		for (const file of ["pois.geojson", "companies.geojson"]) {
			const collection: GeoJSON.FeatureCollection = JSON.parse(
				readFileSync(join(import.meta.dir, "../../public/hue", file), "utf8"),
			);
			for (const row of collection.features)
				pointIds.add(String(row.properties?.id));
		}
		for (const media of companyMediaById.values())
			expect(pointIds.has(media.id), media.id).toBe(true);
	});

	test("a POI selection gets the same cover slot as a company", () => {
		const card = renderCard("vi", {
			selection: { dataset: "pois", feature: morin } as Selection,
		});
		expect(card).toContain("hue-place-cover");
		expect(card.indexOf("hue-place-cover")).toBeGreaterThan(
			card.indexOf('id="hue-detail-body"'),
		);
	});
});

describe("QA-01 · the sector card carries its own colours and labels", () => {
	test("prints the sector, the source and the honest caption", () => {
		const card = render(
			"vi",
			createElement(PointMedia, { feature: huongGiang, locale: "vi" }),
		);
		expect(card).toContain("hue-art");
		expect(card).toContain('data-sector="professional"');
		expect(card).toContain("Dịch vụ chuyên môn");
		expect(card).toContain("Overture · 76%");
		expect(card).toContain("Minh họa nhóm ngành");
		expect(card).toContain("chưa có ảnh mặt bằng công khai");
		expect(card).not.toContain("hue-company-photo");
	});

	test("an OSM point states OSM rather than inventing a confidence", () => {
		const card = render(
			"en",
			createElement(PointMedia, { feature: sysme, locale: "en" }),
		);
		expect(card).toContain(">OSM<");
		expect(card).not.toContain("Overture ·");
		expect(card).toContain("Sector illustration");
		expect(card).toContain("no public photo of the premises");
	});

	test("every sector gets its own theme, not one grey box", () => {
		for (const sector of [
			"technology",
			"professional",
			"home",
			"industry",
			"travel",
			"logistics",
			"property",
			"automotive",
			"workshop",
			"finance",
			"legal",
			"studio",
			"agriculture",
			"trade",
			"general",
		])
			expect(artCss, sector).toContain(`.hue-art[data-sector="${sector}"]`);
		expect(artCss).toContain("linear-gradient");
	});
});

describe("QA-02 · a scan preset is pressed only for the place it scans", () => {
	const onScan = () => undefined;

	test("pressed when the radius and the circle are this place's own", () => {
		const card = renderCard("vi", {
			onScan,
			radiusKm: 5,
			centers: [{ lon: 107.57525, lat: 16.46419 }],
		});
		expect(card).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Quét 5 km</);
	});

	test("not pressed for a radius left over from another place", () => {
		const card = renderCard("vi", {
			onScan,
			radiusKm: 5,
			centers: [{ lon: 107.5807, lat: 16.4632 }],
		});
		expect(card).toMatch(/<button[^>]*aria-pressed="false"[^>]*>Quét 5 km</);
		expect(card).not.toMatch(/<button[^>]*aria-pressed="true"/);
	});

	test("not pressed with the radius on but no circle at all", () => {
		const card = renderCard("vi", { onScan, radiusKm: 5, centers: [] });
		expect(card).not.toMatch(/<button[^>]*aria-pressed="true"/);
	});
});

describe("QA-02 · the dock opens at its own top", () => {
	test("opening directions resets the dock instead of centring the panel", () => {
		expect(workspaceSource).toContain('.closest<HTMLElement>(".hue-dock")');
		expect(workspaceSource).toContain("dock?.scrollTo({ top: 0 })");
		expect(workspaceSource).not.toContain(
			'panel?.scrollIntoView({ block: "center" })',
		);
	});

	test("a new selection starts its card at the top", () => {
		expect(panelSource).toContain("shownId");
		expect(panelSource).toContain(
			'.querySelector<HTMLElement>(".hue-detail-body")',
		);
		expect(panelSource).toContain("scrollTo({ top: 0 })");
	});
});
