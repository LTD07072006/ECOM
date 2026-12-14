import { describe, expect, test } from "bun:test";
import type { StatisticalLayer } from "../../src/features/map/layers";
import { timelineLayers } from "../../src/features/map/provincial-2026";
import data2026 from "../../src/features/map/provincial-2026.json";
import { resolveLayerForYear } from "../../src/features/map/time-series";

function makeLayer(
	indicator: string,
	period: string,
	values: Record<string, number | null>,
): StatisticalLayer {
	return {
		id: `${indicator}-${period}`,
		indicator,
		label: indicator,
		definition: indicator,
		geographyVersion: "VN_2025",
		period,
		periodStart: `${period.slice(0, 4)}-01-01`,
		periodEnd: `${period.slice(0, 4)}-12-31`,
		unit: "million VND",
		scope: "provincial",
		limitations: "",
		method: "",
		dataset: {
			id: "ds-1",
			code: "DS-1",
			version: "v1",
			owner: "NSO",
			dataAsOf: "2025-12-31",
			reviewedAt: "2025-12-31",
			reviewDueAt: "2026-12-31",
			freshness: "current",
			publicationStatus: "published",
			source: {
				id: "src-1",
				publisher: "NSO",
				title: "Yearbook",
				url: null,
				license: "Public",
				citation: "NSO",
				access: "public",
				status: "published",
				updatedAt: "2025-12-31",
			},
		},
		values,
	};
}

describe("time-series map layer resolver", () => {
	const retail2025 = makeLayer("RETAIL_TOTAL", "2025 (preliminary)", {
		hn: 1000,
		missing: null,
	});
	const retail2024 = makeLayer("RETAIL_TOTAL", "2024", {
		hn: 890,
		missing: null,
	});
	const grdpGrowth = makeLayer("GRDP_GROWTH", "2025", {
		hn: 8.5,
		missing: null,
	});
	const layers = [retail2025, retail2024, grdpGrowth];

	test("returns 2025 layer unchanged and uses real published 2024 period when available", () => {
		const y2025 = resolveLayerForYear(layers, retail2025, 2025);
		expect(y2025.dataOrigin).toBe("published");
		expect(y2025.layer.id).toBe(retail2025.id);

		const y2024 = resolveLayerForYear(layers, retail2025, 2024);
		expect(y2024.dataOrigin).toBe("published");
		expect(y2024.layer.id).toBe(retail2024.id);
		expect(y2024.deltaFrom2025Pct).toBe(-11);
	});

	test("produces monotonic historical backcast for 2022/2023 anchored to GRDP growth and preserves nulls", () => {
		const y2023 = resolveLayerForYear(layers, retail2025, 2023);
		const y2022 = resolveLayerForYear(layers, retail2025, 2022);
		expect(y2023.dataOrigin).toBe("backcast");
		expect(y2022.dataOrigin).toBe("backcast");
		expect(y2022.layer.values.hn).toBeLessThan(y2023.layer.values.hn as number);
		expect(y2023.layer.values.hn).toBeLessThan(1000);
		expect(y2022.layer.values.missing).toBeNull();
	});

	test("switches from a 2024 active layer back to the published 2025 layer when year 2025 is chosen", () => {
		const backTo2025 = resolveLayerForYear(layers, retail2024, 2025);
		expect(backTo2025.dataOrigin).toBe("published");
		expect(backTo2025.layer.id).toBe(retail2025.id);
		expect(backTo2025.deltaFrom2025Pct).toBe(0);

		const backcast2023 = resolveLayerForYear(layers, retail2024, 2023);
		expect(backcast2023.dataOrigin).toBe("backcast");
		expect(backcast2023.layer.values.hn).toBeLessThan(1000);
	});
});

test("FE-02 single published layers never borrow the requested year", () => {
	const fdi = makeLayer("FDI", "2025", { a: 0 });
	expect(resolveLayerForYear([fdi], fdi, 2022).year).toBe(2025);
	const old = makeLayer("FDI", "2024", { a: 4 });
	expect(resolveLayerForYear([old], old, 2025).year).toBe(2024);
	expect(resolveLayerForYear([old, fdi], fdi, 2024).layer).toBe(old);
});

test("2026 joins by official code and never backcasts forward or compares partial periods", () => {
	const pop = makeLayer("POP_AVG", "2025", { a: 1 });
	const growth = makeLayer("GRDP_GROWTH", "2025", { a: 2 });
	const retail = makeLayer("RETAIL_TOTAL", "2025", { a: 3 });
	const layers = timelineLayers(
		[pop, growth, retail],
		[
			{ id: "a", code: "01" },
			{ id: "b", code: "79" },
		],
		true,
	);
	const p = resolveLayerForYear(layers, pop, 2026);
	expect(p.dataOrigin).toBe("projection");
	expect(p.layer.values).toEqual({ a: 8910556, b: 13907301 });
	expect(p.deltaFrom2025Pct).toBeNull();
	const g = resolveLayerForYear(layers, growth, 2026);
	expect(g.layer.values).toEqual({ a: 8.22, b: 8.55 });
	expect(g.layer.periodEnd).toBe("2026-06-30");
	expect(g.deltaFrom2025Pct).toBeNull();
	expect(g.dataOrigin).toBe("half-year");
	for (const result of [p, g])
		expect(resolveLayerForYear(layers, result.layer, 2026)).toEqual(result);
	expect(resolveLayerForYear(layers, retail, 2026).year).toBe(2025);
	expect(Object.keys(data2026.populationProjection)).toHaveLength(34);
	expect(Object.keys(data2026.grdpGrowthH1)).toEqual(
		Object.keys(data2026.populationProjection),
	);
	expect(
		Object.values(data2026.populationProjection).reduce((a, b) => a + b, 0),
	).toBe(102784475);
});
