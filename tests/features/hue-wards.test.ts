import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Data } from "../../src/features/hue/model";
import {
	clampBinCount,
	clampOpacity,
	classifyWards,
	formatWardNumber,
	formatWardValue,
	initialWards,
	wardAdjacency,
	wardAdmin,
	wardMetric,
	wardNeighbours,
	wardRank,
	wardRecords,
	wardScopeCsv,
	wardTint,
	wardValue,
	wardView,
} from "../../src/features/hue/wards";

const ward = (
	id: string,
	name: string,
	code: string,
	population: number | undefined,
	areaKm2: number | undefined,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Polygon", coordinates: [] },
	properties: {
		id,
		name,
		code,
		...(population === undefined ? {} : { population }),
		...(areaKm2 === undefined ? {} : { areaKm2 }),
	},
});

const point = (id: string, wardCode: string): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "Point", coordinates: [107.58, 16.47] },
	properties: { id, name: "", ward: wardCode },
});

const line = (
	id: string,
	wardMeters: Record<string, number>,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: { type: "LineString", coordinates: [] },
	properties: { id, name: "", kind: "residential", alley: false, wardMeters },
});

const collection = (
	features: GeoJSON.Feature[],
): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

/** Splits one CSV line on commas that sit outside quoted cells. */
const csvCells = (line: string): string[] =>
	line
		.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
		.map((cell) => cell.replace(/^"|"$/g, "").replace(/""/g, '"'));

/** Square with corners listed clockwise; a shared edge copies two corners. */
const square = (
	code: string,
	name: string,
	west: number,
	south: number,
	size: number,
): GeoJSON.Feature => ({
	type: "Feature",
	geometry: {
		type: "Polygon",
		coordinates: [
			[
				[west, south],
				[west + size, south],
				[west + size, south + size],
				[west, south + size],
				[west, south],
			],
		],
	},
	properties: { id: code, name, code },
});

const baseWards = collection([
	ward("w1", "Phường Phú Xuân", "90001", 130_247, 10.38),
	ward("w2", "Xã Phong Điền", "90002", 27_862, 592.48),
	ward("w3", "Phường Thuận Hóa", "90003", 98_923, 0),
	ward("w4", "Xã A Lưới 1", "90004", undefined, 198.59),
]);

const data: Data = {
	wards: baseWards,
	pois: collection([
		point("node/1", "90001"),
		point("node/2", "90001"),
		point("node/3", "90002"),
		point("node/4", "90004"),
	]),
	companies: collection([point("node/9", "90002")]),
	roads: collection([
		line("way/1", { "90001": 1500, "90002": 2500 }),
		line("way/2", { "90001": 500 }),
	]),
};

describe("initialWards", () => {
	test("starts unrestricted with the published default metric", () => {
		expect(initialWards).toEqual({
			codes: [],
			metric: "population",
			binCount: 5,
			binMode: "equal",
			admin: "all",
			isolate: false,
			bins: [],
			opacity: 0.82,
		});
	});
});

describe("wardAdmin", () => {
	test("reads the published Phường and Xã prefixes", () => {
		expect(wardAdmin("Phường Phú Xuân")).toBe("ward");
		expect(wardAdmin("Xã A Lưới 1")).toBe("commune");
		expect(wardAdmin(" Phường Thuận Hóa ")).toBe("ward");
	});
});

