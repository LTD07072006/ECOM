import { createHash } from "node:crypto";
import { databasePool } from "../../db/pool";
import type { ChecklistItems } from "./checklist";

async function surveyInProject(projectId: string, surveyId: string) {
	const rows = await databasePool()`
		select 1 from market_entry.site_project_surveys where project_id = ${projectId} and survey_id = ${surveyId}`;
	return rows.length > 0;
}

export async function getChecklist(projectId: string, surveyId: string) {
	if (!(await surveyInProject(projectId, surveyId))) return null;
	const [row] = await databasePool()<
		{ items: ChecklistItems; updated_by: string; updated_at: Date }[]
	>`
		select items, updated_by, updated_at from market_entry.site_survey_checklists where survey_id = ${surveyId}`;
	return row
		? {
				items: row.items,
				updatedBy: row.updated_by,
				updatedAt: new Date(row.updated_at).toISOString(),
			}
		: { items: {} as ChecklistItems, updatedBy: null, updatedAt: null };
}

export async function saveChecklist(
	projectId: string,
	surveyId: string,
	actor: string,
	items: ChecklistItems,
) {
	if (!(await surveyInProject(projectId, surveyId))) return false;
	const sql = databasePool();
	await sql`
		insert into market_entry.site_survey_checklists (survey_id, items, updated_by, updated_at)
		values (${surveyId}, ${sql.json(items as never)}, ${actor}, now())
		on conflict (survey_id) do update set items = excluded.items, updated_by = excluded.updated_by, updated_at = now()`;
	return true;
}

export type PhotoMeta = {
	id: string;
	takenAt: string;
	lat: number | null;
	lng: number | null;
	accuracyM: number | null;
	caption: string | null;
	createdBy: string;
};

export async function addPhoto(input: {
	projectId: string;
	surveyId: string;
	photoId: string;
	actor: string;
	takenAt: string;
	lat: number | null;
	lng: number | null;
	accuracyM: number | null;
	caption: string | null;
	mime: "image/jpeg" | "image/webp";
	bytes: Uint8Array;
}): Promise<"created" | "exists" | "not_found"> {
	if (!(await surveyInProject(input.projectId, input.surveyId)))
		return "not_found";
	const rows = await databasePool()`
		insert into market_entry.site_survey_photos
			(photo_id, survey_id, taken_at, latitude, longitude, accuracy_m, caption, mime, bytes, sha256, created_by)
		values (${input.photoId}, ${input.surveyId}, ${input.takenAt}, ${input.lat}, ${input.lng}, ${input.accuracyM},
			${input.caption}, ${input.mime}, ${Buffer.from(input.bytes)}, ${createHash("sha256").update(input.bytes).digest("hex")}, ${input.actor})
		on conflict (photo_id) do nothing returning 1`;
	return rows.length ? "created" : "exists";
}

export async function listPhotos(
	projectId: string,
	surveyId: string,
): Promise<PhotoMeta[] | null> {
	if (!(await surveyInProject(projectId, surveyId))) return null;
	const rows = await databasePool()<
		{
			photo_id: string;
			taken_at: Date;
			latitude: string | null;
			longitude: string | null;
			accuracy_m: string | null;
			caption: string | null;
			created_by: string;
		}[]
	>`
		select photo_id, taken_at, latitude, longitude, accuracy_m, caption, created_by
		from market_entry.site_survey_photos where survey_id = ${surveyId} order by taken_at`;
	return rows.map((r) => ({
		id: r.photo_id,
		takenAt: new Date(r.taken_at).toISOString(),
		lat: r.latitude === null ? null : Number(r.latitude),
		lng: r.longitude === null ? null : Number(r.longitude),
		accuracyM: r.accuracy_m === null ? null : Number(r.accuracy_m),
		caption: r.caption,
		createdBy: r.created_by,
	}));
}

export async function getPhoto(projectId: string, photoId: string) {
	const [row] = await databasePool()<
		{ mime: string; bytes: Buffer; sha256: string }[]
	>`
		select p.mime, p.bytes, p.sha256 from market_entry.site_survey_photos p
		join market_entry.site_project_surveys s on s.survey_id = p.survey_id
		where s.project_id = ${projectId} and p.photo_id = ${photoId}`;
	return row ?? null;
}
