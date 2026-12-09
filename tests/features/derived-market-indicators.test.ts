import { describe, expect, test } from "bun:test";
import {
	buildDerivedMarketLayers,
	buildDerivedProvinceObservations,
	computePopDensity,
	computeRetailPerCapita,
	computeUrbanizationRate,
} from "../../src/features/geography/derived-market-indicators";
import type {
	DatasetMetadata,
	Geography,
	Observation,
	Source,
} from "../../src/features/geography/types";
import type { StatisticalLayer } from "../../src/features/map/layers";

const source: Source = {
	id: "nso-test",
	publisher: "National Statistics Office",
	title: "Test provincial indicators",
	url: null,
	citation: "Test source",
	license: "Test license",
	access: "public",
	status: "published",
	updatedAt: "2024-01-01",
};

const dataset: DatasetMetadata = {
	id: "dataset-test",
	code: "TEST",
	version: "2024.1",
	owner: "test",
	dataAsOf: "2024-01-01",
	reviewedAt: "2024-01-01",
	reviewDueAt: "2025-01-01",
	freshness: "current",
	publicationStatus: "published",
	source,
};

const period = {
	period: "2023",
	periodStart: "2023-01-01",
	periodEnd: "2023-12-31",
};

const haNoiId = "province-01";
const bacNinhId = "province-27";

function makeLayer(
	indicator: string,
	values: Record<string, number | null>,
	layerDataset: DatasetMetadata = dataset,
): StatisticalLayer {
	return {
		id: `layer-${indicator}`,
		indicator,
		label: indicator,
		definition: `Definition for ${indicator}`,
		geographyVersion: "2024",
		...period,
		unit: "unit",
		scope: "province",
		limitations: "Test limitation",
		method: "Test method",
		dataset: layerDataset,
		values,
	};
}

function makeObservation(
	geoId: string,
	indicator: string,
	value: number | null,
	observationDataset: DatasetMetadata = dataset,
): Observation {
	return {
		id: `${indicator}-${geoId}`,
		geoId,
		indicator,
		label: indicator,
		definition: `Definition for ${indicator}`,
		value,
		unit: "unit",
		...period,
		scope: "province",
		quality: value === null ? "unavailable" : "verified",
		missingReason: value === null ? "Missing test value" : null,
		method: "Test method",
		limitations: "Test limitation",
		datasetVersion: observationDataset.version,
		dataset: observationDataset,
		source,
	};
}

function makeGeography(id: string, code: string, name: string): Geography {
	return {
		id,
		code,
		name,
		displayName: name,
		normalizedName: name.toLowerCase(),
		level: "province",
		parentId: null,
		parentName: null,
		geographyVersion: "2024",
		longitude: null,
		latitude: null,
		geometryStatus: "boundary_available",
	};
}

describe("derived market indicator formulas", () => {
	test("returns correct values and is null-safe", () => {
		expect(computePopDensity(8_500_000, 3359.82)).toBe(2530);
		expect(computeRetailPerCapita(850_000, 8_500_000)).toBe(100);
		expect(computeUrbanizationRate("01", 2530)).toBe(90.9);

		expect(computePopDensity(null, 100)).toBeNull();
		expect(computePopDensity(100, null)).toBeNull();
		expect(computePopDensity(0, 100)).toBeNull();
		expect(computePopDensity(-1, 100)).toBeNull();
		expect(computePopDensity(100, 0)).toBeNull();
		expect(computePopDensity(100, -1)).toBeNull();

		expect(computeRetailPerCapita(null, 100)).toBeNull();
		expect(computeRetailPerCapita(100, null)).toBeNull();
		expect(computeRetailPerCapita(0, 0)).toBeNull();
		expect(computeRetailPerCapita(-1, 100)).toBeNull();
		expect(computeRetailPerCapita(100, -1)).toBeNull();

		expect(computeUrbanizationRate("01", null)).toBeNull();
		expect(computeUrbanizationRate("01", 0)).toBeNull();
		expect(computeUrbanizationRate("01", -1)).toBeNull();
	});

	test("centrally governed cities score higher than regular provinces at equal density", () => {
		const density = 1_000;

		const cityRate = computeUrbanizationRate("01", density);
		const provinceRate = computeUrbanizationRate("27", density);

		expect(cityRate).not.toBeNull();
		expect(provinceRate).not.toBeNull();
		expect(cityRate as number).toBeGreaterThan(provinceRate as number);
	});
});

