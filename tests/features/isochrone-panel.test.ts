import { expect, test } from "bun:test";
import { countsTable } from "../../src/features/isochrone/panel-helpers";

test("countsTable returns cumulative rows and preserves missing reference counts", () => {
	const rows = countsTable({
		counts: {
			infrastructure: [
				{ minutes: 10, count: 2, byKind: { airport: 1, icd: 1 } },
				{ minutes: 20, count: 5, byKind: { airport: 2, icd: 3 } },
				{ minutes: 30, count: 8, byKind: { airport: 3, icd: 5 } },
			],
			competitors: [
				{ minutes: 10, count: 1 },
				{ minutes: 20, count: 2 },
				{ minutes: 30, count: 4 },
			],
		},
	});

	expect(rows).toEqual([
		{
			minutes: 10,
			infrastructure: 2,
			competitors: 1,
			ownStores: null,
			pointsOfSale: null,
		},
		{
			minutes: 20,
			infrastructure: 5,
			competitors: 2,
			ownStores: null,
			pointsOfSale: null,
		},
		{
			minutes: 30,
			infrastructure: 8,
			competitors: 4,
			ownStores: null,
			pointsOfSale: null,
		},
	]);
});

test("countsTable fills absent infrastructure bands with zero", () => {
	expect(
		countsTable({ counts: { infrastructure: [{ minutes: 30, count: 7 }] } }),
	).toEqual([
		{
			minutes: 10,
			infrastructure: 0,
			competitors: null,
			ownStores: null,
			pointsOfSale: null,
		},
		{
			minutes: 20,
			infrastructure: 0,
			competitors: null,
			ownStores: null,
			pointsOfSale: null,
		},
		{
			minutes: 30,
			infrastructure: 7,
			competitors: null,
			ownStores: null,
			pointsOfSale: null,
		},
	]);
});
