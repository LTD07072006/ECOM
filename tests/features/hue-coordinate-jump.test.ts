import { describe, expect, test } from "bun:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HueSearch } from "../../src/features/hue/HueSearch";
import {
	coordinateJump,
	formatJumpDistance,
	inHueBounds,
	jumpNeighbourCount,
	jumpNeighbours,
} from "../../src/features/hue/hue-coordinate-jump";
import {
	clearJumpPin,
	drawJumpPin,
	jumpPinCollection,
	jumpPinSourceId,
} from "../../src/features/hue/hue-jump-pin";
import type { Data, Layer, Selection } from "../../src/features/hue/model";
import type { WemapMap } from "../../src/features/hue/wemap-map";
import type { Locale } from "../../src/lib/i18n/locale";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/* --------------------------------------------------------------- fixtures */

/** Two square wards side by side: 16.4–16.5 N, one either side of 107.5 E. */
const square = (west: number, east: number): [number, number][][] => [
	[
		[west, 16.4],
		[east, 16.4],
		[east, 16.5],
		[west, 16.5],
		[west, 16.4],
	],
];

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

const ward = (
	code: string,
	name: string,
	west: number,
	east: number,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Polygon", coordinates: square(west, east) },
	properties: { id: code, name, code, population: 12_345, areaKm2: 1.5 },
});

const point = (
	id: string,
	name: string,
	kind: string,
	lon: number,
	lat: number,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Point", coordinates: [lon, lat] },
	properties: { id, name, kind, ward: "19753", address: null },
});

const data: Data = {
	city: collection([
		{
			type: "Feature",
			geometry: { type: "Polygon", coordinates: [] },
			properties: { id: "46", name: "Thành phố Huế" },
		},
	]),
	wards: collection([
		ward("19753", "Phường Phú Xuân", 107.5, 107.6),
		ward("19777", "Phường Thuận Hoá", 107.6, 107.7),
	]),
	pois: collection([
		point("node/1", "Cafe gần nhất", "cafe", 107.57527, 16.4642),
		point("node/2", "Nhà hàng gần", "restaurant", 107.5753, 16.46422),
		point("node/3", "Khách sạn", "hotel", 107.576, 16.4645),
		point("node/4", "Bảo tàng", "museum", 107.58, 16.466),
		point("node/5", "Chợ", "market", 107.59, 16.468),
		point("node/6", "Xa nhất", "park", 107.6, 16.47),
		// A row the renderer cannot place: no readable point, so it is never nearest.
		point("node/7", "Không toạ độ", "cafe", Number.NaN, 16.4),
	]),
	companies: collection([
		point("node/20", "Công ty A", "trade", 107.5754, 16.4643),
		point("node/21", "Công ty B", "trade", 107.5755, 16.4644),
		point("node/22", "Công ty C", "service", 107.5765, 16.4647),
		point("node/23", "Công ty D", "service", 107.581, 16.467),
		point("node/24", "Công ty E", "manufacture", 107.595, 16.469),
		point("node/25", "Công ty F", "manufacture", 107.599, 16.4701),
	]),
};

const allVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

/** The published centre of Huế, the pair the spec pastes. */
const centre = { lon: 107.57525, lat: 16.46419 };

/* ------------------------------------------------------------------ bounds */

describe("hueCoordinateBounds", () => {
	test("accepts a point inside the city and rejects every edge just outside", () => {
		expect(inHueBounds(centre)).toBe(true);
		expect(inHueBounds({ lon: 107.57525, lat: 15.89 })).toBe(false);
		expect(inHueBounds({ lon: 107.57525, lat: 16.81 })).toBe(false);
		expect(inHueBounds({ lon: 106.99, lat: 16.46419 })).toBe(false);
		expect(inHueBounds({ lon: 108.31, lat: 16.46419 })).toBe(false);
		// Hue's own corners: Phong Điền in the north-west, A Lưới in the west.
		expect(inHueBounds({ lon: 107.35, lat: 16.53 })).toBe(true);
		expect(inHueBounds({ lon: 107.2, lat: 16.2 })).toBe(true);
	});
});

/* ------------------------------------------------------------- jump target */

