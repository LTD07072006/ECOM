import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Data } from "../../src/features/hue/model";
import type { Coordinates } from "../../src/features/hue/points";
import { Customers } from "../../src/features/hue/studies/Customers";
import { nearestCompetitors } from "../../src/features/hue/studies/customers-analysis";
import {
	buildMarketGapAnalysis,
	marketGapGroups,
	marketGapReasonLabel,
} from "../../src/features/hue/studies/market-gaps";
import type { StudyScope } from "../../src/features/hue/studies/study";

const hueDir = join(import.meta.dir, "../../public/hue");

function loadGeoJson(filename: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(hueDir, filename), "utf8"),
	) as GeoJSON.FeatureCollection;
}

const publishedData: Data = {
	wards: loadGeoJson("wards.geojson"),
	pois: loadGeoJson("pois.geojson"),
	companies: loadGeoJson("companies.geojson"),
};

const A: Coordinates = { lon: 107.58, lat: 16.465 };
const kmPerLat = 111.195;

function northOf(center: Coordinates, km: number): Coordinates {
	return { lon: center.lon, lat: center.lat + km / kmPerLat };
}

function poiFeature(
	id: string,
	name: string,
	kind: string,
	coords: Coordinates,
	extra: Record<string, unknown> = {},
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: {
			type: "Point",
			coordinates: [coords.lon, coords.lat],
		},
		properties: {
			id,
			name,
			kind,
			ward: "19789",
			...extra,
		},
	};
}

function wardFeature(
	code: string,
	name: string,
	population: number | null,
	areaKm2: number | null,
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: {
			type: "Polygon",
			coordinates: [
				[
					[107.5, 16.4],
					[107.6, 16.4],
					[107.6, 16.5],
					[107.5, 16.5],
					[107.5, 16.4],
				],
			],
		},
		properties: {
			code,
			name,
			...(population !== null ? { population } : {}),
			...(areaKm2 !== null ? { areaKm2 } : {}),
		},
	};
}

