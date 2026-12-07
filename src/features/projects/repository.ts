import type { TransactionSql } from "postgres";
import { databasePool } from "../../db/pool";
import {
	applyProjectDuplicates,
	type ImportCandidate,
	type ImportRowResult,
} from "../candidate-import/parse";
import { PROJECT_CANDIDATE_LIMIT } from "./candidates";
import type {
	Project,
	ProjectCandidate,
	ProjectMember,
	ProjectSector,
	ProjectSnapshot,
	ProjectSurvey,
	ReferencePoint,
} from "./types";

export class ProjectError extends Error {
	constructor(
		readonly status: number,
		readonly code: string,
	) {
		super(code);
		this.name = "ProjectError";
	}
}

type DateValue = Date | string;
type ProjectRow = {
	project_id: string;
	name: string;
	sector: ProjectSector;
	criteria: Record<string, unknown>;
	owner_actor: string;
	created_at: DateValue;
	updated_at: DateValue;
	role: Project["role"];
};
type CandidateRow = {
	candidate_id: string;
	project_id: string;
	name: string;
	address: string | null;
	latitude: number | string;
	longitude: number | string;
	source: ProjectCandidate["source"];
	parcel_id: string | null;
	note: string | null;
	created_at: DateValue;
};
type ReferencePointRow = {
	point_id: string;
	project_id: string;
	kind: ReferencePoint["kind"];
	name: string;
	latitude: number | string;
	longitude: number | string;
};
type MemberRow = {
	actor: string;
	role: ProjectMember["role"];
	invited_by: string;
	created_at: DateValue;
};
type SnapshotRow = {
	snapshot_id: string;
	label: string;
	payload?: unknown;
	created_by: string;
	created_at: DateValue;
};
type SurveyRow = {
	survey_id: string;
	candidate_id: string | null;
	candidate_name?: string | null;
	scheduled_for: DateValue;
	note: string | null;
	status: ProjectSurvey["status"];
	created_by: string;
};

function iso(value: DateValue): string {
	return value instanceof Date
		? value.toISOString()
		: new Date(value).toISOString();
}

export function rowToCandidate(row: CandidateRow): ProjectCandidate {
	return {
		id: row.candidate_id,
		projectId: row.project_id,
		name: row.name,
		address: row.address,
		lat: Number(row.latitude),
		lng: Number(row.longitude),
		source: row.source,
		parcelId: row.parcel_id,
		note: row.note,
		createdAt: iso(row.created_at),
	};
}

export function rowToProject(row: ProjectRow): Project {
	return {
		id: row.project_id,
		name: row.name,
		sector: row.sector,
		criteria: row.criteria,
		ownerActor: row.owner_actor,
		createdAt: iso(row.created_at),
		updatedAt: iso(row.updated_at),
		role: row.role,
	};
}

function rowToReferencePoint(row: ReferencePointRow): ReferencePoint {
	return {
		id: row.point_id,
		projectId: row.project_id,
		kind: row.kind,
		name: row.name,
		lat: Number(row.latitude),
		lng: Number(row.longitude),
	};
}

function rowToMember(row: MemberRow): ProjectMember {
	return {
		actor: row.actor,
		role: row.role,
		invitedBy: row.invited_by,
		createdAt: iso(row.created_at),
	};
}

function rowToSnapshot(row: SnapshotRow): ProjectSnapshot {
	return {
		id: row.snapshot_id,
		label: row.label,
		createdBy: row.created_by,
		createdAt: iso(row.created_at),
	};
}

function rowToSurvey(row: SurveyRow): ProjectSurvey {
	return {
		id: row.survey_id,
		candidateId: row.candidate_id,
		candidateName: row.candidate_name ?? null,
		scheduledFor: iso(row.scheduled_for),
		note: row.note,
		status: row.status,
		createdBy: row.created_by,
	};
}

export async function createProject(
	actor: string,
	input: {
		name: string;
		sector: ProjectSector;
		criteria: Record<string, unknown>;
	},
): Promise<Project> {
	return databasePool().begin(async (sql) => {
		const projects = await sql<ProjectRow[]>`
			insert into market_entry.site_projects (name, sector, criteria, owner_actor)
			values (${input.name}, ${input.sector}, ${sql.json(input.criteria)}, ${actor})
			returning project_id, name, sector, criteria, owner_actor, created_at, updated_at, 'owner'::text as role
		`;
		const project = projects[0];
		if (!project) throw new Error("project_create_failed");
		await sql`
			insert into market_entry.site_project_members (project_id, actor, role, invited_by)
			values (${project.project_id}, ${actor}, 'owner', ${actor})
		`;
		return rowToProject(project);
	});
}

