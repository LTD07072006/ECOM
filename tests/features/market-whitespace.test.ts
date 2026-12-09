import { describe, expect, test } from "bun:test";
import {
	computeMarketWhitespaceRows,
	summarizeMarketWhitespace,
} from "../../src/features/decision/market-whitespace";
import type { Profile, Source } from "../../src/features/geography/types";

const dummySource: Source = {
	id: "src-1",
	publisher: "NSO",
	title: "Yearbook",
	url: null,
	citation: "NSO",
	license: "Public",
	access: "public",
	status: "published",
	updatedAt: "2025-12-31",
};

function makeProfile(
	id: string,
	code: string,
	displayName: string,
	lat: number,
	lng: number,
	obs: Record<string, number | null>,
): Profile {
	return {
		id,
		code,
		name: displayName,
		displayName,
		normalizedName: displayName.toLowerCase(),
		level: "province",
		parentId: null,
		parentName: null,
		geographyVersion: "VN_ADMIN_2025_07",
		latitude: lat,
		longitude: lng,
		geometryStatus: "boundary_available",
		observations: Object.entries(obs).map(([indicator, value]) => ({
			id: `${id}-${indicator}`,
			geoId: id,
			indicator,
			label: indicator,
			definition: indicator,
			value,
			unit: "unit",
			period: "2025",
			periodStart: "2025-01-01",
			periodEnd: "2025-12-31",
			scope: "province",
			quality: value === null ? "unavailable" : "supported",
			missingReason: null,
			method: "Derived",
			limitations: "Indicative",
			datasetVersion: "v1",
			source: dummySource,
		})),
	};
}

describe("market white-space & competitor density analyzer", () => {
	const profiles: Profile[] = [
		makeProfile("p-hn", "01", "Hà Nội", 21.0285, 105.8542, {
			POP_AVG: 8500000,
			POP_DENSITY: 2500,
			RETAIL_TOTAL: 820000,
			RETAIL_PER_CAPITA: 96.5,
			URBANIZATION_RATE: 84,
			GRDP_PC: 162,
			GRDP_GROWTH: 7.6,
			ENTERPRISES_NEW: 29000,
		}),
		makeProfile("p-bn", "27", "Bắc Ninh", 21.1861, 106.0763, {
			POP_AVG: 1520000,
			POP_DENSITY: 1850,
			RETAIL_TOTAL: 132000,
			RETAIL_PER_CAPITA: 86.8,
			URBANIZATION_RATE: 55,
			GRDP_PC: 158,
			GRDP_GROWTH: 10.5,
			ENTERPRISES_NEW: 2400,
		}),
		makeProfile("p-lc", "10", "Lào Cai", 22.4856, 103.9707, {
			POP_AVG: 780000,
			POP_DENSITY: 122,
			RETAIL_TOTAL: 34000,
			RETAIL_PER_CAPITA: 43.6,
			URBANIZATION_RATE: 26,
			GRDP_PC: 78,
			GRDP_GROWTH: 6.8,
			ENTERPRISES_NEW: 380,
		}),
	];

	test("identifies high-purchasing-power low-rivalry provinces cleanly and avoids NaN on partial observations", () => {
		const rows = computeMarketWhitespaceRows(profiles, [
			{ geoId: "p-hn" },
			{ geoId: "p-hn" },
			{ geoId: "p-hn" },
			{ geoId: "p-hn" },
		]);
		const hn = rows.find((r) => r.id === "p-hn");
		const bn = rows.find((r) => r.id === "p-bn");
		expect(bn?.tier).toBe("blue_ocean");
		expect(bn?.whitespaceScore).toBeGreaterThan(hn?.whitespaceScore ?? 0);

		const summary = summarizeMarketWhitespace(rows);
		expect(summary.blueOceanCount).toBeGreaterThanOrEqual(1);
		expect(summary.sla24hCount).toBeGreaterThanOrEqual(1);
		expect(summary.topOpportunity?.id).toBe("p-bn");

		const sparse = computeMarketWhitespaceRows([
			makeProfile("p-empty", "99", "Tỉnh Demo", 15, 108, {
				POP_AVG: null,
				RETAIL_TOTAL: null,
			}),
		]);
		expect(Number.isFinite(sparse[0]?.whitespaceScore)).toBe(true);
		expect(Number.isFinite(sparse[0]?.deliverySlaHours)).toBe(true);
	});
});
