import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type ComponentProps, createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	cardCopy,
	HueDetailPanel,
	publicPlaceHref,
	scanPresets,
} from "../../src/features/hue/hue-detail-panel";
import type { Data, Layer, Selection } from "../../src/features/hue/model";
import {
	PointControls,
	PointDetail,
} from "../../src/features/hue/PointControls";
import { initialPoints } from "../../src/features/hue/points";
import {
	autoSurveyCenter,
	decodeShareState,
	shareCopy,
} from "../../src/features/hue/share-state";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/**
 * HUE §2.4 — the place card over the map.
 *
 * What the card promises: the cover is a real credited photograph when the
 * point is a published sight and a labelled sector sketch otherwise, the four
 * quick actions are reachable from the keyboard, the radius mini-chart counts
 * the whole circle (not the ward filter) and only when that circle is the
 * card's own place, and a share link carries the place and its radius but no
 * coordinate the reader did not publish.
 */

const feature = (
	properties: Record<string, unknown>,
	coordinates: [number, number],
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Point", coordinates },
	properties,
});

/** Ngọ Môn: a published sight, anchored in the POI layer by OSM id. */
const sight = feature(
	{
		id: "way/172657562",
		name: "Ngọ Môn",
		kind: "attraction",
		ward: "19753",
		verification: "representative",
	},
	[107.5790797, 16.4676837],
);

/** Chợ Đông Ba: the place selected after scanning somewhere else (MAP-01). */
const market = feature(
	{
		id: "way/161714451",
		name: "Chợ Đông Ba",
		kind: "marketplace",
		ward: "19754",
	},
	[107.5886452, 16.4724473],
);

/** Hotel Saigon Morin: the place whose 1 km circle is still being analysed. */
const hotel = feature(
	{
		id: "way/239566031",
		name: "Hotel Saigon Morin",
		kind: "hotel",
		ward: "19753",
	},
	[107.5902634, 16.4666195],
);

/** A café 0.3 km from the sight, so the circle has something to count. */
const cafe = feature(
	{ id: "node/1", name: "Cà phê Một", kind: "cafe", ward: "19753" },
	[107.58, 16.47],
);

/** A discovery-only anchor: a label the published layers never carry. */
const anchorOnly = feature(
	{
		id: "ky-dai",
		name: "Kỳ Đài",
		kind: "attraction",
		ward: "19753",
		discoveryOnly: true,
		representative: true,
		verification: "representative",
	},
	[107.580276, 16.466352],
);

const company = feature(
	{ id: "node/2", name: "Công ty Một", kind: "company", ward: "19753" },
	[107.59, 16.48],
);

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

/** What the ward filter left on screen: the sight alone. */
const filtered: Data = { pois: collection([sight]) };

/** The whole published layers, which the circle is counted over. */
const raw: Data = {
	pois: collection([sight, cafe]),
	companies: collection([]),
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
			selection: { dataset: "pois", feature: sight } as Selection,
			visible,
			collections: filtered,
			points: filtered,
			wardFilters,
			sheet: "half",
			onSheet: () => undefined,
			onClear: () => undefined,
			...overrides,
		}),
	);
}

/** One rendered `<details>` block, so a fold can be read on its own. */
function fold(html: string): string {
	return (
		html.match(/<details class="hue-about">[\s\S]*?<\/details>/)?.[0] ?? ""
	);
}

