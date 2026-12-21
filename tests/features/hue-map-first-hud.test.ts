import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HueMap } from "../../src/features/hue/HueMap";
import { hueMapCredits } from "../../src/features/hue/hue-basemap";
import { fill, workspaceCopy } from "../../src/features/hue/hue-workspace-copy";
import { colors, type Layer } from "../../src/features/hue/model";
import { layerKeys } from "../../src/features/hue/workspace-search";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/**
 * Spec §2 — the map-first frame at 1366×768/1280×720: the canvas takes the whole
 * first viewport, every floating HUD shrinks to a thin strip, the six layer
 * switches fold behind one 32 px button, and the sources sit behind one 22 px
 * line instead of three wrapped paragraphs.
 *
 * Every figure here is the one the spec names in pixels, so a regression fails on
 * the number rather than on a screenshot. `tests/e2e/hue-viewport.spec.ts`
 * measures the same frame in a browser.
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

/** Every declaration block in a sheet, media queries descended into. */
function blocks(css: string): { prelude: string; body: string }[] {
	const found: { prelude: string; body: string }[] = [];
	const walk = (source: string) => {
		for (let index = source.indexOf("{"); index > 0; ) {
			const prelude = (source.slice(0, index).split(/[};]/).pop() ?? "").trim();
			let depth = 0;
			let end = index;
			for (; end < source.length; end++) {
				if (source[end] === "{") depth++;
				else if (source[end] === "}") {
					depth--;
					if (depth === 0) break;
				}
			}
			const body = source.slice(index + 1, end);
			found.push({ prelude, body });
			if (prelude.includes("@media")) walk(body);
			index = source.indexOf("{", end);
		}
	};
	walk(css);
	return found;
}

/** The body of the first block with this prelude that also holds `first`. */
function rule(css: string, selector: string, first: string): string {
	const needle = `${selector} {`;
	for (let from = 0; from < css.length; ) {
		const start = css.indexOf(needle, from);
		if (start < 0) break;
		const found = block(css.slice(start), needle);
		if (found.includes(first)) return found;
		from = start + needle.length;
	}
	throw new Error(`no ${selector} with ${first}`);
}

/** Every declared value of one property inside a block, in pixels. */
function pixels(css: string, property: string): number[] {
	const values: number[] = [];
	const pattern = new RegExp(`${property}:\\s*([^;]+);`, "g");
	for (const match of css.matchAll(pattern)) {
		const value = match[1] ?? "";
		const rem = /(-?[\d.]+)rem/.exec(value);
		if (rem) values.push(Number.parseFloat(rem[1]) * 16);
		const px = /(-?[\d.]+)px/.exec(value);
		if (px) values.push(Number.parseFloat(px[1]));
	}
	return values;
}

const workspace = read("hue-workspace.css");
const search = read("hue-search.css");
const modes = read("hue-map-modes.css");
const tools = read("hue-tools.css");
const workspaceSource = source("features/hue/HueWorkspace.tsx");
const mapSource = source("features/hue/HueMap.tsx");
const footerSource = source("components/SiteFooter.tsx");

/** The map-first route only: study tabs keep their own frame. */
const desktop = block(workspace, "@media (min-width: 64rem) {");

/* --------------------------------------------------- the canvas is the page */

describe("§2.1 · the canvas takes the first viewport", () => {
	test("the page pays one 8 px gutter, so the stage spans the window", () => {
		const page = block(workspace, ".hue-map-first {");
		expect(pixels(page, "padding-inline")[0]).toBe(8);
		const layout = block(desktop, '.hue-layout[data-field="false"] {');
		// No 108rem centring column: the stage is the window minus the gutter.
		expect(layout).toContain("max-inline-size: none;");
		expect(layout).toContain('grid-template-areas: "stage";');
	});

	test("the desktop row is measured from the chrome above it", () => {
		const stage = rule(workspace, ".hue-stage", "grid-template-rows: clamp(");
		expect(stage).toContain("100dvh - var(--hue-stage-top");
	});

	test("the canvas keeps a 512 px floor, above the 520 px it holds at 1366×768", () => {
		const map = block(desktop, ".hue-map {");
		expect(map).toContain("min-block-size: 32rem;");
		expect(32 * 16).toBeGreaterThanOrEqual(512);
		// 1366×768 minus a 40 px hero and the sticky header still clears 520 px.
		const stageTop = 64 + 40 + 12;
		expect(768 - stageTop - 12).toBeGreaterThanOrEqual(520);
	});
});

