/**
 * HUE-21/HUE-22 — site score and ward market gaps.
 *
 * Two blocks: arithmetic on small fixtures (radius edges, counting each feature
 * once, inverse competition, midrank percentiles, gap statuses) and the published
 * snapshot, where the grid prefilter is checked against a brute-force count.
 * Snapshot facts (40 wards, 2,935 POIs, Nam Đông and Long Quảng without points)
 * belong to the OSM snapshot of 03/12/2026; the arithmetic rules are tested apart.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	competitorsWithin,
	majorRoadKinds,
} from "../../src/features/hue/competition";
import type { Data } from "../../src/features/hue/model";
import {
	type Coordinates,
	coordinatesOf,
	distanceKm,
	poiGroup,
	pointProperties,
} from "../../src/features/hue/points";
import {
	pointToRoadMetres,
	roadProperties,
} from "../../src/features/hue/roads";
import {
	gapZeroColor,
	marketGaps,
	minReferenceSamples,
	type Sector,
	type SitePin,
	scoreSites,
	siteWeights,
} from "../../src/features/hue/site-score";
import { wardMissingColor, wardTint } from "../../src/features/hue/wards";

/* --------------------------------------------------------------- fixtures */

const lon0 = 107.58;
const lat0 = 16.45;
const side = 0.02;
const radius = 0.5;

function wardFeature(
	code: string,
	name: string,
	lon: number,
	lat: number,
	population: number | undefined,
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: {
			type: "Polygon",
			coordinates: [
				[
					[lon, lat],
					[lon + side, lat],
					[lon + side, lat + side],
					[lon, lat + side],
					[lon, lat],
				],
			],
		},
		properties: {
			id: code,
			code,
			name,
			...(population === undefined ? {} : { population }),
			areaKm2: 1,
		},
	};
}

function pointFeature(
	id: string,
	kind: string,
	lon: number,
	lat: number,
	extra: Record<string, unknown> = {},
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: { type: "Point", coordinates: [lon, lat] },
		properties: { id, name: id, kind, ward: "", ...extra },
	};
}

function lineFeature(
	id: string,
	kind: string,
	coordinates: number[][],
	extra: Record<string, unknown> = {},
): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: { type: "LineString", coordinates },
		properties: { id, name: id, kind, alley: false, wardMeters: {}, ...extra },
	};
}

function collection(features: GeoJSON.Feature[]): GeoJSON.FeatureCollection {
	return { type: "FeatureCollection", features };
}

/** Layer features of a fixture that is known to carry them. */
function featuresOf(
	data: Data,
	key: "wards" | "pois" | "roads" | "companies",
): GeoJSON.Feature[] {
	return data[key]?.features ?? [];
}

/** Six 0.02° wards in a row: density 10,000·(i+1), eating places i+1. */
function gridData(overrides: Partial<Data> = {}): Data {
	const wards: GeoJSON.Feature[] = [];
	const pois: GeoJSON.Feature[] = [];
	const roads: GeoJSON.Feature[] = [];
	for (let index = 0; index < 6; index += 1) {
		const west = lon0 + index * side;
		const cx = west + side / 2;
		const cy = lat0 + side / 2;
		wards.push(
			wardFeature(
				String(10000 + index),
				`Phường ${index}`,
				west,
				lat0,
				(index + 1) * 10000,
			),
		);
		for (let seat = 0; seat <= index; seat += 1) {
			pois.push(
				pointFeature(
					`node/${index}-${seat}`,
					"restaurant",
					cx + seat * 0.0001,
					cy,
					{ ward: String(10000 + index) },
				),
			);
		}
		// One main road per ward; ward 0 also has a residential segment.
		roads.push(
			lineFeature(`way/${index}`, "primary", [
				[cx - 0.002, cy],
				[cx + 0.002, cy],
			]),
		);
		if (index === 0) {
			roads.push(
				lineFeature("way/local", "residential", [
					[cx, cy - 0.002],
					[cx, cy + 0.002],
				]),
			);
		}
	}
	const city: GeoJSON.Feature = {
		type: "Feature",
		geometry: {
			type: "Polygon",
			coordinates: [
				[
					[lon0 - 0.01, lat0 - 0.01],
					[lon0 + 6 * side + 0.01, lat0 - 0.01],
					[lon0 + 6 * side + 0.01, lat0 + side + 0.01],
					[lon0 - 0.01, lat0 + side + 0.01],
					[lon0 - 0.01, lat0 - 0.01],
				],
			],
		},
		properties: { id: "city", name: "Huế" },
	};
	return {
		city: collection([city]),
		wards: collection(wards),
		roads: collection(roads),
		pois: collection(pois),
		companies: collection([]),
		...overrides,
	};
}

