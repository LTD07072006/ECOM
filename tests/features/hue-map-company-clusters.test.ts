import { describe, expect, test } from "bun:test";
import type { Layer } from "../../src/features/hue/model";
import {
	wemapClusterSpec,
	wemapCompanyClusterMaxZoom,
	wemapCompanyClusterRadius,
	wemapCompanyClusterZoom,
	wemapCompanyPinZoom,
	wemapLabelSortKey,
	wemapLabelZoom,
	wemapLayerDatasets,
	wemapLayers,
	wemapLayerVisibility,
	wemapPinSortKey,
	wemapPinZoom,
	wemapSourceIds,
} from "../../src/features/hue/wemap-map";

/**
 * FIX-03: 968 sample sites used to be drawn as 968 overlapping purple rings over
 * the Huế core at z13.5, and their names stacked on the POI names. The sample
 * sites now fold into counted bubbles until the camera can separate two of
 * them, and every name collides instead of overlapping.
 */

type LayerSpec = {
	id: string;
	type: string;
	source?: string;
	minzoom?: number;
	maxzoom?: number;
	filter?: unknown;
	layout?: Record<string, unknown>;
	paint?: Record<string, unknown>;
};

const allVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

const layer = (id: string): LayerSpec | undefined =>
	wemapLayers().find((item) => item.id === id) as LayerSpec | undefined;

const ids = () => wemapLayers().map((item) => item.id);

const collection: GeoJSON.FeatureCollection = {
	type: "FeatureCollection",
	features: [],
};

describe("FIX-03 sample sites fold into counted bubbles", () => {
	test("the sample sites get their own clustered source", () => {
		const sources = wemapSourceIds();
		expect(sources.companiesCluster).toBe("hue-companies-cluster");
		// The badge, its bubble and its count all read that one source.
		for (const id of [
			"hue-companies-pin",
			"hue-companies-cluster-circle",
			"hue-companies-cluster-count",
		])
			expect(layer(id)?.source).toBe(sources.companiesCluster);
		// The unclustered source is still the one a selection and a click look up.
		expect(sources.companies).toBe("hue-companies");
		expect(sources.poisCluster).toBe("hue-pois-cluster");
	});

	test("clustering is the SDK's, with the radius and range the spec sets", () => {
		expect(wemapCompanyClusterRadius).toBe(42);
		expect(wemapCompanyClusterZoom).toBe(13);
		expect(wemapCompanyClusterMaxZoom).toBe(14);
		const spec = wemapClusterSpec(collection, {
			radius: wemapCompanyClusterRadius,
			maxZoom: wemapCompanyClusterMaxZoom,
		});
		expect(spec).toMatchObject({
			type: "geojson",
			cluster: true,
			clusterRadius: wemapCompanyClusterRadius,
			clusterMaxZoom: wemapCompanyClusterMaxZoom,
			clusterMinPoints: 2,
		});
		// No coordinate is invented: the source still carries the same data.
		expect(spec.data).toBe(collection);
	});

	test("no no-man's-land: the bubbles stop exactly where the badges start", () => {
		// At 13.5 the core shows counted bubbles, not 968 rings.
		expect(wemapCompanyClusterZoom).toBeLessThanOrEqual(13.5);
		expect(wemapCompanyPinZoom).toBeGreaterThan(13.5);
		// A bubble is a zoom target from its own zoom up to the badge zoom.
		expect(layer("hue-companies-cluster-circle")?.minzoom).toBe(
			wemapCompanyClusterZoom,
		);
		expect(layer("hue-companies-pin")?.minzoom).toBe(wemapCompanyPinZoom);
		expect(wemapCompanyPinZoom).toBe(14.5);
	});

	test("a bubble stays a circle with a readable count, never a named place", () => {
		const bubble = layer("hue-companies-cluster-circle");
		expect(bubble).toMatchObject({
			type: "circle",
			source: "hue-companies-cluster",
		});
		expect(JSON.stringify(bubble?.filter)).toContain("point_count");
		expect(Array.isArray(bubble?.paint?.["circle-radius"])).toBe(true);
		const count = layer("hue-companies-cluster-count");
		expect(count).toMatchObject({ type: "symbol" });
		expect(JSON.stringify(count?.layout?.["text-field"])).toContain(
			"point_count_abbreviated",
		);
		// A counted bubble carries no name: the name layer still reads the flat
		// source, so no site's name is attached to a cluster.
		expect(layer("hue-companies-name")?.source).toBe("hue-companies");
		expect(layer("hue-companies-name")?.minzoom).toBe(wemapLabelZoom.companies);
		expect(wemapLabelZoom.companies).toBeGreaterThan(wemapCompanyPinZoom);
	});

	test("a badge is a leaf of the clustered source, drawn only when close", () => {
		const badge = layer("hue-companies-pin");
		expect(JSON.stringify(badge?.filter)).toContain("point_count");
		// Collision is on: two badges never stack, and each keeps 4 px of room.
		expect(badge?.layout?.["icon-allow-overlap"]).toBe(false);
		expect(badge?.layout?.["icon-ignore-placement"]).toBe(false);
		expect(badge?.layout?.["icon-padding"]).toBe(4);
		// The badges are catalog sprites and keep their own click target.
		expect(wemapLayerDatasets()["hue-companies-pin"]).toBe("companies");
		expect(wemapLayerDatasets()["hue-companies-cluster-circle"]).toBe(
			"companies",
		);
		expect(wemapLayerDatasets()["hue-companies-cluster-count"]).toBe(
			"companies",
		);
	});

	test("the sample layers follow the companies switch, not the POI switch", () => {
		for (const visible of [
			{ ...allVisible, pois: false },
			{ ...allVisible, population: false },
		]) {
			const shown = wemapLayerVisibility(visible);
			expect(shown["hue-companies-cluster-circle"]).toBe(true);
			expect(shown["hue-companies-pin"]).toBe(true);
		}
		const off = wemapLayerVisibility({ ...allVisible, companies: false });
		expect(off["hue-companies-cluster-circle"]).toBe(false);
		expect(off["hue-companies-cluster-count"]).toBe(false);
		expect(off["hue-companies-pin"]).toBe(false);
		// Names are a text switch, so the bubbles above stay drawn.
		const noNames = wemapLayerVisibility(allVisible, false);
		expect(noNames["hue-companies-cluster-count"]).toBe(false);
		expect(noNames["hue-companies-cluster-circle"]).toBe(true);
	});
});

