import { databasePool } from "../../db/pool";
import type {
	CreateMarketActorInput,
	InternalMarketActor,
	MarketActorKind,
	MarketActorVerificationStatus,
	PublicMarketActor,
	ReviewMarketActorInput,
} from "./market-actors";
import type { SectorId } from "./model";

type InternalRow = {
	actorId: string;
	geoId: string;
	provinceCode: string;
	provinceName: string;
	sector: SectorId;
	actorKind: MarketActorKind;
	name: string;
	address: string | null;
	latitude: number | null;
	longitude: number | null;
	channelPresence: InternalMarketActor["channelPresence"];
	sourceName: string;
	sourceUrl: string;
	sourceLicense: string;
	licenseVerified: boolean;
	isDemo: boolean;
	verificationStatus: MarketActorVerificationStatus;
	createdBy: string;
	verifiedBy: string | null;
	verifiedAt: string | null;
	reviewNote: string | null;
	createdAt: string;
	updatedAt: string;
};

export async function loadVerifiedMarketActors(
	options: {
		sector?: SectorId;
		geoIds?: readonly string[];
		limit?: number;
	} = {},
): Promise<PublicMarketActor[]> {
	try {
		const sql = databasePool();
		const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
		const geoIds =
			options.geoIds && options.geoIds.length > 0 ? [...options.geoIds] : null;
		const rows = await sql<PublicMarketActor[]>`
      select
        ma.actor_id as "actorId",
        ma.geo_id as "geoId",
        g.admin_code as "provinceCode",
        g.display_name as "provinceName",
        ma.sector,
        ma.actor_kind as "actorKind",
        ma.name,
        ma.address,
        ma.latitude,
        ma.longitude,
        ma.channel_presence as "channelPresence",
        ma.source_name as "sourceName",
        ma.source_url as "sourceUrl",
        ma.source_license as "sourceLicense",
        ma.license_verified as "licenseVerified",
        ma.is_demo as "isDemo",
        ma.verification_status as "verificationStatus",
        ma.verified_at::text as "verifiedAt"
      from market_entry.market_actors ma
      join market_entry.geo_units g on g.geo_id = ma.geo_id
      where ma.verification_status = 'verified'
        and ma.is_demo = false
        and ma.license_verified = true
        ${options.sector ? sql`and ma.sector = ${options.sector}` : sql``}
        ${geoIds ? sql`and ma.geo_id = any(${geoIds}::uuid[])` : sql``}
      order by ma.verified_at desc nulls last, ma.name asc
      limit ${limit}
    `;
		return rows;
	} catch {
		return [];
	}
}

export async function listInternalMarketActors(
	options: {
		status?: MarketActorVerificationStatus;
		sector?: SectorId;
		limit?: number;
	} = {},
): Promise<InternalMarketActor[]> {
	const sql = databasePool();
	const limit = Math.min(Math.max(options.limit ?? 200, 1), 500);
	return sql<InternalRow[]>`
    select
      ma.actor_id as "actorId",
      ma.geo_id as "geoId",
      g.admin_code as "provinceCode",
      g.display_name as "provinceName",
      ma.sector,
      ma.actor_kind as "actorKind",
      ma.name,
      ma.address,
      ma.latitude,
      ma.longitude,
      ma.channel_presence as "channelPresence",
      ma.source_name as "sourceName",
      ma.source_url as "sourceUrl",
      ma.source_license as "sourceLicense",
      ma.license_verified as "licenseVerified",
      ma.is_demo as "isDemo",
      ma.verification_status as "verificationStatus",
      ma.created_by as "createdBy",
      ma.verified_by as "verifiedBy",
      ma.verified_at::text as "verifiedAt",
      ma.review_note as "reviewNote",
      ma.created_at::text as "createdAt",
      ma.updated_at::text as "updatedAt"
    from market_entry.market_actors ma
    join market_entry.geo_units g on g.geo_id = ma.geo_id
    where 1 = 1
      ${options.status ? sql`and ma.verification_status = ${options.status}` : sql``}
      ${options.sector ? sql`and ma.sector = ${options.sector}` : sql``}
    order by ma.created_at desc, ma.name asc
    limit ${limit}
  `;
}

export async function createMarketActorDraft(
	input: CreateMarketActorInput & { actor: string },
): Promise<
	| { ok: true; data: { actorId: string; verificationStatus: "draft" } }
	| { ok: false; status: 400; message: string }
