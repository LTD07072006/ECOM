import { describe, expect, test } from "bun:test";
import { hueAtlasInkPalette } from "../../src/features/hue/hue-map-palette";
import { colors } from "../../src/features/hue/model";
import {
	hueDarkOverviewPaint,
	hueDarkOverviewZoom,
	wemapCityLineColor,
	wemapCityLineOpacity,
	wemapLayers,
	wemapRoadInk,
	wemapThoroughfareColor,
	wemapWardLineColor,
	wemapWardLineWidth,
} from "../../src/features/hue/wemap-map";

/**
 * QA-03.2: the dark `Tối (Heatmap)` basemap went black at the whole-city zoom.
 * The ward rim (#475569) sat under the streets, the city outline kept its bright
 * ink and the thoroughfares took the ward tone, so at z8–z11.5 the province read
 * as one dark field with no boundary. The overview band now lifts each boundary
 * to its own tone and hands back to the core ink by z13.
 */

type LayerSpec = {
	id: string;
	paint?: Record<string, unknown>;
};

const layer = (id: string): LayerSpec | undefined =>
	wemapLayers().find((item) => item.id === id) as LayerSpec | undefined;

/** Sum of the RGB channels, the cheap "is this lighter" reading used below. */
const luminance = (hex: string) => {
	const value = hex.replace("#", "");
	return (
		Number.parseInt(value.slice(0, 2), 16) +
		Number.parseInt(value.slice(2, 4), 16) +
		Number.parseInt(value.slice(4, 6), 16)
	);
};

/**
 * The zoom stops of an `interpolate` ladder built on `["zoom"]`; `null` for a
 * flat literal. Only this module's own ladders are read, so nothing else is
 * silently treated as one.
 */
function zoomStops(paint: unknown): Array<[number, string]> | null {
	if (!Array.isArray(paint)) return null;
	const [operator, , input, ...rest] = paint as unknown[];
	if (operator !== "interpolate") return null;
	if (!Array.isArray(input) || input[0] !== "zoom") return null;
	const stops: Array<[number, string]> = [];
	for (let index = 0; index < rest.length; index += 2)
		stops.push([rest[index] as number, rest[index + 1] as string]);
	return stops;
}

/** The colour a `paint` property has at a zoom, at one of its own stops. */
function colorAt(paint: unknown, zoom: number): string | undefined {
	if (typeof paint === "string") return paint;
	return zoomStops(paint)?.find(([stop]) => stop === zoom)?.[1];
}

/** A numeric paint value at a zoom, interpolated between the ladder's stops. */
function numberAt(paint: unknown, zoom: number): number {
	if (typeof paint === "number") return paint;
	const stops = zoomStops(paint)?.map(([stop, value]) => [
		stop,
		Number(value),
	]) as Array<[number, number]> | undefined;
	if (!stops?.length) throw new Error("not a numeric ladder");
	if (zoom <= stops[0][0]) return stops[0][1];
	for (let index = 1; index < stops.length; index += 1) {
		const [from, fromValue] = stops[index - 1];
		const [to, toValue] = stops[index];
		if (zoom > to) continue;
		const ratio = to === from ? 0 : (zoom - from) / (to - from);
		return fromValue + ratio * (toValue - fromValue);
	}
	return stops[stops.length - 1][1];
}