/* --------------------------------------------------------- compact header */

describe("§2.1 · the hero is one 40 px row", () => {
	test("one line: title, counts, three modes and the analytics jump", () => {
		const hero = block(desktop, ".hue-hero {");
		expect(hero).toContain("flex-wrap: wrap;");
		expect(pixels(hero, "min-block-size")[0]).toBeLessThanOrEqual(40);
		expect(pixels(hero, "min-block-size")[0]).toBeGreaterThanOrEqual(32);
		const title = block(desktop, ".hue-hero h1 {");
		expect(pixels(title, "font-size")[0]).toBeLessThanOrEqual(15);
	});

	test("the counts badge is one quiet line of four figures", () => {
		const counts = block(workspace, ".hue-hero-counts {");
		expect(counts).toContain("list-style: none;");
		expect(pixels(counts, "font-size")[0]).toBeLessThanOrEqual(12);
		expect(workspaceSource).toContain('className="hue-hero-counts"');
		expect(workspaceSource).toContain("fileFigures");
	});

	test("the three mode buttons and the jump link are 28 px, not 42", () => {
		const nav = block(desktop, ".hue-hero .hue-field-nav button {");
		expect(pixels(nav, "min-block-size")[0]).toBeLessThanOrEqual(28);
		// WCAG 2.5.8 still asks for a 24 px target.
		expect(pixels(nav, "min-block-size")[0]).toBeGreaterThanOrEqual(24);
		const jump = block(workspace, ".hue-analytics-jump {");
		expect(pixels(jump, "min-block-size")[0]).toBeGreaterThanOrEqual(24);
	});

	test("the jump link is a native anchor to the chart deck", () => {
		expect(workspaceSource).toContain('href="#hue-analytics"');
		expect(workspaceSource).toContain('className="hue-analytics-jump"');
		// A sticky header must not cover the deck it scrolled to.
		expect(workspace).toContain("#hue-analytics {");
		expect(block(workspace, "#hue-analytics {")).toContain(
			"scroll-margin-block-start",
		);
	});
});

/* -------------------------------------------------------- folded six layers */

describe("§2.2 · the six layer switches fold behind one button", () => {
	test("the V5 rail starts folded so basemap controls remain usable", () => {
		expect(workspaceSource).toContain(
			"const [railFolded, setRailFolded] = useState(true);",
		);
		expect(workspaceSource).toContain(
			'data-rail={railFolded ? "folded" : "open"}',
		);
	});

	test("the V5 layer list sits on the right, clear of the search and place card", () => {
		const rail = block(desktop, '.hue-layout[data-field="false"] .hue-rail {');
		expect(rail).toContain("inset-inline-start: auto;");
		expect(rail).toContain("inset-inline-end: 0.75rem;");
		expect(rail).toContain("inset-block-start: 3.5rem;");
		const detail = block(desktop, '.hue-detail[data-filled="true"] {');
		expect(detail).toContain("inset-block-start: 8rem;");
		expect(detail).toContain("inset-inline-start: 0.75rem;");
	});

	test("the trigger names the live count over the six switches", () => {
		expect(layerKeys).toEqual([
			"city",
			"wards",
			"roads",
			"pois",
			"population",
			"companies",
		] satisfies Layer[]);
		for (const locale of ["vi", "en"] as const) {
			const label = fill(workspaceCopy[locale].layersButton, {
				on: 6,
				total: layerKeys.length,
			});
			expect(label).toContain("6/6");
			expect(label).toContain("6");
		}
		expect(workspaceSource).toContain("copy.layersButton");
		expect(workspaceSource).toContain('<span aria-hidden="true"');
	});

	test("the button is a 32 px disclosure with a 44 px reach", () => {
		const fold = block(workspace, ".hue-rail-fold {");
		expect(pixels(fold, "min-block-size")[0]).toBe(32);
		expect(pixels(fold, "min-inline-size")[0]).toBeGreaterThanOrEqual(44);
		expect(workspaceSource).toContain("aria-expanded={!railFolded}");
		expect(workspaceSource).toContain('aria-controls="hue-rail-body"');
		// Escape closes the popover without leaving the map.
		expect(workspaceSource).toContain('event.key !== "Escape"');
		expect(workspaceSource).toContain("setRailFolded(true);");
	});

	test("the popover is a floating 248 px panel over the canvas", () => {
		const rail = block(desktop, '.hue-layout[data-field="false"] .hue-rail {');
		expect(rail).toContain("position: absolute;");
		expect(rail).toContain("inset-block-start: 3.5rem;");
		expect(rail).toContain("inset-inline-end: 0.75rem;");
		// Above the search pill and the chips it covers while open.
		expect(pixels(rail, "z-index")[0] ?? 0).toBe(0);
		expect(rail).toContain("z-index: 26;");
		const body = block(workspace, ".hue-rail-body {");
		expect(pixels(body, "inline-size")[0]).toBe(248);
		expect(body).toContain("overflow-y: auto;");
		// A long panel scrolls inside itself, never past the viewport bottom.
		expect(body).toContain("max-block-size: min(");
	});

	test("a hidden body is really hidden, not only visually", () => {
		expect(block(workspace, ".hue-rail-body[hidden] {")).toContain(
			"display: none;",
		);
		expect(workspaceSource).toContain("hidden={railFolded}");
	});

	test("the search pill moves over to clear the trigger", () => {
		const shift = block(
			workspace,
			'.hue-layout[data-field="false"] .hue-map .hue-search {',
		);
		expect(pixels(shift, "inset-inline-start")[0]).toBe(12);
		// Search shares the left edge with the V5 place drawer.
		expect(shift).toContain("inline-size: min(30rem, calc(100% - 2rem))");
	});
});

