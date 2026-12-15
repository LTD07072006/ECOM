/**
 * Huế site comparison — the checked-in reference set and the compact road box
 * index that keep a click or a radius change inside one frame.
 *
 * The fast path is only ever accepted through comparisons with the direct one:
 * the same published layers, scored twice, must produce the same numbers. The
 * version assertion below is the invalidation: regenerate whenever a published
 * layer changes, otherwise this file fails before the page can show a stale
 * reference set.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { layerVersion } from "../../src/features/hue/dataset-version";
import type { Data } from "../../src/features/hue/model";
import { coordinatesOf, pointProperties } from "../../src/features/hue/points";
import {
	pointToRoadMetres,
	roadProperties,
} from "../../src/features/hue/roads";
import {
	liveReferenceSamples,
	type Sector,
	scoreSites,
} from "../../src/features/hue/site-score";
import { majorRoadKinds } from "../../src/features/hue/competition";
import {
	precomputedSamples,
	roadBoxes,
} from "../../src/features/hue/site-index";
import {
	SITE_REFERENCE_COUNTS,
	SITE_REFERENCE_VERSION,
} from "../../src/features/hue/site-reference.generated";
import {
	ROAD_BOX_FEATURES,
	ROAD_BOX_ORIGIN,
	ROAD_BOX_UNITS,
} from "../../src/features/hue/site-road-box.generated";

/* --------------------------------------------------------------- fixtures */

const dir = join(import.meta.dir, "../../public/hue");

function load(name: string): GeoJSON.FeatureCollection {
	return JSON.parse(
		readFileSync(join(dir, `${name}.geojson`), "utf8"),
	) as GeoJSON.FeatureCollection;
}

/** The five published files, exactly as the page fetches them. */
const published: Data = {
	city: load("city"),
	wards: load("wards"),
	roads: load("roads"),
	pois: load("pois"),
	companies: load("companies"),
};

/** The same layers carrying the served content digest, i.e. the fast path. */
const versioned: Data = { ...published, version: SITE_REFERENCE_VERSION };

const sectors: readonly Sector[] = ["food", "shopping", "lodging"];
const radii = [0.5, 1, 2] as const;

