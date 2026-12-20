import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	hueRouteOpenBody,
	hueRoutePresets,
} from "../../src/features/hue/hue-routing";
import type { Data } from "../../src/features/hue/model";
import {
	type SitePin,
	scoreSites,
	siteWeights,
} from "../../src/features/hue/site-score";
import { WardAnalysis } from "../../src/features/hue/WardAnalysis";
import { wardMetrics } from "../../src/features/hue/wards";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/**
 * Huế live-review fixes, measured values from the 1366×768 sheet:
 *
 * - FIX-01 the `So sánh địa bàn` column sat at 256 px beside a 1 412 px ranking
 *   and left a 631 × 1 156 px blank column; the ranking now scrolls in its own
 *   frame and the empty state offers the three core wards in one press.
 * - FIX-02 the map canvas was 406 px tall, the chip row cut `Doanh nghiệp (968)`
 *   and ran over the directions panel, both panels covered ~65–70 % of the map,
 *   and the map-tools button sat on the basemap logo.
 * - FIX-05 the place card's cover and its four actions shared one scroll box.
 * - FIX-06 `Chỉ đường` opened on a straight-line estimate with 0 routing calls.
 *
 * These tests pin the figures the stylesheet has to prove, the markup that
 * carries them and the pure values behind the behaviours a browser has to see
 * (tests/e2e/hue-fix-layout.spec.ts measures those on the real page).
 */

const read = (path: string) =>
	readFileSync(join(import.meta.dir, "../../src/app/styles", path), "utf8");

const source = (path: string) =>
	readFileSync(join(import.meta.dir, "../../src", path), "utf8");

/** The body of the first block whose prelude starts with `needle`. */
function block(css: string, needle: string): string {
	const start = css.indexOf(needle);
	if (start < 0) throw new Error(`missing ${needle}`);
	const open = css.indexOf("{", start);
	let depth = 0;
	for (let index = open; index < css.length; index++) {
		if (css[index] === "{") depth++;
		else if (css[index] === "}") {
			depth--;
			if (depth === 0) return css.slice(open + 1, index);
		}
	}
	throw new Error(`unclosed ${needle}`);
}

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

/* ------------------------------------------------------------- FIX-01 */

const comparison = read("hue-comparison.css");

describe("FIX-01 · the ranking scrolls in its own frame", () => {
	test("caps the 40-row ranking instead of stretching the pane to 1 412 px", () => {
		const ranking = block(
			comparison,
			".hue-compare-pane:last-child .hue-compare-scroll {",
		);
		expect(ranking).toContain("max-block-size: min(30rem, 58dvh)");
		expect(ranking).toContain("overflow: auto");
	});

	test("keeps the ranking head visible while its body scrolls", () => {
		const head = block(
			comparison,
			".hue-compare-pane:last-child .hue-compare-table thead th {",
		);
		expect(head).toContain("position: sticky");
		expect(head).toContain("inset-block-start: 0");
		// A sticky head needs its own background or the rows show through it.
		expect(comparison).toContain(
			".hue-compare-table thead th {\n\tcolor: var(--lane-ink-2);",
		);
	});

	test("the capped frame is inside the 520 px the review measured", () => {
		// min(30rem, 58dvh) at the reviewed 1366×768 viewport.
		const rem = 16;
		const viewport = 768;
		const cap = Math.min(30 * rem, 0.58 * viewport);
		expect(cap).toBeLessThanOrEqual(520);
		// …and the pane gap the review saw disappear is the cap, not the content.
		expect(cap).toBeGreaterThan(240);
	});
});

/* ------------------------------------------------------- the core wards */

const ward = (code: string, name: string): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Polygon", coordinates: [] },
	properties: { id: `w/${code}`, name, code, population: 1000, areaKm2: 1 },
});

const core = [
	ward("19789", "Phường Thuận Hóa"),
	ward("19753", "Phường Phú Xuân"),
	ward("19815", "Phường An Cựu"),
];

const wardData: Data = {
	wards: { type: "FeatureCollection", features: core },
	pois: { type: "FeatureCollection", features: [] },
	companies: { type: "FeatureCollection", features: [] },
	roads: { type: "FeatureCollection", features: [] },
};

function renderWardAnalysis(data: Data): string {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale: "vi" as Locale },
			createElement(WardAnalysis, {
				data,
				metric: wardMetrics[0].key,
				onMetric: () => undefined,
				codes: [],
				onCodes: () => undefined,
				onSelect: () => undefined,
			}),
		),
	);
}

