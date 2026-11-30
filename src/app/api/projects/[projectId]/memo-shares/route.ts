import { z } from "zod";
import { buildMemoPayload } from "../../../../../features/memo/build";
import {
	createMemoShare,
	listMemoShares,
	revokeMemoShare,
} from "../../../../../features/memo/shares";
import { requireProjectAccess } from "../../../../../features/projects/access";
import { boundedQuery, observeApi } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

const uuid = z.string().uuid();
const createSchema = z.object({
	label: z.string().trim().min(1).max(160),
	password: z.string().min(10).max(128),
	expiresInDays: z.number().int().min(1).max(30),
});
type Params = { params: Promise<{ projectId: string }> };

async function projectIdOf(params: Params["params"]) {
	const parsed = uuid.safeParse((await params).projectId);
	return parsed.success ? parsed.data : null;
}

export async function GET(request: Request, { params }: Params) {
	return observeApi(
		"internal",
		request,
		async () => {
			const id = await projectIdOf(params);
			if (!id) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, id, "view");
			if (!access.ok) return error(access.message, access.status);
			const shares = await listMemoShares(id);
			return json({ data: shares, meta: { count: shares.length } });
		},
		true,
	);
}

// Creates a frozen, password-protected, expiring read-only memo link (URL shown once).
export async function POST(request: Request, { params }: Params) {
	return observeApi(
		"internal",
		request,
		async () => {
			const id = await projectIdOf(params);
			if (!id) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, id, "edit");
			if (!access.ok) return error(access.message, access.status);
			const body = await readBoundedJson(request, 4 * 1024);
			if (!body.ok) return error(body.message, body.status);
			const parsed = createSchema.safeParse(body.value);
			if (!parsed.success)
				return error(
					"Nhãn 1–160 ký tự, mật khẩu ≥ 10 ký tự, hạn 1–30 ngày.",
					400,
				);
			const payload = await buildMemoPayload(id, access.identity.actor);
			if (!payload) return error("Project not found.", 404);
			const share = await createMemoShare({
				projectId: id,
				actor: access.identity.actor,
				...parsed.data,
				payload,
			});
			return json(
				{
					data: {
						id: share.id,
						url: `/memo/${share.token}`,
						expiresAt: share.expiresAt,
					},
				},
				{ status: 201 },
			);
		},
		true,
	);
}

export async function DELETE(request: Request, { params }: Params) {
	return observeApi(
		"internal",
		request,
		async () => {
			const id = await projectIdOf(params);
			if (!id) return error("Invalid project id.", 400);
			const query = boundedQuery(request, "shareId");
			const shareId = query?.get("shareId");
			if (!shareId || !uuid.safeParse(shareId).success)
				return error("Invalid share id.", 400);
			const access = await requireProjectAccess(request, id, "edit");
			if (!access.ok) return error(access.message, access.status);
			if (!(await revokeMemoShare(id, shareId)))
				return error("Share not found.", 404);
			return json({ data: { revoked: true } });
		},
		true,
	);
}
