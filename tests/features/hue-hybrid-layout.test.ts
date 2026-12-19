import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	formatHuePoint,
	hueMapPointOf,
} from "../../src/features/hue/HueMapReadout";
import { workspaceCopy } from "../../src/features/hue/hue-workspace-copy";

/**
 * The map-first hybrid `/hue` frame: the map has to win the first viewport and
 * still keep the place card, the six layer switches and the basemap strip in one
 * reachable layout at 1366×768, 1440×900, 862×698 and 390×844.
 *
 * These tests pin the figures the stylesheet has to prove and the markup that
 * carries them. `tests/e2e/hue-viewport.spec.ts` and `hue-fix-layout.spec.ts`
 * measure the same frame on the real page, and they stay unedited: nothing here
 * may relax a figure they already assert.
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

/** The first of several blocks with this prelude that also holds `first`. */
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

const workspace = read("hue-workspace.css");
/** The desktop block: the map-first frame only exists above 64rem. */
const desktop = block(workspace, "@media (min-width: 64rem) {");
const shell = read("shell.css");
const search = read("hue-search.css");
const modes = read("hue-map-modes.css");
const workspaceSource = source("features/hue/HueWorkspace.tsx");
const headerSource = source("components/SiteHeader.tsx");
const readoutSource = source("features/hue/HueMapReadout.tsx");

/* ------------------------------------------------------- chrome, not map */

describe("unified balanced chrome across routes", () => {
	test("the shell header removes the /hue-only compact split and uses one unified bar", () => {
		expect(headerSource).not.toContain("data-compact");
		expect(headerSource).not.toContain("InvestorChatWidget");
		expect(headerSource).toContain("site-ai-trigger");
		expect(headerSource).toContain('new CustomEvent("hue:open-ai")');
		expect(shell).not.toContain("[data-compact]");

		const desktopHeader = block(shell, "@media (min-width: 72rem) {");
		const inner = block(desktopHeader, ".site-header-inner {");
		expect(pixels(inner, "min-height")[0]).toBeGreaterThanOrEqual(52);
		expect(pixels(inner, "min-height")[0]).toBeLessThanOrEqual(56);

		const plain = rule(shell, ".site-nav .site-nav-link", "min-height: 40px");
		expect(pixels(plain, "min-height")[0]).toBe(40);
		expect(shell).toContain(".site-footer {");
		expect(shell).toContain("@media (max-width: 71.9375rem)");
	});

	test("the hero gives the map its first screen back", () => {
		expect(pixels(block(workspace, ".hue-page {"), "padding")[0]).toBeLessThan(
			12.01,
		);
		const hero = block(workspace, ".hue-hero {");
		// One 40 px row: the old hero stacked a 94.5 px title-and-lede block above
		// the frame, and the lede now sits with the sources it explains.
		expect(hero).toContain("align-items: center");
		expect(pixels(hero, "margin")[0]).toBeLessThanOrEqual(12);
		const row = block(desktop, ".hue-hero {");
		expect(row).toContain("flex-wrap: wrap");
		expect(pixels(row, "min-block-size")[0]).toBeLessThanOrEqual(40);
		// The four published figures sit on that row instead of a paragraph.
		expect(block(workspace, ".hue-hero-counts {")).toContain(
			"font-size: 0.75rem",
		);
	});
});

/* ------------------------------------------------------ the map is the page */

describe("the map fills the first viewport instead of running past it", () => {
	test("the stage is sized from the measured top chrome, not a fixed guess", () => {
		const stage = rule(workspace, ".hue-stage", "grid-template-rows: clamp(");
		expect(stage).toContain("grid-template-rows: clamp(");
		// Measured chrome above the frame, so no part of the canvas hangs below
		// the fold at 1366×768: the 600 px guess left 47 px of it off-screen.
		expect(stage).toContain("100dvh - var(--hue-stage-top, 13.5rem)");
	});

	test("the 512 px canvas floor the map-first layout measures holds", () => {
		// 32rem = 512 px, stricter than the 500 px FIX-02 measured.
		expect(workspace).toContain("min-block-size: 32rem");
		expect(
			pixels(
				rule(workspace, ".hue-stage", "grid-template-rows: clamp("),
				"grid-template-rows",
			),
		).toContain(512);
	});

	test("the sticky columns offset from the measured header", () => {
		const top = "top: calc(var(--hue-header-offset, 5rem) + 0.75rem)";
		for (const selector of [".hue-stage", ".hue-rail"])
			expect(rule(workspace, selector, top)).toContain(top);
	});

	test("the workspace measures the chrome and writes it as one variable", () => {
		expect(workspaceSource).toContain('"--hue-stage-top"');
		expect(workspaceSource).toContain("ResizeObserver");
	});
});

/* --------------------------------------------------------------- rail fold */