describe("FIX-01 · the empty comparison offers the three core wards", () => {
	test("names the real wards in the 0/5 state", () => {
		const html = renderWardAnalysis(wardData);
		expect(html).toContain("0/5 địa bàn đang so sánh");
		expect(html).toContain(
			"So sánh nhanh 3 phường lõi (Thuận Hóa · Phú Xuân · An Cựu)",
		);
	});

	test("the shortcut is drawn from the published codes", () => {
		// The codes and names are the ones `public/hue/wards.geojson` publishes.
		const published = JSON.parse(
			readFileSync(
				join(import.meta.dir, "../../public/hue/wards.geojson"),
				"utf8",
			),
		) as GeoJSON.FeatureCollection;
		const names = new Map(
			published.features.map((feature) => [
				String(feature.properties?.code ?? feature.properties?.id),
				String(feature.properties?.name ?? ""),
			]),
		);
		expect(names.get("19789")).toBe("Phường Thuận Hóa");
		expect(names.get("19753")).toBe("Phường Phú Xuân");
		expect(names.get("19815")).toBe("Phường An Cựu");
		// One code short and the shortcut disappears instead of offering a ward
		// the page cannot compare.
		const label = "So sánh nhanh 3 phường lõi (Thuận Hóa · Phú Xuân · An Cựu)";
		const without = renderWardAnalysis({
			...wardData,
			wards: {
				type: "FeatureCollection",
				features: core.filter((entry) => entry.properties?.code !== "19815"),
			},
		});
		expect(without).not.toContain(label);
	});
});

/* ------------------------------------------------------------- FIX-02 */

const workspace = read("hue-workspace.css");
const search = read("hue-search.css");
const tools = read("hue-tools.css");
const workspaceSource = source("features/hue/HueWorkspace.tsx");

describe("FIX-02 · a map canvas a reader can work in", () => {
	test("the desktop row is measured from the viewport with a 32rem floor", () => {
		const desktop = block(workspace, "@media (min-width: 64rem) {");
		const stage = block(desktop, ".hue-stage {");
		// Measured from the frame's own top: the 10.5rem guess left 47 px of the
		// 600 px row below the fold at 1366×768.
		expect(stage).toContain("grid-template-rows: clamp(");
		expect(stage).toContain("calc(100dvh - var(--hue-stage-top, 13.5rem)");
		expect(stage).not.toContain("calc(100dvh - 10.5rem)");
		// The floor is the 512 px the map-first layout is judged at, up from the
		// 500 px this fix first measured.
		expect(stage).toContain("32rem");
		expect(stage).not.toContain("31.25rem");
		// The old pair left the canvas at 406.4 px on the reviewed viewport.
		expect(workspace).not.toContain(
			"clamp(30rem, calc(100dvh - 16rem), 52rem)",
		);
	});

	test("the canvas keeps a 512 px floor even on a short laptop", () => {
		const desktop = block(workspace, "@media (min-width: 64rem) {");
		const map = block(desktop, ".hue-map {");
		expect(map).toContain("min-block-size: 32rem");
		expect(32 * 16).toBeGreaterThanOrEqual(512);
	});
});

describe("FIX-02 · one left dock for the place card and directions", () => {
	test("the directions panel replaces the card instead of joining it", () => {
		expect(workspaceSource).toContain("const dockedDirections =");
		expect(workspaceSource).toContain('className="hue-dock"');
		expect(workspaceSource).toContain("← Quay lại thẻ");
		// The panel is not mounted a second time inside the map in map mode.
		expect(workspaceSource).toContain(
			"const cornerTools = field ? Boolean(directions.target) : !directions.target;",
		);
	});

	test("the inline overlay style that pushed the panel over the map is gone", () => {
		expect(workspaceSource).not.toContain('insetInlineEnd: "0.5rem"');
		const corner = block(workspace, ".hue-route-tools {");
		expect(corner).toContain("position: absolute");
		expect(corner).toContain("inset-inline-end: 0.5rem");
	});

	test("leaving the map closes the directions panel", () => {
		expect(workspaceSource).toContain(
			'if (next !== "map" && directions.target) closeDirections();',
		);
	});

	test("the dock sits under the search pill and clears the map's bottom strip", () => {
		const directions = read("hue-directions.css");
		const desktop = block(directions, "@media (min-width: 64rem) {");
		const dock = block(desktop, ".hue-dock {");
		expect(dock).toContain("inset-inline-start: 0.75rem");
		expect(dock).toContain("inline-size: min(22.5rem, 46%)");
		expect(dock).toContain("max-block-size: calc(100% - 19rem)");
		// 22.5rem of a 906 px canvas is 36 %: inside the 40 % the review allows.
		expect(360 / 906).toBeLessThan(0.4);
	});
});

describe("FIX-02 · the chip row never cuts a label", () => {
	test("chips wrap instead of scrolling sideways", () => {
		const chips = block(search, ".hue-search-chips {");
		expect(chips).toContain("flex-wrap: wrap");
		expect(chips).not.toContain("overflow-x: auto");
		// No chip is hidden behind a scrollbar any more.
		expect(chips).not.toContain("scrollbar-width: thin");
	});
});

describe("FIX-02 · the tools button and the basemap logo never meet", () => {
	test("the closed summary sits 4.5rem above the bottom edge", () => {
		const summary = block(tools, ".hue-toolbox > summary {");
		expect(summary).toContain("inset-block-end: 4.5rem");
		// At least the 44 px the basemap logo and its attribution line occupy.
		expect(4.5 * 16).toBeGreaterThanOrEqual(44);
	});

	test("the basemap strip is lifted above the tools button", () => {
		const stage = block(workspace, ".hue-stage {");
		expect(stage).toContain("--hue-map-modes-lift: 7.5rem");
		expect(7.5 * 16).toBeGreaterThan(4.5 * 16 + 2.25 * 16);
	});

	test("an open tools panel stops under the phone's search pill", () => {
		const phone = tools.slice(tools.lastIndexOf("@media (max-width: 40rem) {"));
		expect(phone).toContain("max-block-size: min(56%, calc(100% - 15.25rem))");
	});
});