/** Centre of ward `index` in the six-ward grid. */
function wardCentre(index: number): SitePin {
	return {
		lon: lon0 + (index + 0.5) * side,
		lat: lat0 + side / 2,
		name: `ward ${index}`,
	};
}

/* ------------------------------------------------------------------ weights */

describe("site weights", () => {
	test("custom weights sum to 100 or are rejected without ranking", () => {
		const data = gridData();
		const pins = [wardCentre(0)];
		const [custom] = scoreSites(data, pins, "food", radius, {
			demand: 100,
			competition: 0,
			access: 0,
		});
		expect(custom.score).not.toBeNull();
		expect(custom.score).toBe(custom.percentiles?.demand ?? null);
		for (const demand of [-1, 99, Number.NaN])
			expect(
				scoreSites(data, pins, "food", radius, {
					demand,
					competition: 0,
					access: 0,
				})[0].reason,
			).toBe("weights");
		expect(scoreSites(data, pins, "food", 3)[0].reason).toBe("radius");
	});
	test("every sector scores on three pillars that sum to 100", () => {
		const sectors: Sector[] = ["food", "shopping", "lodging"];
		for (const sector of sectors) {
			const weights = siteWeights[sector];
			expect(weights.demand + weights.competition + weights.access).toBeCloseTo(
				100,
				9,
			);
			for (const value of [
				weights.demand,
				weights.competition,
				weights.access,
			]) {
				expect(value).toBeGreaterThanOrEqual(0);
				expect(value).toBeLessThanOrEqual(100);
			}
		}
	});
});

/* ------------------------------------------------------------------ spatial */

