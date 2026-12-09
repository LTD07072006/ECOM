import { describe, expect, test } from "bun:test";
import type { ProvinceDistrictProfile } from "../../src/features/map/province-districts";
import {
	buildWardChoroplethGeoJson,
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
});
