import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OpenLayersCompareMap } from "../../src/features/hue/engines/OpenLayersCompareMap";
import type { Data } from "../../src/features/hue/model";
import type { Coordinates } from "../../src/features/hue/points";
import {
	Compare,
	clampCompareZoom,
	compareEngineReducer,
	compareZoomToMapZoom,
	createInitialCompareEngineState,
	linkedPaneTarget,
	linkPanes,
	mapZoomToCompareZoom,
	resolvePaneReadyView,
	wrapWemapCamera,
} from "../../src/features/hue/studies/Compare";
import {
	demoCenters,
	type StudyScope,
} from "../../src/features/hue/studies/study";
import type { WemapMap } from "../../src/features/hue/wemap-map";
import { LocaleProvider } from "../../src/lib/i18n/provider";

const emptyCollection: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};

const minimalData: Data = {
	version: "test-compare-engines",
	city: emptyCollection,
	wards: emptyCollection,
	pois: emptyCollection,
	companies: emptyCollection,
};

const demoScope: StudyScope = {
	wards: [],
	centers: demoCenters,
	industry: "cafe",
	radiusKm: 0.5,
};

function renderCompareHtml(
	locale: "vi" | "en",
	overrides: Record<string, unknown> = {},
): string {
	return renderToStaticMarkup(
		createElement(
			LocaleProvider,
			{ locale } as never,
			createElement(Compare, {
				locale,
				onlineBasemap: false,
				data: minimalData,
				scope: demoScope,
				update: () => {},
				loadRoads: () => {},
				...overrides,
			} as never),
		),
	);
}