export async function listProjects(actor: string): Promise<Project[]> {
	const rows = await databasePool()<ProjectRow[]>`
		select p.project_id, p.name, p.sector, p.criteria, p.owner_actor, p.created_at, p.updated_at, m.role
		from market_entry.site_projects p
		join market_entry.site_project_members m on m.project_id = p.project_id and m.actor = ${actor}
		order by p.updated_at desc, p.project_id
	`;
	return rows.map(rowToProject);
}

export async function getProject(
	projectId: string,
	actor: string,
): Promise<Project | null> {
	const rows = await databasePool()<ProjectRow[]>`
		select p.project_id, p.name, p.sector, p.criteria, p.owner_actor, p.created_at, p.updated_at, m.role
		from market_entry.site_projects p
		join market_entry.site_project_members m on m.project_id = p.project_id and m.actor = ${actor}
		where p.project_id = ${projectId}
		limit 1
	`;
	return rows[0] ? rowToProject(rows[0]) : null;
}

export async function updateProject(
	projectId: string,
	patch: {
		name?: string;
		sector?: ProjectSector;
		criteria?: Record<string, unknown>;
	},
): Promise<boolean> {
	return databasePool().begin(async (sql) => {
		const result = await sql`
			update market_entry.site_projects
			set name = coalesce(${patch.name ?? null}, name), sector = coalesce(${patch.sector ?? null}, sector),
				criteria = coalesce(${patch.criteria === undefined ? null : sql.json(patch.criteria)}, criteria), updated_at = now()
			where project_id = ${projectId}
		`;
		return result.count > 0;
	});
}

export async function deleteProject(projectId: string): Promise<boolean> {
	const result = await databasePool()`
		delete from market_entry.site_projects where project_id = ${projectId}
	`;
	return result.count > 0;
}

export async function listMembers(projectId: string): Promise<ProjectMember[]> {
	const rows = await databasePool()<MemberRow[]>`
		select actor, role, invited_by, created_at from market_entry.site_project_members
		where project_id = ${projectId}
		order by case role when 'owner' then 0 when 'editor' then 1 else 2 end, actor
	`;
	return rows.map(rowToMember);
}

export async function upsertMember(
	projectId: string,
	invitedBy: string,
	actor: string,
	role: "editor" | "viewer",
): Promise<void> {
	await databasePool()`
		insert into market_entry.site_project_members (project_id, actor, role, invited_by)
		values (${projectId}, ${actor}, ${role}, ${invitedBy})
		on conflict (project_id, actor) do update set role = excluded.role, invited_by = excluded.invited_by
		where market_entry.site_project_members.role <> 'owner'
	`;
}

export async function removeMember(
	projectId: string,
	actor: string,
): Promise<boolean> {
	return databasePool().begin(async (tx) => {
		const result = await tx`
			delete from market_entry.site_project_members
			where project_id = ${projectId} and actor = ${actor} and role <> 'owner'
		`;
		if (result.count > 0 && actor.startsWith("ext-")) {
			await tx`delete from market_entry.project_email_preferences
				where project_id = ${projectId} and 'ext-' || user_id::text = ${actor}`;
		}
		return result.count > 0;
	});
}

export async function addCandidates(
	projectId: string,
	actor: string,
	rows: {
		name: string;
		address: string | null;
		lat: number;
		lng: number;
		source: "manual" | "csv" | "parcel";
		parcelId?: string | null;
		note?: string | null;
	}[],
): Promise<ProjectCandidate[]> {
	if (rows.length === 0) return [];
	return databasePool().begin((sql) =>
		insertCandidatesUnderLock(sql, projectId, actor, rows),
	);
}

/**
 * Lock the project, admit the importable rows under that lock and insert them.
 * `rows` must already carry file-duplicate classification; project duplicates and
 * capacity are re-checked here so concurrent commits cannot both be admitted.
 */
export async function commitCandidateImport(
	projectId: string,
	actor: string,
	rows: readonly ImportRowResult[],
): Promise<{ rows: ImportRowResult[]; inserted: number }> {
	return databasePool().begin(async (sql) => {
		await sql`
			select project_id
			from market_entry.site_projects
			where project_id = ${projectId}
			for update
		`;
		const candidates = await sql<CandidateRow[]>`
			select candidate_id, project_id, name, address, latitude, longitude, source, parcel_id, note, created_at
			from market_entry.site_project_candidates where project_id = ${projectId}
			order by created_at, candidate_id
		`;
		const existing: ImportCandidate[] = candidates.map((candidate) => ({
			name: candidate.name,
			lat: Number(candidate.latitude),
			lng: Number(candidate.longitude),
		}));
		const reclassified = applyProjectDuplicates(rows, existing);
		const admitted = reclassified.filter(
			(row): row is Extract<ImportRowResult, { ok: true }> =>
				row.ok && row.duplicateOf === null,
		);
		const inserted = await insertCandidatesUnderLock(
			sql,
			projectId,
			actor,
			admitted.map((row) => ({
				name: row.name,
				address: row.address,
				lat: row.lat,
				lng: row.lng,
				source: "csv" as const,
			})),
		);
		return { rows: reclassified, inserted: inserted.length };
	});
}