describe("coordinateJump", () => {
	test("reads a pasted decimal pair and reports its real ward", () => {
		const jump = coordinateJump(data, "16.46419, 107.57525");
		expect(jump).not.toBeNull();
		if (!jump) return;
		expect(jump.inside).toBe(true);
		expect(jump.point.lon).toBeCloseTo(107.57525, 6);
		expect(jump.point.lat).toBeCloseTo(16.46419, 6);
		expect(jump.wardCode).toBe("19753");
		expect(jump.wardName).toBe("Phường Phú Xuân");
	});

	test("reads degrees, minutes and seconds", () => {
		const jump = coordinateJump(data, `16°27'51.1"N 107°34'30.9"E`);
		expect(jump).not.toBeNull();
		if (!jump) return;
		expect(jump.point.lat).toBeCloseTo(16.4642, 3);
		expect(jump.point.lon).toBeCloseTo(107.5753, 3);
		expect(jump.wardCode).toBe("19753");
	});

	test("leaves an ordinary name query alone", () => {
		expect(coordinateJump(data, "cà phê")).toBeNull();
		expect(coordinateJump(data, "")).toBeNull();
		expect(coordinateJump(data, "16.4")).toBeNull();
	});

	test("names an out-of-city coordinate but lists nothing for it", () => {
		const jump = coordinateJump(data, "21.02776, 105.83416");
		expect(jump).not.toBeNull();
		if (!jump) return;
		expect(jump.inside).toBe(false);
		expect(jump.wardCode).toBe("");
		expect(jump.wardName).toBe("");
		expect(jump.neighbours).toEqual([]);
	});

	test("a point inside the box but outside every ward keeps the camera answer", () => {
		const jump = coordinateJump(data, "16.7, 107.9");
		expect(jump).not.toBeNull();
		if (!jump) return;
		expect(jump.inside).toBe(true);
		expect(jump.wardCode).toBe("");
		expect(jump.neighbours.length).toBeGreaterThan(0);
	});
});

/* --------------------------------------------------------------- neighbours */

describe("jumpNeighbours", () => {
	test("lists five places and then five business sites, nearest first", () => {
		const rows = jumpNeighbours(data, centre);
		expect(rows).toHaveLength(jumpNeighbourCount * 2);
		const places = rows.filter((row) => row.dataset === "pois");
		const companies = rows.filter((row) => row.dataset === "companies");
		expect(places).toHaveLength(5);
		expect(companies).toHaveLength(5);
		expect(rows.slice(0, 5).every((row) => row.dataset === "pois")).toBe(true);
		for (const group of [places, companies]) {
			const distances = group.map((row) => row.distanceKm);
			expect(distances).toEqual([...distances].sort((a, b) => a - b));
		}
		expect(places[0].feature.properties?.id).toBe("node/1");
		expect(companies[0].feature.properties?.id).toBe("node/20");
		// The furthest of each six-row fixture is the one left out.
		expect(places.map((row) => row.feature.properties?.id)).not.toContain(
			"node/6",
		);
		expect(companies.map((row) => row.feature.properties?.id)).not.toContain(
			"node/25",
		);
	});

	test("skips points without coordinates and honours a smaller count", () => {
		const rows = jumpNeighbours(data, centre, 1);
		expect(rows).toHaveLength(2);
		expect(rows.map((row) => row.feature.properties?.id)).toEqual([
			"node/1",
			"node/20",
		]);
		expect(jumpNeighbours(data, centre, 0)).toEqual([]);
	});

	test("breaks a tie on the published id, not on file order", () => {
		const twin: Data = {
			...data,
			pois: collection([
				point("node/b", "B", "cafe", 107.6, 16.5),
				point("node/a", "A", "cafe", 107.6, 16.5),
			]),
			companies: collection([]),
		};
		const rows = jumpNeighbours(twin, centre);
		expect(rows.map((row) => row.feature.properties?.id)).toEqual([
			"node/a",
			"node/b",
		]);
	});

	test("states every distance in metres", () => {
		expect(formatJumpDistance(0.142, "vi")).toBe("142 m");
		expect(formatJumpDistance(0.0014, "vi")).toBe("1,4 m");
		expect(formatJumpDistance(1.42, "vi")).toBe("1.420 m");
		expect(formatJumpDistance(1.42, "en")).toBe("1,420 m");
		expect(formatJumpDistance(Number.NaN, "vi")).toBe("—");
		expect(formatJumpDistance(-1, "vi")).toBe("—");
	});
});

/* ---------------------------------------------------------------- the pin */

