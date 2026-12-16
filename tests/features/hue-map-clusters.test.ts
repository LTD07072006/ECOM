import { describe, expect, test } from "bun:test";
import type {
	Data,
	Layer,
	PointMode,
	Selection,
} from "../../src/features/hue/model";
import { groupRoutes } from "../../src/features/hue/roads";
import {
	wemapClusterCountFilter,
	wemapClusterLeafFilter,
	wemapClusterMaxZoom,
	wemapClusterRadius,
	wemapClusterSpec,
	wemapCoincidentHits,
	wemapGeometryFilter,
	wemapHitLayers,
	wemapLabelZoom,
	wemapLayerDatasets,
	wemapLayers,
	wemapLayerVisibility,
	wemapPickHit,
	wemapPointHitLayers,
	wemapSelectedLineWidth,
	wemapSelectedWardLineWidth,
	wemapSelectionFeatures,
	wemapSelectionFillOpacity,
} from "../../src/features/hue/wemap-map";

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
	minzoom?: number;
	filter?: unknown;
	layout?: Record<string, unknown>;
	paint?: Record<string, unknown>;
};

const layer = (id: string): LayerSpec | undefined =>
	wemapLayers().find((item) => item.id === id) as LayerSpec | undefined;

const point = (
	id: string,
	name: string,
	kind: string,
	coordinates: [number, number],
	extra: Record<string, unknown> = {},
): GeoJSON.Feature => ({
	type: "Feature",
	properties: { id, name, kind, ward: "11953", ...extra },
	geometry: { type: "Point", coordinates },
});

/** Two POIs and one company share one spot; another POI stands alone. */
const data: Data = {
	pois: {
		type: "FeatureCollection",
		features: [
			point("osm-node/1", "Chợ Đông Ba", "market", [107.58, 16.47]),
			point("osm-node/2", "", "cafe", [107.58, 16.47]),
			point("osm-node/3", "Quán riêng", "cafe", [107.6, 16.48]),
		],
	},
	companies: {
		type: "FeatureCollection",
		features: [
			point("osm-node/9", "Công Ty TNHH Mỹ Hoàng", "trade", [107.58, 16.47], {
				sample: true,
			}),
		],
	},
	roads: {
		type: "FeatureCollection",
		features: [
			{
				type: "Feature",
				properties: { id: "way/1", name: "Lê Lợi", kind: "secondary" },
				geometry: {
					type: "LineString",
					coordinates: [
						[107.58, 16.47],
						[107.581, 16.47],
					],
				},
			},
			{
				type: "Feature",
				properties: { id: "way/2", name: "Lê Lợi", kind: "secondary" },
				geometry: {
					type: "LineString",
					coordinates: [
						[107.581, 16.47],
						[107.582, 16.47],
					],
				},
			},
			{
				type: "Feature",
				properties: { id: "way/3", name: "Lê Lợi", kind: "secondary" },
				geometry: {
					type: "LineString",
					coordinates: [
						[107.7, 16.6],
						[107.701, 16.6],
					],
				},
			},
		],
	},
};

