import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { databasePool } from "../../db/pool";
import { loadPublishedGeography } from "../geography/database-repository";
import { inventoryListing, projectInventoryLimit } from "../inventory/catalog";
import {
	PROJECT_CANDIDATE_LIMIT,
	type ProjectCandidate,
	candidateIndex,
	isDuplicateCandidate,
} from "./candidates";
import type {
	ProjectAccess,
	ProjectChange,
	ProjectDetails,
	ProjectRole,
	ProjectSummary,
} from "./contract";

export class ProjectError extends Error {
	constructor(
		readonly status: number,
		readonly code: string,
	) {
		super(code);
	}
}

type SummaryRow = Omit<ProjectSummary, "updatedAt"> & { updatedAt: Date };
type AccessRow = Omit<ProjectAccess, "expiresAt"> & { expiresAt: Date | null };

function accessInfo(row: AccessRow): ProjectAccess {
	return {
		id: row.id,
		label: row.label,
		role: row.role,
		expiresAt: row.expiresAt?.toISOString() ?? null,
	};
}

function summary(row: SummaryRow): ProjectSummary {
	return {
		id: row.id,
		name: row.name,
		sector: row.sector,
		role: row.role,
		revision: row.revision,
		updatedAt: row.updatedAt.toISOString(),
	};
}

export async function listProjects(browserHash: string) {
	const rows = await databasePool()<SummaryRow[]>`
		select p.project_id as id, p.name, p.sector, a.role, p.revision, p.updated_at as "updatedAt"
		from market_entry.investment_project_access a
		join market_entry.investment_projects p using (project_id)
		where a.browser_hash = ${browserHash} and a.revoked_at is null
		order by p.updated_at desc, p.project_id
	`;
	return rows.map(summary);
}

export function createProject(
	input: Pick<ProjectDetails, "name" | "sector" | "criteria">,
	browserHash: string,
) {
	return databasePool().begin(async (tx) => {
		const [row] = await tx<SummaryRow[]>`
			insert into market_entry.investment_projects (name, sector, criteria)
			values (${input.name}, ${input.sector}, ${input.criteria})
			returning project_id as id, name, sector, 'owner' as role, revision, updated_at as "updatedAt"
		`;
		await tx`
			insert into market_entry.investment_project_access (project_id, label, role, browser_hash)
			values (${row.id}, 'Owner', 'owner', ${browserHash})
		`;
		return summary(row);
	});
}

type DetailsRow = SummaryRow & {
	criteria: string;
	shortlistIds: string[];
	candidates: ProjectCandidate[];
	inventoryIds: string[];
	snapshotId: string | null;
	snapshotSector: ProjectDetails["sector"] | null;
	snapshotCreatedAt: Date | null;
	visitDate: string | null;
	visitRoute: ProjectDetails["visitRoute"];
};

async function shortlistPlaces(tx: TransactionSql, ids: string[]) {
	if (!ids.length) return [];
	const release = await loadPublishedGeography(tx);
	return tx<ProjectDetails["shortlist"]>`
		select saved.id, g.display_name as name
		from unnest(${ids}::uuid[]) with ordinality as saved(id, position)
		left join market_entry.geo_units g on g.geo_id = saved.id
			and g.geography_version_id = ${release?.geography_version_id ?? null}
			and g.valid_from <= current_date and (g.valid_to is null or g.valid_to >= current_date)
		order by saved.position
	`;
}

