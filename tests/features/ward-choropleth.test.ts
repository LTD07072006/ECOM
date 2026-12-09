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

	test("uses provinceBaseline for null ward demographics while keeping explicit ward values unchanged", () => {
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

		const res = buildWardChoroplethGeoJson(
			sparseDistricts,
			"density",
			undefined,
			{
				density: 2500,
				urbanization: 55,
				centerLat: 21.028,
				centerLng: 105.852,
			},
		);
		const urbanEst = res.points.features.find(
			(f) => f.properties.id === "w-sparse-urban",
		);
		const ruralEst = res.points.features.find(
			(f) => f.properties.id === "w-sparse-rural",
		);
		expect(res.points.features[0]?.properties.rawValue).toBe(28000);
		expect(urbanEst?.properties.rawValue).toBeGreaterThan(
			ruralEst?.properties.rawValue ?? 0,
		);
		expect(ruralEst?.properties.color).not.toBe("#cbd5e1");
		expect(urbanEst?.properties.displayValue).toContain("ước tính");
	});
});
