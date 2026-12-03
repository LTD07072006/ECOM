import type postgres from "postgres";
import { z } from "zod";
import { databasePool } from "../../db/pool";
import type { ProjectIdentity } from "./identity";

type External = Extract<ProjectIdentity, { kind: "external" }>;

// [lng, lat] or [lng, lat, z]; must fall inside Vietnam's bounding box.
const position = z
	.array(z.number())
	.min(2)
	.max(3)
	.transform((p) => [p[0], p[1]] as [number, number])
	.refine(
		([lng, lat]) => lng >= 101 && lng <= 111 && lat >= 7 && lat <= 25,
		"Tọa độ nằm ngoài Việt Nam (WGS84 [kinh độ, vĩ độ])",
	);
const ring = z
	.array(position)
	.min(4)
	.max(5000)
	.refine(
		(r) => r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1],
		"Ring must be closed",
	);
const multiPolygon = z.object({
	type: z.literal("MultiPolygon"),
	coordinates: z.array(z.array(ring).min(1)).min(1).max(50),
});
export const parkBoundarySchema = z.union([
	multiPolygon,
	z
		.object({ type: z.literal("Polygon"), coordinates: z.array(ring).min(1) })
		.transform((g) => ({
			type: "MultiPolygon" as const,
			coordinates: [g.coordinates],
		})),
]);
const isoDate = z.iso.date();

export const partnerUpdateSchema = z.object({
	parkCode: z.string().regex(/^[A-Z0-9_-]{2,40}$/),
	note: z.string().trim().max(2000).optional(),
	specs: z
		.object({
			powerCapacityMva: z.number().min(0).max(100_000).nullable(),
			waterSupplyM3Day: z.number().min(0).max(10_000_000).nullable(),
			wastewaterCapacityM3Day: z.number().min(0).max(10_000_000).nullable(),
			confirmedAt: isoDate,
		})
		.optional(),
	boundary: parkBoundarySchema.optional(),
	parcels: z
		.array(
			z.object({
				code: z.string().regex(/^[A-Za-z0-9._-]{1,40}$/),
				kind: z.enum(["land", "factory", "warehouse"]),
				areaM2: z.number().positive().max(100_000_000),
				leaseStatus: z.enum(["available", "reserved", "leased", "unknown"]),
				expectedHandover: isoDate.nullable(),
				confirmedAt: isoDate,
				boundary: parkBoundarySchema,
			}),
		)
		.max(500)
		.optional(),
});
export type PartnerUpdate = z.infer<typeof partnerUpdateSchema>;

async function validatedGeometry(
	sql: ReturnType<typeof databasePool> | postgres.TransactionSql,
	update: PartnerUpdate,
) {
	const changed =
		update.parcels?.map(({ boundary }) => ({ geom: boundary })) ?? [];
	const [row] = await sql<{ valid: boolean }[]>`
		with park as (
			select COALESCE(ST_GeomFromGeoJSON(${update.boundary ? JSON.stringify(update.boundary) : null}::text), boundary) as geom
			from market_entry.industrial_parks where code = ${update.parkCode}
		), parcels as (
			select ST_GeomFromGeoJSON(entry.geom) as geom
			from jsonb_to_recordset(${sql.json(changed)}::jsonb) as entry(geom jsonb)
		)
		select case when ST_IsValid(park.geom) and not ST_IsEmpty(park.geom) then not exists (
			select 1 from parcels
			where case when ST_IsValid(parcels.geom) and not ST_IsEmpty(parcels.geom)
				then not ST_CoveredBy(parcels.geom, park.geom) else true end
		) else false end as valid from park
	`;
	return Boolean(row?.valid);
}

/** Convert a GeoJSON FeatureCollection (e.g. exported from QGIS) into parcel rows. */
export function parcelsFromFeatureCollection(fc: unknown) {
	const features = (fc as { features?: unknown[] })?.features;
	if (!Array.isArray(features)) return null;
	return features.map((f) => {
		const { properties = {}, geometry } = f as {
			properties?: Record<string, unknown>;
			geometry?: unknown;
		};
		return {
			code: String(properties.code ?? properties.ma_lo ?? ""),
			kind: properties.kind ?? properties.loai,
			areaM2: Number(
				properties.areaM2 ?? properties.area_m2 ?? properties.dien_tich,
			),
			leaseStatus:
				properties.leaseStatus ??
				properties.lease_status ??
				properties.tinh_trang ??
				"unknown",
			expectedHandover:
				properties.expectedHandover ?? properties.expected_handover ?? null,
			confirmedAt: properties.confirmedAt ?? properties.confirmed_at,
			boundary: geometry,
		};
	});
}

