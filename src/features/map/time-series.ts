import type { StatisticalLayer } from "./layers";

export const TIME_SERIES_YEARS = [2022, 2023, 2024, 2025, 2026] as const;
export type TimeSeriesYear = (typeof TIME_SERIES_YEARS)[number];
export type TimeSeriesDataOrigin =
	| "published"
	| "backcast"
	| "projection"
	| "half-year";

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

export function availableYears(
	layers: readonly StatisticalLayer[],
	active: StatisticalLayer,
) {
	const published = TIME_SERIES_YEARS.filter((year) =>
		[active, ...layers].some(
			(item) =>
				item.indicator === active.indicator &&
				item.period.includes(String(year)),
		),
	);
	return published.includes(2025) &&
		supportsHistoricalBackcast(active.indicator)
		? TIME_SERIES_YEARS.filter((y) => y <= 2025 || published.includes(y))
		: published;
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
	requestedYear: TimeSeriesYear,
): ResolvedTimeSeriesLayer {
	const years = availableYears(layers, activeLayer);
	const year = years.includes(requestedYear)
		? requestedYear
		: (years.find((y) => activeLayer.period.includes(String(y))) ??
			years.at(-1) ??
			requestedYear);
	const baseline2025 =
		(activeLayer.period.includes("2025")
			? activeLayer
			: layers.find(
					(candidate) =>
						candidate.indicator === activeLayer.indicator &&
						candidate.period.includes("2025"),
				)) ?? activeLayer;

	const publishedMatch = activeLayer.period.includes(String(year))
		? activeLayer
		: layers.find(
				(candidate) =>
					candidate.indicator === activeLayer.indicator &&
					candidate.period.includes(String(year)),
			);
	if (publishedMatch?.periodKind) {
		const projection = publishedMatch.periodKind === "projection";
		return {
			layer: publishedMatch,
			year,
			dataOrigin: publishedMatch.periodKind,
			deltaFrom2025Pct: null,
			noteVi: projection
				? "Mức sinh trung bình · 01/07/2026"
				: "So với cùng kỳ năm 2025",
			noteEn: projection
				? "Medium fertility · 1 July 2026"
				: "Compared with H1 2025",
		};
	}
	if (publishedMatch) {
		return {
			layer: publishedMatch,
			year,
			dataOrigin: "published",
			deltaFrom2025Pct:
				year === 2025 || baseline2025 === publishedMatch
					? 0
					: computeAverageDeltaPct(baseline2025, publishedMatch),
			noteVi:
				publishedMatch === activeLayer
					? "Kỳ công bố chính thức"
					: `Số liệu công bố chính thức năm ${year}`,
			noteEn:
				publishedMatch === activeLayer
					? "Official published period"
					: `Official published ${year} release`,
		};
	}

	if (!years.length) {
		return {
			layer: activeLayer,
			year,
			dataOrigin: "published",
			deltaFrom2025Pct: null,
			noteVi: activeLayer.period,
			noteEn: activeLayer.period,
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
