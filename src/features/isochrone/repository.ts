import { databasePool } from "../../db/pool";
import { reportUnavailable } from "../../lib/api-operations";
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

export async function loadInfrastructureNear(
	bounds: IsochroneBounds,
): Promise<InfrastructureNearBounds[]> {
	const [[minLng, minLat], [maxLng, maxLat]] = bounds;
	try {
		return await databasePool().begin(
			"isolation level repeatable read read only",
			async (sql) => {
				const release = await loadPublishedGeography(sql);
				if (!release) return [];
				const rows = await sql<
					{
						id: string;
						name: string;
						kind: string;
						lat: number | string;
						lng: number | string;
					}[]
				>`
          select
            poi.source_key as id,
            poi.name,
            poi.kind,
            ST_Y(poi.geom)::float as lat,
            ST_X(poi.geom)::float as lng
          from market_entry.infrastructure_pois as poi
          join market_entry.dataset_versions as dataset
            on dataset.dataset_version_id = poi.dataset_version_id
          join market_entry.source_registry as source
            on source.source_id = dataset.source_id
          join market_entry.geo_units as geo on geo.geo_id = poi.geo_id
          where geo.geography_version_id = ${release.geography_version_id}
            and ${publicReleaseConditions(sql)}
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
	} catch {
		reportUnavailable("database");
		return [];
	}
}