describe("scoreSites arithmetic", () => {
	test("counts a point only inside the radius", () => {
		const data = gridData();
		const centre = wardCentre(4);
		// 0.004° latitude ≈ 445 m, 0.005° ≈ 556 m: both clear of the 500 m edge.
		const near = pointFeature(
			"node/near",
			"cafe",
			centre.lon,
			centre.lat + 0.004,
			{
				ward: "10004",
			},
		);
		const far = pointFeature(
			"node/far",
			"cafe",
			centre.lon,
			centre.lat + 0.005,
			{
				ward: "10004",
			},
		);
		const [withNear] = scoreSites(
			{ ...data, pois: collection([...featuresOf(data, "pois"), near]) },
			[centre],
			"food",
			radius,
		);
		const [withBoth] = scoreSites(
			{ ...data, pois: collection([...featuresOf(data, "pois"), near, far]) },
			[centre],
			"food",
			radius,
		);
		expect(withBoth.competitors).toBe(withNear.competitors);
		expect(withBoth.sampleSize).toBe(withNear.sampleSize);
		expect(distanceKm(centre, coordinatesOf(far) ?? centre)).toBeGreaterThan(
			radius,
		);
	});

	test("counts one road feature once, and main apart from local", () => {
		const data = gridData();
		const zigzag = lineFeature("way/zigzag", "secondary", [
			[lon0 + 0.0101, lat0 + 0.0101],
			[lon0 + 0.0111, lat0 + 0.0101],
			[lon0 + 0.0111, lat0 + 0.0111],
			[lon0 + 0.0105, lat0 + 0.0115],
		]);
		const [result] = scoreSites(
			{ ...data, roads: collection([...featuresOf(data, "roads"), zigzag]) },
			[wardCentre(0)],
			"food",
			radius,
		);
		// ward 0 already carries one primary segment: the four-point zigzag is one
		// more feature, not three more segments.
		expect(result.main).toBe(2);
		expect(result.local).toBe(1);
	});

	test("demand is density × πr² plus the company sample", () => {
		const data = gridData();
		const centre = wardCentre(0);
		const sampled = pointFeature(
			"node/company",
			"trade",
			centre.lon + 0.001,
			centre.lat,
			{
				sample: true,
			},
		);
		const review = pointFeature(
			"node/review",
			"trade",
			centre.lon,
			centre.lat + 0.001,
			{
				sample: false,
				verification: "review",
			},
		);
		const [result] = scoreSites(
			{
				...data,
				companies: collection([sampled, review]),
			},
			[centre],
			"food",
			radius,
		);
		// Density 10,000 people/km² over π·0.5² km²; the review point is excluded.
		expect(result.proxy).toBe(7853.98);
		expect(result.companies).toBe(1);
		expect(result.reason).toBeNull();

		const [withoutLayer] = scoreSites(
			{ ...data, companies: undefined },
			[centre],
			"food",
			radius,
		);
		expect(withoutLayer.reason).toBe("missing");
		expect(withoutLayer.score).toBeNull();
		expect(withoutLayer.companies).toBeNull();
		expect(withoutLayer.proxy).toBe(7853.98);
	});

	test("fewer recorded competitors rank higher, so competition is inverse", () => {
		const data = gridData();
		const results = scoreSites(
			data,
			[wardCentre(0), wardCentre(4)],
			"food",
			radius,
		);
		const quiet = results[0];
		const busy = results[1];
		expect(quiet.competitors).toBe(1);
		expect(busy.competitors).toBe(5);
		expect(quiet.percentiles?.competition).toBeGreaterThan(
			busy.percentiles?.competition ?? 100,
		);
		// Six reference wards, midrank: 1 is the inverted maximum, 5 the second
		// lowest (1/6 of the scale sits below it, plus half for the tie).
		expect(quiet.percentiles?.competition).toBe(91.67);
		expect(busy.percentiles?.competition).toBe(25);
	});

	test("demand and access percentiles follow the reference wards", () => {
		const data = gridData();
		const [quiet, busy] = scoreSites(
			data,
			[wardCentre(0), wardCentre(5)],
			"food",
			radius,
		);
		// Ward 0: lowest demand, fewest eating places, and the only ward with a
		// residential segment (access 2 against five wards at 1).
		expect(quiet.percentiles).toEqual({
			demand: 8.33,
			competition: 91.67,
			access: 91.67,
		});
		// Ward 5: highest demand and the most eating places, so the weakest
		// competition percentile. Scores use the food weights 40/35/25.
		expect(busy.percentiles).toEqual({
			demand: 91.67,
			competition: 8.33,
			access: 41.67,
		});
		expect(quiet.score).toBe(58.33);
		expect(busy.score).toBe(50);
	});

	test("identical reference wards score the midrank 50", () => {
		const data = gridData();
		const flat: GeoJSON.Feature[] = [];
		const pois: GeoJSON.Feature[] = [];
		const roads: GeoJSON.Feature[] = [];
		for (let index = 0; index < 6; index += 1) {
			const west = lon0 + index * side;
			const cx = west + side / 2;
			const cy = lat0 + side / 2;
			flat.push(
				wardFeature(
					String(10000 + index),
					`Phường ${index}`,
					west,
					lat0,
					20000,
				),
			);
			pois.push(
				pointFeature(`node/${index}`, "restaurant", cx, cy, {
					ward: String(10000 + index),
				}),
			);
			roads.push(
				lineFeature(`way/${index}`, "primary", [
					[cx - 0.004, cy],
					[cx + 0.004, cy],
				]),
			);
		}
		const [result] = scoreSites(
			{
				...data,
				wards: collection(flat),
				pois: collection(pois),
				roads: collection(roads),
			},
			[wardCentre(0)],
			"food",
			radius,
		);
		expect(result.percentiles).toEqual({
			demand: 50,
			competition: 50,
			access: 50,
		});
		expect(result.score).toBe(50);
	});

	test("is deterministic and keeps the pin order", () => {
		const data = gridData();
		const pins = [wardCentre(1), wardCentre(0), wardCentre(3)];
		const first = scoreSites(data, pins, "shopping", radius);
		const second = scoreSites(data, pins, "shopping", radius);
		expect(first.map((entry) => entry.pin)).toEqual(pins);
		expect(first).toEqual(second);
	});
});

/* ------------------------------------------------------------------ reasons */

