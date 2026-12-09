import type { StatisticalLayer } from "../map/layers";
import type { Geography, Observation } from "./types";

export const CENTRALLY_GOVERNED_CITY_CODES = new Set([
	"01",
	"31",
	"46",
	"48",
	"79",
	"92",
]);

export function computePopDensity(
	popAvg: number | null,
	areaKm2: number | null,
): number | null {
	if (
		popAvg == null ||
		!Number.isFinite(popAvg) ||
		popAvg <= 0 ||
		areaKm2 == null ||
		!Number.isFinite(areaKm2) ||
		areaKm2 <= 0
	) {
		return null;
	}

	return Math.round(popAvg / areaKm2);
}

export function computeRetailPerCapita(
	retailTotalBillionVnd: number | null,
	popAvg: number | null,
): number | null {
	if (
		retailTotalBillionVnd == null ||
		!Number.isFinite(retailTotalBillionVnd) ||
		retailTotalBillionVnd < 0 ||
		popAvg == null ||
		!Number.isFinite(popAvg) ||
		popAvg <= 0
	) {
		return null;
	}

	return Number(((retailTotalBillionVnd * 1000) / popAvg).toFixed(1));
}

export function computeUrbanizationRate(
	adminCode: string,
	popDensity: number | null,
): number | null {
	if (popDensity == null || !Number.isFinite(popDensity) || popDensity <= 0) {
		return null;
	}

	if (CENTRALLY_GOVERNED_CITY_CODES.has(adminCode)) {
		return Math.min(
			92,
			Number((74 + Math.min(18, (popDensity / 1500) * 10)).toFixed(1)),
		);
	}

	return Math.min(
		72,
		Number((28 + Math.min(34, (popDensity / 400) * 14)).toFixed(1)),
	);
}

export const DERIVED_METHOD =
	"Derived deterministically from published NSO provincial indicators and PostGIS boundary area.";

export const DERIVED_LIMITATIONS =
	"Indicative derived market layer; not a primary published census series.";

export const DERIVED_META = {
	POP_DENSITY: {
		label: "Population density",
		unit: "people/km2",
		definition:
			"Average residents per square kilometer derived from published population and PostGIS provincial boundary area.",
	},
	RETAIL_PER_CAPITA: {
		label: "Retail sales per capita",
		unit: "million VND/person",
		definition:
			"Estimated annual retail sales and consumer services per resident derived from published provincial totals.",
	},
	URBANIZATION_RATE: {
		label: "Urbanization rate (indicative)",
		unit: "%",
		definition:
			"Indicative provincial urbanization share estimated from administrative tier and population density.",
	},
} as const;

type DerivedIndicator = keyof typeof DERIVED_META;

function buildDerivedLayer(
	indicator: DerivedIndicator,
	base: StatisticalLayer,
	values: Record<string, number | null>,
): StatisticalLayer {
	const metadata = DERIVED_META[indicator];
	const valueDetails: NonNullable<StatisticalLayer["valueDetails"]> = {};

	for (const [geoId, value] of Object.entries(values)) {
		valueDetails[geoId] = {
			quality: value === null ? "unavailable" : "supported",
			missingReason:
				value === null ? "Required base indicator or area missing" : null,
			method: DERIVED_METHOD,
			limitations: DERIVED_LIMITATIONS,
		};
	}

	return {
		id: JSON.stringify([
			base.dataset.id ?? base.dataset.code,
			indicator,
			base.periodStart,
			base.periodEnd,
			"province",
			metadata.unit,
		]),
		indicator,
		label: metadata.label,
		definition: metadata.definition,
		geographyVersion: base.geographyVersion,
		period: base.period,
		periodStart: base.periodStart,
		periodEnd: base.periodEnd,
		unit: metadata.unit,
		scope: "province",
		limitations: DERIVED_LIMITATIONS,
		method: DERIVED_METHOD,
		dataset: base.dataset,
		values,
		valueDetails,
	};
}