/** The three café marks the comparison panel's preset adds. */
function demoPins(): { lon: number; lat: number; name: string }[] {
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

/** Five recorded points spread across the city, including the sparse edges. */
function spreadPins(): { lon: number; lat: number; name: string }[] {
	const found: { lon: number; lat: number; name: string }[] = [];
	for (const [index, feature] of (published.pois?.features ?? []).entries()) {
		if (index % 587 !== 0) continue;
		const coordinates = coordinatesOf(feature);
		if (!coordinates) continue;
		found.push({
			...coordinates,
			name: pointProperties(feature).name || `point-${index}`,
		});
		if (found.length === 5) break;
	}
	return found;
}

/* ------------------------------------------------------------- invalidation */

describe("site reference invalidation", () => {
	test("the checked-in reference belongs to the published layers", async () => {
		expect(await layerVersion(dir)).toBe(SITE_REFERENCE_VERSION);
	});

	test("the reference counts are the published feature counts", () => {
		expect(SITE_REFERENCE_COUNTS.wards).toBe(
			published.wards?.features.length ?? -1,
		);
		expect(SITE_REFERENCE_COUNTS.roads).toBe(
			published.roads?.features.length ?? -1,
		);
		expect(SITE_REFERENCE_COUNTS.pois).toBe(
			published.pois?.features.length ?? -1,
		);
		expect(SITE_REFERENCE_COUNTS.companies).toBe(
			published.companies?.features.length ?? -1,
		);
		expect(SITE_REFERENCE_COUNTS.city).toBe(
			published.city?.features.length ?? -1,
		);
	});

	test("the road index covers every road feature", () => {
		expect(ROAD_BOX_FEATURES).toBe(published.roads?.features.length ?? -1);
		const boxes = roadBoxes(versioned);
		expect(boxes).not.toBeNull();
		expect(boxes?.features).toBe(ROAD_BOX_FEATURES);
		expect(boxes?.quads.length).toBe(ROAD_BOX_FEATURES * 4);
	});

	test("a layer without the served digest is not served from the index", () => {
		expect(roadBoxes(published)).toBeNull();
		expect(precomputedSamples(published, "food", 1)).toBeNull();
		expect(roadBoxes({ ...published, version: "stale" })).toBeNull();
		expect(
			precomputedSamples({ ...published, version: "stale" }, "food", 1),
		).toBeNull();
	});

	test("a changed feature count falls back even with the right digest", () => {
		const roads = published.roads;
		if (!roads) throw new Error("no road layer");
		const short = {
			...published,
			version: SITE_REFERENCE_VERSION,
			roads: { ...roads, features: roads.features.slice(0, 100) },
		};
		expect(roadBoxes(short)).toBeNull();
		expect(precomputedSamples(short, "food", 1)).toBeNull();
	});
});

/* --------------------------------------------------- reference set contents */

describe("checked-in reference set", () => {
	test("every sector and radius reproduces the direct sample set", () => {
		for (const sector of sectors) {
			for (const radiusKm of radii) {
				const direct = liveReferenceSamples(published, sector, radiusKm);
				const fast = precomputedSamples(versioned, sector, radiusKm);
				expect(fast).not.toBeNull();
				expect(fast?.length).toBe(38);
				expect(fast).toEqual(direct);
				expect(fast?.map((row) => row.ward)).toEqual(
					direct.map((row) => row.ward),
				);
			}
		}
	});

	test("a sector or radius that was never generated falls back", () => {
		expect(precomputedSamples(versioned, "food", 3)).toBeNull();
		expect(precomputedSamples(versioned, "industry", 1)).toBeNull();
	});
});

/* ------------------------------------------------------- road box geometry */

describe("road box index", () => {
	/** The published box of one feature, or null when it has no coordinates. */
	function trueBox(
		feature: GeoJSON.Feature,
	): [number, number, number, number] | null {
		const box: [number, number, number, number] = [
			Number.POSITIVE_INFINITY,
			Number.POSITIVE_INFINITY,
			Number.NEGATIVE_INFINITY,
			Number.NEGATIVE_INFINITY,
		];
		const walk = (value: unknown): void => {
			if (!Array.isArray(value)) return;
			const [first, second] = value;
			if (typeof first === "number" && typeof second === "number") {
				if (!Number.isFinite(first) || !Number.isFinite(second)) return;
				box[0] = Math.min(box[0], first);
				box[1] = Math.min(box[1], second);
				box[2] = Math.max(box[2], first);
				box[3] = Math.max(box[3], second);
				return;
			}
			for (const child of value) walk(child);
		};
		walk((feature.geometry as { coordinates?: unknown } | null)?.coordinates);
		return Number.isFinite(box[0]) ? box : null;
	}

	test("a quantised box never cuts a road out of a radius", () => {
		const boxes = roadBoxes(versioned);
		if (!boxes) throw new Error("no road index");
		const quantum = 1 / ROAD_BOX_UNITS;
		const features = published.roads?.features ?? [];
		let dead = 0;
		features.forEach((feature, index) => {
			const base = index * 4;
			const west =
				ROAD_BOX_ORIGIN.lon + (boxes.quads[base] ?? 0) / ROAD_BOX_UNITS;
			const south =
				ROAD_BOX_ORIGIN.lat + (boxes.quads[base + 1] ?? 0) / ROAD_BOX_UNITS;
			const east =
				ROAD_BOX_ORIGIN.lon + (boxes.quads[base + 2] ?? 0) / ROAD_BOX_UNITS;
			const north =
				ROAD_BOX_ORIGIN.lat + (boxes.quads[base + 3] ?? 0) / ROAD_BOX_UNITS;
			const truth = trueBox(feature);
			if (!truth) {
				dead += 1;
				// No coordinates: the row is stored as an empty box and never matches.
				expect((boxes.quads[base + 2] ?? 0) < (boxes.quads[base] ?? 0)).toBe(
					true,
				);
				return;
			}
			expect(west).toBeLessThanOrEqual(truth[0] + quantum);
			expect(south).toBeLessThanOrEqual(truth[1] + quantum);
			expect(east).toBeGreaterThanOrEqual(truth[2] - quantum);
			expect(north).toBeGreaterThanOrEqual(truth[3] - quantum);
		});
		expect(dead).toBe(0);
	});

	test("the box prefilter keeps every road the brute-force count finds", () => {
		const pins = [...demoPins(), ...spreadPins()].slice(0, 4);
		for (const radiusKm of radii) {
			const metres = radiusKm * 1000;
			for (const pin of pins) {
				// The two counted classes: a major road, or an alley and residential one.
				let expected = 0;
				for (const feature of published.roads?.features ?? []) {
					const props = roadProperties(feature);
					if (!majorRoadKinds.includes(props.kind)) {
						if (!props.alley && props.kind !== "residential") continue;
					}
					if (pointToRoadMetres([pin.lon, pin.lat], feature) > metres) continue;
					expected += 1;
				}
				const [fast] = scoreSites(versioned, [pin], "food", radiusKm);
				const [direct] = scoreSites(published, [pin], "food", radiusKm);
				expect(fast.main).toBe(direct.main);
				expect(fast.local).toBe(direct.local);
				expect((fast.main ?? 0) + (fast.local ?? 0)).toBe(expected);
			}
		}
	});
});

/* ------------------------------------------------------------ fast vs direct */

describe("precomputed path equals the direct path", () => {
	test("the demo pins score identically at every sector and radius", () => {
		const pins = demoPins();
		for (const sector of sectors) {
			for (const radiusKm of radii) {
				const fast = scoreSites(versioned, pins, sector, radiusKm);
				const direct = scoreSites(published, pins, sector, radiusKm);
				expect(fast).toEqual(direct);
				for (const result of fast) expect(result.score).not.toBeNull();
			}
		}
	});

	test("pins across the city score identically", () => {
		const pins = spreadPins();
		for (const radiusKm of radii) {
			for (const sector of sectors) {
				expect(scoreSites(versioned, pins, sector, radiusKm)).toEqual(
					scoreSites(published, pins, sector, radiusKm),
				);
			}
		}
	});

	test("a missing layer is still missing on the fast path", () => {
		const [result] = scoreSites(
			{
				wards: versioned.wards,
				pois: versioned.pois,
				version: SITE_REFERENCE_VERSION,
			},
			demoPins().slice(0, 1),
			"food",
			1,
		);
		expect(result.reason).toBe("missing");
		expect(result.score).toBeNull();
	});

	test("a same-shape edit behind a matching digest is served from the file", () => {
		// The digest is the contract: a layer edited without changing its digest or
		// its feature count cannot happen on the page, which is why the reference
		// set is trusted here. This test proves the fast path is the one in use: the
		// wards the pins sit in keep their profile, so the pins' own demand cannot
		// move, while every other ward's density is multiplied by ten.
		const pins = demoPins();
		const direct = scoreSites(published, pins, "food", 1);
		const own = new Set(direct.map((result) => result.ward));
		expect(own.size).toBe(pins.length);
		const wards = published.wards;
		if (!wards) throw new Error("no ward layer");
		const edited: GeoJSON.FeatureCollection = {
			...wards,
			features: wards.features.map((feature) => {
				const code = String(
					feature.properties?.code ?? feature.properties?.id ?? "",
				);
				const population = feature.properties?.population;
				if (own.has(code) || typeof population !== "number") return feature;
				return {
					...feature,
					properties: { ...feature.properties, population: population * 10 },
				};
			}),
		};
		const editedDirect = scoreSites(
			{ ...published, wards: edited },
			pins,
			"food",
			1,
		);
		const behindDigest = scoreSites(
			{ ...published, wards: edited, version: SITE_REFERENCE_VERSION },
			pins,
			"food",
			1,
		);
		expect(editedDirect).not.toEqual(direct);
		expect(behindDigest).toEqual(direct);
	});
});
