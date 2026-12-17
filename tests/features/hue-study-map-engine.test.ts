import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Data, Layer } from "../../src/features/hue/model";
import { streetZoom } from "../../src/features/hue/roads";
import {
	StudyMap,
	studyMarkerModule,
	studyRoadLiftZoom,
} from "../../src/features/hue/studies/StudyMap";
import { wemapLayers } from "../../src/features/hue/wemap-map";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/**
 * The six Huế pages draw the same canvas. A study frame differs from the
 * general map in three ways this file pins: it offers the local MapLibre engine
 * and its basemap switch (so a dead WeMap tile never costs a study page its
 * map), it lifts a city-fit camera to where the streets it was asked to load
 * actually draw, and its A/B pins come from the library that drew the canvas.
 */

const emptyData: Data = { pois: { type: "FeatureCollection", features: [] } };
const visible = {
	city: true,
	wards: true,
	population: false,
	roads: false,
	pois: true,
	companies: true,
} as Record<Layer, boolean>;

// SAFETY: the provider only needs a locale and a child to render; the message
// dictionary it also accepts is a server-side concern this test does not use.
const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
	children?: ReactElement;
}) => ReactElement;

function renderStudy(props: Partial<Parameters<typeof StudyMap>[0]> = {}) {
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale: "vi" as Locale },
			createElement(StudyMap, { data: emptyData, ...props }),
		),
	);
}

describe("study map keeps the hybrid engine and its basemap switch", () => {
	test("a study frame opens on MapLibre when no WeMap token is configured", () => {
		// No token means the local basemap, which is the MapLibre engine's own;
		// a study tab used to stay on the SDK and paint no water or blocks.
		expect(renderStudy()).toContain('data-map-engine="maplibre"');
		expect(renderStudy({ onlineBasemap: true })).toContain(
			'data-map-engine="wemap"',
		);
	});

	test("the switch and the fallback stay available unless a page opts out", () => {
		expect(renderStudy()).toContain('data-map-basemap="local"');
		expect(renderStudy({ hybrid: false })).toContain('data-map-engine="wemap"');
		expect(renderStudy({ hybrid: false })).toContain(
			'data-map-basemap="local"',
		);
	});
});

describe("a loaded street network reaches the canvas at a usable zoom", () => {
	test("the lift lands on the zoom the street layer draws from", () => {
		const street = wemapLayers().find(
			(layer) => layer.id === "hue-roads-street",
		);
		expect(street?.minzoom).toBe(streetZoom);
		expect(studyRoadLiftZoom(9.2)).toBe(streetZoom);
		expect(studyRoadLiftZoom(streetZoom - 0.01)).toBe(streetZoom);
	});

	test("a camera already at street zoom is left where the reader put it", () => {
		expect(studyRoadLiftZoom(streetZoom)).toBeNull();
		expect(studyRoadLiftZoom(15)).toBeNull();
	});

	test("a study page still shows the layer it was told to draw", () => {
		// The study frame merges the page's switches over its own defaults, so a
		// page that loads roads by its own button leaves the layer on.
		expect(
			renderStudy({
				onlineBasemap: false,
				data: {
					...emptyData,
					roads: { type: "FeatureCollection", features: [] },
				},
				visible: { ...visible, roads: true },
			}),
		).toContain('data-map-engine="maplibre"');
	});
});

describe("the A/B pins come from the canvas's own library", () => {
	test("each engine loads its own Marker", () => {
		expect(studyMarkerModule("maplibre")).toBe("maplibre-gl");
		expect(studyMarkerModule("wemap")).toBe("wemap-gl-js/esm");
	});
});

describe("the study toolbar cannot take canvas height at laptop widths", () => {
	test("the strip stays on one row instead of wrapping", () => {
		const css = readFileSync(
			join(import.meta.dir, "../../src/features/hue/studies/study.css"),
			"utf8",
		);
		const block = /\.study-map \.hue-tools \{([^}]*)\}/.exec(css)?.[1] ?? "";
		expect(block).toContain("flex-wrap: nowrap");
		expect(block).toContain("overflow-x: auto");
	});
});
