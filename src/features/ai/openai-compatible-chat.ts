import z from "zod";
import { readModelStream } from "./chat-stream";

import {
	type AiChatOutput,
	type ChatMessage,
	chatReplySchema,
} from "./investor-chat-intent";

export type OpenAiCompatibleChatResult = {
	parsed: AiChatOutput;
	model: string;
	fallbackUsed: boolean;
};

export type OpenAiCompatibleChatInput = {
	baseUrl: string;
	apiKey: string;
	/** Approved model aliases in preference order. */
	models: string[];
	systemPrompt: string;
	messages: ChatMessage[];
	fetchImpl?: typeof fetch;
	timeoutMs?: number;
	totalBudgetMs?: number;
	routeSignal?: AbortSignal;
	onText?: (text: string) => void;
	jsonMode?: boolean;
};

/**
 * Per-attempt ceiling. Shorter slots reserve time for later fallbacks.
 */
export const DEFAULT_ATTEMPT_TIMEOUT_MS = 22_000;

/** Total budget across the ordered alias list. */
export const DEFAULT_TOTAL_BUDGET_MS = 44_000;

const CODE_FENCE_RE = /^```(?:json)?\s*([\s\S]*?)\s*```$/i;

/** Assistant reply object before schema validation. */
type UnvalidatedReply = Record<string, unknown>;

function extractAssistantText(payload: unknown): string | null {
	if (!payload || typeof payload !== "object") return null;

	const choices = (payload as { choices?: unknown }).choices;
	if (!Array.isArray(choices) || choices.length === 0) return null;

	const firstChoice = choices[0];
	if (!firstChoice || typeof firstChoice !== "object") return null;

	const message = (firstChoice as { message?: unknown }).message;
	if (!message || typeof message !== "object") return null;

	const content = (message as { content?: unknown }).content;

	if (typeof content === "string") {
		const trimmed = content.trim();
		return trimmed.length > 0 ? trimmed : null;
	}

	if (!Array.isArray(content)) return null;

	const parts: string[] = [];
	for (const part of content) {
		if (!part || typeof part !== "object") continue;
		const candidate = part as { type?: unknown; text?: unknown };
		if (candidate.type === "text" && typeof candidate.text === "string") {
			parts.push(candidate.text);
		}
	}

	const joined = parts.join("").trim();
	return joined.length > 0 ? joined : null;
}

function extractPayloadModel(payload: unknown): string | null {
	if (!payload || typeof payload !== "object") return null;
	const value = (payload as { model?: unknown }).model;
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : null;
}

function jsonCandidates(raw: string): string[] {
	const trimmed = raw.trim();
	const fenced = CODE_FENCE_RE.exec(trimmed);
	const inner = fenced?.[1]?.trim();
	return inner && inner !== trimmed ? [inner, trimmed] : [trimmed];
}

function tryParseReply(value: string): UnvalidatedReply | null {
	try {
		const parsed: unknown = JSON.parse(value);
		return parsed && typeof parsed === "object" && !Array.isArray(parsed)
			? (parsed as UnvalidatedReply)
			: null;
	} catch {
		return null;
	}
}

/**
 * Parse the assistant reply into JSON, tolerating markdown code fences and
 * leading/trailing prose around the outermost `{ ... }` object.
 */
function parseAssistantJson(raw: string): UnvalidatedReply | null {
	for (const candidate of jsonCandidates(raw)) {
		const direct = tryParseReply(candidate);
		if (direct) return direct;

		const start = candidate.indexOf("{");
		const end = candidate.lastIndexOf("}");
		if (start === -1 || end <= start) continue;

		const spanned = tryParseReply(candidate.slice(start, end + 1));
		if (spanned) return spanned;
	}
	return null;
}

function positiveNumberOr(value: number | undefined, fallback: number): number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
		? value
		: fallback;
}

/**
 * Normalize only omitted optional response arrays. Incorrect types remain
 * unchanged and are still rejected by the strict schema validation below.
 */
function normalizeChatReplyJson(object: UnvalidatedReply): UnvalidatedReply {
	return {
		...object,
		citationIds: object.citationIds === undefined ? [] : object.citationIds,
		dataGaps: object.dataGaps === undefined ? [] : object.dataGaps,
		suggestedFollowUps:
			object.suggestedFollowUps === undefined ? [] : object.suggestedFollowUps,
	};
}

/**
 * Run an OpenAI-compatible chat completion against an approved gateway,
 * trying each alias in order until one returns a schema-valid reply.
 *
 * Returns `null` when every alias fails (HTTP error, network error, timeout,
 * unparsable JSON or schema mismatch) or the total budget is spent. Nothing is
 * ever logged, so API keys, Authorization headers and user prompts cannot leak
 * into logs.
 */
export async function runOpenAiCompatibleChatCompletion(
	input: OpenAiCompatibleChatInput,
): Promise<OpenAiCompatibleChatResult | null> {
	const fetchImpl = input.fetchImpl ?? fetch;
	const attemptTimeoutMs = positiveNumberOr(
		input.timeoutMs,
		DEFAULT_ATTEMPT_TIMEOUT_MS,
	);
	const deadline =
		Date.now() + positiveNumberOr(input.totalBudgetMs, DEFAULT_TOTAL_BUDGET_MS);

	for (let index = 0; index < input.models.length; index += 1) {
		const model = input.models[index];
		const remainingMs = deadline - Date.now();
		if (remainingMs <= 0 || input.routeSignal?.aborted) break;
		if (index > 0) input.onText?.("");
		// Recompute after each failure so later models can use any time saved.
		const slotMs = Math.ceil(remainingMs / (input.models.length - index));

		try {
			const timeout = AbortSignal.timeout(Math.min(attemptTimeoutMs, slotMs));
			const response = await fetchImpl(`${input.baseUrl}/chat/completions`, {
				method: "POST",
				headers: {
					"content-type": "application/json",
					authorization: `Bearer ${input.apiKey}`,
				},
				body: JSON.stringify({
					model,
					...(input.onText ? { stream: true } : {}),
					...(input.jsonMode
						? { response_format: { type: "json_object" } }
						: {}),
					temperature: 0.2,
					max_tokens: 4096,
					messages: [
						{
							role: "system",
							content: `${input.systemPrompt}\n\nRespond with a single JSON object matching this JSON Schema:\n${JSON.stringify(z.toJSONSchema(chatReplySchema))}`,
						},
						...input.messages,
					],
				}),
				signal: input.routeSignal
					? AbortSignal.any([timeout, input.routeSignal])
					: timeout,
				redirect: "error",
			});

			if (!response.ok) {
				await response.body?.cancel();
				continue;
			}

			const payload: unknown =
				input.onText &&
				response.body &&
				response.headers?.get("content-type")?.includes("text/event-stream")
					? await readModelStream(response.body, input.onText)
					: await response.json();

			const assistantText = extractAssistantText(payload);
			if (!assistantText) continue;

			const json = parseAssistantJson(assistantText);
			if (json === null) continue;

			const validated = chatReplySchema.safeParse(normalizeChatReplyJson(json));
			if (!validated.success) continue;

			return {
				parsed: validated.data,
				model: extractPayloadModel(payload) || model,
				fallbackUsed: index > 0,
			};
		} catch {
			input.onText?.("");
			// Try the next configured model without exposing request details.
		}
	}

	return null;
}
