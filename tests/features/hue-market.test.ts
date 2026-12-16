import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type ComponentProps, createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	analyzeSurveyCenter,
	applyMarketHeat,
	circleAreaKm2,
	clampHeatSettings,
	competitorSampleMinimum,
	competitorsWithin,
	filterIndustry,
	heatDefaults,
	heatLimits,
	industryCounts,
	industryKeys,
	industryLabel,
	insideTerritory,
	isIndustry,
	majorRoadKinds,
	majorRoadsWithin,
	marketHeatBeforeLayer,
	marketHeatColor,
	marketHeatLayer,
	marketHeatLayerId,
	matchesIndustry,
	removeMarketHeat,
	setMarketHeatVisible,
	supportWithin,
	territoryClearanceKm,
	territoryRings,
} from "../../src/features/hue/competition";
import { MarketAnalysis } from "../../src/features/hue/MarketAnalysis";
import type {
	Data,
	Layer,
	PointMode,
	Selection,
} from "../../src/features/hue/model";
import {
	type Coordinates,
	distanceKm,
	poiGroup,
} from "../../src/features/hue/points";
import {
	type WemapMap,
	wemapLayerVisibility,
	wemapSourceIds,
} from "../../src/features/hue/wemap-map";
import { LocaleProvider } from "../../src/lib/i18n/provider";

/* ------------------------------------------------------------ source files */

const dir = join(import.meta.dir, "../../public/hue");

function load(name: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(dir, name), "utf8"),
	) as GeoJSON.FeatureCollection;
}

/** The five published files, exactly as the page fetches them. */
const published: Data = {
	city: load("city.geojson"),
	wards: load("wards.geojson"),
	roads: load("roads.geojson"),
	pois: load("pois.geojson"),
	companies: load("companies.geojson"),
};

function collection(features: GeoJSON.Feature[]): GeoJSON.FeatureCollection {
	return { type: "FeatureCollection", features };
}

function poi(
	id: string,
	kind: string,
	center: Coordinates,
	km: number,
	name = "",
): GeoJSON.Feature {
	// 1° of latitude measures ≈ 111.19 km, so `km` is a nominal offset only;
	// every assertion below re-measures with `distanceKm`.
	return {
		type: "Feature",
		geometry: {
			type: "Point",
			coordinates: [center.lon, center.lat + km / 111.19],
		},
		properties: { id, name, kind, ward: "19753" },
	};
}

function coordinates(feature: GeoJSON.Feature): Coordinates {
	const [lon, lat] = (feature.geometry as GeoJSON.Point).coordinates;
	return { lon, lat };
}

/** Ward scope, as the page applies it before the market analysis reads `raw`. */
function wardScope(data: Data, code: string): Data {
	const keep = (value?: GeoJSON.FeatureCollection) =>
		value && {
			...value,
			features: value.features.filter((f) => f.properties?.ward === code),
		};
	return { ...data, pois: keep(data.pois), companies: keep(data.companies) };
}

/* ---------------------------------------------- HUE-19 · competitor counts */

