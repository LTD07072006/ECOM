import { describe, expect, test } from "bun:test";
import {
	LEGACY_SELECTION_FILL_OPACITY,
	LEGACY_SELECTION_OUTLINE_COLOR,
	LEGACY_SELECTION_OUTLINE_WIDTH,
	NEUTRAL_RASTER_PAINT,
	resolveHueDisplayPolicy,
	VIETMAP_SELECTION_OUTLINE_COLOR,
	VIETMAP_SELECTION_OUTLINE_WIDTH,
} from "../../src/features/hue/hue-display-policy";
import { HUE_ICON_SPECS } from "../../src/features/hue/hue-map-icons";
import {
	hueLocalContextLayerIds,
	installLocalContext,
} from "../../src/features/hue/local-context";
import type { Layer } from "../../src/features/hue/model";
import {
	hueDetailLayerIds,
	hueHouseNumberLayerSpec,
	installPmtilesBuildings,
} from "../../src/features/hue/pmtiles-buildings";
import {
	applyHueDisplayPolicy,
	collectColocatedFeatures,
	computeFocusPadding,
	HUE_CLICK_TOLERANCE_PX,
	HUE_DESKTOP_PANEL_WIDTH_PX,
	HUE_LEGACY_LABEL_FONT,
	HUE_LEGACY_LABEL_HALO_WIDTH,
	HUE_SYMBOL_SORT_PRIORITY,
	HUE_VIETMAP_DARK_HALO_COLOR,
	HUE_VIETMAP_DARK_LABEL_COLOR,
	HUE_VIETMAP_LABEL_COLOR,
	HUE_VIETMAP_LABEL_FONT,
	HUE_VIETMAP_LABEL_HALO_WIDTH,
	HUE_VIETMAP_LABEL_MAX_WIDTH,
	type HueDisplayPolicyMapTarget,
	huePolicyHitLayers,
	hueVietmapIconExpression,
	hueVietmapSymbolSortKey,
	registerHueMapIconsSafe,
	type WemapMap,
	wemapLayers,
} from "../../src/features/hue/wemap-map";

const allVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

type RecordedCall = { layerId: string; name: string; value: unknown };

function createMockMap(extraLayerIds: string[] = []) {
	const layers = new Map<string, Record<string, unknown>>();
	const sources = new Map<string, Record<string, unknown>>();
	const layout = new Map<string, Map<string, unknown>>();
	const paint = new Map<string, Map<string, unknown>>();
	const filters = new Map<string, unknown>();
	const images = new Set<string>();
	const layoutCalls: RecordedCall[] = [];
	const paintCalls: RecordedCall[] = [];
	const filterCalls: Array<{ layerId: string; filter: unknown }> = [];

	const registerLayer = (spec: Record<string, unknown>) => {
		const id = String(spec.id);
		layers.set(id, spec);
		const lMap = new Map<string, unknown>(
			Object.entries((spec.layout as Record<string, unknown>) ?? {}),
		);
		const pMap = new Map<string, unknown>(
			Object.entries((spec.paint as Record<string, unknown>) ?? {}),
		);
		layout.set(id, lMap);
		paint.set(id, pMap);
		if (spec.filter !== undefined) filters.set(id, spec.filter);
	};

	for (const spec of wemapLayers()) registerLayer(spec);
	registerLayer(hueHouseNumberLayerSpec("light", true));
	for (const id of extraLayerIds) {
		registerLayer({ id, type: id.includes("raster") ? "raster" : "symbol" });
	}
	sources.set("hue-roads", { type: "geojson" });

	const map: HueDisplayPolicyMapTarget & {
		addLayer(spec: Record<string, unknown>, before?: string): void;
		addSource(id: string, spec: unknown): void;
		getStyle(): { layers: Array<{ id: string }> };
		on(event: string, fn: (...args: unknown[]) => void): void;
		off(event: string, fn: (...args: unknown[]) => void): void;
	} = {
		getLayer(id: string) {
			return layers.get(id);
		},
		getSource(id: string) {
			return sources.get(id);
		},
		addLayer(spec: Record<string, unknown>) {
			registerLayer(spec);
		},
		addSource(id: string, spec: unknown) {
			sources.set(id, spec as Record<string, unknown>);
		},
		getStyle() {
			return { layers: [...layers.keys()].map((id) => ({ id })) };
		},
		getZoom() {
			return 15.2;
		},
		hasImage(id: string) {
			return images.has(id);
		},
		addImage(id: string) {
			images.add(id);
		},
		setLayoutProperty(layerId: string, name: string, value: unknown) {
			layoutCalls.push({ layerId, name, value });
			let entry = layout.get(layerId);
			if (!entry) {
				entry = new Map();
				layout.set(layerId, entry);
			}
			entry.set(name, value);
		},
		setPaintProperty(layerId: string, name: string, value: unknown) {
			paintCalls.push({ layerId, name, value });
			let entry = paint.get(layerId);
			if (!entry) {
				entry = new Map();
				paint.set(layerId, entry);
			}
			entry.set(name, value);
		},
		setFilter(layerId: string, filter?: unknown) {
			filterCalls.push({ layerId, filter });
			filters.set(layerId, filter);
		},
		on() {},
		off() {},
	};

	return {
		map,
		layoutOf: (id: string, prop: string) => layout.get(id)?.get(prop),
		paintOf: (id: string, prop: string) => paint.get(id)?.get(prop),
		filterOf: (id: string) => filters.get(id),
		layoutCalls,
		paintCalls,
		filterCalls,
	};
}

