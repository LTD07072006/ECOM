import { z } from "zod";
import { runScreening } from "../../../../features/ai/screening";
import { projectIdentity } from "../../../../features/portal/identity";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../lib/http";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ query: z.string().trim().min(5).max(1000) });

/**
 * Natural-language screening. Signed-in users get Claude-based parsing; anonymous
 * visitors get the deterministic parser (no model cost). Answers always come from the DB.
 */
export function POST(request: Request) {
	return observeApi(
		"ai_screen",
		request,
		async () => {
			if (!boundedQuery(request)) return error("Invalid query.", 400);
			const body = await readBoundedJson(request, 4096);
			if (!body.ok) return error(body.message, body.status);
			const parsed = bodySchema.safeParse(body.value);
			if (!parsed.success) return error("Mô tả yêu cầu 5–1000 ký tự.", 400);
			const identity = await projectIdentity(request);
			const result = await runScreening(
				parsed.data.query,
				identity !== null,
				request.signal,
			);
			return json({ data: result });
		},
		true,
	);
}
