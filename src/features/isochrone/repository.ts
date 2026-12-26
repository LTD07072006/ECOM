import { databasePool } from "../../db/pool";
import {
	loadPublishedGeography,
	publicReleaseConditions,
} from "../geography/database-repository";

export type InfrastructureNearBounds = {
	id: string;
	name: string;
	kind: string;
	lat: number;
	lng: number;
};

export type IsochroneBounds = [[number, number], [number, number]];

/**
 * Facilities in service from the latest published release of each kind.
 * Throws when the data cannot be read, so callers never show an outage as zero.
 */
export async function loadInfrastructureNear(
	bounds: IsochroneBounds,
): Promise<InfrastructureNearBounds[]> {
	const [[minLng, minLat], [maxLng, maxLat]] = bounds;
	return databasePool().begin(
		"isolation level repeatable read read only",
		async (sql) => {
			const release = await loadPublishedGeography(sql);
			if (!release) throw new Error("No published geography release.");
			const rows = await sql<
				{
					id: string;
					name: string;
					kind: string;
					lat: number | string;
					lng: number | string;
				}[]
			>`
          with release_per_kind as (
            select distinct on (poi.kind) poi.kind, dataset.dataset_version_id
            from market_entry.infrastructure_pois as poi
            join market_entry.geo_units as geo on geo.geo_id = poi.geo_id
            join market_entry.dataset_versions as dataset
              on dataset.dataset_version_id = poi.dataset_version_id
            join market_entry.source_registry as source
              on source.source_id = dataset.source_id
            where geo.geography_version_id = ${release.geography_version_id}
              and geo.level = 'province'
              and ${publicReleaseConditions(sql)}
            order by poi.kind, dataset.data_as_of desc, dataset.published_at desc, dataset.dataset_version_id
          )
          select
            poi.source_key as id,
            poi.name,
            poi.kind,
            ST_Y(poi.geom)::float as lat,
            ST_X(poi.geom)::float as lng
          from release_per_kind as active
          join market_entry.infrastructure_pois as poi
            on poi.dataset_version_id = active.dataset_version_id and poi.kind = active.kind
          join market_entry.geo_units as geo on geo.geo_id = poi.geo_id
          where geo.geography_version_id = ${release.geography_version_id}
            and geo.level = 'province' and geo.valid_from <= current_date
            and (geo.valid_to is null or geo.valid_to >= current_date)
            and (poi.operational_status is null or poi.operational_status = 'operational')
            and poi.geom && ST_MakeEnvelope(
              ${minLng}, ${minLat}, ${maxLng}, ${maxLat}, 4326
            )
          order by poi.kind, poi.name, poi.source_key
          limit 2000
        `;
			return rows.map((row) => ({
				id: row.id,
				name: row.name,
				kind: row.kind,
				lat: Number(row.lat),
				lng: Number(row.lng),
			}));
		},
	);
}
