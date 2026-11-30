export const ISOCHRONE_MINUTES = [10, 20, 30] as const;

export type IsochroneCountRow = { minutes: number; count: number };
export type InfrastructureCountRow = IsochroneCountRow & {
	byKind?: Record<string, number>;
};
export type IsochroneCounts = {
	infrastructure?: InfrastructureCountRow[] | null;
	competitors?: IsochroneCountRow[] | null;
	ownStores?: IsochroneCountRow[] | null;
	pointsOfSale?: IsochroneCountRow[] | null;
};
export type CountsTableData = { counts?: IsochroneCounts | null };
export type CountsTableRow = {
	minutes: (typeof ISOCHRONE_MINUTES)[number];
	infrastructure: number;
	competitors: number | null;
	ownStores: number | null;
	pointsOfSale: number | null;
};

function countAt(
	rows: readonly IsochroneCountRow[] | null | undefined,
	minutes: number,
): number | null {
	if (!rows) return null;
	return rows.find((row) => row.minutes === minutes)?.count ?? 0;
}

/** Convert API count arrays into the stable table shape. */
export function countsTable(
	data: CountsTableData | { data?: CountsTableData | null },
): CountsTableRow[] {
	const source = ("data" in data ? data.data : data) as
		| CountsTableData
		| null
		| undefined;
	const counts = source?.counts;
	return ISOCHRONE_MINUTES.map((minutes) => ({
		minutes,
		infrastructure: countAt(counts?.infrastructure, minutes) ?? 0,
		competitors: countAt(counts?.competitors, minutes),
		ownStores: countAt(counts?.ownStores, minutes),
		pointsOfSale: countAt(counts?.pointsOfSale, minutes),
	}));
}
