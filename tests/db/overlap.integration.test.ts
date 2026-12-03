import { describe, expect, test } from "bun:test";
import { databasePool } from "../../src/db/pool";
import { resolveProvinceLocations } from "../../src/features/geography/database-repository";
import type { IsochroneResult } from "../../src/features/isochrone/model";
import { computeOverlapExact } from "../../src/features/overlap/repository";
import type { ReferencePoint } from "../../src/features/projects/types";

const run = process.env.RUN_DB_TESTS === "1";

function square(lng: number, lat: number, d: number): [number, number][] {
	return [
		[lng, lat],
		[lng + d, lat],
		[lng + d, lat + d],
		[lng, lat + d],
		[lng, lat],
	];
}

function iso(ring: [number, number][]): IsochroneResult {
	return {
		origin: { lat: ring[0][1], lng: ring[0][0] },
		mode: "network",
		provider: "test",
		bands: [{ minutes: 10, polygon: ring }],
	};
}

const point = (id: string): ReferencePoint => ({
	id,
	projectId: "00000000-0000-4000-8000-000000000000",
	kind: "competitor",
	name: id,
	lat: 10.8,
	lng: 106.7,
});

describe.skipIf(!run)("PostGIS overlap", () => {
	test("keeps unique province matches and leaves administrative overlaps unresolved", async () => {
		await databasePool().begin(
			"isolation level repeatable read read only",
			async (tx) => {
				const [point] = await tx<{ lng: number; lat: number }[]>`
				select ST_X(point) as lng, ST_Y(point) as lat
				from (
					select ST_PointOnSurface(ST_CollectionExtract(ST_Intersection(a.geom, b.geom), 3)) as point
					from market_entry.geo_boundaries a
					join market_entry.geo_boundaries b on a.dataset_version_id = b.dataset_version_id
						and a.geo_id < b.geo_id and a.geom && b.geom and ST_Relate(a.geom, b.geom, '2********')
					join market_entry.geo_units ga on ga.geo_id = a.geo_id
					join market_entry.geo_units gb on gb.geo_id = b.geo_id
					where least(ga.admin_code, gb.admin_code) = '80'
						and greatest(ga.admin_code, gb.admin_code) = '82'
				) as overlap limit 1`;
				expect(point).toBeDefined();
				expect(
					await resolveProvinceLocations(
						tx,
						tx`select 1 as point_id, ${point.lng}::float8 as lng, ${point.lat}::float8 as lat`,
					),
				).toEqual([]);
				const hanoi = await resolveProvinceLocations(
					tx,
					tx`select 2 as point_id, 105.8542::float8 as lng, 21.0285::float8 as lat`,
				);
				expect(hanoi.map(({ admin_code }) => admin_code)).toEqual(["01"]);
				expect(hanoi[0]?.geo_id).toBeString();
			},
		);
	});

	test("identical, half-offset and disjoint squares", async () => {
		const base = square(106.7, 10.8, 0.05);
		const { rows, method } = await computeOverlapExact(iso(base), [
			{ point: point("same"), iso: iso(base) },
			{ point: point("half"), iso: iso(square(106.725, 10.8, 0.05)) },
			{ point: point("far"), iso: iso(square(107.5, 11.5, 0.05)) },
		]);
		expect(method).toBe("postgis");
		const share = (id: string) =>
			rows.find((r) => r.pointId === id)?.overlapShare;
		expect(share("same")).toBeCloseTo(1, 3);
		expect(share("half")).toBeCloseTo(0.5, 2);
		expect(share("far")).toBe(0);
		expect(rows[0].pointId).toBe("same");
	});
});
