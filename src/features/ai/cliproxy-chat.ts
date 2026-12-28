import { resolveClipProxyBaseUrl, resolveClipProxyChatModels } from "./client";
import type { ChatMessage } from "./investor-chat-intent";
import {
	DEFAULT_TOTAL_BUDGET_MS,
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
	onText?: (text: string) => void;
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
	const aliases = resolveClipProxyChatModels(envMap);
	const models = input.anonymous
		? aliases.filter((model) => model.startsWith("zai/"))
		: aliases;
	const onlyGlm = models.length === 1 && models[0] === "zai/glm-5.3";
	return runOpenAiCompatibleChatCompletion({
		baseUrl,
		apiKey,
		models,
		jsonMode: onlyGlm,
		systemPrompt: input.systemPrompt,
		messages: input.messages,
		fetchImpl: input.fetchImpl,
		routeSignal: input.routeSignal,
		// With no fallback to reserve time for, GLM can use the full chat budget.
		timeoutMs:
			input.timeoutMs ?? (onlyGlm ? DEFAULT_TOTAL_BUDGET_MS : undefined),
		totalBudgetMs: input.totalBudgetMs,
		onText: input.onText,
	});
}
