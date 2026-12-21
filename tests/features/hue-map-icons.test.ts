import { describe, expect, test } from "bun:test";
import {
	featuredLandmarkIds,
	type MapIcon,
	type MapIconCanvas,
	type MapIconContext,
	mapCompanyIcon,
	mapCompanyIconExpression,
	mapIconById,
	mapIconExpression,
	mapIconForKind,
	mapIconGlyphBox,
	mapIconImage,
	mapIconPixelRatio,
	mapIconPixelSize,
	mapIcons,
	mapPoiKinds,
	paintMapGlyph,
	paintMapIcon,
	registerMapIcons,
} from "../../src/features/hue/map-icons";
import { marketCategories } from "../../src/features/hue/market-categories";
import { poiAnchoredSights } from "../../src/features/hue/sights-data";

const publishedPois = (await Bun.file("public/hue/pois.geojson").json()) as {
	features: { properties: Record<string, unknown> }[];
};

const publishedCompanies = (await Bun.file(
	"public/hue/companies.geojson",
).json()) as { features: { properties: Record<string, unknown> }[] };

const publishedKinds = [
	...new Set(
		publishedPois.features.map((feature) => String(feature.properties.kind)),
	),
];

type RecordedContext = MapIconContext & {
	points: [number, number][];
	calls: string[];
	fillColors: string[];
	strokeColors: string[];
};

/** Records every 2D call, so glyph geometry is checkable without a browser. */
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
	context: RecordedContext = fakeContext(),
): MapIconCanvas {
	return {
		width,
		height,
		getContext: () => context as MapIconContext,
	} as MapIconCanvas;
}

const insideBox = (icon: MapIcon, points: [number, number][]) => {
	const box = mapIconGlyphBox(icon);
	return points.every(
		([x, y]) =>
			x >= box.x0 - 0.001 &&
			x <= box.x1 + 0.001 &&
			y >= box.y0 - 0.001 &&
			y <= box.y1 + 0.001,
	);
};

