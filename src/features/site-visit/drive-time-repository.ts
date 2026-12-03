import type { MultiPolygon, Polygon } from "geojson";
import retailPilot from "../../../data/retail-pilot/locations.json";
import { databasePool } from "../../db/pool";
import {
	loadPublishedGeography,
	publicReleaseConditions,
} from "../geography/database-repository";
import { canonicalInfrastructurePois } from "../map/proximity";
import {
	type DriveContour,
	type DriveMinutes,
	type DriveTimeResult,
	driveMinutes,
} from "./drive-time";

const referencePois = canonicalInfrastructurePois
	.filter(
		(poi) =>
			poi.airportOperationalStatus !== "planned" &&
			poi.airportOperationalStatus !== "not_operational" &&
			poi.portOperationalStatus !== "planned" &&
			poi.portOperationalStatus !== "not_operational",
	)
	.map(({ code, kind, longitude, latitude }) => ({
		code,
		kind,
		longitude,
		latitude,
	}));

export async function assessDriveTime(
	contours: DriveContour[],
): Promise<DriveTimeResult | null> {
	const sqlPool = databasePool();
	return sqlPool.begin(
		"isolation level repeatable read read only",
		async (sql) => {
			const release = await loadPublishedGeography(sql);
			if (!release) return null;
			const [row] = await sql<
				{
					zones: {
						minutes: DriveMinutes;
						geometry: Polygon | MultiPolygon;
						infrastructure: number;
					}[];
					retail: DriveTimeResult["retail"];
					reference_kinds: string[];
				}[]
			>`
			with raw_zones as materialized (
				select zone.minutes,
					ST_CollectionExtract(ST_MakeValid(ST_GeomFromGeoJSON(zone.geometry)), 3) as geom
				from jsonb_to_recordset(${sql.json(
					contours.map(({ geometry, properties }) => ({
						minutes: properties.minutes,
						geometry,
					})),
				)}::jsonb) as zone(minutes int, geometry jsonb)
			), zones as materialized (
				select threshold.minutes, ST_Union(raw_zones.geom) as geom
				from raw_zones threshold
				join raw_zones on raw_zones.minutes <= threshold.minutes
				where not ST_IsEmpty(threshold.geom)
				group by threshold.minutes
			), published_per_kind as (
				select distinct on (poi.kind) poi.kind, dataset.dataset_version_id
				from market_entry.infrastructure_pois poi
				join market_entry.geo_units geo on geo.geo_id = poi.geo_id
				join market_entry.dataset_versions dataset on dataset.dataset_version_id = poi.dataset_version_id
				join market_entry.source_registry source on source.source_id = dataset.source_id
				where geo.geography_version_id = ${release?.geography_version_id ?? null}
					and geo.level = 'province' and geo.valid_from <= current_date
					and (geo.valid_to is null or geo.valid_to >= current_date)
					and ${publicReleaseConditions(sql)}
				order by poi.kind, dataset.data_as_of desc, dataset.published_at desc, dataset.dataset_version_id
			), reference_pois as (
				select distinct on (ref.kind, ref.code) ref.kind, ref.code,
					ST_SetSRID(ST_MakePoint(ref.longitude, ref.latitude), 4326) as geom
				from jsonb_to_recordset(${sql.json(referencePois)}::jsonb)
					as ref(kind text, code text, longitude float, latitude float)
				where not exists (select 1 from published_per_kind active where active.kind = ref.kind)
				order by ref.kind, ref.code, ref.longitude, ref.latitude
			), infrastructure as (
				select distinct on (poi.kind, coalesce(poi.code, poi.source_key))
					poi.geom
				from published_per_kind active
				join market_entry.infrastructure_pois poi
					on poi.dataset_version_id = active.dataset_version_id and poi.kind = active.kind
				join market_entry.geo_units geo on geo.geo_id = poi.geo_id
				where geo.geography_version_id = ${release?.geography_version_id ?? null}
					and geo.level = 'province' and geo.valid_from <= current_date
					and (geo.valid_to is null or geo.valid_to >= current_date)
					and (poi.operational_status is null or poi.operational_status = 'operational')
				order by poi.kind, coalesce(poi.code, poi.source_key), poi.source_key
			), all_infrastructure as (
				select geom from infrastructure
				union all
				select geom from reference_pois
			), retail_points as (
				select p.id, p.name, p."sourceUrl" as url,
					ST_SetSRID(ST_MakePoint(p.longitude, p.latitude), 4326) as geom
				from jsonb_to_recordset(${sql.json(retailPilot.locations)}::jsonb)
					as p(id text, name text, "sourceUrl" text, longitude float, latitude float)
			), retail_hits as (
				select p.id, p.name, p.url, min(z.minutes) as "firstMinutes"
				from retail_points p join zones z on ST_Intersects(z.geom, p.geom)
				group by p.id, p.name, p.url
			), result_zones as (
				select z.minutes, ST_AsGeoJSON(z.geom, 8)::jsonb as geometry,
					(select count(*)::int from all_infrastructure p
						where ST_Intersects(z.geom, p.geom)) as infrastructure
				from zones z
			)
			select
				coalesce((select jsonb_agg(result_zones order by minutes desc) from result_zones), '[]'::jsonb) as zones,
				coalesce((select jsonb_agg(retail_hits order by "firstMinutes", name) from retail_hits), '[]'::jsonb) as retail,
				(select array(select distinct kind from reference_pois order by kind)) as reference_kinds
		`;
			if (!row || row.zones.length !== driveMinutes.length) return null;
			const infrastructure = { 10: 0, 20: 0, 30: 0 };
			const features = row.zones.map<DriveContour>((zone) => {
				infrastructure[zone.minutes] = zone.infrastructure;
				return {
					type: "Feature",
					geometry: zone.geometry,
					properties: { minutes: zone.minutes },
				};
			});
			return {
				data: { type: "FeatureCollection", features },
				infrastructure,
				retail: row.retail,
				retailReviewedOn: retailPilot.reviewedOn,
				referenceInfrastructureKinds: row.reference_kinds,
			};
		},
	);
}