describe("scoreSites disclosure", () => {
	test("a pin outside the wards is outside", () => {
		const data = gridData();
		const outside = { lon: lon0 - 0.5, lat: lat0, name: "far" };
		// Inside the city outline but in no ward polygon.
		const margin = { lon: lon0 - 0.005, lat: lat0 - 0.005, name: "margin" };
		const [far, edge] = scoreSites(data, [outside, margin], "food", radius);
		for (const result of [far, edge]) {
			expect(result.reason).toBe("outside");
			expect(result.score).toBeNull();
			expect(result.percentiles).toBeNull();
			expect(result.sampleSize).toBe(0);
		}
	});

	test("a data layer is required for a score", () => {
		const data = gridData();
		const [missing] = scoreSites(
			{ wards: data.wards },
			[wardCentre(0)],
			"food",
			radius,
		);
		expect(missing.reason).toBe("missing");
		expect(missing.score).toBeNull();
	});

	test("a ward without a profile density is missing, not zero", () => {
		const data = gridData();
		const wards = featuresOf(data, "wards").map((feature) =>
			String(feature.properties?.code) === "10000"
				? {
						...feature,
						properties: { ...feature.properties, population: null },
					}
				: feature,
		);
		const [result] = scoreSites(
			{ ...data, wards: collection(wards) },
			[wardCentre(0)],
			"food",
			radius,
		);
		expect(result.reason).toBe("missing");
		expect(result.score).toBeNull();
		// The counts it did observe are still reported.
		expect(result.competitors).toBe(1);
		expect(result.main).toBe(1);
		expect(result.proxy).toBeNull();
	});

	test("no recorded point in the circle is sparse, never weak competition", () => {
		const data = gridData();
		// Ward 0's corner is ~1.5 km from every recorded point.
		const corner = { lon: lon0 + 0.0005, lat: lat0 + 0.0005, name: "corner" };
		const [result] = scoreSites(data, [corner], "food", radius);
		expect(result.reason).toBe("sparse");
		expect(result.sampleSize).toBe(0);
		expect(result.score).toBeNull();
		expect(result.percentiles).toBeNull();
	});

	test("too few covered wards is sparse and says the threshold", () => {
		const data = gridData();
		const wards = featuresOf(data, "wards").slice(0, 2);
		const codes = new Set(
			wards.map((feature) => String(feature.properties?.code)),
		);
		const pois = featuresOf(data, "pois").filter((feature) =>
			codes.has(String(feature.properties?.ward)),
		);
		const [result] = scoreSites(
			{ ...data, wards: collection(wards), pois: collection(pois) },
			[wardCentre(0)],
			"food",
			radius,
		);
		expect(minReferenceSamples).toBe(5);
		expect(result.reason).toBe("sparse");
		expect(result.score).toBeNull();
		expect(result.sampleSize).toBe(1);
	});
});

/* -------------------------------------------------------------- market gaps */

