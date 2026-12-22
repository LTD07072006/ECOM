import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	type HeritageRailMenu,
	toggleRailMenu,
} from "../../src/features/hue/studies/Heritage";
import { HeritageMap } from "../../src/features/hue/studies/HeritageMap";
import { openingSights } from "../../src/features/hue/studies/heritage-catalog";

/**
 * BUG-01 (HER-02): the "Nguồn bản đồ" popover opened under the page's right
 * rail, so a click in its middle landed on "Toàn Huế". The source menu must
 * paint over the rail, close the tools menu (and be closed by it), and return
 * focus to its trigger on Escape.
 */

const STUDY_DIR = join(import.meta.dir, "../../src/features/hue/studies");
const mapCss = readFileSync(join(STUDY_DIR, "HeritageMap.module.css"), "utf8");
const pageCss = readFileSync(join(STUDY_DIR, "Heritage.module.css"), "utf8");
const mapSource = readFileSync(join(STUDY_DIR, "HeritageMap.tsx"), "utf8");

const escapeRegExp = (value: string) =>
	value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The body of the first block whose prelude is exactly `selector`. */
function block(css: string, selector: string): string {
	const pattern = new RegExp(
		`(?:^|[\\n}])\\s*${escapeRegExp(selector)}\\s*\\{`,
	);
	const match = pattern.exec(css);
	if (!match) throw new Error(`missing ${selector}`);
	const open = css.indexOf("{", match.index);
	let depth = 0;
	for (let index = open; index < css.length; index++) {
		if (css[index] === "{") depth++;
		else if (css[index] === "}") {
			depth--;
			if (depth === 0) return css.slice(open + 1, index);
		}
	}
	throw new Error(`unclosed ${selector}`);
}

function zIndex(css: string, selector: string): number {
	const found = /z-index:\s*(-?\d+)/.exec(block(css, selector));
	if (!found?.[1]) throw new Error(`no z-index in ${selector}`);
	return Number(found[1]);
}

function renderMap(sourceMenuOpen: boolean) {
	return renderToStaticMarkup(
		createElement(HeritageMap, {
			locale: "vi",
			selected: null,
			onSelect: () => {},
			frame: { sights: openingSights, all: false },
			onlineBasemap: false,
			sourceMenuOpen,
			onSourceMenuOpenChange: () => {},
		}),
	);
}

describe("Heritage source and tools rail menus", () => {
	test("opening one rail menu closes the other", () => {
		const cases: [HeritageRailMenu, "tools" | "source", HeritageRailMenu][] = [
			[null, "tools", "tools"],
			["tools", "tools", null],
			["source", "tools", "tools"],
			[null, "source", "source"],
			["source", "source", null],
			["tools", "source", "source"],
		];
		for (const [current, requested, expected] of cases) {
			expect(toggleRailMenu(current, requested)).toBe(expected);
		}
	});

	test("the source popover renders only while it is the open menu", () => {
		const open = renderMap(true);
		expect(open).toContain('data-source-menu-open="true"');
		expect(open).toContain('role="menu"');
		expect(open).toContain("Cố đô");

		const closed = renderMap(false);
		expect(closed).not.toContain('data-source-menu-open="true"');
		expect(closed).not.toContain('role="menu"');
		expect(closed).toContain("Cố đô");
	});

	test("the open source popover paints over the page right rail", () => {
		expect(block(mapCss, '.root[data-source-menu-open="true"]')).toContain(
			"isolation: auto",
		);
		const rail = zIndex(pageCss, ".rightRail");
		const dock = zIndex(
			mapCss,
			'.root[data-source-menu-open="true"] .sourceDock',
		);
		const menu = zIndex(mapCss, ".sourceMenu");
		expect(dock).toBeGreaterThan(rail);
		expect(menu).toBeGreaterThan(dock);
	});

	test("Escape closes the source menu and returns focus to its trigger", () => {
		const branch = mapSource
			.slice(mapSource.indexOf('event.key !== "Escape"'))
			.slice(0, 200);
		expect(branch).toContain("setMenuOpen(false)");
		expect(branch).toContain("sourceTriggerRef.current?.focus()");
	});
});
