import { describe, expect, test } from "bun:test";
import {
	getParcel,
	listParcelEventsSince,
	searchParcels,
} from "../../src/features/parcels/repository";

const run = process.env.RUN_DB_TESTS === "1";

describe.skipIf(!run)("seeded industrial parcel repository", () => {
	test("searches the 12 seeded demo parcels and applies each filter", async () => {
		const all = await searchParcels({});
		expect(all).toHaveLength(12);
		expect(all.every((parcel) => parcel.isDemo)).toBe(true);
		expect(all.every((parcel) => parcel.boundary.type === "MultiPolygon")).toBe(
			true,
		);

		expect(
			(await searchParcels({ kinds: ["factory"] })).map((p) => p.kind),
		).toHaveLength(4);
		expect(
			(await searchParcels({ provinceCodes: ["79"] })).every(
				(parcel) => parcel.provinceCode === "79",
			),
		).toBe(true);
		expect(
			(await searchParcels({ leaseStatuses: ["available"] })).every(
				(parcel) => parcel.leaseStatus === "available",
			),
		).toBe(true);
		expect(
			(await searchParcels({ minAreaM2: 50_000 })).every(
				(parcel) => parcel.areaM2 >= 50_000,
			),
		).toBe(true);
	});

	test("gets a parcel round-trip and returns null for an unknown UUID", async () => {
		const [expected] = await searchParcels({}, 1);
		expect(expected).toBeDefined();
		if (!expected) return;
		expect(await getParcel(expected.id)).toEqual(expected);
		expect(await getParcel("00000000-0000-4000-8000-000000000000")).toBeNull();
	});

	test("lists seeded parcel events from the beginning", async () => {
		const events = await listParcelEventsSince(null);
		expect(events.length).toBeGreaterThan(0);
	});
});
