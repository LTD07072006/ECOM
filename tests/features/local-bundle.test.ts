import { describe, expect, test } from "bun:test";
import {
	isLocalDemoCatalogEnabled,
	loadLocalBundleCatalog,
	loadLocalBundleMapLayers,
	loadLocalBundleProvinceMap,
	loadLocalBundlePublishedSurveys,
} from "../../src/features/geography/local-bundle";

describe("local geography bundle", () => {
	test("enables the demo catalog only in development with the explicit flag", () => {
		expect(
			isLocalDemoCatalogEnabled({
				ECOM_LOCAL_DEMO_CATALOG: "1",
				NODE_ENV: "test",
			}),
		).toBe(false);
		expect(
			isLocalDemoCatalogEnabled({
				ECOM_LOCAL_DEMO_CATALOG: "1",
				NODE_ENV: "production",
			}),
		).toBe(false);
		expect(
			isLocalDemoCatalogEnabled({
				ECOM_LOCAL_DEMO_CATALOG: "1",
				NODE_ENV: "development",
			}),
		).toBe(true);
		expect(
			isLocalDemoCatalogEnabled({
				ECOM_LOCAL_DEMO_CATALOG: "0",
				NODE_ENV: "development",
			}),
		).toBe(false);
	});

	test("loads provincial observations and commune geography", () => {
		const provinces = loadLocalBundleCatalog(undefined, true, "province");
		expect(provinces.geographies).toHaveLength(34);
		expect(provinces.observations).toHaveLength(34 * 11);

		const indicators = new Set(
			provinces.observations.map((observation) => observation.indicator),
		);
		expect(indicators.has("POP_DENSITY")).toBe(true);
		expect(indicators.has("RETAIL_PER_CAPITA")).toBe(true);
		expect(indicators.has("URBANIZATION_RATE")).toBe(true);

		const communes = loadLocalBundleCatalog(undefined, false, "commune");
		expect(communes.geographies.length).toBeGreaterThan(3000);
		expect(communes.observations).toHaveLength(0);
	});

	test("loads all provincial polygon features and dataset metadata", () => {
		const map = loadLocalBundleProvinceMap();

		expect(map.type).toBe("FeatureCollection");
		expect(map.features).toHaveLength(34);
		expect(
			map.features.every(
				(feature) =>
					feature.geometry.type === "Polygon" ||
					feature.geometry.type === "MultiPolygon",
			),
		).toBe(true);
		expect(map.dataset).toBeTruthy();
	});

	test("loads statistical map layers and airport infrastructure", () => {
		const layers = loadLocalBundleMapLayers();

		expect(layers.indicators).toHaveLength(11);
		expect(layers.infrastructure?.points.features.length).toBeGreaterThan(0);
		expect(
			layers.infrastructure?.points.features.every(
				(feature) => feature.geometry.type === "Point",
			),
		).toBe(true);
	});

	test("loads three unpublished demo surveys", () => {
		const surveys = loadLocalBundlePublishedSurveys();

		expect(surveys).toHaveLength(3);
		expect(surveys.every((survey) => survey.isDemo === true)).toBe(true);
		expect(surveys.every((survey) => survey.verifiedAt === null)).toBe(true);
	});
});
