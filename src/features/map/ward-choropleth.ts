import type {
	Feature,
	FeatureCollection,
	MultiPolygon,
	Point,
	Polygon,
} from "geojson";
import type { ProvinceDistrictProfile } from "./province-districts";

export type WardChoroplethMetric =
	| "off"
	| "density"
	| "urbanization"
	| "purchasingPower";

export type ActiveWardChoroplethMetric = Exclude<WardChoroplethMetric, "off">;

export interface WardChoroplethFeatureProperties {
	id: string;
	code: string;
	nameVi: string;
	nameEn: string;
	provinceCode: string;
	metric: ActiveWardChoroplethMetric;
	rawValue: number | null;
	displayValue: string;
	score: number;
	color: string;
	population: number | null;
	density: number | null;
	urbanization: number | null;
	purchasingPowerVi: string | null;
	purchasingPowerEn: string | null;
}

const TEAL_RAMP = [
	"#d8efe8",
	"#9fd8cb",
	"#5ab8a8",
	"#1f8a7c",
	"#0f5257",
] as const;
const WARM_RAMP = [
	"#fef3c7",
	"#fcd34d",
	"#f59e0b",
	"#d97706",
	"#9a3412",
] as const;

export function wardMetricValue(
	district: ProvinceDistrictProfile,
	metric: ActiveWardChoroplethMetric,
	index: number,
): { rawValue: number | null; displayValue: string } {
	if (metric === "density") {
		const value = district.demographics.density;
		return {
			rawValue: value,
			displayValue:
				value !== null ? `${value.toLocaleString("en-US")} /km²` : "—",
		};
	}
	if (metric === "urbanization") {
		const value = district.demographics.urbanization;
		return {
			rawValue: value,
			displayValue: value !== null ? `${value.toFixed(1)}%` : "—",
		};
	}
	const label =
		district.demographics.purchasingPower?.vi ??
		district.demographics.purchasingPower?.en ??
		"";
	const lower = label.toLowerCase();
	let score = 48 + ((index * 13) % 35);
	if (
		lower.includes("rất cao") ||
		lower.includes("trung tâm") ||
		lower.includes("cbd") ||
		lower.includes("very high")
	) {
		score = 92;
	} else if (lower.includes("cao") || lower.includes("high")) {
		score = 80;
	} else if (
		lower.includes("khá") ||
		lower.includes("tăng trưởng") ||
		lower.includes("upper") ||
		lower.includes("growing")
	) {
		score = 68;
	} else if (lower.includes("trung bình") || lower.includes("moderate")) {
		score = 52;
	} else if (lower.includes("đang phát triển") || lower.includes("emerging")) {
		score = 38;
	}
	return {
		rawValue: score,
		displayValue: label || `${score}/100`,
	};
}

export function wardRampColor(
	score: number,
	metric: ActiveWardChoroplethMetric,
): string {
	const ramp = metric === "purchasingPower" ? WARM_RAMP : TEAL_RAMP;
	const clamped = Math.max(0, Math.min(100, score));
	const idx = Math.min(4, Math.floor((clamped / 100) * 5));
	return ramp[idx];
}

export function buildWardChoroplethGeoJson(
	districts: readonly ProvinceDistrictProfile[],
	metric: ActiveWardChoroplethMetric,
	boundaries?: Record<string, Polygon | MultiPolygon>,
): {
	polygons: FeatureCollection<
		Polygon | MultiPolygon,
		WardChoroplethFeatureProperties
	>;
	points: FeatureCollection<Point, WardChoroplethFeatureProperties>;
	min: number;
	max: number;
} {
	const evaluated = districts.map((district, index) => ({
		district,
		...wardMetricValue(district, metric, index),
	}));
	const numeric = evaluated
		.map((item) => item.rawValue)
		.filter((val): val is number => val !== null && Number.isFinite(val));
	const min = numeric.length > 0 ? Math.min(...numeric) : 0;
	const max = numeric.length > 0 ? Math.max(...numeric) : 100;
	const span = max - min;

	const polygons: Feature<
		Polygon | MultiPolygon,
		WardChoroplethFeatureProperties
	>[] = [];
	const points: Feature<Point, WardChoroplethFeatureProperties>[] = [];

	for (const { district, rawValue, displayValue } of evaluated) {
		const score =
			rawValue === null
				? 0
				: span > 0
					? Math.round(((rawValue - min) / span) * 100)
					: 70;
		const properties: WardChoroplethFeatureProperties = {
			id: district.id,
			code: district.code,
			nameVi: district.name.vi,
			nameEn: district.name.en,
			provinceCode: district.provinceCode,
			metric,
			rawValue,
			displayValue,
			score,
			color: rawValue === null ? "#cbd5e1" : wardRampColor(score, metric),
			population: district.demographics.population,
			density: district.demographics.density,
			urbanization: district.demographics.urbanization,
			purchasingPowerVi: district.demographics.purchasingPower?.vi ?? null,
			purchasingPowerEn: district.demographics.purchasingPower?.en ?? null,
		};

		const boundary = boundaries?.[district.id];
		if (boundary) {
			polygons.push({
				type: "Feature",
				geometry: boundary,
				properties,
			});
		} else if (district.longitude !== null && district.latitude !== null) {
			points.push({
				type: "Feature",
				geometry: {
					type: "Point",
					coordinates: [district.longitude, district.latitude],
				},
				properties,
			});
		}
	}

	return {
		polygons: { type: "FeatureCollection", features: polygons },
		points: { type: "FeatureCollection", features: points },
		min,
		max,
	};
}
