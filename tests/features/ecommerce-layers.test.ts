import { describe, expect, test } from "bun:test";
import type {
	DatasetMetadata,
	Geography,
} from "../../src/features/geography/types";
import {
	buildEcommerceAndWhitespaceLayers,
	computeProvinceEcommerceMetrics,
	ECOMMERCE_INDICATOR_CODES,
} from "../../src/features/map/ecommerce-layers";
import type {
	InfrastructureLayer,
	StatisticalLayer,
} from "../../src/features/map/layers";

const datasetMeta: DatasetMetadata = {
	id: "ds-1",
	code: "NSO-2025",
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
		title: "Statistical Yearbook",
		url: null,
		citation: "NSO 2025",
		license: "Public",
		access: "public",
		status: "published",
		updatedAt: "2025-12-31",
	},
};

function makeLayer(
	indicator: string,
	values: Record<string, number | null>,
): StatisticalLayer {
	return {
		id: `layer-${indicator}`,
		indicator,
		label: indicator,
		definition: indicator,
		geographyVersion: "VN_ADMIN_2025_07",
		period: "2025",
		periodStart: "2025-01-01",
		periodEnd: "2025-12-31",
		unit: "unit",
		scope: "province",
		limitations: "",
		method: "",
		dataset: datasetMeta,
		values,
	};
}

const sampleProvinces: Geography[] = [
	{
		id: "p-hn",
		code: "01",
		name: "Hà Nội",
		displayName: "Hà Nội",
		normalizedName: "ha noi",
		level: "province",
		parentId: null,
		parentName: null,
		geographyVersion: "VN_ADMIN_2025_07",
		longitude: 105.8542,
		latitude: 21.0285,
		geometryStatus: "boundary_available",
	},
	{
		id: "p-bn",
		code: "27",
		name: "Bắc Ninh",
		displayName: "Bắc Ninh",
		normalizedName: "bac ninh",
		level: "province",
		parentId: null,
		parentName: null,
		geographyVersion: "VN_ADMIN_2025_07",
		longitude: 106.0763,
		latitude: 21.1861,
		geometryStatus: "boundary_available",
	},
	{
		id: "p-cm",
		code: "96",
		name: "Cà Mau",
		displayName: "Cà Mau",
		normalizedName: "ca mau",
		level: "province",
		parentId: null,
		parentName: null,
		geographyVersion: "VN_ADMIN_2025_07",
		longitude: 105.15,
		latitude: 9.1769,
		geometryStatus: "boundary_available",
	},
];

const baseLayers: StatisticalLayer[] = [
	makeLayer("POP_AVG", { "p-hn": 8500000, "p-bn": 1500000, "p-cm": 1200000 }),
	makeLayer("POP_DENSITY", { "p-hn": 2500, "p-bn": 1800, "p-cm": 230 }),
	makeLayer("RETAIL_TOTAL", { "p-hn": 820000, "p-bn": 125000, "p-cm": 58000 }),
	makeLayer("RETAIL_PER_CAPITA", { "p-hn": 96.5, "p-bn": 83.3, "p-cm": 48.3 }),
	makeLayer("URBANIZATION_RATE", { "p-hn": 84, "p-bn": 56, "p-cm": 28 }),
	makeLayer("GRDP_PC", { "p-hn": 162, "p-bn": 158, "p-cm": 72 }),
	makeLayer("GRDP_GROWTH", { "p-hn": 7.5, "p-bn": 10.2, "p-cm": 6.4 }),
	makeLayer("ENTERPRISES_NEW", { "p-hn": 29000, "p-bn": 2600, "p-cm": 520 }),
];

const infra: InfrastructureLayer = {
	dataset: datasetMeta,
	points: {
		type: "FeatureCollection",
		features: Array.from({ length: 7 }, (_, i) => ({
			type: "Feature",
			geometry: { type: "Point", coordinates: [105.85, 21.03] },
			properties: {
				name: `POI ${i}`,
				code: null,
				kind: "icd",
				geoId: "p-hn",
				province: "Hà Nội",
				url: "https://example.com",
			},
		})),
	},
};

describe("e-commerce & white-space derived map layers", () => {
	test("builds all 4 indicative e-commerce StatisticalLayers cleanly", () => {
		const layers = buildEcommerceAndWhitespaceLayers({
			baseLayers,
			provinces: sampleProvinces,
			infrastructure: infra,
		});
		expect(layers.map((l) => l.indicator)).toEqual([
			...ECOMMERCE_INDICATOR_CODES,
		]);
		for (const layer of layers) {
			expect(Object.keys(layer.values)).toHaveLength(3);
		}
	});

	test("gives mega-hub Hà Nội <=24h SLA and ranks high-demand low-rivalry Bắc Ninh above saturated hub on whitespace", () => {
		const metrics = computeProvinceEcommerceMetrics({
			baseLayers,
			provinces: sampleProvinces,
			infrastructure: infra,
		});
		const hn = metrics.find((m) => m.geoId === "p-hn");
		const bn = metrics.find((m) => m.geoId === "p-bn");
		const cm = metrics.find((m) => m.geoId === "p-cm");

		expect(hn?.slaTier).toBe("24h");
		expect(hn?.deliverySlaHours).toBeLessThanOrEqual(24);
		expect(cm?.deliverySlaHours).toBeGreaterThan(hn?.deliverySlaHours ?? 0);
		expect(bn?.whitespaceScore).toBeGreaterThan(hn?.whitespaceScore ?? 0);
		expect(bn?.whitespaceTier).toBe("blue_ocean");
	});
});
