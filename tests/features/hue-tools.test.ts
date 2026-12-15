import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HueTools } from "../../src/features/hue/HueTools";
import {
	clearSurvey,
	coordinateLabel,
	drawSurvey,
	formatArea,
	formatDistance,
	geojsonOrderNote,
	type MapProjection,
	measureKm,
	measureLine,
	parseCoordinate,
	polygonAreaKm2,
	radiusCircle,
	radiusCircles,
	scaleBar,
	screenCoordinates,
	setToolCollection,
	surveyOverlays,
	surveyPolygon,
	toolCollection,
	validCoordinates,
} from "../../src/features/hue/map-tools";
import { type Coordinates, distanceKm } from "../../src/features/hue/points";
import type { WemapMap } from "../../src/features/hue/wemap-map";

/** Sunflower centre in Huế; distances are great-circle from `points.ts`. */
const center = { lon: 107.58, lat: 16.46 };

/** 1 degree of latitude is ≈ 111.19 km, so 0.01° is ≈ 1.11 km. */
const near = { lon: 107.58, lat: 16.47 };

describe("measureKm", () => {
	test("sums the legs of a path", () => {
		expect(measureKm([])).toBe(0);
		expect(measureKm([center])).toBe(0);
		const total = measureKm([center, near]);
		expect(total).toBeCloseTo(distanceKm(center, near), 6);
		expect(total).toBeGreaterThan(1.1);
		expect(total).toBeLessThan(1.12);
	});

	test("skips invalid points instead of measuring NaN", () => {
		const total = measureKm([center, { lon: Number.NaN, lat: 16.46 }, near]);
		expect(Number.isFinite(total)).toBe(true);
		expect(total).toBeCloseTo(distanceKm(center, near), 6);
	});
});

describe("measureLine", () => {
	test("needs two points and keeps longitude first", () => {
		expect(measureLine([center])).toBeNull();
		const line = measureLine([center, near]);
		expect(line?.geometry.type).toBe("LineString");
		expect(line?.geometry.coordinates[0]).toEqual([107.58, 16.46]);
		expect(line?.properties?.role).toBe("measure");
	});
});

describe("surveyPolygon", () => {
	test("draws nothing below three points", () => {
		expect(surveyPolygon([center, near])).toBeNull();
	});

	test("closes the ring and keeps GeoJSON longitude-first order", () => {
		const third = { lon: 107.6, lat: 16.47 };
		const polygon = surveyPolygon([center, near, third]);
		const ring = polygon?.geometry.coordinates[0] ?? [];
		expect(ring).toHaveLength(4);
		expect(ring[0]).toEqual([107.58, 16.46]);
		expect(ring[0]).toEqual(ring[ring.length - 1]);
		for (const [lon, lat] of ring) {
			expect(lon).toBeGreaterThan(107);
			expect(lat).toBeLessThan(17);
		}
	});
});

describe("radiusCircle", () => {
	test("every vertex sits on the requested radius", () => {
		const circle = radiusCircle(center, 1);
		const ring = circle?.geometry.coordinates[0] ?? [];
		expect(ring.length).toBeGreaterThan(8);
		expect(ring[0]).toEqual(ring[ring.length - 1]);
		for (const [lon, lat] of ring) {
			const vertex = { lon, lat };
			expect(distanceKm(center, vertex)).toBeCloseTo(1, 1);
		}
	});

	test("a zero, negative or missing radius draws nothing", () => {
		expect(radiusCircle(center, 0)).toBeNull();
		expect(radiusCircle(center, -1)).toBeNull();
		expect(radiusCircle(center, Number.NaN)).toBeNull();
		expect(radiusCircle({ lon: 999, lat: 16.46 }, 1)).toBeNull();
	});
});

describe("radiusCircles", () => {
	test("compares at most two centres", () => {
		const circles = radiusCircles(
			[center, near, { lon: 107.62, lat: 16.44 }],
			1,
		);
		expect(circles).toHaveLength(2);
	});
});

describe("polygonAreaKm2", () => {
	test("approximates a projected square at its mean latitude", () => {
		const square = [
			center,
			near,
			{ lon: 107.59, lat: 16.47 },
			{ lon: 107.59, lat: 16.46 },
		];
		const area = polygonAreaKm2(square);
		// 0.01° of longitude at 16.46° is ≈ 1.068 km, 0.01° of latitude ≈ 1.106 km,
		// so a 0.01° × 0.01° square is ≈ 1.18 km².
		expect(area).toBeGreaterThan(1.1);
		expect(area).toBeLessThan(1.25);
		expect(polygonAreaKm2([center, near])).toBe(0);
	});
});

