import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Import contract for scripts/hue/osm.py.
 *
 * The importer is reproducible: run against the cached HOT/OCHA extract it
 * must regenerate the committed companies.geojson and pois.geojson byte for
 * byte. A new extract changes both sides together, so this stays a snapshot
 * check rather than a timeless rule about Huế. Skipped when the local caches
 * or `uv` are unavailable (see public/hue/OSM.md for how to build them).
 */

type Feature = {
	properties: Record<string, unknown>;
	geometry: { type: string; coordinates: unknown };
};
type Collection = { type: string; features: Feature[] };

const root = join(import.meta.dir, "../..");
const osmCache = join(tmpdir(), "hue46-osm");
const adminCache = join(tmpdir(), "hue46-admin");
const uv = Bun.which("uv");
const ready =
	uv !== null &&
	existsSync(join(osmCache, "hue_roads_vn411.parquet")) &&
	existsSync(join(osmCache, "hue_poi_vn411.parquet")) &&
	existsSync(join(adminCache, "hue.raw.json"));

const IMPORTER_TIMEOUT_MS = 240_000;

describe.skipIf(!ready)("Huế OSM importer", () => {
	const out = mkdtempSync(join(tmpdir(), "hue-osm-import-"));
	const result = Bun.spawnSync(
		[
			uv as string,
			"run",
			"--offline",
			"--with",
			"duckdb",
			"--with",
			"shapely",
			join(root, "scripts/hue/osm.py"),
			"--out",
			out,
		],
		{
			cwd: root,
			env: { ...process.env, HUE46_CACHE: osmCache, HUE46_ADMIN: adminCache },
		},
	);

	const read = (name: string): Collection =>
		JSON.parse(readFileSync(join(out, name), "utf8")) as Collection;
	test(
		"regenerates the committed pois and companies layers",
		() => {
			expect(result.exitCode).toBe(0);
			for (const name of [
				"roads.geojson",
				"pois.geojson",
				"companies.geojson",
			]) {
				expect(existsSync(join(out, name))).toBe(true);
			}
			// Roads are rebuilt too, but only the scoped layers are compared byte
			// for byte; the roads file is not part of this slice.
			for (const name of ["pois.geojson", "companies.geojson"]) {
				expect(readFileSync(join(out, name), "utf8")).toBe(
					readFileSync(join(root, "public/hue", name), "utf8"),
				);
			}
		},
		IMPORTER_TIMEOUT_MS,
	);

	test("keeps every company source node exactly once", () => {
		const companies = read("companies.geojson");
		const reference = companies.features.filter(
			(item) => item.properties.sample === true,
		);
		expect(reference).toHaveLength(17);
		const sourceIds = companies.features.flatMap(
			(item) => item.properties.sourceIds as string[],
		);
		expect(sourceIds).toHaveLength(34);
		expect(new Set(sourceIds).size).toBe(34);
		for (const item of companies.features) {
			const ids = item.properties.sourceIds as string[];
			expect(ids).toContain(String(item.properties.id));
			expect(["unverified", "review"]).toContain(
				String(item.properties.verification),
			);
		}
	});

	test("keeps duplicate poi points instead of merging them", () => {
		const pois = read("pois.geojson");
		expect(pois.features).toHaveLength(2936);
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
		// 5 coordinate collisions, 4 of them a named pair; all kept and flagged.
		expect(collisions).toHaveLength(5);
		const sharedNames = collisions.filter(
			(items) => new Set(items.map((item) => item.properties.name)).size === 1,
		);
		expect(sharedNames).toHaveLength(4);
		for (const items of collisions) {
			for (const item of items) {
				expect(item.properties.verification).toBe("review");
			}
		}
		// The committed file is this code's own output, byte for byte.
		expect(readFileSync(join(out, "pois.geojson"), "utf8")).toBe(
			readFileSync(join(root, "public/hue/pois.geojson"), "utf8"),
		);
	});
});
