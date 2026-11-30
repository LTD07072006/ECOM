import { databasePool } from "../../db/pool";
import type { IsochroneResult } from "../isochrone/model";
import type { ReferencePoint } from "../projects/types";
import { computeOverlap, type OverlapRow } from "./model";

type OverlapInput = { point: ReferencePoint; iso: IsochroneResult };

function polygon(ring: [number, number][]) {
	return JSON.stringify({ type: "Polygon", coordinates: [ring] });
}

export function sortOverlapRows(rows: OverlapRow[]): OverlapRow[] {
	return rows.sort(
		(a, b) =>
			a.minutes - b.minutes ||
			b.overlapShare - a.overlapShare ||
			a.pointId.localeCompare(b.pointId),
	);
}

// Exact polygon intersection on PostGIS (geography areas, m²). Falls back to the
// in-memory grid estimate if the database is unavailable.
export async function computeOverlapExact(
	candidate: IsochroneResult,
	others: OverlapInput[],
): Promise<{ rows: OverlapRow[]; method: "postgis" | "grid" }> {
	if (others.length === 0) return { rows: [], method: "postgis" };
	const bands = candidate.bands.map((b) => ({
		minutes: b.minutes,
		geom: polygon(b.polygon),
	}));
	const otherBands = others.flatMap(({ point, iso }) =>
		iso.bands.map((b) => ({
			pointId: point.id,
			minutes: b.minutes,
			geom: polygon(b.polygon),
		})),
	);
	try {
		const sql = databasePool();
		const result = await sql<
			{
				point_id: string;
				minutes: number;
				overlap_m2: number;
				band_m2: number;
			}[]
		>`
			with c as (
				select (b->>'minutes')::int as minutes,
					ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(b->>'geom'), 4326)) as g
				from jsonb_array_elements(${sql.json(bands)}) b
			), o as (
				select x->>'pointId' as point_id, (x->>'minutes')::int as minutes,
					ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(x->>'geom'), 4326)) as g
				from jsonb_array_elements(${sql.json(otherBands)}) x
			)
			select o.point_id, c.minutes,
				ST_Area(ST_Intersection(c.g, o.g)::geography)::float8 as overlap_m2,
				ST_Area(c.g::geography)::float8 as band_m2
			from c join o on o.minutes = c.minutes
			where c.g && o.g
		`;
		const byId = new Map(others.map(({ point }) => [point.id, point]));
		const found = new Map(result.map((r) => [`${r.point_id}:${r.minutes}`, r]));
		const rows: OverlapRow[] = [];
		for (const { point, iso } of others) {
			for (const band of iso.bands) {
				if (!candidate.bands.some((b) => b.minutes === band.minutes)) continue;
				const r = found.get(`${point.id}:${band.minutes}`);
				const overlapKm2 = r ? r.overlap_m2 / 1e6 : 0;
				const share = r && r.band_m2 > 0 ? r.overlap_m2 / r.band_m2 : 0;
				const p = byId.get(point.id) ?? point;
				rows.push({
					pointId: p.id,
					name: p.name,
					kind: p.kind,
					minutes: band.minutes,
					overlapKm2: Math.round(overlapKm2 * 1000) / 1000,
					overlapShare:
						Math.round(Math.min(1, Math.max(0, share)) * 10000) / 10000,
				});
			}
		}
		return { rows: sortOverlapRows(rows), method: "postgis" };
	} catch {
		return { rows: computeOverlap(candidate, others), method: "grid" };
	}
}