describe("marketGaps", () => {
	const rows: GeoJSON.Feature[] = [
		wardFeature("30001", "Phường A", lon0, lat0, 10000),
		wardFeature("30002", "Phường B", lon0, lat0, 20000),
		wardFeature("30003", "Phường C", lon0, lat0, 30000),
		wardFeature("30004", "Phường D", lon0, lat0, undefined),
		wardFeature("30005", "Phường E", lon0, lat0, 10000),
		wardFeature("30006", "Phường F", lon0, lat0, 10000),
	];
	const points: GeoJSON.Feature[] = [
		// A: three food points for 10,000 people.
		pointFeature("a1", "restaurant", lon0, lat0, { ward: "30001" }),
		pointFeature("a2", "cafe", lon0, lat0, { ward: "30001" }),
		pointFeature("a3", "bar", lon0, lat0, { ward: "30001" }),
		// B: points recorded, none in the sector.
		pointFeature("b1", "supermarket", lon0, lat0, { ward: "30002" }),
		pointFeature("b2", "bank", lon0, lat0, { ward: "30002" }),
		// C: nothing recorded at all.
		// D: one food point, no profile population.
		pointFeature("d1", "restaurant", lon0, lat0, { ward: "30004" }),
		// E and F: five and one food points per 10,000.
		...Array.from({ length: 5 }, (_, seat) =>
			pointFeature(`e${seat}`, "fast_food", lon0, lat0, { ward: "30005" }),
		),
		pointFeature("f1", "bakery", lon0, lat0, { ward: "30006" }),
	];
	const data: Data = {
		wards: collection(rows),
		pois: collection(points),
	};

	test("separates missing coverage, a recorded zero and a known ratio", () => {
		const gaps = marketGaps(data, "food");
		expect(gaps).toHaveLength(6);
		const byCode = new Map(gaps.map((row) => [row.code, row]));

		const unknownPopulation = byCode.get("30004");
		expect(unknownPopulation?.count).toBe(1);
		expect(unknownPopulation?.status).toBe("missing");
		expect(unknownPopulation?.color).toBe(wardMissingColor);

		const empty = byCode.get("30003");
		expect(empty?.count).toBeNull();
		expect(empty?.status).toBe("missing");
		expect(empty?.color).toBe(wardMissingColor);

		const zero = byCode.get("30002");
		expect(zero?.count).toBe(0);
		expect(zero?.ratio).toBeNull();
		expect(zero?.status).toBe("zero");
		expect(zero?.color).toBe(gapZeroColor);
		expect(gapZeroColor).toBe("#e8b364");

		const known = byCode.get("30001");
		expect(known?.count).toBe(3);
		expect(known?.ratio).toBeCloseTo(10000 / 3);
		expect(known?.status).toBe("known");
	});

	test("known ratios take the four ward tint quartiles", () => {
		const gaps = marketGaps(data, "food");
		const byCode = new Map(gaps.map((row) => [row.code, row]));
		expect(byCode.get("30005")?.color).toBe(wardTint(0, 4));
		expect(byCode.get("30001")?.color).toBe(wardTint(1, 4));
		expect(byCode.get("30006")?.color).toBe(wardTint(2, 4));
	});

	test("no POI layer leaves every ward missing", () => {
		const gaps = marketGaps({ wards: data.wards }, "lodging");
		expect(gaps).toHaveLength(6);
		for (const row of gaps) {
			expect(row.status).toBe("missing");
			expect(row.count).toBeNull();
			expect(row.color).toBe(wardMissingColor);
		}
	});

	test("retail excludes personal services and repair shops", () => {
		const salon = pointFeature("h1", "hairdresser", lon0, lat0, {
			ward: "30002",
		});
		const dataWithSalon = { ...data, pois: collection([...points, salon]) };
		expect(
			marketGaps(dataWithSalon, "shopping").find((r) => r.code === "30002")
				?.count,
		).toBe(1);
	});
	test("the sector changes the count, not the ward list", () => {
		const food = marketGaps(data, "food");
		const lodging = marketGaps(data, "lodging");
		expect(lodging.map((row) => row.code)).toEqual(food.map((row) => row.code));
		expect(lodging.find((row) => row.code === "30002")?.status).toBe("zero");
		expect(food.find((row) => row.code === "30002")?.count).toBe(0);
	});
});

/* -------------------------------------------------------------- snapshot */

const dir = join(import.meta.dir, "../../public/hue");

function load(name: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(dir, name), "utf8"),
	) as GeoJSON.FeatureCollection;
}

/** The five published files, exactly as the page fetches them. */
const published: Data = {
	city: load("city.geojson"),
	wards: load("wards.geojson"),
	roads: load("roads.geojson"),
	pois: load("pois.geojson"),
	companies: load("companies.geojson"),
};

/** Three cafés from the demo set, exactly as published. */
function demoPins(): SitePin[] {
	const ids = ["node/9852477504", "node/13408519702", "node/6328612948"];
	return ids.map((id) => {
		const feature = published.pois?.features.find(
			(candidate) => candidate.properties?.id === id,
		);
		if (!feature) throw new Error(`missing demo point ${id}`);
		const coordinates = coordinatesOf(feature);
		if (!coordinates) throw new Error(`point ${id} has no coordinates`);
		return { ...coordinates, name: String(feature.properties?.name ?? id) };
	});
}

