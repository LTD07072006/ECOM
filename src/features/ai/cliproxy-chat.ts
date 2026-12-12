import { resolveClipProxyBaseUrl, resolveClipProxyChatModels } from "./client";
import type { ChatMessage } from "./investor-chat-intent";
import {
	type OpenAiCompatibleChatResult,
	runOpenAiCompatibleChatCompletion,
} from "./openai-compatible-chat";

export type ClipProxyChatCompletionResult = OpenAiCompatibleChatResult;

type ClipProxyChatCompletionInput = {
	systemPrompt: string;
	messages: ChatMessage[];
	envMap?: Record<string, string | undefined>;
	anonymous?: boolean;
	routeSignal?: AbortSignal;
	fetchImpl?: typeof fetch;
	timeoutMs?: number;
	totalBudgetMs?: number;
};

/**
 * Run an OpenAI-compatible chat completion against the opt-in private
 * CLIProxyAPI gateway, trying each approved alias in the configured order.
 *
 * The gateway key stays server-side: only the ordered alias list leaves this
 * module, and every attempt keeps `redirect: "error"` so a hijacked gateway
 * response cannot forward the key elsewhere.
 *
 * Returns `null` when the key is missing, the base URL is rejected, or every
 * alias attempt fails. Grounded validation happens in the caller, unchanged.
 */
export async function runClipProxyChatCompletion(
	input: ClipProxyChatCompletionInput,
): Promise<ClipProxyChatCompletionResult | null> {
	const envMap = input.envMap ?? process.env;
	const apiKey = envMap.CLIPROXY_API_KEY?.trim();
	if (!apiKey) return null;

	let baseUrl: string;
	try {
		baseUrl = resolveClipProxyBaseUrl(envMap);
	} catch {
		return null;
	}

	// Filter after resolving defaults: a blank environment list restores Codex.
	const models = resolveClipProxyChatModels(envMap);
	return runOpenAiCompatibleChatCompletion({
		baseUrl,
		apiKey,
		models: input.anonymous
			? models.filter((model) => model.startsWith("xkiro/"))
			: models,
		systemPrompt: input.systemPrompt,
		messages: input.messages,
		fetchImpl: input.fetchImpl,
		routeSignal: input.routeSignal,
		timeoutMs: input.timeoutMs,
		totalBudgetMs: input.totalBudgetMs,
	});
}
