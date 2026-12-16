import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	HueDetailPanel,
	nearestSheetSize,
	sheetCeiling,
	sheetHeight,
	stepSheet,
	unobstructedCollapse,
} from "../../src/features/hue/hue-detail-panel";
import type { SheetSize } from "../../src/features/hue/hue-workspace-copy";
import type { Data, Layer, Selection } from "../../src/features/hue/model";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/**
 * Huế detail panel layout contract.
 *
 * The live baseline (70bbeb9) measured the fixed sheet sliding behind the
 * sticky shell header: a full sheet starts 32.4 px above the header's bottom
 * edge at 862×698 and 14.9 px at 390×844, because the stylesheet assumed a
 * 4.5rem header while the real one is 6.07rem (1366 wide) to 6.76rem (narrow).
 * These tests pin the arithmetic and the stylesheet rules that fix it.
 */

/** Sticky header heights measured live at each verified viewport. */
const headerAt = {
	"1366x768": 97.2,
	"862x698": 108.2,
	"390x844": 108.2,
} as const;

/** `.hue-detail[data-filled="true"]` keeps a half-rem gap above the bottom. */
const bottomGap = 8;

/** The sheet's top edge once it is drawn at `size`. */
function sheetTop(size: SheetSize, viewportHeight: number, header: number) {
	return viewportHeight - bottomGap - sheetHeight(size, viewportHeight, header);
}

const css = readFileSync(
	join(import.meta.dir, "../../src/app/styles/hue-workspace.css"),
	"utf8",
);

/** The body of the first block whose prelude starts with `needle`. */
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

const ward: GeoJSON.Feature = {
	type: "Feature",
	geometry: { type: "Polygon", coordinates: [] },
	properties: {
		id: "19774",
		name: "Phường Kim Long",
		code: "19774",
		areaKm2: 3.4,
		population: 39_931,
	},
};

const collections: Data = {
	wards: { type: "FeatureCollection", features: [ward] },
	pois: { type: "FeatureCollection", features: [] },
	companies: { type: "FeatureCollection", features: [] },
	roads: { type: "FeatureCollection", features: [] },
};

const visible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

function render(
	locale: Locale,
	selection: Selection | null,
	sheet: SheetSize = "half",
): string {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale },
			createElement(HueDetailPanel, {
				selection,
				visible,
				collections,
				points: collections,
				wardFilters: {
					admin: "all",
					codes: [],
					bins: [],
					metric: "population",
					binMode: "equal",
					binCount: 4,
					opacity: 0.35,
				} as never,
				sheet,
				onSheet: () => undefined,
				onClear: () => undefined,
				unobstructed: false,
			}),
		),
	);
}

describe("sheet heights against the real header", () => {
	test("a full sheet starts below the header at every verified viewport", () => {
		for (const [view, header] of Object.entries(headerAt)) {
			const height = Number(view.split("x")[1]);
			expect(
				sheetTop("full", height, header),
				`${view} full sheet top`,
			).toBeGreaterThanOrEqual(header);
		}
	});

	test("leaves the same gap under the header as the stylesheet does", () => {
		// height - header - (bottom gap + clearance)
		expect(sheetCeiling(698, 108.2)).toBeCloseTo(698 - 108.2 - 16, 5);
		expect(sheetHeight("full", 862 * 0 + 698, 108.2)).toBeCloseTo(
			sheetCeiling(698, 108.2),
			5,
		);
		expect(sheetTop("full", 698, 108.2)).toBeCloseTo(108.2 + 8, 5);
		expect(sheetTop("full", 844, 108.2)).toBeCloseTo(108.2 + 8, 5);
	});

	test("a half sheet also stays clear of the header", () => {
		for (const [view, header] of Object.entries(headerAt)) {
			const height = Number(view.split("x")[1]);
			expect(
				sheetTop("half", height, header),
				`${view} half sheet top`,
			).toBeGreaterThanOrEqual(header);
		}
	});

	test("a short viewport never pays for a taller ceiling than it has", () => {
		expect(sheetCeiling(400, 108.2)).toBeCloseTo(400 - 108.2 - 16, 5);
		expect(sheetHeight("full", 400, 0)).toBe(336);
		expect(sheetHeight("half", 400, 108.2)).toBeLessThanOrEqual(
			sheetCeiling(400, 108.2),
		);
	});

	test("keeps the unmeasured default so the first paint is unchanged", () => {
		expect(sheetHeight("collapsed", 844)).toBe(184);
		expect(sheetHeight("half", 844)).toBeCloseTo(362.92, 1);
		expect(sheetHeight("full", 844)).toBeCloseTo(742.72, 1);
		expect(sheetHeight("full", 768)).toBeCloseTo(675.84, 1);
	});

	test("snaps a dragged sheet to the header-aware full size", () => {
		const full = sheetHeight("full", 698, 108.2);
		expect(nearestSheetSize(full - 4, 698, 108.2)).toBe("full");
		expect(nearestSheetSize(full * 0.5, 698, 108.2)).toBe("half");
		expect(nearestSheetSize(120, 698, 108.2)).toBe("collapsed");
	});

	test("keeps the three sizes in order", () => {
		expect(stepSheet("collapsed", 1)).toBe("half");
		expect(stepSheet("full", -1)).toBe("half");
	});
});

