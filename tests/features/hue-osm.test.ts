import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { osmSnapshot } from "../../src/features/hue/points";

type Geometry = { type: string; coordinates: unknown };
type Feature = {
	type: string;
	properties: Record<string, unknown>;
	geometry: Geometry;
};
type Collection = { type: string; features: Feature[] };

const dir = join(import.meta.dir, "../../public/hue");

function load(name: string): Collection {
	return JSON.parse(readFileSync(join(dir, name), "utf8")) as Collection;
}

function positions(geometry: Geometry): [number, number][] {
	if (geometry.type === "Point")
		return [geometry.coordinates as [number, number]];
	if (geometry.type === "LineString")
		return geometry.coordinates as [number, number][];
	if (geometry.type === "MultiLineString" || geometry.type === "Polygon") {
		return (geometry.coordinates as [number, number][][]).flat();
	}
	return (geometry.coordinates as [number, number][][][]).flat(2) as [
		number,
		number,
	][];
}

// Huế after the 2025 arrangement: roughly 15.9–16.8°N, 106.9–108.4°E.
function expectHueBounds(collection: Collection) {
	for (const item of collection.features) {
		for (const [lng, lat] of positions(item.geometry)) {
			expect(lng).toBeGreaterThan(106.5);
			expect(lng).toBeLessThan(108.5);
			expect(lat).toBeGreaterThan(15.5);
			expect(lat).toBeLessThan(17);
		}
	}
}

/**
 * Counts describe one HOT extract (đường/điểm, ảnh chụp 03/12/2026) and one
 * OCHA COD-AB release. They are measurements of that snapshot, not timeless
 * rules about Huế: a new extract updates this object. Rules that must always
 * hold (schema, id preservation, no name-only merging) are asserted separately.
 */
const SNAPSHOT = {
	date: "2026-12-03",
	roads: 30444,
	alleys: 259,
	pois: 2935,
	unnamedPois: 1181,
	/** 10 reference nodes + 9 review nodes (wrong-ward post-2025 or duplicate). */
	companies: 19,
	companySample: 10,
	/** 34 OSM company nodes in the source extract. */
	companySources: 34,
	/** POIs whose point comes from an area footprint (representative_point). */
	representative: 542,
	establishments: 456,
	withAddress: 591,
	withOpeningHours: 292,
	/** Coordinate collisions in pois.geojson: 4 named pairs + 1 unnamed pair. */
	duplicatePoiCoordinates: 5,
	sameNamePoiDuplicates: 4,
} as const;

test("OSM detail dates track the audited extract", () =>
	expect(osmSnapshot).toBe(SNAPSHOT.date));

const VERIFICATION = new Set(["unverified", "representative", "review"]);

const roads = load("roads.geojson");
const pois = load("pois.geojson");
const businesses = load("companies.geojson");
const companies = {
	...businesses,
	features: businesses.features.filter((item) => !item.properties.source),
};