/** Parks a partner may update: explicit grants, or every park in an IPA's province. */
export async function partnerParks(identity: External) {
	if (!identity.orgId || identity.role !== "partner") return [];
	return databasePool()<
		{ park_id: string; code: string; name: string; province_code: string }[]
	>`
		select k.park_id, k.code, k.name, k.province_code from market_entry.industrial_parks k
		where exists (select 1 from market_entry.partner_park_access a where a.org_id = ${identity.orgId} and a.park_id = k.park_id)
			or (${identity.orgKind} = 'ipa' and k.province_code = ${identity.provinceCode})
		order by k.name`;
}

export async function submitPartnerUpdate(
	identity: External,
	update: PartnerUpdate,
) {
	const parks = await partnerParks(identity);
	if (!parks.some((p) => p.code === update.parkCode))
		return {
			ok: false as const,
			status: 403,
			message: "Không có quyền cập nhật KCN này.",
		};
	const sql = databasePool();
	const codes = update.parcels?.map(({ code }) => code) ?? [];
	if (
		(!update.specs && !update.boundary && !codes.length) ||
		new Set(codes).size !== codes.length ||
		!(await validatedGeometry(sql, update))
	)
		return {
			ok: false as const,
			status: 422,
			message:
				"Kiểm tra nội dung cập nhật, mã lô trùng và hình học lô nằm trong ranh giới khu.",
		};
	const [row] = await sql<{ submission_id: string }[]>`
		insert into market_entry.partner_submissions (org_id, park_code, payload, submitted_by)
		values (${identity.orgId}, ${update.parkCode}, ${sql.json(update as never)}, ${identity.userId})
		returning submission_id`;
	return { ok: true as const, submissionId: row.submission_id };
}

export type SubmissionRow = {
	submission_id: string;
	org_name: string;
	park_code: string;
	status: string;
	submitted_at: Date;
	submitted_email: string;
	first_reviewer: string | null;
	final_reviewer: string | null;
	review_note: string | null;
	payload: PartnerUpdate;
};

export async function listSubmissions(filter: {
	orgId?: string;
	statuses?: string[];
}) {
	const sql = databasePool();
	return sql<SubmissionRow[]>`
		select s.submission_id, o.name as org_name, s.park_code, s.status, s.submitted_at, u.email as submitted_email,
			s.first_reviewer, s.final_reviewer, s.review_note, s.payload
		from market_entry.partner_submissions s
		join market_entry.portal_organizations o on o.org_id = s.org_id
		join market_entry.portal_users u on u.user_id = s.submitted_by
		where (${filter.orgId ?? null}::uuid is null or s.org_id = ${filter.orgId ?? null})
			and (${filter.statuses ?? null}::text[] is null or s.status = any(${filter.statuses ?? null}::text[]))
		order by s.submitted_at desc limit 200`;
}

export type ReviewOutcome =
	| "ok"
	| "not_found"
	| "wrong_state"
	| "same_reviewer"
	| "invalid_geometry"
	| "forbidden";

/** Step 1 (reviewer or steward): mark checked, or reject. */
export async function firstReview(
	submissionId: string,
	actor: string,
	decision: "reviewed" | "rejected",
	note: string | null,
): Promise<ReviewOutcome> {
	const rows = await databasePool()`
		update market_entry.partner_submissions
		set status = ${decision}, first_reviewer = ${actor}, first_reviewed_at = now(), review_note = ${note}
		where submission_id = ${submissionId} and status = 'pending'
		returning 1`;
	return rows.length ? "ok" : "wrong_state";
}