describe("wardRecords", () => {
	test("negative or empty allocations are not a road measurement", () => {
		for (const bad of [{ "90001": -100 }, {}] as Record<string, number>[])
			expect(
				wardRecords({ ...data, roads: collection([line("bad", bad)]) })[0]
					.roadsKm,
			).toBeNull();
	});
	test("unavailable layers never produce measured zero in the legend", () => {
		const absent = wardRecords({ wards: data.wards })[0];
		for (const key of ["pois", "companies", "poiDensity", "poiPer10k"])
			expect(wardValue(absent, key)).toBeNull();
	});
	const records = wardRecords(data);
	const byCode = new Map(records.map((record) => [record.code, record]));
	const mustGet = (code: string) => {
		const record = byCode.get(code);
		if (!record) throw new Error(`missing fixture ward ${code}`);
		return record;
	};

	test("keeps one record per published ward", () => {
		expect(records).toHaveLength(4);
	});

	test("counts points by ward code", () => {
		expect(byCode.get("90001")?.pois).toBe(2);
		expect(byCode.get("90002")?.companies).toBe(1);
		expect(byCode.get("90004")?.pois).toBe(1);
	});

	test("sums clipped road metres into kilometres per ward", () => {
		// way/1 is clipped to 1.5 km in 90001 and 2.5 km in 90002; way/2 adds 0.5 km.
		expect(byCode.get("90001")?.roadsKm).toBeCloseTo(2, 6);
		expect(byCode.get("90002")?.roadsKm).toBeCloseTo(2.5, 6);
		expect(byCode.get("90004")?.roadsKm).toBe(0);
	});

	test("reports a missing road layer as null, never as a measured zero", () => {
		const withoutRoads = wardRecords({ ...data, roads: undefined });
		expect(withoutRoads.every((record) => record.roadsKm === null)).toBe(true);
		// A road layer that carries no clipped lengths yet is still unknown.
		const unclipped = wardRecords({
			...data,
			roads: collection([
				{
					type: "Feature",
					geometry: { type: "LineString", coordinates: [] },
					properties: { id: "way/9", name: "", kind: "residential" },
				},
			]),
		});
		expect(unclipped.every((record) => record.roadsKm === null)).toBe(true);
	});

	test("derives density and ratios, and refuses a zero denominator", () => {
		expect(byCode.get("90001")?.population).toBe(130_247);
		expect(wardValue(mustGet("90001"), "density")).toBeCloseTo(12_548.0, 0);
		expect(wardValue(mustGet("90001"), "poiPer10k")).toBeCloseTo(
			(2 * 10000) / 130_247,
			6,
		);
		// areaKm2 is 0 for w3: no NaN or Infinity (EC-30).
		expect(wardValue(mustGet("90003"), "density")).toBeNull();
		expect(wardValue(mustGet("90003"), "roadDensity")).toBeNull();
		// population is unpublished for w4.
		expect(wardValue(mustGet("90004"), "population")).toBeNull();
		expect(wardValue(mustGet("90004"), "poiPer10k")).toBeNull();
		expect(wardValue(mustGet("90004"), "poiDensity")).toBeCloseTo(
			1 / 198.59,
			6,
		);
	});
});

