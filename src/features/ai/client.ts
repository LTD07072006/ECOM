import Anthropic from "@anthropic-ai/sdk";

export const AI_MODEL = "claude-opus-5-5";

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
