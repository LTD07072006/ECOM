import "dotenv/config";
import { resolve } from "node:path";
import postgres from "postgres";
import { env } from "../lib/env";
import { loadBoundaryRelease, readBoundaryManifest } from "./boundary-release";
import { registerDataset } from "./dataset-store";
import {
	assertLocalPublish,
	lockReleases,
	recordImport,
} from "./release-workflow";

type BoundaryCheckSummary = {
	invalid_geometries: number;
	overlapping_pairs: number;
	overlap_area_km2: number;
	total_area_km2: number;
};

async function importCleanBoundaries() {
	const args = process.argv.slice(2);
	const fileArg = args.find((arg) => arg.startsWith("--file="));
	const file = fileArg ? fileArg.slice(7) : "";
	const apply = args.includes("--apply");
	const stage = args.includes("--stage");
	if (
		!file ||
		(apply && stage) ||
		args.length !== 1 + Number(apply) + Number(stage)
	) {
		throw new Error(
			"Usage: bun run db:import:boundaries --file=approved-boundaries.json [--stage | --apply]",
		);
	}

	const manifestPath = resolve(file);
	const initialManifest = await readBoundaryManifest(manifestPath);
	const sql = postgres(env.DATABASE_URL, { max: 1 });

	let applied = false;
	try {
		const result = await sql.begin(
			"isolation level repeatable read",
			async (tx) => {
				await tx`set local timezone to 'UTC'`;
				await lockReleases(tx);

				const [version] = await tx<{ geography_version_id: string }[]>`
					select geography_version_id
					from market_entry.geography_versions
					where code = ${initialManifest.geographyCode} and status = 'active'
					limit 1
				`;
				if (!version) {
					throw new Error(
						`Geography version '${initialManifest.geographyCode}' is not active.`,
					);
				}

				const provinceRows = await tx<{ geo_id: string; admin_code: string }[]>`
					select geo_id, admin_code
					from market_entry.geo_units
					where geography_version_id = ${version.geography_version_id}
						and level = 'province'
				`;
				if (provinceRows.length !== 34) {
					throw new Error(
						`Expected 34 active provinces for '${initialManifest.geographyCode}', found ${provinceRows.length}.`,
					);
				}

				const geoByCode = new Map(
					provinceRows.map((row) => [row.admin_code, row.geo_id]),
				);
				const { manifest, features } = await loadBoundaryRelease(
					manifestPath,
					new Set(geoByCode.keys()),
				);

				const payloadRows = features.map((feature) => ({
					code: feature.properties.code,
					geom: feature.geometry,
				}));

				const [metrics] = await tx<BoundaryCheckSummary[]>`
					with uploaded as materialized (
						select
							item.code,
							ST_Force2D(ST_ForcePolygonCCW(ST_SetSRID(ST_GeomFromGeoJSON(item.geom::text), 4326))) as geom
						from jsonb_to_recordset(${JSON.stringify(payloadRows)}::jsonb) as item(code text, geom jsonb)
					)
					select
						(select count(*)::int from uploaded where not ST_IsValid(geom) or ST_IsEmpty(geom) or ST_SRID(geom) <> 4326) as invalid_geometries,
						(select count(*)::int from uploaded a join uploaded b on a.code < b.code and a.geom && b.geom and ST_Relate(a.geom, b.geom, '2********')) as overlapping_pairs,
						round((select coalesce(sum(ST_Area(ST_Intersection(a.geom, b.geom)::geography)) / 1000000, 0)::numeric from uploaded a join uploaded b on a.code < b.code and a.geom && b.geom and ST_Relate(a.geom, b.geom, '2********')), 4)::float as overlap_area_km2,
						round((select coalesce(sum(ST_Area(geom::geography)) / 1000000, 0)::numeric from uploaded), 2)::float as total_area_km2
				`;

				if (metrics.invalid_geometries > 0) {
					throw new Error(
						`Clean boundary check failed: ${metrics.invalid_geometries} invalid or empty geometry records.`,
					);
				}
				if (metrics.overlapping_pairs > 0) {
					throw new Error(
						`Clean boundary check failed: ${metrics.overlapping_pairs} overlapping province pairs remain (${metrics.overlap_area_km2} km²). Zero overlaps required for --strict.`,
					);
				}
				if (
					metrics.total_area_km2 < 320_000 ||
					metrics.total_area_km2 > 345_000
				) {
					throw new Error(
						`Clean boundary check failed: total area ${metrics.total_area_km2} km² is outside Vietnam's 320,000–345,000 km² band.`,
					);
				}

				if (!apply && !stage) {
					return {
						mode: "validated" as const,
						geographyCode: manifest.geographyCode,
						datasetCode: manifest.dataset.datasetCode,
						version: manifest.dataset.version,
						boundaries: features.length,
						invalidGeometries: metrics.invalid_geometries,
						overlappingPairs: metrics.overlapping_pairs,
						overlapAreaKm2: metrics.overlap_area_km2,
						totalAreaKm2: metrics.total_area_km2,
						provenance: manifest.provenance,
					};
				}

				if (apply) {
					assertLocalPublish(true);
				}
				const registered = await registerDataset(tx, manifest.dataset);
				const boundaryDatasetId = registered.id;

				for (const feature of features) {
					const geoId = geoByCode.get(feature.properties.code);
					if (!geoId) {
						throw new Error(
							`Missing province geography ${feature.properties.code}`,
						);
					}
					await tx`
						insert into market_entry.geo_boundaries (geo_id, dataset_version_id, geom)
						values (${geoId}, ${boundaryDatasetId}, ST_Force2D(ST_ForcePolygonCCW(ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(feature.geometry)}), 4326))))
						on conflict (geo_id, dataset_version_id) do nothing
					`;
				}

				if (stage) {
					const batchId = await recordImport(
						tx,
						"wave2",
						manifest.geographyCode,
						manifest,
						[boundaryDatasetId],
					);
					return {
						mode: "staged" as const,
						batchId,
						geographyCode: manifest.geographyCode,
						datasetCode: manifest.dataset.datasetCode,
						datasetVersionId: boundaryDatasetId,
						version: manifest.dataset.version,
						boundaries: features.length,
						invalidGeometries: metrics.invalid_geometries,
						overlappingPairs: metrics.overlapping_pairs,
						overlapAreaKm2: metrics.overlap_area_km2,
						totalAreaKm2: metrics.total_area_km2,
						provenance: manifest.provenance,
					};
				}

				await tx`
					update market_entry.dataset_versions
					set publication_status = 'published', published_at = coalesce(published_at, now())
					where dataset_version_id = ${boundaryDatasetId}
				`;
				await tx`
					update market_entry.dataset_versions
					set publication_status = 'retired'
					where dataset_code = 'VN_PROVINCE_BOUNDARIES'
						and publication_status = 'published'
						and dataset_version_id <> ${boundaryDatasetId}
				`;
				await tx`
					update market_entry.geo_units as geo
					set geometry_status = 'boundary_verified',
						longitude = ST_X(ST_PointOnSurface(boundary.geom)),
						latitude = ST_Y(ST_PointOnSurface(boundary.geom))
					from market_entry.geo_boundaries as boundary
					where geo.geo_id = boundary.geo_id
						and boundary.dataset_version_id = ${boundaryDatasetId}
				`;

				applied = true;
				return {
					mode: "published" as const,
					geographyCode: manifest.geographyCode,
					datasetCode: manifest.dataset.datasetCode,
					datasetVersionId: boundaryDatasetId,
					version: manifest.dataset.version,
					boundaries: features.length,
					invalidGeometries: metrics.invalid_geometries,
					overlappingPairs: metrics.overlapping_pairs,
					overlapAreaKm2: metrics.overlap_area_km2,
					totalAreaKm2: metrics.total_area_km2,
					provenance: manifest.provenance,
				};
			},
		);

		if (applied) {
			await sql`analyze market_entry.geo_units, market_entry.geo_boundaries, market_entry.dataset_versions`;
		}

		console.log(JSON.stringify(result));
	} finally {
		await sql.end();
	}
}

importCleanBoundaries().catch((error: unknown) => {
	console.error(
		error instanceof Error && error.name !== "PostgresError"
			? error.message
			: "Clean boundary import failed.",
	);
	process.exitCode = 1;
});
