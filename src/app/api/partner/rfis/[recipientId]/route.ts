import { z } from "zod";
import { requirePartner } from "../../../../../features/portal/identity";
import { partnerParks } from "../../../../../features/portal/partner";
import { submitRfiAnswersAsPartner } from "../../../../../features/rfi/repository";
import { observeApi } from "../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
	answers: z
		.record(z.string().max(40), z.string().max(2000))
		.refine((a) => Object.keys(a).length <= 40),
	decline: z.boolean().optional(),
});
const statusOf = {
	ok: 200,
	not_found: 404,
	closed: 410,
	already_responded: 409,
} as const;

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ recipientId: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			const id = z
				.string()
				.uuid()
				.safeParse((await params).recipientId);
			if (!id.success) return error("Not found.", 404);
			const partner = await requirePartner(request);
			if (!partner) return error("Partner sign-in required.", 401);
			const body = await readBoundedJson(request, 64 * 1024);
			if (!body.ok) return error(body.message, body.status);
			const parsed = bodySchema.safeParse(body.value);
			if (!parsed.success) return error("Invalid answers.", 400);
			const parks = await partnerParks(partner);
			try {
				const outcome = await submitRfiAnswersAsPartner(
					id.data,
					parks.map((p) => p.park_id),
					parsed.data.answers,
					parsed.data.decline,
				);
				return json({ data: { outcome } }, { status: statusOf[outcome] });
			} catch (cause) {
				if (cause instanceof Error && cause.message === "invalid_answers")
					return error("Câu trả lời không hợp lệ.", 400);
				throw cause;
			}
		},
		true,
	);
}
