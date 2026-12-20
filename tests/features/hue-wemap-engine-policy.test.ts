import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HueMap } from "../../src/features/hue/HueMap";
import type { Data, Layer } from "../../src/features/hue/model";
import { Atlas } from "../../src/features/hue/studies/Atlas";
import { Customers } from "../../src/features/hue/studies/Customers";
import { StudyMap } from "../../src/features/hue/studies/StudyMap";
import type { StudyScope } from "../../src/features/hue/studies/study";
import {
	type HueBasemapKind,
	hueDefaultBasemap,
} from "../../src/features/hue/wemap-map";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
	children?: ReactElement;
}) => ReactElement;

const empty: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};
const emptyData: Data = { pois: empty };
const visible = {
	city: true,
	wards: true,
	population: false,
	roads: false,
	pois: true,
	companies: true,
} as Record<Layer, boolean>;
const scope: StudyScope = {
	wards: [],
	centers: [{ lon: 107.58359, lat: 16.4694 }],
	industry: "cafe",
	radiusKm: 0.5,
};

function renderStudy(props: Partial<Parameters<typeof StudyMap>[0]> = {}) {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale: "vi" },
			createElement(StudyMap, {
				data: emptyData,
				initialBasemap: undefined,
				...props,
			}),
		),
	);
}

function renderMap(props: Partial<Parameters<typeof HueMap>[0]> = {}) {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale: "vi" },
			createElement(HueMap, {
				data: emptyData,
				visible,
				selection: null,
				onSelect: () => undefined,
				...props,
			}),
		),
	);
}

function buttonTag(html: string, source: string): string {
	return (
		[...html.matchAll(/<button\b[^>]*>/g)]
			.map((match) => match[0])
			.find((tag) => tag.includes(`data-source="${source}"`)) ?? ""
	);
}

function renderCustomers(locale: Locale, onlineBasemap: boolean) {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale },
			createElement(Customers, {
				locale,
				onlineBasemap,
				data: { ...emptyData, wards: empty, city: empty },
				scope,
				update: () => undefined,
				loadRoads: () => undefined,
			}),
		),
	);
}

function renderAtlas(locale: Locale, onlineBasemap: boolean) {
	const ward = {
		type: "Feature" as const,
		properties: {
			code: "19753",
			id: "19753",
			name: "Phường Phú Xuân",
			population: 130247,
			areaKm2: 10.38,
		},
		geometry: {
			type: "Polygon" as const,
			coordinates: [
				[
					[107.56, 16.45],
					[107.58, 16.45],
					[107.58, 16.47],
					[107.56, 16.45],
				],
			],
		},
	};
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale },
			createElement(Atlas, {
				locale,
				onlineBasemap,
				data: { wards: { type: "FeatureCollection", features: [ward] } },
				scope,
				update: () => undefined,
				loadRoads: () => undefined,
			}),
		),
	);
}

const read = (path: string) =>
	readFileSync(join(import.meta.dir, "../../src", path), "utf8");

describe("§3.1 page defaults stay separate from WeMap availability", () => {
	test("map and Atlas open on the WeMap SDK only when configuration exists", () => {
		expect(hueDefaultBasemap("map", true)).toBe("wemap");
		expect(hueDefaultBasemap("map", false)).toBe("local");
		expect(hueDefaultBasemap("atlas", true)).toBe("wemap");
		expect(hueDefaultBasemap("atlas", false)).toBe("local");
	});

	test("Customers keeps MapLibre even when a WeMap token exists", () => {
		expect(hueDefaultBasemap("customers", true)).toBe("local");
		expect(hueDefaultBasemap("customers", false)).toBe("local");
	});

	test("/hue uses WeMap with a token and local MapLibre without one", () => {
		expect(
			renderMap({
				hybrid: true,
				onlineBasemap: true,
				unifiedBasemapMenu: true,
			}),
		).toContain('data-map-engine="wemap"');
		expect(
			renderMap({
				hybrid: true,
				onlineBasemap: false,
				unifiedBasemapMenu: true,
			}),
		).toContain('data-map-engine="maplibre"');
	});
});

describe("§3.2 missing WeMap configuration is visible and disabled", () => {
	test("menu keeps the WeMap item with a bilingual disabled reason", () => {
		const vi = renderMap({ onlineBasemap: false, unifiedBasemapMenu: true });
		const viWemap = buttonTag(vi, "wemap");
		expect(viWemap).not.toBe("");
		expect(viWemap).toContain("disabled");
		expect(vi).toContain("Chưa cấu hình WeMap");

		const en = renderToStaticMarkup(
			createElement(
				Provider,
				{ locale: "en" },
				createElement(HueMap, {
					data: emptyData,
					visible,
					selection: null,
					onSelect: () => undefined,
					onlineBasemap: false,
					unifiedBasemapMenu: true,
				}),
			),
		);
		const enWemap = buttonTag(en, "wemap");
		expect(enWemap).not.toBe("");
		expect(enWemap).toContain("disabled");
		expect(en).toContain("WeMap is not configured");
	});

	test("Atlas and Customers both expose the disabled WeMap reason when offline", () => {
		for (const html of [
			renderAtlas("vi", false),
			renderCustomers("vi", false),
		]) {
			const wemap = buttonTag(html, "wemap");
			expect(wemap).not.toBe("");
			expect(wemap).toContain("disabled");
			expect(html).toContain("Chưa cấu hình WeMap");
		}
	});
});

