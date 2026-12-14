import { describe, expect, test } from "bun:test";
import type { ProvinceDistrictProfile } from "../../src/features/map/province-districts";
import {
	buildWardChoroplethGeoJson,
	formatWardMetric,
	wardRampColor,
} from "../../src/features/map/ward-choropleth";

const sampleDistricts: ProvinceDistrictProfile[] = [
	{
		id: "w-1",
		code: "00001",
		provinceCode: "01",
		provinceName: "Hà Nội",
		unitType: "urban_district",
		scope: "current",
		name: { vi: "Phường Hoàn Kiếm", en: "Hoan Kiem Ward" },
		latitude: 21.028,
		longitude: 105.852,
		economicRole: null,
		demographics: {
			population: 150000,
			density: 28000,
			purchasingPower: { vi: "Rất cao — trung tâm", en: "Very high — CBD" },
			urbanization: 100,
			dataQuality: "supported",
			sourceNote: { vi: "Demo", en: "Demo" },
		},
		realEstateAndUtilities: { rent: null, connections: null },
		recommendedSectors: [],
		linkedMicroLocationIds: [],
	},
	{
		id: "w-2",
		code: "00002",
		provinceCode: "01",
		provinceName: "Hà Nội",
		unitType: "rural_district",
		scope: "current",
		name: { vi: "Xã Ba Vì", en: "Ba Vi Commune" },
		latitude: 21.08,
		longitude: 105.38,
		economicRole: null,
		demographics: {
			population: 35000,
			density: 720,
			purchasingPower: { vi: "Đang phát triển", en: "Emerging" },
			urbanization: 22,
			dataQuality: "advisory",
			sourceNote: { vi: "Demo", en: "Demo" },
		},
		realEstateAndUtilities: { rent: null, connections: null },
		recommendedSectors: [],
		linkedMicroLocationIds: [],
	},
];

describe("ward choropleth GeoJSON builder", () => {
	test("builds normalized scores and falls back to points when polygons are absent", () => {
		const result = buildWardChoroplethGeoJson(sampleDistricts, "density");
		expect(result.min).toBe(720);
		expect(result.max).toBe(28000);
		expect(result.polygons.features).toHaveLength(0);
		expect(result.points.features).toHaveLength(2);
		expect(result.points.features[0]?.properties.score).toBe(100);
		expect(result.points.features[1]?.properties.score).toBe(0);
		expect(result.points.features[0]?.properties.color).toBe(
			wardRampColor(100, "density"),
		);
	});

	test("uses real commune polygon boundaries when provided", () => {
		const polygon = {
			type: "Polygon" as const,
			coordinates: [
				[
					[105.84, 21.02],
					[105.86, 21.02],
					[105.86, 21.04],
					[105.84, 21.04],
					[105.84, 21.02],
				],
			],
		};
		const result = buildWardChoroplethGeoJson(
			sampleDistricts,
			"purchasingPower",
			{
				"w-1": polygon,
			},
		);
		expect(result.polygons.features).toHaveLength(1);
		expect(result.points.features).toHaveLength(1);
		expect(result.polygons.features[0]?.properties.score).toBe(100);
	});

	test("keeps missing observations empty regardless of coordinates, type and order", () => {
		const sparseDistricts: ProvinceDistrictProfile[] = [
			sampleDistricts[0],
			{
				...sampleDistricts[1],
				id: "w-sparse-urban",
				unitType: "urban_district",
				latitude: 21.029,
				longitude: 105.853,
				demographics: {
					...sampleDistricts[1].demographics,
					density: null,
					urbanization: null,
					purchasingPower: null,
				},
			},
			{
				...sampleDistricts[1],
				id: "w-sparse-rural",
				unitType: "rural_district",
				latitude: 21.08,
				longitude: 105.38,
				demographics: {
					...sampleDistricts[1].demographics,
					density: null,
					urbanization: null,
					purchasingPower: null,
				},
			},
		];

		for (const metric of [
			"density",
			"urbanization",
			"purchasingPower",
		] as const) {
			const res = buildWardChoroplethGeoJson(sparseDistricts, metric);
			expect(res.points.features[0].properties.rawValue).toBe(
				metric === "density" ? 28000 : metric === "urbanization" ? 100 : 92,
			);
			for (const feature of res.points.features.slice(1)) {
				expect(feature.properties.rawValue).toBeNull();
				expect(feature.properties.color).toBe("#cbd5e1");
				expect(feature.properties.displayValue).toBe("—");
			}
		}
	});
});

test("ward hover and popup localize the same metric without converting missing values to zero", () => {
	const density = { metric: "density", rawValue: 19924 } as const;
	expect(formatWardMetric(density, true)).toBe("19.924 /km²");
	expect(formatWardMetric(density, false)).toBe("19,924 /km²");
	expect(
		formatWardMetric({ ...density, rawValue: null }, false),
	).toBeUndefined();
	expect(formatWardMetric({ metric: "urbanization", rawValue: 0 }, true)).toBe(
		"0%",
	);
	expect(
		formatWardMetric({ metric: "urbanization", rawValue: 52.3 }, true),
	).toBe("52,3%");
	const power = buildWardChoroplethGeoJson(sampleDistricts, "purchasingPower")
		.points.features[1].properties;
	expect(formatWardMetric(power, false)).toBe("Emerging");
	expect(formatWardMetric(power, true)).toBe("Đang phát triển");
});
