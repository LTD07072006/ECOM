import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Explicit offline reproduction check; requires the caches listed in OSM.md.
test("HOT/OCHA import reproduces the published point layers byte for byte", () => {
	const out = mkdtempSync(join(tmpdir(), "hue-osm-import-"));
	try {
		const result = Bun.spawnSync([
			"uv",
			"run",
			"--offline",
			"--with",
			"duckdb",
			"--with",
			"shapely",
			"scripts/hue/osm.py",
			"--out",
			out,
		]);
		expect(result.exitCode, result.stderr.toString()).toBe(0);
		for (const name of ["pois.geojson", "companies.geojson"]) {
			expect(
				readFileSync(join(out, name)).equals(
					readFileSync(join("public/hue", name)),
				),
				name,
			).toBe(true);
		}
	} finally {
		rmSync(out, { recursive: true, force: true });
	}
}, 240000);
