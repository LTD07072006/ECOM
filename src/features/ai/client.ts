import Anthropic from "@anthropic-ai/sdk";

export const AI_MODEL = "claude-opus-5-5";

export type AiTaskKind =
	| "screening"
	| "extraction"
	| "rfi"
	| "chat"
	| "inquiry_reply";

const TASK_ENV_KEYS: Record<AiTaskKind, string> = {
	screening: "ECOM_AI_SCREENING_MODEL",
	extraction: "ECOM_AI_EXTRACTION_MODEL",
	rfi: "ECOM_AI_RFI_MODEL",
	chat: "ECOM_AI_CHAT_MODEL",
	inquiry_reply: "ECOM_AI_INQUIRY_MODEL",
};

const MODEL_SLUG_RE = /^[a-zA-Z0-9._:-]{3,120}$/;

function pickModelSlug(value: string | undefined): string | null {
	const trimmed = value?.trim();
	return trimmed && MODEL_SLUG_RE.test(trimmed) ? trimmed : null;
}

/**
 * Resolve the Anthropic model slug for a given AI task, preferring a task-specific env
 * override (`ECOM_AI_*_MODEL`), then global `ECOM_AI_MODEL`, then `AI_MODEL`.
 */
export function resolveAiModel(
	task?: AiTaskKind,
	envMap: Record<string, string | undefined> = process.env,
): string {
	if (task) {
		const taskSpecific = pickModelSlug(envMap[TASK_ENV_KEYS[task]]);
		if (taskSpecific) return taskSpecific;
	}
	return pickModelSlug(envMap.ECOM_AI_MODEL) ?? AI_MODEL;
}

let client: Anthropic | null = null;

/** True when the server has Anthropic credentials (API key or auth token). */
export function aiConfigured() {
	return Boolean(
		process.env.ANTHROPIC_API_KEY?.trim() ||
			process.env.ANTHROPIC_AUTH_TOKEN?.trim(),
	);
}

export function anthropic() {
	client ??= new Anthropic({ timeout: 60_000, maxRetries: 2 });
	return client;
}

/** Fallback when Claude declines on policy grounds: server-side reroute by refusal category. */
export const REFUSAL_FALLBACK = {
	betas: ["server-side-fallback-2026-07-01"] as Anthropic.Beta.AnthropicBeta[],
	fallbacks: "default" as const,
};