describe("applyHueDisplayPolicy — Phú Xuân z15.2 explore on VIETMAP", () => {
	test("hides choropleth fill, OSM roads & duplicate labels, tunes selection & typography, and keeps ward hit interactive", () => {
		const mock = createMockMap([
			"vietmap-raster",
			hueLocalContextLayerIds.water,
			hueLocalContextLayerIds.waterway,
			hueLocalContextLayerIds.building,
			hueLocalContextLayerIds.waterLabel,
			hueLocalContextLayerIds.streetLabel,
			hueLocalContextLayerIds.alleyLabel,
			hueDetailLayerIds.pmtilesBuildingFill,
		]);

		const policy = resolveHueDisplayPolicy({
			activeBasemap: "vietmap",
			style: "light",
			purpose: "explore",
			zoom: 15.2,
			userVisible: allVisible,
			wardOpacity: 0.82,
			wardOpacityManual: false,
			extraLabelsEnabled: false,
			hasSelectedFeature: true,
			selectedDataset: "wards",
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
		});

		applyHueDisplayPolicy(mock.map, policy, {
			pointMode: "points",
			labelsOn: true,
			selectedId: "ward-phu-xuan",
			selectedDataset: "wards",
			rasterLayerIds: ["vietmap-raster"],
		});

		// §2.3 Ward fill hidden, ward hit ALWAYS stays visible with 0 opacity
		expect(mock.layoutOf("hue-wards-fill", "visibility")).toBe("none");
		expect(mock.paintOf("hue-wards-fill", "fill-opacity")).toBe(0);
		expect(mock.layoutOf("hue-wards-hit", "visibility")).toBe("visible");
		expect(mock.paintOf("hue-wards-hit", "fill-opacity")).toBe(0);

		// Subtle thin ward outline in explore
		expect(mock.layoutOf("hue-wards-line", "visibility")).toBe("visible");
		expect(mock.paintOf("hue-wards-line", "line-opacity")).toBe(0.45);
		expect(mock.paintOf("hue-wards-line", "line-width")).toBe(1);

		// §2.3 OSM road lines & internal road/alley/house-number labels hidden
		for (const id of [
			"hue-roads-casing",
			"hue-roads-thoroughfare",
			"hue-roads-street",
			"hue-roads-alley",
			"hue-roads-label",
			hueLocalContextLayerIds.streetLabel,
			hueLocalContextLayerIds.alleyLabel,
			hueDetailLayerIds.houseNumbers,
			hueLocalContextLayerIds.water,
			hueLocalContextLayerIds.waterway,
			hueLocalContextLayerIds.building,
			hueLocalContextLayerIds.waterLabel,
			hueDetailLayerIds.pmtilesBuildingFill,
		]) {
			expect(mock.layoutOf(id, "visibility"), id).toBe("none");
		}

		// Hidden road layers do not appear in queryable hit layers, while ward hit does
		const hitLayers = huePolicyHitLayers(policy, "points", true);
		expect(hitLayers).toContain("hue-wards-hit");
		expect(hitLayers).not.toContain("hue-roads-thoroughfare");
		expect(hitLayers).not.toContain("hue-roads-street");
		expect(hitLayers).not.toContain("hue-roads-alley");

		// §2.2-2.3 Selection highlight: #0D9488 outline (2.5px) & zero automatic fill
		expect(mock.paintOf("hue-selected-fill", "fill-color")).toBe(
			VIETMAP_SELECTION_OUTLINE_COLOR,
		);
		expect(mock.paintOf("hue-selected-fill", "fill-opacity")).toBe(0);
		expect(mock.layoutOf("hue-selected-fill", "visibility")).toBe("none");
		expect(mock.paintOf("hue-selected-outline", "line-color")).toBe(
			VIETMAP_SELECTION_OUTLINE_COLOR,
		);
		expect(mock.paintOf("hue-selected-outline", "line-width")).toBe(
			VIETMAP_SELECTION_OUTLINE_WIDTH,
		);

		// §3.1 Typography: Regular font (NOT Bold), 1.2px halo, #334155 neutral slate, max-width 10
		for (const id of [
			"hue-pois-name",
			"hue-pois-featured-name",
			"hue-companies-name",
			"hue-wards-label",
		]) {
			expect(mock.layoutOf(id, "text-font"), id).toEqual([
				...HUE_VIETMAP_LABEL_FONT,
			]);
			expect(mock.paintOf(id, "text-halo-width"), id).toBe(
				HUE_VIETMAP_LABEL_HALO_WIDTH,
			);
			expect(mock.paintOf(id, "text-color"), id).toBe(HUE_VIETMAP_LABEL_COLOR);
			expect(mock.paintOf(id, "text-halo-color"), id).toBe("#ffffff");
			expect(mock.layoutOf(id, "text-max-width"), id).toBe(
				HUE_VIETMAP_LABEL_MAX_WIDTH,
			);
			expect(mock.layoutOf(id, "text-allow-overlap"), id).toBe(false);
		}
		// Text sizes: 11-12px secondary/companies, 13-14px featured landmarks
		expect(
			Number(mock.layoutOf("hue-pois-name", "text-size")),
		).toBeGreaterThanOrEqual(11);
		expect(
			Number(mock.layoutOf("hue-pois-name", "text-size")),
		).toBeLessThanOrEqual(12);
		expect(
			Number(mock.layoutOf("hue-companies-name", "text-size")),
		).toBeGreaterThanOrEqual(11);
		expect(
			Number(mock.layoutOf("hue-companies-name", "text-size")),
		).toBeLessThanOrEqual(12);
		expect(
			Number(mock.layoutOf("hue-pois-featured-name", "text-size")),
		).toBeGreaterThanOrEqual(13);
		expect(
			Number(mock.layoutOf("hue-pois-featured-name", "text-size")),
		).toBeLessThanOrEqual(14);

		// Neutral raster paint applied cleanly
		for (const [prop, val] of Object.entries(NEUTRAL_RASTER_PAINT)) {
			expect(mock.paintOf("vietmap-raster", prop)).toBe(val);
		}

		// §4.2 Standardized 38×38 map-pin active for selected point on VIETMAP
		expect(mock.layoutOf("hue-selected-point-pin", "visibility")).toBe(
			"visible",
		);
		expect(mock.layoutOf("hue-selected-point-pin", "icon-image")).toBe(
			HUE_ICON_SPECS["map-pin"].id,
		);
		expect(mock.layoutOf("hue-selected-point-pin", "icon-anchor")).toBe(
			"bottom",
		);
		expect(mock.layoutOf("hue-selected-point", "visibility")).toBe("none");
	});

	test("keeps the landmark seal above the cluster and hides the generic selected pin", () => {
		const mock = createMockMap();
		const policy = resolveHueDisplayPolicy({
			activeBasemap: "vietmap",
			style: "light",
			purpose: "explore",
			zoom: 13,
			userVisible: allVisible,
			wardOpacity: 0.82,
			wardOpacityManual: false,
			extraLabelsEnabled: false,
			hasSelectedFeature: true,
			selectedDataset: "pois",
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
		});

		applyHueDisplayPolicy(mock.map, policy, {
			selectedId: "way/172657562",
			selectedDataset: "pois",
			pointMode: "points",
			labelsOn: true,
		});

		// Close-up seals stay vermilion seal sprites, not the generic landmark icon.
		expect(mock.layoutOf("hue-pois-pin-featured", "icon-image")).toContain(
			"pin-seal-ngo-mon",
		);
		expect(mock.layoutOf("hue-pois-pin-featured", "icon-size")).toBe(1);
		// The selected sight wears its own seal above every layer; the generic pin stays hidden.
		expect(mock.layoutOf("hue-selected-seal", "visibility")).toBe("visible");
		expect(mock.layoutOf("hue-selected-point-pin", "visibility")).toBe("none");
		// Seal clusters follow the points/clusters mode switch on VIETMAP too.
		expect(mock.layoutOf("hue-featured-cluster-circle", "visibility")).toBe(
			"visible",
		);
		expect(mock.layoutOf("hue-featured-cluster-count", "visibility")).toBe(
			"visible",
		);
	});

	test("preserves high-contrast light label text on VIETMAP dark style", () => {
		const mock = createMockMap();
		const policy = resolveHueDisplayPolicy({
			activeBasemap: "vietmap",
			style: "dark",
			purpose: "explore",
			zoom: 15.2,
			userVisible: allVisible,
			wardOpacity: 0.82,
			wardOpacityManual: false,
			extraLabelsEnabled: false,
			hasSelectedFeature: false,
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
		});

		applyHueDisplayPolicy(mock.map, policy);

		expect(mock.paintOf("hue-pois-name", "text-color")).toBe(
			HUE_VIETMAP_DARK_LABEL_COLOR,
		);
		expect(mock.paintOf("hue-pois-name", "text-halo-color")).toBe(
			HUE_VIETMAP_DARK_HALO_COLOR,
		);
		expect(mock.paintOf("hue-wards-label", "text-color")).toBe(
			HUE_VIETMAP_DARK_LABEL_COLOR,
		);
	});
});