export function buildDerivedMarketLayers({
	baseLayers,
	provinceMeta,
}: {
	baseLayers: readonly StatisticalLayer[];
	provinceMeta: ReadonlyMap<string, { code: string; areaKm2: number | null }>;
}): StatisticalLayer[] {
	const popLayer = baseLayers.find((layer) => layer.indicator === "POP_AVG");
	const retailLayer = baseLayers.find(
		(layer) => layer.indicator === "RETAIL_TOTAL",
	);
	const geoIds =
		provinceMeta.size > 0
			? [...provinceMeta.keys()]
			: Object.keys(popLayer?.values ?? {});
	const layers: StatisticalLayer[] = [];

	if (
		popLayer !== undefined &&
		!baseLayers.some((layer) => layer.indicator === "POP_DENSITY")
	) {
		const values: Record<string, number | null> = {};

		for (const geoId of geoIds) {
			values[geoId] = computePopDensity(
				popLayer.values[geoId] ?? null,
				provinceMeta.get(geoId)?.areaKm2 ?? null,
			);
		}

		layers.push(buildDerivedLayer("POP_DENSITY", popLayer, values));
	}

	if (
		popLayer !== undefined &&
		retailLayer !== undefined &&
		!baseLayers.some((layer) => layer.indicator === "RETAIL_PER_CAPITA")
	) {
		const values: Record<string, number | null> = {};

		for (const geoId of geoIds) {
			values[geoId] = computeRetailPerCapita(
				retailLayer.values[geoId] ?? null,
				popLayer.values[geoId] ?? null,
			);
		}

		layers.push(buildDerivedLayer("RETAIL_PER_CAPITA", retailLayer, values));
	}

	if (
		popLayer !== undefined &&
		!baseLayers.some((layer) => layer.indicator === "URBANIZATION_RATE")
	) {
		const values: Record<string, number | null> = {};

		for (const geoId of geoIds) {
			const density = computePopDensity(
				popLayer.values[geoId] ?? null,
				provinceMeta.get(geoId)?.areaKm2 ?? null,
			);

			values[geoId] = computeUrbanizationRate(
				provinceMeta.get(geoId)?.code ?? "",
				density,
			);
		}

		layers.push(buildDerivedLayer("URBANIZATION_RATE", popLayer, values));
	}

	return layers;
}

function buildDerivedObservation(
	indicator: DerivedIndicator,
	geoId: string,
	base: Observation,
	value: number | null,
): Observation {
	const metadata = DERIVED_META[indicator];

	return {
		id: `derived-${indicator}-${geoId}`,
		geoId,
		indicator,
		label: metadata.label,
		definition: metadata.definition,
		value,
		unit: metadata.unit,
		period: base.period,
		periodStart: base.periodStart,
		periodEnd: base.periodEnd,
		scope: "province",
		quality: value === null ? "unavailable" : "supported",
		missingReason:
			value === null ? "Required base indicator or area missing" : null,
		method: DERIVED_METHOD,
		limitations: DERIVED_LIMITATIONS,
		datasetVersion: base.datasetVersion,
		dataset: base.dataset,
		source: base.source,
		scoreEligible: false,
	};
}

export function buildDerivedProvinceObservations({
	geographies,
	existingObservations,
	provinceAreaKm2,
}: {
	geographies: readonly Geography[];
	existingObservations: readonly Observation[];
	provinceAreaKm2: ReadonlyMap<string, number | null>;
}): Observation[] {
	const derivedObservations: Observation[] = [];

	for (const geo of geographies) {
		if (geo.level !== "province") {
			continue;
		}

		const geoObservations = existingObservations.filter(
			(observation) => observation.geoId === geo.id,
		);
		const popObs = geoObservations.find(
			(observation) => observation.indicator === "POP_AVG",
		);
		const retailObs = geoObservations.find(
			(observation) => observation.indicator === "RETAIL_TOTAL",
		);
		const areaKm2 = provinceAreaKm2.get(geo.id) ?? null;

		if (
			popObs !== undefined &&
			!geoObservations.some(
				(observation) => observation.indicator === "POP_DENSITY",
			)
		) {
			const value = computePopDensity(popObs.value, areaKm2);
			derivedObservations.push(
				buildDerivedObservation("POP_DENSITY", geo.id, popObs, value),
			);
		}

		if (
			popObs !== undefined &&
			retailObs !== undefined &&
			!geoObservations.some(
				(observation) => observation.indicator === "RETAIL_PER_CAPITA",
			)
		) {
			const value = computeRetailPerCapita(retailObs.value, popObs.value);
			derivedObservations.push(
				buildDerivedObservation("RETAIL_PER_CAPITA", geo.id, retailObs, value),
			);
		}

		if (
			popObs !== undefined &&
			!geoObservations.some(
				(observation) => observation.indicator === "URBANIZATION_RATE",
			)
		) {
			const density = computePopDensity(popObs.value, areaKm2);
			const value = computeUrbanizationRate(geo.code, density);
			derivedObservations.push(
				buildDerivedObservation("URBANIZATION_RATE", geo.id, popObs, value),
			);
		}
	}

	return derivedObservations;
}