export function getProject(id: string, browserHash: string) {
	return databasePool().begin(
		"isolation level repeatable read read only",
		async (tx): Promise<ProjectDetails | null> => {
			const [row] = await tx<DetailsRow[]>`
			select p.project_id as id, p.name, p.sector, a.role, p.revision, p.updated_at as "updatedAt",
				p.criteria, p.shortlist_ids as "shortlistIds", p.candidate_sites as candidates,
				p.inventory_ids as "inventoryIds", s.snapshot_id as "snapshotId",
				s.sector as "snapshotSector", s.created_at as "snapshotCreatedAt",
				p.visit_date::text as "visitDate", p.visit_route as "visitRoute"
			from market_entry.investment_project_access a
			join market_entry.investment_projects p using (project_id)
			left join market_entry.decision_scenario_snapshots s using (snapshot_id)
			where a.project_id = ${id} and a.browser_hash = ${browserHash} and a.revoked_at is null
		`;
			if (!row) return null;
			const shortlist = await shortlistPlaces(tx, row.shortlistIds);
			const access =
				row.role === "owner"
					? await tx<AccessRow[]>`
			select access_id as id, label, role, expires_at as "expiresAt"
			from market_entry.investment_project_access
			where project_id = ${id} and role <> 'owner' and revoked_at is null
				and (expires_at is null or expires_at > statement_timestamp())
			order by created_at, access_id
		`
					: [];
			const snapshot =
				row.snapshotId && row.snapshotSector && row.snapshotCreatedAt
					? {
							id: row.snapshotId,
							sector: row.snapshotSector,
							createdAt: row.snapshotCreatedAt.toISOString(),
						}
					: null;
			return {
				...summary(row),
				criteria: row.criteria,
				shortlist,
				candidates: row.candidates,
				inventoryIds: row.inventoryIds,
				snapshot,
				visitDate: row.visitDate,
				visitRoute: row.visitRoute,
				access: access.map(accessInfo),
			};
		},
	);
}

async function lockProject(tx: TransactionSql, id: string) {
	const [project] = await tx<{ revision: number }[]>`
		select revision from market_entry.investment_projects where project_id = ${id} for update
	`;
	return project;
}

async function activeMember(
	tx: TransactionSql,
	id: string,
	browserHash: string,
) {
	const [member] = await tx<{ id: string; role: ProjectRole }[]>`
		select access_id as id, role from market_entry.investment_project_access
		where project_id = ${id} and browser_hash = ${browserHash} and revoked_at is null
	`;
	return member;
}

async function authorizeWrite(
	tx: TransactionSql,
	id: string,
	browserHash: string,
	ownerOnly = false,
) {
	if (!(await activeMember(tx, id, browserHash)))
		throw new ProjectError(404, "not_found");
	const project = await lockProject(tx, id);
	// Recheck after taking the common write lock because access may have been revoked while waiting.
	const member = await activeMember(tx, id, browserHash);
	if (!project || !member) throw new ProjectError(404, "not_found");
	if (member.role === "viewer" || (ownerOnly && member.role !== "owner")) {
		throw new ProjectError(403, "forbidden");
	}
	return project;
}

async function projectColumns(
	tx: TransactionSql,
	id: string,
	change: ProjectChange,
) {
	switch (change.kind) {
		case "details":
			return {
				set: tx`name = ${change.name}, sector = ${change.sector}, criteria = ${change.criteria}`,
			};
		case "shortlist": {
			const existing = await shortlistPlaces(tx, change.ids);
			if (existing.some((place) => place.name === null))
				throw new ProjectError(422, "invalid_places");
			return { set: tx`shortlist_ids = ${tx.json(change.ids)}` };
		}
		case "snapshot": {
			if (change.snapshotId) {
				const [existing] =
					await tx`select 1 from market_entry.decision_scenario_snapshots where snapshot_id = ${change.snapshotId}`;
				if (!existing) throw new ProjectError(422, "invalid_snapshot");
			}
			return { set: tx`snapshot_id = ${change.snapshotId}` };
		}
		case "visit":
			return {
				set: tx`visit_route = ${change.route === null ? null : tx.json(change.route)}`,
			};
		case "date":
			return { set: tx`visit_date = ${change.date}` };
		case "inventory": {
			const [{ inventory_ids: saved }] = await tx<
				{ inventory_ids: string[] }[]
			>`
				select inventory_ids from market_entry.investment_projects where project_id = ${id}
			`;
			const alreadySaved = saved.includes(change.listingId);
			if (change.action === "add" && !inventoryListing(change.listingId))
				throw new ProjectError(422, "invalid_inventory");
			if (
				change.action === "add" &&
				!alreadySaved &&
				saved.length >= projectInventoryLimit
			)
				throw new ProjectError(422, "inventory_limit");
			const next =
				change.action === "add"
					? alreadySaved
						? saved
						: [...saved, change.listingId]
					: saved.filter((listingId) => listingId !== change.listingId);
			return {
				set: tx`inventory_ids = ${tx.json(next)}`,
				unchanged: next.length === saved.length,
			};
		}
		case "candidates": {
			const [row] = await tx<{ candidate_sites: ProjectCandidate[] }[]>`
				select candidate_sites from market_entry.investment_projects where project_id = ${id}
			`;
			const index = candidateIndex(row.candidate_sites);
			const accepted = change.sites.filter(
				(site) => !isDuplicateCandidate(index, site),
			);
			if (
				row.candidate_sites.length + accepted.length >
				PROJECT_CANDIDATE_LIMIT
			)
				throw new ProjectError(422, "candidate_limit");
			const candidates = [
				...row.candidate_sites,
				...accepted.map((site) => ({ ...site, id: randomUUID() })),
			];
			return {
				set: tx`candidate_sites = ${tx.json(candidates)}`,
				importResult: {
					added: accepted.length,
					skipped: change.sites.length - accepted.length,
				},
			};
		}
	}
}