test("additional sites are sourced, multisector and not registry records", () => {
	const sites = businesses.features.filter(
		(item) => item.properties.source === "overture",
	);
	const sampleSites = sites.filter((item) => item.properties.sample === true);
	const reviewSites = sites.filter((item) => item.properties.sample === false);
	expect(sites).toHaveLength(932);
	expect(sampleSites).toHaveLength(762);
	expect(reviewSites).toHaveLength(170);
	expect(
		businesses.features.filter(
			(item) => item.properties.verifiedBusiness === true,
		),
	).toHaveLength(37);
	expect(
		new Set(businesses.features.map((f) => String(f.geometry.coordinates)))
			.size,
	).toBe(951);
	const key = (f: Feature) =>
		String(f.properties.name ?? "")
			.normalize("NFD")
			.toLowerCase()
			.replaceAll("đ", "d")
			.replace(/[^a-z0-9]/g, "");
	const sources = [...pois.features, ...companies.features].map((f) => ({
		name: key(f),
		coords: positions(f.geometry)[0],
	}));
	for (const site of sites) {
		const [lon, lat] = positions(site.geometry)[0];
		const n = key(site);
		expect(
			sources.some(
				({ name, coords: [x, y] }) =>
					(x === lon && y === lat) ||
					(Math.abs(x - lon) < 0.001 &&
						Math.hypot((x - lon) * 106600, (y - lat) * 111200) <= 50 &&
						(name === n ||
							(name.length > 4 && n.includes(name)) ||
							(n.length > 4 && name.includes(n)))),
			),
		).toBe(false);
	}
	expect(
		new Set(sites.map((site) => site.properties.kind)).size,
	).toBeGreaterThan(10);
	expect(
		new Set(businesses.features.map((site) => site.properties.id)).size,
	).toBe(businesses.features.length);
	for (const { properties: props, geometry } of sites) {
		expect(props.id).toMatch(/^overture\/[a-f0-9-]{36}$/);
		expect(props.sourceDate).toBe("2026-11-18");
		expect(props.verification).toBe(
			props.sample === false ? "review" : "unverified",
		);
		if (props.verifiedBusiness === true) {
			expect(props.sample).toBe(true);
			expect(typeof props.enterpriseCode).toBe("string");
			expect(typeof props.evidence).toBe("string");
		} else {
			expect(props.enterpriseCode).toBeUndefined();
		}
		expect(props.siteType).toBe("overture-place");
		expect(props.name).not.toMatch(
			/homestay|hostel|villa\b|chợ đông ba|bảo tàng|chùa diệu đế|national park|vườn quốc gia|^cầu\s+|^trường\s+(?:thpt|thcs|tiểu học|mầm non|chính trị|cao đẳng)/i,
		);
		expect(props.name).not.toMatch(/(?:\d[ .-]*){8}|https?:|@/i);
		expect(geometry.type).toBe("Point");
	}
	const normName = (value: unknown) =>
		String(value ?? "")
			.normalize("NFD")
			.replace(/\p{Mn}/gu, "")
			.replaceAll("đ", "d")
			.replaceAll("Đ", "D")
			.toLowerCase()
			.replace(/\s+/g, " ")
			.trim();
	const distanceM = (a: [number, number], b: [number, number]) => {
		const r = 6371008.8;
		const p1 = (a[1] * Math.PI) / 180;
		const p2 = (b[1] * Math.PI) / 180;
		const dp = ((b[1] - a[1]) * Math.PI) / 180;
		const dl = ((b[0] - a[0]) * Math.PI) / 180;
		const h =
			Math.sin(dp / 2) ** 2 +
			Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
		return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
	};
	// Same-name Overture rows keep multi-branch chains > 500 m apart and never
	// retain near-duplicates <= 150 m apart.
	const byName = new Map<string, Feature[]>();
	for (const site of sites) {
		const n = normName(site.properties.name);
		byName.set(n, [...(byName.get(n) ?? []), site]);
	}
	for (const group of byName.values()) {
		for (let i = 0; i < group.length; i += 1) {
			for (let j = i + 1; j < group.length; j += 1) {
				expect(
					distanceM(
						positions(group[i].geometry)[0],
						positions(group[j].geometry)[0],
					),
				).toBeGreaterThan(150);
			}
		}
	}
	for (const review of reviewSites) {
		expect(review.properties.sample).toBe(false);
		expect(review.properties.verification).toBe("review");
		const hasSharedName =
			(byName.get(normName(review.properties.name))?.length ?? 0) > 1;
		const hasReviewReason =
			typeof review.properties.reviewReason === "string" &&
			review.properties.reviewReason.trim().length > 0;
		expect(hasSharedName || hasReviewReason).toBe(true);
	}
	// Multi-branch retail chains are preserved instead of city-wide name-merged.
	expect(byName.get("dien may xanh")).toHaveLength(5);
	expect(byName.get("viettel store")).toHaveLength(3);
	expect(byName.get("fpt shop")).toHaveLength(2);
});

