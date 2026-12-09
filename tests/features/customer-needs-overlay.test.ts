import { describe, expect, test } from "bun:test";
import { SEED_CUSTOMER_RECORDS } from "../../src/features/customer-research/data";
import type { Geography } from "../../src/features/geography/types";
import { buildCustomerNeedsOverlayGeoJson } from "../../src/features/map/customer-needs-overlay";

const provinces: Geography[] = [
	{
		id: "geo-hn",
		code: "01",
		name: "Ha Noi",
		displayName: "Hà Nội",
		normalizedName: "ha noi",
		level: "province",
		parentId: null,
		parentName: null,
		geographyVersion: "VN_2025",
		longitude: 105.85,
		latitude: 21.03,
		geometryStatus: "boundary_available",
	},
	{
		id: "geo-hcm",
		code: "79",
		name: "Ho Chi Minh City",
		displayName: "TP. Hồ Chí Minh",
		normalizedName: "ho chi minh",
		level: "province",
		parentId: null,
		parentName: null,
		geographyVersion: "VN_2025",
		longitude: 106.66,
		latitude: 10.78,
		geometryStatus: "boundary_available",
	},
];

describe("customer-needs map overlay", () => {
	test("aggregates sample-weighted unmet needs rate and ward coverage per province", () => {
		const hnAndHcm = SEED_CUSTOMER_RECORDS.filter(
			(r) => r.provinceCode === "01" || r.provinceCode === "79",
		);
		const collection = buildCustomerNeedsOverlayGeoJson(hnAndHcm, provinces);
		expect(collection.type).toBe("FeatureCollection");
		expect(collection.features).toHaveLength(2);

		const hanoi = collection.features.find(
			(f) => f.properties.provinceCode === "01",
		);
		expect(hanoi).toBeDefined();
		expect(hanoi?.geometry.coordinates).toEqual([105.85, 21.03]);
		expect(hanoi?.properties.wardCount).toBeGreaterThanOrEqual(2);
		expect(hanoi?.properties.topChannel).not.toBeNull();
		expect(hanoi?.properties.avgUnmetNeedsRate).toBeGreaterThan(60);
	});

	test("skips provinces missing valid coordinates", () => {
		const collection = buildCustomerNeedsOverlayGeoJson(SEED_CUSTOMER_RECORDS, [
			{ ...provinces[0], longitude: null, latitude: null },
		]);
		expect(collection.features).toHaveLength(0);
	});
});
