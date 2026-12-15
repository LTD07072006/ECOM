import { describe, expect, test } from "bun:test";
import {
	gapShortlistSize,
	gapShortlists,
} from "../../src/features/hue/site-comparison-gaps";
import type { GapRow } from "../../src/features/hue/site-score";

const row = (
	code: string,
	name: string,
	status: GapRow["status"],
	population: number | null,
	count: number | null,
): GapRow => {
	const ratio =
		status === "known" && population && count !== null
			? population / count
			: null;
	return {
		code,
		name,
		population,
		count,
		ratio,
		color: status === "known" ? "#c9e9dd" : "#d9d5cb",
		status,
	};
};

describe("gap shortlists", () => {
	test("no recorded ward means no thresholds and no lists", () => {
		const lists = gapShortlists([
			row("1", "Phường A", "missing", null, null),
			row("2", "Phường B", "zero", 20000, 0),
		]);
		expect(lists.thresholds).toBeNull();
		expect(lists.opportunity).toEqual([]);
		expect(lists.saturation).toEqual([]);
	});

	test("missing and zero rows never enter a list", () => {
		// One recorded ward is enough to produce thresholds; the other two must not
		// appear in either list even though their population is high and count low.
		const lists = gapShortlists([
			row("1", "Phường A", "known", 40000, 12),
			row("2", "Phường B", "missing", 90000, null),
			row("3", "Phường C", "zero", 80000, 0),
		]);
		expect(lists.thresholds?.populationMedian).toBe(40000);
		expect(lists.opportunity.map((pick) => pick.code)).toEqual(["1"]);
		expect(lists.saturation.map((pick) => pick.code)).toEqual(["1"]);
	});

	test("opportunity is high population against low recorded supply", () => {
		const lists = gapShortlists([
			row("1", "Phường Lớn", "known", 60000, 4),
			row("2", "Phường Vừa", "known", 30000, 10),
			row("3", "Phường Dày", "known", 12000, 30),
			row("4", "Phường Đông", "known", 50000, 18),
		]);
		expect(lists.thresholds?.populationMedian).toBe(40000);
		expect(lists.opportunity.map((p) => p.code)).toEqual(["1", "4"]);
	});

	test("saturation sorts the fewest people per outlet first", () => {
		const lists = gapShortlists([
			row("1", "Phường A", "known", 20000, 2),
			row("2", "Phường B", "known", 20000, 8),
			row("3", "Phường C", "known", 20000, 14),
			row("4", "Phường D", "known", 20000, 20),
		]);
		expect(lists.saturation.map((p) => p.code)).toEqual(["4", "3", "2", "1"]);
	});

	test("lists stop at five rows and ties keep a stable order", () => {
		const rows: GapRow[] = [];
		for (let index = 0; index < 9; index += 1) {
			rows.push(row(`${index}`, `Phường ${index}`, "known", 40000, 10));
		}
		const lists = gapShortlists(rows);
		expect(lists.opportunity).toHaveLength(gapShortlistSize);
		expect(lists.saturation).toHaveLength(gapShortlistSize);
		expect(lists.opportunity.map((pick) => pick.name)).toEqual([
			"Phường 0",
			"Phường 1",
			"Phường 2",
			"Phường 3",
			"Phường 4",
		]);
	});
});