describe("jump pin overlay", () => {
	test("one point, GeoJSON order, or nothing at all", () => {
		const drawn = jumpPinCollection(centre);
		expect(drawn.features).toHaveLength(1);
		expect(drawn.features[0].geometry).toEqual({
			type: "Point",
			coordinates: [107.57525, 16.46419],
		});
		expect(jumpPinCollection(null).features).toEqual([]);
		expect(jumpPinCollection({ lon: Number.NaN, lat: 16.4 }).features).toEqual(
			[],
		);
		expect(jumpPinCollection({ lon: 200, lat: 16.4 }).features).toEqual([]);
	});

	test("adds the source and its layers once, then writes data", () => {
		const sources = new Map<string, { setData?: (d: unknown) => void }>();
		const layers = new Map<string, unknown>();
		const calls: string[] = [];
		const map = {
			getSource: (id: string) => sources.get(id),
			addSource: (id: string, spec: Record<string, unknown>) => {
				calls.push(`source:${id}`);
				sources.set(id, { setData: () => calls.push(`data:${id}`) });
				expect(spec.type).toBe("geojson");
			},
			getLayer: (id: string) => layers.get(id),
			addLayer: (spec: { id: string }) => {
				calls.push(`layer:${spec.id}`);
				layers.set(spec.id, spec);
			},
		};
		// SAFETY: the fake implements exactly the four source and layer calls the
		// overlay makes; the SDK's private spec types do not reach that check.
		const wemap = map as unknown as WemapMap;
		drawJumpPin(wemap, centre);
		drawJumpPin(wemap, { lon: 107.58, lat: 16.47 });
		expect(
			calls.filter((call) => call === `source:${jumpPinSourceId}`),
		).toHaveLength(1);
		expect(calls.filter((call) => call.startsWith("data:"))).toHaveLength(1);
		expect(calls).toContain("layer:hue-jump-pin-halo");
		expect(calls).toContain("layer:hue-jump-pin-dot");
		clearJumpPin(wemap);
		expect(calls.filter((call) => call.startsWith("data:"))).toHaveLength(2);
	});

	test("a disposed or throwing map never breaks a paste", () => {
		const broken = {
			getSource: () => {
				throw new Error("map is disposed");
			},
		};
		// SAFETY: the point of this test is that the overlay catches its own throws.
		expect(() =>
			drawJumpPin(broken as unknown as WemapMap, centre),
		).not.toThrow();
		expect(() => drawJumpPin(null, centre)).not.toThrow();
	});
});

/* --------------------------------------------------------- the search box */

const Provider = LocaleProvider as unknown as (props: {
	locale: Locale;
}) => ReactElement;

function renderSearch(
	locale: Locale,
	options: { initialQuery?: string; data?: Data } = {},
): string {
	const selections: Selection[] = [];
	void selections;
	return renderToStaticMarkup(
		createElement(
			Provider,
			{ locale },
			createElement(HueSearch, {
				data: options.data ?? data,
				visible: allVisible,
				onSelect: (selection: Selection) => selections.push(selection),
				onJump: () => undefined,
				initialQuery: options.initialQuery,
				onFilter: () => undefined,
			}),
		),
	);
}

describe("HueSearch jump to a coordinate", () => {
	test("announces the paste, the ward and the ten nearest points", () => {
		const html = renderSearch("vi", { initialQuery: "16.46419, 107.57525" });
		expect(html).toContain("Nhảy tới tọa độ");
		expect(html).toContain("Phường Phú Xuân");
		expect(html).toContain("Cafe gần nhất");
		expect(html).toContain("Công ty A");
		expect(html).toContain(
			formatJumpDistance(jumpNeighbours(data, centre)[0].distanceKm, "vi"),
		);
		// Ten nearest rows, five of each dataset, each a real control.
		expect(html.match(/class="hue-jump-place"/g) ?? []).toHaveLength(10);
		expect(html).toContain("Enter");
	});

	test("says a point outside the city is outside, with no list", () => {
		const html = renderSearch("vi", { initialQuery: "21.02776, 105.83416" });
		expect(html).toContain("Ngoài TP. Huế");
		expect(html).not.toContain("hue-jump-place");
		expect(html).not.toContain("Phường Phú Xuân");
	});

	test("keeps an ordinary query free of the jump panel", () => {
		const html = renderSearch("vi", { initialQuery: "cafe" });
		expect(html).not.toContain("hue-jump");
		expect(html).toContain("Cafe gần nhất");
	});

	test("translates the panel", () => {
		const inside = renderSearch("en", { initialQuery: "16.46419, 107.57525" });
		expect(inside).toContain("Jump to a coordinate");
		expect(inside).toContain("Phường Phú Xuân · code 19753");
		expect(inside).toContain("Fly to this point");
		const outside = renderSearch("en", { initialQuery: "21.02776, 105.83416" });
		expect(outside).toContain("Outside Huế city");
	});
});

describe("HueSearch coordinate column", () => {
	test("shows the source pair in monospace with a copy button per row", () => {
		const html = renderSearch("vi", { initialQuery: "ca phe" });
		expect(html).toContain('class="hue-result-coords"');
		expect(html).toContain("16.46420, 107.57527");
		expect(html).toContain('class="hue-search-copy"');
		expect(html).toContain('aria-label="Sao chép tọa độ 16.46420, 107.57527"');
	});

	test("never offers a copy button on a row without coordinates", () => {
		const html = renderSearch("vi", { initialQuery: "phú xuân" });
		expect(html).toContain("Mã 19753");
		expect(html.match(/class="hue-search-copy"/g) ?? []).toHaveLength(0);
	});
});