describe("public place link", () => {
	test("names only the place: no radius, centre, camera or coordinate", () => {
		const href = publicPlaceHref(
			"https://example.test/hue?survey=107.5,16.4&radius=5&lon=107.5&lat=16.4&zoom=15",
			{ dataset: "pois", feature: market },
		);
		expect(href).toBe("https://example.test/hue?sel=pois:way%2F161714451");
		for (const leaked of [
			"radius=",
			"survey=",
			"lon=",
			"lat=",
			"zoom=",
			"poicenter=",
		])
			expect(href).not.toContain(leaked);
	});

	test("a clean tab opens the place without inventing a scan circle", () => {
		const href = publicPlaceHref("https://example.test/hue", {
			dataset: "pois",
			feature: market,
		});
		const query = href?.split("?")[1] ?? "";
		const { state, issues } = decodeShareState(query);
		expect(issues).toEqual([]);
		expect(state.selection).toEqual({
			dataset: "pois",
			id: "way/161714451",
		});
		expect(state.radiusKm).toBeNull();
		expect(state.surveyCenters).toEqual([]);
		expect(
			autoSurveyCenter({
				radiusKm: state.radiusKm,
				dataset: state.selection?.dataset ?? null,
				explicitCenters: state.surveyCenters,
				point: { lon: 107.5886452, lat: 16.4724473 },
			}),
		).toBeNull();
	});

	test("names a company without a radius", () => {
		expect(
			publicPlaceHref("https://example.test/hue", {
				dataset: "companies",
				feature: company,
			}),
		).toBe("https://example.test/hue?sel=companies:node%2F2");
	});

	test("refuses a label the published layers cannot address", () => {
		expect(
			publicPlaceHref("https://example.test/hue", {
				dataset: "pois",
				feature: anchorOnly,
			}),
		).toBeNull();
		expect(
			publicPlaceHref("https://example.test/hue", {
				dataset: "pois",
				feature: feature({ name: "Không mã" }, [107.5, 16.4]),
			}),
		).toBeNull();
		expect(publicPlaceHref("https://example.test/hue", null)).toBeNull();
	});
});

describe("place card cover", () => {
	test("shows the credited photograph of a published sight", () => {
		const card = renderCard("vi");
		expect(card).toContain("hue-place-cover");
		expect(card).toContain("/hue/sights/ngo-mon.webp");
		// One photograph only: the facts never repeat the cover.
		expect(card.match(/hue-sight-photo/g) ?? []).toHaveLength(1);
		// QA-01: the head keeps the actions; the cover and the facts scroll.
		expect(card.indexOf("hue-place-actions")).toBeLessThan(
			card.indexOf('id="hue-detail-body"'),
		);
		expect(card.indexOf("hue-place-cover")).toBeGreaterThan(
			card.indexOf('id="hue-detail-body"'),
		);
		expect(card.indexOf("hue-place-cover")).toBeLessThan(
			card.indexOf("hue-facts"),
		);
	});

	test("omits the cover and sketch when a point has no photograph", () => {
		const poi = renderCard("vi", {
			selection: { dataset: "pois", feature: cafe },
		});
		expect(poi).not.toContain("hue-place-cover");
		expect(poi).not.toContain("hue-art");
		expect(poi).toContain("hue-coord");
		expect(poi).not.toContain("hue-sight-photo");

		const site = renderCard("en", {
			selection: { dataset: "companies", feature: company },
		});
		expect(site).not.toContain("hue-art");
		expect(site).not.toContain("hue-place-cover");
		expect(site).toContain("hue-place-more");
		expect(site).not.toContain("hue-sight-photo");
		expect(site).not.toContain("Minh họa nhóm ngành");
	});
});