describe("HUE-12 clustering by the SDK", () => {
	test("the clustered source holds the collection the filters already produced", () => {
		const spec = wemapClusterSpec(data.pois as GeoJSON.FeatureCollection);
		expect(spec).toMatchObject({
			type: "geojson",
			cluster: true,
			clusterRadius: wemapClusterRadius,
			clusterMaxZoom: wemapClusterMaxZoom,
			clusterMinPoints: 2,
		});
		// Same object, so the count can only ever describe the filtered features.
		expect(spec.data).toBe(data.pois);
		expect((spec.data as GeoJSON.FeatureCollection).features).toHaveLength(3);
		// Clustering stops at the zoom that names points, so no point stays hidden.
		expect(wemapClusterMaxZoom).toBe(wemapLabelZoom.points);
	});

	test("no clustering option invents geometry or coordinates", () => {
		const spec = wemapClusterSpec(data.pois as GeoJSON.FeatureCollection);
		expect(JSON.stringify(spec)).not.toContain("offset");
		expect(JSON.stringify(spec)).not.toContain("promoteId");
		const features = (spec.data as GeoJSON.FeatureCollection).features;
		expect(features.map((feature) => feature.geometry)).toEqual(
			data.pois?.features.map((feature) => feature.geometry) ?? [],
		);
	});

	test("count and leaf filters are one SDK expression pair", () => {
		expect(wemapClusterCountFilter()).toEqual(["has", "point_count"]);
		expect(wemapClusterLeafFilter()).toEqual(["!", ["has", "point_count"]]);
	});

	test("cluster mode queries clusters and leaves, never the plain pins", () => {
		const clustered = wemapHitLayers(allVisible, "clusters");
		expect(clustered).toContain("hue-pois-cluster-circle");
		expect(clustered).toContain("hue-pois-cluster-count");
		expect(clustered).toContain("hue-pois-cluster-pin");
		expect(clustered).toContain("hue-pois-cluster-name");
		expect(clustered).not.toContain("hue-pois-pin");
		expect(clustered).not.toContain("hue-pois-name");
	});

	test("changing the filters drops the cluster layers with the points", () => {
		const hidden = wemapLayerVisibility(
			{ ...allVisible, pois: false },
			true,
			"clusters",
		);
		for (const id of [
			"hue-pois-cluster-circle",
			"hue-pois-cluster-count",
			"hue-pois-cluster-pin",
			"hue-pois-cluster-name",
		])
			expect(hidden[id]).toBe(false);
		// The company sample is independent of the POI switch.
		expect(hidden["hue-companies-pin"]).toBe(true);
	});

	test("a point mark under the cursor never resolves to a ward or a label", () => {
		expect(wemapPointHitLayers()).toContain("hue-companies-pin");
		for (const id of wemapPointHitLayers()) {
			expect(wemapLayerDatasets()[id]).toBeOneOf(["pois", "companies"]);
			expect(id).not.toContain("-name");
		}
	});

	test("each point mode draws exactly one family of point layers", () => {
		const modes: PointMode[] = ["points", "clusters", "heat"];
		for (const mode of modes) {
			const shown = wemapLayerVisibility(allVisible, true, mode);
			const drawn = [
				"hue-pois-pin",
				"hue-pois-pin-featured",
				"hue-pois-name",
				"hue-pois-cluster-circle",
				"hue-pois-cluster-count",
				"hue-pois-cluster-pin",
				"hue-pois-cluster-name",
			].filter((id) => shown[id]);
			expect(drawn).toEqual(
				mode === "points"
					? ["hue-pois-pin", "hue-pois-pin-featured", "hue-pois-name"]
					: mode === "clusters"
						? [
								"hue-pois-pin-featured",
								"hue-pois-cluster-circle",
								"hue-pois-cluster-count",
								"hue-pois-cluster-pin",
								"hue-pois-cluster-name",
							]
						: [],
			);
			// A sample company stays visible in every mode: it is not heat input.
			expect(shown["hue-companies-pin"]).toBe(true);
		}
	});

	test("the label switch keeps cluster counts and hides only names", () => {
		const off = wemapLayerVisibility(allVisible, false, "clusters");
		expect(off["hue-pois-cluster-name"]).toBe(false);
		expect(off["hue-pois-cluster-count"]).toBe(true);
		expect(off["hue-pois-cluster-circle"]).toBe(true);
	});
});

describe("HUE-12 co-located points", () => {
	test("every point at one place is offered, the clicked one first", () => {
		const hits = wemapCoincidentHits(data, allVisible, {
			dataset: "pois",
			id: "osm-node/1",
		});
		expect(hits).toEqual([
			{ dataset: "pois", id: "osm-node/1" },
			{ dataset: "pois", id: "osm-node/2" },
			{ dataset: "companies", id: "osm-node/9" },
		]);
	});

	test("a company click still lists the POIs beside it", () => {
		const hits = wemapCoincidentHits(data, allVisible, {
			dataset: "companies",
			id: "osm-node/9",
		});
		expect(hits[0]).toEqual({ dataset: "companies", id: "osm-node/9" });
		expect(hits).toHaveLength(3);
	});

	test("a hidden dataset is not offered", () => {
		const hits = wemapCoincidentHits(
			data,
			{ ...allVisible, pois: false },
			{ dataset: "companies", id: "osm-node/9" },
		);
		expect(hits).toEqual([{ dataset: "companies", id: "osm-node/9" }]);
	});

	test("a lone point and a non-point resolve to themselves", () => {
		expect(
			wemapCoincidentHits(data, allVisible, {
				dataset: "pois",
				id: "osm-node/3",
			}),
		).toEqual([{ dataset: "pois", id: "osm-node/3" }]);
		expect(
			wemapCoincidentHits(data, allVisible, {
				dataset: "roads",
				id: "way/1",
			}),
		).toEqual([{ dataset: "roads", id: "way/1" }]);
		expect(
			wemapCoincidentHits(data, allVisible, { dataset: "pois", id: "missing" }),
		).toEqual([{ dataset: "pois", id: "missing" }]);
	});
});

