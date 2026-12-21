import { describe, expect, test } from "bun:test";
import { resolveHueDisplayPolicy } from "../../src/features/hue/hue-display-policy";
import {
	featuredLandmarkIds,
	featuredSealExpression,
	mapIconById,
	mapIconForKind,
	mapIcons,
} from "../../src/features/hue/map-icons";
import type { Layer, PointMode } from "../../src/features/hue/model";
import { poiAnchoredSights } from "../../src/features/hue/sights-data";
import {
	hueVietmapLayerVisibility,
	wemapClusterSourceForLayer,
	wemapCompanyPinZoom,
	wemapFeaturedClusterMaxZoom,
	wemapFeaturedClusterRadius,
	wemapFeaturedCollection,
	wemapFeaturedPinZoom,
	wemapHoverCard,
	wemapLabelZoom,
	wemapLayerDatasets,
	wemapLayers,
	wemapLayerVisibility,
	wemapPickHit,
	wemapPinZoom,
	wemapPointHitLayers,
	wemapSelectedHaloRadius,
	wemapSelectedSealFilter,
	wemapSelectionPaint,
	wemapSourceIds,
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

const layerIds = () => wemapLayers().map((item) => item.id);

describe("HUE-14 pinned industry sprites", () => {
	test("the flat dot is replaced by a symbol pin of one fixed size", () => {
		const pin = layer("hue-pois-pin");
		expect(pin).toMatchObject({ type: "symbol", source: "hue-pois" });
		// One screen size at every zoom: a category keeps its shape, not a blob.
		expect(pin?.layout?.["icon-size"]).toBe(1);
		expect(pin?.layout?.["icon-image"]).toBeDefined();
		// The sprite itself is the size; the layer may not scale it by zoom.
		expect(Array.isArray(pin?.layout?.["icon-size"])).toBe(false);
		expect(JSON.stringify(pin?.layout)).not.toContain("interpolate");
		// No circle mark survives beside the pin for the same point.
		expect(layerIds()).not.toContain("hue-pois-dot");
	});

	test("the icon expression only names sprites the catalog registers", () => {
		const expression = layer("hue-pois-pin")?.layout?.[
			"icon-image"
		] as unknown[];
		expect(expression[0]).toBe("match");
		expect(expression[1]).toEqual(["get", "kind"]);
		const pairs = expression.slice(2, -1);
		expect(pairs.length % 2).toBe(0);
		const registered = new Set<string>(mapIcons.map((icon) => icon.id));
		for (let at = 1; at < pairs.length; at += 2)
			expect(registered).toContain(pairs[at] as string);
		expect(registered).toContain(expression.at(-1) as string);
	});

	test("pins collide like a map, names never sit on a pin", () => {
		const pin = layer("hue-pois-pin");
		// Collision is on: the featured seals cluster instead of stacking.
		expect(pin?.layout?.["icon-allow-overlap"]).toBe(false);
		expect(pin?.layout?.["icon-padding"]).toBeGreaterThan(0);
		expect(pin?.layout?.["icon-ignore-placement"]).toBe(false);
		expect(pin?.layout?.["symbol-sort-key"]).toBeDefined();
		const featured = layer("hue-pois-pin-featured");
		expect(featured?.layout?.["icon-allow-overlap"]).toBe(false);
		expect(featured?.layout?.["icon-padding"]).toBeGreaterThan(0);
	});

	test("pins appear one zoom before their names, and not at the overview", () => {
		expect(layer("hue-pois-pin")?.minzoom).toBe(wemapPinZoom);
		expect(wemapPinZoom).toBeGreaterThan(wemapLabelZoom.wards);
		expect(wemapPinZoom).toBeLessThanOrEqual(wemapLabelZoom.points);
		expect(wemapFeaturedPinZoom).toBe(wemapLabelZoom.wards);
		// The nine photographed sights are the only pins above the city overview.
		expect(layer("hue-pois-pin-featured")?.minzoom).toBe(wemapFeaturedPinZoom);
		expect(wemapFeaturedPinZoom).toBeLessThan(wemapPinZoom);
	});

	test("a featured sight is drawn once: large pin, never the small one", () => {
		const featured = layer("hue-pois-pin-featured");
		expect(featured).toMatchObject({
			type: "symbol",
			source: wemapSourceIds().featuredCluster,
		});
		const sprite = featured?.layout?.["icon-image"] as string[];
		expect(sprite[0]).toBe("match");
		expect(sprite[sprite.indexOf("way/161714451") + 1]).toBe(
			"pin-seal-cho-dong-ba",
		);
		expect(sprite[sprite.indexOf("way/172657562") + 1]).toBe(
			"pin-seal-ngo-mon",
		);
		// Only the published sight anchors, by id, never a guess from a kind.
		expect(JSON.stringify(featured?.filter)).toContain("way/172657562");
		expect(featuredLandmarkIds).toContain("way/172657562");
		// The generic pin layer excludes them, so one point never draws two pins.
		const pin = layer("hue-pois-pin");
		expect(JSON.stringify(pin?.filter)).toContain("way/172657562");
		expect(JSON.stringify(pin?.filter)).toMatch(/"!"|"all"/);
	});

	test("both pin layers draw named places only", () => {
		for (const id of ["hue-pois-pin", "hue-pois-pin-featured"]) {
			const filter = JSON.stringify(layer(id)?.filter);
			expect(filter).toContain('"name"');
			expect(filter).toContain('""');
		}
	});

	test("cluster mode keeps its bubble and pins the leaves", () => {
		const leaves = layer("hue-pois-cluster-pin");
		expect(leaves?.layout?.["icon-allow-overlap"]).toBe(true);
		expect(leaves).toMatchObject({
			type: "symbol",
			source: "hue-pois-cluster",
		});
		// Leaves only: a counted bubble is a zoom target, not a pin.
		expect(JSON.stringify(leaves?.filter)).toContain("point_count");
		expect(JSON.stringify(leaves?.filter)).toContain('"all"');
		expect(leaves?.layout?.["icon-size"]).toBe(1);
		// A leaf still obeys the ladder: no lone pin over the city overview.
		expect(leaves?.minzoom).toBe(wemapPinZoom);
		// Counted clusters stay circles with their number: that count is the data.
		expect(layer("hue-pois-cluster-circle")).toMatchObject({ type: "circle" });
		expect(layer("hue-pois-cluster-count")).toMatchObject({ type: "symbol" });
		expect(layerIds()).not.toContain("hue-pois-cluster-dot");
	});

	test("a company is a badge from its clustered source, drawn over the POI pins", () => {
		const badge = layer("hue-companies-pin");
		expect(badge).toMatchObject({
			type: "symbol",
			source: "hue-companies-cluster",
		});
		expect(badge?.minzoom).toBe(wemapCompanyPinZoom);
		expect(badge?.layout?.["icon-image"]).toEqual([
			"match",
			["get", "siteType"],
			"overture-place",
			"pin-company-overture",
			"pin-company-osm",
		]);
		// Both badges are catalog sprites, sized to read as samples, not places.
		const expression = badge?.layout?.["icon-image"] as unknown[];
		for (const id of ["pin-company-overture", "pin-company-osm"])
			expect(expression).toContain(id);
		expect(mapIconById("pin-company-osm")?.shape).toBe("company");
		// FIX-03: 968 badges no longer overlap each other; the SDK folds them into
		// bubbles above this zoom, and a placed badge keeps 4 px of room.
		expect(badge?.layout?.["icon-allow-overlap"]).toBe(false);
		expect(badge?.layout?.["icon-padding"]).toBe(4);
		expect(JSON.stringify(badge?.filter)).toContain("point_count");
		const ids = layerIds();
		expect(ids.indexOf("hue-companies-pin")).toBeGreaterThan(
			ids.indexOf("hue-pois-pin"),
		);
		expect(ids.indexOf("hue-companies-pin")).toBeGreaterThan(
			ids.indexOf("hue-pois-cluster-pin"),
		);
	});

	test("pins are hit targets in every mode they are drawn in", () => {
		const hits = wemapPointHitLayers();
		for (const id of [
			"hue-pois-pin",
			"hue-pois-cluster-pin",
			"hue-companies-pin",
		])
			expect(hits).toContain(id);
		for (const id of hits) expect(id).not.toContain("-name");
		expect(wemapLayerDatasets()["hue-pois-pin"]).toBe("pois");
		expect(wemapLayerDatasets()["hue-pois-cluster-pin"]).toBe("pois");
		expect(wemapLayerDatasets()["hue-companies-pin"]).toBe("companies");
		// A pin resolves to its point, and a badge still wins the same place.
		expect(wemapPickHit(["hue-wards-hit", "hue-pois-pin"])).toBe(
			"hue-pois-pin",
		);
		expect(wemapPickHit(["hue-pois-pin", "hue-companies-pin"])).toBe(
			"hue-companies-pin",
		);
		// The featured pin belongs to the POI dataset, so it selects its sight.
		expect(wemapLayerDatasets()["hue-pois-pin-featured"]).toBe("pois");
		expect(wemapPickHit(["hue-pois-pin", "hue-pois-pin-featured"])).toBe(
			"hue-pois-pin-featured",
		);
	});

	test("the layer switches move pins, never the source they draw", () => {
		for (const mode of ["points", "clusters", "heat"] as PointMode[]) {
			const shown = wemapLayerVisibility(allVisible, true, mode);
			expect(shown["hue-pois-pin"]).toBe(mode === "points");
			expect(shown["hue-pois-cluster-pin"]).toBe(mode === "clusters");
			expect(shown["hue-companies-pin"]).toBe(true);
		}
		// The counts and the shapes follow the same collection as before.
		const off = wemapLayerVisibility({ ...allVisible, pois: false });
		expect(off["hue-pois-pin"]).toBe(false);
		expect(off["hue-pois-pin-featured"]).toBe(false);
		expect(off["hue-companies-pin"]).toBe(true);
		// Hiding names keeps every pin: the switch is about text.
		const noNames = wemapLayerVisibility(allVisible, false);
		expect(noNames["hue-pois-pin"]).toBe(true);
		expect(noNames["hue-pois-name"]).toBe(false);
	});
});

describe("MAP-03 landmark seals cluster by screen distance", () => {
	const sightPois: GeoJSON.FeatureCollection = {
		type: "FeatureCollection",
		features: [
			...poiAnchoredSights.map((sight) => ({
				type: "Feature" as const,
				properties: {
					id: sight.anchor.osm,
					name: sight.name.vi,
					kind: "attraction",
				},
				geometry: {
					type: "Point" as const,
					coordinates: [sight.lon, sight.lat] as [number, number],
				},
			})),
			{
				type: "Feature" as const,
				properties: { id: "node/not-featured", name: "Quán", kind: "cafe" },
				geometry: {
					type: "Point" as const,
					coordinates: [107.59, 16.47] as [number, number],
				},
			},
		],
	};

	test("nearby seals fold into a counted bubble and open into seals close up", () => {
		const source = wemapSourceIds().featuredCluster;
		// Screen radius clears the 44 px seal, and close-up leaves are clear by z15.
		expect(wemapFeaturedClusterRadius).toBeGreaterThanOrEqual(44);
		expect(wemapFeaturedClusterMaxZoom).toBeLessThan(wemapLabelZoom.streets);
		expect(wemapFeaturedClusterMaxZoom).toBeGreaterThanOrEqual(13);
		const circle = layer("hue-featured-cluster-circle");
		expect(circle).toMatchObject({ type: "circle", source });
		expect(circle?.minzoom).toBe(wemapFeaturedPinZoom);
		expect(JSON.stringify(circle?.filter)).toContain("point_count");
		const count = layer("hue-featured-cluster-count");
		expect(count).toMatchObject({ type: "symbol", source });
		expect(count?.minzoom).toBe(wemapFeaturedPinZoom);
		expect(JSON.stringify(count?.layout?.["text-field"])).toContain(
			"point_count_abbreviated",
		);
		const featured = layer("hue-pois-pin-featured");
		expect(featured).toMatchObject({ type: "symbol", source });
		expect(featured?.minzoom).toBe(wemapFeaturedPinZoom);
		expect(JSON.stringify(featured?.filter)).toContain("point_count");
	});

	test("the derived seal collection keeps every published sight and moves no source", () => {
		const collection = wemapFeaturedCollection(sightPois);
		expect(collection.features).toHaveLength(featuredLandmarkIds.length);
		expect(
			collection.features.every((feature) =>
				featuredLandmarkIds.includes(String(feature.properties?.id ?? "")),
			),
		).toBe(true);
		expect(JSON.stringify(collection)).not.toContain("node/not-featured");
		// Original collection is untouched.
		expect(sightPois.features).toHaveLength(featuredLandmarkIds.length + 1);
		const withoutNgoMon = wemapFeaturedCollection(sightPois, "way/172657562");
		expect(withoutNgoMon.features).toHaveLength(featuredLandmarkIds.length - 1);
		expect(JSON.stringify(withoutNgoMon)).not.toContain("way/172657562");
	});

	test("cluster layers resolve to their own source and pick as POIs", () => {
		const sources = wemapSourceIds();
		for (const id of [
			"hue-featured-cluster-circle",
			"hue-featured-cluster-count",
		]) {
			expect(wemapClusterSourceForLayer(id)).toBe(sources.featuredCluster);
			expect(wemapLayerDatasets()[id]).toBe("pois");
		}
		expect(wemapClusterSourceForLayer("hue-companies-cluster-circle")).toBe(
			sources.companiesCluster,
		);
		expect(wemapClusterSourceForLayer("hue-pois-cluster-circle")).toBe(
			sources.poisCluster,
		);
		expect(wemapClusterSourceForLayer("hue-pois-pin-featured")).toBeNull();
		expect(wemapPointHitLayers()).toContain("hue-featured-cluster-circle");
		expect(wemapPointHitLayers()).toContain("hue-selected-seal");
	});

	test("a selected landmark wears its seal above every cluster and pin", () => {
		const seal = layer("hue-selected-seal");
		expect(seal).toMatchObject({ type: "symbol", source: "hue-selection" });
		expect(seal?.filter).toEqual(wemapSelectedSealFilter());
		expect(JSON.stringify(seal?.filter)).toContain("way/172657562");
		expect(JSON.stringify(seal?.filter)).toContain("Point");
		expect(seal?.layout?.["icon-image"]).toEqual(featuredSealExpression);
		expect(seal?.layout?.["icon-allow-overlap"]).toBe(true);
		expect(seal?.layout?.["symbol-sort-key"]).toBe(0);
		const ids = layerIds();
		for (const below of [
			"hue-pois-pin-featured",
			"hue-featured-cluster-circle",
			"hue-featured-cluster-count",
			"hue-selected-point",
			"hue-selected-point-pin",
		])
			expect(ids.indexOf("hue-selected-seal")).toBeGreaterThan(
				ids.indexOf(below),
			);
		expect(wemapLayerDatasets()["hue-selected-seal"]).toBe("pois");
		// Selected wins even beside a company badge and another featured seal.
		expect(
			wemapPickHit([
				"hue-companies-pin",
				"hue-pois-pin-featured",
				"hue-selected-seal",
			]),
		).toBe("hue-selected-seal");
	});

	test("VIETMAP policy draws seal clusters in points mode and hides them in clusters", () => {
		const policy = resolveHueDisplayPolicy({
			activeBasemap: "vietmap",
			style: "light",
			purpose: "explore",
			zoom: 13,
			userVisible: allVisible,
			wardOpacity: 0.82,
			wardOpacityManual: false,
			extraLabelsEnabled: false,
			hasSelectedFeature: false,
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
		});
		const points = hueVietmapLayerVisibility(policy, {
			pointMode: "points",
			labelsOn: true,
		});
		expect(points["hue-featured-cluster-circle"]).toBe(true);
		expect(points["hue-featured-cluster-count"]).toBe(true);
		expect(points["hue-selected-seal"]).toBe(true);
		const clustered = hueVietmapLayerVisibility(policy, {
			pointMode: "clusters",
			labelsOn: true,
		});
		expect(clustered["hue-featured-cluster-circle"]).toBe(false);
		expect(clustered["hue-featured-cluster-count"]).toBe(false);
	});
});

describe("HUE-14 selection halo", () => {
	test("a selected point wears a halo wide enough to see from afar", () => {
		const halo = layer("hue-selected-halo");
		expect(halo).toMatchObject({ type: "circle", source: "hue-selection" });
		expect(halo?.filter).toEqual([
			"in",
			["geometry-type"],
			["literal", ["Point", "MultiPoint"]],
		]);
		expect(wemapSelectedHaloRadius).toBeGreaterThanOrEqual(16);
		expect(halo?.paint?.["circle-radius"]).toBe(wemapSelectedHaloRadius);
		expect(halo?.paint?.["circle-color"]).toBe(wemapSelectionPaint);
		// A wash that rings the pin without hiding the street under it.
		const opacity = Number(halo?.paint?.["circle-opacity"]);
		expect(opacity).toBeGreaterThan(0);
		expect(opacity).toBeLessThan(0.35);
	});

	test("the halo is drawn over the pin it marks, under nothing", () => {
		const ids = layerIds();
		expect(ids.indexOf("hue-selected-halo")).toBeGreaterThan(
			ids.indexOf("hue-pois-pin"),
		);
		expect(ids.indexOf("hue-selected-halo")).toBeGreaterThan(
			ids.indexOf("hue-pois-pin-featured"),
		);
		// The core ring stays: the halo is an addition, not a replacement.
		expect(layer("hue-selected-point")).toMatchObject({ type: "circle" });
		expect(ids.indexOf("hue-selected-point")).toBeGreaterThan(
			ids.indexOf("hue-selected-halo"),
		);
	});

	test("a line or polygon selection draws no halo", () => {
		const halo = layer("hue-selected-halo");
		const filter = JSON.stringify(halo?.filter);
		expect(filter).not.toContain("Polygon");
		expect(filter).not.toContain("LineString");
	});
});

describe("HUE-14 hover mini-card", () => {
	const point = (properties: Record<string, unknown>): GeoJSON.Feature => ({
		type: "Feature",
		properties,
		geometry: { type: "Point", coordinates: [107.58, 16.47] },
	});

	test("a hovered pin names itself, its kind and its ward", () => {
		const card = wemapHoverCard(
			point({
				id: "node/1",
				name: "Chợ Đông Ba",
				kind: "marketplace",
				ward: "11953",
			}),
			{ locale: "vi", wardName: "Phú Hòa", unnamed: "Chưa có tên" },
		);
		expect(card).toEqual({
			title: "Chợ Đông Ba",
			meta: "Chợ · Phú Hòa",
		});
		const english = wemapHoverCard(
			point({ name: "Đông Ba Market", kind: "marketplace" }),
			{ locale: "en", wardName: "", unnamed: "No name" },
		);
		expect(english.meta).toBe("Marketplace");
	});

	test("a company hover names its source, not a market category", () => {
		const card = wemapHoverCard(
			point({
				name: "Công Ty TNHH Mỹ Hoàng",
				siteType: "overture-place",
				address: "12 Lê Lợi",
			}),
			{ locale: "vi", wardName: "Phú Hội", unnamed: "Chưa có tên" },
		);
		expect(card.title).toBe("Công Ty TNHH Mỹ Hoàng");
		expect(card.meta).toContain("Phú Hội");
		expect(card.meta).toContain("12 Lê Lợi");
	});

	test("an unnamed point falls back to the locale's word, never a blank card", () => {
		const card = wemapHoverCard(point({ id: "node/2", kind: "cafe" }), {
			locale: "vi",
			wardName: "Vỹ Dạ",
			unnamed: "Địa điểm chưa có tên trên OSM",
		});
		expect(card.title).toBe("Địa điểm chưa có tên trên OSM");
		expect(card.meta).toBe("Quán cà phê · Vỹ Dạ");
		// No trailing separator when a part is missing.
		expect(
			wemapHoverCard(point({ name: "Quán", kind: "cafe" }), {
				locale: "vi",
				wardName: "",
				unnamed: "x",
			}).meta,
		).toBe("Quán cà phê");
	});

	test("every featured sight answers with a card of its own", () => {
		for (const sight of poiAnchoredSights) {
			const card = wemapHoverCard(
				point({
					id: sight.anchor.osm,
					name: sight.name.vi,
					kind: "attraction",
				}),
				{ locale: "vi", wardName: "Kim Long", unnamed: "x" },
			);
			expect(card.title).toBe(sight.name.vi);
			expect(mapIconForKind("attraction")).toBe("pin-tourism");
		}
	});
});

describe("HUE-14 zoom ladder stays put", () => {
	test("every label zoom is the number the map shipped with", () => {
		expect(wemapLabelZoom).toEqual({
			wards: 8,
			points: 13,
			companies: 15.5,
			streets: 15,
		});
	});
});
