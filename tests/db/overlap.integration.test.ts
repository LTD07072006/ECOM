import { describe, expect, test } from "bun:test";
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