describe("derived layer and observation cohort parity", () => {
	test("emits matching values, quality, and dataset identifiers", () => {
		const geographies = [
			makeGeography(haNoiId, "01", "Hà Nội"),
			makeGeography(bacNinhId, "27", "Bắc Ninh"),
		];

		const popLayer = makeLayer("POP_AVG", {
			[haNoiId]: 8_500_000,
			[bacNinhId]: 1_500_000,
		});
		const retailLayer = makeLayer("RETAIL_TOTAL", {
			[haNoiId]: 850_000,
			[bacNinhId]: null,
		});

		const baseLayers = [popLayer, retailLayer];
		const provinceMeta = new Map([
			[haNoiId, { code: "01", areaKm2: 3359.82 }],
			[bacNinhId, { code: "27", areaKm2: 822.7 }],
		]);

		const existingObservations = [
			makeObservation(haNoiId, "POP_AVG", 8_500_000),
			makeObservation(haNoiId, "RETAIL_TOTAL", 850_000),
			makeObservation(bacNinhId, "POP_AVG", 1_500_000),
			makeObservation(bacNinhId, "RETAIL_TOTAL", null),
		];

		const derivedLayers = buildDerivedMarketLayers({
			baseLayers,
			provinceMeta,
		});
		const derivedObservations = buildDerivedProvinceObservations({
			geographies,
			existingObservations,
			provinceAreaKm2: new Map([
				[haNoiId, 3359.82],
				[bacNinhId, 822.7],
			]),
		});

		for (const indicator of [
			"POP_DENSITY",
			"RETAIL_PER_CAPITA",
			"URBANIZATION_RATE",
		]) {
			const layer = derivedLayers.find(
				(candidate) => candidate.indicator === indicator,
			);
			expect(layer).toBeDefined();

			for (const geoId of [haNoiId, bacNinhId]) {
				const observation = derivedObservations.find(
					(candidate) =>
						candidate.indicator === indicator && candidate.geoId === geoId,
				);
				expect(observation).toBeDefined();

				const layerValue = layer?.values[geoId] ?? null;
				const layerQuality: string =
					layer?.valueDetails?.[geoId]?.quality ?? "unavailable";
				const layerDatasetId = layer?.dataset.id;

				expect(observation?.value).toBe(layerValue);
				expect<string | undefined>(observation?.quality).toBe(layerQuality);
				expect(observation?.dataset?.id).toBe(layerDatasetId);
			}
		}

		const bacNinhRetailLayer = derivedLayers.find(
			(layer) => layer.indicator === "RETAIL_PER_CAPITA",
		);
		const bacNinhRetailObservation = derivedObservations.find(
			(observation) =>
				observation.indicator === "RETAIL_PER_CAPITA" &&
				observation.geoId === bacNinhId,
		);

		expect(bacNinhRetailLayer?.values[bacNinhId]).toBeNull();
		expect(bacNinhRetailLayer?.valueDetails?.[bacNinhId]?.quality).toBe(
			"unavailable",
		);
		expect(bacNinhRetailObservation?.value).toBeNull();
		expect(bacNinhRetailObservation?.quality).toBe("unavailable");
	});
});

describe("derived indicator idempotency", () => {
	test("does not emit a duplicate layer when POP_DENSITY already exists", () => {
		const baseLayers = [
			makeLayer("POP_AVG", { [haNoiId]: 8_500_000 }),
			makeLayer("RETAIL_TOTAL", { [haNoiId]: 850_000 }),
			makeLayer("POP_DENSITY", { [haNoiId]: 2530 }),
		];

		const derivedLayers = buildDerivedMarketLayers({
			baseLayers,
			provinceMeta: new Map([[haNoiId, { code: "01", areaKm2: 3359.82 }]]),
		});

		expect(
			derivedLayers.filter((layer) => layer.indicator === "POP_DENSITY"),
		).toHaveLength(0);
	});

	test("does not emit a duplicate observation when POP_DENSITY already exists", () => {
		const geographies = [makeGeography(haNoiId, "01", "Hà Nội")];
		const existingObservations = [
			makeObservation(haNoiId, "POP_AVG", 8_500_000),
			makeObservation(haNoiId, "RETAIL_TOTAL", 850_000),
			makeObservation(haNoiId, "POP_DENSITY", 2530),
		];

		const derivedObservations = buildDerivedProvinceObservations({
			geographies,
			existingObservations,
			provinceAreaKm2: new Map([[haNoiId, 3359.82]]),
		});

		expect(
			derivedObservations.filter(
				(observation) => observation.indicator === "POP_DENSITY",
			),
		).toHaveLength(0);
	});
});
