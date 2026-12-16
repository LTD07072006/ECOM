/**
 * QA-06 + QA-09 — `/hue/compare` and `/hue/heritage` polish.
 *
 * The live sheet (fc9a3dc, 1366×768) measured four things this file pins:
 *
 * - QA-06 the comparison table counted 1 vs 41 competitors while the radar's own
 *   key printed 2 vs 180, because the table counts the chosen industry inside
 *   the circle and the radar counts the whole sector. Neither page said so, so
 *   the two figures read as an error instead of two denominators. The page now
 *   states both scopes, and the radar's slot offers the road layer it needs.
 * - QA-09a the basemap strip sat at 2.5 rem (40 px) in the study frames, inside
 *   the 44 px the logo and its attribution line occupy (FIX-02).
 * - QA-09b typing a rent re-rendered both WebGL frames, because every finance
 *   keystroke rebuilt `centers`, `visible` and the pin mover. `StudyMap` is now a
 *   memo component and those props are memoised, so a keystroke no longer
 *   reaches the map.
 * - QA-09c the planned-survey-date label sat flush on its input, and the shop
 *   row published `Làng Hué`.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Data } from "../../src/features/hue/model";
import {
	type Coordinates,
	pointProperties,
} from "../../src/features/hue/points";
import { Compare } from "../../src/features/hue/studies/Compare";
import { StudyMap } from "../../src/features/hue/studies/StudyMap";
import type { StudyScope } from "../../src/features/hue/studies/study";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const read = (path: string) =>
	readFileSync(join(import.meta.dir, "../../src", path), "utf8");
const readPublic = (path: string) =>
	readFileSync(join(import.meta.dir, "../..", path), "utf8");

/** The body of the first block whose prelude is exactly `needle`. */
function block(css: string, needle: string): string {
	const start = css.indexOf(needle);
	if (start < 0) throw new Error(`missing ${needle}`);
	const open = css.indexOf("{", start);
	let depth = 0;
	for (let index = open; index < css.length; index++) {
		if (css[index] === "{") depth += 1;
		if (css[index] === "}") depth -= 1;
		if (depth === 0) return css.slice(open + 1, index);
	}
	throw new Error(`unterminated ${needle}`);
}

/* --------------------------------------------------------------- fixtures */

const A: Coordinates = { lon: 107.5616, lat: 16.4539 };
const B: Coordinates = { lon: 107.5983, lat: 16.4696 };
const kmPerLat = 111.195;

function northOf(center: Coordinates, km: number): Coordinates {
	return { lon: center.lon, lat: center.lat + km / kmPerLat };
}

function point(
	id: string,
	kind: string,
	coordinates: Coordinates,
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: {
			type: "Point",
			coordinates: [coordinates.lon, coordinates.lat],
		},
		properties: { id, name: id, kind, ward: "19789" },
	};
}

const pois: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [
		point("cafe-a1", "cafe", northOf(A, 0.2)),
		point("cafe-a2", "restaurant", northOf(A, 0.4)),
		point("cafe-b1", "cafe", northOf(B, 0.2)),
		point("cafe-b2", "restaurant", northOf(B, 0.3)),
		point("cafe-b3", "fast_food", northOf(B, 0.35)),
	],
};

const empty: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};

/** No road layer: the state the live radar slot showed before `Tải lớp đường`. */
const data: Data = { pois, wards: empty, city: empty };

const scope: StudyScope = {
	wards: [],
	centers: [A, B],
	industry: "cafe",
	radiusKm: 0.5,
};

function render(roads: boolean, locale: "vi" | "en" = "vi"): string {
	return renderToStaticMarkup(
		createElement(
			LocaleProvider,
			{ locale } as never,
			createElement(Compare, {
				locale,
				onlineBasemap: false,
				data: roads ? { ...data, roads: empty } : data,
				scope,
				update: () => {},
				loadRoads: () => {},
			}),
		),
	);
}

/* ------------------------------------------------- QA-06 · two denominators */

describe("QA-06 · the table and the radar state their scope", () => {
	test("the table names the industry it counts and the circle it counts in", () => {
		const vi = render(false);
		expect(vi).toContain("đúng ngành Quán cà phê trong vòng 0,5 km");
	});

	test("the radar says its raw figure counts the whole food sector", () => {
		const vi = render(false);
		expect(vi).toContain("cả nhóm Ăn uống trong cùng bán kính 0,5 km");
	});

	test("both notes exist in English too", () => {
		const en = render(false, "en");
		expect(en).toContain("counts exactly Cafés within 0.5 km");
		expect(en).toMatch(/whole Food .* drink sector at the same 0\.5 km/);
	});
});

describe("QA-06 · the radar slot offers the road layer it needs", () => {
	test("no road layer: the slot carries the gate and its action", () => {
		const vi = render(false);
		expect(vi).toContain("mạng đường phố Huế");
		expect(vi).toContain("Tải lớp đường ngay");
	});

	test("with the road layer loaded the gate is gone", () => {
		const vi = render(true);
		expect(vi).not.toContain("Tải lớp đường ngay");
	});
});

/* ------------------------------------------------- QA-09a · basemap strip */

describe("QA-09a · the basemap strip clears the logo", () => {
	test("the study frame lifts it above the 44 px logo and attribution zone", () => {
		const css = read("features/hue/studies/study.css");
		const lift = block(css, ".study-map {").match(
			/--hue-map-modes-lift:\s*([\d.]+)rem/,
		);
		expect(lift).not.toBeNull();
		// FIX-02 measured the logo and its attribution line at 44 px; the review
		// asks for a further 8 px of clearance.
		expect(Number(lift?.[1]) * 16).toBeGreaterThanOrEqual(44 + 8);
	});
});

/* -------------------------------------------- QA-09b · no map re-render */

describe("QA-09b · a finance keystroke stays out of the map", () => {
	test("StudyMap is a memo component", () => {
		expect((StudyMap as unknown as { $$typeof: symbol }).$$typeof).toBe(
			Symbol.for("react.memo"),
		);
	});

	test("Compare hands the map stable props", () => {
		const source = read("features/hue/studies/Compare.tsx");
		// The circle array, the layer map and the pin mover are the three props a
		// keystroke used to rebuild for both frames.
		expect(source).toContain("const paneCenters = useMemo(");
		expect(source).toContain(
			"const visible: Partial<Record<Layer, boolean>> = useMemo(",
		);
		expect(source).toContain("const pinMovers = useMemo(");
	});
});

/* -------------------------------------- QA-09c · heritage date and typo */

describe("QA-09c · heritage date label and the shop name", () => {
	test("the label wrapping the date input opens a gap for it", () => {
		const css = read("features/hue/studies/heritage.css");
		const rule = block(css, ".heritage-page .study-actions > label {");
		expect(rule).toMatch(/display:\s*grid/);
		expect(rule).toMatch(/gap:\s*0\.375rem/);
	});

	test("the craft and place labels correct the typo without rewriting the OSM snapshot", () => {
		expect(read("features/hue/craft-atlas.ts")).not.toContain("Làng Hué");
		const pois: GeoJSON.FeatureCollection = JSON.parse(
			readPublic("public/hue/pois.geojson"),
		);
		const place = pois.features.find(
			(f) => f.properties?.id === "node/13516110330",
		);
		if (!place) throw new Error("Missing craft POI");
		expect(pointProperties(place).name).toBe("Làng Huế");
	});
});
