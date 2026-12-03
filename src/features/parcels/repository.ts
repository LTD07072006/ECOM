import type { FeatureCollection, MultiPolygon } from "geojson";
import { databasePool } from "../../db/pool";
import type { Parcel, ParcelSearchCriteria } from "./types";

type DateValue = Date | string;

type ParcelRow = {
	parcel_id: string;
	park_id: string;
	park_name: string;
	province_code: string;
	code: string;
	kind: Parcel["kind"];
	area_m2: number | string;
	lease_status: Parcel["leaseStatus"];
	expected_handover: DateValue | null;
	confirmed_at: DateValue;
	is_demo: boolean;
	boundary: Parcel["boundary"] | string;
	centroid_lat: number | string;
	centroid_lng: number | string;
};

type ParcelEventRow = {
	event_id: string;
	parcel_id: string;
	field: string;
	old_value: string | null;
	new_value: string | null;
	changed_at: DateValue;
};

export type PilotParcelInput = {
	code: string;
	kind: Parcel["kind"];
	areaM2: number;
	leaseStatus: Parcel["leaseStatus"];
	expectedHandover: string | null;
	confirmedAt: string;
	boundary: Parcel["boundary"];
};

export type PilotParkInput = {
	code: string;
	name: string;
	provinceCode: string;
	partnerName: string;
	partnerUrl: string;
	boundary: Parcel["boundary"];
	parcels: PilotParcelInput[];
};

export type PilotParkData = { parks: PilotParkInput[] };

function dateOnly(value: DateValue | null): string | null {
	if (value === null) return null;
	return value instanceof Date
		? value.toISOString().slice(0, 10)
		: String(value).slice(0, 10);
}

function timestamp(value: DateValue): string {
	return value instanceof Date
		? value.toISOString()
		: new Date(value).toISOString();
}

function geometry(value: Parcel["boundary"] | string): Parcel["boundary"] {
	return typeof value === "string"
		? (JSON.parse(value) as Parcel["boundary"])
		: value;
}

/** Convert the aliased database row into the public parcel shape. */
export function rowToParcel(row: ParcelRow): Parcel {
	return {
		id: row.parcel_id,
		parkId: row.park_id,
		parkName: row.park_name,
		provinceCode: row.province_code,
		code: row.code,
		kind: row.kind,
		areaM2: Number(row.area_m2),
		leaseStatus: row.lease_status,
		expectedHandover: dateOnly(row.expected_handover),
		confirmedAt: dateOnly(row.confirmed_at) ?? "",
		isDemo: Boolean(row.is_demo),
		centroid: {
			lat: Number(row.centroid_lat),
			lng: Number(row.centroid_lng),
		},
		boundary: geometry(row.boundary),
	};
}

/** Convert parcels to the GeoJSON response shape used by the catalog API. */
export function parcelsToFeatureCollection(
	parcels: Parcel[],
): FeatureCollection<MultiPolygon, Omit<Parcel, "boundary">> {
	return {
		type: "FeatureCollection",
		features: parcels.map((parcel) => {
			const { boundary, ...properties } = parcel;
			return {
				type: "Feature",
				geometry: boundary,
				properties,
			};
		}),
	};
}

const MAX_PARCELS = 500;

export async function searchParcels(
	criteria: ParcelSearchCriteria,
	limit = MAX_PARCELS,
): Promise<Parcel[]> {
	const safeLimit = Number.isNaN(limit)
		? MAX_PARCELS
		: Math.min(Math.max(Math.trunc(limit), 1), MAX_PARCELS);
	const pool = databasePool();
	const provinceCodes = criteria.provinceCodes ?? [];
	const kinds = criteria.kinds ?? [];
	const statuses = criteria.leaseStatuses ?? [];
	const handoverBefore = criteria.handoverBefore || null;
	const rows = await pool<ParcelRow[]>`
		select
			p.parcel_id, p.park_id, k.name as park_name, k.province_code,
			p.code, p.kind, p.area_m2, p.lease_status, p.expected_handover,
			p.confirmed_at, p.is_demo,
			ST_AsGeoJSON(ST_ForcePolygonCCW(p.boundary), 17, 0)::json as boundary,
			ST_Y(ST_PointOnSurface(p.boundary)) as centroid_lat,
			ST_X(ST_PointOnSurface(p.boundary)) as centroid_lng
		from market_entry.industrial_parcels p
		join market_entry.industrial_parks k on k.park_id = p.park_id
		where (${provinceCodes.length === 0} or k.province_code = any(${provinceCodes}::text[]))
		  and (${kinds.length === 0} or p.kind = any(${kinds}::text[]))
		  and (${criteria.minAreaM2 === undefined} or p.area_m2 >= ${criteria.minAreaM2 ?? 0})
		  and (${criteria.maxAreaM2 === undefined} or p.area_m2 <= ${criteria.maxAreaM2 ?? 0})
		  and (${statuses.length === 0} or p.lease_status = any(${statuses}::text[]))
		  and (
			${handoverBefore}::date is null
			or p.expected_handover <= ${handoverBefore}::date
			or (p.expected_handover is null and p.lease_status = 'available')
		  )
		order by k.province_code, k.code, p.code
		limit ${safeLimit}
	`;
	return rows.map(rowToParcel);
}