describe("place card quick actions", () => {
	test("shows what is viewed, what is analysed, and how to scan around this place", () => {
		const card = renderCard("vi", {
			selection: { dataset: "pois", feature: market },
			raw: { ...raw, pois: collection([market, hotel]) },
			onScan: () => undefined,
			radiusKm: 1,
			centers: [{ lon: 107.5902634, lat: 16.4666195 }],
		});
		expect(card).toContain("Đang xem Chợ Đông Ba");
		expect(card).toContain("Đang phân tích Hotel Saigon Morin · 1 km");
		expect(card).toContain("Quét quanh Chợ Đông Ba");
	});

	test("names both A/B centres in order and keeps the button to move the centre", () => {
		const card = renderCard("en", {
			selection: { dataset: "pois", feature: market },
			raw: {
				...raw,
				pois: collection([market, hotel, sight]),
			},
			onScan: () => undefined,
			radiusKm: 2,
			centers: [
				{ lon: 107.5902634, lat: 16.4666195 },
				{ lon: 107.5790797, lat: 16.4676837 },
			],
		});
		expect(card).toContain("Viewing Đông Ba market");
		expect(card).toContain(
			"Analysing Centre A: Hotel Saigon Morin · Centre B: Ngọ Môn gate · 2 km",
		);
		expect(card).toContain("Scan around Đông Ba market");
	});

	test("distinguishes a copied place link from a copied analysis area link", () => {
		expect(cardCopy.vi.shared).not.toBe(shareCopy.vi.copied);
		expect(cardCopy.vi.shared).toContain("địa điểm");
		expect(cardCopy.vi.shared).not.toContain("vùng phân tích");
		expect(shareCopy.vi.copied).toContain("vùng phân tích");
		expect(cardCopy.en.shared).not.toBe(shareCopy.en.copied);
		expect(cardCopy.en.shared).toContain("place");
		expect(shareCopy.en.copied).toContain("analysis area");
	});

	test("states what an analysis link never shares", () => {
		for (const term of ["GPS", "ghi chú", "ảnh", "tài chính"])
			expect(shareCopy.vi.hint).toContain(term);
		for (const term of ["GPS", "notes", "photos", "financial"])
			expect(shareCopy.en.hint).toContain(term);
	});

	test("offers the four actions as one labelled group", () => {
		const card = renderCard("vi", {
			onScan: () => undefined,
			radiusKm: 2,
			centers: [{ lon: 107.5790797, lat: 16.4676837 }],
		});
		expect(card).toContain('class="hue-place-actions"');
		expect(card).toContain('role="group"');
		expect(card).toContain("Quét quanh điểm");
		expect(card).toContain("Quét 1 km");
		expect(card).toContain("Quét 2 km");
		expect(card).toContain("Quét 5 km");
		expect(card).toContain(">Chia sẻ<");
		expect(card).toContain(">Lưu<");
		// The presets are the card's own numbers, in kilometres.
		expect([...scanPresets]).toEqual([1, 2, 5]);
		// The live circle is the one the reader sees pressed.
		expect(card).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Quét 2 km</);
		expect(card).toMatch(/<button[^>]*aria-pressed="false"[^>]*>Quét 1 km</);
	});

	test("falls back to an external directions link without a map seam", () => {
		const card = renderCard("vi");
		expect(card).toContain(
			"https://www.google.com/maps/dir/?api=1&amp;destination=",
		);
		expect(card).toContain(">Chỉ đường ↗<");
	});

	test("draws directions in the app once the parent wires the seam", () => {
		const card = renderCard("vi", { onDirections: () => undefined });
		expect(card).toMatch(/<button[^>]*>Chỉ đường</);
		expect(card).not.toContain("maps/dir/");
	});

	test("does not offer directions to review-only records", () => {
		const card = renderCard("vi", {
			selection: {
				dataset: "companies",
				feature: feature(
					{ ...company.properties, sample: false },
					[107.5, 16.4],
				),
			},
			onDirections: () => undefined,
		});
		expect(card).not.toContain("Chỉ đường");
	});
	test("hides a scan preset row that has no parent to frame the circle", () => {
		const card = renderCard("vi");
		expect(card).not.toContain("Quét 1 km");
	});

	test("keeps the English action labels apart from the Vietnamese ones", () => {
		const card = renderCard("en", { onScan: () => undefined });
		expect(card).toContain("Scan 1 km");
		expect(card).toContain(">Save<");
		expect(card).toContain(">Share<");
		expect(card).toContain(">Directions ↗<");
		expect(card).not.toContain("Quét");
	});

	test("offers no share for a label outside the published layers", () => {
		const card = renderCard("vi", {
			selection: { dataset: "pois", feature: anchorOnly },
		});
		expect(card).not.toContain(">Chia sẻ<");
		expect(card).toContain(">Lưu<");
	});
});