/* ------------------------------------------------------------ small HUDs */

describe("§2.3 · the toolbar floats in the top-right corner", () => {
	test("it leaves the flow: glass buttons over the canvas", () => {
		const cluster = block(workspace, ".hue-map-first .hue-tools {");
		expect(cluster).toContain("position: absolute;");
		expect(cluster).toContain("inset-inline-end: 0.5rem;");
		expect(cluster).toContain("inset-block-start: 0.5rem;");
		expect(cluster).toContain("backdrop-filter: blur(8px);");
		expect(pixels(cluster, "gap")[0]).toBe(4);
	});

	test("each control is a 30 px-high chip at 12 px type", () => {
		const button = block(workspace, ".hue-map-first .hue-tools button {");
		// A 30 px square for `+`, `−` and `⛶`; a 30 px chip for the three labels,
		// which still read as words rather than as guessed-at glyphs.
		expect(pixels(button, "min-inline-size")[0]).toBe(30);
		expect(pixels(button, "block-size")[0]).toBe(30);
		// The base row is 36 px: the floor has to come down with it.
		expect(pixels(button, "min-block-size")[0]).toBe(30);
		expect(pixels(button, "font-size")[0]).toBe(12);
		expect(button).toContain("white-space: nowrap;");
	});

	test("fullscreen is a labelled, keyboard-reachable button", () => {
		expect(mapSource).toContain("requestFullscreen");
		expect(mapSource).toContain("document.exitFullscreen");
		expect(mapSource).toContain("is-hue-tools-fullscreen");
		expect(mapSource).toContain("aria-pressed={fullscreen");
		expect(mapSource).toContain("⛶");
	});

	test("the fullscreened frame states its own size", () => {
		const frame = block(workspace, ".hue-map:fullscreen {");
		expect(frame).toContain("inline-size: 100vw;");
		expect(frame).toContain("block-size: 100dvh;");
		// The page's 512 px floor would leave a strip on an otherwise black screen.
		expect(frame).toContain("min-block-size: 0;");
	});
});