describe("selected road highlight & zero duplicate markers", () => {
	test("keeps hue-selected-line visible when a road is selected even though showOsmRoads is false", () => {
		const mock = createMockMap();
		for (const purpose of ["explore", "original"] as const) {
			const policy = resolveHueDisplayPolicy({
				activeBasemap: "vietmap",
				style: "light",
				purpose,
				zoom: 15.2,
				userVisible: allVisible,
				wardOpacity: 0.82,
				wardOpacityManual: false,
				extraLabelsEnabled: false,
				hasSelectedFeature: true,
				selectedDataset: "roads",
				hasActiveIndustryFilter: false,
				hasActiveSearchQuery: true,
			});
			expect(policy.showOsmRoads).toBe(false);
			expect(policy.highlightSelectedRoad).toBe(true);

			applyHueDisplayPolicy(mock.map, policy, {
				selectedId: "road-le-loi",
				selectedDataset: "roads",
			});

			expect(mock.layoutOf("hue-roads-casing", "visibility")).toBe("none");
			expect(mock.layoutOf("hue-roads-thoroughfare", "visibility")).toBe(
				"none",
			);
			expect(mock.layoutOf("hue-roads-street", "visibility")).toBe("none");
			expect(mock.layoutOf("hue-roads-alley", "visibility")).toBe("none");
			expect(mock.layoutOf("hue-selected-line", "visibility")).toBe("visible");
			expect(mock.paintOf("hue-selected-line", "line-color")).toBe(
				VIETMAP_SELECTION_OUTLINE_COLOR,
			);
		}
	});

	test("excludes selected POI/company ID from base pin & label layers (zero duplicate marker)", () => {
		const mock = createMockMap();
		const policy = resolveHueDisplayPolicy({
			activeBasemap: "vietmap",
			style: "light",
			purpose: "explore",
			zoom: 15.5,
			userVisible: allVisible,
			wardOpacity: 0.82,
			wardOpacityManual: false,
			extraLabelsEnabled: false,
			hasSelectedFeature: true,
			selectedDataset: "pois",
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
		});

		applyHueDisplayPolicy(mock.map, policy, {
			selectedId: "node/cho-dong-ba",
			selectedDataset: "pois",
		});

		for (const id of [
			"hue-pois-pin",
			"hue-pois-pin-featured",
			"hue-pois-cluster-pin",
			"hue-pois-name",
			"hue-pois-featured-name",
			"hue-pois-cluster-name",
			"hue-pois-featured-cluster-name",
		]) {
			const serialized = JSON.stringify(mock.filterOf(id));
			expect(serialized, id).toContain("node/cho-dong-ba");
			expect(serialized, id).toContain('"!="');
		}
		// Company pin filter does not falsely exclude a POI id
		expect(JSON.stringify(mock.filterOf("hue-companies-pin"))).not.toContain(
			"node/cho-dong-ba",
		);

		// Now select a company and verify company pin & name exclude it
		applyHueDisplayPolicy(mock.map, policy, {
			selectedId: "company-42",
			selectedDataset: "companies",
		});
		expect(JSON.stringify(mock.filterOf("hue-companies-pin"))).toContain(
			"company-42",
		);
		expect(JSON.stringify(mock.filterOf("hue-companies-name"))).toContain(
			"company-42",
		);
	});
});

