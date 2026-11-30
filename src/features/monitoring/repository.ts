import type postgres from "postgres";
import { databasePool } from "../../db/pool";
import { rowToParcel } from "../parcels/repository";
import type { Parcel, ParcelSearchCriteria } from "../parcels/types";
import { evaluateMonitors } from "./evaluate";

type DateValue = Date | string;
type SearchRow = {
	search_id: string;
	label: string;
	criteria: ParcelSearchCriteria;
	last_evaluated_at: DateValue | null;
};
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
type EventRow = {
	event_id: string;
	parcel_id: string;
	field: string;
	old_value: string | null;
	new_value: string | null;
	search_ids: string[];
};
type ReleaseRow = {
	release_id: string;
	label: string;
	affected_province_codes: string[];
};

function timestamp(value: DateValue): string {
	return value instanceof Date
		? value.toISOString()
		: new Date(value).toISOString();
}
function nullableTimestamp(value: DateValue | null): string | null {
	return value === null ? null : timestamp(value);
}

async function projectIds(
	tx: postgres.TransactionSql,
	projectId?: string,
): Promise<string[]> {
	const rows = await tx<{ project_id: string }[]>`
		select project_id from market_entry.site_projects
		where ${projectId ?? null}::uuid is null or project_id = ${projectId ?? null}::uuid order by project_id
	`;
	return rows.map((row) => row.project_id);
}

async function loadParcels(
	tx: postgres.TransactionSql,
	parcelIds: string[],
): Promise<Record<string, Parcel>> {
	if (parcelIds.length === 0) return {};
	const rows = await tx<ParcelRow[]>`
		select p.parcel_id, p.park_id, k.name as park_name, k.province_code, p.code, p.kind, p.area_m2,
			p.lease_status, p.expected_handover, p.confirmed_at, p.is_demo,
			ST_AsGeoJSON(p.boundary, 6)::json as boundary,
			ST_Y(ST_PointOnSurface(p.boundary)) as centroid_lat, ST_X(ST_PointOnSurface(p.boundary)) as centroid_lng
		from market_entry.industrial_parcels p join market_entry.industrial_parks k on k.park_id = p.park_id
		where p.parcel_id = any(${parcelIds}::uuid[])
	`;
	return Object.fromEntries(
		rows.map((row) => {
			const parcel = rowToParcel(row);
			return [parcel.id, parcel];
		}),
	);
}

async function loadCandidateProvinceCodes(
	tx: postgres.TransactionSql,
	projectId: string,
): Promise<string[]> {
	const rows = await tx<{ admin_code: string }[]>`
		with published_geography as (
			select geography.geography_version_id from market_entry.geography_versions geography
			join market_entry.dataset_versions dataset on dataset.dataset_version_id = geography.dataset_version_id
			join market_entry.source_registry source on source.source_id = dataset.source_id
			where geography.status = 'active' and geography.effective_from <= current_date
			and (geography.effective_to is null or geography.effective_to >= current_date)
			and dataset.publication_status = 'published' and source.access_right = 'public' and source.status = 'active'
			order by geography.effective_from desc, dataset.published_at desc, geography.code desc limit 1
		), latest_boundary as (
			select boundary.dataset_version_id from market_entry.geo_boundaries boundary
			join market_entry.geo_units unit on unit.geo_id = boundary.geo_id
			join market_entry.dataset_versions dataset on dataset.dataset_version_id = boundary.dataset_version_id
			join market_entry.source_registry source on source.source_id = dataset.source_id
			join published_geography geography on geography.geography_version_id = unit.geography_version_id
			where unit.level = 'province' and dataset.publication_status = 'published'
			and source.access_right = 'public' and source.status = 'active'
			order by dataset.published_at desc, dataset.dataset_version_id limit 1
		)
		select distinct unit.admin_code from market_entry.site_project_candidates candidate
		join latest_boundary latest on true
		join market_entry.geo_boundaries boundary on boundary.dataset_version_id = latest.dataset_version_id
		join market_entry.geo_units unit on unit.geo_id = boundary.geo_id and unit.level = 'province'
		join published_geography geography on geography.geography_version_id = unit.geography_version_id
		where candidate.project_id = ${projectId}
		and ST_Covers(boundary.geom, ST_SetSRID(ST_Point(candidate.longitude, candidate.latitude), 4326))
		order by unit.admin_code
	`;
	return rows.map((row) => row.admin_code);
}

