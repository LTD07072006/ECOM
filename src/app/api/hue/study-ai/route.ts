import { chatPermissions } from "../../../../features/ai/chat-permissions";
import { chatAccess } from "../../../../features/ai/investor-chat";
import {
	coordinatesOf,
	pointProperties,
} from "../../../../features/hue/points";
import { offTopicStudyQuestion } from "../../../../features/hue/studies/study-ai-evidence";
import {
	answerStudyQuestion,
	publishedStudyData,
	studyAiBodySchema,
} from "../../../../features/hue/studies/study-ai-server";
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
			const local =
				!parsed.data.consent || offTopicStudyQuestion(parsed.data.question);
			const denied = { identity: null, allowAi: false };
			const { identity, allowAi } = local
				? denied
				: await chatPermissions(request).catch(() => denied);
			const access = allowAi
				? await chatAccess(identity === null).catch(
						() => "unavailable" as const,
					)
				: "unavailable";
			const layers = await publishedStudyData().catch(() => null);
			if (!layers) return error("Missing Huế layers.", 503);
			const centers = [];
			for (const id of parsed.data.scope.centers) {
				const f =
					layers.pois.features.find((p) => p.properties?.id === id) ??
					layers.companies.features.find(
						(p) => p.properties?.id === id && pointProperties(p).sample,
					);
				const p = f && coordinatesOf(f);
				if (!p || !f || !pointProperties(f).name)
					return error("Unknown public point.", 400);
				centers.push(p);
			}
			const { redactedKinds, ...studyRequest } = parsed.data;
			const input = {
				request: { ...studyRequest, scope: { ...studyRequest.scope, centers } },
				redactedKinds,
				allowAi: access !== "unavailable",
				anonymous: identity === null,
			};
			if (request.headers.get("accept")?.includes("application/x-ndjson")) {
				const abort = new AbortController();
				const signal = AbortSignal.any([request.signal, abort.signal]);
				const encoder = new TextEncoder();
				let ended = false;
				const stream = new ReadableStream<Uint8Array>({
					start(streamController) {
						const close = () => {
							if (ended) return;
							ended = true;
							try {
								streamController.close();
							} catch {
								// Already cancelled by the client.
							}
						};
						const emit = (value: unknown) => {
							if (!ended && !signal.aborted)
								streamController.enqueue(
									encoder.encode(`${JSON.stringify(value)}\n`),
								);
						};
						signal.addEventListener("abort", close, { once: true });
						if (signal.aborted) {
							close();
							return;
						}
						void answerStudyQuestion(
							{
								...input,
								signal,
								onFacts: (facts) => emit({ facts }),
							},
							{ readPublished: async () => layers },
						)
							.then((data) => emit({ data }))
							.catch(() => emit({ error: "study-unavailable" }))
							.finally(() => {
								signal.removeEventListener("abort", close);
								close();
							});
					},
					cancel() {
						abort.abort();
					},
				});
				return new Response(stream, {
					headers: {
						"Content-Type": "application/x-ndjson; charset=utf-8",
						"Cache-Control": "private, no-store, no-transform",
						"X-Accel-Buffering": "no",
						"CDN-Cache-Control": "no-store",
						Vary: "Accept",
					},
				});
			}
			const data = await answerStudyQuestion(
				{
					...input,
					signal: request.signal,
				},
				{ readPublished: async () => layers },
			).catch(() => null);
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
		{ privateResponse: true, allowLocalQuotaFallback: true },
	);
}
