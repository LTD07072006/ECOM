import { describe, expect, test } from "bun:test";
import { featuredLandmarkIds } from "../../src/features/hue/map-icons";
import type { Layer } from "../../src/features/hue/model";
import {
	wemapHitLayers,
	wemapLabelZoom,
	wemapLayerDatasets,
	wemapLayers,
	wemapLayerVisibility,
	wemapSecondaryLabelZoom,
	wemapSelectionLabelFilter,
} from "../../src/features/hue/wemap-map";

/**
 * QA-03.3: around `Chợ Đông Ba` the `z13` point names grazed the counted purple
 * bubbles they belonged to. A secondary name now waits half a zoom longer than
 * its pin, keeps a wider collision padding, and the nine photographed sights
 * keep their names from the earlier zoom they shipped with.
 */

type LayerSpec = {
	id: string;
	source?: string;
	minzoom?: number;
	filter?: unknown;
	layout?: Record<string, unknown>;
};

test("selection reset preserves each name layer's initial featured and cluster filters", () => {
	for (const id of [...nameLayers, "hue-companies-name"]) {
		expect(layer(id)?.filter, id).toEqual(wemapSelectionLabelFilter(id, ""));
		expect(JSON.stringify(wemapSelectionLabelFilter(id, "chosen"))).toContain(
			'"chosen"',
		);
	}
});

const allVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

const layers = () => wemapLayers() as LayerSpec[];
const layer = (id: string): LayerSpec | undefined =>
	layers().find((item) => item.id === id);

const nameLayers = [
	"hue-pois-name",
	"hue-pois-featured-name",
	"hue-pois-cluster-name",
	"hue-pois-featured-cluster-name",
] as const;

const featuredId = [...featuredLandmarkIds][0] as string;

describe("QA-03.3 a secondary point name waits for the core", () => {
	test("the raised zoom is half a step above the pin zoom it shipped with", () => {
		expect(wemapLabelZoom.points).toBe(13);
		expect(wemapSecondaryLabelZoom).toBe(13.5);
		expect(wemapSecondaryLabelZoom).toBeGreaterThan(wemapLabelZoom.points);
	});

	test("both secondary name layers start at the raised zoom", () => {
		expect(layer("hue-pois-name")?.minzoom).toBe(wemapSecondaryLabelZoom);
		expect(layer("hue-pois-cluster-name")?.minzoom).toBe(
			wemapSecondaryLabelZoom,
		);
	});

	test("the photographed sights keep their names from the earlier zoom", () => {
		expect(layer("hue-pois-featured-name")?.minzoom).toBe(
			wemapLabelZoom.points,
		);
		expect(layer("hue-pois-featured-cluster-name")?.minzoom).toBe(
			wemapLabelZoom.points,
		);
	});

	test("a label keeps room from the bubble and the pin beside it", () => {
		for (const id of nameLayers) {
			const padding = layer(id)?.layout?.["text-padding"];
			// The 9px it shipped with was inside the cluster ring it grazed.
			expect(Number(padding), id).toBeGreaterThanOrEqual(12);
			// Collision stays on: a name is never allowed to stack on another.
			expect(layer(id)?.layout?.["text-allow-overlap"], id).toBe(false);
		}
	});

	test("one place draws one name: the two halves never overlap", () => {
		const featured = JSON.stringify(layer("hue-pois-featured-name")?.filter);
		const secondary = JSON.stringify(layer("hue-pois-name")?.filter);
		expect(featured).toContain(featuredId);
		expect(featured).not.toContain("point_count");
		// The secondary half carries the same id list, negated.
		expect(secondary).toContain(featuredId);
		expect(secondary).toContain('"!"');
		for (const id of [
			"hue-pois-cluster-name",
			"hue-pois-featured-cluster-name",
		]) {
			const filter = JSON.stringify(layer(id)?.filter);
			expect(filter, id).toContain("point_count");
			expect(filter, id).toContain(featuredId);
		}
	});

	test("the featured names are their own layers on the sources they read", () => {
		expect(layer("hue-pois-featured-name")?.source).toBe(
			layer("hue-pois-name")?.source,
		);
		expect(layer("hue-pois-featured-cluster-name")?.source).toBe(
			layer("hue-pois-cluster-name")?.source,
		);
	});
});

describe("QA-03.3 the new name layers answer the existing switches", () => {
	test("the labels switch and the point mode reach them", () => {
		const on = wemapLayerVisibility(allVisible, true, "points");
		expect(on["hue-pois-featured-name"]).toBe(true);
		expect(on["hue-pois-name"]).toBe(true);
		expect(on["hue-pois-featured-cluster-name"]).toBe(false);

		const clustered = wemapLayerVisibility(allVisible, true, "clusters");
		expect(clustered["hue-pois-featured-cluster-name"]).toBe(true);
		expect(clustered["hue-pois-featured-name"]).toBe(false);

		const noLabels = wemapLayerVisibility(allVisible, false, "points");
		expect(noLabels["hue-pois-featured-name"]).toBe(false);

		const heat = wemapLayerVisibility(allVisible, true, "heat");
		expect(heat["hue-pois-featured-name"]).toBe(false);
		expect(heat["hue-pois-featured-cluster-name"]).toBe(false);

		const noPoints = wemapLayerVisibility(
			{ ...allVisible, pois: false },
			true,
			"points",
		);
		expect(noPoints["hue-pois-featured-name"]).toBe(false);
	});

	test("every visibility key is a layer that exists", () => {
		const ids = new Set(layers().map((item) => item.id));
		for (const mode of ["points", "clusters", "heat"] as const) {
			const shown = wemapLayerVisibility(allVisible, true, mode);
			for (const id of Object.keys(shown))
				expect(ids.has(id), `${mode}:${id}`).toBe(true);
		}
	});

	test("a clicked featured name still resolves to its own point", () => {
		const datasets = wemapLayerDatasets();
		for (const id of nameLayers) expect(datasets[id], id).toBe("pois");
		// A name counts as its point, like the plain label already did.
		expect(wemapHitLayers(allVisible, "points")).toContain(
			"hue-pois-featured-name",
		);
		// With the points switch off the split names leave the query too.
		expect(
			wemapHitLayers({ ...allVisible, pois: false }, "points"),
		).not.toContain("hue-pois-featured-name");
	});
});