describe("the control rail folds away without hiding its own switch", () => {
	test("the fold button is a real disclosure the keyboard can reach", () => {
		expect(workspaceSource).toContain("aria-expanded={!railFolded}");
		expect(workspaceSource).toContain(
			'data-rail={railFolded ? "folded" : "open"}',
		);
		expect(workspaceSource).toContain("hue-rail-fold");
	});

	test("a folded rail leaves the canvas alone and keeps its own switch", () => {
		// Spec §2.2: the six switches are a popover, not a 300 px column, so the
		// stage is the whole row whether the rail is folded or open.
		const layout = block(desktop, '.hue-layout[data-field="false"] {');
		expect(layout).toContain('grid-template-areas: "stage";');
		const rail = block(desktop, '.hue-layout[data-field="false"] .hue-rail {');
		expect(rail).toContain("position: absolute;");
		// The panel leaves the document flow; the switch that reopens it stays.
		expect(workspaceSource).toContain("hidden={railFolded}");
		expect(block(workspace, ".hue-rail-body[hidden] {")).toContain(
			"display: none;",
		);
	});

	test("the strip keeps a reachable target in both directions", () => {
		const fold = block(workspace, ".hue-rail-fold {");
		expect(pixels(fold, "min-block-size")[0]).toBeGreaterThanOrEqual(32);
		expect(pixels(fold, "min-inline-size")[0]).toBeGreaterThanOrEqual(44);
		// A thumb, not a mouse: the phone gets the 44 px target.
		const phone = rule(workspace, "@media (max-width: 37.5rem)", "hue-readout");
		expect(
			pixels(block(phone, ".hue-rail-fold {"), "min-block-size")[0],
		).toBeGreaterThanOrEqual(44);
	});
});

/* ------------------------------------------------------------- phone frame */

describe("the phone frame stacks its overlays instead of piling them up", () => {
	test("the chip row keeps one row and scrolls inside itself", () => {
		const phone = block(search, "@media (max-width: 40rem) {");
		const chips = block(phone, ".hue-search-chips {");
		expect(chips).toContain("flex-wrap: nowrap");
		expect(chips).toContain("overflow-x: auto");
	});

	test("the basemap strip clears the chip row and the coordinate pill", () => {
		// The stage's 7.5rem desktop lift parked the strip under three chip rows
		// at 390 px: it now sits above the pill instead.
		const phone = rule(workspace, "@media (max-width: 37.5rem)", "hue-readout");
		const lift = pixels(block(phone, ".hue-stage {"), "--hue-map-modes-lift");
		expect(lift[0]).toBeGreaterThan(0);
		expect(lift[0]).toBeLessThanOrEqual(96);
	});

	test("every phone map control is a 44 px target", () => {
		const phone = block(search, "@media (max-width: 40rem) {");
		expect(
			pixels(block(phone, ".hue-search-chips button {"), "min-block-size")[0],
		).toBeGreaterThanOrEqual(44);
		const modePhone = block(modes, "@media (max-width: 640px) {");
		expect(
			pixels(block(modePhone, ".hue-map-mode-thumb {"), "block-size")[0],
		).toBeGreaterThanOrEqual(44);
		const workspacePhone = rule(
			workspace,
			"@media (max-width: 37.5rem)",
			"hue-readout",
		);
		expect(
			pixels(block(workspacePhone, ".hue-readout-copy {"), "min-block-size")[0],
		).toBeGreaterThanOrEqual(44);
	});
});

/* ------------------------------------------------------- the coordinate pill */

describe("the live readout is copyable and unambiguous", () => {
	test("prints latitude then longitude at five places, with a dot", () => {
		expect(formatHuePoint({ lng: 107.59091, lat: 16.46371 })).toBe(
			"16.46371, 107.59091",
		);
		// A copy-paste pair never carries a Vietnamese decimal comma.
		expect(formatHuePoint({ lng: 107.6, lat: 16 })).toBe("16.00000, 107.60000");
	});

	test("refuses a point the map cannot name", () => {
		expect(formatHuePoint({ lng: Number.NaN, lat: 16.4 })).toBeNull();
		expect(
			formatHuePoint({ lng: 107.5, lat: Number.POSITIVE_INFINITY }),
		).toBeNull();
		expect(
			formatHuePoint({ lng: 400, lat: 16.4 }),
			"a longitude past the antimeridian is not a place",
		).toBeNull();
	});

	test("reads the map centre and the pointer from one MapLibre shape", () => {
		expect(hueMapPointOf({ lngLat: { lng: 107.58, lat: 16.46 } })).toEqual({
			lng: 107.58,
			lat: 16.46,
		});
		expect(hueMapPointOf({ lng: 107.58, lat: 16.46 })).toEqual({
			lng: 107.58,
			lat: 16.46,
		});
		expect(hueMapPointOf(null)).toBeNull();
	});

	test("names the latitude, the longitude and which of the two is live", () => {
		for (const locale of ["vi", "en"] as const) {
			const readout = workspaceCopy[locale].readout;
			expect(readout.axis).toContain("{lat}");
			expect(readout.axis).toContain("{lon}");
			for (const key of ["center", "cursor", "copy", "copied"] as const)
				expect(readout[key]).not.toBe("");
		}
		expect(workspaceCopy.vi.readout.center).not.toBe(
			workspaceCopy.en.readout.center,
		);
	});

	test("the pill copies what it shows and announces the copy", () => {
		expect(readoutSource).toContain("clipboard.writeText");
		expect(readoutSource).toContain('role="status"');
		expect(readoutSource).toContain("data-source");
		// The pair is one selectable run, so a failed clipboard still copies.
		expect(block(workspace, ".hue-readout-value {")).toContain(
			"user-select: all",
		);
		expect(workspaceSource).toContain("<HueMapReadout");
	});
});
