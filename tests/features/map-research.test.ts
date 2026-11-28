import { expect, test } from "bun:test";
import { demoCatalog } from "../../src/db/seed-data";
import type { StatisticalLayer } from "../../src/features/map/layers";
import {
	buildProvinceTrend,
	evaluateResearchCriteria,
	locateRetailPilot,
	retailPointsGeoJson,
} from "../../src/features/map/map-research";
import { mapStateQuery, readMapState } from "../../src/features/map/url-state";

const source = demoCatalog.observations[0].source;
function layer(
	year: number,
	values: StatisticalLayer["values"],
	code = "RETAIL_TOTAL",
): StatisticalLayer {
	return {
		id: JSON.stringify([
			`test-${year}`,
			code,
			`${year}-01-01`,
			`${year}-12-31`,
			"prices",
			"billion VND",
		]),
		indicator: code,
		label: code,
		definition: "Retail sales at current prices",
		geographyVersion: "VN_ADMIN_2025_07",
		period: String(year),
		periodStart: `${year}-01-01`,
		periodEnd: `${year}-12-31`,
		unit: "billion VND",
		scope: "prices",
		limitations: "",
		method: `NSO appendix, ${year} column, matched to July 2025 province codes.`,
		dataset: {
			source,
			code: "test-retail",
			version: String(year),
			owner: "test",
			dataAsOf: "",
			reviewedAt: "",
			reviewDueAt: "",
			freshness: "current",
			publicationStatus: "published",
		},
		values,
	};
}

test("all active bounds must match, with missing values distinct from zero", () => {
	const first = layer(2025, { a: 0, b: 12, c: 10, d: 19 });
	const second = layer(2025, { a: 20, b: 50, c: null }, "POP_AVG");
	const criteria = [
		{ layerId: first.id, min: "0", max: "15" },
		{ layerId: second.id, min: "10", max: "30" },
	];
	expect(
		evaluateResearchCriteria(["a", "b", "c", "d"], [first, second], criteria),
	).toEqual({ matchedIds: ["a"], missing: 2, activeCount: 2 });
});

test("shared filters preserve layer identity and reject inverted criteria", () => {
	const selected = layer(2025, {});
	const query = mapStateQuery({
		layer: "",
		province: "",
		filter: { min: null, max: null },
		airports: false,
		retail: true,
		criteria: [
			{ layerId: selected.id, min: "0", max: "12" },
			{ layerId: selected.id, min: "90", max: "3" },
		],
	});
	expect(readMapState(query)).toMatchObject({
		retail: true,
		criteria: [{ layerId: selected.id, min: "0", max: "12" }],
	});
});

test("trend only joins equivalent annual periods and refuses changes across unavailable values", () => {
	const anchor = layer(2025, { a: 10 });
	const historical = layer(2024, { a: 0 });
	const differentSource = layer(2023, { a: 80 });
	differentSource.dataset = {
		...differentSource.dataset,
		source: { ...source, id: "another-source" },
	};
	const differentMethod = {
		...layer(2022, { a: 35 }),
		method: "rebased to constant 2010 prices",
	};
	const differentGeography = {
		...layer(2021, { a: 20 }),
		geographyVersion: "former-provinces",
	};
	const trend = buildProvinceTrend(
		[differentSource, differentMethod, differentGeography, historical, anchor],
		anchor,
		"a",
	);
	expect(trend.points.map((point) => point.value)).toEqual([0, 10]);
	expect(trend.change).toEqual({ from: "2024", to: "2025", difference: 10 });
	expect(trend.excluded).toBe(3);
	expect(
		buildProvinceTrend([historical, anchor], anchor, "unknown").change,
	).toBeNull();
});

test("pilot points resolve only to provinces in the matching geography release", () => {
	const fixture = demoCatalog.geographies.find(
		(place) => place.level === "province",
	);
	if (!fixture) throw new Error("Expected province fixture");
	const hanoi = { ...fixture, code: "01", displayName: "Hà Nội" };
	expect(locateRetailPilot([{ ...hanoi, geographyVersion: "old" }])).toEqual(
		[],
	);
	const points = locateRetailPilot([
		{ ...hanoi, geographyVersion: "VN_ADMIN_2025_07" },
	]);
	expect(points.map((point) => point.geoId)).toEqual([hanoi.id, hanoi.id]);
	expect(retailPointsGeoJson(points).features).toHaveLength(2);
});
