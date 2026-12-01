import { z } from "zod";
import { createRfi, listRfis } from "../../../../../features/rfi/repository";
import {
	DEFAULT_RFI_QUESTIONS,
	rfiQuestionsSchema,
} from "../../../../../features/rfi/types";
import {
	canSendRfi,
	requireProjectAccess,
} from "../../../../../features/projects/access";
import { observeApi } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";
const uuidSchema = z.string().uuid();
function isDate(value: string) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const [year, month, day] = value.split("-").map(Number);
	const date = new Date(`${value}T00:00:00Z`);
	return (
		Number.isFinite(date.getTime()) &&
		date.getUTCFullYear() === year &&
		date.getUTCMonth() === month - 1 &&
		date.getUTCDate() === day
	);
}
const dueDateSchema = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.refine(isDate)
	.refine((value) => value >= new Date().toISOString().slice(0, 10));
const createRfiSchema = z.object({
	title: z.string().trim().min(3).max(200),
	questions: rfiQuestionsSchema.default(DEFAULT_RFI_QUESTIONS),
	dueDate: dueDateSchema.optional(),
	candidateIds: z
		.array(uuidSchema)
		.min(1)
		.max(50)
		.refine((ids) => new Set(ids).size === ids.length),
});
async function getProjectId(params: Promise<{ projectId: string }>) {
	const projectId = (await params).projectId;
	return uuidSchema.safeParse(projectId).success ? projectId : null;
}
export async function GET(
	request: Request,
	{ params }: { params: Promise<{ projectId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			const projectId = await getProjectId(params);
			if (!projectId) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, projectId, "view");
			if (!access.ok) return error(access.message, access.status);
			const rfis = await listRfis(projectId);
			return json({ data: rfis });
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
			const projectId = await getProjectId(params);
			if (!projectId) return error("Invalid project id.", 400);
			const access = await requireProjectAccess(request, projectId, "edit");
			if (!access.ok) return error(access.message, access.status);
			if (!canSendRfi(access.identity))
				return error("Chỉ steward được gửi RFI", 403);
			const body = await readBoundedJson(request, 64 * 1024);
			if (!body.ok) return error(body.message, body.status);
			const parsed = createRfiSchema.safeParse(body.value);
			if (!parsed.success) return error("Invalid RFI payload.", 400);
			try {
				const created = await createRfi(projectId, access.identity.actor, {
					title: parsed.data.title,
					questions: parsed.data.questions,
					dueDate: parsed.data.dueDate ?? null,
					candidateIds: parsed.data.candidateIds,
				});
				return json(
					{
						data: {
							rfiId: created.rfiId,
							links: created.links.map(({ candidateId, token }) => ({
								candidateId,
								url: `/rfi/${token}`,
							})),
						},
					},
					{ status: 201 },
				);
			} catch (cause) {
				if (
					cause instanceof Error &&
					cause.message === "candidate_not_in_project"
				)
					return error("Candidate is not in this project.", 400);
				throw cause;
			}
		},
		true,
	);
}