async function loadReleases(
	tx: postgres.TransactionSql,
	since: string,
	until: string,
): Promise<ReleaseRow[]> {
	return tx<ReleaseRow[]>`
		with selected_members as (
			select batch.batch_id, batch.geography_code, member.dataset_version_id
			from market_entry.release_batches batch
			join market_entry.release_members member on member.batch_id = batch.batch_id
			join market_entry.dataset_versions dataset on dataset.dataset_version_id = member.dataset_version_id
			join market_entry.source_registry source on source.source_id = dataset.source_id
			where dataset.publication_status = 'published' and source.access_right = 'public' and source.status = 'active'
			and dataset.published_at > ${since}::timestamptz and dataset.published_at <= ${until}::timestamptz
		), selected_batches as (
			select distinct batch_id, geography_code from selected_members
		), affected as (
			select selected.batch_id, unit.admin_code from selected_members selected
			join market_entry.geo_boundaries boundary on boundary.dataset_version_id = selected.dataset_version_id
			join market_entry.geo_units unit on unit.geo_id = boundary.geo_id and unit.level = 'province'
			union
			select selected.batch_id, unit.admin_code from selected_members selected
			join market_entry.observations observation on observation.dataset_version_id = selected.dataset_version_id
			join market_entry.geo_units unit on unit.geo_id = observation.geo_id and unit.level = 'province'
		)
		select selected.batch_id as release_id, selected.geography_code as label,
			coalesce(array_agg(distinct affected.admin_code) filter (where affected.admin_code is not null), array[]::text[]) as affected_province_codes
		from selected_batches selected left join affected on affected.batch_id = selected.batch_id
		group by selected.batch_id, selected.geography_code order by selected.batch_id
	`;
}

async function monitorProject(projectId: string): Promise<number> {
	return databasePool().begin(async (tx) => {
		// Serialize evaluations of the same project; take the cutoff after locking.
		const [project] = await tx<{ created_at: string }[]>`
			select created_at::text from market_entry.site_projects
			where project_id = ${projectId} for no key update
		`;
		if (!project) return 0;
		const [{ cutoff }] = await tx<
			{ cutoff: string }[]
		>`select clock_timestamp()::text as cutoff`;
		const searches = await tx<SearchRow[]>`
			select search_id, label, criteria, last_evaluated_at from market_entry.project_saved_searches
			where project_id = ${projectId} and created_at <= ${cutoff}::timestamptz
			order by created_at, search_id for no key update
		`;
		const searchIds = searches.map((search) => search.search_id);
		const candidateRows = await tx<{ parcel_id: string }[]>`
			select parcel_id from market_entry.site_project_candidates where project_id = ${projectId} and parcel_id is not null
		`;
		const savedParcelIds = candidateRows.map((row) => row.parcel_id);
		// Saved searches each have a cursor. Leases and releases are project-wide;
		// without a project cursor, replay from creation and let the unique key dedupe.
		const eventRows = await tx<EventRow[]>`
			with search_windows as (
				select search_id, coalesce(last_evaluated_at, created_at) as since
				from market_entry.project_saved_searches
				where project_id = ${projectId} and search_id = any(${searchIds}::uuid[])
			)
			select event_id, parcel_id, field, old_value, new_value,
				array(select search_id from search_windows where event.changed_at > since) as search_ids
			from market_entry.industrial_parcel_events event
			where changed_at <= ${cutoff}::timestamptz
			and (changed_at > (select min(since) from search_windows)
				or (changed_at > ${project.created_at}::timestamptz
					and field = 'lease_status' and parcel_id = any(${savedParcelIds}::uuid[])))
			order by changed_at, event_id
		`;
		const parcels = await loadParcels(tx, [
			...new Set(eventRows.map((row) => row.parcel_id)),
		]);
		const searchEvents = new Map<string, EventRow[]>();
		const toEvent = (row: EventRow) => ({
			eventId: row.event_id,
			parcelId: row.parcel_id,
			field: row.field,
			oldValue: row.old_value,
			newValue: row.new_value,
		});
		for (const row of eventRows) {
			for (const searchId of row.search_ids) {
				const rows = searchEvents.get(searchId);
				if (rows) rows.push(row);
				else searchEvents.set(searchId, [row]);
			}
		}
		const events = evaluateMonitors({
			searches: [],
			savedParcelIds,
			parcelEvents: eventRows.map(toEvent),
			parcels,
			releases: (await loadReleases(tx, project.created_at, cutoff)).map(
				(r) => ({
					releaseId: r.release_id,
					label: r.label,
					affectedProvinceCodes: r.affected_province_codes,
				}),
			),
			candidateProvinceCodes: await loadCandidateProvinceCodes(tx, projectId),
		});
		for (const search of searches) {
			const rows = searchEvents.get(search.search_id);
			if (!rows) continue;
			events.push(
				...evaluateMonitors({
					searches: [
						{
							searchId: search.search_id,
							label: search.label,
							criteria: search.criteria,
						},
					],
					savedParcelIds: [],
					parcelEvents: rows.map(toEvent),
					parcels,
					releases: [],
					candidateProvinceCodes: [],
				}),
			);
		}
		let created = 0;
		for (const event of events) {
			const rows = await tx<{ notification_id: string }[]>`
				insert into market_entry.project_notifications (project_id, kind, title, body, ref_id, dedupe_key)
				values (${projectId}, ${event.kind}, ${event.title}, ${event.body}, ${event.refId}, ${event.dedupeKey})
				on conflict (project_id, dedupe_key) do nothing returning notification_id
			`;
			if (rows[0]) created += 1;
		}
		if (searchIds.length > 0) {
			await tx`
				update market_entry.project_saved_searches set last_evaluated_at = ${cutoff}::timestamptz
				where project_id = ${projectId} and search_id = any(${searchIds}::uuid[])
			`;
		}
		return created;
	});
}