describe("HUE-13 selection marks", () => {
	test("a polygon selection is a thin outline under a light wash", () => {
		const fill = layer("hue-selected-fill");
		expect(layer("hue-selected-outline")).toMatchObject({
			source: "hue-selection",
			type: "line",
			filter: wemapGeometryFilter("Polygon"),
			paint: { "line-width": wemapSelectedWardLineWidth },
		});
		expect(fill?.filter).toEqual(wemapGeometryFilter("Polygon"));
		expect(fill?.paint?.["fill-opacity"]).toBe(wemapSelectionFillOpacity);
		expect(wemapSelectionFillOpacity).toBeGreaterThanOrEqual(0.1);
		expect(wemapSelectionFillOpacity).toBeLessThanOrEqual(0.2);
		expect(wemapSelectedWardLineWidth).toBeGreaterThanOrEqual(2);
		expect(wemapSelectedWardLineWidth).toBeLessThanOrEqual(3);
	});

	test("a selection draws point, line and polygon marks on their own only", () => {
		expect(layer("hue-selected-point")?.filter).toEqual(
			wemapGeometryFilter("Point"),
		);
		expect(layer("hue-selected-line")?.filter).toEqual(
			wemapGeometryFilter("LineString"),
		);
		// Multi-geometries belong to the same family.
		const shapes = wemapGeometryFilter("Polygon") as unknown[];
		expect(JSON.stringify(shapes)).toContain("MultiPolygon");
		const pointShapes = wemapGeometryFilter("Point") as unknown[];
		expect(JSON.stringify(pointShapes)).toContain("MultiPoint");
		// A polygon therefore cannot draw a circle per vertex along its border.
		expect(JSON.stringify(layer("hue-selected-point")?.filter)).not.toContain(
			"Polygon",
		);
	});

	test("a selected road is thicker than an unselected one", () => {
		const selected = layer("hue-selected-line");
		expect(selected?.paint?.["line-width"]).toBe(wemapSelectedLineWidth);
		expect(wemapSelectedLineWidth).toBeGreaterThan(4);
	});

	test("a selected road paints its whole connected route", () => {
		const routes = groupRoutes(data);
		const first = data.roads?.features[0];
		if (!first) throw new Error("fixture missing a road");
		expect(
			wemapSelectionFeatures({ dataset: "roads", feature: first }, routes),
		).toHaveLength(2);
		// The same name elsewhere is a different route and stays unselected.
		const far = data.roads?.features[2];
		if (!far) throw new Error("fixture missing a road");
		expect(
			wemapSelectionFeatures({ dataset: "roads", feature: far }, routes),
		).toHaveLength(1);
		const selection = {
			dataset: "wards",
			feature: data.pois?.features[0] as GeoJSON.Feature,
		} satisfies Selection;
		expect(wemapSelectionFeatures(selection, routes)).toEqual([
			data.pois?.features[0] as GeoJSON.Feature,
		]);
	});

	test("companies keep their own badge, distinct from a POI pin", () => {
		const companies = layer("hue-companies-pin");
		const pois = layer("hue-pois-pin");
		// A badge is a different shape and a different sprite, not another pin.
		expect(companies?.type).toBe("symbol");
		expect(JSON.stringify(companies?.layout)).toContain("pin-company-");
		expect(JSON.stringify(pois?.layout?.["icon-image"])).not.toContain(
			"pin-company-",
		);
		// Drawn over the POI pins, so a co-located pin is the top hit.
		const ids = wemapLayers().map((item) => item.id);
		expect(ids.indexOf("hue-companies-pin")).toBeGreaterThan(
			ids.indexOf("hue-pois-pin"),
		);
		expect(ids.indexOf("hue-companies-pin")).toBeGreaterThan(
			ids.indexOf("hue-pois-cluster-pin"),
		);
	});

	test("a company badge wins the pick over a POI pin at the same place", () => {
		expect(wemapPickHit(["hue-pois-pin", "hue-companies-pin"])).toBe(
			"hue-companies-pin",
		);
		expect(wemapPickHit(["hue-wards-hit", "hue-companies-pin"])).toBe(
			"hue-companies-pin",
		);
		// #26: a label is still clickable and resolves to its own point.
		expect(wemapLayerDatasets()["hue-pois-name"]).toBe("pois");
		expect(wemapLayerDatasets()["hue-companies-name"]).toBe("companies");
		expect(wemapPickHit(["hue-wards-hit", "hue-pois-name"])).toBe(
			"hue-pois-name",
		);
	});

	test("a bare ward interior still selects the ward on the first click", () => {
		expect(wemapPickHit(["hue-wards-hit"])).toBe("hue-wards-hit");
		expect(wemapPickHit(["hue-wards-fill", "hue-wards-hit"])).toBe(
			"hue-wards-fill",
		);
		const queryable = wemapHitLayers(allVisible, "clusters");
		expect(queryable).toContain("hue-wards-hit");
		expect(wemapPickHit([])).toBeNull();
	});
});
