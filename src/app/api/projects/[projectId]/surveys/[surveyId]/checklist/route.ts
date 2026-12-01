import { z } from "zod";
import { checklistSchema } from "../../../../../../../features/field/checklist";
import {
	getChecklist,
	saveChecklist,
} from "../../../../../../../features/field/repository";
import { requireProjectAccess } from "../../../../../../../features/projects/access";
import { observeApi } from "../../../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../../../lib/http";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ projectId: string; surveyId: string }> };
const ids = z.object({
	projectId: z.string().uuid(),
	surveyId: z.string().uuid(),
});

export async function GET(request: Request, { params }: Params) {
	return observeApi(
		"internal",
		request,
		async () => {
			const p = ids.safeParse(await params);
			if (!p.success) return error("Invalid id.", 400);
			const access = await requireProjectAccess(
				request,
				p.data.projectId,
				"view",
			);
			if (!access.ok) return error(access.message, access.status);
			const checklist = await getChecklist(p.data.projectId, p.data.surveyId);
			if (!checklist) return error("Survey not found.", 404);
			return json({ data: checklist });
		},
		true,
	);
}

export async function PUT(request: Request, { params }: Params) {
	return observeApi(
		"internal",
		request,
		async () => {
			const p = ids.safeParse(await params);
			if (!p.success) return error("Invalid id.", 400);
			const access = await requireProjectAccess(
				request,
				p.data.projectId,
				"edit",
			);
			if (!access.ok) return error(access.message, access.status);
			const body = await readBoundedJson(request, 32 * 1024);
			if (!body.ok) return error(body.message, body.status);
			const items = checklistSchema.safeParse(
				(body.value as { items?: unknown })?.items,
			);
			if (!items.success) return error("Invalid checklist.", 400);
			if (
				!(await saveChecklist(
					p.data.projectId,
					p.data.surveyId,
					access.identity.actor,
					items.data,
				))
			)
				return error("Survey not found.", 404);
			return json({ data: { saved: true } });
		},
		true,
	);
}