export async function runProjectMonitors(
	projectId?: string,
): Promise<{ projects: number; created: number }> {
	const ids = await databasePool().begin(async (tx) =>
		projectIds(tx, projectId),
	);
	if (projectId && ids.length) {
		return { projects: 1, created: await monitorProject(ids[0]) };
	}
	return runProjectMonitorBatch(ids);
}

/** Evaluate an explicit set of projects without aborting the batch on a failure. */
export async function runProjectMonitorBatch(
	ids: readonly string[],
): Promise<{ projects: number; created: number }> {
	let created = 0;
	for (const id of ids) {
		try {
			created += await monitorProject(id);
		} catch {
			console.error(
				JSON.stringify({
					event: "project_monitor_failed",
					projectId: id,
				}),
			);
		}
	}
	return { projects: ids.length, created };
}

export async function listNotifications(
	projectId: string,
	unreadOnly = false,
): Promise<
	{
		id: string;
		kind: string;
		title: string;
		body: string;
		refId: string | null;
		createdAt: string;
		readAt: string | null;
	}[]
> {
	const rows = await databasePool()<
		{
			notification_id: string;
			kind: string;
			title: string;
			body: string;
			ref_id: string | null;
			created_at: DateValue;
			read_at: DateValue | null;
		}[]
	>`
		select notification_id, kind, title, body, ref_id, created_at, read_at from market_entry.project_notifications
		where project_id = ${projectId} and (${unreadOnly} = false or read_at is null)
		order by created_at desc, notification_id desc
	`;
	return rows.map((row) => ({
		id: row.notification_id,
		kind: row.kind,
		title: row.title,
		body: row.body,
		refId: row.ref_id,
		createdAt: timestamp(row.created_at),
		readAt: nullableTimestamp(row.read_at),
	}));
}

export async function markNotificationsRead(
	projectId: string,
	ids: string[],
): Promise<number> {
	if (ids.length === 0) return 0;
	const pool = databasePool();
	const result = await pool`
		update market_entry.project_notifications set read_at = coalesce(read_at, now())
		where project_id = ${projectId} and notification_id = any(${ids}::uuid[])
	`;
	return result.count;
}

export async function createSavedSearch(
	projectId: string,
	actor: string,
	label: string,
	criteria: ParcelSearchCriteria,
): Promise<string> {
	const pool = databasePool();
	const rows = await pool<{ search_id: string }[]>`
		insert into market_entry.project_saved_searches (project_id, label, criteria, created_by)
		values (${projectId}, ${label}, ${pool.json(criteria)}, ${actor}) returning search_id
	`;
	const row = rows[0];
	if (!row) throw new Error("saved_search_create_failed");
	return row.search_id;
}

export async function listSavedSearches(projectId: string): Promise<
	{
		id: string;
		label: string;
		criteria: ParcelSearchCriteria;
		lastEvaluatedAt: string | null;
	}[]
> {
	const rows = await databasePool()<SearchRow[]>`
		select search_id, label, criteria, last_evaluated_at from market_entry.project_saved_searches
		where project_id = ${projectId} order by created_at, search_id
	`;
	return rows.map((row) => ({
		id: row.search_id,
		label: row.label,
		criteria: row.criteria,
		lastEvaluatedAt: nullableTimestamp(row.last_evaluated_at),
	}));
}

export async function deleteSavedSearch(
	projectId: string,
	searchId: string,
): Promise<boolean> {
	const result = await databasePool()`
		delete from market_entry.project_saved_searches where project_id = ${projectId} and search_id = ${searchId}
	`;
	return result.count > 0;
}