describe("QA-03.2 the dark overview keeps every boundary readable", () => {
	test("the band is the whole-city zoom, not the core", () => {
		expect(hueDarkOverviewZoom.from).toBe(8);
		expect(hueDarkOverviewZoom.to).toBeGreaterThan(hueDarkOverviewZoom.from);
		expect(hueDarkOverviewZoom.to).toBeLessThanOrEqual(12);
		expect(hueDarkOverviewZoom.core).toBeGreaterThan(hueDarkOverviewZoom.to);
	});

	test("the ward rim lifts over the overview and hands back at the core", () => {
		const rim = wemapWardLineColor("dark");
		expect(colorAt(rim, hueDarkOverviewZoom.from)).toBe(
			hueDarkOverviewPaint.wardLine,
		);
		expect(colorAt(rim, hueDarkOverviewZoom.to)).toBe(
			hueDarkOverviewPaint.wardLine,
		);
		expect(colorAt(rim, hueDarkOverviewZoom.core)).toBe(
			hueAtlasInkPalette.boundary,
		);
		// 40 boundaries, not one black field: the overview rim is the lighter tone.
		expect(luminance(hueDarkOverviewPaint.wardLine)).toBeGreaterThan(
			luminance(hueAtlasInkPalette.boundary),
		);
	});

	test("the overview rim is heavier than the core rim", () => {
		const width = wemapWardLineWidth("dark");
		expect(numberAt(width, hueDarkOverviewZoom.from)).toBe(
			hueDarkOverviewPaint.wardLineWidth,
		);
		expect(numberAt(width, hueDarkOverviewZoom.to)).toBe(
			hueDarkOverviewPaint.wardLineWidth,
		);
		expect(numberAt(width, 14)).toBeCloseTo(1.8, 5);
		// Still a boundary, never a route mark.
		expect(hueDarkOverviewPaint.wardLineWidth).toBeLessThan(2.5);
	});

	test("the city outline is its own tone over the overview", () => {
		expect(colorAt(wemapCityLineColor("dark"), hueDarkOverviewZoom.from)).toBe(
			hueDarkOverviewPaint.cityLine,
		);
		expect(colorAt(wemapCityLineColor("dark"), hueDarkOverviewZoom.core)).toBe(
			hueAtlasInkPalette.cityLine,
		);
		expect(
			numberAt(wemapCityLineOpacity("dark"), hueDarkOverviewZoom.from),
		).toBe(hueDarkOverviewPaint.cityLineOpacity);
		expect(numberAt(wemapCityLineOpacity("dark"), 13)).toBe(0.95);
		// Visible, and still translucent enough to read the tiles under it.
		expect(hueDarkOverviewPaint.cityLineOpacity).toBeGreaterThan(0.5);
		expect(hueDarkOverviewPaint.cityLineOpacity).toBeLessThan(1);
	});

	test("a thoroughfare keeps a tone of its own between the rim and the casing", () => {
		const road = wemapThoroughfareColor("dark");
		expect(colorAt(road, hueDarkOverviewZoom.from)).toBe(
			hueDarkOverviewPaint.thoroughfare,
		);
		expect(colorAt(road, hueDarkOverviewZoom.core)).toBe(
			wemapRoadInk("dark").thoroughfare,
		);
		const casing = luminance(wemapRoadInk("dark").casing);
		const canvas = luminance(hueAtlasInkPalette.paper);
		for (const tone of [
			hueDarkOverviewPaint.thoroughfare,
			hueDarkOverviewPaint.wardLine,
			hueDarkOverviewPaint.cityLine,
		] as const)
			expect(luminance(tone)).toBeGreaterThan(canvas);
		expect(luminance(hueDarkOverviewPaint.thoroughfare)).toBeGreaterThan(
			casing,
		);
		// The rim is the brightest boundary, so the ward grid wins the overview.
		expect(luminance(hueDarkOverviewPaint.wardLine)).toBeGreaterThan(
			luminance(hueDarkOverviewPaint.thoroughfare),
		);
	});

	test("every bright mode keeps the flat ink it shipped with", () => {
		for (const mode of ["light", "3d", "minimal"] as const) {
			expect(wemapWardLineColor(mode)).toBe(colors.wards);
			expect(wemapThoroughfareColor(mode)).toBe(colors.roads);
			expect(wemapCityLineColor(mode)).toBe(colors.city);
			expect(wemapCityLineOpacity(mode)).toBe(0.95);
		}
	});

	test("the shipped layer specs stay bright, and only the mode repaints them", () => {
		expect(layer("hue-wards-line")?.paint?.["line-color"]).toBe(colors.wards);
		expect(layer("hue-roads-thoroughfare")?.paint?.["line-color"]).toBe(
			colors.roads,
		);
		expect(layer("hue-city-line")?.paint?.["line-color"]).toBe(colors.city);
	});
});