describe("radius mini-card", () => {
	test("counts the whole circle over the published layers", () => {
		const card = renderCard("vi", {
			raw,
			onScan: () => undefined,
			radiusKm: 5,
			centers: [{ lon: 107.5790797, lat: 16.4676837 }],
		});
		expect(card).toContain("hue-chart-breakdown");
		expect(card).toContain("Xung quanh trong bán kính 5 km");
		// The café is only in the raw layers: the ward filter never sees it.
		expect(filtered.pois?.features).toHaveLength(1);
		expect(card).toContain("Quán cà phê 1");
	});

	test("draws no circle that belongs to another place", () => {
		const elsewhere = renderCard("vi", {
			raw,
			radiusKm: 5,
			centers: [{ lon: 107.6, lat: 16.5 }],
		});
		expect(elsewhere).not.toContain("hue-chart-breakdown");
		const off = renderCard("vi", {
			raw,
			centers: [{ lon: 107.5790797, lat: 16.4676837 }],
		});
		expect(off).not.toContain("hue-chart-breakdown");
	});

	test("leaves the field-mode actions as the only action surface", () => {
		const card = renderCard("vi", {
			actions: createElement("button", { type: "button" }, "Thêm vào so sánh"),
			onScan: () => undefined,
		});
		expect(card).toContain("Thêm vào so sánh");
		expect(card).not.toContain("hue-place-actions");
		expect(card).not.toContain("hue-place-cover");
	});
});

describe("place card keeps the sheet contract", () => {
	test("leaves a ward without a card: its figures already name themselves", () => {
		const ward = feature(
			{ id: "19753", name: "Phường Phú Xuân", code: "19753" },
			[107.58, 16.47],
		);
		const html = renderCard("vi", {
			selection: { dataset: "wards", feature: ward },
			raw,
			onScan: () => undefined,
			radiusKm: 5,
			centers: [{ lon: 107.58, lat: 16.47 }],
		});
		expect(html).not.toContain("hue-place-card");
		expect(html).not.toContain("hue-place-actions");
		expect(html).not.toContain("hue-chart-breakdown");
	});

	test("keeps the collapsed phone pill to its headings", () => {
		const collapsed = renderCard("vi", { sheet: "collapsed" });
		expect(collapsed).toContain('aria-controls="hue-detail-body"');
		expect(collapsed).toContain('aria-expanded="false"');
		// QA-01: the pinned head is the action row; the cover opens the body, so
		// the collapsed pill folds it with the rest of the body.
		expect(collapsed.indexOf("hue-place-actions")).toBeLessThan(
			collapsed.indexOf('id="hue-detail-body"'),
		);
		expect(collapsed.indexOf("hue-place-cover")).toBeGreaterThan(
			collapsed.indexOf('id="hue-detail-body"'),
		);
		const css = readFileSync(
			join(import.meta.dir, "../../src/app/styles/hue-place-card.css"),
			"utf8",
		);
		const sheetCss = readFileSync(
			join(import.meta.dir, "../../src/app/styles/hue-workspace.css"),
			"utf8",
		);
		expect(sheetCss).toContain(
			'.hue-detail[data-sheet="collapsed"] .hue-detail-body {',
		);
		expect(css).not.toContain(
			'.hue-detail[data-sheet="collapsed"] .hue-place-cover {',
		);
	});

	test("keeps WGS84 coordinates readable and copyable in the facts", () => {
		const card = renderCard("vi");
		expect(card).toContain("WGS84");
		// §4.2: the card prints the digits the file published, not five places.
		expect(card).toContain("16.4676837, 107.5790797");
		expect(card).toContain("Sao chép tọa độ");
	});
});

describe("sources and method stay available, folded", () => {
	test("folds the point filter method into one disclosure", () => {
		const html = render(
			"vi",
			createElement(PointControls, {
				data: raw,
				filters: initialPoints,
				onChange: () => undefined,
				selection: null,
				onSelect: () => undefined,
			}),
		);
		const about = fold(html);
		expect(about).toContain("phương pháp");
		expect(about).toContain("không phải một doanh nghiệp đăng ký");
		// The live radius state stays on the surface, not inside the fold.
		expect(about).not.toContain(
			"Chọn một điểm trên bản đồ để làm tâm bán kính",
		);
	});

	test("folds a business disclosure behind the same summary", () => {
		const html = render(
			"vi",
			createElement(PointDetail, {
				selection: { dataset: "companies", feature: company },
				data: raw,
			}),
		);
		const about = fold(html);
		expect(about).toContain("phương pháp");
		expect(about).toContain("không phải hồ sơ đăng ký kinh doanh");
	});
});
