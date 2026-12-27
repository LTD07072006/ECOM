/**
 * Pure helper summarizing the 6 `/hue` map layers: dynamic counts from loaded
 * GeoJSON (`raw`, `filtered`, `drawn`), honest loading/failed/missing states
 * (never coercing absent data to `0`), zoom-gate thresholds, metadata
 * (unit/source/period), and dynamic reconciliation across POIs, cafés,
 * companies/establishments, and ward population records.
 *
 * No React, no DOM, zero hardcoded counts.
 */
import type { HiddenLayerReason } from "./hue-display-policy";
import type { Data, Dataset, Layer } from "./model";
import { companyEvidenceTier, pointProperties } from "./points";
import {
	wemapCompanyClusterZoom,
	wemapCompanyPinZoom,
	wemapLabelZoom,
	wemapPinZoom,
} from "./wemap-map";
import type { LoadMap } from "./workspace-data";
import { layerKeys } from "./workspace-search";

export type LayerOverviewState =
	| "loading"
	| "failed"
	| "missing"
	| "hidden"
	| "zoom-gated"
	| "active";

export type LocalizedText = { vi: string; en: string };

export type LayerOverviewItem = {
	layer: Layer;
	dataset: Dataset;
	totalCount: number | null;
	visibleCount: number | null;
	/** Present for `pois`: count of named POI rows in `raw.pois`. */
	namedCount?: number | null;
	unit: LocalizedText;
	source: LocalizedText;
	period: LocalizedText;
	state: LayerOverviewState;
	hiddenReason?: HiddenLayerReason;
	minZoom?: number;
	pinZoom?: number;
	labelZoom?: number;
	labelsVisible?: boolean;
};

export type LayerOverviewReconciliation = {
	cafeNamed: number | null;
	cafeTotal: number | null;
	cafeUnnamed: number | null;
	poiNamed: number | null;
	poiTotal: number | null;
	companiesTotal: number | null;
	companiesSample: number | null;
	companiesVerified: number | null;
	companiesReference: number | null;
	companiesReview: number | null;
	populationPopulatedWards: number | null;
	populationTotalWards: number | null;
};

export type LayerOverviewSummary = {
	items: LayerOverviewItem[];
	byLayer: Record<Layer, LayerOverviewItem>;
	reconciliation: LayerOverviewReconciliation;
};

export type BuildLayerOverviewInput = {
	raw: Data;
	filtered?: Data;
	drawn?: Data;
	loads?: LoadMap;
	effectiveVisible: Record<Layer, boolean>;
	hiddenReasons?: Partial<Record<Layer, HiddenLayerReason>>;
	zoom: number;
};

type LayerMeta = {
	dataset: Dataset;
	unit: LocalizedText;
	source: LocalizedText;
	period: LocalizedText;
	minZoom?: number;
	pinZoom?: number;
	labelZoom?: number;
};

const LAYER_META: Record<Layer, LayerMeta> = {
	city: {
		dataset: "city",
		unit: { vi: "đường bao", en: "outline" },
		source: {
			vi: "OCHA COD-AB (hợp 40 đơn vị)",
			en: "OCHA COD-AB (40-unit union)",
		},
		period: { vi: "18/02/2026", en: "18/02/2026" },
	},
	wards: {
		dataset: "wards",
		unit: { vi: "phường/xã", en: "wards/communes" },
		source: { vi: "OCHA COD-AB, HDX", en: "OCHA COD-AB, HDX" },
		period: { vi: "18/02/2026", en: "18/02/2026" },
		labelZoom: wemapLabelZoom.wards,
	},
	roads: {
		dataset: "roads",
		unit: { vi: "đoạn đường", en: "road segments" },
		source: { vi: "OpenStreetMap / HOT", en: "OpenStreetMap / HOT" },
		period: { vi: "03/12/2026", en: "03/12/2026" },
		labelZoom: wemapLabelZoom.streets,
	},
	pois: {
		dataset: "pois",
		unit: { vi: "điểm dịch vụ", en: "POIs" },
		source: { vi: "OpenStreetMap / HOT", en: "OpenStreetMap / HOT" },
		period: { vi: "03/12/2026", en: "03/12/2026" },
		minZoom: wemapPinZoom,
		labelZoom: wemapLabelZoom.points,
	},
	population: {
		dataset: "wards",
		unit: { vi: "đơn vị có dân số", en: "populated wards" },
		source: { vi: "Hồ sơ hành chính", en: "Admin profile records" },
		period: { vi: "Hồ sơ 2026", en: "2026 records" },
	},
	companies: {
		dataset: "companies",
		unit: { vi: "cơ sở", en: "sites" },
		source: {
			vi: "Overture Places + OSM + VietQR/GDT",
			en: "Overture Places + OSM + VietQR/GDT",
		},
		period: { vi: "18/11–03/12/2026", en: "18/11–03/12/2026" },
		minZoom: wemapCompanyClusterZoom,
		pinZoom: wemapCompanyPinZoom,
		labelZoom: wemapLabelZoom.companies,
	},
};

function hasValidPopulation(feature: GeoJSON.Feature): boolean {
	const raw = (feature.properties ?? {}) as Record<string, unknown>;
	return (
		typeof raw.population === "number" &&
		Number.isFinite(raw.population) &&
		raw.population >= 0
	);
}

function countPopulatedWards(
	collection: GeoJSON.FeatureCollection | undefined,
): number {
	if (!collection) return 0;
	let count = 0;
	for (const feature of collection.features) {
		if (hasValidPopulation(feature)) count += 1;
	}
	return count;
}