describe("units", () => {
	test("distances below one kilometre use metres", () => {
		expect(formatDistance(0.25, "vi")).toBe("250 m");
		expect(formatDistance(0.25, "en")).toBe("250 m");
		expect(formatDistance(1.234, "vi")).toBe("1,23 km");
		expect(formatDistance(1.234, "en")).toBe("1.23 km");
		expect(formatDistance(Number.NaN, "vi")).toBe("—");
	});

	test("areas below 0.01 km² use square metres", () => {
		expect(formatArea(0.25, "vi")).toBe("0,25 km²");
		expect(formatArea(0.25, "en")).toBe("0.25 km²");
		expect(formatArea(0.0005, "en")).toBe("500 m²");
		expect(formatArea(-1, "en")).toBe("—");
	});
});

describe("coordinates", () => {
	test("copied text labels latitude and longitude", () => {
		expect(coordinateLabel(center, "vi")).toBe(
			"Vĩ độ 16.46000, Kinh độ 107.58000",
		);
		expect(coordinateLabel(center, "en")).toBe(
			"Latitude 16.46000, Longitude 107.58000",
		);
		expect(geojsonOrderNote.vi).toContain("kinh độ trước");
		expect(geojsonOrderNote.en).toContain("longitude before");
	});

	test("typed coordinates accept a comma decimal and reject out of range", () => {
		expect(parseCoordinate("107,58", "16,46")).toEqual(center);
		expect(parseCoordinate("107.58", "16.46")).toEqual(center);
		expect(parseCoordinate("", "16.46")).toBeNull();
		expect(parseCoordinate("200", "16.46")).toBeNull();
		expect(parseCoordinate("107.58", "-91")).toBeNull();
		expect(validCoordinates({ lon: 180, lat: 90 })).toBe(true);
	});
});

/** 100 screen pixels span `meters`, so the scale bar has a known metre-per-pixel. */
function fakeMap(
	metersPer100Px = 100,
): MapProjection & { unprojectCalls: number } {
	const map = {
		unprojectCalls: 0,
		unproject([x]: [number, number]) {
			map.unprojectCalls += 1;
			const lonKm = 111.32 * Math.cos((center.lat * Math.PI) / 180);
			return {
				lng: center.lon + (x * metersPer100Px) / 100 / (lonKm * 1000),
				lat: center.lat,
			};
		},
	};
	// SAFETY: the fake supplies exactly the one call `scaleBar` and
	// `screenCoordinates` read; the SDK's Point/LngLat classes are not needed.
	return map as unknown as MapProjection & { unprojectCalls: number };
}

describe("scaleBar", () => {
	test("picks a round bar that fits the space", () => {
		const bar = scaleBar(fakeMap(100), 96, "vi");
		expect(bar?.meters).toBe(50);
		expect(bar?.widthPx).toBeGreaterThan(45);
		expect(bar?.widthPx).toBeLessThan(56);
		expect(bar?.label).toBe("50 m");
	});

	test("km-scale bars keep their unit", () => {
		const bar = scaleBar(fakeMap(10_000), 96, "en");
		expect(bar?.meters).toBe(5_000);
		expect(bar?.label).toBe("5 km");
	});

	test("a map that cannot project gives no bar", () => {
		const broken = {
			unproject() {
				throw new Error("disposed");
			},
		} as unknown as MapProjection;
		expect(scaleBar(broken, 96, "vi")).toBeNull();
	});
});

describe("screenCoordinates", () => {
	test("returns the point under the pointer", () => {
		const coordinates = screenCoordinates(fakeMap(100), 100, 0);
		expect(coordinates?.lat).toBeCloseTo(center.lat, 6);
		expect(coordinates?.lon).toBeGreaterThan(center.lon);
	});

	test("rejects a projection it cannot read", () => {
		const broken = {
			unproject() {
				return { lng: Number.NaN, lat: 16.46 };
			},
		} as unknown as MapProjection;
		expect(screenCoordinates(broken, 0, 0)).toBeNull();
	});
});

