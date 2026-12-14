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
): { rawValue: number | null; displayValue: string } {
	const { density, urbanization, purchasingPower } = district.demographics;
	if (metric === "density" && density !== null)
		return { rawValue: density, displayValue: `${density} /km²` };
	if (metric === "urbanization" && urbanization !== null)
		return { rawValue: urbanization, displayValue: `${urbanization}%` };
	// Only classify explicit, sourced categories. A missing observation has no score.
	if (metric === "purchasingPower" && purchasingPower) {
		const label = purchasingPower.vi;
		const code = /^rất cao/i.test(label)
			? 92
			: /^cao/i.test(label)
				? 80
				: /^khá/i.test(label)
					? 68
					: /^trung bình/i.test(label)
						? 52
						: /^đang phát triển/i.test(label)
							? 38
							: null;
		return { rawValue: code, displayValue: label };
	}
	return { rawValue: null, displayValue: "—" };
}

export function formatWardMetric(
	props: Partial<
		Pick<
			WardChoroplethFeatureProperties,
			"metric" | "rawValue" | "purchasingPowerVi" | "purchasingPowerEn"
		>
	>,
	vi: boolean,
): string | undefined {
	if (props.metric === "purchasingPower") {
		return (
			(vi ? props.purchasingPowerVi : props.purchasingPowerEn) || undefined
		);
	}
	if (props.metric !== "density" && props.metric !== "urbanization")
		return undefined;
	if (props.rawValue == null || !Number.isFinite(props.rawValue))
		return undefined;
	const value = props.rawValue.toLocaleString(vi ? "vi-VN" : "en-US");
	return props.metric === "density" ? `${value} /km²` : `${value}%`;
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
	const evaluated = districts.map((district) => ({
		district,
		...wardMetricValue(district, metric),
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