describe("FIX-03 names collide instead of stacking", () => {
	test("every point name keeps collision on, a variable anchor and padding", () => {
		for (const id of [
			"hue-pois-name",
			"hue-pois-cluster-name",
			"hue-companies-name",
		]) {
			const layout = layer(id)?.layout ?? {};
			expect(layout["text-allow-overlap"]).toBe(false);
			expect(layout["text-variable-anchor"]).toEqual([
				"right",
				"left",
				"top",
				"bottom",
			]);
			expect(Number(layout["text-padding"])).toBeGreaterThanOrEqual(6);
			expect(Number(layout["text-radial-offset"])).toBeGreaterThan(0.5);
			expect(layout["symbol-sort-key"]).toBeDefined();
		}
	});

	test("a photographed sight wins the label fight, a sample site loses it", () => {
		const sight = JSON.stringify(wemapLabelSortKey("pois"));
		const company = JSON.stringify(wemapLabelSortKey("companies"));
		// One published sight id is the test's proof the rank is by id, not by kind.
		expect(sight).toContain("way/172657562");
		expect(sight).toContain('"case"');
		// A company name ranks last, so it never hides a ward or a service point.
		expect(company).not.toBe(sight);
		const [keyword, rank] = JSON.parse(company) as unknown[];
		expect(keyword).toBe("literal");
		expect(rank).toBe(3);
	});

	test("the icon ladder is untouched: a POI pin still ranks by kind", () => {
		const sortKey = JSON.stringify(wemapPinSortKey());
		expect(sortKey).toContain("place_of_worship");
		expect(wemapPinZoom).toBe(12);
	});

	test("a selected site stays visible at every zoom, clustered or not", () => {
		// The selection is its own source with its own halo: no minzoom hides it.
		for (const id of [
			"hue-selected-halo",
			"hue-selected-point",
			"hue-selected-fill",
			"hue-selected-outline",
		]) {
			const spec = layer(id);
			expect(spec?.source).toBe("hue-selection");
			expect(spec?.minzoom).toBeUndefined();
		}
	});

	test("cluster counts reserve the bubble before names compete for space", () => {
		const order = ids();
		for (const count of [
			"hue-companies-cluster-count",
			"hue-pois-cluster-count",
		]) {
			expect(order.indexOf(count)).toBeGreaterThan(
				order.indexOf("hue-companies-name"),
			);
			expect(
				Number(layer(count)?.layout?.["text-padding"]),
			).toBeGreaterThanOrEqual(12);
		}
	});

	test("the bubbles sit under the labels and over the POI pins", () => {
		const order = ids();
		expect(order.indexOf("hue-companies-cluster-circle")).toBeGreaterThan(
			order.indexOf("hue-pois-cluster-pin"),
		);
		expect(order.indexOf("hue-companies-pin")).toBeGreaterThan(
			order.indexOf("hue-companies-cluster-circle"),
		);
		expect(order.indexOf("hue-companies-name")).toBeGreaterThan(
			order.indexOf("hue-companies-pin"),
		);
	});
});