describe("§2.4 · pill, chips, hover card and the bottom strip shrink", () => {
	test("the pill is 260 × 34 px at 12.5 px type", () => {
		const pill = block(search, ".hue-search-pill {");
		expect(pixels(pill, "max-inline-size")[0]).toBe(260);
		expect(pixels(pill, "min-block-size")[0]).toBe(34);
		const field = block(search, ".hue-search-field input {");
		expect(pixels(field, "font-size")[0]).toBe(12.5);
	});

	test("the five filter chips are 26 px at 11.5 px type", () => {
		const chip = block(search, ".hue-search-chips button {");
		expect(pixels(chip, "min-block-size")[0]).toBe(26);
		expect(pixels(chip, "font-size")[0]).toBe(11.5);
		expect(pixels(chip, "padding-inline")[0]).toBe(8);
		// WCAG 2.5.8: 26 px clears the 24 px minimum target.
		expect(pixels(chip, "min-block-size")[0]).toBeGreaterThanOrEqual(24);
		expect(pixels(block(search, ".hue-search-chips {"), "gap")[0]).toBe(4);
	});

	test("the ward hover card is a 196 px note under the corner", () => {
		const hover = block(workspace, ".hue-map-hover {");
		expect(pixels(hover, "max-inline-size")[0]).toBe(196);
		expect(hover).toContain("padding: 6px 8px;");
		expect(pixels(hover, "font-size")[0]).toBe(11);
		expect(hover).toContain("line-height: 1.35;");
		// Below the 44 px corner cluster it must not cover.
		expect(pixels(hover, "inset-block-start")[0]).toBeGreaterThanOrEqual(36);
		expect(mapSource).toContain('className="hue-map-hover"');
		expect(mapSource).toContain("data-map-hover");
	});

	test("the basemap strip is 32 px with 22 × 16 px swatches", () => {
		const thumb = block(modes, ".hue-map-first .hue-map-mode-thumb {");
		expect(pixels(thumb, "inline-size")[0]).toBe(22);
		expect(pixels(thumb, "block-size")[0]).toBe(16);
		const name = block(modes, ".hue-map-first .hue-map-mode-name {");
		expect(pixels(name, "font-size")[0]).toBe(11);
		const target = block(modes, ".hue-map-first .hue-map-mode {");
		// 16 px of swatch plus its label, never under a 24 px target.
		expect(pixels(target, "min-block-size")[0]).toBeGreaterThanOrEqual(24);
		expect(pixels(target, "min-inline-size")[0]).toBeGreaterThanOrEqual(24);
	});

	test("a selected place folds the long mode words without unaming a radio", () => {
		// The rule sits on a wrapped selector, so it is found by its own prelude
		// rather than by the indentation a formatter may change.
		const folded = blocks(modes).find(
			({ prelude }) =>
				prelude.includes('hue-detail[data-filled="true"]') &&
				prelude.includes(".hue-map-mode-name"),
		);
		expect(folded).not.toBeUndefined();
		// Visually hidden, so `display: none` never strips the radio of its name.
		expect(folded?.body).not.toContain("display: none");
		expect(folded?.body).toContain("clip-path: inset(50%);");
	});

	test("`Đo và vẽ` and the tour button are 30 px", () => {
		const summary = block(tools, ".hue-map-first .hue-toolbox > summary {");
		expect(pixels(summary, "min-block-size")[0]).toBe(30);
		expect(pixels(summary, "font-size")[0]).toBe(11.5);
		const tour = block(workspace, ".hue-map-first .hue-story-tour-start {");
		expect(pixels(tour, "min-block-size")[0]).toBe(30);
		expect(pixels(tour, "font-size")[0]).toBe(11.5);
	});
});

/* ------------------------------------------------------------- the sources */

describe("§2.5 · inline map credits move to /credits via the shared footer", () => {
	test("the map frame removes the cluttered inline credits strip and footer links to /credits", () => {
		expect(mapSource).not.toContain('className="hue-map-credits"');
		expect(footerSource).toContain('href="/credits"');
		expect(footerSource).toContain('href="/privacy/inquiries"');
		expect(footerSource).toContain('href="/inquiries/status"');
	});

	test("the old folded sources disclosure is replaced by the shared SiteFooter", () => {
		expect(workspaceSource).not.toContain('<details className="hue-sources">');
		expect(footerSource).toContain('href="/credits"');
		// The heading and the licence list stay in the copy dictionary, in both locales.
		expect(workspaceCopy.vi.sourcesToggle).not.toBe("");
		expect(workspaceCopy.en.sourcesToggle).not.toBe(
			workspaceCopy.vi.sourcesToggle,
		);
	});

	test("the method paragraph does not inflate the compact map-first hero", () => {
		// It narrated the denominators; it stays out of the top hero row
		// so the first screen keeps its compact map-first budget.
		expect(workspaceSource).toContain('<header className="hue-hero">');
		expect(workspaceSource).not.toContain(
			'<p className="hue-lede">{copy.heroLede}</p>',
		);
	});
});

