import { z } from "zod";
import {
	getRfiComparison,
	setRfiStatus,
} from "../../../../../../features/rfi/repository";
import {
	canSendRfi,
	requireProjectAccess,
} from "../../../../../../features/projects/access";
import { observeApi } from "../../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../../lib/http";

export const dynamic = "force-dynamic";
const uuidSchema = z.string().uuid();
const statusSchema = z.object({ status: z.enum(["draft", "sent", "closed"]) });
async function getIds(params: Promise<{ projectId: string; rfiId: string }>) {
	const { projectId, rfiId } = await params;
	if (
		!uuidSchema.safeParse(projectId).success ||
		!uuidSchema.safeParse(rfiId).success
	)
		return null;
	return { projectId, rfiId };
}
export async function GET(
	request: Request,
	{ params }: { params: Promise<{ projectId: string; rfiId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			const ids = await getIds(params);
			if (!ids) return error("Invalid project or RFI id.", 400);
			const access = await requireProjectAccess(request, ids.projectId, "view");
			if (!access.ok) return error(access.message, access.status);
			const comparison = await getRfiComparison(ids.projectId, ids.rfiId);
			if (!comparison) return error("RFI not found.", 404);
			return json({ data: comparison });
		},
		true,
	);
}
export async function PATCH(
	request: Request,
	{ params }: { params: Promise<{ projectId: string; rfiId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			const ids = await getIds(params);
			if (!ids) return error("Invalid project or RFI id.", 400);
			const access = await requireProjectAccess(request, ids.projectId, "edit");
			if (!access.ok) return error(access.message, access.status);
			if (!canSendRfi(access.identity))
				return error("Chỉ steward được cập nhật RFI", 403);
			const body = await readBoundedJson(request, 4 * 1024);
			if (!body.ok) return error(body.message, body.status);
			const parsed = statusSchema.safeParse(body.value);
			if (!parsed.success) return error("Invalid RFI status.", 400);
			const updated = await setRfiStatus(
				ids.projectId,
				ids.rfiId,
				parsed.data.status,
			);
			if (!updated) return error("RFI not found.", 404);
			return json({ data: true });
		},
		true,
	);
}
