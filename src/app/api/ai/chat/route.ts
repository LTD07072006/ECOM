import { z } from "zod";
import { runInvestorChat } from "../../../../features/ai/investor-chat";
import { projectIdentity } from "../../../../features/portal/identity";
import { boundedQuery, observeApi } from "../../../../lib/api-operations";
import { error, json, readBoundedJson } from "../../../../lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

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
 * Supports Anthropic and the opt-in xKiro and private CLIProxyAPI providers
 * (ECOM_AI_CHAT_PROVIDER=xkiro|cliproxy). Provider choice never bypasses the
 * grounded validation below or the route's time budget.
 * Signed-in users (or deployments with ECOM_PUBLIC_AI_CHAT=1) get AI + DB evidence synthesis;
 * anonymous visitors otherwise receive deterministic DB-grounded replies at zero LLM cost.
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
			const identity = await projectIdentity(request);
			const allowAi =
				identity !== null || process.env.ECOM_PUBLIC_AI_CHAT === "1";
			const data = await runInvestorChat({
				messages: parsed.data.messages,
				locale: parsed.data.locale,
				useAi: allowAi,
				anonymous: identity === null,
				useClaude: allowAi,
			});
			return json({ data });
		},
		true,
	);
}
