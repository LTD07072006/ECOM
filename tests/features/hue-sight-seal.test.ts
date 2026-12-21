import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	type MapIcon,
	type MapIconCanvas,
	type MapIconContext,
	mapIconById,
	mapIconGlyphBox,
	mapIconImage,
	mapIconPixelRatio,
	mapIcons,
	paintMapGlyph,
	paintMapIcon,
} from "../../src/features/hue/map-icons";
import { SightSeal } from "../../src/features/hue/SightSeal";
import {
	SIGHT_SEAL_GLYPH_GRID,
	SIGHT_SEAL_GLYPH_STROKE,
	SIGHT_SEAL_INNER_POINTS,
	SIGHT_SEAL_OUTER_POINTS,
	SIGHT_SEAL_PALETTE,
	SIGHT_SEAL_VIEWBOX,
	type SightSealMark,
	type SightSealPoint,
	sightSealGlyphKey,
	sightSealGlyphs,
} from "../../src/features/hue/sight-seal-art";
import { sights } from "../../src/features/hue/sights-data";

const openingIds = [
	"ngo-mon",
	"dien-thai-hoa",
	"ky-dai",
	"bao-tang-co-vat",
	"truong-tien",
	"cho-dong-ba",
] as const;

function markPoints(mark: SightSealMark): SightSealPoint[] {
	if (mark.kind === "circle") {
		return [
			[mark.cx - mark.r, mark.cy - mark.r],
			[mark.cx + mark.r, mark.cy + mark.r],
		];
	}
	return [...mark.points];
}

type RecordedContext = MapIconContext & {
	points: [number, number][];
	calls: string[];
	fillColors: string[];
	strokeColors: string[];
};

function fakeContext(): RecordedContext {
	const points: [number, number][] = [];
	const calls: string[] = [];
	const fillColors: string[] = [];
	const strokeColors: string[] = [];
	const context = {
		points,
		calls,
		fillColors,
		strokeColors,
		lineWidth: 0,
		strokeStyle: "",
		fillStyle: "",
		shadowColor: "",
		shadowBlur: 0,
		shadowOffsetY: 0,
	} as unknown as RecordedContext;
	const record =
		(name: string) =>
		(...args: unknown[]): undefined => {
			calls.push(name);
			const numbers = args.filter(
				(value): value is number => typeof value === "number",
			);
			if (name === "moveTo" || name === "lineTo")
				points.push([numbers[0], numbers[1]]);
			if (name === "bezierCurveTo") points.push([numbers[4], numbers[5]]);
			if (name === "arc") {
				const [x, y, r] = numbers;
				points.push([x - r, y - r], [x + r, y + r]);
			}
			if (name === "fill") fillColors.push(String(context.fillStyle));
			if (name === "stroke") strokeColors.push(String(context.strokeStyle));
			return undefined;
		};
	for (const name of [
		"beginPath",
		"closePath",
		"moveTo",
		"lineTo",
		"bezierCurveTo",
		"arc",
		"fill",
		"stroke",
		"scale",
	]) {
		(context as unknown as Record<string, unknown>)[name] = record(name);
	}
	(context as unknown as Record<string, unknown>).getImageData = (
		_x: number,
		_y: number,
		width: number,
		height: number,
	) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
	return context;
}

function fakeCanvas(
	width: number,
	height: number,
	context: RecordedContext,
): MapIconCanvas {
	return {
		width,
		height,
		getContext: () => context as MapIconContext,
	} as MapIconCanvas;
}

const inside = (icon: MapIcon, points: [number, number][]): boolean => {
	const box = mapIconGlyphBox(icon);
	return points.every(
		([x, y]) =>
			x >= box.x0 - 0.001 &&
			x <= box.x1 + 0.001 &&
			y >= box.y0 - 0.001 &&
			y <= box.y1 + 0.001,
	);
};

