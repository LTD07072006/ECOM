import "dotenv/config";
import { readFile, stat } from "node:fs/promises";
import { z } from "zod";
import { databasePool } from "./pool";

const position = z.tuple([
	z.number().min(-180).max(180),
	z.number().min(-90).max(90),
]);
const ring = z
	.array(position)
	.min(4)
	.refine((points) => {
		const first = points[0];
		const last = points.at(-1);
		return first?.[0] === last?.[0] && first?.[1] === last?.[1];
	}, "Polygon rings must be closed");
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
	provenance: z
		.strictObject({
			license: z.string().trim().min(2).max(300),
			reviewedBy: z.string().trim().min(2).max(160),
			reviewedOn: z.iso.date(),
			approvalRef: z.string().trim().min(2).max(300),
		})
		.optional(),
});

const dataSchema = z
	.object({ sources: z.array(sourceSchema).min(1).max(25) })
	.refine(
		({ sources }) =>
			new Set(sources.map(({ code }) => code)).size === sources.length,
		"Source codes must be unique within the import",
	);

async function seed() {
	const args = process.argv.slice(2);
	const file = args.find((arg) => arg.startsWith("--file="))?.slice(7);
	const apply = args.includes("--apply");
	if ((args.length && !file) || args.length !== (file ? 1 + Number(apply) : 0))
		throw new Error(
			"Usage: bun run db:seed:flood [--file=approved-flood.json [--apply]]",
		);
	const demo = !file;
	const path =
		file || new URL("../../data/pilot/flood-hazard.demo.json", import.meta.url);
	if ((await stat(path)).size > 64 * 1024 * 1024)
		throw new Error("Flood import exceeds 64 MiB.");
	const raw = JSON.parse(await readFile(path, "utf8")) as unknown;
	const parsed = dataSchema.safeParse(raw);
	if (!parsed.success) {
		console.error(parsed.error.issues);
		throw new Error("Invalid flood hazard import.");
	}
	if (
		!demo &&
		parsed.data.sources.some(
			(source) =>
				!source.provenance ||
				source.provenance.reviewedOn > new Date().toISOString().slice(0, 10) ||
				source.code.toLowerCase().includes("demo") ||
				new URL(source.url).hostname === "example.com",
		)
	)
		throw new Error(
			"Verified sources require a dated approval, license and real source URL.",
		);

	const pool = databasePool();
	let zoneCount = 0;
	await pool.begin(async (sql) => {
		for (const source of parsed.data.sources) {
			const [validation] = await sql<{ valid: boolean }[]>`
				with coverage as (
					select ST_GeomFromGeoJSON(${JSON.stringify(source.coverage)}) as geom
				), zones as (
					select ST_GeomFromGeoJSON(z.geom) as geom
					from jsonb_to_recordset(${pool.json(source.zones)}::jsonb) as z(geom jsonb)
				)
				select ST_IsValid(c.geom) and not ST_IsEmpty(c.geom) and not exists (
					select 1 from zones z
					where case when ST_IsValid(z.geom) and not ST_IsEmpty(z.geom)
						and ST_IsValid(c.geom) then not ST_CoveredBy(z.geom, c.geom) else true end
				) as valid from coverage c`;
			if (!validation.valid)
				throw new Error(
					`Invalid geometry or zone outside coverage: ${source.code}.`,
				);
			zoneCount += source.zones.length;
			if (!demo && !apply) continue;
			const rows = await sql<{ source_id: string }[]>`
				INSERT INTO market_entry.flood_sources
					(code, name, provider, url, return_period, period_label, resolution_m, is_demo, coverage, provenance)
				VALUES (
					${source.code}, ${source.name}, ${source.provider}, ${source.url},
					${source.returnPeriod}, ${source.periodLabel}, ${source.resolutionM}, ${demo},
					ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(source.coverage)}), 4326),
					${source.provenance ? pool.json(source.provenance) : null}
				)
				ON CONFLICT (code) DO UPDATE SET
					name = EXCLUDED.name,
					provider = EXCLUDED.provider,
					url = EXCLUDED.url,
					return_period = EXCLUDED.return_period,
					period_label = EXCLUDED.period_label,
					resolution_m = EXCLUDED.resolution_m,
					provenance = EXCLUDED.provenance,
					coverage = EXCLUDED.coverage
				WHERE flood_sources.is_demo = EXCLUDED.is_demo
				RETURNING source_id
			`;
			const sourceId = rows[0]?.source_id;
			if (!sourceId)
				throw new Error(`Could not upsert flood source ${source.code}.`);

			await sql`DELETE FROM market_entry.flood_hazard_zones WHERE source_id = ${sourceId}`;
			for (const zone of source.zones) {
				await sql`
					INSERT INTO market_entry.flood_hazard_zones (source_id, depth_class, geom)
					VALUES (
						${sourceId}, ${zone.depthClass},
						ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(zone.geom)}), 4326)
					)
				`;
			}
		}
	});
	console.log(
		JSON.stringify({
			mode: demo ? "demo" : apply ? "published" : "validated",
			sources: parsed.data.sources.length,
			zones: zoneCount,
		}),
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