describe("CMP-02 · three independent Compare engines, native substyles, lazy SDK", () => {
	test("Compare renders three engine choices per pane and labels MapLibre and WeMap separately", () => {
		const html = renderCompareHtml("vi");
		expect(html).toContain("OpenLayers Vệ tinh");
		expect(html).toContain(">MapLibre<");
		expect(html).toContain(">WeMap<");
		expect(html).not.toContain("MapLibre / WeMap");
	});

	test("Compare shows WeMap disabled with a bilingual reason when the server has no token", () => {
		const vi = renderCompareHtml("vi", { onlineBasemap: false });
		const weMapButtonsVi = vi.match(/<button[^>]*>WeMap<\/button>/g) ?? [];
		expect(weMapButtonsVi).toHaveLength(2);
		for (const button of weMapButtonsVi) {
			expect(button).toContain("disabled");
			expect(button).toContain("Thiếu cấu hình WeMap");
		}
		expect(vi).toContain("Thiếu cấu hình WeMap trên máy chủ.");

		const en = renderCompareHtml("en", { onlineBasemap: false });
		const weMapButtonsEn = en.match(/<button[^>]*>WeMap<\/button>/g) ?? [];
		expect(weMapButtonsEn).toHaveLength(2);
		for (const button of weMapButtonsEn) {
			expect(button).toContain("disabled");
			expect(button).toContain("WeMap is not configured");
		}
		expect(en).toContain("WeMap is not configured on this server.");
	});

	test("Compare enables the WeMap choice when the server reports availability", () => {
		const html = renderCompareHtml("vi", { onlineBasemap: true });
		const weMapButtons = html.match(/<button[^>]*>WeMap<\/button>/g) ?? [];
		expect(weMapButtons).toHaveLength(2);
		for (const button of weMapButtons) {
			expect(button).not.toContain("disabled");
		}
		expect(html).not.toContain("Thiếu cấu hình WeMap trên máy chủ.");
	});

	test("Compare lazy-loads StudyMap and keeps wemap CSS out of its static graph", () => {
		const source = readFileSync(
			join(import.meta.dir, "../../src/features/hue/studies/Compare.tsx"),
			"utf8",
		);
		expect(source).not.toMatch(
			/^import\s+(?!type\b)[^\n]*["']\.\/StudyMap["']/m,
		);
		expect(source).not.toContain("wemap-gl-js/wemap-gl.css");
		expect(source).toMatch(/import\("\.\/StudyMap"\)/);
		expect(source).not.toMatch(
			/^import\s+(?!type\b)[^\n]*["']\.\.\/wemap-map["']/m,
		);
		expect(source).not.toMatch(
			/^import\s+(?!type\b)[^\n]*["']\.\.\/HueMap["']/m,
		);
	});

	test("OpenLayers keeps its own native sub-basemap and can restore a chosen one", () => {
		const site: Coordinates = demoCenters[0];
		const html = renderToStaticMarkup(
			createElement(OpenLayersCompareMap, {
				locale: "vi",
				data: minimalData,
				centers: [site],
				radiusKm: 0.5,
				initialBasemap: "osm",
				label: "Khung A",
				siteLabel: "A",
			}),
		);
		expect(html).toContain('data-map-basemap="osm"');
		expect(html).toContain("OSM");
	});
});

describe("CMP-02 · camera scale conversion between OpenLayers and MapLibre/WeMap", () => {
	test("OpenLayers 256px zoom maps to the one-lower 512px MapLibre/WeMap zoom", () => {
		expect(compareZoomToMapZoom(15)).toBe(14);
		expect(mapZoomToCompareZoom(14)).toBe(15);
		expect(clampCompareZoom(2)).toBe(8);
		expect(clampCompareZoom(99)).toBe(19);
		expect(clampCompareZoom(Number.NaN)).toBe(15);
	});

	test("equal canvas boxes and zoom conversion keep the same ground scale", () => {
		// OpenLayers 256px tiles at z15 and MapLibre/WeMap 512px tiles at z14 both
		// span 8.39M world pixels, so one metre covers the same screen pixels.
		const olWorldPx = 256 * 2 ** 15;
		const mapWorldPx = 512 * 2 ** compareZoomToMapZoom(15);
		expect(mapWorldPx).toBe(olWorldPx);
		expect(mapZoomToCompareZoom(compareZoomToMapZoom(15))).toBe(15);
	});

	test("wrapWemapCamera reports canonical zoom and converts jumpTo zoom back", () => {
		const map = {
			center: { lng: 107.5, lat: 16.45 },
			zoom: 14,
			jumpCalls: [] as Array<Record<string, unknown>>,
			listeners: new Map<string, () => void>(),
			getCenter() {
				return this.center;
			},
			getZoom() {
				return this.zoom;
			},
			jumpTo(options: Record<string, unknown>) {
				this.jumpCalls.push(options);
			},
			on(event: string, listener: () => void) {
				this.listeners.set(event, listener);
			},
			off(event: string, listener: () => void) {
				if (this.listeners.get(event) === listener)
					this.listeners.delete(event);
			},
		};
		const camera = wrapWemapCamera(map as unknown as WemapMap);
		expect(camera.getZoom()).toBe(15);
		expect(camera.getCenter()).toEqual({ lng: 107.5, lat: 16.45 });

		camera.jumpTo({ center: [107.6, 16.5], zoom: 16 });
		expect(map.jumpCalls).toEqual([{ center: [107.6, 16.5], zoom: 15 }]);

		camera.jumpTo({ zoom: 99 });
		expect(map.jumpCalls[1]).toEqual({ zoom: 18 });

		const offMove = camera.onMove(() => {});
		expect(map.listeners.has("move")).toBe(true);
		offMove();
		expect(map.listeners.has("move")).toBe(false);
	});

	test("linkPanes keeps one scale across a wrapped MapLibre/WeMap camera and an OpenLayers camera", () => {
		const mapListeners = new Map<string, Set<() => void>>();
		const map = {
			center: { lng: 107.5, lat: 16.45 },
			zoom: 15,
			jumpToCalls: [] as Array<Record<string, unknown>>,
			getCenter() {
				return this.center;
			},
			getZoom() {
				return this.zoom;
			},
			jumpTo(options: Record<string, unknown>) {
				this.jumpToCalls.push(options);
			},
			on(event: string, listener: () => void) {
				const set = mapListeners.get(event) ?? new Set();
				set.add(listener);
				mapListeners.set(event, set);
			},
			off(event: string, listener: () => void) {
				mapListeners.get(event)?.delete(listener);
			},
		};
		const leftCamera = wrapWemapCamera(map as unknown as WemapMap);
		const rightState = {
			center: { lng: 107.6, lat: 16.46 },
			zoom: 15,
			jumpToCalls: [] as Array<{ center?: [number, number]; zoom?: number }>,
		};
		const rightMoves = new Set<() => void>();
		const rightEnds = new Set<() => void>();
		const rightCamera = {
			getCenter: () => rightState.center,
			getZoom: () => rightState.zoom,
			jumpTo: (options: { center?: [number, number]; zoom?: number }) => {
				if (options.center) {
					rightState.center = {
						lng: options.center[0],
						lat: options.center[1],
					};
				}
				if (typeof options.zoom === "number") rightState.zoom = options.zoom;
				rightState.jumpToCalls.push(options);
			},
			onMove: (listener: () => void) => {
				rightMoves.add(listener);
				return () => rightMoves.delete(listener);
			},
			onMoveEnd: (listener: () => void) => {
				rightEnds.add(listener);
				return () => rightEnds.delete(listener);
			},
		};
		const settle: number[] = [];
		const cleanup = linkPanes(
			leftCamera,
			rightCamera,
			{ lon: 107.5, lat: 16.45 },
			{ lon: 107.6, lat: 16.46 },
			(zoom) => settle.push(zoom),
		);
		// Move the MapLibre/WeMap map: its canonical zoom is map zoom + 1.
		map.center = { lng: 107.52, lat: 16.47 };
		map.zoom = 15;
		mapListeners.get("move")?.forEach((listener) => {
			listener();
		});
		expect(rightState.jumpToCalls).toEqual([
			{
				center: [107.62, 16.48],
				zoom: 16,
			},
		]);
		// The follower's own move must not bounce the leader back.
		rightMoves.forEach((listener) => {
			listener();
		});
		expect(map.jumpToCalls).toEqual([]);
		rightEnds.forEach((listener) => {
			listener();
		});
		expect(settle).toEqual([16]);
		expect(
			linkedPaneTarget(
				leftCamera.getCenter(),
				{ lon: 107.5, lat: 16.45 },
				{ lon: 107.6, lat: 16.46 },
			),
		).toEqual([107.62, 16.48]);
		cleanup();
		expect(rightMoves.size).toBe(0);
		expect(rightEnds.size).toBe(0);
	});

	test("resolvePaneReadyView restores a saved view and aligns to a linked peer", () => {
		const base: Coordinates = demoCenters[0];
		const otherBase: Coordinates = demoCenters[1];
		expect(
			resolvePaneReadyView({
				linked: false,
				other: null,
				base,
				restore: { center: { lon: 107.58, lat: 16.468 }, zoom: 16 },
				fallbackZoom: 15,
			}),
		).toEqual({ center: [107.58, 16.468], zoom: 16 });

		expect(
			resolvePaneReadyView({
				linked: true,
				other: {
					center: { lng: 107.59, lat: 16.47 },
					zoom: 16,
					base: otherBase,
				},
				base,
				restore: { center: { lon: 107.5, lat: 16.4 }, zoom: 12 },
				fallbackZoom: 15,
			}),
		).toEqual({
			center: linkedPaneTarget({ lng: 107.59, lat: 16.47 }, otherBase, base),
			zoom: 16,
		});

		expect(
			resolvePaneReadyView({
				linked: true,
				other: null,
				base,
				restore: null,
				fallbackZoom: 21,
			}),
		).toEqual({ center: [base.lon, base.lat], zoom: 19 });

		expect(
			resolvePaneReadyView({
				linked: false,
				other: null,
				base: null,
				restore: null,
				fallbackZoom: 15,
			}),
		).toBeNull();
	});
});

describe("CMP-02 · engine failure, retry and stale response guards", () => {
	const select = (
		state: ReturnType<typeof createInitialCompareEngineState>,
		slot: 0 | 1,
		engine: "openlayers" | "maplibre" | "wemap",
	) => compareEngineReducer(state, { type: "select", slot, engine });

	test("falls back to the last working engine, keeps the retry notice, and ignores stale callbacks", () => {
		let state = createInitialCompareEngineState();
		expect(state.engines).toEqual(["openlayers", "openlayers"]);
		state = select(state, 0, "wemap");
		expect(state.engines).toEqual(["wemap", "openlayers"]);
		expect(state.runs).toEqual([1, 0]);

		const staleFail = compareEngineReducer(state, {
			type: "fail",
			slot: 0,
			run: 0,
			engine: "wemap",
		});
		expect(staleFail).toBe(state);

		state = compareEngineReducer(state, {
			type: "fail",
			slot: 0,
			run: 1,
			engine: "wemap",
		});
		expect(state.engines).toEqual(["openlayers", "openlayers"]);
		expect(state.runs).toEqual([2, 0]);
		expect(state.failures[0]).toEqual({
			engine: "wemap",
			fallback: "openlayers",
		});
		expect(state.engines[1]).toBe("openlayers");
		expect(state.runs[1]).toBe(0);

		// The fallback renderer becoming ready must not dismiss the failure notice.
		state = compareEngineReducer(state, {
			type: "ready",
			slot: 0,
			run: 2,
			engine: "openlayers",
		});
		expect(state.failures[0]).toEqual({
			engine: "wemap",
			fallback: "openlayers",
		});

		state = compareEngineReducer(state, { type: "retry", slot: 0 });
		expect(state.engines[0]).toBe("wemap");
		expect(state.runs[0]).toBe(3);
		expect(state.failures[0]).toBeNull();

		state = compareEngineReducer(state, {
			type: "ready",
			slot: 0,
			run: 3,
			engine: "wemap",
		});
		expect(state.lastGood[0]).toBe("wemap");
		expect(state.failures[0]).toBeNull();

		// A ready callback from an older attempt is ignored.
		expect(
			compareEngineReducer(state, {
				type: "ready",
				slot: 0,
				run: 1,
				engine: "wemap",
			}),
		).toBe(state);

		// A post-ready failure falls back to the previously working engine.
		state = select(state, 0, "maplibre");
		expect(state.engines[0]).toBe("maplibre");
		expect(state.fallback[0]).toBe("wemap");
		const maplibreRun = state.runs[0];
		state = compareEngineReducer(state, {
			type: "fail",
			slot: 0,
			run: maplibreRun,
			engine: "maplibre",
		});
		expect(state.engines[0]).toBe("wemap");
		expect(state.failures[0]).toEqual({
			engine: "maplibre",
			fallback: "wemap",
		});
	});

	test("pane engines stay independent during rapid switches", () => {
		let state = createInitialCompareEngineState();
		state = select(state, 0, "maplibre");
		state = select(state, 1, "wemap");
		expect(state.engines).toEqual(["maplibre", "wemap"]);
		expect(state.runs).toEqual([1, 1]);

		state = compareEngineReducer(state, {
			type: "ready",
			slot: 0,
			run: 1,
			engine: "maplibre",
		});
		state = compareEngineReducer(state, {
			type: "ready",
			slot: 1,
			run: 1,
			engine: "wemap",
		});
		expect(state.lastGood).toEqual(["maplibre", "wemap"]);

		// Fast A → OpenLayers → MapLibre; the old failure must be ignored.
		state = select(state, 0, "openlayers");
		const oldRun = state.runs[0];
		state = select(state, 0, "maplibre");
		expect(state.runs[0]).toBe(oldRun + 1);
		const stale = compareEngineReducer(state, {
			type: "fail",
			slot: 0,
			run: oldRun,
			engine: "openlayers",
		});
		expect(stale).toBe(state);
		expect(state.engines[1]).toBe("wemap");
		expect(state.runs[1]).toBe(1);
	});
});