describe("the sheet steps aside once the map is behind the header", () => {
	test("collapses only after the whole map scrolled under the header", () => {
		expect(unobstructedCollapse(108, 108.2)).toBe(true);
		expect(unobstructedCollapse(-400, 108.2)).toBe(true);
		expect(unobstructedCollapse(400, 108.2)).toBe(false);
		expect(unobstructedCollapse(null, 108.2)).toBe(false);
	});
});

describe("detail panel markup", () => {
	const selection: Selection = { dataset: "wards", feature: ward };

	test("stays a labelled live region so a map pick is announced", () => {
		const html = render("vi", selection);
		expect(html).toContain('aria-labelledby="hue-detail-heading"');
		expect(html).toContain('aria-live="polite"');
		expect(html).toContain('id="hue-detail-heading"');
		expect(html).toContain('data-filled="true"');
	});

	test("offers one keyboard-operable resize control with its size named", () => {
		const half = render("vi", selection, "half");
		expect(half).toContain('class="hue-sheet-handle"');
		expect(half).toContain('aria-controls="hue-detail-body"');
		expect(half).toContain('aria-expanded="true"');
		expect(half).toContain("Một nửa");
		// The handle is a button, so pointer drag and keyboard share one target.
		expect(half).toMatch(/<button[^>]*class="hue-sheet-handle"/);
		const collapsed = render("en", selection, "collapsed");
		expect(collapsed).toContain('aria-expanded="false"');
		expect(collapsed).toContain("Collapsed");
	});

	test("keeps the close control in front of the scrollable body", () => {
		for (const locale of ["vi", "en"] as const) {
			const html = render(locale, selection);
			expect(html.indexOf('class="hue-clear"')).toBeLessThan(
				html.indexOf('id="hue-detail-body"'),
			);
		}
	});
});

describe("stylesheet layout rules", () => {
	test("never gives the detail panel its own map column again", () => {
		const desktop = block(css, "@media (min-width: 64rem) {");
		expect(css).not.toContain('grid-template-areas: "map detail"');
		expect(desktop).toContain('grid-template-areas: "map"');
		// The map fills the stage; the card floats over its left edge.
		expect(block(desktop, '.hue-detail[data-filled="true"] {')).toContain(
			"position: absolute",
		);
		expect(block(desktop, '.hue-detail[data-filled="true"] {')).toContain(
			"inline-size: min(22.5rem",
		);
	});

	test("keeps the floating card off the middle of the map", () => {
		const desktop = block(css, "@media (min-width: 64rem) {");
		const card = block(desktop, '.hue-detail[data-filled="true"] {');
		expect(card).toContain("inset-inline-start");
		expect(card).not.toContain("inset-inline: 0");
		// A capped height leaves the map's bottom strip (tools, credits) clear.
		expect(card).toContain("max-block-size");
	});

	test("sizes the fixed sheet from the measured header, not a guess", () => {
		const sheet = block(css, "@media (max-width: 63.999rem) {\n\t/* Phone");
		expect(sheet).toContain("--hue-sheet-ceiling");
		expect(sheet).toContain("var(--hue-header-offset");
		expect(sheet).toContain("env(safe-area-inset-bottom)");
		// The old hard-coded 4.5rem assumption is gone.
		expect(sheet).not.toContain("100dvh - 4.5rem");
	});

	test("scrolls the map clear of the sticky header", () => {
		expect(block(css, ".hue-map {")).toContain(
			"scroll-margin-block-start: calc(var(--hue-header-offset",
		);
		expect(css).not.toContain("scroll-margin-top: 7rem");
	});

	test("stacks the floating card under the map tools on narrow desktops", () => {
		const desktop = block(css, "@media (min-width: 64rem) {");
		// Both overlays open over the card's corner, so they stay on top of it.
		expect(desktop).toContain(".hue-map .hue-tools-panel {");
		expect(block(desktop, ".hue-map .hue-tools-panel {")).toContain(
			"z-index: 21",
		);
	});
});
