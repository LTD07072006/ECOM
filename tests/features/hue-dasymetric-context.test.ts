import { describe, expect, test } from "bun:test";
import {
	DASYMETRIC_PREVIEW_VERSION,
	estimateDasymetricCirclePopulation,
	getWardDasymetricGrid,
} from "../../src/features/hue/dasymetric-population";
import {
	campusesForWards,
	HUE_CITY_MACRO,
	HUE_ENTERPRISE_DENOMINATORS,
	HUE_TOURISM_SEASONALITY,
	HUE_UNIVERSITY_CLUSTERS,
	HUE_UNIVERSITY_ENROLLMENT_CITATIONS,
	MACRO_CONTEXT_DISCLAIMER,
} from "../../src/features/hue/hue-ward-context";
import type { Data } from "../../src/features/hue/model";

function makeSquareWard(
	code: string,
	name: string,
	population: number,
	minLon: number,
	minLat: number,
	maxLon: number,
	maxLat: number,
): GeoJSON.Feature {
	return {
		type: "Feature",
		properties: { code, id: code, name, population },
		geometry: {
			type: "Polygon",
			coordinates: [
				[
					[minLon, minLat],
					[maxLon, minLat],
					[maxLon, maxLat],
					[minLon, maxLat],
					[minLon, minLat],
				],
			],
		},
	};
}

function makeRoad(
	id: string,
	kind: string,
	coords: [number, number][],
	alley = false,
): GeoJSON.Feature {
	return {
		type: "Feature",
		properties: { id, kind, alley },
		geometry: {
			type: "LineString",
			coordinates: coords,
		},
	};
}

function makePoi(id: string, lon: number, lat: number): GeoJSON.Feature {
	return {
		type: "Feature",
		properties: { id, kind: "cafe", name: `POI ${id}` },
		geometry: {
			type: "Point",
			coordinates: [lon, lat],
		},
	};
}

describe("dasymetric-population", () => {
	test("exports preview formula version", () => {
		expect(DASYMETRIC_PREVIEW_VERSION).toBe("hue-dasymetric-pop.v1-preview");
	});

	test("conserves ward population mass within 1e-6 with roads and POIs", () => {
		const ward = makeSquareWard(
			"19789",
			"Phường Thuận Hóa",
			42500,
			107.57,
			16.45,
			107.61,
			16.49,
		);
		const data: Data = {
			wards: { type: "FeatureCollection", features: [ward] },
			roads: {
				type: "FeatureCollection",
				features: [
					makeRoad("way/1", "primary", [
						[107.575, 16.455],
						[107.585, 16.458],
					]),
					makeRoad("way/2", "residential", [
						[107.578, 16.456],
						[107.582, 16.46],
					]),
				],
			},
			pois: {
				type: "FeatureCollection",
				features: [
					makePoi("node/1", 107.576, 16.456),
					makePoi("node/2", 107.577, 16.457),
					makePoi("node/3", 107.578, 16.458),
				],
			},
		};

		const grid = getWardDasymetricGrid(data, ward);
		expect(grid).not.toBeNull();
		if (!grid) throw new Error("expected dasymetric grid");
		expect(grid.fallbackUniform).toBe(false);
		expect(grid.rows).toBeLessThanOrEqual(24);
		expect(grid.cols).toBeLessThanOrEqual(24);

		const totalCellPop = grid.cells.reduce((sum, c) => sum + c.population, 0);
		expect(Math.abs(totalCellPop - 42500)).toBeLessThan(1e-6);

		// Calling estimate covering the whole ward must also conserve total ward pop
		const full = estimateDasymetricCirclePopulation(
			data,
			{ lon: 107.59, lat: 16.47 },
			10,
		);
		expect(full.formulaVersion).toBe(DASYMETRIC_PREVIEW_VERSION);
		expect(full.roadsLoaded).toBe(true);
		expect(Math.abs(full.dasymetricProxy - 42500)).toBeLessThan(1e-6);
		expect(Math.abs(full.uniformProxy - 42500)).toBeLessThan(1e-6);
		expect(Math.abs(full.deltaPeople)).toBeLessThan(1e-6);
	});

	test("suppresses empty/water cells relative to active urban cells", () => {
		const ward = makeSquareWard(
			"19753",
			"Phường Phú Xuân",
			10000,
			107.56,
			16.46,
			107.6,
			16.5,
		);
		const data: Data = {
			wards: { type: "FeatureCollection", features: [ward] },
			roads: {
				type: "FeatureCollection",
				features: [
					makeRoad("way/10", "primary", [
						[107.562, 16.462],
						[107.57, 16.465],
					]),
					makeRoad("way/11", "trunk", [
						[107.563, 16.463],
						[107.568, 16.466],
					]),
				],
			},
			pois: {
				type: "FeatureCollection",
				features: [
					makePoi("node/10", 107.564, 16.463),
					makePoi("node/11", 107.565, 16.464),
				],
			},
		};

		// Active southwest quadrant vs empty northeast quadrant ("water/empty")
		const active = estimateDasymetricCirclePopulation(
			data,
			{ lon: 107.565, lat: 16.464 },
			0.8,
		);
		const empty = estimateDasymetricCirclePopulation(
			data,
			{ lon: 107.595, lat: 16.495 },
			0.8,
		);

		expect(active.dasymetricProxy).toBeGreaterThan(active.uniformProxy);
		expect(active.activeCellShare).toBeGreaterThan(0);
		expect(empty.dasymetricProxy).toBeLessThan(empty.uniformProxy);
		expect(empty.activeCellShare).toBe(0);
		expect(empty.dasymetricProxy).toBeLessThan(active.dasymetricProxy * 0.25);
	});

	test("falls back to uniform weights when roads are missing", () => {
		const ward = makeSquareWard(
			"19815",
			"Phường An Cựu",
			20000,
			107.58,
			16.43,
			107.62,
			16.47,
		);
		const data: Data = {
			wards: { type: "FeatureCollection", features: [ward] },
			pois: {
				type: "FeatureCollection",
				features: [makePoi("node/99", 107.6, 16.45)],
			},
		};

		const grid = getWardDasymetricGrid(data, ward);
		expect(grid?.fallbackUniform).toBe(true);
		const est = estimateDasymetricCirclePopulation(
			data,
			{ lon: 107.6, lat: 16.45 },
			1.2,
		);
		expect(est.roadsLoaded).toBe(false);
		expect(Math.abs(est.deltaPeople)).toBeLessThan(1e-6);
		expect(est.deltaPct).toBe(0);
		expect(est.activeCellShare).toBe(0);
	});
});

