import { DEFAULT_ZAI_BASE_URL } from "./client";
import {
	type OpenAiCompatibleChatInput,
	runOpenAiCompatibleChatCompletion,
} from "./openai-compatible-chat";

type Input = Pick<
	OpenAiCompatibleChatInput,
	"systemPrompt" | "messages" | "routeSignal" | "onText" | "fetchImpl"
> & {
	model: string;
	envMap?: Record<string, string | undefined>;
};

export async function runZaiChat({
	model,
	envMap = process.env,
	...input
}: Input) {
	const key = envMap.ZAI_API_KEY?.trim();
	if (!key || input.routeSignal?.aborted) return null;
	return await runOpenAiCompatibleChatCompletion({
		...input,
		baseUrl: DEFAULT_ZAI_BASE_URL,
		apiKey: key,
		models: [model],
		jsonMode: true,
		timeoutMs: 22000,
	});
}