describe("F06: buildMarketGapAnalysis", () => {
	test("published Huế dataset: every ward with 0 recorded competitors is strictly needs-verification, never an opportunity", () => {
		const analysis = buildMarketGapAnalysis({
			data: publishedData,
			industry: "cafe",
		});

		expect(analysis.industry).toBe("cafe");
		expect(analysis.cohortLabel).toEqual({ vi: "Quán cà phê", en: "Cafés" });
		expect(analysis.thresholds.thinThreshold).toBe(3);
		expect(analysis.wards.length).toBeGreaterThan(0);

		const zeroWards = analysis.wards.filter((row) => row.competitorCount === 0);
		expect(zeroWards.length).toBeGreaterThan(0);
		for (const row of zeroWards) {
			expect(row.group).toBe("needs-verification");
			expect(row.group).not.toBe("high-demand-low-competition");
			expect(row.verificationReasons).toContain("zero-recorded-competitors");
		}

		const thinWards = analysis.wards.filter(
			(row) =>
				row.competitorCount !== null &&
				row.competitorCount > 0 &&
				row.competitorCount < 3,
		);
		for (const row of thinWards) {
			expect(row.group).toBe("needs-verification");
			expect(row.verificationReasons).toContain("thin-competitor-sample");
		}

		const sumCounts = marketGapGroups.reduce(
			(acc, group) => acc + analysis.countsByGroup[group],
			0,
		);
		expect(sumCounts).toBe(analysis.wards.length);
	});

	test("missing POI layer puts all wards in needs-verification with missing-poi-layer reason", () => {
		const analysis = buildMarketGapAnalysis({
			data: { wards: publishedData.wards, companies: publishedData.companies },
			industry: "cafe",
		});

		expect(analysis.wards.length).toBeGreaterThan(0);
		expect(analysis.thresholds.medianDensity).toBeNull();
		expect(analysis.thresholds.medianPer10k).toBeNull();
		expect(analysis.countsByGroup["needs-verification"]).toBe(
			analysis.wards.length,
		);
		expect(analysis.countsByGroup["high-demand-low-competition"]).toBe(0);
		for (const row of analysis.wards) {
			expect(row.group).toBe("needs-verification");
			expect(row.competitorCount).toBeNull();
			expect(row.verificationReasons).toContain("missing-poi-layer");
		}
	});

	test("splits verified wards into 4 groups, excludes sample:false companies, and flags missing demographics", () => {
		const synthetic: Data = {
			wards: {
				type: "FeatureCollection",
				features: [
					wardFeature("W1", "Phường Một", 50000, 5), // density 10000, 4 cafes -> 0.8/10k (high demand, low comp)
					wardFeature("W2", "Phường Hai", 40000, 4), // density 10000, 20 cafes -> 5.0/10k (high demand, high comp)
					wardFeature("W3", "Xã Ba", 10000, 10), // density 1000, 10 cafes -> 10.0/10k (low demand, high comp)
					wardFeature("W4", "Xã Bốn", 10000, 20), // density 500, 3 cafes -> 3.0/10k (low demand, low comp)
					wardFeature("W5", "Xã Thiếu", null, 10), // missing demographics
				],
			},
			pois: {
				type: "FeatureCollection",
				features: [
					...Array.from({ length: 4 }, (_, i) =>
						poiFeature(`w1-${i}`, `Cafe ${i}`, "cafe", A, { ward: "W1" }),
					),
					...Array.from({ length: 20 }, (_, i) =>
						poiFeature(`w2-${i}`, `Cafe ${i}`, "cafe", A, { ward: "W2" }),
					),
					...Array.from({ length: 10 }, (_, i) =>
						poiFeature(`w3-${i}`, `Cafe ${i}`, "cafe", A, { ward: "W3" }),
					),
					...Array.from({ length: 3 }, (_, i) =>
						poiFeature(`w4-${i}`, `Cafe ${i}`, "cafe", A, { ward: "W4" }),
					),
					// Duplicate ID in W4 must not inflate count
					poiFeature("w4-0", "Cafe 0 dup", "cafe", A, { ward: "W4" }),
					...Array.from({ length: 4 }, (_, i) =>
						poiFeature(`w5-${i}`, `Cafe ${i}`, "cafe", A, { ward: "W5" }),
					),
				],
			},
			companies: {
				type: "FeatureCollection",
				features: [
					poiFeature("co-1", "Firm 1", "office", A, {
						ward: "W1",
						sample: true,
					}),
					poiFeature("co-2", "Firm 2", "office", A, {
						ward: "W1",
						sample: false,
					}),
				],
			},
		};

		const analysis = buildMarketGapAnalysis({
			data: synthetic,
			industry: "cafe",
			thinThreshold: 3,
		});

		const byCode = new Map(analysis.wards.map((row) => [row.code, row]));
		expect(byCode.get("W1")?.group).toBe("high-demand-low-competition");
		expect(byCode.get("W1")?.companiesCount).toBe(1);
		expect(byCode.get("W2")?.group).toBe("high-demand-high-competition");
		expect(byCode.get("W3")?.group).toBe("low-demand-high-competition");
		expect(byCode.get("W4")?.group).toBe("low-demand-low-competition");
		expect(byCode.get("W4")?.competitorCount).toBe(3);
		expect(byCode.get("W5")?.group).toBe("needs-verification");
		expect(byCode.get("W5")?.verificationReasons).toContain(
			"missing-demographics",
		);
	});

	test("whitespace-only wardCodes falls back to all wards instead of empty result", () => {
		const unfiltered = buildMarketGapAnalysis({
			data: publishedData,
			industry: "cafe",
		});
		const blankScoped = buildMarketGapAnalysis({
			data: publishedData,
			industry: "cafe",
			wardCodes: ["  "],
		});
		expect(blankScoped.wards.length).toBe(unfiltered.wards.length);
		expect(blankScoped.wards.length).toBeGreaterThan(0);
	});

	test("marketGapReasonLabel returns concise VI and EN labels", () => {
		expect(marketGapReasonLabel("zero-recorded-competitors", "vi")).toBe(
			"Chưa ghi nhận đối thủ",
		);
		expect(marketGapReasonLabel("zero-recorded-competitors", "en")).toBe(
			"No recorded competitors",
		);
		expect(marketGapReasonLabel("thin-competitor-sample", "vi", 3)).toBe(
			"Ít dữ liệu (< 3 điểm)",
		);
		expect(marketGapReasonLabel("thin-competitor-sample", "en", 3)).toBe(
			"Limited data (< 3 points)",
		);
	});
});