async function insertCandidatesUnderLock(
	sql: TransactionSql,
	projectId: string,
	actor: string,
	rows: {
		name: string;
		address: string | null;
		lat: number;
		lng: number;
		source: "manual" | "csv" | "parcel";
		parcelId?: string | null;
		note?: string | null;
	}[],
): Promise<ProjectCandidate[]> {
	await sql`
		select project_id
		from market_entry.site_projects
		where project_id = ${projectId}
		for update
	`;
	const [count] = await sql<{ count: number }[]>`
		select count(*)::int as count
		from market_entry.site_project_candidates
		where project_id = ${projectId}
	`;
	if (Number(count?.count ?? 0) + rows.length > PROJECT_CANDIDATE_LIMIT)
		throw new Error("project_candidate_limit");

	const inserted: ProjectCandidate[] = [];
	for (const row of rows) {
		const result = await sql<CandidateRow[]>`
			insert into market_entry.site_project_candidates (project_id, name, address, latitude, longitude, source, parcel_id, note, created_by)
			values (${projectId}, ${row.name}, ${row.address}, ${row.lat}, ${row.lng}, ${row.source}, ${row.parcelId ?? null}, ${row.note ?? null}, ${actor})
			on conflict (project_id, parcel_id) where parcel_id is not null do nothing
			returning candidate_id, project_id, name, address, latitude, longitude, source, parcel_id, note, created_at
		`;
		if (result[0]) inserted.push(rowToCandidate(result[0]));
	}
	return inserted;
}

export async function listCandidates(
	projectId: string,
): Promise<ProjectCandidate[]> {
	const rows = await databasePool()<CandidateRow[]>`
		select candidate_id, project_id, name, address, latitude, longitude, source, parcel_id, note, created_at
		from market_entry.site_project_candidates where project_id = ${projectId}
		order by created_at, candidate_id
	`;
	return rows.map(rowToCandidate);
}

export async function getCandidate(
	projectId: string,
	candidateId: string,
): Promise<ProjectCandidate | null> {
	const rows = await databasePool()<CandidateRow[]>`
		select candidate_id, project_id, name, address, latitude, longitude, source, parcel_id, note, created_at
		from market_entry.site_project_candidates where project_id = ${projectId} and candidate_id = ${candidateId} limit 1
	`;
	return rows[0] ? rowToCandidate(rows[0]) : null;
}

export async function deleteCandidate(
	projectId: string,
	candidateId: string,
): Promise<boolean> {
	const result = await databasePool()`
		delete from market_entry.site_project_candidates where project_id = ${projectId} and candidate_id = ${candidateId}
	`;
	return result.count > 0;
}

export async function addReferencePoint(
	projectId: string,
	actor: string,
	input: {
		kind: ReferencePoint["kind"];
		name: string;
		lat: number;
		lng: number;
	},
): Promise<ReferencePoint> {
	const rows = await databasePool()<ReferencePointRow[]>`
		insert into market_entry.site_project_reference_points (project_id, kind, name, latitude, longitude, created_by)
		values (${projectId}, ${input.kind}, ${input.name}, ${input.lat}, ${input.lng}, ${actor})
		returning point_id, project_id, kind, name, latitude, longitude
	`;
	const point = rows[0];
	if (!point) throw new Error("reference_point_create_failed");
	return rowToReferencePoint(point);
}

export async function listReferencePoints(
	projectId: string,
): Promise<ReferencePoint[]> {
	const rows = await databasePool()<ReferencePointRow[]>`
		select point_id, project_id, kind, name, latitude, longitude
		from market_entry.site_project_reference_points where project_id = ${projectId}
		order by created_at, point_id
	`;
	return rows.map(rowToReferencePoint);
}

export async function deleteReferencePoint(
	projectId: string,
	pointId: string,
): Promise<boolean> {
	const result = await databasePool()`
		delete from market_entry.site_project_reference_points where project_id = ${projectId} and point_id = ${pointId}
	`;
	return result.count > 0;
}

