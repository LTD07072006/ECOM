import { z } from "zod";
import {
	finalApprove,
	firstReview,
	listSubmissions,
} from "../../../../../features/portal/partner";
import { verifyRequestOperatorSession } from "../../../../../features/releases/authorization";
import { boundedQuery, observeApi } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
	submissionId: z.string().uuid(),
	step: z.enum(["first", "final"]),
	decision: z.enum(["approve", "reject"]),
	note: z.string().trim().max(2000).nullable().default(null),
});
const statusCode = {
	ok: 200,
	not_found: 404,
	wrong_state: 409,
	same_reviewer: 409,
	invalid_geometry: 422,
	forbidden: 403,
} as const;
const messages: Partial<Record<keyof typeof statusCode, string>> = {
	not_found: "Không tìm thấy hồ sơ.",
	wrong_state: "Hồ sơ không ở bước chờ duyệt này.",
	same_reviewer:
		"Bước duyệt cuối phải do một steward khác người duyệt bước 1 (nguyên tắc bốn mắt).",
	invalid_geometry:
		"Hình học hồ sơ không còn phù hợp với ranh giới khu. Yêu cầu đối tác gửi lại.",
};

export function GET(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			if (!(await verifyRequestOperatorSession(request)))
				return error("Operator sign-in required.", 401);
			const q = boundedQuery(request, "status");
			if (!q) return error("Invalid query.", 400);
			const status = q.get("status");
			const statuses = status
				? status
						.split(",")
						.filter((s) =>
							["pending", "reviewed", "approved", "rejected"].includes(s),
						)
				: undefined;
			return json({ data: await listSubmissions({ statuses }) });
		},
		true,
	);
}

/** Four-eyes review: step "first" by any operator, step "final" by a different steward. */
export function PATCH(request: Request) {
	return observeApi(
		"internal",
		request,
		async () => {
			const op = await verifyRequestOperatorSession(request);
			if (!op) return error("Operator sign-in required.", 401);
			if (!boundedQuery(request)) return error("Invalid query.", 400);
			const body = await readBoundedJson(request, 4096);
			if (!body.ok) return error(body.message, body.status);
			const parsed = patchSchema.safeParse(body.value);
			if (!parsed.success) return error("Invalid review.", 400);
			const { submissionId, step, decision, note } = parsed.data;
			if (step === "final" && op.role !== "steward")
				return error("Only a steward can give final approval.", 403);
			const outcome =
				step === "first"
					? await firstReview(
							submissionId,
							op.actor,
							decision === "approve" ? "reviewed" : "rejected",
							note,
						)
					: await finalApprove(
							submissionId,
							op.actor,
							decision === "approve" ? "approved" : "rejected",
							note,
						);
			if (outcome !== "ok")
				return error(messages[outcome] ?? outcome, statusCode[outcome]);
			return json({ data: { outcome } });
		},
		true,
	);
}
