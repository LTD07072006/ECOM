import "dotenv/config";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { databasePool } from "./pool";

const position = z.tuple([z.number().finite(), z.number().finite()]);
const ring = z.array(position).min(4);
const multiPolygon = z.object({
	type: z.literal("MultiPolygon"),
	coordinates: z.array(z.array(ring).min(1)).min(1),
});

const zoneSchema = z.object({
	depthClass: z.enum(["low", "medium", "high", "very_high"]),
	geom: multiPolygon,
});

const sourceSchema = z.object({
	code: z.string().trim().min(1),
	name: z.string().trim().min(1),
	provider: z.string().trim().min(1),
	url: z
		.string()
		.url()
		.refine((url) => url.startsWith("https://"), "HTTPS URL required"),
	returnPeriod: z.string().trim().min(1),
	periodLabel: z.string().trim().min(1),
	resolutionM: z.number().positive(),
	coverage: multiPolygon,
	zones: z.array(zoneSchema),
});

const dataSchema = z.object({ sources: z.array(sourceSchema) });

type SeedSource = z.infer<typeof sourceSchema>;

async function seed() {
	const path = new URL(
		"../../data/pilot/flood-hazard.demo.json",
		import.meta.url,
	);
	const raw = JSON.parse(await readFile(path, "utf8")) as unknown;
	const parsed = dataSchema.safeParse(raw);
	if (!parsed.success) {
		console.error(parsed.error.issues);
		throw new Error("Invalid flood hazard demo data.");
	}

	const pool = databasePool();
	let zoneCount = 0;
	await pool.begin(async (sql) => {
		for (const source of parsed.data.sources) {
			const rows = await sql<{ source_id: string }[]>`
				INSERT INTO market_entry.flood_sources
					(code, name, provider, url, return_period, period_label, resolution_m, is_demo, coverage)
				VALUES (
					${source.code}, ${source.name}, ${source.provider}, ${source.url},
					${source.returnPeriod}, ${source.periodLabel}, ${source.resolutionM}, true,
					ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(source.coverage)}), 4326)
				)
				ON CONFLICT (code) DO UPDATE SET
					name = EXCLUDED.name,
					provider = EXCLUDED.provider,
					url = EXCLUDED.url,
					return_period = EXCLUDED.return_period,
					period_label = EXCLUDED.period_label,
					resolution_m = EXCLUDED.resolution_m,
					is_demo = true,
					coverage = EXCLUDED.coverage
				RETURNING source_id
			`;
			const sourceId = rows[0]?.source_id;
			if (!sourceId)
				throw new Error(`Could not upsert flood source ${source.code}.`);

			await sql`DELETE FROM market_entry.flood_hazard_zones WHERE source_id = ${sourceId}`;
			for (const zone of source.zones as SeedSource["zones"]) {
				await sql`
					INSERT INTO market_entry.flood_hazard_zones (source_id, depth_class, geom)
					VALUES (
						${sourceId}, ${zone.depthClass},
						ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(zone.geom)}), 4326)
					)
				`;
			}
			zoneCount += source.zones.length;
		}
	});
	console.log(
		`Seeded ${parsed.data.sources.length} flood source(s) and ${zoneCount} hazard zone(s) (demo).`,
	);
}

seed()
	.catch((cause) => {
		console.error(
			cause instanceof Error ? cause.message : "Flood seed failed.",
		);
		process.exitCode = 1;
	})
	.finally(async () => {
		await databasePool().end();
	});