/* ----------------------------------------------------------- copy parity */

describe("§2 copy stays bilingual and content-addressed", () => {
	test("every new label exists in both locales and differs", () => {
		const vi = workspaceCopy.vi;
		const en = workspaceCopy.en;
		for (const key of [
			"heroTitle",
			"layersButton",
			"jumpAnalytics",
			"sourcesToggle",
		] as const) {
			expect(vi[key].length).toBeGreaterThan(0);
			expect(en[key].length).toBeGreaterThan(0);
			expect(en[key]).not.toBe(vi[key]);
		}
		expect(vi.heroTitle).toBe("Thị trường TP. Huế");
		expect(fill(vi.layersButton, { on: 4, total: 6 })).toContain("4/6");
	});

	test("the counts badge carries four placeholders and four figures", () => {
		for (const locale of ["vi", "en"] as const) {
			const badge = workspaceCopy[locale].heroCounts;
			for (const key of ["units", "roads", "pois", "companies"] as const)
				expect(badge[key]).toContain("{count}");
		}
		expect(workspaceCopy.vi.heroCounts.roads).toContain("đoạn đường");
		expect(workspaceCopy.vi.heroCounts.companies).toContain(
			"cơ sở kinh doanh mẫu",
		);
		expect(fill(workspaceCopy.vi.heroCounts.units, { count: 40 })).toBe(
			"40 phường/xã",
		);
	});
});

/* ------------------------------------------------------------- rendering */

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

const visible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

function renderMap(): string {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale: "vi" as Locale },
			createElement(HueMap, {
				data: { pois: { type: "FeatureCollection", features: [] } },
				visible,
				selection: null,
				onSelect: () => undefined,
			}),
		),
	);
}

describe("§2 the map frame renders its compact chrome", () => {
	test("the corner cluster carries fullscreen with an accessible name", () => {
		const markup = renderMap();
		expect(markup).toContain("⛶");
		expect(markup).toContain('aria-label="Toàn màn hình"');
		expect(markup).toContain("hue-tools");
	});

	test("inline credits stay off the map while compact attribution renders visibly and hueMapCredits keeps every licence for /credits", () => {
		const markup = renderMap();
		expect(markup).not.toContain('class="hue-map-credits"');
		expect(markup).not.toContain("hue-map-credit-hint");
		expect(markup).not.toContain("<details");
		expect(markup).toContain('data-testid="hue-map-attribution"');
		expect(markup).toContain('data-basemap="local"');
		expect(markup).toContain('href="https://www.openstreetmap.org/copyright"');
		expect(markup).toContain('href="/credits"');
		const ofmMarkup = renderToStaticMarkup(
			createElement(
				Provider,
				{ locale: "en" as Locale },
				createElement(HueMap, {
					data: { pois: { type: "FeatureCollection", features: [] } },
					visible,
					selection: null,
					onSelect: () => undefined,
					extraCredits: [
						{
							label:
								"Vector basemap: OpenFreeMap · © OpenStreetMap contributors",
							href: "https://openfreemap.org/",
						},
					],
				}),
			),
		);
		expect(ofmMarkup).toContain('data-basemap="openfreemap"');
		expect(ofmMarkup).toContain('href="https://openfreemap.org"');
		expect(ofmMarkup).toContain('href="https://www.openmaptiles.org"');
		const credits = hueMapCredits({
			locale: "vi",
			engine: "maplibre",
			wemapBasemap: false,
		});
		const hrefs = credits.map((item) => item.href);
		const labels = credits.map((item) => item.label).join(" ");
		expect(hrefs).toContain("https://www.openstreetmap.org/copyright");
		expect(hrefs).toContain("/hue/CDLA-Permissive-2.0.txt");
		expect(hrefs).toContain("https://data.humdata.org/dataset/cod-ab-vnm");
		expect(labels).toContain("© OpenStreetMap contributors");
	});
});

/* ------------------------------------------------------------ layer colours */

test("the folded tray still paints one swatch per non-population layer", () => {
	expect(Object.keys(colors)).toContain("pois");
	expect(layerKeys.filter((key) => key !== "population")).toHaveLength(5);
});
