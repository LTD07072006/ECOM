import { describe, expect, test } from "bun:test";
import {
	clusterFieldworkPois,
	extractLineSegments,
	type FieldworkPoiEntry,
	filterFieldworkPois,
	pointToSegmentKm,
	routeCoordsToSegments,
	toFieldworkPoiEntries,
} from "../../src/features/hue/engines/fieldwork-poi-cluster";

function poi(
	id: string,
	name: string,
	lon: number,
	lat: number,
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: { type: "Point", coordinates: [lon, lat] },
		properties: { id, name, kind: "cafe" },
	};
}

describe("fieldwork-poi-cluster", () => {
	test("pointToSegmentKm measures perpendicular distance accurately", () => {
		const dist = pointToSegmentKm(
			{ lon: 107.585, lat: 16.469 },
			{ lon: 107.58, lat: 16.469 },
			{ lon: 107.59, lat: 16.469 },
		);
		expect(dist).toBeLessThan(0.001);

		// ~0.002 deg north is ~0.223 km (< 0.3 km)
		const near = pointToSegmentKm(
			{ lon: 107.585, lat: 16.471 },
			{ lon: 107.58, lat: 16.469 },
			{ lon: 107.59, lat: 16.469 },
		);
		expect(near).toBeGreaterThan(0.2);
		expect(near).toBeLessThan(0.25);

		// ~0.005 deg north is ~0.557 km (> 0.3 km)
		const far = pointToSegmentKm(
			{ lon: 107.585, lat: 16.474 },
			{ lon: 107.58, lat: 16.469 },
			{ lon: 107.59, lat: 16.469 },
		);
		expect(far).toBeGreaterThan(0.5);
	});

	test("filterFieldworkPois supports corridor, all, hidden without mutating input", () => {
		const features = [
			poi("p1", "Near Corridor", 107.585, 16.47),
			poi("p2", "Far Away", 107.61, 16.49),
			poi("p3", "Near Pin", 107.6, 16.48),
			poi("p4", "Selected Far", 107.62, 16.5),
		];
		const entries = toFieldworkPoiEntries(features);
		const originalIds = entries.map((e) => e.id);
		const segments = [
			...extractLineSegments([
				{
					type: "Feature",
					geometry: {
						type: "LineString",
						coordinates: [
							[107.58, 16.469],
							[107.59, 16.469],
						],
					},
					properties: {},
				},
			]),
			...routeCoordsToSegments([
				[107.58, 16.469],
				[107.582, 16.47],
			]),
		];

		expect(filterFieldworkPois({ entries, mode: "hidden", segments })).toEqual(
			[],
		);

		const all = filterFieldworkPois({ entries, mode: "all", segments });
		expect(all).toHaveLength(4);
		expect(all).not.toBe(entries);

		const corridorFiltered = filterFieldworkPois({
			entries,
			mode: "corridor",
			segments,
			pin: { lon: 107.6, lat: 16.4805 },
			selectedId: "p4",
			radiusKm: 0.3,
		});
		expect(corridorFiltered.map((e) => e.id).sort()).toEqual([
			"p1",
			"p3",
			"p4",
		]);

		const focused = filterFieldworkPois({
			entries,
			mode: "focus",
			segments,
			pin: { lon: 107.6, lat: 16.4805 },
			selectedId: "p4",
			radiusKm: 0.3,
		});
		expect(focused.map((e) => e.id).sort()).toEqual(["p3", "p4"]);
		expect(
			filterFieldworkPois({ entries, mode: "focus", selectedId: "p4" }).map(
				(e) => e.id,
			),
		).toEqual(["p4"]);

		// Source array remains untouched.
		expect(entries.map((e) => e.id)).toEqual(originalIds);
	});

	test("clusterFieldworkPois groups dense screen cells and keeps selected POI single", () => {
		const entries: FieldworkPoiEntry[] = toFieldworkPoiEntries([
			poi("a", "A", 107.58, 16.46),
			poi("b", "B", 107.5801, 16.4601),
			poi("c", "C", 107.5802, 16.4602),
			poi("d", "D", 107.59, 16.47),
		]);
		const snapshot = [...entries];

		// Map a, b, c into the same 44px screen cell (x: 10..20, y: 10..20); d far away.
		const screenMap: Record<string, { x: number; y: number }> = {
			a: { x: 10, y: 10 },
			b: { x: 18, y: 16 },
			c: { x: 20, y: 20 },
			d: { x: 220, y: 180 },
		};
		const items = clusterFieldworkPois({
			entries,
			project: (coords) => {
				const found = entries.find(
					(e) => e.coords.lon === coords.lon && e.coords.lat === coords.lat,
				);
				return found ? screenMap[found.id] : { x: 0, y: 0 };
			},
			cellSizePx: 44,
			selectedId: "b",
		});

		const singles = items.filter((item) => item.kind === "single");
		const clusters = items.filter((item) => item.kind === "cluster");

		// b is always single because it is selected; d is isolated single.
		expect(singles.map((s) => s.entry.id).sort()).toEqual(["b", "d"]);
		// a and c merge into one cluster of count 2.
		expect(clusters).toHaveLength(1);
		expect(clusters[0].count).toBe(2);
		expect(clusters[0].coords.lon).toBeCloseTo((107.58 + 107.5802) / 2, 6);
		expect(clusters[0].coords.lat).toBeCloseTo((16.46 + 16.4602) / 2, 6);

		// Input array never mutated.
		expect(entries).toEqual(snapshot);
	});
});