describe("classifyWards", () => {
	const records = wardRecords(data);

	test("clamps 5–7 classes and any other count", () => {
		expect(clampBinCount(5)).toBe(5);
		expect(clampBinCount(6)).toBe(6);
		expect(clampBinCount(7)).toBe(7);
		expect(clampBinCount(2)).toBe(5);
		expect(clampBinCount(11)).toBe(7);
		expect(clampBinCount(Number.NaN)).toBe(5);
	});

	test("equal intervals keep every valued ward exactly once", () => {
		for (const binCount of [5, 6, 7]) {
			const result = classifyWards(records, {
				metric: "pois",
				binCount,
				binMode: "equal",
			});
			expect(result.buckets).toHaveLength(binCount);
			const classified = result.buckets.flatMap((bucket) => bucket.codes);
			expect(classified).toHaveLength(4);
			expect(new Set(classified).size).toBe(4);
			// POI counts are 2, 1, 0, 1: the maximum always lands in the last class
			// and the shared 1 lands at the middle of the range.
			expect(result.index.get("90001")).toBe(binCount - 1);
			expect(result.index.get("90002")).toBe(
				Math.min(binCount - 1, Math.floor(binCount / 2)),
			);
			expect(result.index.get("90003")).toBe(0);
		}
	});

	test("quantile classes follow the sorted distribution", () => {
		// populations: 27.862 · 98.923 · 130.247 with one unpublished ward.
		const result = classifyWards(records, {
			metric: "population",
			binCount: 5,
			binMode: "quantile",
		});
		expect(result.missing).toEqual(["90004"]);
		const classified = result.buckets.flatMap((bucket) => bucket.codes);
		expect(classified).toHaveLength(3);
		expect(result.index.get("90002")).toBeLessThan(
			result.index.get("90003") ?? -1,
		);
		expect(result.index.get("90003")).toBeLessThan(
			result.index.get("90001") ?? -1,
		);
	});

	test("a single value still fills one class and leaves the rest empty", () => {
		const single = wardRecords({
			companies: collection([]),
			wards: collection([
				ward("w1", "Phường Phú Xuân", "90001", 130_247, 10.38),
			]),
		});
		const result = classifyWards(single, {
			metric: "companies",
			binCount: 5,
			binMode: "equal",
		});
		expect(result.buckets[0].count).toBe(1);
		expect(result.buckets.slice(1).every((bucket) => bucket.count === 0)).toBe(
			true,
		);
	});

	test("separates a missing figure from a measured zero", () => {
		const result = classifyWards(records, {
			metric: "population",
			binCount: 5,
			binMode: "equal",
		});
		expect(result.missing).toEqual(["90004"]);
		expect(result.index.has("90004")).toBe(false);
		const zeroPoi = classifyWards(records, {
			metric: "pois",
			binCount: 5,
			binMode: "equal",
		});
		expect(zeroPoi.missing).toEqual([]);
		expect(zeroPoi.index.get("90003")).toBe(0);
	});

	test("bucket bounds are the values actually inside the class", () => {
		const result = classifyWards(records, {
			metric: "pois",
			binCount: 5,
			binMode: "equal",
		});
		const lowest = result.buckets[0];
		expect(lowest.from).toBe(0);
		expect(lowest.to).toBe(0);
	});

	test("five to seven classes sample the ramp without repeating it", () => {
		const tints = [5, 6, 7].map((count) =>
			Array.from({ length: count }, (_, index) => wardTint(index, count)),
		);
		for (const tint of tints) {
			expect(new Set(tint).size).toBe(tint.length);
		}
	});
});

describe("wardView", () => {
	test("leaves the scope whole when nothing narrows it", () => {
		const view = wardView(data, initialWards);
		expect(view.codes).toEqual(["90001", "90002", "90003", "90004"]);
		expect(view.selected).toEqual([]);
		// Nothing narrowed: the point layers keep the caller's collection.
		expect(view.data.pois).toBe(data.pois);
		expect(view.data.companies).toBe(data.companies);
		// Roads are the parent's business; the reference is untouched.
		expect(view.data.roads).toBe(data.roads);
	});

	test("decorates wards with a class colour and the requested opacity", () => {
		const view = wardView(data, { ...initialWards, opacity: 0.4 });
		const decorated = view.data.wards?.features ?? [];
		expect(decorated).toHaveLength(4);
		const phuXuan = decorated.find(
			(feature) => feature.properties?.code === "90001",
		);
		expect(phuXuan?.properties?.fillColor).toBe(
			view.classification.buckets[view.classification.index.get("90001") ?? 0]
				.color,
		);
		expect(phuXuan?.properties?.fillOpacity).toBe(0.4);
		const missingWard = decorated.find(
			(feature) => feature.properties?.code === "90004",
		);
		expect(missingWard?.properties?.fillColor).toBe("#d9d5cb");
	});

	test("never mutates the caller's features", () => {
		const snapshot = JSON.stringify(data);
		wardView(data, { ...initialWards, bins: [0], isolate: true });
		expect(JSON.stringify(data)).toBe(snapshot);
	});

	test("narrows the scope and the point layers to the picked codes", () => {
		const view = wardView(data, {
			...initialWards,
			codes: ["90001"],
			isolate: true,
		});
		expect(view.codes).toEqual(["90001"]);
		expect(view.selected).toEqual(["90001"]);
		expect(view.excludedCodes).toHaveLength(3);
		expect(view.data.wards?.features).toHaveLength(1);
		expect(view.data.pois?.features).toHaveLength(2);
		expect(view.data.companies?.features).toHaveLength(0);
	});

	test("falls back to the whole city when isolation has nothing selected", () => {
		const view = wardView(data, { ...initialWards, isolate: true });
		expect(view.codes).toHaveLength(4);
	});

	test("filters by administrative unit type", () => {
		const view = wardView(data, { ...initialWards, admin: "commune" });
		expect(view.codes).toEqual(["90002", "90004"]);
		expect(view.data.pois?.features).toHaveLength(2);
	});

	test("keeps only the classes picked in the legend", () => {
		const view = wardView(data, { ...initialWards, metric: "pois", bins: [0] });
		expect(view.codes).toEqual(["90003"]);
		const empty = wardView(data, {
			...initialWards,
			metric: "pois",
			bins: [3],
		});
		expect(empty.codes).toEqual([]);
		expect(empty.data.wards?.features).toHaveLength(0);
	});

	test("ignores stale codes that the published layer no longer carries", () => {
		const view = wardView(data, {
			...initialWards,
			codes: ["90001", "99999"],
			isolate: true,
		});
		expect(view.selected).toEqual(["90001"]);
		expect(view.codes).toEqual(["90001"]);
	});

	test("clamps opacity into a drawable range", () => {
		expect(clampOpacity(2)).toBe(1);
		expect(clampOpacity(0)).toBe(0.05);
		expect(clampOpacity(Number.NaN)).toBe(initialWards.opacity);
		expect(
			wardView(data, { ...initialWards, opacity: 3 }).data.wards?.features[0]
				.properties?.fillOpacity,
		).toBe(1);
	});

	test("copes with no ward layer at all", () => {
		const view = wardView({ pois: data.pois }, initialWards);
		expect(view.codes).toEqual([]);
		expect(view.records).toEqual([]);
		expect(view.data.wards).toBeUndefined();
	});
});