function computeReconciliation(
	raw: Data,
	loads: LoadMap | undefined,
): LayerOverviewReconciliation {
	const poisReady =
		loads?.pois?.status !== "loading" &&
		loads?.pois?.status !== "failed" &&
		Boolean(raw.pois);
	let poiNamed: number | null = null;
	let poiTotal: number | null = null;
	let cafeNamed: number | null = null;
	let cafeTotal: number | null = null;
	let cafeUnnamed: number | null = null;

	if (poisReady && raw.pois) {
		let totalPois = 0;
		let namedPois = 0;
		let totalCafes = 0;
		let namedCafes = 0;
		for (const feature of raw.pois.features) {
			const props = pointProperties(feature);
			totalPois += 1;
			const hasName = props.name !== "";
			if (hasName) namedPois += 1;
			if (props.kind === "cafe") {
				totalCafes += 1;
				if (hasName) namedCafes += 1;
			}
		}
		poiTotal = totalPois;
		poiNamed = namedPois;
		cafeTotal = totalCafes;
		cafeNamed = namedCafes;
		cafeUnnamed = totalCafes - namedCafes;
	}

	const companiesReady =
		loads?.companies?.status !== "loading" &&
		loads?.companies?.status !== "failed" &&
		Boolean(raw.companies);
	let companiesTotal: number | null = null;
	let companiesSample: number | null = null;
	let companiesVerified: number | null = null;
	let companiesReference: number | null = null;
	let companiesReview: number | null = null;

	if (companiesReady && raw.companies) {
		let verified = 0;
		let reference = 0;
		let review = 0;
		for (const feature of raw.companies.features) {
			const tier = companyEvidenceTier(feature);
			if (tier === "verified-business") verified += 1;
			else if (tier === "reference") reference += 1;
			else review += 1;
		}
		companiesVerified = verified;
		companiesReference = reference;
		companiesReview = review;
		companiesSample = verified + reference;
		companiesTotal = verified + reference + review;
	}

	const wardsReady =
		loads?.wards?.status !== "loading" &&
		loads?.wards?.status !== "failed" &&
		Boolean(raw.wards);
	const populationTotalWards =
		wardsReady && raw.wards ? raw.wards.features.length : null;
	const populationPopulatedWards =
		wardsReady && raw.wards ? countPopulatedWards(raw.wards) : null;

	return {
		cafeNamed,
		cafeTotal,
		cafeUnnamed,
		poiNamed,
		poiTotal,
		companiesTotal,
		companiesSample,
		companiesVerified,
		companiesReference,
		companiesReview,
		populationPopulatedWards,
		populationTotalWards,
	};
}

/**
 * Builds the ordered 6-layer overview and dynamic reconciliation summary from
 * loaded GeoJSON datasets, active visibility policy, and current camera zoom.
 */
export function buildLayerOverview({
	raw,
	filtered,
	drawn,
	loads,
	effectiveVisible,
	hiddenReasons,
	zoom,
}: BuildLayerOverviewInput): LayerOverviewSummary {
	const reconciliation = computeReconciliation(raw, loads);
	const finiteZoom = Number.isFinite(zoom) ? zoom : Number.NaN;
	const byLayer = {} as Record<Layer, LayerOverviewItem>;

	const items: LayerOverviewItem[] = layerKeys.map((layer) => {
		const meta = LAYER_META[layer];
		const loadState = loads?.[meta.dataset];
		const rawCollection = raw[meta.dataset];
		const reason = hiddenReasons?.[layer];
		const labelsVisible =
			meta.labelZoom !== undefined && Number.isFinite(finiteZoom)
				? finiteZoom >= meta.labelZoom
				: undefined;

		let state: LayerOverviewState;
		let totalCount: number | null = null;
		let visibleCount: number | null = null;
		let resolvedNamedCount: number | null | undefined =
			layer === "pois" ? null : undefined;

		if (loadState?.status === "loading") {
			state = "loading";
		} else if (loadState?.status === "failed") {
			state = "failed";
		} else if (!rawCollection) {
			state = "missing";
		} else {
			const activeCollection =
				drawn?.[meta.dataset] ?? filtered?.[meta.dataset] ?? rawCollection;

			if (layer === "population") {
				totalCount = countPopulatedWards(rawCollection);
				visibleCount = countPopulatedWards(activeCollection);
			} else {
				totalCount = rawCollection.features.length;
				visibleCount = activeCollection.features.length;
			}

			if (layer === "pois") {
				resolvedNamedCount = reconciliation.poiNamed;
			}

			if (!effectiveVisible[layer]) {
				state = "hidden";
			} else if (
				reason === "zoom-threshold" ||
				(meta.minZoom !== undefined &&
					Number.isFinite(finiteZoom) &&
					finiteZoom < meta.minZoom)
			) {
				state = "zoom-gated";
			} else {
				state = "active";
			}
		}

		const item: LayerOverviewItem = {
			layer,
			dataset: meta.dataset,
			totalCount,
			visibleCount,
			...(resolvedNamedCount !== undefined
				? { namedCount: resolvedNamedCount }
				: {}),
			unit: meta.unit,
			source: meta.source,
			period: meta.period,
			state,
			...(reason ? { hiddenReason: reason } : {}),
			...(meta.minZoom !== undefined ? { minZoom: meta.minZoom } : {}),
			...(meta.pinZoom !== undefined ? { pinZoom: meta.pinZoom } : {}),
			...(meta.labelZoom !== undefined ? { labelZoom: meta.labelZoom } : {}),
			...(labelsVisible !== undefined ? { labelsVisible } : {}),
		};
		byLayer[layer] = item;
		return item;
	});

	return { items, byLayer, reconciliation };
}
