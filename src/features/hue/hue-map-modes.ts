/**
 * 3D map mode data: the ward block heights the extrusion layer draws. Heights
 * come from the published snapshot itself — population density, then POI and
 * company density when a unit has no population — never from a guessed figure.
 */
import type { FeatureCollection } from "geojson";
import type { HueMapMode } from "./hue-basemap";
import type { Data } from "./model";
import { type WardRecord, wardRecords } from "./wards";

/** A ward block is never flat when its density is known, nor taller than 80 m. */
export const hueExtrusionMinHeight = 8;
export const hueExtrusionMaxHeight = 80;

/**
 * Population density and POI density are different units, so each metric gets
 * its own band: a POI-only unit is not drawn as an empty parish.
 */
export const hueExtrusionBands = {
	density: { min: 24, max: hueExtrusionMaxHeight },
	poiDensity: { min: hueExtrusionMinHeight, max: 40 },
	companies: { min: hueExtrusionMinHeight, max: 40 },
} as const;

export type HueWardDensityMetric = keyof typeof hueExtrusionBands;

export type HueWardExtrusion = {
	code: string;
	name: string;
	metric: HueWardDensityMetric | "none";
	/** People, POIs or companies per km², or null when the unit has no area. */
	density: number | null;
	height: number;
};

/**
 * A square-root ramp keeps the dense core readable next to the large communes.
 * Zero or missing density stays flat instead of inventing a figure.
 */
export function hueWardExtrusionHeight(
	density: number | null,
	maxDensity = density ?? 0,
	band: { min: number; max: number } = hueExtrusionBands.density,
): number {
	if (density === null || !Number.isFinite(density) || density <= 0) return 0;
	if (!(maxDensity > 0)) return band.min;
	const share = Math.min(1, Math.sqrt(density / maxDensity));
	return Math.round(band.min + (band.max - band.min) * share);
}

function hueWardDensity(record: WardRecord): {
	metric: HueWardDensityMetric | "none";
	density: number | null;
} {
	const area = record.areaKm2;
	if (area === null || !Number.isFinite(area) || area <= 0)
		return { metric: "none", density: null };
	const perKm2 = (count: number | null) =>
		count === null || !Number.isFinite(count) ? null : count / area;
	const population = perKm2(record.population);
	if (population !== null) return { metric: "density", density: population };
	const pois = perKm2(record.pois);
	if (pois !== null) return { metric: "poiDensity", density: pois };
	const companies = perKm2(record.companies);
	if (companies !== null) return { metric: "companies", density: companies };
	return { metric: "none", density: null };
}

/** Ward block heights, one per published ward or commune, in the data's order. */
export function hueWardExtrusions(records: WardRecord[]): HueWardExtrusion[] {
	const measured = records.map((record) => ({
		record,
		...hueWardDensity(record),
	}));
	const maxima = new Map<HueWardDensityMetric, number>();
	for (const item of measured) {
		if (item.metric === "none" || item.density === null) continue;
		maxima.set(
			item.metric,
			Math.max(maxima.get(item.metric) ?? 0, item.density),
		);
	}
	return measured.map(({ record, metric, density }) => ({
		code: record.code,
		name: record.name,
		metric,
		density,
		height:
			metric === "none"
				? 0
				: hueWardExtrusionHeight(
						density,
						maxima.get(metric) ?? 0,
						hueExtrusionBands[metric],
					),
	}));
}

/**
 * A copy of the ward features carrying `hueHeight`, for the extrusion source.
 * The loaded GeoJSON is never mutated, so the flat choropleth keeps its paint.
 */
export function hueWardExtrusionFeatures(
	data: Data,
	mode: HueMapMode = "3d",
): FeatureCollection | undefined {
	if (mode !== "3d") return undefined;
	const wards = data.wards;
	if (!wards) return undefined;
	const heights = new Map(
		hueWardExtrusions(wardRecords(data)).map((item) => [
			item.code,
			item.height,
		]),
	);
	return {
		type: "FeatureCollection",
		features: wards.features.map((feature) => {
			const properties = (feature.properties ?? {}) as Record<string, unknown>;
			const code = String(properties.code || properties.id || "");
			return {
				...feature,
				properties: {
					...properties,
					hueHeight: properties.hueHeight ?? heights.get(code) ?? 0,
				},
			};
		}),
	};
}