describe("§4.2 SVG icon expressions, priority sort keys & zoom tiers", () => {
	test("maps categories to all 7 standardized §4.2 SVG icons and safely no-ops registration without DOM Image", async () => {
		const expr = hueVietmapIconExpression([
			"cafe",
			"restaurant",
			"hotel",
			"museum",
			"university",
			"hospital",
			"bank",
		]);
		const serialized = JSON.stringify(expr);
		expect(serialized).toContain(HUE_ICON_SPECS.coffee.id);
		expect(serialized).toContain(HUE_ICON_SPECS.utensils.id);
		expect(serialized).toContain(HUE_ICON_SPECS["bed-double"].id);
		expect(serialized).toContain(HUE_ICON_SPECS.landmark.id);
		expect(serialized).toContain(HUE_ICON_SPECS["graduation-cap"].id);
		expect(serialized).toContain(HUE_ICON_SPECS.hospital.id);
		expect(serialized).toContain(HUE_ICON_SPECS["building-2"].id);

		const mock = createMockMap();
		const added = await registerHueMapIconsSafe(mock.map);
		expect(added).toBe(0);
	});

	test("symbol-sort-key follows MapLibre ascending priority (lower = rendered first)", () => {
		expect(HUE_SYMBOL_SORT_PRIORITY.selected).toBe(1);
		expect(HUE_SYMBOL_SORT_PRIORITY.searchMatch).toBe(2);
		expect(HUE_SYMBOL_SORT_PRIORITY.featuredLandmark).toBe(3);
		expect(HUE_SYMBOL_SORT_PRIORITY.matchingIndustry).toBe(4);
		expect(HUE_SYMBOL_SORT_PRIORITY.otherPoi).toBe(5);
		expect(HUE_SYMBOL_SORT_PRIORITY.sampleCompany).toBe(6);

		const poiExpr = hueVietmapSymbolSortKey("pois", {
			selectedId: "node/1",
			selectedDataset: "pois",
			searchMatchIds: ["node/2"],
			filteredIndustryKinds: ["cafe"],
		});
		expect(poiExpr[0]).toBe("case");
		expect(poiExpr[1]).toEqual(["==", ["get", "id"], "node/1"]);
		expect(poiExpr[2]).toBe(1);
		expect(poiExpr[3]).toEqual(["in", ["get", "id"], ["literal", ["node/2"]]]);
		expect(poiExpr[4]).toBe(2);
		expect(poiExpr[6]).toBe(3);
		expect(poiExpr[7]).toEqual(["in", ["get", "kind"], ["literal", ["cafe"]]]);
		expect(poiExpr[8]).toBe(4);
		expect(poiExpr[9]).toBe(5);

		const plainCompanyExpr = hueVietmapSymbolSortKey("companies");
		expect(plainCompanyExpr).toEqual(["literal", 6]);
	});

	test("zoom-progressive tiers gate pins, clusters and generic company labels without mutating data", () => {
		const mock = createMockMap();

		// overview (z9.5): only major landmarks
		const overview = resolveHueDisplayPolicy({
			activeBasemap: "vietmap",
			style: "light",
			purpose: "explore",
			zoom: 9.5,
			userVisible: allVisible,
			wardOpacity: 0.82,
			wardOpacityManual: false,
			extraLabelsEnabled: false,
			hasSelectedFeature: false,
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
		});
		applyHueDisplayPolicy(mock.map, overview, { pointMode: "clusters" });
		expect(mock.layoutOf("hue-pois-pin-featured", "visibility")).toBe(
			"visible",
		);
		expect(mock.layoutOf("hue-pois-cluster-circle", "visibility")).toBe("none");
		expect(mock.layoutOf("hue-pois-pin", "visibility")).toBe("none");
		expect(mock.layoutOf("hue-companies-pin", "visibility")).toBe("none");

		// clusters-landmarks (z12): clusters + major landmarks
		const clusters = resolveHueDisplayPolicy({
			activeBasemap: "vietmap",
			style: "light",
			purpose: "explore",
			zoom: 12,
			userVisible: allVisible,
			wardOpacity: 0.82,
			wardOpacityManual: false,
			extraLabelsEnabled: false,
			hasSelectedFeature: false,
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
		});
		applyHueDisplayPolicy(mock.map, clusters, { pointMode: "clusters" });
		expect(mock.layoutOf("hue-pois-pin-featured", "visibility")).toBe(
			"visible",
		);
		expect(mock.layoutOf("hue-pois-cluster-circle", "visibility")).toBe(
			"visible",
		);
		expect(mock.layoutOf("hue-pois-cluster-pin", "visibility")).toBe("none");

		// street-selective (z15.5) in analysis: generic company labels suppressed unless filtered/selected
		const streetAnalysis = resolveHueDisplayPolicy({
			activeBasemap: "vietmap",
			style: "light",
			purpose: "analysis",
			zoom: 15.5,
			userVisible: allVisible,
			wardOpacity: 0.3,
			wardOpacityManual: false,
			extraLabelsEnabled: false,
			hasSelectedFeature: false,
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
		});
		applyHueDisplayPolicy(mock.map, streetAnalysis, {
			pointMode: "points",
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
		});
		expect(mock.layoutOf("hue-companies-pin", "visibility")).toBe("visible");
		expect(mock.layoutOf("hue-companies-name", "visibility")).toBe("none");

		// Filtering allows company labels in street-selective
		applyHueDisplayPolicy(mock.map, streetAnalysis, {
			pointMode: "points",
			hasActiveIndustryFilter: true,
		});
		expect(mock.layoutOf("hue-companies-name", "visibility")).toBe("visible");

		// original mode: hides overlays while keeping ward hit target interactive
		const original = resolveHueDisplayPolicy({
			activeBasemap: "vietmap",
			style: "dark",
			purpose: "original",
			zoom: 15.2,
			userVisible: allVisible,
			wardOpacity: 0.82,
			wardOpacityManual: false,
			extraLabelsEnabled: true,
			hasSelectedFeature: false,
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
		});
		applyHueDisplayPolicy(mock.map, original);
		expect(mock.layoutOf("hue-wards-fill", "visibility")).toBe("none");
		expect(mock.layoutOf("hue-wards-line", "visibility")).toBe("none");
		expect(mock.layoutOf("hue-city-line", "visibility")).toBe("none");
		expect(mock.layoutOf("hue-selected-fill", "visibility")).toBe("none");
		expect(mock.paintOf("hue-selected-fill", "fill-opacity")).toBe(0);
		expect(mock.layoutOf("hue-wards-hit", "visibility")).toBe("visible");
	});
});

