/**
 * §5.2–§5.4 of the `/hue` review — the four leftover QA findings that belong to
 * the five study tabs.
 *
 * 5.2 `/hue/heritage` (and every study frame) drew the four basemap modes as a
 *     wrapping block; on a short mobile canvas the column grew taller than the
 *     canvas and rode up over the `+` / `−` / `Toàn thành phố` row.
 * 5.3 `/hue/fieldwork` wrote its 250 m bridge-end scan radius into the shared
 *     scope, so Customers, Sites and the map silently kept 0.25 km afterwards.
 *     Its route button also waited for a WeMap consent box even when nothing
 *     could be sent.
 * 5.4a the radar key counted the food sector but called it "same-sector
 *      competitors".
 * 5.4b the atlas pick column broke “Chọn” into “Chọ / n”.
 * 5.4c StudyAI called a published monument “a private centre”.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SiteRadarChart } from "../../src/features/hue/HueCharts";
import type { Data } from "../../src/features/hue/model";
import {
	type Coordinates,
	pointProperties,
} from "../../src/features/hue/points";
import { sights } from "../../src/features/hue/sights-data";
import type { SiteResult } from "../../src/features/hue/site-score";
import {
	corridorCentres,
	type FieldCorridor,
} from "../../src/features/hue/studies/fieldwork-corridor";
import { fieldRouteOffline } from "../../src/features/hue/studies/fieldwork-plan";
import { StudyAI } from "../../src/features/hue/studies/StudyAI";
import type { StudyScope } from "../../src/features/hue/studies/study";
import {
	publicCentre,
	publicIds,
} from "../../src/features/hue/studies/study-ai";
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
	throw new Error(`unclosed ${needle}`);
}

const rems = (text: string, property: string): number | null => {
	const match = new RegExp(`${property}:\\s*([\\d.]+)rem`).exec(text);
	return match ? Number(match[1]) : null;
};

const empty: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};

/* ------------------------------------------------------------------ §5.2 */

describe("§5.2 the study basemap strip is one horizontal row", () => {
	const study = read("features/hue/studies/study.css");
	const modes = read("app/styles/hue-map-modes.css");

	test("the study frames keep the four modes on one row", () => {
		const rule = block(study, ".study-map .hue-map-modes-list {");
		expect(rule).toMatch(/flex-wrap:\s*nowrap/);
		expect(block(study, ".study-map .hue-map-mode-name {")).toMatch(
			/white-space:\s*nowrap/,
		);
		const thumb = rems(
			block(study, ".study-map .hue-map-mode-thumb {"),
			"inline-size",
		);
		expect(thumb).not.toBeNull();
		expect(thumb ?? 0).toBeLessThanOrEqual(2);
	});

	test("the /hue stage keeps its own wrapping strip", () => {
		// The one-row rule is scoped to the study frames; the main map is untouched.
		expect(block(modes, ".hue-map-modes-list {")).toMatch(/flex-wrap:\s*wrap/);
		expect(study).toContain(".study-map .hue-map-modes-list");
	});

	test("a one-row strip cannot reach the zoom row above the canvas", () => {
		const frame = block(study, ".study-map {");
		const lift = rems(frame, "--hue-map-modes-lift");
		expect(lift).not.toBeNull();
		const canvasFloor = rems(frame, "block-size");
		// `HueMap` floors its canvas at 14 rem, the real limit on a phone sheet.
		const canvas = Math.min(14, canvasFloor ?? 14);
		const stripCeiling = 2 + 1.25 + 0.75; // thumb + one label line + padding
		// Both are measured from the canvas bottom, so a positive gap is the proof
		// that the strip's top edge stays below the canvas top, where the tools sit.
		expect(canvas - (lift ?? 0) - stripCeiling).toBeGreaterThan(0);
	});

	test("every study map floors the canvas the math above assumes", () => {
		expect(read("features/hue/HueMap.tsx")).toContain('minBlockSize: "14rem"');
	});
});

/* ------------------------------------------------------------------ §5.3 */

