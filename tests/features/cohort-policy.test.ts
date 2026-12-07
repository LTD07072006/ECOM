import { expect, test } from "bun:test";
import {
	compareCohortPriority,
	type CohortSortCandidate,
	usableCoverage,
} from "../../src/features/geography/cohort-policy";

const candidate = (
	periodEnd: string,
	coverage: number,
	datasetId: string,
	overrides: Partial<CohortSortCandidate> = {},
): CohortSortCandidate => ({
	periodEnd,
	coverage,
	publishedAt: "2026-01-01T00:00:00.000Z",
	datasetId,
	periodStart: `${periodEnd.slice(0, 4)}-01-01`,
	scope: "provincial",
	unit: "index",
	...overrides,
});

test("prefers a complete cohort over a newer partial cohort", () => {
	const partial = candidate("2026-12-31", 1, "partial-2026");
	const complete = candidate("2025-12-31", 2, "complete-2025");

	expect([partial, complete].sort(compareCohortPriority)[0].datasetId).toBe(
		"complete-2025",
	);
});

test("prefers the newer period when cohort coverage is tied", () => {
	const current = candidate("2026-12-31", 2, "current-2026");
	const previous = candidate("2025-12-31", 2, "previous-2025");

	expect([previous, current].sort(compareCohortPriority)[0].datasetId).toBe(
		"current-2026",
	);
});

test("counts only places with a usable value, including zero", () => {
	expect(usableCoverage({ a: 0, b: 12, c: null })).toBe(2);
	expect(usableCoverage({})).toBe(0);
	expect(usableCoverage({ a: null, b: null })).toBe(0);
});

test("keeps deterministic tie-breakers in the published cohort order", () => {
	const sorted = [
		candidate("2026-12-31", 2, "b-dataset", {
			publishedAt: "2026-01-01T00:00:00.000Z",
			periodStart: "2026-01-01",
			scope: "provincial",
			unit: "index",
		}),
		candidate("2026-12-31", 2, "a-dataset", {
			publishedAt: "2026-01-01T00:00:00.000Z",
			periodStart: "2026-01-01",
			scope: "provincial",
			unit: "index",
		}),
		candidate("2026-12-31", 2, "a-dataset", {
			publishedAt: "2026-02-01T00:00:00.000Z",
			periodStart: "2026-01-01",
			scope: "provincial",
			unit: "index",
		}),
		candidate("2026-12-31", 2, "a-dataset", {
			publishedAt: "2026-02-01T00:00:00.000Z",
			periodStart: "2026-06-01",
			scope: "provincial",
			unit: "index",
		}),
		candidate("2026-12-31", 2, "a-dataset", {
			publishedAt: "2026-02-01T00:00:00.000Z",
			periodStart: "2026-06-01",
			scope: "national",
			unit: "index",
		}),
		candidate("2026-12-31", 2, "a-dataset", {
			publishedAt: "2026-02-01T00:00:00.000Z",
			periodStart: "2026-06-01",
			scope: "national",
			unit: "percent",
		}),
	].sort(compareCohortPriority);

	expect(
		sorted.map((item) => [
			item.datasetId,
			item.publishedAt,
			item.periodStart,
			item.scope,
			item.unit,
		]),
	).toEqual([
		[
			"a-dataset",
			"2026-02-01T00:00:00.000Z",
			"2026-06-01",
			"national",
			"index",
		],
		[
			"a-dataset",
			"2026-02-01T00:00:00.000Z",
			"2026-06-01",
			"national",
			"percent",
		],
		[
			"a-dataset",
			"2026-02-01T00:00:00.000Z",
			"2026-06-01",
			"provincial",
			"index",
		],
		[
			"a-dataset",
			"2026-02-01T00:00:00.000Z",
			"2026-01-01",
			"provincial",
			"index",
		],
		[
			"a-dataset",
			"2026-01-01T00:00:00.000Z",
			"2026-01-01",
			"provincial",
			"index",
		],
		[
			"b-dataset",
			"2026-01-01T00:00:00.000Z",
			"2026-01-01",
			"provincial",
			"index",
		],
	]);
});

test("orders a missing publication time after a published cohort", () => {
	const unpublished = candidate("2026-12-31", 2, "unpublished", {
		publishedAt: null,
	});
	const published = candidate("2026-12-31", 2, "published");

	expect(
		[unpublished, published].sort(compareCohortPriority)[0].datasetId,
	).toBe("published");
});