describe("late-loading local context & PMTiles + clean non-VIETMAP restoration", () => {
	test("late-loading local-context and PMTiles layers respect active VIETMAP policy and restore on Local/WeMap", () => {
		const mock = createMockMap();
		const vietmapPolicy = resolveHueDisplayPolicy({
			activeBasemap: "vietmap",
			style: "light",
			purpose: "explore",
			zoom: 15.2,
			userVisible: allVisible,
			wardOpacity: 0.82,
			wardOpacityManual: false,
			extraLabelsEnabled: false,
			hasSelectedFeature: false,
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
		});

		// Apply VIETMAP policy BEFORE local context & PMTiles are installed
		applyHueDisplayPolicy(mock.map, vietmapPolicy);

		installLocalContext(mock.map as unknown as WemapMap, "light", {
			geometry: true,
		});
		const mountedPmtiles = installPmtilesBuildings(
			mock.map as unknown as WemapMap,
			"maplibre",
			"light",
			{ localPmtilesAvailable: true },
		);
		expect(mountedPmtiles).toBe(true);

		// Late-installed layers MUST NOT pop visible on VIETMAP
		expect(
			mock.layoutOf(hueLocalContextLayerIds.streetLabel, "visibility"),
		).toBe("none");
		expect(
			mock.layoutOf(hueLocalContextLayerIds.alleyLabel, "visibility"),
		).toBe("none");
		expect(mock.layoutOf(hueLocalContextLayerIds.water, "visibility")).toBe(
			"none",
		);
		expect(mock.layoutOf(hueLocalContextLayerIds.building, "visibility")).toBe(
			"none",
		);
		expect(
			mock.layoutOf(hueDetailLayerIds.pmtilesBuildingFill, "visibility"),
		).toBe("none");
		expect(mock.layoutOf(hueDetailLayerIds.houseNumbers, "visibility")).toBe(
			"none",
		);

		// Switch back to Local (`policyActive: false`) -> cleanly restores EVERYTHING
		const localPolicy = resolveHueDisplayPolicy({
			activeBasemap: "local",
			style: "light",
			purpose: "explore",
			zoom: 15.2,
			userVisible: allVisible,
			wardOpacity: 0.82,
			wardOpacityManual: false,
			extraLabelsEnabled: true,
			hasSelectedFeature: false,
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
		});
		expect(localPolicy.policyActive).toBe(false);

		applyHueDisplayPolicy(mock.map, localPolicy, {
			pointMode: "points",
			labelsOn: true,
			hasBasemapStyle: false,
		});

		// /hue Local selection restored (#c22e62 outline, zero automatic fill, circle + halo)
		expect(mock.paintOf("hue-selected-fill", "fill-color")).toBe(
			LEGACY_SELECTION_OUTLINE_COLOR,
		);
		expect(mock.paintOf("hue-selected-fill", "fill-opacity")).toBe(0);
		expect(mock.layoutOf("hue-selected-fill", "visibility")).toBe("none");
		expect(mock.paintOf("hue-selected-outline", "line-color")).toBe(
			LEGACY_SELECTION_OUTLINE_COLOR,
		);
		expect(mock.paintOf("hue-selected-outline", "line-width")).toBe(
			LEGACY_SELECTION_OUTLINE_WIDTH,
		);
		expect(mock.layoutOf("hue-selected-point", "visibility")).toBe("visible");
		expect(mock.layoutOf("hue-selected-halo", "visibility")).toBe("visible");
		expect(mock.layoutOf("hue-selected-point-pin", "visibility")).toBe("none");

		// Study tab preserves legacy 0.16 selection fill
		const studyPolicy = resolveHueDisplayPolicy({
			activeBasemap: "local",
			style: "light",
			purpose: "explore",
			zoom: 15.2,
			userVisible: allVisible,
			wardOpacity: 0.82,
			wardOpacityManual: false,
			extraLabelsEnabled: true,
			hasSelectedFeature: true,
			selectedDataset: "wards",
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
			isStudyTab: true,
		});
		applyHueDisplayPolicy(mock.map, studyPolicy, {
			pointMode: "points",
			labelsOn: true,
			hasBasemapStyle: false,
		});
		expect(mock.paintOf("hue-selected-fill", "fill-opacity")).toBe(
			LEGACY_SELECTION_FILL_OPACITY,
		);
		expect(mock.layoutOf("hue-selected-fill", "visibility")).toBe("visible");

		// Re-apply /hue local policy for remaining assertions
		applyHueDisplayPolicy(mock.map, localPolicy, {
			pointMode: "points",
			labelsOn: true,
			hasBasemapStyle: false,
		});

		// Legacy wards, roads, local fills, street/alley/house-number labels restored
		expect(mock.layoutOf("hue-wards-fill", "visibility")).toBe("visible");
		expect(mock.paintOf("hue-wards-fill", "fill-opacity")).toBe(0.82);
		expect(mock.paintOf("hue-wards-line", "line-opacity")).toBe(0.8);
		for (const id of [
			"hue-roads-casing",
			"hue-roads-thoroughfare",
			"hue-roads-street",
			"hue-roads-alley",
			hueLocalContextLayerIds.water,
			hueLocalContextLayerIds.building,
			hueLocalContextLayerIds.streetLabel,
			hueLocalContextLayerIds.alleyLabel,
			hueDetailLayerIds.pmtilesBuildingFill,
			hueDetailLayerIds.houseNumbers,
		]) {
			expect(mock.layoutOf(id, "visibility"), id).toBe("visible");
		}

		// Legacy typography & sprites restored (zero leftover VIETMAP overrides)
		expect(mock.layoutOf("hue-pois-name", "text-font")).toEqual([
			...HUE_LEGACY_LABEL_FONT,
		]);
		expect(mock.paintOf("hue-pois-name", "text-halo-width")).toBe(
			HUE_LEGACY_LABEL_HALO_WIDTH,
		);
		expect(mock.paintOf("hue-pois-name", "text-color")).toBe("#103663");
		expect(mock.paintOf("hue-companies-name", "text-color")).toBe("#571276");
		expect(mock.layoutOf("hue-pois-pin-featured", "icon-image")).toContain(
			"pin-seal-cho-dong-ba",
		);
	});

	test("3D hue-wards-extrusion is hidden when population is OFF and visible when population is ON", () => {
		const mock = createMockMap(["hue-wards-extrusion"]);

		const popOff3d = resolveHueDisplayPolicy({
			activeBasemap: "vietmap",
			style: "3d",
			purpose: "explore",
			zoom: 15.2,
			userVisible: { ...allVisible, population: false },
			wardOpacity: 0.82,
			wardOpacityManual: false,
			extraLabelsEnabled: false,
			hasSelectedFeature: false,
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
		});
		applyHueDisplayPolicy(mock.map, popOff3d, { basemapMode: "3d" });
		expect(mock.layoutOf("hue-wards-extrusion", "visibility")).toBe("none");

		const popOn3d = resolveHueDisplayPolicy({
			activeBasemap: "vietmap",
			style: "3d",
			purpose: "explore",
			zoom: 15.2,
			userVisible: allVisible,
			userLayerOverrides: { population: true },
			wardOpacity: 0.5,
			wardOpacityManual: true,
			extraLabelsEnabled: false,
			hasSelectedFeature: false,
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
		});
		applyHueDisplayPolicy(mock.map, popOn3d, { basemapMode: "3d" });
		expect(mock.layoutOf("hue-wards-extrusion", "visibility")).toBe("visible");

		// Legacy/WeMap 3D also gates hue-wards-extrusion on population & opacity > 0
		const legacyOff3d = resolveHueDisplayPolicy({
			activeBasemap: "wemap",
			style: "3d",
			purpose: "explore",
			zoom: 15.2,
			userVisible: { ...allVisible, population: false },
			wardOpacity: 0.82,
			wardOpacityManual: false,
			extraLabelsEnabled: true,
			hasSelectedFeature: false,
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
		});
		applyHueDisplayPolicy(mock.map, legacyOff3d, { basemapMode: "3d" });
		expect(mock.layoutOf("hue-wards-extrusion", "visibility")).toBe("none");

		const legacyOn3d = resolveHueDisplayPolicy({
			activeBasemap: "wemap",
			style: "3d",
			purpose: "explore",
			zoom: 15.2,
			userVisible: allVisible,
			wardOpacity: 0.6,
			wardOpacityManual: true,
			extraLabelsEnabled: true,
			hasSelectedFeature: false,
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
		});
		applyHueDisplayPolicy(mock.map, legacyOn3d, { basemapMode: "3d" });
		expect(mock.layoutOf("hue-wards-extrusion", "visibility")).toBe("visible");
	});

	test("wemapLayers respects initialDisplayPolicy to prevent first-frame fill flash", () => {
		const initialPolicy = resolveHueDisplayPolicy({
			activeBasemap: "wemap",
			style: "light",
			purpose: "explore",
			zoom: 13.5,
			userVisible: { ...allVisible, population: false },
			wardOpacity: 0.82,
			wardOpacityManual: false,
			extraLabelsEnabled: true,
			hasSelectedFeature: false,
			hasActiveIndustryFilter: false,
			hasActiveSearchQuery: false,
		});
		const layers = wemapLayers({ initialDisplayPolicy: initialPolicy });
		const wardFill = layers.find((l) => l.id === "hue-wards-fill") as
			| { layout?: Record<string, unknown>; paint?: Record<string, unknown> }
			| undefined;
		const selFill = layers.find((l) => l.id === "hue-selected-fill") as
			| { layout?: Record<string, unknown>; paint?: Record<string, unknown> }
			| undefined;
		expect(wardFill?.layout?.visibility).toBe("none");
		expect(wardFill?.paint?.["fill-opacity"]).toBe(0);
		expect(selFill?.layout?.visibility).toBe("none");
		expect(selFill?.paint?.["fill-opacity"]).toBe(0);
	});
});