export function updateProject(
	id: string,
	browserHash: string,
	revision: number,
	change: ProjectChange,
) {
	return databasePool().begin(async (tx) => {
		const current = await authorizeWrite(tx, id, browserHash);
		if (current.revision !== revision) throw new ProjectError(409, "stale");
		const columns = await projectColumns(tx, id, change);
		if (columns.unchanged) return { revision: current.revision };
		if (columns.importResult?.added === 0)
			return { revision: current.revision, importResult: columns.importResult };
		const [updated] = await tx<{ revision: number }[]>`
			update market_entry.investment_projects
			set ${columns.set}, updated_at = clock_timestamp(), revision = revision + 1
			where project_id = ${id}
			returning revision
		`;
		return {
			...updated,
			...(columns.importResult && { importResult: columns.importResult }),
		};
	});
}

export function inviteToProject(
	id: string,
	browserHash: string,
	input: Pick<ProjectAccess, "label" | "role">,
	inviteHash: string,
) {
	return databasePool().begin(async (tx) => {
		await authorizeWrite(tx, id, browserHash, true);
		const [total] = await tx<{ count: number }[]>`
			select count(*)::int from market_entry.investment_project_access
			where project_id = ${id} and role <> 'owner' and revoked_at is null
				and (expires_at is null or expires_at > statement_timestamp())
		`;
		if (total.count >= 30) throw new ProjectError(409, "access_limit");
		const [row] = await tx<AccessRow[]>`
			insert into market_entry.investment_project_access (project_id, label, role, invite_hash, expires_at)
			values (${id}, ${input.label}, ${input.role}, ${inviteHash}, clock_timestamp() + interval '7 days')
			returning access_id as id, label, role, expires_at as "expiresAt"
		`;
		return accessInfo(row);
	});
}

export function revokeProjectAccess(
	id: string,
	browserHash: string,
	accessId: string,
) {
	return databasePool().begin(async (tx) => {
		await authorizeWrite(tx, id, browserHash, true);
		const [row] = await tx`
			update market_entry.investment_project_access set revoked_at = clock_timestamp()
			where project_id = ${id} and access_id = ${accessId} and role <> 'owner' and revoked_at is null
			returning access_id
		`;
		if (!row) throw new ProjectError(404, "not_found");
	});
}

export function joinProject(inviteHash: string, browserHash: string) {
	return databasePool().begin(async (tx) => {
		const [target] = await tx<{ id: string }[]>`
			select project_id as id from market_entry.investment_project_access
			where invite_hash = ${inviteHash} and revoked_at is null and expires_at > clock_timestamp()
		`;
		if (!target) throw new ProjectError(404, "invalid_invite");
		const id = target.id;
		await lockProject(tx, id);
		const [invite] = await tx<{ id: string; role: ProjectAccess["role"] }[]>`
			select access_id as id, role from market_entry.investment_project_access
			where invite_hash = ${inviteHash} and revoked_at is null and expires_at > clock_timestamp()
		`;
		if (!invite) throw new ProjectError(404, "invalid_invite");
		const current = await activeMember(tx, id, browserHash);
		if (current && (current.role !== "viewer" || invite.role === "viewer"))
			throw new ProjectError(409, "already_member");
		if (current) {
			await tx`update market_entry.investment_project_access set revoked_at = clock_timestamp() where access_id = ${current.id}`;
		}
		await tx`
			update market_entry.investment_project_access
			set invite_hash = null, expires_at = null, browser_hash = ${browserHash}
			where access_id = ${invite.id}
		`;
		return id;
	});
}
