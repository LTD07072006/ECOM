import { z } from "zod";
import {
	aiAvailable,
	applyParkSpecsDraft,
	confirmDraft,
	discardDraft,
	listDrafts,
} from "../../../../../features/ai/extraction";
import { verifyRequestOperatorSession } from "../../../../../features/releases/authorization";
import { boundedQuery, observeApi } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

const internalKindSchema = z.enum(["park_specs", "legal_requirement"]);

export function GET(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			if (!(await verifyRequestOperatorSession(request)))
				return error("Operator sign-in required.", 401);
			const q = boundedQuery(request, "kind");
			if (!q) return error("Invalid query.", 400);
			const kindRaw = q.get("kind") ?? undefined;
			const parsedKind = kindRaw ? internalKindSchema.safeParse(kindRaw) : null;
			if (parsedKind && !parsedKind.success) {
				return error("Invalid draft kind.", 400);
			}
			const kind = parsedKind?.success ? parsedKind.data : undefined;
			return json({
				data: await listDrafts(kind),
				meta: { aiAvailable: aiAvailable() },
			});
		},
		true,
	);
}

const patchSchema = z.object({
	draftId: z.string().uuid(),
	action: z.enum(["confirm", "apply", "discard"]),
});

/** confirm (any operator) → apply (a different steward, park specs only) or discard. */
export function PATCH(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			const op = await verifyRequestOperatorSession(request);
			if (!op) return error("Operator sign-in required.", 401);
			if (!boundedQuery(request)) return error("Invalid query.", 400);
			const body = await readBoundedJson(request, 1024);
			if (!body.ok) return error(body.message, body.status);
			const parsed = patchSchema.safeParse(body.value);
			if (!parsed.success) return error("Invalid action.", 400);
			const { draftId, action } = parsed.data;
			if (action === "confirm")
				return (await confirmDraft(draftId, op.actor))
					? json({ data: { status: "confirmed" } })
					: error("Bản nháp không ở trạng thái chờ xác nhận.", 409);
			if (action === "discard")
				return (await discardDraft(draftId))
					? json({ data: { status: "discarded" } })
					: error("Không bỏ được bản nháp.", 409);
			if (op.role !== "steward")
				return error("Chỉ steward được áp dụng vào dữ liệu.", 403);
			const outcome = await applyParkSpecsDraft(draftId, op.actor);
			if (outcome === "same_person")
				return error("Người áp dụng phải khác người xác nhận (bốn mắt).", 409);
			if (outcome !== "ok")
				return error(
					outcome === "wrong_state"
						? "Cần xác nhận trước khi áp dụng."
						: "Không tìm thấy bản nháp hoặc KCN.",
					outcome === "wrong_state" ? 409 : 404,
				);
			return json({ data: { status: "applied" } });
		},
		true,
	);
}
