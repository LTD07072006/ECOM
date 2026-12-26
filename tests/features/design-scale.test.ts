import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { Glob } from "bun";

/** The type scale in DESIGN.md, in px. */
const scale = new Set([12, 13, 14, 16, 18, 22, 28]);

/** No route imports these, or they style SVG text and paper instead of a screen. */
const skipped =
	/styles[\\/](chat|decision|evidence-list|map|site-visit)\.css|features[\\/](customer-research|decision|guide)[\\/]|(export-pdf|guide-print)\.css/;

const sheets = [...new Glob("src/**/*.css").scanSync(".")]
	.filter((path) => !skipped.test(path))
	.map((path) => ({ path, css: readFileSync(path, "utf8") }));

function offenders(pattern: RegExp, bad: (match: RegExpMatchArray) => boolean) {
	return sheets.flatMap(({ path, css }) =>
		[...css.matchAll(pattern)].filter(bad).map((m) => `${path}: ${m[0]}`),
	);
}

describe("DESIGN.md typography holds in every stylesheet a route loads", () => {
	test("font sizes stay on the seven-step scale", () => {
		expect(sheets.length).toBeGreaterThan(30);
		const found = offenders(
			/([^{}]*)\{[^{}]*?font-size:\s*([\d.]+)(rem|px)/g,
			([, selector, size, unit]) =>
				!/svg|chart-(?!note)|map-label/.test(selector ?? "") &&
				Number(size) !== 0 &&
				!scale.has(Number(size) * (unit === "rem" ? 16 : 1)),
		);
		expect(found).toEqual([]);
	});

	test("labels keep sentence case and one text family", () => {
		expect(offenders(/text-transform:\s*uppercase/g, () => true)).toEqual([]);
		expect(offenders(/Fraunces/g, () => true)).toEqual([]);
	});
});
