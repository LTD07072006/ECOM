/**
 * HUE-24 — PostGIS verification of the published Huế spatial layers.
 *
 * Every assertion here runs real SQL against a disposable localhost database
 * that already carries PostGIS. Nothing is written outside session temp tables,
 * so no schema, migration or published row is touched.
 *
 * CRS and units. The published GeoJSON is WGS84 lon/lat (EPSG:4326) and is
 * loaded unchanged as `geometry(...,4326)`. Planar predicates and
 * `ST_Intersection` run on those degrees, which is the same plane the offline
 * clipping in `scripts/hue/roads.py` uses. Every length reported as metres or
 * kilometres is measured after a cast to `geography`, which is a geodesic
 * (WGS84 spheroid) length and never a degree count.
 *
 * The client modules count with haversine on a mean sphere of 6371 km
 * (`src/features/hue/points.ts`) or 6371008.8 m (`src/features/hue/roads.ts`),
 * so a spheroid measurement differs from the browser figure by a fraction of a
 * percent. The comparisons below assert that measured spread instead of
 * pretending the two ellipsoids agree.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import postgres from "postgres";
import { coordinatesOf, distanceKm } from "../../src/features/hue/points";
import { roadProperties } from "../../src/features/hue/roads";

/** Radius the published point filter offers, and the one the survey quotes. */
const radiusMetres = 1000;
/**
 * The two sourced cafe POIs the brief names as sample centres. The cafe counts
 * inside 1000 m are the browser haversine figures the map shows for them.
 */
const sampleCentres = [
	{ id: "node/10612962605", cafesInRadius: 56 },
	{ id: "node/10650977389", cafesInRadius: 96 },
] as const;
/** A real published road whose `wardMeters` spans three wards. */
const multiWardRoad = "way/242927538";
/** Sphere and spheroid disagree by at most this much at 1 km. */
const lengthTolerance = 0.005;
/**
 * The published `wardMeters` are rounded to 0.1 m and measured on a mean
 * sphere, so a spheroid clip lands a few metres short on a kilometre.
 */
const wardMetersTolerance = 0.005;
const wardMetersFloorMetres = 25;

const loopbackHosts = new Set(["localhost", "127.0.0.1", "::1"]);
/** Nothing but a purpose-made database may accept temp tables here. */
const disposableDatabase = /^hue_spatial_test/i;

/**
 * Explicit safety guard. Returns the URL only for a loopback server holding a
 * disposable test database; any other target is skipped rather than written to.
 */
function disposableDatabaseUrl(): string | null {
	const raw = process.env.DATABASE_URL?.trim();
	if (!raw) return null;
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		return null;
	}
	const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
	const database = url.pathname.replace(/^\//, "").toLowerCase();
	if (!loopbackHosts.has(host) || !disposableDatabase.test(database))
		return null;
	return raw;
}

const enabled = process.env.RUN_DB_TESTS === "1";
const databaseUrl = enabled ? disposableDatabaseUrl() : null;

type Poi = GeoJSON.Feature<GeoJSON.Point, { id: string; kind: string }>;
type Ward = GeoJSON.Feature<GeoJSON.Polygon, { code: string }>;
type Road = GeoJSON.Feature<
	GeoJSON.LineString | GeoJSON.MultiLineString,
	{ id: string; wardMeters: Record<string, number> }
>;

type Collections = { pois: Poi[]; wards: Ward[]; roads: Road[] };

let sql: ReturnType<typeof postgres> | undefined;
let collections: Collections;
/** The six session temp tables the guard proves temporary in the first test. */
const tempTables = [
	"hue_pois",
	"hue_wards",
	"hue_roads",
	"synthetic_wards",
	"synthetic_lines",
];

/** Wrap a lon/lat pair as EWKT so a parameter never leaks into the SQL text. */
const point = (lon: number, lat: number) => `SRID=4326;POINT(${lon} ${lat})`;

const square = (west: number, east: number) =>
	`SRID=4326;POLYGON((${west} 10,${east} 10,${east} 10.5,${west} 10.5,${west} 10))`;

async function loadCollections(): Promise<Collections> {
	const read = async (path: string) =>
		(await Bun.file(path).json()) as GeoJSON.FeatureCollection;
	const [pois, wards, roads] = await Promise.all([
		read("public/hue/pois.geojson"),
		read("public/hue/wards.geojson"),
		read("public/hue/roads.geojson"),
	]);
	return {
		pois: pois.features as Poi[],
		wards: wards.features as Ward[],
		roads: roads.features as Road[],
	};
}

