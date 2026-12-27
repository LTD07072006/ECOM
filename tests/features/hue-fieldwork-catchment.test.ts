import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Data } from "../../src/features/hue/model";
import { Fieldwork } from "../../src/features/hue/studies/Fieldwork";
import {
	computeFieldworkCatchment,
	FIELDWORK_CATCHMENT_MINUTES,
	type FieldworkCatchmentResult,
} from "../../src/features/hue/studies/fieldwork-catchment";
import type { StudyProps } from "../../src/features/hue/studies/study";

const root = join(import.meta.dir, "../..");

function readGeoJson(relPath: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(root, relPath), "utf8"),
	) as GeoJSON.FeatureCollection;
}

const realRoads = readGeoJson("public/hue/roads.geojson");
const realPois = readGeoJson("public/hue/pois.geojson");
const realCompanies = readGeoJson("public/hue/companies.geojson");

const fullData: Data = {
	city: { type: "FeatureCollection", features: [] },
	wards: { type: "FeatureCollection", features: [] },
	roads: realRoads,
	pois: realPois,
	companies: realCompanies,
};

const NORTH_BANK_PHU_XUAN = { lon: 107.578, lat: 16.472 };
const SOUTH_BANK_THUAN_HOA = { lon: 107.5933372, lat: 16.4694958 };

function expectExactRingPartition(result: FieldworkCatchmentResult) {
	const [r5, r10, r15] = result.rings;
	expect(result.rings.map((r) => r.minutes)).toEqual([
		...FIELDWORK_CATCHMENT_MINUTES,
	]);

	for (const key of ["competitors", "schools", "companies"] as const) {
		expect(r5.incremental[key]).toBeGreaterThanOrEqual(0);
		expect(r10.incremental[key]).toBeGreaterThanOrEqual(0);
		expect(r15.incremental[key]).toBeGreaterThanOrEqual(0);

		expect(r5.cumulative[key]).toBe(r5.incremental[key]);
		expect(r10.cumulative[key]).toBe(
			r5.incremental[key] + r10.incremental[key],
		);
		expect(r15.cumulative[key]).toBe(
			r5.incremental[key] + r10.incremental[key] + r15.incremental[key],
		);
		expect(
			r5.incremental[key] + r10.incremental[key] + r15.incremental[key],
		).toBe(result.total15[key]);
		expect(r15.cumulative[key]).toBe(result.total15[key]);
	}
}