export async function createSnapshot(
	projectId: string,
	actor: string,
	label: string,
): Promise<ProjectSnapshot> {
	return databasePool().begin(
		"isolation level repeatable read",
		async (sql) => {
			const projects = await sql<
				Pick<ProjectRow, "name" | "sector" | "criteria">[]
			>`
			select name, sector, criteria from market_entry.site_projects where project_id = ${projectId} limit 1
		`;
			const project = projects[0];
			if (!project) throw new Error("project_not_found");
			const candidates = await sql<CandidateRow[]>`
			select candidate_id, project_id, name, address, latitude, longitude, source, parcel_id, note, created_at
			from market_entry.site_project_candidates where project_id = ${projectId} order by created_at, candidate_id
		`;
			const referencePoints = await sql<ReferencePointRow[]>`
			select point_id, project_id, kind, name, latitude, longitude
			from market_entry.site_project_reference_points where project_id = ${projectId} order by created_at, point_id
		`;
			const payload = {
				project: {
					name: project.name,
					sector: project.sector,
					criteria: project.criteria,
				},
				candidates: candidates.map(rowToCandidate),
				referencePoints: referencePoints.map(rowToReferencePoint),
				takenAt: new Date().toISOString(),
			};
			const snapshots = await sql<SnapshotRow[]>`
			insert into market_entry.site_project_snapshots (project_id, label, payload, created_by)
			values (${projectId}, ${label}, ${sql.json(payload)}, ${actor})
			returning snapshot_id, label, created_by, created_at
		`;
			const snapshot = snapshots[0];
			if (!snapshot) throw new Error("snapshot_create_failed");
			return rowToSnapshot(snapshot);
		},
	);
}

export async function listSnapshots(
	projectId: string,
): Promise<ProjectSnapshot[]> {
	const rows = await databasePool()<SnapshotRow[]>`
		select snapshot_id, label, created_by, created_at from market_entry.site_project_snapshots
		where project_id = ${projectId} order by created_at desc, snapshot_id desc
	`;
	return rows.map(rowToSnapshot);
}

export async function getSnapshot(
	projectId: string,
	snapshotId: string,
): Promise<(ProjectSnapshot & { payload: unknown }) | null> {
	const rows = await databasePool()<SnapshotRow[]>`
		select snapshot_id, label, payload, created_by, created_at from market_entry.site_project_snapshots
		where project_id = ${projectId} and snapshot_id = ${snapshotId} limit 1
	`;
	const snapshot = rows[0];
	return snapshot
		? { ...rowToSnapshot(snapshot), payload: snapshot.payload }
		: null;
}

export async function createSurvey(
	projectId: string,
	actor: string,
	input: {
		candidateId: string | null;
		scheduledFor: string;
		note: string | null;
	},
): Promise<ProjectSurvey> {
	return databasePool().begin(async (sql) => {
		let candidateName: string | null = null;
		if (input.candidateId !== null) {
			const [candidate] = await sql<{ name: string }[]>`
				select name from market_entry.site_project_candidates
				where project_id = ${projectId} and candidate_id = ${input.candidateId}
			`;
			if (!candidate) throw new Error("candidate_not_in_project");
			candidateName = candidate.name;
		}
		const rows = await sql<SurveyRow[]>`
			insert into market_entry.site_project_surveys (project_id, candidate_id, scheduled_for, note, created_by)
			values (${projectId}, ${input.candidateId}, ${input.scheduledFor}, ${input.note}, ${actor})
			returning survey_id, candidate_id, scheduled_for, note, status, created_by
		`;
		const survey = rows[0];
		if (!survey) throw new Error("survey_create_failed");
		return rowToSurvey({ ...survey, candidate_name: candidateName });
	});
}

export async function listSurveys(projectId: string): Promise<ProjectSurvey[]> {
	const rows = await databasePool()<SurveyRow[]>`
		select s.survey_id, c.candidate_id, c.name as candidate_name, s.scheduled_for, s.note, s.status, s.created_by
		from market_entry.site_project_surveys s
		left join market_entry.site_project_candidates c on c.candidate_id = s.candidate_id and c.project_id = s.project_id
		where s.project_id = ${projectId}
		order by s.scheduled_for, s.survey_id
	`;
	return rows.map(rowToSurvey);
}

export async function updateSurveyStatus(
	projectId: string,
	surveyId: string,
	status: ProjectSurvey["status"],
): Promise<boolean> {
	const result = await databasePool()`
		update market_entry.site_project_surveys set status = ${status}
		where project_id = ${projectId} and survey_id = ${surveyId}
	`;
	return result.count > 0;
}
