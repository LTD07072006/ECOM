import { z } from "zod";
import { requireProjectAccess } from "../../../../../features/projects/access";
import {
	listMembers,
	removeMember,
	upsertMember,
} from "../../../../../features/projects/repository";
import { sendMail } from "../../../../../lib/mail";
import {
	ensureInvitedUser,
	normalizeEmail,
	withMemberEmails,
} from "../../../../../features/portal/identity";
import { observeApi, boundedQuery } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";
const uuidSchema = z.string().uuid();
const actorSchema = z
	.string()
	.regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,63}$|^ext-[0-9a-f-]{36}$/);
const memberSchema = z.union([
	z.object({ actor: actorSchema, role: z.enum(["editor", "viewer"]) }),
	z.object({
		email: z.string().trim().max(254),
		role: z.enum(["editor", "viewer"]),
	}),
]);

async function projectId(params: Promise<{ projectId: string }>) {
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
			const id = await projectId(params);
			if (!id) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, id, "view");
			if (!access.ok) return error(access.message, access.status);
			const members = await withMemberEmails(await listMembers(id));
			const visibleMembers =
				access.role === "viewer"
					? members.map(({ email: _email, ...member }) => member)
					: members;
			return json({
				data: visibleMembers,
				meta: { count: visibleMembers.length },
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
			const id = await projectId(params);
			if (!id) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, id, "own");
			if (!access.ok) return error(access.message, access.status);
			const body = await readBoundedJson(request, 32 * 1024);
			if (!body.ok) return error(body.message, body.status);
			const parsed = memberSchema.safeParse(body.value);
			if (!parsed.success) return error("Invalid member payload.", 400);
			let actor: string | null;
			if ("email" in parsed.data) {
				// Invites by email create a pending portal user who signs in by magic link.
				actor = await ensureInvitedUser(
					parsed.data.email,
					access.identity.actor,
				);
				if (!actor) return error("Invalid email address.", 400);
				const origin = new URL(request.url).origin;
				await sendMail({
					to: normalizeEmail(parsed.data.email) ?? parsed.data.email,
					subject: "Bạn được mời vào dự án chọn địa điểm trên ECOM",
					text: `Bạn được mời tham gia một dự án chọn địa điểm (${parsed.data.role === "editor" ? "quyền chỉnh sửa" : "quyền xem"}).\nĐăng nhập bằng email này tại ${origin}/portal để mở dự án.\n\nYou were invited to a site-selection project. Sign in with this email at ${origin}/portal.`,
				});
			} else actor = parsed.data.actor;
			await upsertMember(id, access.identity.actor, actor, parsed.data.role);
			return json({ data: true }, { status: 201 });
		},
		true,
	);
}

export async function DELETE(
	request: Request,
	{ params }: { params: Promise<{ projectId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			const id = await projectId(params);
			if (!id) return error("Invalid project id.", 400);
			const query = boundedQuery(request, "actor");
			if (!query) return error("Invalid member query.", 400);
			const actor = query.get("actor");
			if (!actor || !actorSchema.safeParse(actor).success)
				return error("Invalid member actor.", 400);
			const access = await requireProjectAccess(request, id, "own");
			if (!access.ok) return error(access.message, access.status);
			const removed = await removeMember(id, actor);
			if (!removed) return error("Member not found.", 404);
			return json({ data: true });
		},
		true,
	);
}