> {
	const sql = databasePool();
	const [geo] = await sql<{ geoId: string }[]>`
    select geo_id as "geoId" from market_entry.geo_units where geo_id = ${input.geoId}::uuid limit 1
  `;
	if (!geo) {
		return {
			ok: false,
			status: 400,
			message: "Target geography does not exist.",
		};
	}
	const [row] = await sql<{ actorId: string }[]>`
    insert into market_entry.market_actors (
      geo_id,
      sector,
      actor_kind,
      name,
      address,
      latitude,
      longitude,
      channel_presence,
      source_name,
      source_url,
      source_license,
      license_verified,
      is_demo,
      verification_status,
      created_by
    )
    values (
      ${input.geoId}::uuid,
      ${input.sector},
      ${input.actorKind},
      ${input.name},
      ${input.address ?? null},
      ${input.latitude ?? null},
      ${input.longitude ?? null},
      ${input.channelPresence},
      ${input.sourceName},
      ${input.sourceUrl},
      ${input.sourceLicense},
      ${input.licenseVerified},
      ${input.isDemo},
      'draft',
      ${input.actor}
    )
    returning actor_id as "actorId"
  `;
	if (!row) {
		throw new Error("Unable to create market actor draft.");
	}
	return {
		ok: true,
		data: { actorId: row.actorId, verificationStatus: "draft" },
	};
}

export async function reviewMarketActor(
	input: ReviewMarketActorInput & { actor: string },
): Promise<
	| { ok: true; data: InternalMarketActor }
	| { ok: false; status: 404 | 409; message: string }
> {
	const sql = databasePool();
	return sql.begin(async (tx) => {
		const [current] = await tx<
			Array<{
				actorId: string;
				verificationStatus: MarketActorVerificationStatus;
				createdBy: string;
				isDemo: boolean;
				licenseVerified: boolean;
			}>
		>`
      select
        actor_id as "actorId",
        verification_status as "verificationStatus",
        created_by as "createdBy",
        is_demo as "isDemo",
        license_verified as "licenseVerified"
      from market_entry.market_actors
      where actor_id = ${input.actorId}::uuid
      for update
    `;
		if (!current) {
			return {
				ok: false as const,
				status: 404 as const,
				message: "Market actor not found.",
			};
		}

		if (input.action === "verify") {
			if (current.verificationStatus !== "draft") {
				return {
					ok: false as const,
					status: 409 as const,
					message: "Only draft market actors can be verified.",
				};
			}
			if (current.createdBy === input.actor) {
				return {
					ok: false as const,
					status: 409 as const,
					message:
						"Four-eyes review requires a reviewer different from the submitting steward.",
				};
			}
			if (current.isDemo) {
				return {
					ok: false as const,
					status: 409 as const,
					message:
						"Demo market actors cannot be verified for public decision support.",
				};
			}
			const effectiveLicenseVerified =
				input.licenseVerified ?? current.licenseVerified;
			if (!effectiveLicenseVerified) {
				return {
					ok: false as const,
					status: 409 as const,
					message:
						"Source license must be verified before publishing a market actor (R4).",
				};
			}
			await tx`
        update market_entry.market_actors
        set
          verification_status = 'verified',
          license_verified = ${effectiveLicenseVerified},
          verified_by = ${input.actor},
          verified_at = now(),
          review_note = ${input.note},
          updated_at = now()
        where actor_id = ${input.actorId}::uuid
      `;
		} else if (input.action === "reject") {
			if (current.verificationStatus !== "draft") {
				return {
					ok: false as const,
					status: 409 as const,
					message: "Only draft market actors can be rejected.",
				};
			}
			await tx`
        update market_entry.market_actors
        set
          verification_status = 'rejected',
          verified_by = ${input.actor},
          verified_at = now(),
          review_note = ${input.note},
          updated_at = now()
        where actor_id = ${input.actorId}::uuid
      `;
		} else {
			if (current.verificationStatus !== "verified") {
				return {
					ok: false as const,
					status: 409 as const,
					message: "Only verified market actors can be retired.",
				};
			}
			await tx`
        update market_entry.market_actors
        set
          verification_status = 'retired',
          verified_by = ${input.actor},
          review_note = ${input.note},
          updated_at = now()
        where actor_id = ${input.actorId}::uuid
      `;
		}

		const [updated] = await tx<InternalRow[]>`
      select
        ma.actor_id as "actorId",
        ma.geo_id as "geoId",
        g.admin_code as "provinceCode",
        g.display_name as "provinceName",
        ma.sector,
        ma.actor_kind as "actorKind",
        ma.name,
        ma.address,
        ma.latitude,
        ma.longitude,
        ma.channel_presence as "channelPresence",
        ma.source_name as "sourceName",
        ma.source_url as "sourceUrl",
        ma.source_license as "sourceLicense",
        ma.license_verified as "licenseVerified",
        ma.is_demo as "isDemo",
        ma.verification_status as "verificationStatus",
        ma.created_by as "createdBy",
        ma.verified_by as "verifiedBy",
        ma.verified_at::text as "verifiedAt",
        ma.review_note as "reviewNote",
        ma.created_at::text as "createdAt",
        ma.updated_at::text as "updatedAt"
      from market_entry.market_actors ma
      join market_entry.geo_units g on g.geo_id = ma.geo_id
      where ma.actor_id = ${input.actorId}::uuid
    `;
		if (!updated) {
			throw new Error("Updated market actor not found.");
		}
		return { ok: true as const, data: updated };
	});
}
