import { describe, expect, test } from "bun:test";
import { databasePool } from "../../src/db/pool";
import {
	listFloodSources,
	screenFloodForParcel,
	screenFloodForPoint,
	screenFloodForRoute,
} from "../../src/features/flood/repository";
import { floodVerdict } from "../../src/features/flood/summary";

const run = process.env.RUN_DB_TESTS === "1";

describe.skipIf(!run)("seeded flood screening", () => {
	test("screens seeded zones, uncovered areas, parcels, and routes", async () => {
		const sql = databasePool();
		const [parcel] = await sql<{ parcel_id: string }[]>`
			SELECT p.parcel_id
			FROM market_entry.industrial_parcels p
			JOIN market_entry.industrial_parks k ON k.park_id = p.park_id
			WHERE k.code = 'PILOT_A'
			ORDER BY p.code
			LIMIT 1
		`;
		if (!parcel) throw new Error("No seeded PILOT_A parcel found.");

		const inZone = await screenFloodForPoint({ lat: 11.04, lng: 106.63 });
		expect(inZone.covered).toBe(true);
		expect(inZone.maxDepthClass).not.toBe("none");
		expect(inZone.source?.isDemo).toBe(true);
		expect(floodVerdict(inZone).level).toBe("demo");

		const inCoverageOnly = await screenFloodForPoint({
			lat: 11.075,
			lng: 106.73,
		});
		expect(inCoverageOnly.covered).toBe(true);
		expect(inCoverageOnly.maxDepthClass).toBe("none");

		const outside = await screenFloodForPoint({ lat: 21.03, lng: 105.85 });
		expect(outside.covered).toBe(false);
		expect(outside.source).toBeNull();

		const parcelScreening = await screenFloodForParcel(parcel.parcel_id);
		expect(parcelScreening.target).toBe("parcel");
		expect(parcelScreening.covered).toBe(true);

		const route = await screenFloodForRoute([
			[106.55, 11.075],
			[106.65, 11.075],
		]);
		expect(route.coveredShare).toBeGreaterThan(0);
		expect(route.coveredShare).toBeLessThan(1);

		expect((await listFloodSources()).length).toBeGreaterThanOrEqual(1);
	});
});