describe("§3.2 Customers starts on MapLibre + OpenFreeMap, not WeMap", () => {
	test("a token does not switch Customers to WeMap on load", () => {
		const html = renderCustomers("vi", true);
		expect(html).toContain('data-map-engine="maplibre"');
		expect(html).toContain('data-style-preset="openfreemap"');
		expect(html).not.toContain('data-map-engine="wemap"');
	});

	test("Atlas starts on WeMap when a token exists", () => {
		const html = renderAtlas("vi", true);
		expect(html).toContain('data-map-engine="wemap"');
		expect(html).toContain('data-atlas-engine="wemap"');
	});

	test("MapLibre is still the Customers default without a token", () => {
		const html = renderCustomers("vi", false);
		expect(html).toContain('data-map-engine="maplibre"');
		expect(html).toContain('data-style-preset="openfreemap"');
	});
});

describe("§3.2 StudyMap requestedEngine is an external contract for Compare", () => {
	test("requestedEngine picks the engine even when a token exists", () => {
		const requested: HueBasemapKind | undefined = undefined;
		expect(requested).toBeUndefined();
		expect(
			renderStudy({
				onlineBasemap: true,
				requestedEngine: "maplibre",
			}),
		).toContain('data-map-engine="maplibre"');
		expect(
			renderStudy({
				onlineBasemap: true,
				requestedEngine: "wemap",
			}),
		).toContain('data-map-engine="wemap"');
	});

	test("requestedEngine hides internal basemap toggles", () => {
		const html = renderStudy({
			onlineBasemap: true,
			requestedEngine: "maplibre",
		});
		expect(html).not.toContain("hue-basemap-control");
		expect(html).not.toContain('aria-label="Đổi nền bản đồ"');
	});

	test("requesting WeMap without a token never mounts the SDK canvas", () => {
		const html = renderStudy({
			onlineBasemap: false,
			requestedEngine: "wemap",
		});
		expect(html).toContain('data-map-engine="maplibre"');
		expect(html).not.toContain('data-map-engine="wemap"');
	});

	test("onEngineFailure wiring is present and old onMapReady callback stays", () => {
		const studyMap = read("features/hue/studies/StudyMap.tsx");
		expect(studyMap).toContain("onEngineFailure?: () => void");
		expect(studyMap).toContain("requestedEngine?: MapEngine");
		expect(studyMap).toContain("onMapReady?.(m)");
		expect(studyMap).toContain("onBasemapFailure");
		expect(read("features/hue/HueMap.tsx")).toContain(
			"if (fallback === null) return false;",
		);
	});
});

describe("§3.3 WeMap SDK and its CSS load only on demand", () => {
	test("no route component statically imports the WeMap stylesheet or SDK", () => {
		for (const file of [
			"features/hue/HueMap.tsx",
			"features/hue/studies/StudyMap.tsx",
			"features/hue/studies/Atlas.tsx",
			"features/hue/studies/Customers.tsx",
			"features/hue/HueWorkspace.tsx",
		]) {
			const source = read(file);
			expect(source).not.toMatch(/import\s+["']wemap-gl-js\/wemap-gl\.css["']/);
			expect(source).not.toMatch(/import\s+["']wemap-gl-js\/esm["']/);
		}
	});

	test("the WeMap SDK branch loads the stylesheet dynamically", () => {
		const renderer = read("features/hue/wemap-map.ts");
		expect(renderer).toContain('import("./hue-wemap-css")');
		expect(renderer).toMatch(
			/engine === "wemap"[\s\S]*import\("wemap-gl-js\/esm"\)[\s\S]*import\("\.\/hue-wemap-css"\)/,
		);
		expect(read("features/hue/hue-wemap-css.ts")).toContain(
			'import "wemap-gl-js/wemap-gl.css"',
		);
	});

	test("waits for the WeMap stylesheet before constructing any SDK map", () => {
		const css = read("features/hue/hue-wemap-css.ts");
		expect(css).toContain("export async function waitForWemapCss");
		expect(css).toContain('className = "mapboxgl-canary"');
		expect(css).toContain("rgb(250, 128, 114)");
		const renderer = read("features/hue/wemap-map.ts");
		expect(renderer).toContain("waitForWemapCss");
		expect(renderer).toMatch(/await\s+\w+\.waitForWemapCss\(\)/);
		const heritage = readFileSync(
			join(import.meta.dir, "../../src/features/hue/studies/HeritageMap.tsx"),
			"utf8",
		);
		expect(heritage).toMatch(/import\(\s*["']\.\.\/hue-wemap-css["']\s*\)/);
		expect(heritage).toMatch(/await\s+\w+\.waitForWemapCss\(\)/);
	});

	test("the OpenFreeMap loader guards against a stale install after switching to WeMap", () => {
		const studyMap = read("features/hue/studies/StudyMap.tsx");
		expect(studyMap).toContain("openFreeMapSeq");
		expect(studyMap).toContain("stillLive");
		expect(studyMap).toContain("liveMapRef.current === map");
		expect(studyMap).toContain('liveEngineRef.current === "maplibre"');
		expect(studyMap).toContain(
			'engine !== "maplibre" || stylePreset !== "openfreemap"',
		);
	});
});
