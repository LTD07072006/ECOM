import { z } from "zod";
import { resolveChatProvider } from "../../../../features/ai/client";
import {
	chatAccess,
	runInvestorChat,
} from "../../../../features/ai/investor-chat";
import { projectIdentity } from "../../../../features/portal/identity";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function permissions(request: Request) {
	const identity = await projectIdentity(request);
	const publicGlm =
		!process.env.ECOM_AI_SETTINGS_DIR && resolveChatProvider() === "zai";
	return {
		identity,
		allowAi:
			publicGlm || identity !== null || process.env.ECOM_PUBLIC_AI_CHAT === "1",
	};
}

export async function GET(request: Request) {
	const { identity, allowAi } = await permissions(request);
	const access = allowAi ? await chatAccess(identity === null) : "guest";
	return Response.json(
		{ access },
		{
			headers: {
				"Cache-Control": "private, no-store",
				Vary: "Cookie, Authorization",
			},
		},
	);
}

const messageSchema = z.discriminatedUnion("role", [
	z.object({
		role: z.literal("user"),
		content: z.string().trim().min(1).max(1000),
	}),
	z.object({
		role: z.literal("assistant"),
		content: z.string().trim().min(1).max(4000),
	}),
]);

const bodySchema = z
	.object({
		messages: z.array(messageSchema).min(1).max(12),
		locale: z.enum(["vi", "en"]).default("vi"),
	})
	.refine(
		(data) => data.messages[data.messages.length - 1]?.role === "user",
		"The final message must come from the user.",
	);

/**
 * Multi-turn grounded Market Entry Q&A copilot.
 * Supports Anthropic, Z.ai and private CLIProxyAPI providers.
 * Provider choice never bypasses the
 * grounded validation below or the route's time budget.
 * Direct Z.ai chat is public. Other providers require sign-in or public opt-in.
 * Rate-limited via observeApi("ai_chat", ...).
 */
export function POST(request: Request) {
	return observeApi(
		"ai_chat",
		request,
		async () => {
			if (!boundedQuery(request)) return error("Invalid query.", 400);
			const body = await readBoundedJson(request, 16_384);
			if (!body.ok) return error(body.message, body.status);
			const parsed = bodySchema.safeParse(body.value);
			if (!parsed.success) {
				return error(
					"Cần tối thiểu 1 và tối đa 12 tin nhắn hợp lệ (tin nhắn cuối phải từ người dùng).",
					400,
				);
			}
			const { identity, allowAi } = await permissions(request);
			const input = {
				messages: parsed.data.messages,
				locale: parsed.data.locale,
				useAi: allowAi,
				anonymous: identity === null,
				useClaude: allowAi,
			};
			function present(data: Awaited<ReturnType<typeof runInvestorChat>>) {
				if (allowAi) return data;
				const notice =
					input.locale === "vi"
						? "Bạn chưa đăng nhập nên trợ lý chỉ tra cứu dữ liệu đã công bố. Hãy đăng nhập để nhận tư vấn từ AI."
						: "You are browsing as a guest. Only published data is available. Sign in for AI advice.";
				if (
					data.context.intents.includes("general_help") &&
					!data.context.geographyIds.length
				)
					return { ...data, requiresLogin: true, answer: notice };
				return {
					...data,
					requiresLogin: true,
					warnings: [notice, ...data.warnings],
				};
			}
			if (request.headers.get("accept")?.includes("application/x-ndjson")) {
				const abort = new AbortController();
				const signal = AbortSignal.any([
					request.signal,
					abort.signal,
					AbortSignal.timeout(53000),
				]);
				const encoder = new TextEncoder();
				const stream = new ReadableStream<Uint8Array>({
					start(controller) {
						const emit = (value: unknown) => {
							if (!signal.aborted)
								controller.enqueue(
									encoder.encode(`${JSON.stringify(value)}\n`),
								);
						};
						const stop = () => {
							if (!abort.signal.aborted) controller.close();
						};
						if (signal.aborted) {
							stop();
							return;
						}
						signal.addEventListener("abort", stop, { once: true });
						emit({ type: "start" });
						void runInvestorChat({
							...input,
							signal,
							onText: (text) => emit({ text }),
						})
							.then((data) => emit({ data: present(data) }))
							.catch(() => emit({ type: "error" }))
							.finally(() => {
								signal.removeEventListener("abort", stop);
								if (!signal.aborted) controller.close();
							});
					},
					cancel() {
						abort.abort();
					},
				});
				return new Response(stream, {
					headers: {
						"Content-Type": "application/x-ndjson; charset=utf-8",
						"X-Accel-Buffering": "no",
					},
				});
			}
			const data = await runInvestorChat({ ...input, signal: request.signal });
			return json({ data: present(data) });
		},
		true,
	);
}