describe("HUE-19 competitor identity", () => {
	test("filterIndustry filters the POI layer only", () => {
		const cafes = filterIndustry(published, "cafe");
		expect(cafes.pois?.features).toHaveLength(318);
		expect(cafes.roads).toBe(published.roads);
		expect(cafes.wards).toBe(published.wards);
		expect(cafes.city).toBe(published.city);
		// Companies are sample evidence, never a competitor set.
		expect(cafes.companies).toBe(published.companies);
	});

	test("an empty or blank industry leaves the collection untouched", () => {
		expect(filterIndustry(published, "")).toBe(published);
		expect(filterIndustry(published, "  ")).toBe(published);
	});

	test("names never decide the industry; the OSM kind does", () => {
		const mislabelled: GeoJSON.Feature = {
			type: "Feature",
			geometry: { type: "Point", coordinates: [107.58, 16.46] },
			properties: { id: "node/fuel", name: "Cà phê sân vườn", kind: "fuel" },
		};
		const unnamed: GeoJSON.Feature = {
			type: "Feature",
			geometry: { type: "Point", coordinates: [107.58, 16.47] },
			properties: { id: "node/cafe", name: "", kind: "cafe" },
		};
		expect(matchesIndustry(mislabelled, "cafe")).toBe(false);
		expect(matchesIndustry(unnamed, "cafe")).toBe(true);
		// Tourism covers the POI group plus museums and landmarks, never a bank.
		expect(matchesIndustry(unnamed, "tourism")).toBe(false);
		expect(
			matchesIndustry(
				{
					type: "Feature",
					geometry: { type: "Point", coordinates: [107.58, 16.46] },
					properties: { id: "node/museum", kind: "museum", name: "Bảo tàng" },
				},
				"tourism",
			),
		).toBe(true);
		expect(
			matchesIndustry(
				{
					type: "Feature",
					geometry: { type: "Point", coordinates: [107.58, 16.46] },
					properties: { id: "node/bank", kind: "bank", name: "Ngân hàng" },
				},
				"tourism",
			),
		).toBe(false);
		expect(
			matchesIndustry(
				{
					type: "Feature",
					geometry: { type: "Point", coordinates: [107.58, 16.46] },
					properties: {
						id: "node/viewpoint",
						kind: "viewpoint",
						name: "Điểm ngắm cảnh",
					},
				},
				"tourism",
			),
		).toBe(true);
		// Hospitality stays its own competitor set, never folded into tourism.
		expect(
			matchesIndustry(
				{
					type: "Feature",
					geometry: { type: "Point", coordinates: [107.58, 16.46] },
					properties: { id: "node/hotel", kind: "hotel", name: "Khách sạn" },
				},
				"tourism",
			),
		).toBe(false);
	});

	test("the published snapshot counts 318 cafés, 80 in Phú Xuân, 139 in Thuận Hóa", () => {
		const totals = industryCounts(published);
		expect(totals.map((row) => row.key)).toEqual([...industryKeys]);
		const count = (key: string) =>
			totals.find((row) => row.key === key)?.count ?? -1;
		expect(count("")).toBe(2935);
		expect(count("cafe")).toBe(318);
		expect(count("restaurant")).toBe(407);
		expect(count("hotel")).toBe(151);
		expect(count("school")).toBe(92);
		// 236 tourism-group points plus 26 museums and landmarks.
		expect(count("tourism")).toBe(262);

		const phuXuan = wardScope(published, "19753");
		const thuanHoa = wardScope(published, "19789");
		expect(
			industryCounts(phuXuan).find((row) => row.key === "cafe")?.count,
		).toBe(80);
		expect(
			industryCounts(thuanHoa).find((row) => row.key === "cafe")?.count,
		).toBe(139);
	});

	test("labels are bilingual and unknown keys fall back to the raw code", () => {
		expect(industryLabel("cafe", "vi")).toBe("Quán cà phê");
		expect(industryLabel("cafe", "en")).toBe("Cafés");
		expect(industryLabel("tourism", "en")).toBe("Tourism");
		expect(industryLabel("fuel", "en")).toBe("fuel");
		expect(isIndustry("tourism")).toBe(true);
		expect(isIndustry("")).toBe(false);
		expect(isIndustry("fuel")).toBe(false);
	});
});

