import { describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import demo from "../../data/pilot/industrial-parcels.demo.json";
import { databasePool } from "../../src/db/pool";
import {
	getParcel,
	listParcelEventsSince,
	searchParcels,
	type PilotParkInput,
	upsertPilotParks,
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

	test("demo reseeds preserve a verified park and parcel with a matching code", async () => {
		const sql = databasePool();
		const code = `SEED-GUARD-${randomUUID()}`;
		const park = {
			...demo.parks[0],
			code,
			parcels: demo.parks[0].parcels.slice(0, 1),
		} as PilotParkInput;
		try {
			await upsertPilotParks({ parks: [park] });
			await sql`
				update market_entry.industrial_parks set is_demo = false, name = 'QA registered park',
					provenance = '{"approvalRef":"QA"}'::jsonb where code = ${code}`;
			await sql`
				update market_entry.industrial_parcels p set is_demo = false, lease_status = 'leased'
				from market_entry.industrial_parks k where k.code = ${code} and k.park_id = p.park_id`;
			expect(await upsertPilotParks({ parks: [park] })).toEqual({
				parks: 0,
				parcels: 0,
			});
			const [stored] = await sql`
				select k.name, p.lease_status, p.is_demo from market_entry.industrial_parks k
				join market_entry.industrial_parcels p using (park_id) where k.code = ${code}`;
			expect(stored).toEqual({
				name: "QA registered park",
				lease_status: "leased",
				is_demo: false,
			});
		} finally {
			await sql`delete from market_entry.industrial_parks where code = ${code}`;
		}
	});
});