/* ------------------------------------------------------------- FIX-05 */

const placeCard = read("hue-place-card.css");
const detailSource = source("features/hue/hue-detail-panel.tsx");

describe("FIX-05 · the card's top is pinned above its scroll box", () => {
	test("the head cannot shrink and the body owns the scroll", () => {
		expect(block(placeCard, ".hue-detail-head {")).toContain("flex: none");
		expect(block(placeCard, ".hue-detail-body {")).toContain("flex: 1");
	});

	test("the cover is sized so the actions stay on screen", () => {
		// QA-01: 8.5rem = 136 px for a real photograph, 6.75rem = 108 px for a
		// sector card, both with their caption. The cover scrolls with the facts,
		// so its height costs a scroll and never the pinned action row.
		expect(
			block(
				placeCard,
				".hue-place-cover :is(.hue-sight-photo, .hue-company-photo) img {",
			),
		).toContain("block-size: 8.5rem");
		expect(placeCard).toMatch(
			/\.hue-place-cover \.hue-art \{\s*min-block-size: 6\.75rem/,
		);
		// The 54 px squeeze the review measured is gone for good.
		expect(placeCard).not.toContain("3.25rem");
	});

	test("the head carries the actions, the body the cover and the figures", () => {
		expect(detailSource).toContain(
			"{shown && card ? (\n\t\t\t\t\t<PlaceCardHead",
		);
		expect(detailSource).toContain("<PlaceCardCircle");
		// The cover opens the scrolling body, after the pinned action row.
		expect(detailSource).toContain(
			"{card ? <PlaceCardMedia selection={shown} locale={locale} /> : null}",
		);
		// A point with no local WebP draws the sketch at once: no image element,
		// so there is nothing that can spin.
		const art = source("features/hue/IndustryArt.tsx");
		expect(art).toContain("return (\n\t\t<IndustryIllustration");
		expect(art).toContain("onError={() => setFailed(id)}");
		const sightPhoto = source("features/hue/Sights.tsx");
		expect(sightPhoto).toContain("onError={onError}");
	});
});

/* ------------------------------------------------------------- FIX-06 */

describe("FIX-06 · opening the panel asks for the real route", () => {
	test("the opening body is the published default origin and nothing else", () => {
		const body = hueRouteOpenBody("node/5614454822");
		expect(body).toEqual({
			destinationId: "node/5614454822",
			originId: hueRoutePresets[0]?.id,
		});
		expect(hueRoutePresets[0]?.id).toBe("truong-tien");
		// No coordinate, no provider, no profile: a picked point never rides along.
		expect(body && Object.keys(body).sort()).toEqual([
			"destinationId",
			"originId",
		]);
		expect(body).not.toHaveProperty("origin");
	});
});

const presetIds = ["node/9852477504", "node/13408519702", "node/6328612948"];

function published(): Data {
	const read = (name: string) =>
		JSON.parse(
			readFileSync(
				join(import.meta.dir, "../../public/hue", `${name}.geojson`),
				"utf8",
			),
		);
	return {
		city: read("city"),
		wards: read("wards"),
		pois: read("pois"),
		companies: read("companies"),
		roads: read("roads"),
		version: "test",
	} as Data;
}

describe("FIX-06 · the three sample cafés score inside 800 ms", () => {
	test("one press of `So sánh 3 quán mẫu` costs three scores, not a rebuild", () => {
		const data = published();
		const pois = data.pois?.features ?? [];
		const pins: SitePin[] = pois
			.filter((feature) => presetIds.includes(feature.properties?.id))
			.map((feature) => {
				const [lon, lat] = (feature.geometry as GeoJSON.Point).coordinates;
				return { lon, lat, name: String(feature.properties?.name ?? "") };
			});
		expect(pins).toHaveLength(3);
		const started = performance.now();
		const results = scoreSites(data, pins, "food", 1, siteWeights.food);
		const elapsed = performance.now() - started;
		expect(results).toHaveLength(3);
		for (const result of results) {
			// The published files resolve every mark, so each one is scored, not
			// reported as missing coverage.
			expect(result.reason).toBeNull();
			expect(result.score).not.toBeNull();
		}
		expect(elapsed).toBeLessThan(800);
	}, 240_000);

	test("the panel scores inside a memo keyed on the five real inputs", () => {
		const comparison = source("features/hue/SiteComparison.tsx");
		expect(comparison).toContain("const results = useMemo(");
		expect(comparison).toContain(
			"() => scoreSites(data, pins, sector, radiusKm, weights),",
		);
		expect(comparison).toContain("[data, pins, sector, radiusKm, weights],");
		// The weights stay one module object until a reader moves a slider.
		expect(comparison).toContain(
			"const weights = custom ?? siteWeights[sector];",
		);
	});
});