describe("overlays", () => {
	test("the toolbar collection tags each draft by role", () => {
		const empty = toolCollection({});
		expect(empty.features).toHaveLength(0);
		const draft = toolCollection({
			measure: [center, near],
			polygon: [center, near, { lon: 107.6, lat: 16.47 }],
			committedPolygon: [center, near, { lon: 107.61, lat: 16.47 }],
			radiusCenter: center,
			radiusKm: 1,
		});
		const roles = draft.features.map((feature) => feature.properties?.role);
		expect(roles).toEqual(["measure", "survey", "draft", "radius"]);
	});

	test("a survey keeps one polygon and at most two circles", () => {
		const overlays = surveyOverlays({
			polygon: [center, near, { lon: 107.6, lat: 16.47 }],
			centers: [center, near, { lon: 107.62, lat: 16.44 }],
			radiusKm: 1,
		});
		expect(overlays.features).toHaveLength(3);
		expect(overlays.features[0].properties?.role).toBe("survey");
	});

	test("drawing twice reuses the same source and layers", () => {
		const sources = new Map<string, unknown>();
		const layers = new Map<string, unknown>();
		const calls: string[] = [];
		const map = {
			getSource: (id: string) => sources.get(id),
			addSource: (id: string, spec: Record<string, unknown>) => {
				calls.push(`source:${id}`);
				sources.set(id, {
					...spec,
					setData: () => calls.push(`data:${id}`),
				});
			},
			getLayer: (id: string) => layers.get(id),
			addLayer: (spec: { id: string }) => {
				calls.push(`layer:${spec.id}`);
				layers.set(spec.id, spec);
			},
			removeLayer: (id: string) => layers.delete(id),
			removeSource: (id: string) => sources.delete(id),
		};
		// SAFETY: the fake implements the four source/layer calls `writeCollection`
		// makes; the SDK's private spec types are irrelevant to that check.
		const wemap = map as unknown as WemapMap;
		setToolCollection(wemap, {
			type: "FeatureCollection",
			features: [],
		});
		setToolCollection(wemap, {
			type: "FeatureCollection",
			features: [],
		});
		expect(calls.filter((call) => call.startsWith("source:"))).toHaveLength(1);
		expect(calls.filter((call) => call.startsWith("data:"))).toHaveLength(1);
		expect(calls).toContain("layer:hue-tools-fill");
		expect(calls).toContain("layer:hue-tools-line");
		expect(calls).toContain("layer:hue-tools-draft");
		drawSurvey(wemap, { centers: [center], radiusKm: 1 });
		expect(calls).toContain("source:hue-survey");
		expect(calls).toContain("layer:hue-survey-fill");
		clearSurvey(wemap);
		expect(sources.has("hue-survey")).toBe(true);
	});
});

describe("HueTools", () => {
	const render = (
		locale: "vi" | "en",
		map: WemapMap | null = null,
		centers: Coordinates[] = [],
	) =>
		renderToStaticMarkup(
			createElement(HueTools, {
				map,
				centers,
				polygon: [],
				onCenter: () => undefined,
				onPolygon: () => undefined,
				radiusKm: 1,
				onRadius: () => undefined,
				locale,
			}),
		);

	test("reflects restored centres and clearing them from the analysis", () => {
		expect(render("vi", null, [{ lon: 107.6, lat: 16.4 }])).toContain("Tâm:");
		expect(render("vi")).not.toContain("Tâm:");
	});
	test("is a labelled toolbar with an on/off state per tool", () => {
		const html = render("vi");
		expect(html).toContain('role="toolbar"');
		expect(html).toContain('aria-label="Công cụ bản đồ"');
		expect(html).toContain("Đo khoảng cách");
		expect(html).toContain("Vẽ vùng khảo sát");
		expect(html).toContain("Toàn màn hình");
		// Three tools plus the fullscreen toggle each expose their on/off state.
		expect(html.match(/aria-pressed="false"/g)?.length).toBe(4);
	});

	test("offers typed coordinates and the radius field with units", () => {
		const html = render("vi");
		expect(html).toContain("Nhập tọa độ");
		expect(html).toContain("Kinh độ");
		expect(html).toContain("Vĩ độ");
		expect(html).toContain("km");
		expect(html).toContain("GeoJSON ghi kinh độ trước");
		expect(html).toContain("Bản đồ chưa sẵn sàng");
	});

	test("switches every label to English", () => {
		const html = render("en");
		expect(html).toContain('aria-label="Map tools"');
		expect(html).toContain("Measure distance");
		expect(html).toContain("Longitude");
		expect(html).toContain("GeoJSON keeps longitude before latitude");
		expect(html).not.toContain("Kinh độ");
	});

	test("copy stays disabled until the pointer reports a position", () => {
		const html = render("en");
		expect(html).toContain(
			"Move the pointer over the map to read coordinates.",
		);
		expect(html).toMatch(/<button[^>]*aria-label="Copy coordinates"/);
		expect(html).toMatch(
			/<button[^>]*disabled=""[^>]*aria-label="Copy coordinates"/,
		);
	});
});
