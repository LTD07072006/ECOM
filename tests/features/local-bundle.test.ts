import { describe, expect, test } from "bun:test";
import {
	isLocalDemoCatalogEnabled,
	loadLocalBundleCatalog,
	loadLocalBundleMapLayers,
	loadLocalBundleProvinceMap,
	loadLocalBundlePublishedSurveys,
	loadLocalBundleSummary,
	searchLocalBundleGeographies,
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

	test("finds Đà Nẵng with the same unaccented query as the published catalog", () => {
		const result = searchLocalBundleGeographies({
			query: "da nang",
			level: "province",
		});
		expect(result.geographies.map((item) => item.code)).toEqual(["48"]);
	});

	test("numeric filters respect the selected year, quality and geography", () => {
		const query = { query: "ha noi", indicator: "POP_AVG" };
		const current = searchLocalBundleGeographies({ ...query, period: "2025" });
		expect(current.numericFilter?.matchedCount).toBe(1);
		const previous = searchLocalBundleGeographies({
			...query,
			period: "2024",
			min: 8800000,
		});
		expect(previous.numericFilter).toMatchObject({
			periodDataStatus: "usable",
			matchedCount: 0,
			excludedOutOfRangeCount: 1,
		});
		const missing = searchLocalBundleGeographies({ ...query, period: "2099" });
		expect(missing.geographies).toHaveLength(0);
		expect(missing.numericFilter?.periodDataStatus).toBe("no_usable_data");
		expect(
			searchLocalBundleGeographies({ ...query, quality: "verified" })
				.geographies,
		).toHaveLength(0);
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
		expect(communes.geographies.length).toBe(3321);
		expect(loadLocalBundleSummary().coverage.communes).toBe(
			communes.geographies.length,
		);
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
