import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { workspaceCopy } from "../../src/features/hue/hue-workspace-copy";
import { buildLayerOverview } from "../../src/features/hue/layer-overview";
import type { Data, Layer } from "../../src/features/hue/model";
import {
	filterPoints,
	initialPoints,
	namedMapPoints,
} from "../../src/features/hue/points";
import {
	wemapCompanyClusterZoom,
	wemapCompanyPinZoom,
	wemapLabelZoom,
	wemapPinZoom,
} from "../../src/features/hue/wemap-map";
import type { LoadMap } from "../../src/features/hue/workspace-data";

const hueDir = join(import.meta.dir, "../../public/hue");
const readGeo = (file: string) =>
	JSON.parse(
		readFileSync(join(hueDir, file), "utf8"),
	) as GeoJSON.FeatureCollection;

const city = readGeo("city.geojson");
const wards = readGeo("wards.geojson");
const roads = readGeo("roads.geojson");
const pois = readGeo("pois.geojson");
const companies = readGeo("companies.geojson");

const realRaw: Data = { city, wards, roads, pois, companies };
const realLoads: LoadMap = {
	city: { status: "ready", value: city },
	wards: { status: "ready", value: wards },
	roads: { status: "ready", value: roads },
	pois: { status: "ready", value: pois },
	companies: { status: "ready", value: companies },
};

const allVisible: Record<Layer, boolean> = {
	city: true,
	wards: true,
	roads: true,
	pois: true,
	population: true,
	companies: true,
};

