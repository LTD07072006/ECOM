import type { OverlapRow } from "./model";

export type PivotedOverlapRow = {
	pointId: string;
	name: string;
	kind: OverlapRow["kind"];
	byMinutes: Record<number, { share: number; km2: number }>;
};

/** Group one row per reference point, with its overlap values by travel band. */
export function pivotRows(rows: OverlapRow[]): PivotedOverlapRow[] {
	const pivot = new Map<string, PivotedOverlapRow>();
	for (const row of rows) {
		let item = pivot.get(row.pointId);
		if (!item) {
			item = {
				pointId: row.pointId,
				name: row.name,
				kind: row.kind,
				byMinutes: {},
			};
			pivot.set(row.pointId, item);
		}
		item.byMinutes[row.minutes] = {
			share: row.overlapShare,
			km2: row.overlapKm2,
		};
	}
	return [...pivot.values()];
}
