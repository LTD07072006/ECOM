import retailPilot from "../../../data/retail-pilot/locations.json";
import type { Geography } from "../geography/types";
import {
	haversineKm,
	type InfrastructureLayer,
	type StatisticalLayer,
} from "./layers";

export const ECOMMERCE_INDICATOR_CODES = [
	"ECOM_PENETRATION",
	"FULFILLMENT_COVERAGE",
	"DELIVERY_SLA_HOURS",
	"MARKET_WHITESPACE",
] as const;

export type EcommerceIndicatorCode = (typeof ECOMMERCE_INDICATOR_CODES)[number];
export type WhitespaceTier =
	| "blue_ocean"
	| "contested_core"
	| "emerging_gap"
	| "monitor";
export type SlaTier = "24h" | "36h" | "48h";

export interface ProvinceEcommerceMetrics {
	geoId: string;
	code: string;
	name: string;
	onlinePenetrationPct: number;
	fulfillmentDensity: number;
	deliverySlaHours: number;
	slaTier: SlaTier;
	demandScore: number;
	competitionDensity: number;
	whitespaceScore: number;
	whitespaceTier: WhitespaceTier;
}

export interface ProvinceSignalInput {
	geoId: string;
	code: string;
	name: string;
	latitude: number | null;
	longitude: number | null;
	popAvg: number | null;
	popDensity: number | null;
	retailTotal: number | null;
	retailPerCapita: number | null;
	urbanizationRate: number | null;
	grdpPc: number | null;
	grdpGrowth: number | null;
	enterprisesNew: number | null;
	infraPoiCount: number;
	retailPilotCount: number;
	verifiedActorCount?: number;
}

const MEGA_HUBS = [
	{ name: "Hà Nội", lat: 21.0285, lng: 105.8542 },
	{ name: "Đà Nẵng", lat: 16.0544, lng: 108.2022 },
	{ name: "TP. Hồ Chí Minh", lat: 10.7769, lng: 106.7009 },
] as const;

const clamp = (value: number, min: number, max: number): number =>
	Math.min(max, Math.max(min, value));

const validNum = (value: number | null | undefined): value is number =>
	typeof value === "number" && Number.isFinite(value);

export function minDistanceToMegaHubKm(
	latitude: number | null,
	longitude: number | null,
): number {
	if (!validNum(latitude) || !validNum(longitude)) return 180;
	let minKm = Number.POSITIVE_INFINITY;
	for (const hub of MEGA_HUBS) {
		const dist = haversineKm(latitude, longitude, hub.lat, hub.lng);
		if (dist < minKm) minKm = dist;
	}
	return Number.isFinite(minKm) ? minKm : 180;
}

export function retailPilotCountsByProvince(): Map<string, number> {
	const counts = new Map<string, number>();
	for (const point of retailPilot.locations) {
		counts.set(point.provinceCode, (counts.get(point.provinceCode) ?? 0) + 1);
	}
	return counts;
}

function normalizeAgainstRange(
	value: number | null,
	min: number,
	max: number,
	fallback = 0.45,
): number {
	if (!validNum(value)) return fallback;
	if (max <= min) return 0.5;
	return clamp((value - min) / (max - min), 0, 1);
}