describe("hue-ward-context", () => {
	test("filters verified Hue University clusters by ward code", () => {
		expect(HUE_UNIVERSITY_CLUSTERS.map((c) => c.wardCode)).toEqual([
			"19789",
			"19815",
			"19753",
			"19777",
		]);
		expect(campusesForWards([])).toEqual([]);
		expect(campusesForWards(["99999"])).toEqual([]);

		const matched = campusesForWards(["19815", "19777", "19815"]);
		expect(matched.map((c) => c.wardCode)).toEqual(["19815", "19777"]);
		expect(matched[0]?.campuses.some((p) => p.osmId === "way/1044441392")).toBe(
			true,
		);
		expect(matched[1]?.campuses.some((p) => p.osmId === "way/1044441371")).toBe(
			true,
		);
	});

	test("exposes cited enrollment, 2026 macro, seasonality, denominators, and disclaimer", () => {
		expect(HUE_UNIVERSITY_ENROLLMENT_CITATIONS.length).toBe(5);
		for (const c of HUE_UNIVERSITY_ENROLLMENT_CITATIONS) {
			expect(c.sourceUrl.startsWith("https://")).toBe(true);
		}
		expect(HUE_CITY_MACRO.grdpGrowthPct).toBe(10.02);
		expect(HUE_CITY_MACRO.grdpBillionVnd).toBe(101052);
		expect(HUE_CITY_MACRO.grdpPerCapitaUsd).toBe(3500);
		expect(HUE_CITY_MACRO.retailSalesBillionVnd).toBe(78702);
		expect(HUE_CITY_MACRO.newEnterprises).toBe(800);
		expect(HUE_CITY_MACRO.laborForceThousands).toBe(628.52);
		expect(HUE_CITY_MACRO.trainedLaborPct).toBe(35.6);
		for (const source of HUE_CITY_MACRO.sources)
			expect(source.url.startsWith("https://")).toBe(true);

		expect(HUE_TOURISM_SEASONALITY.visitors2026Millions).toBe(7.66);
		expect(HUE_TOURISM_SEASONALITY.revenue2026BillionVnd).toBe(20000);
		expect(HUE_TOURISM_SEASONALITY.floodEvent2025.floodedWards).toBe(32);
		expect(HUE_TOURISM_SEASONALITY.floodEvent2025.totalWards).toBe(40);

		expect(
			HUE_UNIVERSITY_CLUSTERS.flatMap((c) => c.campuses).some(
				(p) => p.osmId === "way/1222236727",
			),
		).toBe(false);
		expect(
			HUE_ENTERPRISE_DENOMINATORS.sampleOverture +
				HUE_ENTERPRISE_DENOMINATORS.sampleOsm,
		).toBe(HUE_ENTERPRISE_DENOMINATORS.samplePointsTotal);
		expect(HUE_ENTERPRISE_DENOMINATORS.samplePointsTotal).toBe(772);
		expect(HUE_ENTERPRISE_DENOMINATORS.reviewExcluded).toBe(179);
		expect(HUE_ENTERPRISE_DENOMINATORS.verifiedBusinessCount).toBe(38);
		expect(HUE_ENTERPRISE_DENOMINATORS.individualEstablishments2021).toBe(
			53751,
		);
		expect(HUE_ENTERPRISE_DENOMINATORS.taxManagedHouseholdsMin).toBe(20300);
		expect(HUE_ENTERPRISE_DENOMINATORS.boundaryAreaDriftCaveat.wardCode).toBe(
			"20101",
		);
		expect(HUE_TOURISM_SEASONALITY.sources.length).toBeGreaterThanOrEqual(2);

		expect(MACRO_CONTEXT_DISCLAIMER.vi.length).toBeGreaterThan(20);
		expect(MACRO_CONTEXT_DISCLAIMER.en.length).toBeGreaterThan(20);
	});
});