describe("F05 · Fieldwork walking catchment (5 / 10 / 15 min at 4.5 km/h)", () => {
	test("North bank (Phú Xuân) computes walking-network rings with exact zero-double-count totals", () => {
		const result = computeFieldworkCatchment(
			fullData,
			NORTH_BANK_PHU_XUAN,
			"cafe",
		);
		expect(result.mode).toBe("walking-network");
		expect(result.speedKmh).toBe(4.5);
		expect(result.fallbackReason).toBeNull();
		expect(result.fallbackNotice).toBeNull();

		for (const ring of result.rings) {
			expect(ring.geometry).not.toBeNull();
			expect(
				ring.geometry?.type === "Polygon" ||
					ring.geometry?.type === "MultiPolygon",
			).toBe(true);
			expect(ring.areaKm2).toBeGreaterThan(0);
		}
		expect(result.rings[1].areaKm2).toBeGreaterThan(result.rings[0].areaKm2);
		expect(result.rings[2].areaKm2).toBeGreaterThan(result.rings[1].areaKm2);

		expectExactRingPartition(result);
		expect(result.total15.competitors).toBeGreaterThan(0);
	});

	test("South bank (Thuận Hóa) computes walking-network rings with exact zero-double-count totals", () => {
		const result = computeFieldworkCatchment(
			fullData,
			SOUTH_BANK_THUAN_HOA,
			"cafe",
		);
		expect(result.mode).toBe("walking-network");
		expect(result.speedKmh).toBe(4.5);
		expect(result.fallbackReason).toBeNull();
		expect(result.fallbackNotice).toBeNull();

		for (const ring of result.rings) {
			expect(ring.geometry).not.toBeNull();
			expect(ring.areaKm2).toBeGreaterThan(0);
		}
		expect(result.rings[1].areaKm2).toBeGreaterThan(result.rings[0].areaKm2);
		expect(result.rings[2].areaKm2).toBeGreaterThan(result.rings[1].areaKm2);

		expectExactRingPartition(result);
		expect(result.total15.competitors).toBeGreaterThan(0);
	});

	test("missing or empty roads falls back to 375 / 750 / 1125 m rings with notice and exact totals", () => {
		for (const emptyRoads of [
			undefined,
			{ type: "FeatureCollection" as const, features: [] },
		]) {
			const result = computeFieldworkCatchment(
				{
					roads: emptyRoads,
					pois: realPois,
					companies: realCompanies,
				},
				SOUTH_BANK_THUAN_HOA,
				"cafe",
			);
			expect(result.mode).toBe("radius-fallback");
			expect(result.speedKmh).toBe(4.5);
			expect(result.fallbackReason).toBe("roads_missing");
			expect(result.fallbackNotice).not.toBeNull();
			expect(result.fallbackNotice?.vi.length).toBeGreaterThan(10);
			expect(result.fallbackNotice?.en.length).toBeGreaterThan(10);
			expect(result.rings.map((r) => r.radiusM)).toEqual([375, 750, 1125]);
			expect(result.bridgesCrossed).toEqual([]);

			for (const ring of result.rings) {
				expect(ring.geometry?.type).toBe("Polygon");
				expect(ring.areaKm2).toBeGreaterThan(0);
			}

			expectExactRingPartition(result);
			expect(result.total15.competitors).toBeGreaterThan(0);
		}
	});

	test("deduplicates POIs and sample companies by ID and excludes review-only companies", () => {
		const syntheticData: Pick<Data, "roads" | "pois" | "companies"> = {
			roads: undefined,
			pois: {
				type: "FeatureCollection",
				features: [
					{
						type: "Feature",
						properties: { id: "poi/1", name: "Cafe A", kind: "cafe" },
						geometry: { type: "Point", coordinates: [107.5934, 16.4695] },
					},
					{
						type: "Feature",
						properties: { id: "poi/1", name: "Cafe A dup", kind: "cafe" },
						geometry: { type: "Point", coordinates: [107.5934, 16.4695] },
					},
					{
						type: "Feature",
						properties: { id: "poi/school", name: "School A", kind: "school" },
						geometry: { type: "Point", coordinates: [107.5935, 16.4695] },
					},
				],
			},
			companies: {
				type: "FeatureCollection",
				features: [
					{
						type: "Feature",
						properties: { id: "co/1", name: "Sample Co", sample: true },
						geometry: { type: "Point", coordinates: [107.5934, 16.4695] },
					},
					{
						type: "Feature",
						properties: { id: "co/1", name: "Sample Co dup", sample: true },
						geometry: { type: "Point", coordinates: [107.5934, 16.4695] },
					},
					{
						type: "Feature",
						properties: { id: "co/review", name: "Review Co", sample: false },
						geometry: { type: "Point", coordinates: [107.5934, 16.4695] },
					},
				],
			},
		};

		const result = computeFieldworkCatchment(
			syntheticData,
			SOUTH_BANK_THUAN_HOA,
			"cafe",
		);
		expect(result.total15.competitors).toBe(1);
		expect(result.total15.schools).toBe(1);
		expect(result.total15.companies).toBe(1);
		expectExactRingPartition(result);
	});

	test("Fieldwork SSR renders the walking catchment card cleanly in VI and EN", () => {
		const baseProps: StudyProps = {
			locale: "vi",
			onlineBasemap: false,
			data: {
				city: { type: "FeatureCollection", features: [] },
				wards: { type: "FeatureCollection", features: [] },
				roads: { type: "FeatureCollection", features: [] },
				pois: { type: "FeatureCollection", features: [] },
				companies: { type: "FeatureCollection", features: [] },
			},
			scope: {
				wards: [],
				centers: [SOUTH_BANK_THUAN_HOA],
				industry: "cafe",
				radiusKm: 0.5,
			},
			update: () => {},
			loadRoads: () => {},
		};

		const viHtml = renderToStaticMarkup(createElement(Fieldwork, baseProps));
		expect(viHtml).toContain("fieldwork-catchment-card");
		expect(viHtml).toContain("Vùng đi bộ (4,5 km/h)");
		expect(viHtml).toContain('data-catchment-mode="radius-fallback"');
		expect(viHtml).toContain("0–5 phút");
		expect(viHtml).toContain("Cơ sở kinh doanh");
		expect(viHtml).toContain("≤15 phút (tổng)");
		expect(viHtml).toContain("Tải lớp đường");

		const enHtml = renderToStaticMarkup(
			createElement(Fieldwork, { ...baseProps, locale: "en" }),
		);
		expect(enHtml).toContain("Walking catchment (4.5 km/h)");
		expect(enHtml).toContain("0–5 min");
		expect(enHtml).toContain("≤15 min (total)");
	});

	test("exposes poisLoaded/companiesLoaded as false and renders em-dash when layers are undefined", () => {
		const unloaded = computeFieldworkCatchment(
			{ roads: undefined, pois: undefined, companies: undefined },
			SOUTH_BANK_THUAN_HOA,
			"cafe",
		);
		expect(unloaded.poisLoaded).toBe(false);
		expect(unloaded.companiesLoaded).toBe(false);

		const loaded = computeFieldworkCatchment(
			fullData,
			SOUTH_BANK_THUAN_HOA,
			"cafe",
		);
		expect(loaded.poisLoaded).toBe(true);
		expect(loaded.companiesLoaded).toBe(true);

		const html = renderToStaticMarkup(
			createElement(Fieldwork, {
				locale: "vi",
				onlineBasemap: false,
				data: {
					city: { type: "FeatureCollection", features: [] },
					wards: { type: "FeatureCollection", features: [] },
					roads: undefined,
					pois: undefined,
					companies: undefined,
				},
				scope: {
					wards: [],
					centers: [SOUTH_BANK_THUAN_HOA],
					industry: "cafe",
					radiusKm: 0.5,
				},
				update: () => {},
				loadRoads: () => {},
			}),
		);
		const tableStart = html.indexOf("fieldwork-catchment-table");
		const tableEnd = html.indexOf("</table>", tableStart);
		expect(tableStart).toBeGreaterThan(-1);
		expect(tableEnd).toBeGreaterThan(tableStart);
		const tableHtml = html.slice(tableStart, tableEnd);
		const dashMatches = tableHtml.match(/<td>—<\/td>/g) ?? [];
		expect(dashMatches.length).toBe(12);
	});
});
