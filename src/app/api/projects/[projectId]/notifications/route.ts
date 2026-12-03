import { z } from "zod";
import { requireProjectAccess } from "../../../../../features/projects/access";
import {
	projectEmailDeliveryConfigured,
	projectEmailEnabled,
	setProjectEmail,
} from "../../../../../features/monitoring/email";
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
			const email =
				access.identity.kind === "external"
					? {
							enabled: await projectEmailEnabled(
								projectId,
								access.identity.userId,
							),
							configured: projectEmailDeliveryConfigured(),
						}
					: null;
			return json({ data, meta: { unread, email } });
		},
		true,
	);
}

export async function PUT(
	request: Request,
	{ params }: { params: Promise<{ projectId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			const projectId = await validProjectId(params);
			if (!projectId || !boundedQuery(request))
				return error("Invalid project request.", 400);
			const site = request.headers.get("sec-fetch-site");
			if (site && site !== "same-origin" && site !== "none")
				return error("Forbidden request.", 403);
			const access = await requireProjectAccess(request, projectId, "view");
			if (!access.ok) return error(access.message, access.status);
			if (access.identity.kind !== "external")
				return error("A signed-in portal user is required.", 403);
			const body = await readBoundedJson(request, 128);
			if (!body.ok) return error(body.message, body.status);
			const parsed = z
				.strictObject({ enabled: z.boolean() })
				.safeParse(body.value);
			if (!parsed.success) return error("Invalid email preference.", 400);
			const enabled = await setProjectEmail(
				projectId,
				access.identity.userId,
				parsed.data.enabled,
			);
			return json({
				data: { enabled, configured: projectEmailDeliveryConfigured() },
			});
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