/** Scores provincial e-commerce readiness, delivery SLA, demand, competition, and market white-space. */
export function scoreProvinceEcommerceBatch(
	inputs: readonly ProvinceSignalInput[],
): ProvinceEcommerceMetrics[] {
	if (inputs.length === 0) return [];

	const retailPcValues = inputs.map((item) =>
		validNum(item.retailPerCapita)
			? item.retailPerCapita
			: validNum(item.retailTotal) && validNum(item.popAvg) && item.popAvg > 0
				? Number(((item.retailTotal * 1000) / item.popAvg).toFixed(1))
				: null,
	);
	const grdpPcValues = inputs.map((i) => i.grdpPc);
	const densityValues = inputs.map((i) => i.popDensity);
	const urbanValues = inputs.map((i) => i.urbanizationRate);
	const growthValues = inputs.map((i) => i.grdpGrowth);
	const enterpriseRateValues = inputs.map((i) =>
		validNum(i.enterprisesNew) && validNum(i.popAvg) && i.popAvg > 0
			? (i.enterprisesNew / i.popAvg) * 100_000
			: null,
	);

	const range = (
		arr: readonly (number | null)[],
		defMin: number,
		defMax: number,
	) => {
		const valid = arr.filter(validNum);
		if (valid.length === 0) return { min: defMin, max: defMax };
		const min = Math.min(...valid);
		const max = Math.max(...valid);
		return min === max
			? { min: Math.max(0, min * 0.5), max: max * 1.2 + 1 }
			: { min, max };
	};

	const rRetailPc = range(retailPcValues, 18, 95);
	const rGrdpPc = range(grdpPcValues, 45, 190);
	const rDensity = range(densityValues, 80, 4200);
	const rUrban = range(urbanValues, 18, 92);
	const rGrowth = range(growthValues, 5, 12);
	const rEnt = range(enterpriseRateValues, 10, 260);

	return inputs.map((input, idx) => {
		const hubDistKm = minDistanceToMegaHubKm(input.latitude, input.longitude);
		const hubProximity = clamp(1 - hubDistKm / 420, 0, 1);

		const normRetailPc = normalizeAgainstRange(
			retailPcValues[idx],
			rRetailPc.min,
			rRetailPc.max,
		);
		const normGrdpPc = normalizeAgainstRange(
			input.grdpPc,
			rGrdpPc.min,
			rGrdpPc.max,
		);
		const normDensity = normalizeAgainstRange(
			input.popDensity,
			rDensity.min,
			rDensity.max,
		);
		const normUrban = normalizeAgainstRange(
			input.urbanizationRate,
			rUrban.min,
			rUrban.max,
		);
		const normGrowth = normalizeAgainstRange(
			input.grdpGrowth,
			rGrowth.min,
			rGrowth.max,
		);
		const normEntRate = normalizeAgainstRange(
			enterpriseRateValues[idx],
			rEnt.min,
			rEnt.max,
		);

		const onlinePenetrationPct = Number(
			clamp(
				28 +
					normUrban * 24 +
					normRetailPc * 15 +
					normGrdpPc * 11 +
					hubProximity * 8,
				28,
				86,
			).toFixed(1),
		);

		const infraNorm = clamp(input.infraPoiCount / 8, 0, 1);
		const pilotNorm = clamp(input.retailPilotCount / 2, 0, 1);
		const actorNorm = clamp((input.verifiedActorCount ?? 0) / 4, 0, 1);

		const fulfillmentDensity = Number(
			clamp(
				1.2 +
					infraNorm * 4.8 +
					normEntRate * 4.4 +
					hubProximity * 2.6 +
					pilotNorm * 1.8,
				1.2,
				14.8,
			).toFixed(1),
		);

		const rawSlaHours =
			14 + (1 - hubProximity) * 26 + (1 - infraNorm) * 8 + (1 - normUrban) * 6;
		const deliverySlaHours = Math.round(clamp(rawSlaHours, 12, 54));
		const slaTier: SlaTier =
			deliverySlaHours <= 24 ? "24h" : deliverySlaHours <= 36 ? "36h" : "48h";

		const demandScore = Math.round(
			clamp(
				(normRetailPc * 0.34 +
					normGrdpPc * 0.28 +
					normDensity * 0.2 +
					normGrowth * 0.18) *
					100,
				10,
				99,
			),
		);

		const fulfillmentSaturation = clamp(
			(fulfillmentDensity - 1.2) / (14.8 - 1.2),
			0,
			1,
		);
		const competitionDensity = Math.round(
			clamp(
				(fulfillmentSaturation * 0.4 +
					normEntRate * 0.28 +
					pilotNorm * 0.2 +
					actorNorm * 0.12) *
					100,
				8,
				98,
			),
		);

		const whitespaceScore = Math.round(
			clamp(demandScore * 0.62 + (100 - competitionDensity) * 0.38, 10, 99),
		);

		const whitespaceTier: WhitespaceTier =
			demandScore >= 52 && competitionDensity <= 52
				? "blue_ocean"
				: demandScore >= 58 && competitionDensity > 52
					? "contested_core"
					: demandScore >= 38 && whitespaceScore >= 55
						? "emerging_gap"
						: "monitor";

		return {
			geoId: input.geoId,
			code: input.code,
			name: input.name,
			onlinePenetrationPct,
			fulfillmentDensity,
			deliverySlaHours,
			slaTier,
			demandScore,
			competitionDensity,
			whitespaceScore,
			whitespaceTier,
		};
	});
}