describe("F08: nearestCompetitors", () => {
	test("deduplicates IDs, excludes centre (< 5 m) and excludeIds, caps at 5 sorted ascending, falls back to OSM ID, preserves straight-line & date", () => {
		const fixtureData: Data = {
			pois: {
				type: "FeatureCollection",
				features: [
					// Centre itself (< 5 m): must be excluded
					poiFeature("node/100", "Self Cafe", "cafe", northOf(A, 0.002)),
					// Explicit excludeIds target: must be excluded
					poiFeature("node/101", "Excluded Cafe", "cafe", northOf(A, 0.05)),
					// Nearest valid #1 (unnamed -> falls back to OSM ID)
					poiFeature("node/201", "", "cafe", northOf(A, 0.08)),
					// Duplicate ID of node/201 further away -> deduplicated
					poiFeature("node/201", "Dup Ignored", "cafe", northOf(A, 0.15)),
					// Valid #2 (Overture source + custom date)
					poiFeature("node/202", "Cafe Hai", "cafe", northOf(A, 0.12), {
						source: "overture",
						sourceDate: "2026-11-18",
					}),
					// Non-matching industry -> ignored
					poiFeature("node/999", "Hotel X", "hotel", northOf(A, 0.03)),
					// Valid #3, #4, #5, #6 (6th should be sliced off by default limit=5)
					poiFeature("node/203", "Cafe Ba", "cafe", northOf(A, 0.2)),
					poiFeature("node/204", "Cafe Bốn", "cafe", northOf(A, 0.25)),
					poiFeature("node/205", "Cafe Năm", "cafe", northOf(A, 0.3)),
					poiFeature("node/206", "Cafe Sáu", "cafe", northOf(A, 0.4)),
				],
			},
		};

		const result = nearestCompetitors({
			data: fixtureData,
			industry: "cafe",
			center: A,
			radiusKm: 0.5,
			excludeIds: ["node/101"],
		});

		expect(result.status).toBe("ok");
		expect(result.items).toHaveLength(5);
		expect(result.items.map((item) => item.id)).toEqual([
			"node/201",
			"node/202",
			"node/203",
			"node/204",
			"node/205",
		]);

		// Distances are sorted ascending
		for (let i = 1; i < result.items.length; i += 1) {
			expect(result.items[i].distanceKm).toBeGreaterThanOrEqual(
				result.items[i - 1].distanceKm,
			);
		}

		// Unnamed fallback to OSM ID + default OSM source & snapshot date
		const first = result.items[0];
		expect(first.hasName).toBe(false);
		expect(first.name).toBe("node/201");
		expect(first.distanceType).toBe("straight-line");
		expect(first.sourceLabel).toBe("OSM");
		expect(first.snapshotDate).toBe("03/12/2026");
		expect(first.distanceM).toBe(Math.round(first.distanceKm * 1000));

		// Overture source + custom date formatting
		const second = result.items[1];
		expect(second.hasName).toBe(true);
		expect(second.name).toBe("Cafe Hai");
		expect(second.sourceLabel).toBe("Overture");
		expect(second.snapshotDate).toBe("18/11/2026");
	});

	test("missing POI layer returns missing-pois status", () => {
		const result = nearestCompetitors({
			data: { wards: { type: "FeatureCollection", features: [] } },
			industry: "cafe",
			center: A,
			radiusKm: 1,
		});
		expect(result).toEqual({ status: "missing-pois", items: [] });
	});
});

describe("Customers page F06 + F08 rendering", () => {
	const scope: StudyScope = {
		wards: [],
		centers: [{ lat: 16.4695754, lon: 107.5983449 }],
		industry: "cafe",
		radiusKm: 0.5,
	};

	test("renders F08 nearest competitors and F06 market gaps in vi and en", () => {
		const viHtml = renderToStaticMarkup(
			createElement(Customers, {
				locale: "vi",
				onlineBasemap: false,
				data: publishedData,
				scope,
				update: () => {},
				loadRoads: () => {},
			}),
		);
		expect(viHtml).toContain('id="hue-customers-nearest"');
		expect(viHtml).toContain("Đối thủ gần nhất");
		expect(viHtml).toContain("đường chim bay");
		expect(viHtml).toContain("03/12/2026");
		expect(viHtml).toContain('id="hue-customers-market-gaps"');
		expect(viHtml).toContain("Phường, xã nào ít điểm cùng ngành?");
		expect(viHtml).toContain('id="nen-mo"');
		expect(viHtml).toContain('id="hue-customers-tourism"');
		expect(viHtml).toContain("Cần xác minh");

		const enHtml = renderToStaticMarkup(
			createElement(Customers, {
				locale: "en",
				onlineBasemap: false,
				data: publishedData,
				scope,
				update: () => {},
				loadRoads: () => {},
			}),
		);
		expect(enHtml).toContain('id="hue-customers-nearest"');
		expect(enHtml).toContain("Nearest competitors");
		expect(enHtml).toContain("straight-line");
		expect(enHtml).toContain("03/12/2026");
		expect(enHtml).toContain('id="hue-customers-market-gaps"');
		expect(enHtml).toContain("Market gaps");
		expect(enHtml).toContain("Needs verification");
		expect(enHtml).toContain("Businesses");
	});

	test("unnamed nearest competitors display placeholder label instead of raw OSM ID", () => {
		const unnamedData: Data = {
			wards: publishedData.wards,
			pois: {
				type: "FeatureCollection",
				features: [poiFeature("node/987654", "", "cafe", northOf(A, 0.08))],
			},
		};
		const unnamedScope: StudyScope = {
			wards: [],
			centers: [A],
			industry: "cafe",
			radiusKm: 0.5,
		};

		const viHtml = renderToStaticMarkup(
			createElement(Customers, {
				locale: "vi",
				onlineBasemap: false,
				data: unnamedData,
				scope: unnamedScope,
				update: () => {},
				loadRoads: () => {},
			}),
		);
		expect(viHtml).toContain("Địa điểm chưa đặt tên");
		expect(viHtml).toContain("Chưa có tên");
		expect(viHtml).not.toContain("node/987654");
		expect(viHtml).not.toContain("Chưa có tên (mã OSM)");

		const enHtml = renderToStaticMarkup(
			createElement(Customers, {
				locale: "en",
				onlineBasemap: false,
				data: unnamedData,
				scope: unnamedScope,
				update: () => {},
				loadRoads: () => {},
			}),
		);
		expect(enHtml).toContain("Unnamed place");
		expect(enHtml).toContain("Unnamed");
		expect(enHtml).not.toContain("node/987654");
		expect(enHtml).not.toContain("Unnamed (OSM ID)");
	});
});