describe("Huế OSM layers", () => {
	test("exclude rejected access instructions before search and map rendering", () => {
		for (const layer of [pois, companies]) {
			for (const item of layer.features) {
				expect(item.properties.sourceIds).not.toContain("node/12622178803");
				expect(item.properties.name).not.toMatch(/illegal entrance to palace/i);
			}
		}
	});

	test("are WGS84 feature collections", () => {
		for (const collection of [roads, pois, companies]) {
			expect(collection.type).toBe("FeatureCollection");
			expect(collection.features.length).toBeGreaterThan(0);
		}
		expectHueBounds(roads);
		expectHueBounds(pois);
		expectHueBounds(companies);
	});

	test("keep ids unique and names as strings", () => {
		for (const collection of [roads, pois, companies]) {
			const ids = collection.features.map(
				(item) => item.properties.id as string,
			);
			expect(new Set(ids).size).toBe(ids.length);
			for (const id of ids) expect(typeof id).toBe("string");
			for (const item of collection.features) {
				expect(typeof item.properties.name).toBe("string");
			}
		}
	});

	test("roads are line segments that keep unnamed streets", () => {
		let unnamed = 0;
		for (const item of roads.features) {
			expect(["LineString", "MultiLineString"]).toContain(item.geometry.type);
			expect(typeof item.properties.kind).toBe("string");
			expect(typeof item.properties.alley).toBe("boolean");
			if (!item.properties.name) unnamed += 1;
		}
		expect(roads.features).toHaveLength(SNAPSHOT.roads);
		// Most OSM road segments in this extract have no name; they are shown.
		expect(unnamed).toBeGreaterThan(roads.features.length / 2);
	});

	test("mark only named kiệt/ngõ/ngách/hẻm segments as alleys", () => {
		const isAlley = (name: string) =>
			/(?:^|\s)(?:kiệt|ngõ|ngách|hẻm|kiet|ngach|hem)\s+\S/iu.test(name);
		const alleys = roads.features.filter((item) => item.properties.alley);
		expect(alleys).toHaveLength(SNAPSHOT.alleys);
		for (const item of alleys) {
			expect(isAlley(String(item.properties.name))).toBe(true);
		}
		for (const item of roads.features) {
			const name = String(item.properties.name);
			if (name && !item.properties.alley) expect(isAlley(name)).toBe(false);
		}
		// "Đường Ngô …" must not be read as "ngõ".
		const ngo = roads.features.filter(
			(item) =>
				String(item.properties.name).startsWith("Đường Ngô") &&
				item.properties.alley,
		);
		expect(ngo).toEqual([]);
	});

	test("pois and companies are points with a ward code and source ids", () => {
		for (const collection of [pois, companies]) {
			for (const item of collection.features) {
				expect(item.geometry.type).toBe("Point");
				expect(typeof item.properties.kind).toBe("string");
				expect(String(item.properties.ward)).toMatch(/^\d{5}$/);
				const sourceIds = item.properties.sourceIds;
				expect(Array.isArray(sourceIds)).toBe(true);
				expect(sourceIds as string[]).toContain(String(item.properties.id));
				for (const id of sourceIds as string[]) {
					expect(id).toMatch(/^(node|way|relation)\/\d+$/);
				}
			}
		}
	});

	test("pois carry sourced address, opening hours and a verification level", () => {
		let representative = 0;
		let withAddress = 0;
		let withOpeningHours = 0;
		for (const item of pois.features) {
			const { address, openingHours, representative: isArea } = item.properties;
			expect(address === null || typeof address === "string").toBe(true);
			expect(openingHours === null || typeof openingHours === "string").toBe(
				true,
			);
			expect(typeof isArea).toBe("boolean");
			expect(typeof item.properties.establishment).toBe("boolean");
			expect(VERIFICATION.has(String(item.properties.verification))).toBe(true);
			if (isArea) {
				representative += 1;
				// Area POIs are placed inside their own footprint, never a centroid.
				expect(item.properties.verification).not.toBe("unverified");
			}
			if (address) withAddress += 1;
			if (openingHours) withOpeningHours += 1;
		}
		// Enrichment is optional per point; these counts are for this snapshot.
		expect(representative).toBe(SNAPSHOT.representative);
		expect(withAddress).toBe(SNAPSHOT.withAddress);
		expect(withOpeningHours).toBe(SNAPSHOT.withOpeningHours);
	});

	test("mark named commercial points on a source street as establishments", () => {
		const establishments = pois.features.filter((item) =>
			Boolean(item.properties.establishment),
		);
		expect(establishments).toHaveLength(SNAPSHOT.establishments);
		for (const item of establishments) {
			expect(String(item.properties.name).length).toBeGreaterThan(0);
			// An establishment is only claimed when the address is sourced.
			expect(typeof item.properties.address).toBe("string");
			expect(String(item.properties.address).length).toBeGreaterThan(0);
			expect(String(item.properties.kind).length).toBeGreaterThan(0);
		}
		// Companies stay in their own file; an establishment is never a company id.
		const companyIds = new Set(
			companies.features.flatMap(
				(item) => item.properties.sourceIds as string[],
			),
		);
		for (const item of establishments) {
			expect(companyIds.has(item.properties.id as string)).toBe(false);
		}
	});

	test("companies keep every source node without merging by name alone", () => {
		const reference = companies.features.filter(
			(item) => item.properties.sample === true,
		);
		expect(companies.features).toHaveLength(SNAPSHOT.companies);
		expect(reference).toHaveLength(SNAPSHOT.companySample);
		expect(companies.features.length - reference.length).toBe(
			SNAPSHOT.companies - SNAPSHOT.companySample,
		);

		const sourceIds = companies.features.flatMap(
			(item) => item.properties.sourceIds as string[],
		);
		// Every one of the 34 source nodes is recorded exactly once.
		expect(new Set(sourceIds).size).toBe(SNAPSHOT.companySources);
		expect(sourceIds).toHaveLength(SNAPSHOT.companySources);
		for (const id of sourceIds) expect(id).toMatch(/^node\/\d+$/);

		for (const item of companies.features) {
			expect(item.properties.siteType).toBe("osm-company");
			expect(String(item.properties.name).toLowerCase()).toStartWith("công ty");
			expect(
				item.properties.sample === true || item.properties.sample === false,
			).toBe(true);
			expect(VERIFICATION.has(String(item.properties.verification))).toBe(true);
			expect(
				item.properties.address === null ||
					typeof item.properties.address === "string",
			).toBe(true);
		}
		for (const item of reference) {
			// A reference node is an unverified sample point, not a head office.
			expect(item.properties.verification).toBe("unverified");
		}
		const review = companies.features.filter(
			(item) => item.properties.sample === false,
		);
		for (const item of review) {
			expect(item.properties.verification).toBe("review");
			expect(
				(item.properties.sourceIds as string[]).length,
			).toBeGreaterThanOrEqual(1);
			const names = new Set(
				reference.map((feature) => feature.properties.name),
			);
			const hasReviewReason =
				typeof item.properties.reviewReason === "string" &&
				item.properties.reviewReason.trim().length > 0;
			expect(names.has(item.properties.name) || hasReviewReason).toBe(true);
		}
	});

	test("same-name company nodes at another coordinate stay separate points", () => {
		const byName = new Map<string, Feature[]>();
		for (const item of companies.features) {
			const name = String(item.properties.name);
			byName.set(name, [...(byName.get(name) ?? []), item]);
		}
		const split = [...byName.values()].filter((items) => items.length > 1);
		expect(split).toHaveLength(2);
		for (const items of split) {
			const coordinates = items.map((item) =>
				(item.geometry.coordinates as number[]).join(","),
			);
			// Distinct coordinates are the reason these are not one feature.
			expect(new Set(coordinates).size).toBe(items.length);
			expect(
				items.filter((item) => item.properties.sample === true),
			).toHaveLength(1);
		}
		// Both review pairs select the node whose containing ward matches the address
		// (X. Lộc Bổn -> 20131 Xã Hưng Lộc per NQ 1675/2025; Phường Dương Nỗ -> 19909).
		const byId = new Map(
			companies.features.map((item) => [String(item.properties.id), item]),
		);
		expect(byId.get("node/14305374224")?.properties).toMatchObject({
			ward: "20131",
			sample: true,
			verification: "unverified",
		});
		expect(byId.get("node/14305328590")?.properties).toMatchObject({
			ward: "20140",
			sample: false,
			verification: "review",
		});
		expect(byId.get("node/14305374237")?.properties).toMatchObject({
			ward: "19909",
			sample: true,
			verification: "unverified",
		});
		expect(byId.get("node/14305346303")?.properties).toMatchObject({
			ward: "19930",
			sample: false,
			verification: "review",
		});
	});

	test("poi duplicate review keeps both points and flags them", () => {
		const byCoordinate = new Map<string, Feature[]>();
		for (const item of pois.features) {
			const coordinates = (item.geometry.coordinates as number[]).join(",");
			byCoordinate.set(coordinates, [
				...(byCoordinate.get(coordinates) ?? []),
				item,
			]);
		}
		const collisions = [...byCoordinate.values()].filter(
			(items) => items.length > 1,
		);
		expect(collisions).toHaveLength(SNAPSHOT.duplicatePoiCoordinates);
		const sharedNames = collisions.filter(
			(items) => new Set(items.map((item) => item.properties.name)).size === 1,
		);
		// Four named collisions in this snapshot; none merged by name alone.
		expect(sharedNames).toHaveLength(SNAPSHOT.sameNamePoiDuplicates);
		for (const items of collisions) {
			for (const item of items) {
				expect(item.properties.verification).toBe("review");
			}
		}
	});

	test("company nodes are excluded from pois", () => {
		const companyIds = new Set(
			companies.features.flatMap(
				(item) => item.properties.sourceIds as string[],
			),
		);
		let unnamed = 0;
		for (const item of pois.features) {
			expect(companyIds.has(String(item.properties.id))).toBe(false);
			expect(String(item.properties.name).toLowerCase()).not.toStartWith(
				"công ty",
			);
			if (!item.properties.name) unnamed += 1;
		}
		expect(pois.features).toHaveLength(SNAPSHOT.pois);
		expect(unnamed).toBe(SNAPSHOT.unnamedPois);
	});
});