describe("co-located establishments & camera focus padding (§3.1, §3.2)", () => {
	test("collectColocatedFeatures deduplicates identical (dataset, id) and preserves distinct co-located establishments", () => {
		expect(HUE_CLICK_TOLERANCE_PX).toBe(6);

		const result = collectColocatedFeatures([
			// Duplicate renders of the same POI across pin & name layers
			{
				layer: { id: "hue-pois-pin" },
				properties: { id: "node/101", name: "Cà phê Muối", kind: "cafe" },
			},
			{
				layer: { id: "hue-pois-name" },
				properties: { id: "node/101", name: "Cà phê Muối", kind: "cafe" },
			},
			// Distinct co-located POI at same pixel tolerance
			{
				layer: { id: "hue-pois-pin" },
				properties: {
					id: "node/102",
					name: "Nhà hàng Huế Xưa",
					kind: "restaurant",
				},
			},
			// Distinct co-located company sharing coordinates (even with same numeric id in different dataset)
			{
				layer: { id: "hue-companies-pin" },
				properties: {
					id: "node/101",
					name: "Công ty TNHH Sông Hương",
					kind: "office",
				},
			},
			// Clusters and non-establishment layers must be ignored
			{
				layer: { id: "hue-pois-cluster-circle" },
				properties: { cluster: true, point_count: 5, id: "cluster-1" },
			},
			{
				layer: { id: "hue-wards-hit" },
				properties: { id: "ward-phu-xuan", name: "Phú Xuân" },
			},
		]);

		expect(result).toHaveLength(3);
		expect(result.map((r) => `${r.dataset}:${r.id}`)).toEqual([
			"pois:node/101",
			"pois:node/102",
			"companies:node/101",
		]);
		expect(result[0]?.name).toBe("Cà phê Muối");
		expect(result[2]?.name).toBe("Công ty TNHH Sông Hương");
	});

	test("computeFocusPadding accounts for 360px desktop panel and top toolbar without mutating coordinates", () => {
		const desktopOpen = computeFocusPadding(1440, true, 72);
		expect(desktopOpen.left).toBe(HUE_DESKTOP_PANEL_WIDTH_PX + 40);
		expect(desktopOpen.top).toBe(88);
		expect(desktopOpen.right).toBe(40);
		expect(desktopOpen.bottom).toBe(40);

		const desktopClosed = computeFocusPadding(1440, false, 72);
		expect(desktopClosed.left).toBe(40);
		expect(desktopClosed.top).toBe(88);

		const mobileOpen = computeFocusPadding(390, true, 64);
		expect(mobileOpen.left).toBe(24);
		expect(mobileOpen.top).toBe(80);
	});
});