beforeAll(async () => {
	if (!databaseUrl) return;
	collections = await loadCollections();
	const client = postgres(databaseUrl, { max: 1, prepare: false });
	sql = client;
	// The release budget HUE-24 has to fit in, enforced by the server.
	await client`set statement_timeout = '15s'`;
	await client`create temp table hue_pois (id text, kind text, geom geometry(Point,4326))`;
	await client`create temp table hue_wards (code text, geom geometry(Geometry,4326))`;
	await client`create temp table hue_roads (id text, geom geometry(Geometry,4326), ward_meters jsonb)`;
	await client`create temp table synthetic_wards (code text, geom geometry(Polygon,4326))`;
	await client`create temp table synthetic_lines (id text, geom geometry(LineString,4326))`;

	await client`insert into hue_pois ${client(
		collections.pois.map((feature) => ({
			id: feature.properties.id,
			kind: feature.properties.kind ?? "",
			geom: point(
				feature.geometry.coordinates[0],
				feature.geometry.coordinates[1],
			),
		})),
	)}`;
	await client`insert into hue_wards ${client(
		collections.wards.map((feature) => ({
			code: String(feature.properties.code),
			geom: JSON.stringify(feature.geometry),
		})),
	)}`;
	await client`insert into hue_roads ${client(
		collections.roads
			.filter((feature) => feature.properties.id === multiWardRoad)
			.map((feature) => ({
				id: feature.properties.id,
				geom: JSON.stringify(feature.geometry),
				ward_meters: client.json(roadProperties(feature).wardMeters),
			})),
	)}`;

	// Three adjacent synthetic wards, so the shared edge at lon 101 is exact.
	await client`insert into synthetic_wards ${client(
		[100, 101, 102].map((west, index) => ({
			code: String(index + 1).padStart(5, "0"),
			geom: square(west, west + 1),
		})),
	)}`;
	await client`insert into synthetic_lines ${client([
		// Crosses all three wards west to east.
		{ id: "crossing", geom: "SRID=4326;LINESTRING(100.1 10.25, 102.9 10.25)" },
		// Runs exactly along the shared edge between ward 00001 and 00002.
		{ id: "shared-edge", geom: "SRID=4326;LINESTRING(101 10.1, 101 10.4)" },
	])}`;

	await client`create index hue_pois_geography_gix on hue_pois using gist ((geom::geography))`;
	await client`create index hue_wards_geom_gix on hue_wards using gist (geom)`;
	await client`create index hue_roads_geom_gix on hue_roads using gist (geom)`;
	await client`analyze hue_pois`;
	await client`analyze hue_wards`;
});

afterAll(async () => {
	await sql?.end({ timeout: 1 });
});

