import { expect, test } from "bun:test";
import {
	BOUNDARIES_LAYER,
	compareQuery,
	mapStateQuery,
	parseLayerId,
	readCompareIds,
	readMapState,
	readRegionIds,
	regionQueryParams,
} from "../../src/features/map/url-state";

const layerId = JSON.stringify([
	"0f7d2f6e-1111-4a2b-8c3d-000000000001",
	"GRDP_PC",
	"2025-01-01",
	"2025-12-31",
	"current_prices_per_resident",
	"million VND/person",
]);
const provinceId = "0a604040-a3e0-4706-b42d-7e9cc8a32108";

test("shared local catalog UUID layers survive reload and preserve the selected period", () => {
	const id = "6f7e77dc-0a9a-4792-a2ce-4ee9e537a20f";
	expect(parseLayerId(id.toUpperCase())).toBe(id);
	const state = {
		layer: id,
		year: 2023 as const,
		province: "",
		filter: { min: 0, max: 500 },
		airports: false,
	};
	expect(readMapState(mapStateQuery(state))).toEqual(state);
	expect(parseLayerId("6f7e77dc-0a9a-4792-a2ce-4ee9e537a20f-extra")).toBe("");
});

test("round-trips the shared map view through the query string", () => {
	const query = mapStateQuery({
		layer: layerId,
		province: provinceId,
		filter: { min: 100, max: 500 },
		airports: true,
	});
	const state = readMapState(`?${query}`);
	expect(state).toEqual({
		layer: layerId,
		province: provinceId,
		filter: { min: 100, max: 500 },
		airports: true,
	});
});

test("omits empty state and keeps numbers unformatted", () => {
	expect(
		mapStateQuery({
			layer: "",
			province: "",
			filter: { min: null, max: null },
			airports: false,
		}),
	).toBe("");
	const query = mapStateQuery({
		layer: "",
		province: "",
		filter: { min: -1.5, max: 0 },
		airports: false,
	});
	expect(query).toBe("min=-1.5&max=0");
});

test("rejects layer identifiers that are not six-part tuples of short strings", () => {
	expect(parseLayerId(layerId)).toBe(layerId);
	expect(parseLayerId(BOUNDARIES_LAYER)).toBe(BOUNDARIES_LAYER);
	expect(parseLayerId("boundaries-other")).toBe("");
	expect(parseLayerId(null)).toBe("");
	expect(parseLayerId("not-json")).toBe("");
	expect(parseLayerId(JSON.stringify(["a", "b"]))).toBe("");
	expect(parseLayerId(JSON.stringify(["a", "b", "c", "d", "e", 6]))).toBe("");
	expect(
		parseLayerId(JSON.stringify(["a", "b", "c", "d", "e", "f".repeat(200)])),
	).toBe("");
	expect(
		parseLayerId(JSON.stringify(["a", "b", "c", "d", "e", "f"])).length,
	).toBeGreaterThan(0);

	const boundariesQuery = mapStateQuery({
		layer: BOUNDARIES_LAYER,
		province: "",
		filter: { min: null, max: null },
		airports: false,
	});
	expect(boundariesQuery).toBe("layer=boundaries");
	expect(readMapState(`?${boundariesQuery}`).layer).toBe(BOUNDARIES_LAYER);
});

test("ignores malformed province ids and non-numeric bounds", () => {
	const state = readMapState(`?province=not-a-uuid&min=abc&max=10`);
	expect(state.province).toBe("");
	expect(state.filter).toEqual({ min: null, max: 10 });
	expect(readMapState("").layer).toBe("");
});

test("round-trips comparison and non-overlapping region ids via URL state", () => {
	const id1 = "0a604040-a3e0-4706-b42d-7e9cc8a32101";
	const id2 = "0a604040-a3e0-4706-b42d-7e9cc8a32102";
	const id3 = "0a604040-a3e0-4706-b42d-7e9cc8a32103";

	expect(readCompareIds(`?${compareQuery([id1, id2])}`)).toEqual([id1, id2]);
	expect(readCompareIds(`?compare=${id1}`)).toEqual([]);
	expect(readCompareIds(`?compare=${id1},${id1},bad`)).toEqual([]);

	const params = regionQueryParams([
		[id1, id2],
		[id2, id3],
	]);
	expect(params).toEqual({ regionA: `${id1},${id2}`, regionB: id3 });
	expect(
		readRegionIds(`?regionA=${id1},${id2}&regionB=${id2},${id3},bad`),
	).toEqual([[id1, id2], [id3]]);
});

test("FE-03 restores registered derived layers, filters and an exact supported year", () => {
	for (const code of [
		"ECOM_PENETRATION",
		"FULFILLMENT_COVERAGE",
		"DELIVERY_SLA_HOURS",
		"MARKET_WHITESPACE",
	]) {
		const layer = `ecom-derived::${code}`;
		const state = {
			layer,
			year: 2022 as const,
			filter: { min: 0, max: 50 },
			airports: false,
			province: "",
		};
		expect(readMapState(mapStateQuery(state))).toEqual(state);
		expect(parseLayerId(`${layer}::ts-2022`)).toBe("");
	}
	expect(parseLayerId("ecom-derived::OTHER")).toBe("");
	for (const year of ["", "2099", "2023.0", "2e3"])
		expect(readMapState(`?year=${year}`).year).toBeUndefined();
});

test("only registered 2026 identifiers round-trip and infer the year", () => {
	for (const layer of ["NSO_POP_PROJECTION-2026", "NIEF_GRDP_H1-2026"]) {
		const state = readMapState(`?layer=${layer}&min=1`);
		expect(state.layer).toBe(layer);
		expect(state.year).toBe(2026);
		expect(readMapState(mapStateQuery(state))).toEqual(state);
		expect(parseLayerId(`${layer}-extra`)).toBe("");
	}
	expect(parseLayerId("OTHER-2026")).toBe("");
});