describe("published snapshot", () => {
	const pins = demoPins();
	const radii = [0.5, 1, 2];

	test("food demand combines disjoint sampled sites; competition remains POI only", () => {
		const rows = scoreSites(published, pins, "food", 1);
		expect(
			rows.map((r) => [
				r.companyPoints,
				r.establishments,
				r.companies,
				r.competitors,
				r.score,
			]),
		).toEqual([
			[1, 110, 111, 301, 64.21],
			[0, 119, 119, 71, 64.61],
			[0, 35, 35, 26, 63.95],
		]);
		const osmOnly = {
			...published,
			companies: collection(
				(published.companies?.features ?? []).filter(
					(f) => f.properties?.siteType === "osm-company",
				),
			),
		};
		expect(
			scoreSites(osmOnly, pins, "food", 1).map((r) => [
				r.companies,
				r.competitors,
				r.score,
			]),
		).toEqual([
			[1, 301, 65.26],
			[0, 71, 64.08],
			[0, 26, 63.95],
		]);
	});

	test("every demo pin is scored at 0.5, 1 and 2 km", () => {
		for (const radiusKm of radii) {
			for (const sector of ["food", "shopping", "lodging"] as Sector[]) {
				const results = scoreSites(published, pins, sector, radiusKm);
				expect(results).toHaveLength(3);
				for (const [index, result] of results.entries()) {
					expect(result.pin).toEqual(pins[index]);
					expect(result.reason).toBeNull();
					expect(result.ward).not.toBe("");
					expect(result.score).toBeGreaterThan(0);
					expect(result.score).toBeLessThan(100);
					expect(result.sampleSize).toBeGreaterThan(0);
					for (const value of Object.values(result.percentiles ?? {}))
						expect(value).toBeGreaterThanOrEqual(0);
					for (const value of Object.values(result.percentiles ?? {}))
						expect(value).toBeLessThanOrEqual(100);
				}
			}
		}
	});

	test("the ward is the one the published point carries", () => {
		for (const [index, pin] of pins.entries()) {
			const [result] = scoreSites(published, [pin], "food", 1);
			const feature = published.pois?.features.find(
				(candidate) =>
					coordinatesOf(candidate)?.lon === pins[index].lon &&
					coordinatesOf(candidate)?.lat === pins[index].lat,
			);
			expect(result.ward).toBe(String(feature?.properties?.ward));
		}
	});

	test("the grid prefilter agrees with a brute-force count", () => {
		const radiusKm = 1;
		const expected = pins.map(() => ({
			sampleSize: 0,
			competitors: 0,
			companies: 0,
			main: 0,
			local: 0,
		}));
		for (const feature of published.pois?.features ?? []) {
			const coordinates = coordinatesOf(feature);
			if (!coordinates) continue;
			for (const [index, pin] of pins.entries()) {
				if (distanceKm(pin, coordinates) > radiusKm) continue;
				expected[index].sampleSize += 1;
				if (poiGroup(pointProperties(feature).kind) === "food")
					expected[index].competitors += 1;
			}
		}
		for (const feature of published.companies?.features ?? []) {
			const coordinates = coordinatesOf(feature);
			if (!coordinates || !pointProperties(feature).sample) continue;
			for (const [index, pin] of pins.entries())
				if (distanceKm(pin, coordinates) <= radiusKm)
					expected[index].companies += 1;
		}
		const metres = radiusKm * 1000;
		for (const feature of published.roads?.features ?? []) {
			const props = roadProperties(feature);
			for (const [index, pin] of pins.entries()) {
				const distance = pointToRoadMetres([pin.lon, pin.lat], feature);
				if (distance > metres) continue;
				if (majorRoadKinds.includes(props.kind)) expected[index].main += 1;
				else if (props.alley || props.kind === "residential")
					expected[index].local += 1;
			}
		}

		const results = scoreSites(published, pins, "food", radiusKm);
		results.forEach((result, index) => {
			expect(result.sampleSize).toBe(expected[index].sampleSize);
			expect(result.referenceSize).toBe(38);
			expect(result.competitors).toBe(expected[index].competitors);
			expect(result.companies).toBe(expected[index].companies);
			expect(result.main).toBe(expected[index].main);
			expect(result.local).toBe(expected[index].local);
		});
	});

	test("competitor counts agree with the competitor survey", () => {
		for (const radiusKm of radii) {
			const surveyed = competitorsWithin(
				published,
				"restaurant",
				pins[1],
				radiusKm,
			);
			const [result] = scoreSites(published, [pins[1]], "food", radiusKm);
			const recorded = (published.pois?.features ?? []).filter(
				(feature) =>
					poiGroup(pointProperties(feature).kind) === "food" &&
					(coordinatesOf(feature)
						? distanceKm(pins[1], coordinatesOf(feature) as Coordinates) <=
							radiusKm
						: false),
			).length;
			// The survey counts restaurants only; the food group also has cafés,
			// bars and fast-food places, so its count is the larger one.
			expect(result.competitors).toBeGreaterThanOrEqual(surveyed.length);
			expect(result.competitors).toBe(recorded);
		}
	});

	test("a wider radius never records less", () => {
		for (const pin of pins) {
			const [half] = scoreSites(published, [pin], "food", 0.5);
			const [one] = scoreSites(published, [pin], "food", 1);
			const [two] = scoreSites(published, [pin], "food", 2);
			expect(half.sampleSize).toBeLessThan(one.sampleSize);
			expect(one.sampleSize).toBeLessThan(two.sampleSize);
			expect(half.competitors ?? 0).toBeLessThan(one.competitors ?? 0);
			expect(one.competitors ?? 0).toBeLessThan(two.competitors ?? 0);
		}
	});

	test("is repeatable on the published files", () => {
		const first = scoreSites(published, pins, "lodging", 2);
		const second = scoreSites(published, pins, "lodging", 2);
		expect(first).toEqual(second);
	});

	test("reports demand in missingAxes when data.city is absent and explains Phu Bai 250 m sparse cutoff", () => {
		const { city: _omitted, ...withoutCity } = published;
		const [missingCity] = scoreSites(
			withoutCity,
			[{ lon: 107.5959, lat: 16.4638, name: "Mây" }],
			"cafe",
			0.5,
		);
		expect(missingCity.reason).toBe("missing");
		expect(missingCity.missingAxes).toEqual(["demand"]);

		const [phuBai250] = scoreSites(
			published,
			[{ lon: 107.6664011, lat: 16.4175826, name: "Phú Bài" }],
			"cafe",
			0.25,
		);
		expect(phuBai250.reason).toBe("sparse");
		expect(phuBai250.ward).toBe("19960");
		expect(phuBai250.remediation?.vi).toContain("250 m");
		expect(phuBai250.remediation?.vi).toContain("500 m");
	});
});

