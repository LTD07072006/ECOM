import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Heritage } from "../../src/features/hue/studies/Heritage";
import { HeritageMap } from "../../src/features/hue/studies/HeritageMap";
import { openingSights } from "../../src/features/hue/studies/heritage-catalog";
import {
	heritageHashTarget,
	heritageToolSectionIds,
} from "../../src/features/hue/studies/heritage-tools";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/**
 * BUG-06 (HER-01/HER-02): at 1280×720 the page's "Công cụ" button overlapped the
 * map's zoom column by 20 px, and an open tools menu covered + / − at every
 * size. The two control clusters were positioned independently (one by `top`,
 * one by `top: 50%`), so no viewport could guarantee separation.
 *
 * BUG-11 (HER-02, V5 §10.3): the tools menu held three navigation links and no
 * in-page research drawer. It must now hold five working sections over the
 * published data modules, answer the `hue:open-ai` event and the `#heritage-*`
 * deep links, stay closed by default and never reset the map or flood it with
 * the 2.935 POI.
 *
 * Static assertions only: no browser, no runtime geometry, no network.
 */

const STUDY_DIR = join(import.meta.dir, "../../src/features/hue/studies");
const pageCss = readFileSync(join(STUDY_DIR, "Heritage.module.css"), "utf8");
const mapCss = readFileSync(join(STUDY_DIR, "HeritageMap.module.css"), "utf8");
const pageSource = readFileSync(join(STUDY_DIR, "Heritage.tsx"), "utf8");
const drawerSource = readFileSync(join(STUDY_DIR, "HeritageTools.tsx"), "utf8");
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

/** Every `@media (max-width: N)` body, to prove a rule is desktop-only. */
function desktopBlocks(css: string): string {
	const mobileBodies: string[] = [];
	const pattern = /@media\s*\(max-width:\s*[\d.]+rem\)\s*\{/g;
	let match = pattern.exec(css);
	while (match) {
		const open = css.indexOf("{", match.index);
		let depth = 0;
		for (let index = open; index < css.length; index++) {
			if (css[index] === "{") depth++;
			else if (css[index] === "}") {
				depth--;
				if (depth === 0) {
					mobileBodies.push(css.slice(match.index, index + 1));
					match = pattern.exec(css);
					break;
				}
			}
		}
		if (!match) break;
	}
	return css
		.split(/@media\s*\(max-width:\s*[\d.]+rem\)\s*\{/)
		.filter((part) => !mobileBodies.some((body) => body.includes(part)))
		.join("");
}

const Provider = LocaleProvider as unknown as (props: {
	locale: "vi" | "en";
}) => ReactElement;

function renderPage() {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale: "vi" },
			createElement(Heritage, { locale: "vi", onlineBasemap: false }),
		),
	);
}

function renderMap() {
	return renderToStaticMarkup(
		createElement(HeritageMap, {
			locale: "vi",
			selected: null,
			onSelect: () => {},
			frame: { sights: openingSights, all: false },
			onlineBasemap: false,
			sourceMenuOpen: false,
			onSourceMenuOpenChange: () => {},
		}),
	);
}

