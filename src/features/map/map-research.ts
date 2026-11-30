import type { FeatureCollection, Point } from "geojson";
import retailPilot from "../../../data/retail-pilot/locations.json";
import type { Geography } from "../geography/types";
import { readFilterInputs } from "./filters";
import type { StatisticalLayer } from "./layers";

export const MAX_ADDITIONAL_CRITERIA = 2;
export type ResearchCriterion = { layerId: string; min: string; max: string };

export function evaluateResearchCriteria(
	provinceIds: readonly string[],
	layers: readonly StatisticalLayer[],
	criteria: readonly ResearchCriterion[],
) {
	const layersById = new Map(layers.map((layer) => [layer.id, layer]));
	const active = criteria.flatMap((criterion) => {
		const inputs = readFilterInputs(criterion.min, criterion.max);
		if (!inputs.active || inputs.invalid || inputs.inverted) return [];
		return [
			{ layer: layersById.get(criterion.layerId), filter: inputs.filter },
		];
	});
	if (!active.length) return null;
	const matchedIds: string[] = [];
	let missing = 0;
	for (const id of provinceIds) {
		const values = active.map(({ layer }) =>
			layer?.valueDetails?.[id]?.quality === "unavailable"
				? null
				: layer?.values[id],
		);
		if (
			values.some(
				(value) => typeof value !== "number" || !Number.isFinite(value),
			)
		) {
			missing += 1;
			continue;
		}
		const passes = active.every(({ filter }, index) => {
			const value = values[index] as number;
			return (
				(filter.min === null || value >= filter.min) &&
				(filter.max === null || value <= filter.max)
			);
		});
		if (passes) matchedIds.push(id);
	}
	return { matchedIds, missing, activeCount: active.length };
}

// The NSO appendix describes each period by naming its column. Other method text
// remains significant, including a price base year or changes in measurement.
const comparableMethod = (method: string) =>
	method.replace(/\b\d{4}(?= column\b)/g, "{period}").trim();

function annualPeriod(layer: StatisticalLayer) {
	const year = layer.periodStart.slice(0, 4);
	return (
		layer.periodStart === `${year}-01-01` && layer.periodEnd === `${year}-12-31`
	);
}

export function buildProvinceTrend(
	layers: readonly StatisticalLayer[],
	anchor: StatisticalLayer,
	provinceId: string,
) {
	const isComparable = (layer: StatisticalLayer) =>
		layer.indicator === anchor.indicator &&
		layer.geographyVersion === anchor.geographyVersion &&
		layer.definition === anchor.definition &&
		layer.scope === anchor.scope &&
		layer.unit === anchor.unit &&
		layer.dataset.source.id === anchor.dataset.source.id &&
		layer.dataset.code === anchor.dataset.code &&
		annualPeriod(layer) &&
		annualPeriod(anchor) &&
		comparableMethod(
			layer.valueDetails?.[provinceId]?.method ?? layer.method,
		) ===
			comparableMethod(
				anchor.valueDetails?.[provinceId]?.method ?? anchor.method,
			);
	const byPeriod = new Map([[anchor.periodEnd, anchor]]);
	for (const layer of layers) {
		if (!isComparable(layer) || byPeriod.has(layer.periodEnd)) continue;
		byPeriod.set(layer.periodEnd, layer);
	}
	const points = [...byPeriod.values()]
		.sort((a, b) => a.periodStart.localeCompare(b.periodStart))
		.map((layer) => {
			const raw = layer.values[provinceId];
			const quality = layer.valueDetails?.[provinceId]?.quality;
			const value =
				typeof raw === "number" &&
				Number.isFinite(raw) &&
				quality !== "unavailable"
					? raw
					: null;
			return {
				layer,
				value,
				quality: value === null ? "unavailable" : (quality ?? "supported"),
			};
		});
	const previous = points.at(-2);
	const latest = points.at(-1);
	const change =
		previous?.value != null && latest?.value != null
			? {
					from: previous.layer.period,
					to: latest.layer.period,
					difference: latest.value - previous.value,
				}
			: null;
	return {
		points,
		change,
		excluded: layers.filter(
			(layer) =>
				layer.id !== anchor.id &&
				layer.indicator === anchor.indicator &&
				!isComparable(layer),
		).length,
	};
}

export type RetailPoint = (typeof retailPilot.locations)[number] & {
	geoId: string;
	province: string;
};

export const retailPilotMetadata = {
	reviewedOn: retailPilot.reviewedOn,
	coordinateLicense: retailPilot.coordinateLicense,
	coordinateAttributionUrl: retailPilot.coordinateAttributionUrl,
};

export function locateRetailPilot(
	provinces: readonly Geography[],
): RetailPoint[] {
	const byCode = new Map(
		provinces
			.filter(
				(province) =>
					province.level === "province" &&
					province.geographyVersion === retailPilot.geographyVersion,
			)
			.map((province) => [province.code, province]),
	);
	return retailPilot.locations.flatMap((point) => {
		const province = byCode.get(point.provinceCode);
		return province
			? [{ ...point, geoId: province.id, province: province.displayName }]
			: [];
	});
}

export function retailPointsGeoJson(
	points: readonly RetailPoint[],
): FeatureCollection<Point, { id: string }> {
	return {
		type: "FeatureCollection",
		features: points.map(({ id, longitude, latitude }) => ({
			type: "Feature",
			id,
			properties: { id },
			geometry: { type: "Point", coordinates: [longitude, latitude] },
		})),
	};
}