describe("Huế sight seals", () => {
	test("palette and double-rule geometry carry the approved vermilion and gold", () => {
		expect(SIGHT_SEAL_PALETTE.vermilion).toBe("#9e2a2b");
		expect(SIGHT_SEAL_PALETTE.gold).toBe("#b58938");
		expect(SIGHT_SEAL_GLYPH_STROKE).toBeGreaterThanOrEqual(2);
		expect(SIGHT_SEAL_VIEWBOX).toBe(48);
		expect(SIGHT_SEAL_OUTER_POINTS).toHaveLength(8);
		expect(SIGHT_SEAL_INNER_POINTS).toHaveLength(4);
		// Outer chamfered seal rule wraps an inner square rule with a real gap.
		const outerXs = SIGHT_SEAL_OUTER_POINTS.map(([x]) => x);
		const outerYs = SIGHT_SEAL_OUTER_POINTS.map(([, y]) => y);
		const innerXs = SIGHT_SEAL_INNER_POINTS.map(([x]) => x);
		const innerYs = SIGHT_SEAL_INNER_POINTS.map(([, y]) => y);
		expect(Math.min(...outerXs)).toBeLessThan(Math.min(...innerXs));
		expect(Math.max(...outerXs)).toBeGreaterThan(Math.max(...innerXs));
		expect(Math.min(...outerYs)).toBeLessThan(Math.min(...innerYs));
		expect(Math.max(...outerYs)).toBeGreaterThan(Math.max(...innerYs));
	});

	test("six opening sights and other categories get distinct hand-drawn glyphs", () => {
		for (const id of openingIds) {
			expect(sightSealGlyphKey(id)).toBe(id);
			expect(sightSealGlyphs[id].length).toBeGreaterThan(1);
		}
		expect(sightSealGlyphKey("hai-van-quan")).toBe("pass");
		expect(sightSealGlyphKey("thien-mu")).toBe("pagoda");
		expect(sightSealGlyphKey("lang-khai-dinh")).toBe("tomb");
		expect(sightSealGlyphKey("cung-an-dinh")).toBe("dien-thai-hoa");
		expect(sightSealGlyphKey("phu-cam")).toBe("church");
		expect(sightSealGlyphKey("ga-hue")).toBe("station");
		expect(sightSealGlyphKey("doi-vong-canh")).toBe("hill");
		expect(sightSealGlyphKey("pha-tam-giang")).toBe("lagoon");
		// A published OSM anchor resolves to the same sight and glyph.
		expect(sightSealGlyphKey("way/172657562")).toBe("ngo-mon");
		expect(sightSealGlyphKey("missing-sight")).toBe("fallback");
		expect(sightSealGlyphKey("")).toBe("fallback");
		const keys = Object.keys(sightSealGlyphs);
		expect(new Set(keys).size).toBe(keys.length);
		for (const sight of sights)
			expect(sightSealGlyphKey(sight.id)).not.toBe("fallback");
		// Every category in the catalogue has its own drawn silhouette.
		const signatures = new Set(
			Object.entries(sightSealGlyphs).map(([, marks]) => JSON.stringify(marks)),
		);
		expect(signatures.size).toBe(keys.length);
	});

	test("glyph geometry stays inside the seal field at readable weight", () => {
		for (const [key, marks] of Object.entries(sightSealGlyphs)) {
			expect(marks.length, key).toBeGreaterThan(1);
			for (const mark of marks) {
				for (const [x, y] of markPoints(mark)) {
					expect(x, key).toBeGreaterThanOrEqual(1);
					expect(x, key).toBeLessThanOrEqual(23);
					expect(y, key).toBeGreaterThanOrEqual(1);
					expect(y, key).toBeLessThanOrEqual(23);
				}
			}
		}
		// Thick strokes keep small map markers legible.
		expect(SIGHT_SEAL_GLYPH_STROKE / SIGHT_SEAL_GLYPH_GRID).toBeGreaterThan(
			0.08,
		);
	});

	test("SightSeal renders an accessible seal with outer and inner rules", () => {
		const html = renderToStaticMarkup(
			createElement(SightSeal, { id: "ngo-mon" }),
		);
		expect(html).toContain('viewBox="0 0 48 48"');
		expect(html).toContain('data-sight="ngo-mon"');
		expect(html).toContain('data-seal-glyph="ngo-mon"');
		expect(html).toContain('aria-hidden="true"');
		expect(html).toContain('focusable="false"');
		expect(html).toContain(SIGHT_SEAL_PALETTE.vermilion);
		expect(html).toContain(SIGHT_SEAL_PALETTE.gold);
		expect(html).toContain(SIGHT_SEAL_PALETTE.goldSoft);
		expect(html).toContain('fill="none"');
		// Opening sights render distinct seals, and unknown ids fall back cleanly.
		const openingHtml = openingIds.map((id) =>
			renderToStaticMarkup(createElement(SightSeal, { id })),
		);
		expect(new Set(openingHtml).size).toBe(openingIds.length);
		for (const html of openingHtml) {
			expect(html).toContain("<svg");
			expect(html).toContain("<path");
		}
		for (const sight of sights)
			expect(
				renderToStaticMarkup(createElement(SightSeal, { id: sight.id })),
			).toContain(`data-sight="${sight.id}"`);
		const fallback = renderToStaticMarkup(
			createElement(SightSeal, { id: "not-a-sight" }),
		);
		expect(fallback).toContain('data-seal-glyph="fallback"');
	});

	test("the existing featured pin becomes the real seal sprite", () => {
		const featured = mapIconById("pin-landmark-featured");
		const cafe = mapIconById("pin-cafe");
		if (!featured || !cafe) throw new Error("catalog missing a pin");
		expect(featured.shape).toBe("seal");
		expect(featured.glyph).toBe("seal");
		expect(featured.fill).toBe(SIGHT_SEAL_PALETTE.vermilion);
		expect(featured.width).toBe(featured.height);
		expect(featured.width).toBeGreaterThan(cafe.width);
		expect(featured.height).toBeGreaterThan(cafe.height);
		expect(mapIconGlyphBox(featured).y1).toBeLessThan(featured.height * 0.85);
		// The featured seal remains distinct from V5 café circles.
		expect(cafe.shape).toBe("circle");
		expect(mapIconById("pin-company-osm")?.shape).toBe("company");
		expect(mapIcons).toContain(featured);
	});

	test("the featured seal raster paints vermilion field, gold rules and white glyph", () => {
		const featured = mapIconById("pin-landmark-featured");
		if (!featured) throw new Error("catalog missing the featured pin");
		const context = fakeContext();
		paintMapIcon(context, featured);
		expect(context.fillColors[0]).toBe(SIGHT_SEAL_PALETTE.vermilion);
		expect(context.fillColors).toContain("#ffffff");
		expect(context.strokeColors).toContain(SIGHT_SEAL_PALETTE.gold);
		expect(context.strokeColors).toContain(SIGHT_SEAL_PALETTE.goldSoft);
		expect(context.strokeColors).toContain("#ffffff");
		expect(context.calls).toContain("lineTo");
		// The glyph stays inside the seal's inner field.
		const glyphContext = fakeContext();
		paintMapGlyph(glyphContext, featured);
		expect(inside(featured, glyphContext.points)).toBe(true);
		expect(glyphContext.fillColors).toContain("#ffffff");

		const context2 = fakeContext();
		const sizes: [number, number][] = [];
		const image = mapIconImage("pin-landmark-featured", (width, height) => {
			sizes.push([width, height]);
			return fakeCanvas(width, height, context2);
		});
		expect(sizes).toEqual([
			[featured.width * mapIconPixelRatio, featured.height * mapIconPixelRatio],
		]);
		expect(image?.width).toBe(featured.width * mapIconPixelRatio);
		expect(context2.calls).toContain("scale");
	});
});