describe("HUE-19 radius counting", () => {
	const center = { lon: 107.58, lat: 16.46 };
	const self = poi("node/self", "cafe", center, 0);
	const near = poi("node/near", "cafe", center, 0.999);
	const far = poi("node/far", "cafe", center, 1.001);
	const other = poi("node/hotel", "hotel", center, 0.5);
	const data: Data = { pois: collection([self, near, far, other]) };

	test("only points inside the circle are counted, boundary included", () => {
		const nearKm = distanceKm(center, coordinates(near));
		expect(
			competitorsWithin(data, "cafe", center, nearKm).map((c) => c.id),
		).toEqual(["node/self", "node/near"]);
		expect(
			competitorsWithin(data, "cafe", center, 0.5).map((c) => c.id),
		).toEqual(["node/self"]);
		expect(
			competitorsWithin(data, "hotel", center, 1).map((c) => c.id),
		).toEqual(["node/hotel"]);
	});

	test("a zero or broken radius counts nothing instead of everything", () => {
		expect(competitorsWithin(data, "cafe", center, 0)).toEqual([]);
		expect(competitorsWithin(data, "cafe", center, Number.NaN)).toEqual([]);
		expect(circleAreaKm2(Number.NaN)).toBe(0);
	});

	test("the list is sorted by distance and every row is inside the circle", () => {
		const radiusKm = 1;
		const found = competitorsWithin(data, "cafe", center, radiusKm);
		const distances = found.map((row) => row.distanceKm);
		expect(distances).toEqual([...distances].sort((a, b) => a - b));
		for (const row of found)
			expect(distanceKm(center, coordinates(row.feature))).toBeLessThanOrEqual(
				radiusKm,
			);
	});

	test("two sourced centres at 1 km match a brute-force recount", () => {
		const cafes = (published.pois?.features ?? [])
			.filter((feature) => feature.properties?.kind === "cafe")
			.sort((a, b) =>
				String(a.properties?.id).localeCompare(String(b.properties?.id)),
			);
		// Documented rule: the first café by id in each ward is the centre.
		const centres = ["19753", "19789"].map((code) => {
			const feature = cafes.find((cafe) => cafe.properties?.ward === code);
			expect(feature).toBeDefined();
			return coordinates(feature as GeoJSON.Feature);
		});

		for (const centre of centres) {
			const analysis = analyzeSurveyCenter(published, "cafe", centre, 1);
			const bruteForce = cafes.filter(
				(cafe) => distanceKm(centre, coordinates(cafe)) <= 1,
			).length;
			expect(analysis.competitors).toHaveLength(bruteForce);
			expect(analysis.competitors.length).toBeGreaterThan(1);
			expect(analysis.nearest?.distanceKm).toBe(0);
			expect(analysis.areaKm2).toBeCloseTo(Math.PI, 6);
			expect(analysis.densityPerKm2).toBeCloseTo(bruteForce / Math.PI, 6);
			expect(analysis.insideTerritory).toBe(true);
			expect(analysis.clearanceKm).toBeGreaterThan(1);
			expect(analysis.extendsBeyondTerritory).toBe(false);
			expect(analysis.sparse).toBe(false);
		}
	});

	test("a sparse circle is reported as sparse, never as low competition", () => {
		const empty = analyzeSurveyCenter(
			{ pois: collection([poi("node/one", "cafe", center, 3)]) },
			"cafe",
			center,
			1,
		);
		expect(empty.competitors).toEqual([]);
		expect(empty.nearest).toBeNull();
		expect(empty.sparse).toBe(true);
		expect(competitorSampleMinimum).toBeGreaterThan(1);
	});
});

describe("HUE-19 supporting services and main roads", () => {
	const center = { lon: 107.58, lat: 16.46 };
	const data: Data = {
		pois: collection([
			poi("node/school", "school", center, 0.2),
			poi("node/university", "university", center, 0.3),
			poi("node/hotel", "hotel", center, 0.4),
			poi("node/viewpoint", "viewpoint", center, 0.5),
			poi("node/cafe", "cafe", center, 0.1),
			poi("node/far-school", "school", center, 2),
		]),
		roads: collection([
			{
				type: "Feature",
				geometry: {
					type: "LineString",
					coordinates: [
						[107.58, 16.455],
						[107.58, 16.465],
					],
				},
				properties: { id: "way/primary", kind: "primary", name: "Lê Lợi" },
			},
			{
				type: "Feature",
				geometry: {
					type: "LineString",
					coordinates: [
						[107.58, 16.47],
						[107.58, 16.48],
					],
				},
				properties: {
					id: "way/residential",
					kind: "residential",
					name: "Kiệt 2",
				},
			},
		]),
	};

	test("support counts follow the POI group and stay inside the circle", () => {
		const support = supportWithin(data, center, 1);
		expect(support.education).toBe(2);
		expect(support.lodging).toBe(1);
		expect(support.tourism).toBe(1);
		expect(supportWithin(data, center, 0)).toEqual({
			education: 0,
			lodging: 0,
			tourism: 0,
		});
	});

	test("main roads are the thoroughfare classes, nearest first", () => {
		const roads = majorRoadsWithin(data, center, 1);
		expect(roads.map((road) => road.name)).toEqual(["Lê Lợi"]);
		expect(roads[0].meters).toBeLessThan(1);
		expect(majorRoadKinds).toContain(roads[0].kind);
		// A residential lane is not a main road, however close it is.
		expect(majorRoadKinds).not.toContain("residential");
		expect(majorRoadsWithin(data, center, 1, 0)).toEqual([]);
	});

	test("the published road layer answers with distance and unit", () => {
		const roads = majorRoadsWithin(
			published,
			{ lon: 107.5909, lat: 16.4637 },
			1,
		);
		expect(roads.length).toBeGreaterThan(0);
		expect(roads.length).toBeLessThanOrEqual(3);
		for (const road of roads) {
			expect(majorRoadKinds).toContain(road.kind);
			expect(road.meters).toBeLessThanOrEqual(1000);
		}
		const metres = roads.map((road) => road.meters);
		expect(metres).toEqual([...metres].sort((a, b) => a - b));
	});
});