describe("F01 layer overview on real public/hue/*.geojson", () => {
	test("computes dynamic citywide counts and reconciliation accurately", () => {
		const overview = buildLayerOverview({
			raw: realRaw,
			loads: realLoads,
			effectiveVisible: allVisible,
			zoom: 14,
		});

		expect(overview.items.map((item) => item.layer)).toEqual([
			"city",
			"wards",
			"roads",
			"pois",
			"population",
			"companies",
		]);
		expect(overview.byLayer.city.totalCount).toBe(1);
		expect(overview.byLayer.wards.totalCount).toBe(40);
		expect(overview.byLayer.roads.totalCount).toBe(30444);
		expect(overview.byLayer.pois.totalCount).toBe(2935);
		expect(overview.byLayer.pois.namedCount).toBe(1754);
		expect(overview.byLayer.population.totalCount).toBe(40);
		expect(overview.byLayer.companies.totalCount).toBe(951);

		expect(overview.reconciliation).toEqual({
			cafeNamed: 235,
			cafeTotal: 318,
			cafeUnnamed: 83,
			poiNamed: 1754,
			poiTotal: 2935,
			companiesTotal: 951,
			companiesSample: 772,
			companiesVerified: 38,
			companiesReference: 734,
			companiesReview: 179,
			populationPopulatedWards: 40,
			populationTotalWards: 40,
		});
		expect(overview.reconciliation.companiesTotal).not.toBeNull();
		expect(overview.reconciliation.companiesSample).not.toBeNull();
		expect(
			(overview.reconciliation.companiesSample ?? 0) +
				(overview.reconciliation.companiesReview ?? 0),
		).toBe(overview.reconciliation.companiesTotal ?? -1);
		expect(
			(overview.reconciliation.companiesVerified ?? 0) +
				(overview.reconciliation.companiesReference ?? 0),
		).toBe(overview.reconciliation.companiesSample ?? -1);
	});

	test("separates filtered drawn counts from citywide raw totals", () => {
		const defaultFiltered = filterPoints(realRaw, initialPoints);
		const defaultDrawn = namedMapPoints(defaultFiltered);
		const overview = buildLayerOverview({
			raw: realRaw,
			filtered: defaultFiltered,
			drawn: defaultDrawn,
			loads: realLoads,
			effectiveVisible: allVisible,
			zoom: 14,
		});

		expect(overview.byLayer.pois.totalCount).toBe(2935);
		expect(overview.byLayer.pois.visibleCount).toBe(1754);
		expect(overview.byLayer.companies.totalCount).toBe(951);
		expect(overview.byLayer.companies.visibleCount).toBe(772);

		const verifiedOnly = filterPoints(realRaw, {
			...initialPoints,
			evidenceTiers: ["verified-business"],
		});
		const verifiedOverview = buildLayerOverview({
			raw: realRaw,
			filtered: verifiedOnly,
			loads: realLoads,
			effectiveVisible: allVisible,
			zoom: 14,
		});
		expect(verifiedOverview.byLayer.companies.totalCount).toBe(951);
		expect(verifiedOverview.byLayer.companies.visibleCount).toBe(38);
	});

	test("distinguishes loading, failed, missing, and true zero (absent ≠ 0)", () => {
		const overview = buildLayerOverview({
			raw: {
				city: { type: "FeatureCollection", features: [] },
			},
			loads: {
				city: {
					status: "ready",
					value: { type: "FeatureCollection", features: [] },
				},
				wards: { status: "loading" },
				roads: { status: "failed", message: "HTTP 503" },
				pois: { status: "failed", message: "ERR_NETWORK" },
			},
			effectiveVisible: allVisible,
			zoom: 14,
		});

		// True loaded empty collection is 0
		expect(overview.byLayer.city.state).toBe("active");
		expect(overview.byLayer.city.totalCount).toBe(0);
		expect(overview.byLayer.city.visibleCount).toBe(0);

		// Loading -> null (never 0)
		expect(overview.byLayer.wards.state).toBe("loading");
		expect(overview.byLayer.wards.totalCount).toBeNull();
		expect(overview.byLayer.wards.visibleCount).toBeNull();
		expect(overview.byLayer.population.state).toBe("loading");
		expect(overview.byLayer.population.totalCount).toBeNull();

		// Failed -> null (never 0)
		expect(overview.byLayer.roads.state).toBe("failed");
		expect(overview.byLayer.roads.totalCount).toBeNull();
		expect(overview.byLayer.pois.state).toBe("failed");
		expect(overview.byLayer.pois.totalCount).toBeNull();
		expect(overview.byLayer.pois.namedCount).toBeNull();

		// Missing -> null (never 0)
		expect(overview.byLayer.companies.state).toBe("missing");
		expect(overview.byLayer.companies.totalCount).toBeNull();
		expect(overview.byLayer.companies.visibleCount).toBeNull();

		expect(overview.reconciliation).toEqual({
			cafeNamed: null,
			cafeTotal: null,
			cafeUnnamed: null,
			poiNamed: null,
			poiTotal: null,
			companiesTotal: null,
			companiesSample: null,
			companiesVerified: null,
			companiesReference: null,
			companiesReview: null,
			populationPopulatedWards: null,
			populationTotalWards: null,
		});
	});

	test("resolves zoom-gated states accurately at z11, z12.5, z13.5, and z15", () => {
		const at = (zoom: number, visible: Record<Layer, boolean> = allVisible) =>
			buildLayerOverview({
				raw: realRaw,
				loads: realLoads,
				effectiveVisible: visible,
				zoom,
			}).byLayer;

		const z11 = at(11);
		expect(z11.pois.minZoom).toBe(wemapPinZoom);
		expect(z11.pois.state).toBe("zoom-gated");
		expect(z11.pois.labelsVisible).toBe(false);
		expect(z11.companies.minZoom).toBe(wemapCompanyClusterZoom);
		expect(z11.companies.pinZoom).toBe(wemapCompanyPinZoom);
		expect(z11.companies.state).toBe("zoom-gated");
		expect(z11.roads.state).toBe("active");
		expect(z11.roads.labelZoom).toBe(wemapLabelZoom.streets);
		expect(z11.roads.labelsVisible).toBe(false);
		expect(z11.wards.labelsVisible).toBe(true);

		const z125 = at(12.5);
		expect(z125.pois.state).toBe("active");
		expect(z125.pois.labelsVisible).toBe(false);
		expect(z125.companies.state).toBe("zoom-gated");

		const z135 = at(13.5);
		expect(z135.pois.state).toBe("active");
		expect(z135.pois.labelsVisible).toBe(true);
		expect(z135.companies.state).toBe("active");
		expect(z135.companies.labelsVisible).toBe(false);
		expect(z135.roads.labelsVisible).toBe(false);

		const z15 = at(15);
		expect(z15.pois.state).toBe("active");
		expect(z15.companies.state).toBe("active");
		expect(z15.companies.labelsVisible).toBe(false);
		expect(z15.roads.labelsVisible).toBe(true);

		// Hidden takes precedence over zoom-gated
		const hiddenAt11 = at(11, { ...allVisible, pois: false, companies: false });
		expect(hiddenAt11.pois.state).toBe("hidden");
		expect(hiddenAt11.companies.state).toBe("hidden");
	});

	test("contains no hardcoded counts in helper or layerOverview copy templates", () => {
		const helperSource = readFileSync(
			join(import.meta.dir, "../../src/features/hue/layer-overview.ts"),
			"utf8",
		);
		expect(helperSource).not.toMatch(/\b(235|318|951|772|179|38)\b/);

		const copyJson = JSON.stringify({
			vi: workspaceCopy.vi.layerOverview,
			en: workspaceCopy.en.layerOverview,
		});
		expect(copyJson).not.toMatch(/\b(235|318|951|772|179|38)\b/);
	});

	test("keeps HueWorkspace layer panel DOM contracts intact", () => {
		const ws = readFileSync(
			join(import.meta.dir, "../../src/features/hue/HueWorkspace.tsx"),
			"utf8",
		);
		const layersStart = ws.indexOf('id="hue-layers-heading"');
		const layersEnd = ws.indexOf("</Fold>", layersStart);
		expect(layersStart).toBeGreaterThan(-1);
		expect(layersEnd).toBeGreaterThan(layersStart);
		const layersSection = ws.slice(layersStart, layersEnd);

		// Only roadsScope carries role="status" inside hue-layers-heading
		const roleStatusMatches = layersSection.match(/role="status"/g) ?? [];
		expect(roleStatusMatches).toHaveLength(1);
		expect(layersSection).toContain("copy.roadsScope");

		// Clean label wraps only checkbox, swatch, and layerLabels[layer]
		expect(layersSection).toContain("<span>{copy.layerLabels[layer]}</span>");
		expect(layersSection).toContain('className="hue-toggle-row"');
		expect(layersSection).toContain('className="hue-layer-explain"');
		expect(layersSection).toContain("Bật lại tất cả lớp");
	});
});
