/**
 * QA-05 · `/hue/fieldwork` inside the 395 px study panel.
 *
 * The two end sheets used a viewport media query, so a 1366 px page put
 * `Đầu bắc · A` and `Đầu nam · B` side by side in a 395 px column: each table
 * was 140.9 px wide and broke Vietnamese words per syllable. The grid now asks
 * its own container (the panel) how wide it is, and the table wrapper scrolls
 * instead of shredding cells.
 *
 * QA-07 · `/hue/atlas` ward name press.
 *
 * `wardHint` promised that a name press locates the unit *and* puts it in the
 * active scope; only the map moved, so the counter stayed 0/3 and
 * `Bỏ chọn tất cả` stayed disabled. The map still toggles, the name press adds.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Data } from "../../src/features/hue/model";
import { Atlas } from "../../src/features/hue/studies/Atlas";
import {
	scopeAdd,
	scopeLimit,
} from "../../src/features/hue/studies/atlas-data";
import { Fieldwork } from "../../src/features/hue/studies/Fieldwork";
import type { StudyProps } from "../../src/features/hue/studies/study";

const read = (path: string) =>
	readFileSync(
		join(import.meta.dir, "../../src/features/hue/studies", path),
		"utf8",
	);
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

/* --------------------------------------------------------------- QA-05 */

const fieldworkCss = read("fieldwork.css");
const studyCss = read("study.css");

describe("QA-05 · the two end sheets measure their own container", () => {
	test("asks the panel, not the viewport, before splitting into two columns", () => {
		const panel = block(fieldworkCss, ".fieldwork-panel {");
		expect(panel).toContain("container-type: inline-size");
		const wide = block(fieldworkCss, "@container (min-width: 42rem)");
		expect(wide).toContain(".fieldwork-ends");
		expect(wide).toContain("grid-template-columns: repeat(2, minmax(0, 1fr))");
	});

	test("stacks the ends by default so the 395 px panel holds one full-width sheet", () => {
		const ends = block(fieldworkCss, ".fieldwork-ends {");
		expect(ends).toContain("grid-template-columns: minmax(0, 1fr)");
	});

	test("no viewport media query still puts the ends side by side", () => {
		const media = block(fieldworkCss, "@media (min-width: 48rem)");
		expect(media).not.toContain(".fieldwork-ends");
	});

	test("the table scrolls and keeps Vietnamese words whole", () => {
		const scroll = block(fieldworkCss, ".fieldwork-end .study-table");
		expect(scroll).toContain("overflow-x: auto");
		expect(fieldworkCss).toContain("word-break: normal");
		expect(fieldworkCss).toContain("overflow-wrap: break-word");
		for (const css of [fieldworkCss, studyCss]) {
			expect(css).not.toContain("break-all");
		}
	});

	test("the panel that carries the ends is the fieldwork panel", () => {
		expect(render(Fieldwork, fieldworkProps)).toContain(
			"study-panel fieldwork-panel",
		);
	});
});

/* --------------------------------------------------------------- QA-07 */

describe("QA-07 · a ward name press adds the unit to the scope", () => {
	test("adds a free code to the end of the scope", () => {
		expect(scopeAdd([], "19753")).toEqual(["19753"]);
		expect(scopeAdd(["19753"], "19777")).toEqual(["19753", "19777"]);
	});

	test("leaves the scope alone for a code it already holds", () => {
		expect(scopeAdd(["19753", "19777"], "19753")).toEqual(["19753", "19777"]);
	});

	test("stops at three units instead of replacing one", () => {
		const full = ["19753", "19777", "19789"];
		expect(scopeLimit).toBe(3);
		expect(scopeAdd(full, "19801")).toEqual(full);
	});

	test("ignores a blank code and never mutates the list it was given", () => {
		const wards = ["19753"];
		expect(scopeAdd(wards, "  ")).toEqual(wards);
		expect(wards).toEqual(["19753"]);
	});

	test("the table shows which units the scope already holds", () => {
		const html = render(Atlas, atlasProps, ["19753"]);
		expect(html).toContain('data-ward="19753" aria-pressed="true"');
		expect(html).toContain('data-ward="19777" aria-pressed="false"');
	});

	test("the counter and the clear button follow the scope", () => {
		expect(render(Atlas, atlasProps)).toContain(
			"Địa bàn đang chọn trên bản đồ (0/3)",
		);
		const one = render(Atlas, atlasProps, ["19753"]);
		expect(one).toContain("Địa bàn đang chọn trên bản đồ (1/3)");
		expect(one).toContain("Bỏ chọn tất cả</button>");
	});

	test("the name press locates the unit and adds it, in one handler", () => {
		const page = source("features/hue/studies/Atlas.tsx");
		const handler = block(page, "const selectWard =");
		expect(handler).toContain("setPicked(code)");
		expect(handler).toContain("addScope(code)");
		expect(page).toContain("onClick={() => selectWard(row.code)}");
	});
});

/* ------------------------------------------------------------ fixtures */

const ward = (code: string, name: string): GeoJSON.Feature => ({
	type: "Feature",
	geometry: {
		type: "Polygon",
		coordinates: [
			[
				[107.57, 16.45],
				[107.59, 16.45],
				[107.59, 16.47],
				[107.57, 16.45],
			],
		],
	},
	properties: { code, name, population: 12_000, areaKm2: 2 },
});

const data: Data = {
	wards: {
		type: "FeatureCollection",
		features: [
			ward("19753", "Phường Thuận Hóa"),
			ward("19777", "Phường Vỹ Dạ"),
		],
	},
	pois: { type: "FeatureCollection", features: [] },
	companies: { type: "FeatureCollection", features: [] },
	roads: { type: "FeatureCollection", features: [] },
};

const fieldworkProps: StudyProps = {
	locale: "vi",
	onlineBasemap: false,
	data,
	scope: {
		wards: [],
		centers: [],
		industry: "restaurant",
		radiusKm: 0.5,
	},
	update: () => {},
	loadRoads: () => {},
};

const atlasProps: StudyProps = { ...fieldworkProps };

function render(
	component: (props: StudyProps) => ReactElement,
	props: StudyProps,
	wards: string[] = [],
): string {
	return renderToStaticMarkup(
		createElement(component, {
			...props,
			scope: { ...props.scope, wards },
		}),
	);
}