describe("wardRank and formatting", () => {
	const records = wardRecords(data);

	test("ranks published values in descending order", () => {
		expect(wardRank(records, "population", "90001")).toEqual({
			rank: 1,
			total: 3,
		});
		expect(wardRank(records, "population", "90002")).toEqual({
			rank: 3,
			total: 3,
		});
		expect(wardRank(records, "population", "90004")).toEqual({
			rank: null,
			total: 3,
		});
	});

	test("formats figures per locale with the metric unit", () => {
		const density = wardMetric("density");
		expect(formatWardValue(12_548, density, "vi")).toBe("12.548 người/km²");
		expect(formatWardValue(12_548, density, "en")).toBe("12,548 people/km²");
		expect(formatWardValue(null, density, "en")).toBe("—");
		expect(formatWardNumber(1.234, 2, "vi")).toBe("1,23");
	});
});

describe("wardScopeCsv", () => {
	const view = wardView(data, { ...initialWards, admin: "commune" });

	test("exports the wards in scope with units and period in the header", () => {
		const csv = wardScopeCsv(view, "vi", "industry=cafe");
		const [header, ...rows] = csv.split("\n");
		expect(rows).toHaveLength(2);
		expect(rows[0]).toContain("industry=cafe");
		expect(rows[0]).toContain("Hồ sơ sắp xếp đơn vị hành chính 2025");
		expect(rows[0]).toContain("03/12/2026");
		const headerCells = csvCells(header);
		expect(headerCells).toHaveLength(16);
		expect(headerCells[1]).toBe("Phường, xã");
		expect(headerCells).toContain("Dân số hồ sơ (người)");
		expect(headerCells).toContain("POI/km²");
		expect(headerCells).toContain("Khoảng chú giải — Dân số hồ sơ");
		expect(headerCells).toContain("Kỳ dữ liệu");
		expect(headerCells[15]).toBe("named_pois");
		expect(rows.join("\n")).toContain('"Xã Phong Điền"');
		const valued = csvCells(rows[0]);
		const missing = csvCells(rows[1]);
		expect(valued).toHaveLength(16);
		// Missing population stays empty instead of becoming 0, in the value and
		// in the legend class column.
		expect(missing[3]).toBe("");
		expect(missing[12]).toBe("");
		// A valued ward carries the actual range of its class.
		expect(valued[12]).toContain("27862");
	});

	test("switches headers and unit wording with the locale", () => {
		const csv = wardScopeCsv(view, "en");
		expect(csv.split("\n")[0]).toContain("Profile population (people)");
		expect(csv.split("\n")[0]).toContain("Legend class — Profile population");
		expect(csv.split("\n")[0]).toContain("Data period");
	});

	test("escapes quotes and commas in names", () => {
		const tricky = wardView(
			{
				...data,
				wards: collection([ward("w9", 'Xã "A", B', "20333", 100, 2)]),
			},
			initialWards,
		);
		const csv = wardScopeCsv(tricky, "en");
		expect(csv).toContain('"Xã ""A"", B"');
	});
});

