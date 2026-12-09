import z from "zod";

import { resolveXkiroBaseUrl, resolveXkiroChatModels } from "./client";
import {
	type AiChatOutput,
	type ChatMessage,
	chatReplySchema,
} from "./investor-chat-intent";

export type XkiroChatCompletionResult = {
	parsed: AiChatOutput;
	model: string;
	fallbackUsed: boolean;
};

type XkiroChatCompletionInput = {
	systemPrompt: string;
	messages: ChatMessage[];
	envMap?: Record<string, string | undefined>;
	fetchImpl?: typeof fetch;
	timeoutMs?: number;
};

/**
 * Per-attempt budget. Primary + fallback must stay well below the route's
 * `maxDuration = 60` seconds, including JSON parsing and validation.
 */
const DEFAULT_TIMEOUT_MS = 22_000;

const CODE_FENCE_RE = /^```(?:json)?\s*([\s\S]*?)\s*```$/i;

const PARSE_FAILED = Symbol("xkiro-json-parse-failed");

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

function tryParseJson(value: string): unknown {
	try {
		return JSON.parse(value);
	} catch {
		return PARSE_FAILED;
	}
}

/**
 * Parse the assistant reply into JSON, tolerating markdown code fences and
 * leading/trailing prose around the outermost `{ ... }` object.
 */
function parseAssistantJson(raw: string): unknown {
	for (const candidate of jsonCandidates(raw)) {
		const direct = tryParseJson(candidate);
		if (direct !== PARSE_FAILED) return direct;

		const start = candidate.indexOf("{");
		const end = candidate.lastIndexOf("}");
		if (start === -1 || end <= start) continue;

		const spanned = tryParseJson(candidate.slice(start, end + 1));
		if (spanned !== PARSE_FAILED) return spanned;
	}
	return null;
}

function resolveTimeoutMs(value: number | undefined): number {
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? value
		: DEFAULT_TIMEOUT_MS;
}

/**
 * Normalize only omitted optional response arrays. Incorrect types remain
 * unchanged and are still rejected by the strict schema validation below.
 */
function normalizeChatReplyJson(value: unknown): unknown {
	if (!value || typeof value !== "object" || Array.isArray(value)) return value;

	const object = value as Record<string, unknown>;
	return {
		...object,
		citationIds: object.citationIds === undefined ? [] : object.citationIds,
		dataGaps: object.dataGaps === undefined ? [] : object.dataGaps,
		suggestedFollowUps:
			object.suggestedFollowUps === undefined ? [] : object.suggestedFollowUps,
	};
}

/**
 * Run an OpenAI-compatible chat completion against xKiro, trying the primary
 * model first and the configured fallback second.
 *
 * Returns `null` when credentials are missing or every model attempt fails
 * (HTTP error, network error, timeout, unparsable JSON or schema mismatch).
 * Nothing is ever logged, so API keys, Authorization headers and user prompts
 * can never leak into logs.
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

	const models = resolveXkiroChatModels(envMap);
	const timeoutMs = resolveTimeoutMs(input.timeoutMs);
	const fetchImpl = input.fetchImpl ?? fetch;

	for (let index = 0; index < models.length; index += 1) {
		const model = models[index];

		try {
			const response = await fetchImpl(`${baseUrl}/chat/completions`, {
				method: "POST",
				headers: {
					"content-type": "application/json",
					authorization: `Bearer ${apiKey}`,
				},
				body: JSON.stringify({
					model,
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
				signal: AbortSignal.timeout(timeoutMs),
				redirect: "error",
			});

			if (!response.ok) continue;

			const payload: unknown = await response.json();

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
			// Try the next configured model without exposing request details.
		}
	}

	return null;
}
