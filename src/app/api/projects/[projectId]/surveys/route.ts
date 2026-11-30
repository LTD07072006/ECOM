import { z } from "zod";
import { requireProjectAccess } from "../../../../../features/projects/access";
import {
	createSurvey,
	listSurveys,
	updateSurveyStatus,
} from "../../../../../features/projects/repository";
import { observeApi } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";
const uuidSchema = z.string().uuid();
const createSchema = z.object({
	candidateId: uuidSchema.nullable(),
	scheduledFor: z.iso.datetime({ offset: true }),
	note: z.string().trim().max(2000).optional(),
});
const patchSchema = z.object({
	surveyId: uuidSchema,
	status: z.enum(["planned", "done", "cancelled"]),
});

async function projectId(params: Promise<{ projectId: string }>) {
	const parsed = uuidSchema.safeParse((await params).projectId);
	return parsed.success ? parsed.data : null;
}

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ projectId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			const id = await projectId(params);
			if (!id) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, id, "view");
			if (!access.ok) return error(access.message, access.status);
			const surveys = await listSurveys(id);
			return json({ data: surveys, meta: { count: surveys.length } });
		},
		true,
	);
}

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ projectId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			const id = await projectId(params);
			if (!id) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, id, "edit");
			if (!access.ok) return error(access.message, access.status);
			const body = await readBoundedJson(request, 32 * 1024);
			if (!body.ok) return error(body.message, body.status);
			const parsed = createSchema.safeParse(body.value);
			if (!parsed.success) return error("Invalid survey payload.", 400);
			try {
				const survey = await createSurvey(id, access.identity.actor, {
					...parsed.data,
					note: parsed.data.note ?? null,
				});
				return json({ data: survey }, { status: 201 });
			} catch (cause) {
				if (
					cause instanceof Error &&
					cause.message === "candidate_not_in_project"
				) {
					return error("Candidate does not belong to this project.", 400);
				}
				throw cause;
			}
		},
		true,
	);
}

export async function PATCH(
	request: Request,
	{ params }: { params: Promise<{ projectId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			const id = await projectId(params);
			if (!id) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, id, "edit");
			if (!access.ok) return error(access.message, access.status);
			const body = await readBoundedJson(request, 32 * 1024);
			if (!body.ok) return error(body.message, body.status);
			const parsed = patchSchema.safeParse(body.value);
			if (!parsed.success) return error("Invalid survey status payload.", 400);
			const updated = await updateSurveyStatus(
				id,
				parsed.data.surveyId,
				parsed.data.status,
			);
			if (!updated) return error("Survey not found.", 404);
			return json({ data: true });
		},
		true,
	);
}