describe("HUE-19 territory boundary", () => {
	const center = { lon: 107.5909, lat: 16.4637 };

	test("the published city polygon says what is inside", () => {
		expect(insideTerritory(published, center)).toBe(true);
		expect(insideTerritory(published, { lon: 108.2, lat: 16.4 })).toBe(false);
		expect(insideTerritory({}, center)).toBeNull();
		expect(territoryRings(published).length).toBeGreaterThan(0);
		expect(territoryClearanceKm({}, center)).toBeNull();
	});

	test("a centre near the coast warns when the circle leaves the city", () => {
		// node/12392711201 in the published POI snapshot, 1.4 m inside the outline.
		const coastal = { lon: 108.1477039, lat: 16.1998438 };
		const analysis = analyzeSurveyCenter(published, "cafe", coastal, 1);
		expect(analysis.insideTerritory).toBe(true);
		expect(analysis.clearanceKm).toBeLessThan(0.01);
		expect(analysis.extendsBeyondTerritory).toBe(true);
	});

	test("a centre outside the city is flagged as outside", () => {
		const analysis = analyzeSurveyCenter(
			{ pois: collection([]) },
			"cafe",
			{ lon: 108.2, lat: 16.4 },
			1,
		);
		expect(analysis.insideTerritory).toBeNull();
		expect(analysis.extendsBeyondTerritory).toBe(false);
	});
});

/* -------------------------------------------------- HUE-20 · the heat layer */

const allVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

type LayerSpec = {
	id: string;
	type: string;
	source?: string;
	layout?: Record<string, unknown>;
	paint?: Record<string, unknown>;
};

function fakeMap(options: { sources?: string[]; anchor?: string } = {}) {
	const sources = options.sources ?? [wemapSourceIds().pois];
	const layers = new Map<string, LayerSpec>();
	const calls: string[] = [];
	if (options.anchor)
		layers.set(options.anchor, { id: options.anchor, type: "symbol" });
	const map = {
		getLayer: (id: string) => layers.get(id),
		addLayer: (spec: LayerSpec, before?: string) => {
			calls.push(`add:${spec.id}${before ? `@${before}` : ""}`);
			layers.set(spec.id, spec);
		},
		removeLayer: (id: string) => {
			calls.push(`remove:${id}`);
			layers.delete(id);
		},
		getSource: (id: string) => (sources.includes(id) ? {} : undefined),
		setPaintProperty: (id: string, key: string, value: unknown) => {
			calls.push(`paint:${id}:${key}`);
			const layer = layers.get(id);
			if (layer) layer.paint = { ...layer.paint, [key]: value };
		},
		setLayoutProperty: (id: string, key: string, value: unknown) => {
			calls.push(`layout:${id}:${key}=${String(value)}`);
		},
	};
	// SAFETY: the fake answers exactly the source and layer calls the heat sync
	// makes; the SDK's private spec types are irrelevant to those checks.
	return { map: map as unknown as WemapMap, calls, layers };
}

