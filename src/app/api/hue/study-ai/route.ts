import { chatAccess } from "../../../../features/ai/investor-chat";
import {
	answerStudyQuestion,
	studyAiBodySchema,
} from "../../../../features/hue/studies/study-ai-server";
import { projectIdentity } from "../../../../features/portal/identity";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * The Huế study AI block: one scoped question against the published layers.
 *
 * The quota is the chat scope this deployment already pays for, so the widget
 * shares one budget with `/api/ai/chat`; the provider, aliases and gateway come
 * from that same configuration. Without consent, without a configured model or
 * after a provider outage the route still answers from the rule table, so the
 * page never shows an empty panel.
 */
export function POST(request: Request) {
	return observeApi(
		"ai_chat",
		request,
		async () => {
			if (!boundedQuery(request)) return error("Invalid query.", 400);
			const body = await readBoundedJson(request, 8_192);
			if (!body.ok) return error(body.message, body.status);
			const parsed = studyAiBodySchema.safeParse(body.value);
			if (!parsed.success)
				return error(
					"Cần một câu hỏi hợp lệ (tối đa 500 ký tự) và phạm vi Huế hợp lệ.",
					400,
				);
			const identity = await projectIdentity(request);
			const access = await chatAccess(identity === null);
			const data = await answerStudyQuestion({
				request: parsed.data,
				allowAi: access !== "unavailable",
				anonymous: identity === null,
				signal: request.signal,
			}).catch(() => null);
			if (!data) return error("Bộ lớp Huế đang không đọc được.", 503);
			return json(
				{ data },
				{
					headers: {
						"Cache-Control": "private, no-store",
						Vary: "Cookie, Authorization",
					},
				},
			);
		},
		true,
	);
}
