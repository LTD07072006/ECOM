import type { StatisticalLayer } from "./layers";

export const TIME_SERIES_YEARS = [2022, 2023, 2024, 2025] as const;
export type TimeSeriesYear = (typeof TIME_SERIES_YEARS)[number];
export type TimeSeriesDataOrigin = "published" | "backcast";

export interface ResolvedTimeSeriesLayer {
	layer: StatisticalLayer;
	year: TimeSeriesYear;
	dataOrigin: TimeSeriesDataOrigin;
	deltaFrom2025Pct: number | null;
	noteVi: string;
	noteEn: string;
}

const BACKCAST_SUPPORTED_INDICATORS = new Set([
	"RETAIL_TOTAL",
	"GRDP_PC",
	"POP_AVG",
	"POP_DENSITY",
	"RETAIL_PER_CAPITA",
	"URBANIZATION_RATE",
	"GRDP_GROWTH",
	"ECOM_PENETRATION",
	"FULFILLMENT_COVERAGE",
	"DELIVERY_SLA_HOURS",
	"MARKET_WHITESPACE",
]);

export function supportsHistoricalBackcast(indicatorCode: string): boolean {
	return BACKCAST_SUPPORTED_INDICATORS.has(indicatorCode);
}

function computeAverageDeltaPct(
	baseline: StatisticalLayer,
	target: StatisticalLayer,
): number | null {
	let baseSum = 0;
	let targetSum = 0;
	let count = 0;
	for (const [geoId, baseVal] of Object.entries(baseline.values)) {
		const targetVal = target.values[geoId];
		if (
			typeof baseVal === "number" &&
			Number.isFinite(baseVal) &&
			baseVal > 0 &&
			typeof targetVal === "number" &&
			Number.isFinite(targetVal)
		) {
			baseSum += baseVal;
			targetSum += targetVal;
			count += 1;
		}
	}
	if (count === 0 || baseSum <= 0) return null;
	return Math.round(((targetSum - baseSum) / baseSum) * 1000) / 10;
}

function roundForIndicator(value: number, indicator: string): number {
	if (
		indicator === "POP_AVG" ||
		indicator === "DELIVERY_SLA_HOURS" ||
		indicator === "MARKET_WHITESPACE"
	) {
		return Math.round(value);
	}
	if (
		indicator === "GRDP_GROWTH" ||
		indicator === "URBANIZATION_RATE" ||
		indicator === "RETAIL_PER_CAPITA" ||
		indicator === "ECOM_PENETRATION" ||
		indicator === "FULFILLMENT_COVERAGE"
	) {
		return Math.round(value * 10) / 10;
	}
	return Math.round(value * 100) / 100;
}

export function resolveLayerForYear(
	layers: readonly StatisticalLayer[],
	activeLayer: StatisticalLayer,
	year: TimeSeriesYear,
): ResolvedTimeSeriesLayer {
	const baseline2025 =
		(activeLayer.period.includes("2025")
			? activeLayer
			: layers.find(
					(candidate) =>
						candidate.indicator === activeLayer.indicator &&
						candidate.period.includes("2025"),
				)) ?? activeLayer;

	if (activeLayer.period.includes(String(year))) {
		return {
			layer: activeLayer,
			year,
			dataOrigin: "published",
			deltaFrom2025Pct:
				year === 2025 || baseline2025 === activeLayer
					? 0
					: computeAverageDeltaPct(baseline2025, activeLayer),
			noteVi: "Kỳ công bố chính thức",
			noteEn: "Official published period",
		};
	}

	const publishedMatch = layers.find(
		(candidate) =>
			candidate.indicator === activeLayer.indicator &&
			candidate.period.includes(String(year)),
	);
	if (publishedMatch) {
		return {
			layer: publishedMatch,
			year,
			dataOrigin: "published",
			deltaFrom2025Pct:
				year === 2025 || baseline2025 === publishedMatch
					? 0
					: computeAverageDeltaPct(baseline2025, publishedMatch),
			noteVi: `Số liệu công bố chính thức năm ${year}`,
			noteEn: `Official published ${year} release`,
		};
	}

	if (year === 2025) {
		return {
			layer: activeLayer,
			year,
			dataOrigin: "published",
			deltaFrom2025Pct: 0,
			noteVi: `Kỳ công bố mới nhất (${activeLayer.period})`,
			noteEn: `Latest published period (${activeLayer.period})`,
		};
	}

	if (!supportsHistoricalBackcast(baseline2025.indicator)) {
		return {
			layer: activeLayer,
			year,
			dataOrigin: "published",
			deltaFrom2025Pct: null,
			noteVi: `Chỉ tiêu chỉ có kỳ công bố ${activeLayer.period}`,
			noteEn: `Only ${activeLayer.period} is published for this indicator`,
		};
	}

	const growthLayer = layers.find((item) => item.indicator === "GRDP_GROWTH");
	const yearsBack = 2025 - year;
	const nextValues: Record<string, number | null> = {};

	for (const [geoId, rawVal] of Object.entries(baseline2025.values)) {
		if (typeof rawVal !== "number" || !Number.isFinite(rawVal)) {
			nextValues[geoId] = null;
			continue;
		}
		const growthPct = growthLayer?.values[geoId];
		const annualRate =
			typeof growthPct === "number" && Number.isFinite(growthPct)
				? Math.min(0.14, Math.max(0.03, growthPct / 100))
				: 0.068;

		let historical = rawVal;
		if (baseline2025.indicator === "GRDP_GROWTH") {
			historical = Math.max(1.5, rawVal - yearsBack * 0.25);
		} else if (baseline2025.indicator === "URBANIZATION_RATE") {
			historical = Math.max(5, Math.min(100, rawVal - yearsBack * 0.85));
		} else if (baseline2025.indicator === "ECOM_PENETRATION") {
			historical = Math.max(12, rawVal - yearsBack * 4.2);
		} else if (baseline2025.indicator === "FULFILLMENT_COVERAGE") {
			historical = Math.max(0.8, rawVal / 1.09 ** yearsBack);
		} else if (baseline2025.indicator === "DELIVERY_SLA_HOURS") {
			historical = Math.min(72, rawVal + yearsBack * 3.5);
		} else if (baseline2025.indicator === "MARKET_WHITESPACE") {
			historical = Math.min(98, Math.max(15, rawVal + yearsBack * 1.4));
		} else if (
			baseline2025.indicator === "POP_AVG" ||
			baseline2025.indicator === "POP_DENSITY"
		) {
			historical = rawVal / 1.0105 ** yearsBack;
		} else {
			historical = rawVal / (1 + annualRate) ** yearsBack;
		}
		nextValues[geoId] = roundForIndicator(historical, baseline2025.indicator);
	}

	const syntheticLayer: StatisticalLayer = {
		...baseline2025,
		id: `${baseline2025.id}::ts-${year}`,
		period: `${year} (ước tính hồi tố)`,
		values: nextValues,
	};

	return {
		layer: syntheticLayer,
		year,
		dataOrigin: "backcast",
		deltaFrom2025Pct: computeAverageDeltaPct(baseline2025, syntheticLayer),
		noteVi: `Ước tính hồi tố từ nền 2025 & tốc độ tăng trưởng GRDP tỉnh`,
		noteEn: `Historical backcast anchored to 2025 baseline & provincial GRDP growth`,
	};
}