describe("HUE-20 heat layer spec", () => {
	test("reads the map's own POI source and never the company one", () => {
		const layer = marketHeatLayer(heatDefaults) as LayerSpec;
		expect(wemapSourceIds().pois).toBe("hue-pois");
		expect(layer.id).toBe(marketHeatLayerId);
		expect(layer.type).toBe("heatmap");
		expect(layer.source).toBe(wemapSourceIds().pois);
		expect(layer.source).not.toBe(wemapSourceIds().companies);
		expect(layer.layout?.visibility).toBe("none");
	});

	test("paint settings are clamped into the SDK's ranges", () => {
		const layer = marketHeatLayer({
			radius: 10_000,
			intensity: -4,
			opacity: 12,
		}) as LayerSpec;
		expect(layer.paint?.["heatmap-radius"]).toBe(heatLimits.radius.max);
		expect(layer.paint?.["heatmap-intensity"]).toBe(heatLimits.intensity.min);
		expect(layer.paint?.["heatmap-opacity"]).toBe(heatLimits.opacity.max);
		expect(clampHeatSettings({ radius: Number.NaN })).toEqual(heatDefaults);
	});

	test("the ramp starts transparent and reads the SDK density field", () => {
		const ramp = marketHeatColor();
		expect(ramp[0]).toBe("interpolate");
		expect(ramp[2]).toEqual(["heatmap-density"]);
		expect(String(ramp[3])).toBe("0");
		expect(String(ramp[4])).toContain("rgba");
		const layer = marketHeatLayer(heatDefaults) as LayerSpec;
		expect(layer.paint?.["heatmap-color"]).toEqual(ramp);
	});

	test("heat mode hides every pin and keeps the company sample", () => {
		const heat = wemapLayerVisibility(allVisible, true, "heat");
		expect(heat["hue-pois-pin"]).toBe(false);
		expect(heat["hue-pois-pin-featured"]).toBe(false);
		expect(heat["hue-pois-name"]).toBe(false);
		expect(heat["hue-pois-cluster-circle"]).toBe(false);
		expect(heat["hue-companies-pin"]).toBe(true);
		const points = wemapLayerVisibility(allVisible, true, "points");
		expect(points["hue-pois-pin"]).toBe(true);
	});
});

describe("HUE-20 heat layer sync", () => {
	test("adds the layer once, under the labels, then only moves paint", () => {
		const fake = fakeMap({ anchor: marketHeatBeforeLayer });
		expect(applyMarketHeat(fake.map, heatDefaults)).toBe(true);
		expect(fake.calls).toEqual([
			`add:${marketHeatLayerId}@${marketHeatBeforeLayer}`,
			`paint:${marketHeatLayerId}:heatmap-radius`,
			`paint:${marketHeatLayerId}:heatmap-intensity`,
			`paint:${marketHeatLayerId}:heatmap-opacity`,
		]);
		expect(applyMarketHeat(fake.map, { ...heatDefaults, radius: 40 })).toBe(
			true,
		);
		expect(fake.calls.filter((call) => call.startsWith("add:"))).toHaveLength(
			1,
		);
		expect(fake.layers.get(marketHeatLayerId)?.paint?.["heatmap-radius"]).toBe(
			40,
		);
	});

	test("without the anchor layer and the POI source it stays off", () => {
		const unanchored = fakeMap();
		expect(applyMarketHeat(unanchored.map, heatDefaults)).toBe(true);
		expect(unanchored.calls[0]).toBe(`add:${marketHeatLayerId}`);

		const sourceless = fakeMap({ sources: [] });
		expect(applyMarketHeat(sourceless.map, heatDefaults)).toBe(false);
		expect(sourceless.calls).toEqual([]);

		const disposed = {
			getLayer() {
				throw new Error("disposed");
			},
		} as unknown as WemapMap;
		expect(applyMarketHeat(disposed, heatDefaults)).toBe(false);
		expect(applyMarketHeat(null, heatDefaults)).toBe(false);
	});

	test("visibility follows the mode, and cleanup drops only our layer", () => {
		const fake = fakeMap();
		applyMarketHeat(fake.map, heatDefaults);
		setMarketHeatVisible(fake.map, true);
		expect(fake.calls).toContain(
			`layout:${marketHeatLayerId}:visibility=visible`,
		);
		setMarketHeatVisible(fake.map, false);
		expect(fake.calls).toContain(`layout:${marketHeatLayerId}:visibility=none`);
		removeMarketHeat(fake.map);
		expect(fake.layers.has(marketHeatLayerId)).toBe(false);
		expect(fake.calls).toContain(`remove:${marketHeatLayerId}`);
		// The POI source belongs to the map, so it is never removed here.
		expect(fake.calls).not.toContain(`remove:${wemapSourceIds().pois}`);
		removeMarketHeat(null);
	});
});