describe("§5.3 the bridge radius stays on the fieldwork page", () => {
	const fieldwork = read("features/hue/studies/Fieldwork.tsx");

	const corridor: FieldCorridor = {
		name: "Cầu Trường Tiền",
		spanKm: 0.32,
		segments: 4,
		vertices: 40,
		north: {
			side: "north",
			coordinates: { lon: 107.5788, lat: 16.4673 },
			poiTotal: 3,
			poiNamed: 2,
			roads: [],
			unnamedSegments: 1,
		},
		south: {
			side: "south",
			coordinates: { lon: 107.5772, lat: 16.4651 },
			poiTotal: 5,
			poiNamed: 4,
			roads: [],
			unnamedSegments: 0,
		},
		midpoint: { lon: 107.578, lat: 16.4662 },
	};

	test("a bridge press sets the two ends and nothing else", () => {
		expect(corridorCentres(corridor)).toEqual([
			corridor.north.coordinates,
			corridor.south.coordinates,
		]);
		const choose = block(
			(() => {
				const start = fieldwork.indexOf("const chooseBridge =");
				return fieldwork.slice(start, fieldwork.indexOf("};", start) + 2);
			})(),
			"update({",
		);
		expect(choose).toMatch(/centers: corridorCentres\(next\)/);
		expect(choose).not.toContain("radiusKm");
	});

	test("the map draws the 250 m ends without borrowing the shared radius", () => {
		expect(fieldwork).toContain(
			"const mapRadiusKm = corridor ? fieldworkScanKm : scope.radiusKm;",
		);
		expect(fieldwork).toContain("radiusKm={mapRadiusKm}");
	});

	test("offline the route button answers without a consent box", () => {
		expect(fieldwork).toContain("onlineRouting && consent && !row.isCustom");
		expect(fieldwork).toContain("disabled={!canRouteStop(row) || busy}");
		expect(fieldwork).toMatch(
			/if \(!usesRoutingService\(row\)\) \{\s*setOutcome\(\{ stopId, result: fieldRouteOffline\(input\)/,
		);
	});

	test("the offline route is a local straight line, sent nowhere", () => {
		const destination = {
			id: "node/1",
			coordinates: { lon: 107.6, lat: 16.47 },
		};
		const outcome = fieldRouteOffline({
			destination,
			origin: { kind: "point", coordinates: { lon: 107.58, lat: 16.46 } },
			consent: false,
		});
		if (outcome.status !== "ready") throw new Error("expected a route");
		expect(outcome.route.estimate).toBe(true);
		expect(outcome.route.provider).toBe("straight-line");
		expect(outcome.route.durationSeconds).toBeNull();
		expect(outcome.route.geometry.coordinates).toHaveLength(2);
		expect(outcome.route.distanceMeters).toBeGreaterThan(0);
		expect(outcome.route.destinationId).toBe("node/1");
	});

	test("a preset origin and a published id are accepted offline", () => {
		const outcome = fieldRouteOffline({
			destination: { id: "node/1", coordinates: { lon: 107.6, lat: 16.47 } },
			origin: { kind: "preset", id: "truong-tien" },
			consent: false,
		});
		if (outcome.status !== "ready") throw new Error("expected a route");
		expect(outcome.route.originId).toBe("truong-tien");
	});

	test("a missing destination, a bad origin or a far origin is still blocked", () => {
		expect(
			fieldRouteOffline({
				destination: null,
				origin: { kind: "preset", id: "truong-tien" },
				consent: false,
			}),
		).toEqual({ status: "blocked", reason: "destination" });
		expect(
			fieldRouteOffline({
				destination: { id: "node/1", coordinates: { lon: 107.6, lat: 16.47 } },
				origin: null,
				consent: false,
			}),
		).toEqual({ status: "blocked", reason: "origin" });
		expect(
			fieldRouteOffline({
				destination: { id: "node/1", coordinates: { lon: 107.6, lat: 16.47 } },
				origin: { kind: "point", coordinates: { lon: 106.8, lat: 10.7 } },
				consent: false,
			}),
		).toEqual({ status: "blocked", reason: "origin" });
	});
});

/* ---------------------------------------------------------------- §5.4a */

describe("§5.4a the radar key names the sector it counts", () => {
	const charts = read("features/hue/HueCharts.tsx");

	test("the source no longer calls the count same-sector competitors", () => {
		expect(charts).toContain("điểm Ăn uống");
		expect(charts).not.toContain("đối thủ cùng ngành");
	});

	test("the rendered key prints the sector wording", () => {
		const results: SiteResult[] = [
			{
				pin: { name: "Mặt bằng A", lon: 107.58, lat: 16.46 },
				percentiles: { demand: 40, competition: 60, access: 30 },
				competitors: 12,
			} as unknown as SiteResult,
		];
		const html = renderToStaticMarkup(
			createElement(
				LocaleProvider,
				{ locale: "vi" } as never,
				createElement(SiteRadarChart, { results }),
			),
		);
		expect(html).toContain("12 điểm Ăn uống");
		expect(html).not.toContain("12 đối thủ cùng ngành");
	});
});

/* ---------------------------------------------------------------- §5.4b */

describe("§5.4b the atlas pick button never breaks a word", () => {
	test("the table button keeps one line", () => {
		const css = read("features/hue/studies/atlas.css");
		expect(block(css, ".hue-atlas tbody td button {")).toMatch(
			/white-space:\s*nowrap/,
		);
	});
});

/* ---------------------------------------------------------------- §5.4c */

const publishedPois: GeoJSON.FeatureCollection = JSON.parse(
	readPublic("public/hue/pois.geojson"),
);
const data: Data = { pois: publishedPois, wards: empty, city: empty };
const gaHue = sights.find((sight) => sight.id === "ga-hue");
if (!gaHue) throw new Error("missing ga-hue in the sight catalogue");
const gaHuePoint: Coordinates = { lon: gaHue.lon, lat: gaHue.lat };
const privatePoint: Coordinates = { lon: 107.59123, lat: 16.45123 };

/** The first named point of the published POI snapshot: public and sendable. */
const namedPoi = publishedPois.features.find((feature) => {
	if (feature.geometry?.type !== "Point") return false;
	const name = feature.properties?.name;
	return typeof name === "string" && name.trim() !== "";
});
if (!namedPoi?.geometry || namedPoi.geometry.type !== "Point")
	throw new Error("no named POI in the snapshot");
const namedAt: Coordinates = {
	lon: namedPoi.geometry.coordinates[0],
	lat: namedPoi.geometry.coordinates[1],
};

describe("§5.4c a published monument is not a private centre", () => {
	test("a catalogue sight counts as public even without a POI", () => {
		expect(gaHue.anchor.inPois).toBe(false);
		expect(publicCentre(gaHuePoint, data)).toBe(true);
	});

	test("it is not sent as a centre id the server cannot resolve", () => {
		expect(publicIds([gaHuePoint], data)).toEqual([]);
	});

	test("a named POI is public and sendable", () => {
		expect(publicCentre(namedAt, data)).toBe(true);
		expect(publicIds([namedAt], data)).toEqual([pointProperties(namedPoi).id]);
	});

	test("never relabel B as A when a centre is not sendable", () => {
		expect(publicIds([namedAt, privatePoint], data)).toEqual([]);
		expect(publicIds([privatePoint, namedAt], data)).toEqual([]);
		expect(publicIds([gaHuePoint, namedAt], data)).toEqual([]);
	});

	test("an unheard-of point is still private", () => {
		expect(publicCentre(privatePoint, data)).toBe(false);
	});

	test("the widget's private-centre note stays off for a public monument", () => {
		const scope: StudyScope = {
			wards: [],
			centers: [gaHuePoint],
			industry: "cafe",
			radiusKm: 0.5,
		};
		const html = renderToStaticMarkup(
			createElement(
				LocaleProvider,
				{ locale: "vi" } as never,
				createElement(StudyAI, {
					page: "heritage",
					locale: "vi",
					onlineBasemap: false,
					data,
					scope,
					update: () => {},
					loadRoads: () => {},
				} as never),
			),
		);
		expect(html).not.toContain("Có tâm riêng");
	});

	test("an unknown centre still raises the note", () => {
		const scope: StudyScope = {
			wards: [],
			centers: [privatePoint],
			industry: "cafe",
			radiusKm: 0.5,
		};
		const html = renderToStaticMarkup(
			createElement(
				LocaleProvider,
				{ locale: "vi" } as never,
				createElement(StudyAI, {
					page: "heritage",
					locale: "vi",
					onlineBasemap: false,
					data,
					scope,
					update: () => {},
					loadRoads: () => {},
				} as never),
			),
		);
		expect(html).toContain("Có tâm riêng");
	});
});
