import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HeritageMap } from "../../src/features/hue/studies/HeritageMap";
import { openingSights } from "../../src/features/hue/studies/heritage-catalog";

/**
 * Heritage opens on the Cố đô sight map. WeMap is a manual, lazy 2D source on
 * the same canvas contract: same camera, selection, markers and credits, with
 * its own SDK + CSS only fetched after the reader chooses it.
 */

const source = readFileSync(
	join(import.meta.dir, "../../src/features/hue/studies/HeritageMap.tsx"),
	"utf8",
);

function renderHeritageMap(onlineBasemap: boolean, locale: "vi" | "en" = "vi") {
	return renderToStaticMarkup(
		createElement(HeritageMap, {
			locale,
			selected: null,
			onSelect: () => {},
			frame: { sights: openingSights, all: false },
			onlineBasemap,
			sourceMenuOpen: false,
			onSourceMenuOpenChange: () => {},
		}),
	);
}

describe("Heritage map defaults to WeMap when configured and Cố đô otherwise", () => {
	test("SSR opens on WeMap when configured and falls back to local MapLibre Cố đô without a token", () => {
		const offline = renderHeritageMap(false);
		expect(offline).toContain('data-map-engine="maplibre"');
		expect(offline).toContain('data-map-source="codoco"');
		expect(offline).toContain("Cố đô");
		expect(offline).toContain('data-testid="hue-map-attribution"');
		expect(offline).not.toContain("MapLibre GL · BSD 3-Clause");
		expect(offline).not.toContain('data-map-source="wemap"');

		const online = renderHeritageMap(true);
		expect(online).toContain('data-map-engine="wemap"');
		expect(online).toContain('data-map-source="wemap"');
		expect(online).toContain('data-map-mode="2d"');
		expect(online).toContain("WeMap");
		expect(online).toContain('data-testid="hue-map-attribution"');
		expect(online).not.toContain("MapLibre GL · BSD 3-Clause");
	});

	test("English copy stays bilingual", () => {
		const html = renderHeritageMap(false, "en");
		expect(html).toContain("Map source: Cố đô");
		expect(html).toContain('data-testid="hue-map-attribution"');
	});
});

describe("WeMap is a lazy genuine 2D SDK source", () => {
	test("never imports the WeMap SDK or its stylesheet statically", () => {
		expect(source).not.toMatch(
			/^\s*import\s+(?:type\s+)?[^;]*from\s+["']wemap-gl-js/m,
		);
		expect(source).not.toMatch(/^\s*import\s+["']wemap-gl-js/m);
		expect(source).not.toMatch(/^\s*import\s+["'][^"']*wemap-gl\.css/m);
		expect(source).not.toMatch(/preconnect|prefetch|preload/i);
		// The local basemap loader is also kept off the default route chunk.
		expect(source).not.toMatch(
			/^\s*import\s+[^;]*from\s+["'][^"']*wemap-basemap/m,
		);
	});

	test("loads the SDK, stylesheet and basemap only through dynamic imports", () => {
		expect(source).toMatch(/import\(\s*["']wemap-gl-js\/esm["']\s*\)/);
		expect(source).toMatch(
			/import\(\s*(?:\/\*[\s\S]*?\*\/\s*)?["']\.\.\/hue-wemap-css["']\s*\)/,
		);
		expect(source).toMatch(
			/import\(\s*["']\.\.\/\.\.\/map\/wemap-basemap["']\s*\)/,
		);
		expect(source).toContain("loadWemapStyle");
	});

	test("forces WeMap to 2D and restores the previous Cố đô mode", () => {
		expect(source).toContain("WeMap · 2D");
		expect(source).toContain("maxPitch: 0");
		expect(source).toContain("respectPrefersReducedMotion");
		expect(source).toContain("setMode(next)");
		expect(source).toContain("setBuildingExtrusion(live, next)");
	});

	test("reports missing configuration, failure and retry in both languages", () => {
		expect(source).toContain("Chưa cấu hình WeMap");
		expect(source).toContain("WeMap is not configured");
		expect(source).toContain("Không tải được WeMap");
		expect(source).toContain("WeMap could not be loaded");
		// The credit line follows the active source.
		expect(source).toContain(
			'provider={activeSource === "codoco" ? "local" : activeSource}',
		);
	});

	test("tears down a failed or superseded switch with a request guard", () => {
		expect(source).toContain("requestSeqRef");
		expect(source).toContain("failWeMap");
		expect(source).toContain("localMap.remove()");
		expect(source).toContain('setActiveSource("codoco")');
		expect(source).toContain('setRequestedSource("codoco")');
	});
});