export async function getParcel(parcelId: string): Promise<Parcel | null> {
	const rows = await databasePool()<ParcelRow[]>`
		select
			p.parcel_id, p.park_id, k.name as park_name, k.province_code,
			p.code, p.kind, p.area_m2, p.lease_status, p.expected_handover,
			p.confirmed_at, p.is_demo,
			ST_AsGeoJSON(ST_ForcePolygonCCW(p.boundary), 17, 0)::json as boundary,
			ST_Y(ST_PointOnSurface(p.boundary)) as centroid_lat,
			ST_X(ST_PointOnSurface(p.boundary)) as centroid_lng
		from market_entry.industrial_parcels p
		join market_entry.industrial_parks k on k.park_id = p.park_id
		where p.parcel_id = ${parcelId}
		limit 1
	`;
	return rows[0] ? rowToParcel(rows[0]) : null;
}

export async function listParcelEventsSince(since: string | null): Promise<
	{
		eventId: string;
		parcelId: string;
		field: string;
		oldValue: string | null;
		newValue: string | null;
		changedAt: string;
	}[]
> {
	const rows = await databasePool()<ParcelEventRow[]>`
		select event_id, parcel_id, field, old_value, new_value, changed_at
		from market_entry.industrial_parcel_events
		where (${since === null} or changed_at > ${since ?? "1970-01-01T00:00:00.000Z"})
		order by changed_at, event_id
	`;
	return rows.map((row) => ({
		eventId: row.event_id,
		parcelId: row.parcel_id,
		field: row.field,
		oldValue: row.old_value,
		newValue: row.new_value,
		changedAt: timestamp(row.changed_at),
	}));
}

/** Upsert the pilot catalog and record the parcel changes consumed by monitoring. */
export async function upsertPilotParks(
	data: PilotParkData,
): Promise<{ parks: number; parcels: number }> {
	return databasePool().begin(async (sql) => {
		let parkCount = 0;
		let parcelCount = 0;
		for (const park of data.parks) {
			const parkRows = await sql<{ park_id: string }[]>`
				insert into market_entry.industrial_parks
					(code, name, province_code, partner_name, partner_url, is_demo, boundary)
				values (
					${park.code}, ${park.name}, ${park.provinceCode}, ${park.partnerName}, ${park.partnerUrl}, true,
					ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(park.boundary)}), 4326))
				)
				on conflict (code) do update set
					name = excluded.name,
					province_code = excluded.province_code,
					partner_name = excluded.partner_name,
					partner_url = excluded.partner_url,
					is_demo = true,
					boundary = excluded.boundary
				where industrial_parks.is_demo
				returning park_id
			`;
			const parkId = parkRows[0]?.park_id;
			if (!parkId) continue;
			parkCount += 1;

			for (const parcel of park.parcels) {
				const inserted = await sql<{ parcel_id: string }[]>`
					insert into market_entry.industrial_parcels
						(park_id, code, kind, area_m2, lease_status, expected_handover, confirmed_at, is_demo, boundary, updated_at)
					values (
						${parkId}, ${parcel.code}, ${parcel.kind}, ${parcel.areaM2}, ${parcel.leaseStatus},
						${parcel.expectedHandover}, ${parcel.confirmedAt}, true,
						ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(parcel.boundary)}), 4326)), now()
					)
					on conflict (park_id, code) do nothing
					returning parcel_id
				`;
				if (inserted[0]) {
					await sql`
						insert into market_entry.industrial_parcel_events
							(parcel_id, field, old_value, new_value)
						values (${inserted[0].parcel_id}, 'created', null, null)
					`;
				} else {
					const existing = await sql<
						{
							parcel_id: string;
							lease_status: Parcel["leaseStatus"];
							is_demo: boolean;
						}[]
					>`
						select parcel_id, lease_status, is_demo
						from market_entry.industrial_parcels
						where park_id = ${parkId} and code = ${parcel.code}
						for update
					`;
					const row = existing[0];
					if (!row) throw new Error("parcel_upsert_failed");
					if (!row.is_demo) continue;
					if (row.lease_status !== parcel.leaseStatus) {
						await sql`
							insert into market_entry.industrial_parcel_events
								(parcel_id, field, old_value, new_value)
							values (${row.parcel_id}, 'lease_status', ${row.lease_status}, ${parcel.leaseStatus})
						`;
					}
					await sql`
						update market_entry.industrial_parcels
						set kind = ${parcel.kind}, area_m2 = ${parcel.areaM2}, lease_status = ${parcel.leaseStatus},
							expected_handover = ${parcel.expectedHandover}, confirmed_at = ${parcel.confirmedAt},
							is_demo = true,
							boundary = ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(parcel.boundary)}), 4326)),
							updated_at = now()
						where parcel_id = ${row.parcel_id}
					`;
				}
				parcelCount += 1;
			}
		}
		return { parks: parkCount, parcels: parcelCount };
	});
}
