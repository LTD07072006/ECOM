import { expect, test } from "bun:test";
import { pivotRows } from "../../src/features/overlap/ui-helpers";

const row = (pointId: string, minutes: number, share: number, km2: number) => ({
	pointId,
	name: "Cửa hàng A",
	kind: "competitor" as const,
	minutes,
	overlapShare: share,
	overlapKm2: km2,
});

test("pivotRows groups overlap bands by reference point", () => {
	expect(
		pivotRows([
			row("p1", 20, 0.2, 1.2),
			row("p1", 10, 0.1, 0.4),
			row("p2", 10, 0.8, 2),
		]),
	).toEqual([
		{
			pointId: "p1",
			name: "Cửa hàng A",
			kind: "competitor",
			byMinutes: { 20: { share: 0.2, km2: 1.2 }, 10: { share: 0.1, km2: 0.4 } },
		},
		{
			pointId: "p2",
			name: "Cửa hàng A",
			kind: "competitor",
			byMinutes: { 10: { share: 0.8, km2: 2 } },
		},
	]);
});
