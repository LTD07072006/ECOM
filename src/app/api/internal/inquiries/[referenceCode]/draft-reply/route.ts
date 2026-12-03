import { z } from "zod";
import { draftInquiryReply } from "../../../../../../features/ai/inquiry-reply-service";
import { inquiryReferencePattern } from "../../../../../../features/inquiries/validation";
import { verifyRequestOperatorSession } from "../../../../../../features/releases/authorization";
import { boundedQuery, observeApi } from "../../../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../../../lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bodySchema = z.object({
	locale: z.enum(["vi", "en"]).default("vi"),
});

/**
 * Steward-only AI draft reply & clarifying-question generator.
 * Human-in-the-loop only: produces a grounded editable draft and never sends emails automatically.
 */
export async function POST(
	request: Request,
	context: { params: Promise<{ referenceCode: string }> },
) {
	return observeApi(
		"internal",
		request,
		async () => {
			const identity = await verifyRequestOperatorSession(request);
			if (!identity || identity.role !== "steward") {
				return error("A valid steward access token is required.", 401);
			}
			if (!boundedQuery(request)) {
				return error("Unexpected inquiry parameters.", 400);
			}
			const { referenceCode } = await context.params;
			if (!inquiryReferencePattern.test(referenceCode)) {
				return error("Inquiry not found.", 404);
			}

			let rawBody: unknown = {};
			if (request.headers.get("content-type")) {
				const body = await readBoundedJson(request, 2048);
				if (!body.ok) return error(body.message, body.status);
				rawBody = body.value;
			}
			const parsed = bodySchema.safeParse(rawBody);
			if (!parsed.success) {
				return error("Provide a valid locale ('vi' or 'en').", 400);
			}

			const outcome = await draftInquiryReply({
				referenceCode,
				locale: parsed.data.locale,
			});
			if (!outcome.ok) {
				return error(outcome.message, outcome.status);
			}
			return json({ data: outcome.data });
		},
		true,
	);
}