describe("wardAdjacency", () => {
	test("rounding stays exact across adjacent longitude and latitude cells", () => {
		const wards: GeoJSON.FeatureCollection = {
			type: "FeatureCollection",
			features: [0, 0.000004, 0.000006].map((offset, i) => ({
				type: "Feature",
				properties: { code: String(i + 1) },
				geometry: {
					type: "Polygon",
					coordinates: [
						[
							[107 + offset, 16],
							[107, 17 + offset],
							[108 + i, 17],
							[107 + offset, 16],
						],
					],
				},
			})),
		};
		expect([...wardAdjacency({ wards })]).toEqual([
			["1", ["2"]],
			["2", ["1"]],
		]);
	});

	test("links wards that share an edge in both directions", () => {
		const wards = collection([
			square("a", "Phường A", 107.5, 16.4, 0.01),
			square("b", "Phường B", 107.51, 16.4, 0.01),
			square("c", "Xã C", 108.0, 16.9, 0.01),
		]);
		const adjacency = wardAdjacency({ wards });
		expect(adjacency.get("a")).toEqual(["b"]);
		expect(adjacency.get("b")).toEqual(["a"]);
		expect(adjacency.has("c")).toBe(false);
		expect(wardNeighbours({ wards }, "c")).toEqual([]);
		expect(wardNeighbours({ wards }, "missing")).toEqual([]);
	});

	test("does not call a shared corner a shared boundary", () => {
		const wards = collection([
			{
				type: "Feature",
				geometry: {
					type: "Polygon",
					coordinates: [
						[
							[0, 0],
							[1, 0],
							[1, 1],
							[0, 1],
							[0, 0],
						],
					],
				},
				properties: { id: "a", name: "Phường A", code: "a" },
			},
			{
				type: "Feature",
				geometry: {
					type: "Polygon",
					coordinates: [
						[
							[1, 1],
							[2, 1],
							[2, 2],
							[1, 2],
							[1, 1],
						],
					],
				},
				properties: { id: "b", name: "Phường B", code: "b" },
			},
		]);
		expect(wardAdjacency({ wards }).size).toBe(0);
	});

	test("handles MultiPolygon wards", () => {
		const multi: GeoJSON.Feature = {
			type: "Feature",
			geometry: {
				type: "MultiPolygon",
				coordinates: [
					[
						[
							[0, 0],
							[1, 0],
							[1, 1],
							[0, 1],
							[0, 0],
						],
					],
				],
			},
			properties: { id: "m", name: "Phường M", code: "m" },
		};
		const wards = collection([multi, square("n", "Phường N", 1, 0, 1)]);
		expect(wardAdjacency({ wards }).get("m")).toEqual(["n"]);
	});

	test("is symmetric and complete on the published 40 wards", () => {
		const file = JSON.parse(
			readFileSync(
				join(import.meta.dir, "../../public/hue/wards.geojson"),
				"utf8",
			),
		) as GeoJSON.FeatureCollection;
		const adjacency = wardAdjacency({ wards: file });
		const codes = file.features.map((feature) =>
			String(feature.properties?.code ?? ""),
		);
		// 40 units: each one borders at least one other, and no unit borders itself.
		expect(codes).toHaveLength(40);
		for (const code of codes) {
			const neighbours = adjacency.get(code) ?? [];
			expect(neighbours.length).toBeGreaterThan(0);
			expect(neighbours).not.toContain(code);
			for (const neighbour of neighbours) {
				expect(codes).toContain(neighbour);
				expect(adjacency.get(neighbour)).toContain(code);
			}
		}
		// Cached per collection: a second read returns the same map.
		expect(wardAdjacency({ wards: file })).toBe(adjacency);
	});
});
