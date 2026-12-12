import { resolveXkiroBaseUrl, resolveXkiroChatModels } from "./client";
import {
	type OpenAiCompatibleChatResult,
	runOpenAiCompatibleChatCompletion,
} from "./openai-compatible-chat";
import type { ChatMessage } from "./investor-chat-intent";

export type XkiroChatCompletionResult = OpenAiCompatibleChatResult;

type XkiroChatCompletionInput = {
	systemPrompt: string;
	messages: ChatMessage[];
	envMap?: Record<string, string | undefined>;
	fetchImpl?: typeof fetch;
	timeoutMs?: number;
	totalBudgetMs?: number;
};

/**
 * Run an OpenAI-compatible chat completion against xKiro, trying the primary
 * model first and the configured fallback second.
 *
 * Returns `null` when credentials are missing or every model attempt fails.
 */
export async function runXkiroChatCompletion(
	input: XkiroChatCompletionInput,
): Promise<XkiroChatCompletionResult | null> {
	const envMap = input.envMap ?? process.env;
	const apiKey = envMap.XKIRO_API_KEY?.trim();
	if (!apiKey) return null;

	let baseUrl: string;
	try {
		baseUrl = resolveXkiroBaseUrl(envMap);
	} catch {
		return null;
	}

	return runOpenAiCompatibleChatCompletion({
		baseUrl,
		apiKey,
		models: resolveXkiroChatModels(envMap),
		systemPrompt: input.systemPrompt,
		messages: input.messages,
		fetchImpl: input.fetchImpl,
		timeoutMs: input.timeoutMs,
		totalBudgetMs: input.totalBudgetMs,
	});
}