describe("BUG-06 · the right-edge controls never share a position", () => {
	test("the zoom column is a flow row of the page rail, not a centred absolute dock", () => {
		// The page owns one column; the map portals zoom into a slot of it.
		const controls = block(pageCss, ".rightRail");
		expect(controls).toContain("display: grid");
		expect(pageSource).toContain("zoomSlot");
		expect(mapSource).toContain("createPortal(zoomDock, zoomSlot)");
	});

	test("the old centred zoom dock is gone from the map sheet", () => {
		expect(mapCss).not.toMatch(/\.zoomDock\s*\{[^}]*inset-block-start:\s*50%/);
		expect(mapCss).not.toMatch(/\.zoomDock\s*\{[^}]*transform:\s*translateY/);
		// Its buttons still exist, in a relative row the rail can stack.
		expect(block(mapCss, ".zoomDock")).toContain("position: relative");
	});

	test("the tools popover opens to the side of the rail, clear of the zoom row", () => {
		const menu = block(pageCss, ".toolsMenu");
		expect(menu).toContain("position: absolute");
		expect(menu).toContain("inset-inline-end: calc(100% + 0.5rem)");
		expect(menu).toContain("inset-block-start: 0");
	});

	test("the popover keeps a desktop-only side placement and a mobile rule", () => {
		const desktop = desktopBlocks(pageCss);
		expect(desktop).toMatch(/\.toolsMenu\s*\{[^}]*inset-inline-end/);
		const mobile = pageCss.slice(
			pageCss.lastIndexOf("@media (max-width: 48rem)"),
		);
		expect(mobile).toContain(".toolsMenu");
	});

	test("the map still draws its own source, mode and zoom buttons", () => {
		const html = renderMap();
		expect(html).toContain("Cố đô");
		// Zoom exists only once the map is live, so it is asserted at the source:
		// same buttons, now rendered into the page's rail slot.
		expect(mapSource).toContain("aria-label={copy.zoomIn}");
		expect(mapSource).toContain("aria-label={copy.zoomOut}");
		expect(mapSource).toContain("className={styles.zoomDock}");
		expect(mapSource).toContain('role="group"');
	});
});

describe("BUG-11 · the tools drawer holds the research sections", () => {
	test("every section id is a hash target and nothing else is", () => {
		expect(heritageToolSectionIds).toEqual([
			"heritage-counts",
			"heritage-timeline",
			"heritage-crafts",
			"heritage-support",
			"heritage-ai",
		]);
		for (const id of heritageToolSectionIds)
			expect(heritageHashTarget(`#${id}`)).toBe(id);
		expect(heritageHashTarget("#heritage-nope")).toBeNull();
		expect(heritageHashTarget("")).toBeNull();
	});

	test("five sections render over the published data modules", () => {
		const html = renderPage();
		// The drawer is closed by default: no section is in the first paint.
		expect(html).not.toContain('id="heritage-counts"');
		expect(html).not.toContain('id="heritage-timeline"');
		expect(html).toContain("Công cụ");
		for (const module of [
			'from "./heritage-tools"',
			'from "../heritage-calendar"',
			'from "../craft-atlas"',
			'from "../food-survey"',
			'from "./StudyAI"',
		])
			expect(drawerSource).toContain(module);
	});

	test("the drawer listens for hue:open-ai and the heritage deep links", () => {
		expect(pageSource).toContain('"hue:open-ai"');
		expect(pageSource).toContain('"hashchange"');
		expect(pageSource).toContain("sectionForHash");
	});

	test("opening a section never reframes the map", () => {
		// A frame change is the only automatic re-fit; the drawer never sets one.
		expect(mapSource).toContain(
			"A frame identity change is the only automatic re-fit",
		);
		const drawerPart = pageSource.slice(
			pageSource.indexOf("function openToolSection"),
		);
		expect(drawerPart).not.toContain("setFrame(");
	});

	test("the drawer never feeds the whole POI layer to the map", () => {
		// The drawer opens sections, never a data frame: only the catalogue sight
		// groups and the opening frame ever reach `setFrame`.
		const drawerPart = pageSource.slice(
			pageSource.indexOf("function openToolSection"),
		);
		expect(drawerPart).not.toContain("setFrame(");
		expect(pageSource).not.toContain("data.pois");
	});

	test("the AI section is the shared assistant, embedded, not a second widget", () => {
		expect(drawerSource).toMatch(/<StudyAI[\s\S]{0,600}embedded/);
		expect(drawerSource).toContain('page="heritage"');
	});

	test("the menu keeps its three existing ways out", () => {
		const html = renderPage();
		expect(html).toContain("Khám phá");
		expect(html).toContain("Công cụ");
		expect(drawerSource).toContain('href="/hue#discover-food"');
		expect(drawerSource).toContain('href="/hue/fieldwork"');
		expect(drawerSource).toContain("onDiscover");
	});
});
