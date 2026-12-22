import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const css = readFileSync(
	join(import.meta.dir, "../../src/features/hue/studies/compare.css"),
	"utf8",
);
const source = readFileSync(
	join(import.meta.dir, "../../src/features/hue/studies/Compare.tsx"),
	"utf8",
);

describe("D20 desktop compare map", () => {
	test("reserves enough height for controls that overlay the map canvas", () => {
		const desktop =
			css.match(
				/@media screen and \(min-width: 64\.0625rem\) \{([\s\S]*)$/,
			)?.[1] ?? "";
		const mapRule =
			desktop.match(
				/\.study-compare-map \.study-map,\s*\.study-compare-placeholder\s*\{([^}]*)\}/,
			)?.[1] ?? "";
		expect(mapRule).toMatch(
			/block-size:\s*clamp\(23rem,\s*calc\(100dvh - 24\.5rem\),\s*26rem\)/,
		);
		expect(mapRule).not.toContain("36dvh");
		const occlusionAllowancePx = 64;
		const effective1366 = 23 * 16 - occlusionAllowancePx;
		const effective1440 = 26 * 16 - occlusionAllowancePx;
		expect(effective1366).toBeGreaterThanOrEqual(300);
		expect(effective1440).toBeGreaterThanOrEqual(350);
	});

	test("keeps map controls and existing actions available in both locales", () => {
		expect(source).toContain('loadRoads: "Tải lớp đường"');
		expect(source).toContain('loadRoads: "Load the road layer"');
		expect(source).toContain("aria-pressed={linked}");
		expect(source).toContain("aria-label={text.zoomIn}");
		expect(source).toContain("aria-label={text.zoomOut}");
		expect(source).toContain('data-testid="top-open"');
	});
});
