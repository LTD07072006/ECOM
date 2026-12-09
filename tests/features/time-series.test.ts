import { describe, expect, test } from "bun:test";
import type { StatisticalLayer } from "../../src/features/map/layers";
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
