import { describe, expect, test } from "bun:test";
import type { StatisticalLayer } from "../../src/features/map/layers";
import {
	buildCommuneOverlayGeoJson,
	computeMicroCategoryCounts,
	computeProvinceRankMap,
	formatCoordinatesHud,
} from "../../src/features/map/map-inspector";
import type { ProvinceMicroLocation } from "../../src/features/map/province-detail-locations";
import type { ProvinceDistrictProfile } from "../../src/features/map/province-districts";

function makeLayer(
	values: Record<string, number | null>,
	unavailableIds: string[] = [],
): StatisticalLayer {
	const valueDetails: StatisticalLayer["valueDetails"] = {};
	for (const id of unavailableIds) {
		valueDetails[id] = {
			quality: "unavailable",
			missingReason: "missing",
			method: null,
			limitations: null,
		};
	}
	return {
		id: "layer-1",
		indicator: "POP_AVG",
		label: "Population",
		definition: "Population",
		unit: "people",
		period: "2025",
		periodStart: "2025-01-01",
		periodEnd: "2025-12-31",
		scope: "province",
		geographyVersion: "VN_ADMIN_2025_07",
		method: "Census",
		limitations: "None",
		dataset: {
			code: "DS",
			version: "v1",
			owner: "NSO",
			dataAsOf: "2025-12-31",
			reviewedAt: "2025-12-31",
			reviewDueAt: "2027-12-31",
			publicationStatus: "published",
			freshness: "current",
			source: {
				id: "s1",
				publisher: "NSO",
				title: "Yearbook",
				url: null,
				citation: "NSO",
				license: "Public",
				access: "public",
				status: "published",
				updatedAt: "2025-12-31",
			},
		},
		values,
		valueDetails,
	};
}

describe("map inspector helpers", () => {
	test("computeProvinceRankMap ranks descending with competition ties and excludes null/unavailable", () => {
		const layer = makeLayer(
			{
				hcm: 14_000_000,
				hn: 8_800_000,
				hp: 8_800_000,
				dn: 3_000_000,
				empty: null,
				unavail: 99_000_000,
			},
			["unavail"],
		);
		const ranks = computeProvinceRankMap(layer);
		expect(ranks.hcm).toEqual({ rank: 1, total: 4, value: 14_000_000 });
		expect(ranks.hn).toEqual({ rank: 2, total: 4, value: 8_800_000 });
		expect(ranks.hp).toEqual({ rank: 2, total: 4, value: 8_800_000 });
		expect(ranks.dn).toEqual({ rank: 4, total: 4, value: 3_000_000 });
		expect(ranks.empty).toBeUndefined();
		expect(ranks.unavail).toBeUndefined();
		expect(computeProvinceRankMap(null)).toEqual({});
	});

	test("buildCommuneOverlayGeoJson splits polygons and centroid points cleanly", () => {
		const districts: ProvinceDistrictProfile[] = [
			{
				id: "w-1",
				code: "00001",
				provinceCode: "01",
				provinceName: "Hà Nội",
				unitType: "urban_district",
				scope: "current",
				name: { vi: "Phường Ba Đình", en: "Ba Dinh Ward" },
				latitude: 21.0338,
				longitude: 105.8142,
				economicRole: null,
				demographics: {
					population: 22000,
					density: 18500,
					urbanization: 100,
					purchasingPower: null,
					dataQuality: "supported",
					sourceNote: { vi: "Nguồn", en: "Source" },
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
				unitType: "urban_district",
				scope: "current",
				name: { vi: "Phường Hoàn Kiếm", en: "Hoan Kiem Ward" },
				latitude: 21.0285,
				longitude: 105.8542,
				economicRole: null,
				demographics: {
					population: 19000,
					density: 21000,
					urbanization: 100,
					purchasingPower: null,
					dataQuality: "supported",
					sourceNote: { vi: "Nguồn", en: "Source" },
				},
				realEstateAndUtilities: { rent: null, connections: null },
				recommendedSectors: [],
				linkedMicroLocationIds: [],
			},
		];

		const overlay = buildCommuneOverlayGeoJson(districts, {
			"w-1": {
				type: "Polygon",
				coordinates: [
					[
						[105.8, 21.02],
						[105.82, 21.02],
						[105.82, 21.04],
						[105.8, 21.04],
						[105.8, 21.02],
					],
				],
			},
		});

		expect(overlay.polygons.features).toHaveLength(1);
		expect(overlay.points.features).toHaveLength(1);
		expect(overlay.totalCount).toBe(2);
		expect(overlay.polygons.features[0]?.properties.density).toBe(18500);
		expect(overlay.points.features[0]?.properties.nameVi).toBe(
			"Phường Hoàn Kiếm",
		);
	});

	test("computeMicroCategoryCounts and formatCoordinatesHud format cleanly", () => {
		const sample = [
			{ category: "industrial_zone" },
			{ category: "industrial_zone" },
			{ category: "residential_zone" },
			{ category: "logistics_hub" },
		] as unknown as ProvinceMicroLocation[];

		expect(computeMicroCategoryCounts(sample)).toEqual({
			industrial_zone: 2,
			residential_zone: 1,
			logistics_hub: 1,
		});
		expect(formatCoordinatesHud(105.8542, 21.0285, 6.24)).toBe(
			"21.0285°N · 105.8542°E · Z6.2",
		);
	});
});
