import { z } from "zod";
import { requireProjectAccess } from "../../../../../features/projects/access";
import {
	listNotifications,
	markNotificationsRead,
	runProjectMonitors,
} from "../../../../../features/monitoring/repository";
import { observeApi, boundedQuery } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();
const idsSchema = z.object({
	ids: z.array(uuidSchema).min(1).max(200),
});

async function validProjectId(params: Promise<{ projectId: string }>) {
	const value = (await params).projectId;
	const parsed = uuidSchema.safeParse(value);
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
			const projectId = await validProjectId(params);
			if (!projectId) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, projectId, "view");
			if (!access.ok) return error(access.message, access.status);
			const query = boundedQuery(request, "unread");
			if (!query) return error("Invalid notification query.", 400);
			const unreadValue = query.get("unread");
			if (unreadValue !== null && unreadValue !== "1") {
				return error("Invalid unread query.", 400);
			}
			const data = await listNotifications(projectId, unreadValue === "1");
			const unread =
				unreadValue === "1"
					? data.length
					: data.filter((notification) => !notification.readAt).length;
			return json({ data, meta: { unread } });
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
			const projectId = await validProjectId(params);
			if (!projectId) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, projectId, "edit");
			if (!access.ok) return error(access.message, access.status);
			const result = await runProjectMonitors(projectId);
			return json({ data: { created: result.created } });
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
			const projectId = await validProjectId(params);
			if (!projectId) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, projectId, "view");
			if (!access.ok) return error(access.message, access.status);
			const body = await readBoundedJson(request, 32 * 1024);
			if (!body.ok) return error(body.message, body.status);
			const parsed = idsSchema.safeParse(body.value);
			if (!parsed.success) return error("Invalid notification payload.", 400);
			const updated = await markNotificationsRead(projectId, parsed.data.ids);
			return json({ data: { updated } });
		},
		true,
	);
}