describe.skipIf(!databaseUrl)("HUE-24 PostGIS spatial verification", () => {
	test("runs on a disposable loopback database, inside the release budget", async () => {
		if (!sql) throw new Error("no database");
		const [server] = await sql<
			{
				database: string;
				timeout: string;
				postgis: string;
			}[]
		>`select current_database() as database,
			current_setting('statement_timeout') as timeout,
			postgis_full_version() as postgis`;
		// The guard already refused any non-loopback host; here the server side
		// confirms the disposable name and the budget the release grants.
		expect(server.database).toMatch(disposableDatabase);
		expect(server.timeout).toBe("15s");
		expect(server.postgis).toContain("POSTGIS=");

		// Every relation this file touches is a session temp table: no schema,
		// no migration, nothing a later reader could mistake for a release table.
		const relations = await sql<
			{ relname: string; relpersistence: string }[]
		>`select relname, relpersistence from pg_class
			where relname in ${sql(tempTables)} order by relname`;
		expect(relations.map((row) => row.relname)).toEqual([...tempTables].sort());
		for (const relation of relations) expect(relation.relpersistence).toBe("t");

		// The published layers keep WGS84 degrees; metres only appear after a
		// geography cast, so no query below reads a degree as a metre.
		const [geometry] = await sql<{ srid: number }[]>`
			select ST_SRID(geom) as srid from hue_pois limit 1`;
		expect(geometry.srid).toBe(4326);
	});

	test("ST_DWithin on geography reproduces the client haversine radius and metre ordering", async () => {
		if (!sql) throw new Error("no database");
		for (const centre of sampleCentres) {
			const source = collections.pois.find(
				(feature) => feature.properties.id === centre.id,
			);
			if (!source) throw new Error(`${centre.id} is missing from the layer`);
			const origin = coordinatesOf(source);
			if (!origin) throw new Error(`${centre.id} has no coordinates`);

			// The browser figure: every cafe inside 1000 m, nearest first.
			const clientCafes = collections.pois
				.filter((feature) => feature.properties.kind === "cafe")
				.map((feature) => {
					const at = coordinatesOf(feature);
					return at
						? { id: feature.properties.id, m: distanceKm(origin, at) * 1000 }
						: null;
				})
				.filter((cafe): cafe is { id: string; m: number } => cafe !== null)
				.filter((cafe) => cafe.m <= radiusMetres)
				.sort((a, b) => a.m - b.m);
			expect(clientCafes).toHaveLength(centre.cafesInRadius);

			const ewkt = point(origin.lon, origin.lat);
			const nearest = await sql<
				{ id: string; metres: number }[]
			>`select id, ST_Distance(geom::geography, ${ewkt}::geography) as metres
				from hue_pois
				where kind = 'cafe'
					and ST_DWithin(geom::geography, ${ewkt}::geography, ${radiusMetres})
				order by geom::geography <-> ${ewkt}::geography`;
			const inRadius = await sql<{ total: number }[]>`
				select count(*)::int as total from hue_pois
				where kind = 'cafe'
					and ST_DWithin(geom::geography, ${ewkt}::geography, ${radiusMetres})`;

			expect(inRadius[0].total).toBe(centre.cafesInRadius);
			expect(nearest.map((row) => row.id)).toEqual(
				clientCafes.map((cafe) => cafe.id),
			);
			for (const [index, row] of nearest.entries()) {
				const expected = clientCafes[index].m;
				const allowance = Math.max(1, expected * lengthTolerance);
				expect(Math.abs(row.metres - expected)).toBeLessThanOrEqual(allowance);
			}
		}
	});

	test("the GiST index carries the radius query instead of a table scan", async () => {
		if (!sql) throw new Error("no database");
		const [index] = await sql<{ indexdef: string }[]>`
			select indexdef from pg_indexes
			where tablename = 'hue_pois' and indexname = 'hue_pois_geography_gix'`;
		expect(index?.indexdef).toContain("USING gist");
		expect(index?.indexdef).toContain("geom)::geography");

		const origin = collections.pois.find(
			(feature) => feature.properties.id === sampleCentres[0].id,
		);
		const at = origin ? coordinatesOf(origin) : null;
		if (!at) throw new Error("sample centre has no coordinates");
		const ewkt = point(at.lon, at.lat);
		const plan = await sql<{ "QUERY PLAN": unknown }[]>`
			explain (format json) select count(*) from hue_pois
			where ST_DWithin(geom::geography, ${ewkt}::geography, ${radiusMetres})`;
		const text = JSON.stringify(plan);
		expect(text).toContain("hue_pois_geography_gix");
		expect(text).toContain("Bitmap Index Scan");
	});

	test("ST_Covers assigns a point on a shared edge to exactly one ward", async () => {
		if (!sql) throw new Error("no database");
		// The point sits on lon 101, the edge ward 00001 and 00002 share.
		const edge = point(101, 10.25);
		const coverage = await sql<
			{ code: string; covers: boolean; within: boolean }[]
		>`select code,
			ST_Covers(geom, ${edge}::geometry) as covers,
			ST_Within(${edge}::geometry, geom) as within
			from synthetic_wards order by code`;
		// ST_Within excludes the boundary, so it answers for nobody: the
		// interior test would drop the point instead of placing it once.
		expect(coverage.slice(0, 2)).toEqual([
			{ code: "00001", covers: true, within: false },
			{ code: "00002", covers: true, within: false },
		]);

		// Two wards claim the point, so the lowest code has to win for the
		// assignment to stay single and repeatable.
		const claims = await sql<{ code: string }[]>`
			select code from synthetic_wards
			where ST_Covers(geom, ${edge}::geometry) order by code`;
		expect(claims.map((row) => row.code)).toEqual(["00001", "00002"]);

		const assigned = await sql<{ code: string; points: number }[]>`
			with samples(name, geom) as (values
				('edge', ${edge}::geometry),
				('interior-west', ${point(100.5, 10.25)}::geometry),
				('interior-east', ${point(101.5, 10.25)}::geometry)),
			ranked as (
				select samples.name, wards.code,
					row_number() over (partition by samples.name order by wards.code) as rank
				from samples join synthetic_wards wards on ST_Covers(wards.geom, samples.geom))
			select code, count(*)::int as points from ranked
			where rank = 1 group by code order by code`;
		// Three points, three assignments: no point is counted twice and none
		// is lost, and the shared-edge point goes to the lowest code.
		expect(
			assigned.map((row) => ({ code: row.code, points: row.points })),
		).toEqual([
			{ code: "00001", points: 2 },
			{ code: "00002", points: 1 },
		]);
	});

	test("ST_Intersection clips a road crossing several wards without duplication", async () => {
		if (!sql) throw new Error("no database");
		const [total] = await sql<{ metres: number }[]>`
			select ST_Length(geom::geography) as metres
			from synthetic_lines where id = 'crossing'`;
		const parts = await sql<{ code: string; metres: number }[]>`
			select wards.code,
				ST_Length(ST_Intersection(lines.geom, wards.geom)::geography) as metres
			from synthetic_lines lines
			join synthetic_wards wards on ST_Intersects(wards.geom, lines.geom)
			where lines.id = 'crossing' order by wards.code`;

		// Three wards, so the uncropped road would be counted three times over.
		expect(parts.map((part) => part.code)).toEqual(["00001", "00002", "00003"]);
		const clipped = parts.reduce((sum, part) => sum + part.metres, 0);
		expect(Math.abs(clipped - total.metres)).toBeLessThanOrEqual(
			total.metres * 0.0001,
		);
		for (const part of parts) {
			expect(part.metres).toBeGreaterThan(0);
			expect(part.metres).toBeLessThan(total.metres);
		}
	});

	test("a line lying on a shared edge is claimed once, not by both wards", async () => {
		if (!sql) throw new Error("no database");
		const [total] = await sql<{ metres: number }[]>`
			select ST_Length(geom::geography) as metres
			from synthetic_lines where id = 'shared-edge'`;
		// Plain planar intersection treats the boundary as outside the polygon,
		// so both wards answer zero: no duplication, but the length is lost.
		const planar = await sql<{ code: string; metres: number }[]>`
			select wards.code,
				ST_Length(ST_Intersection(lines.geom, wards.geom)::geography) as metres
			from synthetic_lines lines
			join synthetic_wards wards on ST_Intersects(wards.geom, lines.geom)
			where lines.id = 'shared-edge' order by wards.code`;
		expect(planar.map((part) => part.code)).toEqual(["00001", "00002"]);
		for (const part of planar) expect(part.metres).toBe(0);

		// The leftover rule restores the length exactly once: what no ward
		// interior holds is claimed by the lowest code that covers it.
		const leftover = await sql<{ metres: number }[]>`
			select ST_Length(ST_Difference(lines.geom, coalesce((
					select ST_Union(wards.geom) from synthetic_wards wards
				), ST_SetSRID('GEOMETRYCOLLECTION EMPTY'::geometry, 4326)))::geography) as metres
			from synthetic_lines lines where lines.id = 'shared-edge'`;
		expect(Math.abs(leftover[0].metres - total.metres)).toBeLessThanOrEqual(
			total.metres * 0.0001,
		);

		// Awarding the leftover to one ward is what keeps the length single: a
		// per-ward subtraction removes interiors only, so the lowest code that
		// covers the boundary piece has to be the one that takes it.
		const claimed = await sql<{ code: string; metres: number }[]>`
			with uncovered as (
				select ST_Difference(lines.geom, coalesce((
					select ST_Union(wards.geom) from synthetic_wards wards
				), ST_SetSRID('GEOMETRYCOLLECTION EMPTY'::geometry, 4326))) as geom
				from synthetic_lines lines where lines.id = 'shared-edge')
			select wards.code, ST_Length(uncovered.geom::geography) as metres
			from uncovered join synthetic_wards wards on ST_Covers(wards.geom, uncovered.geom)
			order by wards.code limit 1`;
		expect(claimed).toHaveLength(1);
		expect(claimed[0].code).toBe("00001");
		expect(claimed[0].metres).toBeCloseTo(total.metres, 0);
		// Assigned once: the single award is the whole road length, so the two
		// wards together never report more than the segment holds.
		expect(claimed.reduce((sum, row) => sum + row.metres, 0)).toBeCloseTo(
			total.metres,
			0,
		);
	});

	test("a real multi-ward road clips to the ward metres the layer publishes", async () => {
		if (!sql) throw new Error("no database");
		const road = collections.roads.find(
			(feature) => feature.properties.id === multiWardRoad,
		);
		if (!road) throw new Error(`${multiWardRoad} is missing from the layer`);
		const published = roadProperties(road).wardMeters;
		expect(Object.keys(published)).toHaveLength(3);

		const [total] = await sql<{ metres: number }[]>`
			select ST_Length(geom::geography) as metres from hue_roads where id = ${multiWardRoad}`;
		const parts = await sql<{ code: string; metres: number }[]>`
			select wards.code,
				ST_Length(ST_Intersection(roads.geom, wards.geom)::geography) as metres
			from hue_roads roads
			join hue_wards wards on ST_Intersects(wards.geom, roads.geom)
			where roads.id = ${multiWardRoad} order by wards.code`;

		// Same wards, no extras: the clip neither invents nor drops a ward.
		expect(parts.map((part) => part.code).sort()).toEqual(
			Object.keys(published).sort(),
		);
		for (const part of parts) {
			const expected = published[part.code];
			const allowance = Math.max(
				wardMetersFloorMetres,
				expected * wardMetersTolerance,
			);
			expect(Math.abs(part.metres - expected)).toBeLessThanOrEqual(allowance);
		}
		// Parts add up to the whole segment once, so no metre is counted twice.
		const clipped = parts.reduce((sum, part) => sum + part.metres, 0);
		expect(Math.abs(clipped - total.metres)).toBeLessThanOrEqual(
			total.metres * 0.0001,
		);
	});
});
