import { expect, test } from "bun:test";
import {
	sparseServiceCells,
	tourismGrid,
} from "../../src/features/hue/studies/tourism-grid";

function point(
	kind: string,
	id: string,
	x = 0,
	y = 0,
	name = id,
): GeoJSON.Feature {
	return {
		type: "Feature",
		properties: { kind, id, name },
		geometry: {
			type: "Point",
			coordinates: [107.59 + x / 106750, 16.46 + y / 110700],
		},
	};
}
test("400 m squares around Huế, ranked by lodging, not services", () => {
	const { cells, coverage } = tourismGrid([
		point("hotel", "a"),
		point("hostel", "b", 195, 195),
		point("guest_house", "c", 205),
		point("hotel", "d", 0, -205),
		point("cafe", "e"),
		point("restaurant", "f"),
		point("pharmacy", "g", 205),
		point("school", "h"),
	]);
	expect(cells).toHaveLength(3);
	expect(cells[0]).toMatchObject({
		lodging: 2,
		cafe: 1,
		food: 1,
		pharmacy: 0,
		center: { lon: 107.59, lat: 16.46 },
	});
	expect(coverage.pharmacy).toBe(true);
});
test("service screen requires 3 stays, at most one service per three stays and layer coverage", () => {
	const rows = [
		point("hotel", "a"),
		point("hotel", "b"),
		point("hotel", "c"),
		point("hotel", "d", 500),
		point("cafe", "e"),
	];
	expect(sparseServiceCells(tourismGrid(rows), "cafe")).toHaveLength(1);
	expect(sparseServiceCells(tourismGrid(rows), "pharmacy")).toHaveLength(0);
	expect(
		sparseServiceCells(tourismGrid([...rows, point("cafe", "f")]), "cafe"),
	).toHaveLength(0);
});
test("deduplicates IDs and normalized colocated names, keeps branches and ignores invalid rows", () => {
	const { cells, coverage } = tourismGrid([
		point("hotel", "a", NaN),
		point("hotel", "a"),
		point("hotel", "a", 500),
		point("hotel", "b", 0, 0, " A "),
		point("hotel", "", 70, 0, "A"),
		point("hotel", "", 70, 0, "a"),
		point("pharmacy", "x", 1e8),
	]);
	expect(cells.map((c) => c.lodging)).toEqual([2]);
	expect(coverage.pharmacy).toBe(false);
	expect(tourismGrid([]).cells).toEqual([]);
});