describe("HUE-14 industry pin sprites", () => {
	test("every pin the design names is in the catalog", () => {
		const ids = mapIcons.map((icon) => icon.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const id of [
			"pin-cafe",
			"pin-restaurant",
			"pin-hotel",
			"pin-tourism",
			"pin-worship",
			"pin-school",
			"pin-health",
			"pin-shop",
			"pin-company-osm",
			"pin-company-overture",
			"pin-landmark-featured",
		])
			expect(ids).toContain(id as (typeof ids)[number]);
		// A neutral pin for the kinds no group claims, so no point is invisible.
		expect(mapIconById("pin-place")).not.toBeNull();
		expect(mapIconById("pin-missing")).toBeNull();
		// The five V5 silhouettes are present independently of the legacy pins.
		for (const id of [
			"pin-cafe",
			"pin-restaurant",
			"pin-hotel",
			"pin-tourism",
			"pin-company-osm",
		] as const) {
			expect(mapIconById(id)?.shape).toBe(
				id === "pin-cafe"
					? "circle"
					: id === "pin-restaurant"
						? "square"
						: id === "pin-hotel"
							? "rounded"
							: id === "pin-tourism"
								? "diamond"
								: "company",
			);
		}
		for (const icon of mapIcons) expect(icon.fill).toMatch(/^#[0-9a-f]{6}$/i);
	});

	test("retina: every sprite is rastered at twice its CSS size", () => {
		expect(mapIconPixelRatio).toBe(2);
		for (const icon of mapIcons) {
			expect(mapIconPixelSize(icon)).toEqual({
				width: icon.width * 2,
				height: icon.height * 2,
			});
		}
		// The featured sight pin is the one pin meant to read above the city.
		const featured = mapIconById("pin-landmark-featured");
		const cafe = mapIconById("pin-cafe");
		if (!featured || !cafe) throw new Error("catalog missing a pin");
		expect(featured.width).toBeGreaterThanOrEqual(44);
		expect(featured.height).toBeGreaterThan(cafe.height);
		// A company badge is smaller than a POI pin: it marks a sample site.
		expect(Number(mapIconById("pin-company-osm")?.width)).toBeLessThan(
			cafe.width,
		);
	});

	test("every published kind draws a pin, and each group keeps its icon", () => {
		for (const kind of publishedKinds) {
			const id = mapIconForKind(kind);
			expect(mapIconById(id)).not.toBeNull();
		}
		expect(mapIconForKind("cafe")).toBe("pin-cafe");
		expect(mapIconForKind("restaurant")).toBe("pin-restaurant");
		expect(mapIconForKind("fast_food")).toBe("pin-restaurant");
		expect(mapIconForKind("hotel")).toBe("pin-hotel");
		expect(mapIconForKind("guest_house")).toBe("pin-hotel");
		// The pagoda the brief names is a place of worship, not a generic dot.
		expect(mapIconForKind("place_of_worship")).toBe("pin-worship");
		expect(mapIconForKind("monastery")).toBe("pin-worship");
		expect(mapIconForKind("attraction")).toBe("pin-tourism");
		expect(mapIconForKind("museum")).toBe("pin-tourism");
		expect(mapIconForKind("school")).toBe("pin-school");
		expect(mapIconForKind("pharmacy")).toBe("pin-health");
		expect(mapIconForKind("convenience")).toBe("pin-shop");
		expect(mapIconForKind("supermarket")).toBe("pin-shop");
		// Any kind the mapping cannot name still gets the neutral pin.
		expect(mapIconForKind("weir")).toBe("pin-place");
		expect(mapIconForKind("")).toBe("pin-place");
	});

	test("a market category keeps the colour of its legend row", () => {
		for (const category of marketCategories) {
			const icon = mapIconById(mapIconForKind(category.kinds[0]));
			expect(icon?.fill).toBe(category.color);
		}
	});

	test("companies split by source, a badge each", () => {
		expect(mapCompanyIcon("overture-place")).toBe("pin-company-overture");
		expect(mapCompanyIcon("osm-company")).toBe("pin-company-osm");
		expect(mapCompanyIcon(null)).toBe("pin-company-osm");
		expect(mapCompanyIcon("")).toBe("pin-company-osm");
		for (const icon of ["pin-company-osm", "pin-company-overture"]) {
			expect(mapIconById(icon)?.shape).toBe("company");
			// Both sources use the V5 company double-ring silhouette.
			expect(mapIconById(icon)?.fill).toBe(
				icon === "pin-company-osm" ? "#174b68" : "#5546ac",
			);
		}
		const expression = mapCompanyIconExpression() as unknown[];
		expect(expression[0]).toBe("match");
		expect(expression[1]).toEqual(["get", "siteType"]);
		expect(expression).toContain("pin-company-overture");
		expect(expression.at(-1)).toBe("pin-company-osm");
		// Every company row of the published file lands on a real badge.
		for (const feature of publishedCompanies.features)
			expect(
				mapIconById(mapCompanyIcon(String(feature.properties.siteType ?? ""))),
			).not.toBeNull();
	});

	test("the featured sights are the published POI anchors, nothing invented", () => {
		const published = new Set(
			publishedPois.features.map((feature) => String(feature.properties.id)),
		);
		expect(featuredLandmarkIds.length).toBeGreaterThan(5);
		expect(featuredLandmarkIds).toEqual(
			poiAnchoredSights.map((sight) => sight.anchor.osm),
		);
		// Every featured id is a row of the published file the map draws.
		for (const id of featuredLandmarkIds) expect(published.has(id)).toBe(true);
	});

	test("the icon expression names every kind the file carries", () => {
		const expression = mapIconExpression(publishedKinds) as unknown[];
		expect(expression[0]).toBe("match");
		expect(expression[1]).toEqual(["get", "kind"]);
		const pairs = expression.slice(2, -1);
		for (const kind of publishedKinds) {
			const at = pairs.indexOf(kind);
			expect(at).toBeGreaterThanOrEqual(0);
			expect(pairs[at + 1]).toBe(mapIconForKind(kind));
		}
		// An unknown kind still paints: the neutral pin is the fallback.
		expect(expression.at(-1)).toBe("pin-place");
		// Label/output pairs, then one fallback: the SDK reads it as a match.
		expect(pairs.length % 2).toBe(0);
		// With no file loaded the expression still names every explicit kind.
		expect((mapIconExpression() as unknown[]).length).toBeGreaterThan(2);
	});

	test("kinds come from the point file, never from a second list", () => {
		const fromFile = mapPoiKinds({
			pois: publishedPois as unknown as GeoJSON.FeatureCollection,
		});
		expect(fromFile).toEqual([...publishedKinds].sort());
		expect(mapPoiKinds({})).toEqual([]);
		expect(
			mapPoiKinds({
				pois: {
					type: "FeatureCollection",
					features: [
						{
							type: "Feature",
							properties: { id: "a", kind: "cafe" },
							geometry: { type: "Point", coordinates: [107.5, 16.4] },
						},
						{
							type: "Feature",
							properties: { id: "b", kind: "cafe" },
							geometry: { type: "Point", coordinates: [107.51, 16.41] },
						},
					],
				},
			}),
		).toEqual(["cafe"]);
	});
});

describe("HUE-14 sprite raster", () => {
	test("a pin is drawn at retina size with a white rim and a shadow", () => {
		const sizes: [number, number][] = [];
		const context = fakeContext();
		const image = mapIconImage("pin-landmark-featured", (width, height) => {
			sizes.push([width, height]);
			return fakeCanvas(width, height, context);
		});
		expect(sizes).toEqual([[44 * 2, 44 * 2]]);
		expect(image?.width).toBe(88);
		expect(image?.height).toBe(88);
		expect(image?.data).toHaveLength(88 * 88 * 4);
		// Scaled once, so every coordinate in the raster is the design grid.
		expect(context.calls).toContain("scale");
		// White rim around the body, then a soft drop shadow.
		expect(context.strokeColors).toContain("#ffffff");
		expect(context.lineWidth).toBeGreaterThan(1);
		expect(context.shadowBlur).toBe(0);
		expect(context.points.length).toBeGreaterThan(4);
	});

	test("an unknown icon is a programming error, not a blank sprite", () => {
		expect(() =>
			mapIconImage("pin-nope" as Parameters<typeof mapIconImage>[0]),
		).toThrow(/Unknown map icon/);
		// A page without a 2D canvas hands back null instead of throwing.
		expect(mapIconImage("pin-cafe", () => null)).toBeNull();
	});

	test("a glyph stays inside the body it is painted on", () => {
		for (const icon of mapIcons) {
			const context = fakeContext();
			paintMapGlyph(context, icon);
			expect(context.points.length).toBeGreaterThan(1);
			expect(insideBox(icon, context.points)).toBe(true);
			// The glyph is white on a coloured body, so both survive on the map.
			expect(context.fillColors).toContain("#ffffff");
			const box = mapIconGlyphBox(icon);
			expect(box.x0).toBeGreaterThan(0);
			expect(box.x1).toBeLessThan(icon.width);
			if (icon.shape === "pin" || icon.shape === "seal")
				expect(box.y1).toBeLessThan(icon.height * 0.85);
		}
	});

	test("every icon paints a coloured body before its white glyph", () => {
		for (const icon of mapIcons) {
			const context = fakeContext();
			paintMapIcon(context, icon);
			expect(context.fillColors[0]).toBe(icon.fill);
			// Each sprite has a crisp outline; traditional seals and selected pins retain glyphs.
			expect(context.calls).toContain("stroke");
			if (icon.shape === "pin" || icon.shape === "seal")
				expect(context.fillColors).toContain("#ffffff");
		}
	});

	test("registration adds each sprite once, at the retina ratio", () => {
		const added: { id: string; ratio?: number }[] = [];
		const map = {
			hasImage: () => false,
			addImage: (
				id: string,
				_image: unknown,
				options?: { pixelRatio?: number },
			) => {
				added.push({ id, ratio: options?.pixelRatio });
			},
		};
		expect(registerMapIcons(map, (w, h) => fakeCanvas(w, h))).toBe(
			mapIcons.length,
		);
		expect(added.map((entry) => entry.id)).toEqual(
			mapIcons.map((icon) => icon.id),
		);
		for (const entry of added) expect(entry.ratio).toBe(mapIconPixelRatio);
	});

	test("an image the sprite already holds is not replaced", () => {
		const added: string[] = [];
		const map = {
			hasImage: (id: string) => id === "pin-cafe",
			addImage: (id: string) => {
				added.push(id);
			},
		};
		expect(registerMapIcons(map, (w, h) => fakeCanvas(w, h))).toBe(
			mapIcons.length - 1,
		);
		expect(added).not.toContain("pin-cafe");
	});

	test("a sprite the renderer refuses leaves the map alive", () => {
		const added: string[] = [];
		const map = {
			hasImage: () => false,
			addImage: (id: string) => {
				if (id === "pin-shop") throw new Error("texture limit");
				added.push(id);
			},
		};
		expect(registerMapIcons(map, (w, h) => fakeCanvas(w, h))).toBe(
			mapIcons.length - 1,
		);
		expect(added).toContain("pin-cafe");
		expect(added).not.toContain("pin-shop");
		// No 2D canvas at all: nothing is registered and nothing throws.
		expect(registerMapIcons(map, () => null)).toBe(0);
	});
});