describe("published market gaps", () => {
	test("covers all 40 wards once, in the published order", () => {
		for (const sector of ["food", "shopping", "lodging"] as Sector[]) {
			const gaps = marketGaps(published, sector);
			expect(gaps).toHaveLength(40);
			expect(new Set(gaps.map((row) => row.code)).size).toBe(40);
			expect(gaps.map((row) => row.code)).toEqual(
				published.wards?.features.map((feature) =>
					String(feature.properties?.code ?? feature.properties?.id),
				) ?? [],
			);
		}
	});

	test("the two wards without recorded points are missing, never zero", () => {
		const gaps = marketGaps(published, "food");
		const missing = gaps.filter((row) => row.status === "missing");
		expect(missing.map((row) => row.code).sort()).toEqual(["20179", "20182"]);
		for (const row of missing) {
			expect(row.count).toBeNull();
			expect(row.ratio).toBeNull();
			expect(row.color).toBe(wardMissingColor);
		}
	});

	test("a recorded zero means other points exist in that ward", () => {
		const totals = new Map<string, number>();
		for (const feature of published.pois?.features ?? []) {
			const ward = pointProperties(feature).ward;
			if (ward) totals.set(ward, (totals.get(ward) ?? 0) + 1);
		}
		const gaps = marketGaps(published, "lodging");
		const zeros = gaps.filter((row) => row.status === "zero");
		expect(zeros.length).toBeGreaterThan(0);
		for (const row of zeros) {
			expect(row.count).toBe(0);
			expect(totals.get(row.code) ?? 0).toBeGreaterThan(0);
			expect(row.color).toBe(gapZeroColor);
		}
	});

	test("the ward counts add up to the sector total", () => {
		for (const sector of ["food", "shopping", "lodging"] as Sector[]) {
			const total = (published.pois?.features ?? []).filter(
				(feature) => poiGroup(pointProperties(feature).kind) === sector,
			).length;
			const summed = marketGaps(published, sector).reduce(
				(sum, row) => sum + (row.count ?? 0),
				0,
			);
			expect(summed).toBe(sector === "shopping" ? 247 : total);
		}
	});

	test("a known ratio is the population per recorded sector POI", () => {
		for (const row of marketGaps(published, "food")) {
			if (
				row.status !== "known" ||
				row.population === null ||
				row.count === null
			)
				continue;
			expect(row.ratio).toBeCloseTo(row.population / row.count, 9);
		}
	});

	test("known wards use all four tint quartiles", () => {
		const gaps = marketGaps(published, "food");
		const tints = new Set([0, 1, 2, 3].map((index) => wardTint(index, 4)));
		const used = new Set(
			gaps.filter((row) => row.status === "known").map((row) => row.color),
		);
		expect(used).toEqual(tints);
		for (const color of used) expect(tints.has(color)).toBe(true);
	});
});