async function applyUpdate(
	tx: postgres.TransactionSql,
	orgId: string,
	u: PartnerUpdate,
) {
	const [park] = await tx<{ park_id: string; is_demo: boolean }[]>`
		select park_id, is_demo from market_entry.industrial_parks where code = ${u.parkCode} for update`;
	if (!park) throw new Error("park_not_found");
	if (!(await validatedGeometry(tx, u))) return "invalid_geometry" as const;
	await tx`
		update market_entry.industrial_parks set
			partner_org_id = ${orgId},
			power_capacity_mva = coalesce(${u.specs?.powerCapacityMva ?? null}, power_capacity_mva),
			water_supply_m3_day = coalesce(${u.specs?.waterSupplyM3Day ?? null}, water_supply_m3_day),
			wastewater_capacity_m3_day = coalesce(${u.specs?.wastewaterCapacityM3Day ?? null}, wastewater_capacity_m3_day),
			specs_confirmed_at = coalesce(${u.specs?.confirmedAt ?? null}::date, specs_confirmed_at),
			boundary = coalesce(ST_GeomFromGeoJSON(${u.boundary ? JSON.stringify(u.boundary) : null}::text), boundary)
		where park_id = ${park.park_id}`;
	for (const p of u.parcels ?? []) {
		const geom = JSON.stringify(p.boundary);
		const [existing] = await tx<{ parcel_id: string; lease_status: string }[]>`
			select parcel_id, lease_status from market_entry.industrial_parcels
			where park_id = ${park.park_id} and code = ${p.code} for update`;
		if (!existing) {
			const [inserted] = await tx<{ parcel_id: string }[]>`
				insert into market_entry.industrial_parcels
					(park_id, code, kind, area_m2, lease_status, expected_handover, confirmed_at, is_demo, boundary, updated_at)
				values (${park.park_id}, ${p.code}, ${p.kind}, ${p.areaM2}, ${p.leaseStatus}, ${p.expectedHandover}, ${p.confirmedAt}, ${park.is_demo},
					ST_GeomFromGeoJSON(${geom}), now())
				returning parcel_id`;
			await tx`insert into market_entry.industrial_parcel_events (parcel_id, field, old_value, new_value)
				values (${inserted.parcel_id}, 'created', null, null)`;
			continue;
		}
		if (existing.lease_status !== p.leaseStatus)
			await tx`insert into market_entry.industrial_parcel_events (parcel_id, field, old_value, new_value)
				values (${existing.parcel_id}, 'lease_status', ${existing.lease_status}, ${p.leaseStatus})`;
		await tx`
			update market_entry.industrial_parcels set kind = ${p.kind}, area_m2 = ${p.areaM2}, lease_status = ${p.leaseStatus},
				expected_handover = ${p.expectedHandover}, confirmed_at = ${p.confirmedAt}, is_demo = is_demo and ${park.is_demo},
				boundary = ST_GeomFromGeoJSON(${geom}), updated_at = now()
			where parcel_id = ${existing.parcel_id}`;
	}
	return "ok" as const;
}

/** Step 2 (steward, a different person): approve and apply to the published catalog. */
export async function finalApprove(
	submissionId: string,
	actor: string,
	decision: "approved" | "rejected",
	note: string | null,
): Promise<ReviewOutcome> {
	return databasePool().begin(async (tx) => {
		const [row] = await tx<
			{
				status: string;
				first_reviewer: string | null;
				org_id: string;
				payload: unknown;
			}[]
		>`
			select status, first_reviewer, org_id, payload from market_entry.partner_submissions
			where submission_id = ${submissionId} for update`;
		if (!row) return "not_found";
		if (row.status !== "reviewed") return "wrong_state";
		if (row.first_reviewer === actor) return "same_reviewer";
		if (decision === "approved") {
			const update = partnerUpdateSchema.parse(row.payload);
			const applied = await applyUpdate(tx, row.org_id, update);
			if (applied !== "ok") return applied;
		}
		await tx`
			update market_entry.partner_submissions
			set status = ${decision}, final_reviewer = ${actor}, final_reviewed_at = now(),
				review_note = coalesce(${note}, review_note)
			where submission_id = ${submissionId}`;
		return "ok";
	});
}

export async function grantParkAccess(
	orgId: string,
	parkCode: string,
	actor: string,
) {
	const rows = await databasePool()`
		insert into market_entry.partner_park_access (org_id, park_id, granted_by)
		select ${orgId}, park_id, ${actor} from market_entry.industrial_parks where code = ${parkCode}
		on conflict do nothing returning 1`;
	return rows.length > 0;
}