export function computeProvinceEcommerceMetrics({
	baseLayers,
	provinces,
	infrastructure,
}: {
	baseLayers: readonly StatisticalLayer[];
	provinces: readonly Geography[];
	infrastructure: InfrastructureLayer | null;
}): ProvinceEcommerceMetrics[] {
	const layerMap = new Map<string, StatisticalLayer>();
	for (const layer of baseLayers) {
		if (!layerMap.has(layer.indicator)) {
			layerMap.set(layer.indicator, layer);
		}
	}

	const infraCounts = new Map<string, number>();
	for (const feature of infrastructure?.points.features ?? []) {
		const geoId = feature.properties.geoId;
		if (geoId) {
			infraCounts.set(geoId, (infraCounts.get(geoId) ?? 0) + 1);
		}
	}
	const pilotCounts = retailPilotCountsByProvince();

	const inputs: ProvinceSignalInput[] = provinces
		.filter((place) => place.level === "province")
		.map((place) => ({
			geoId: place.id,
			code: place.code,
			name: place.displayName,
			latitude: place.latitude,
			longitude: place.longitude,
			popAvg: layerMap.get("POP_AVG")?.values[place.id] ?? null,
			popDensity: layerMap.get("POP_DENSITY")?.values[place.id] ?? null,
			retailTotal: layerMap.get("RETAIL_TOTAL")?.values[place.id] ?? null,
			retailPerCapita:
				layerMap.get("RETAIL_PER_CAPITA")?.values[place.id] ?? null,
			urbanizationRate:
				layerMap.get("URBANIZATION_RATE")?.values[place.id] ?? null,
			grdpPc: layerMap.get("GRDP_PC")?.values[place.id] ?? null,
			grdpGrowth: layerMap.get("GRDP_GROWTH")?.values[place.id] ?? null,
			enterprisesNew: layerMap.get("ENTERPRISES_NEW")?.values[place.id] ?? null,
			infraPoiCount: infraCounts.get(place.id) ?? 0,
			retailPilotCount: pilotCounts.get(place.code) ?? 0,
		}));

	return scoreProvinceEcommerceBatch(inputs);
}

const ECOM_LAYER_META: Record<
	EcommerceIndicatorCode,
	{ label: string; unit: string; definition: string }
> = {
	ECOM_PENETRATION: {
		label: "E-commerce shopping penetration (indicative)",
		unit: "%",
		definition:
			"Estimated share of consumer demand transacting through e-commerce and social commerce channels.",
	},
	FULFILLMENT_COVERAGE: {
		label: "Fulfillment & post-office density",
		unit: "points/100k",
		definition:
			"Estimated last-mile pick-up points, fulfillment centers, and logistics nodes per 100,000 residents.",
	},
	DELIVERY_SLA_HOURS: {
		label: "Estimated delivery SLA (hours, lower is faster)",
		unit: "hours",
		definition:
			"Estimated standard parcel delivery lead time from national fulfillment mega-hubs (Hà Nội, Đà Nẵng, TP.HCM); lower hours indicate faster last-mile fulfillment (≤24h tier).",
	},
	MARKET_WHITESPACE: {
		label: "Market White-space Index (high demand / low rivalry)",
		unit: "score/100",
		definition:
			"Composite index highlighting provinces where purchasing power outpaces existing retail and fulfillment competition.",
	},
};

const ECOM_METHOD =
	"Derived deterministically from NSO socio-economic indicators, mega-hub haversine distance, published infrastructure POIs, and pilot retail benchmarks.";
const ECOM_LIMITATIONS =
	"Indicative planning index synthesized for e-commerce market-entry screening; validate last-mile SLA with carrier quotes.";

export function buildEcommerceAndWhitespaceLayers({
	baseLayers,
	provinces,
	infrastructure,
}: {
	baseLayers: readonly StatisticalLayer[];
	provinces: readonly Geography[];
	infrastructure: InfrastructureLayer | null;
}): StatisticalLayer[] {
	if (baseLayers.length === 0 || provinces.length === 0) return [];
	const anchor =
		baseLayers.find((item) => item.indicator === "RETAIL_TOTAL") ??
		baseLayers.find((item) => item.indicator === "POP_AVG") ??
		baseLayers[0];
	if (!anchor) return [];

	const metrics = computeProvinceEcommerceMetrics({
		baseLayers,
		provinces,
		infrastructure,
	});
	if (metrics.length === 0) return [];

	const extractValue = (
		item: ProvinceEcommerceMetrics,
		code: EcommerceIndicatorCode,
	): number => {
		switch (code) {
			case "ECOM_PENETRATION":
				return item.onlinePenetrationPct;
			case "FULFILLMENT_COVERAGE":
				return item.fulfillmentDensity;
			case "DELIVERY_SLA_HOURS":
				return item.deliverySlaHours;
			case "MARKET_WHITESPACE":
				return item.whitespaceScore;
		}
	};

	return ECOMMERCE_INDICATOR_CODES.map((code) => {
		const meta = ECOM_LAYER_META[code];
		const values: Record<string, number | null> = {};
		const valueDetails: NonNullable<StatisticalLayer["valueDetails"]> = {};

		for (const item of metrics) {
			values[item.geoId] = extractValue(item, code);
			valueDetails[item.geoId] = {
				quality: "supported",
				missingReason: null,
				method: ECOM_METHOD,
				limitations: ECOM_LIMITATIONS,
			};
		}

		return {
			id: `ecom-derived::${code}`,
			indicator: code,
			label: meta.label,
			definition: meta.definition,
			geographyVersion: anchor.geographyVersion,
			period: anchor.period,
			periodStart: anchor.periodStart,
			periodEnd: anchor.periodEnd,
			unit: meta.unit,
			scope: "province",
			limitations: ECOM_LIMITATIONS,
			method: ECOM_METHOD,
			dataset: anchor.dataset,
			values,
			valueDetails,
		};
	});
}