/* ------------------------------------------------------ HUE-19/20 · the UI */

describe("MarketAnalysis markup", () => {
	const center = { lon: 107.58, lat: 16.46 };
	const raw: Data = {
		pois: collection([
			poi("node/cafe-1", "cafe", center, 0),
			poi("node/cafe-2", "cafe", center, 0.4, "Quán cà phê sông Hương"),
			poi("node/school", "school", center, 0.3),
			poi("node/hotel", "hotel", center, 0.5),
			poi("node/viewpoint", "viewpoint", center, 0.6),
		]),
		roads: collection([
			{
				type: "Feature",
				geometry: {
					type: "LineString",
					coordinates: [
						[107.58, 16.455],
						[107.58, 16.465],
					],
				},
				properties: { id: "way/primary", kind: "primary", name: "Lê Lợi" },
			},
		]),
	};
	/** A square around the centre so the boundary warning can be exercised. */
	const city: Data = {
		...raw,
		city: collection([
			{
				type: "Feature",
				geometry: {
					type: "Polygon",
					coordinates: [
						[
							[107.5, 16.4],
							[107.6, 16.4],
							[107.6, 16.5],
							[107.5, 16.5],
							[107.5, 16.4],
						],
					],
				},
				properties: { id: "46" },
			},
		]),
	};

	const render = (
		locale: "vi" | "en",
		overrides: Partial<ComponentProps<typeof MarketAnalysis>> = {},
	): string => {
		const node: ReactElement = createElement(MarketAnalysis, {
			map: null,
			raw,
			data: raw,
			drawn: (overrides.data ?? raw).pois?.features.length ?? 0,
			industry: "cafe",
			onIndustry: () => undefined,
			mode: "points" as PointMode,
			onMode: () => undefined,
			centers: [],
			radiusKm: 1,
			visible: true,
			onSelect: () => undefined,
			...overrides,
		});
		return renderToStaticMarkup(
			createElement(
				LocaleProvider,
				{ locale } as ComponentProps<typeof LocaleProvider>,
				node,
			),
		);
	};

	test("is a labelled block with industry counts and the three modes", () => {
		const html = render("vi");
		expect(html).toContain('aria-labelledby="hue-market-heading"');
		expect(html).toContain("Phân tích thị trường");
		expect(html).toContain("Quán cà phê");
		expect(html).toContain("Tất cả POI");
		expect(html).toContain("Từng điểm");
		expect(html).toContain("Gom cụm");
		expect(html).toContain("Bản đồ nhiệt");
		expect(html).toContain("mã loại OSM");
		expect(html).toContain(">5<");
	});

	test("switches every label to English", () => {
		const html = render("en");
		expect(html).toContain("Market analysis");
		expect(html).toContain("Cafés");
		expect(html).toContain("Heat map");
		expect(html).not.toContain("Phân tích thị trường");
	});

	test("asks for a centre and for an industry instead of inventing numbers", () => {
		expect(render("vi")).toContain("Chưa có tâm khảo sát");
		const noIndustry = render("vi", { industry: "", centers: [center] });
		expect(noIndustry).toContain("Chọn một ngành");
	});

	test("an unavailable layer is not a zero count or a working heatmap", () => {
		const html = render("en", {
			data: {},
			raw: {},
			centers: [center],
			mode: "heat",
		});
		expect(html).toContain("POI data unavailable");
		expect(html).not.toContain("0 points/km²");
		expect(html).not.toContain("Drawing");
	});
	test("competitor links use filtered POIs while support still uses all local kinds", () => {
		const html = render("vi", {
			centers: [center],
			data: { pois: collection([]) },
		});
		expect(html).not.toContain("Quán cà phê sông Hương");
		expect(html).toContain("Giáo dục</dt><dd>1</dd>");
	});
	test("names the filtered territory and distinguishes a POI at the centre", () => {
		const html = render("vi", { centers: [center], restricted: true });
		expect(html).toContain("Chỉ tính điểm trong các địa bàn đang lọc");
		expect(html).toContain("Đã tính cả điểm trùng tâm");
		expect(html).toContain("Gần nhất khác tọa độ tâm");
		expect(html).toContain("400 m");
	});
	test("one centre reports competitors, density, support and roads", () => {
		const html = render("vi", { centers: [center] });
		expect(html).toContain("Bán kính 1 km");
		expect(html).toContain("16.46000, 107.58000");
		expect(html).toContain("Đối thủ trong vòng");
		expect(html).toContain("điểm/km²");
		expect(html).toContain("Danh sách theo khoảng cách");
		expect(html).toContain("Quán cà phê sông Hương");
		expect(html).toContain("Lê Lợi");
		expect(html).toContain("Giáo dục");
		expect(html).toContain("Lưu trú");
		expect(html).toContain("Du lịch");
		expect(html).toContain("Dữ liệu thưa");
		expect(html).toContain("đường chim bay");
	});

	test("a circle that leaves the city says so, an inside one does not", () => {
		const inside = render("en", { raw: city, data: city, centers: [center] });
		expect(inside).not.toContain("leaves the city boundary");
		const edge = render("en", {
			raw: city,
			data: city,
			centers: [center, { lon: 107.55, lat: 16.499 }],
		});
		expect(edge).toContain("The circle leaves the city boundary");
	});

	test("heat mode shows its ramp, settings and a coverage notice", () => {
		const heat = render("vi", { mode: "heat" as PointMode });
		expect(heat).toContain("Chú giải bản đồ nhiệt");
		expect(heat).toContain("Bán kính ảnh hưởng");
		expect(heat).toContain("Cường độ");
		expect(heat).toContain("Độ trong suốt");
		expect(heat.match(/type="range"/g)).toHaveLength(3);
		expect(heat).toContain("Chưa vẽ được lớp nhiệt");
		expect(heat).toContain("khác nhu cầu thị trường");

		const empty = render("vi", {
			mode: "heat" as PointMode,
			data: { pois: collection([]) },
		});
		expect(empty).toContain("lớp nhiệt trống");

		const hidden = render("vi", { mode: "heat" as PointMode, visible: false });
		expect(hidden).toContain("Lớp POI đang tắt");
		expect(render("vi")).not.toContain("Chú giải bản đồ nhiệt");
	});

	test("a competitor row hands the point back for the detail panel", () => {
		const selected: Selection[] = [];
		const html = render("vi", {
			centers: [center],
			onSelect: (selection) => selected.push(selection),
		});
		expect(html).toContain("Xem chi tiết điểm");
		expect(selected).toEqual([]);
	});

	test("every POI collection keeps the published tourism counts in scope", () => {
		const features = published.pois?.features ?? [];
		const tourismGroup = features.filter(
			(feature) => poiGroup(String(feature.properties?.kind)) === "tourism",
		);
		const landmarks = features.filter((feature) =>
			[
				"museum",
				"gallery",
				"monument",
				"memorial",
				"ceremonial_gate",
				"obelisk",
				"stupa",
			].includes(String(feature.properties?.kind)),
		);
		expect(
			industryCounts(published).find((row) => row.key === "tourism")?.count,
		).toBe(tourismGroup.length + landmarks.length);
	});
});
