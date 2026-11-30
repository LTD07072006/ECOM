import { expect, test } from "bun:test";
import {
	parcelsToFeatureCollection,
	rowToParcel,
} from "../../src/features/parcels/repository";

const boundary = {
	type: "MultiPolygon" as const,
	coordinates: [
		[
			[
				[105, 20],
				[105.01, 20],
				[105.01, 20.01],
				[105, 20],
			],
		],
	],
};

const row = {
	parcel_id: "11111111-1111-4111-8111-111111111111",
	park_id: "22222222-2222-4222-8222-222222222222",
	park_name: "Demo Park",
	province_code: "HP",
	code: "A-01",
	kind: "land" as const,
	area_m2: "12000.50",
	lease_status: "available" as const,
	expected_handover: new Date("2027-06-15T00:00:00.000Z"),
	confirmed_at: "2026-11-01",
	is_demo: true,
	boundary,
	centroid_lat: "20.005",
	centroid_lng: "105.005",
};

test("rowToParcel converts database values and dates", () => {
	const parcel = rowToParcel(row);
	expect(parcel).toEqual({
		id: row.parcel_id,
		parkId: row.park_id,
		parkName: "Demo Park",
		provinceCode: "HP",
		code: "A-01",
		kind: "land",
		areaM2: 12000.5,
		leaseStatus: "available",
		expectedHandover: "2027-06-15",
		confirmedAt: "2026-11-01",
		isDemo: true,
		centroid: { lat: 20.005, lng: 105.005 },
		boundary,
	});
});

test("parcelsToFeatureCollection puts boundary in geometry and excludes it from properties", () => {
	const parcel = rowToParcel(row);
	const collection = parcelsToFeatureCollection([parcel]);
	expect(collection.type).toBe("FeatureCollection");
	expect(collection.features).toHaveLength(1);
	expect(collection.features[0]?.type).toBe("Feature");
	expect(collection.features[0]?.geometry).toEqual(boundary);
	const { boundary: _boundary, ...properties } = parcel;
	expect(collection.features[0]?.properties).toEqual(properties);
	expect("boundary" in (collection.features[0]?.properties ?? {})).toBe(false);
});
