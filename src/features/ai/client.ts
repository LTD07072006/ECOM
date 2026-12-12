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

export type AiChatProvider = "anthropic" | "xkiro" | "cliproxy";

export type AiChatMode = "strict" | "hybrid";

export const DEFAULT_XKIRO_BASE_URL = "https://api.xkiro.com/v1";

export const XKIRO_CHAT_DEFAULT_MODEL = "deepseek/deepseek-v4.1-flash";

export const XKIRO_CHAT_FALLBACK_MODEL = "qwen/qwen3.8-omni-flash:free";

const XKIRO_MODEL_SLUG_RE = /^[a-zA-Z0-9._:/-]{3,120}$/;

function pickXkiroModelSlug(value: string | undefined): string | null {
	const trimmed = value?.trim();
	return trimmed && XKIRO_MODEL_SLUG_RE.test(trimmed) ? trimmed : null;
}

/** Default local port of the private CLIProxyAPI gateway. */
export const DEFAULT_CLIPROXY_BASE_URL = "http://127.0.0.1:8317/v1";

/**
 * Approved aliases only. The `codex/` and `xkiro/` namespaces must be declared
 * on the gateway credentials (`prefix`), so a typo or an injected alias can
 * never reach an unapproved upstream account.
 */
export const CLIPROXY_DEFAULT_MODELS = [
	"codex/gpt-5-codex",
	"xkiro/deepseek/deepseek-v4.1-flash",
];

const CLIPROXY_ALIAS_RE = /^(?:codex|xkiro)\/[a-zA-Z0-9._:/-]{2,110}$/;
const MANAGED_ALIAS_RE =
	/^(?:codex|custom)-[a-z][a-z0-9-]{0,23}\/[a-zA-Z0-9._:/-]{2,110}$/;

export function pickClipProxyAlias(
	value: string,
	managed = false,
): string | null {
	const trimmed = value.trim();
	if (
		!CLIPROXY_ALIAS_RE.test(trimmed) &&
		!(managed && MANAGED_ALIAS_RE.test(trimmed))
	)
		return null;
	if (
		trimmed
			.split("/")
			.some((segment) => segment === ".." || segment === "." || segment === "")
	) {
		return null;
	}
	return trimmed;
}

function normalizeProviderName(value: string | undefined): string {
	return (value ?? "")
		.trim()
		.toLowerCase()
		.replace(/[^a-z]/g, "");
}

/** Resolve which provider serves the investor chat surface. */
export function resolveChatProvider(
	envMap: Record<string, string | undefined> = process.env,
): AiChatProvider {
	const provider = normalizeProviderName(envMap.ECOM_AI_CHAT_PROVIDER);
	if (provider === "xkiro") return "xkiro";
	if (provider === "cliproxy" || provider === "cliproxyapi") return "cliproxy";
	return "anthropic";
}

/**
 * Resolve the chat guardrail mode. `hybrid` is the default for the xKiro
 * provider; everything else stays `strict` unless explicitly overridden.
 */
export function resolveChatMode(
	envMap: Record<string, string | undefined> = process.env,
): AiChatMode {
	const mode = envMap.ECOM_AI_CHAT_MODE?.trim().toLowerCase();
	if (mode === "strict") return "strict";
	if (mode === "hybrid") return "hybrid";
	if (!mode && resolveChatProvider(envMap) === "xkiro") return "hybrid";
	return "strict";
}

/**
 * Resolve and validate an OpenAI-compatible base URL.
 * Only https is allowed; plain http is tolerated for localhost outside
 * production, where a private gateway legitimately runs on loopback.
 * Embedded credentials, query strings and fragments are rejected so a
 * malformed configuration fails closed instead of reshaping the request path.
 */
function resolveOpenAiCompatibleBaseUrl(
	rawValue: string | undefined,
	fallback: string,
	envKey: string,
	envMap: Record<string, string | undefined>,
): string {
	const raw = rawValue?.trim() || fallback;

	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		throw new Error(`Invalid ${envKey}: must be an absolute URL.`);
	}

	if (url.username || url.password) {
		throw new Error(`Invalid ${envKey}: embedded credentials are not allowed.`);
	}

	if (url.search || url.hash) {
		throw new Error(
			`Invalid ${envKey}: query strings and fragments are not allowed.`,
		);
	}

	const isLocalHost =
		url.hostname === "127.0.0.1" || url.hostname === "localhost";
	const allowsInsecureLocal =
		url.protocol === "http:" && isLocalHost && envMap.NODE_ENV !== "production";

	if (url.protocol !== "https:" && !allowsInsecureLocal) {
		throw new Error(
			`Invalid ${envKey}: only https URLs are allowed (http is limited to localhost outside production).`,
		);
	}

	return url.toString().replace(/\/+$/, "");
}

/** Resolve and validate the xKiro OpenAI-compatible base URL. */
export function resolveXkiroBaseUrl(
	envMap: Record<string, string | undefined> = process.env,
): string {
	return resolveOpenAiCompatibleBaseUrl(
		envMap.XKIRO_BASE_URL,
		DEFAULT_XKIRO_BASE_URL,
		"XKIRO_BASE_URL",
		envMap,
	);
}

/** Resolve and validate the private CLIProxyAPI gateway base URL. */
export function resolveClipProxyBaseUrl(
	envMap: Record<string, string | undefined> = process.env,
): string {
	return resolveOpenAiCompatibleBaseUrl(
		envMap.CLIPROXY_BASE_URL,
		DEFAULT_CLIPROXY_BASE_URL,
		"CLIPROXY_BASE_URL",
		envMap,
	);
}

/** Resolve the ordered, de-duplicated xKiro chat model list (primary first). */
export function resolveXkiroChatModels(
	envMap: Record<string, string | undefined> = process.env,
): string[] {
	const primary =
		pickXkiroModelSlug(envMap.XKIRO_CHAT_MODEL) ?? XKIRO_CHAT_DEFAULT_MODEL;
	const fallback =
		pickXkiroModelSlug(envMap.XKIRO_CHAT_FALLBACK_MODEL) ??
		XKIRO_CHAT_FALLBACK_MODEL;
	return Array.from(new Set([primary, fallback]));
}

/**
 * Resolve the ordered, de-duplicated CLIProxyAPI alias list. Unapproved or
 * malformed entries are dropped. A provided list that contains no valid alias
 * disables the gateway instead of routing to an account the operator omitted.
 */
export function resolveClipProxyChatModels(
	envMap: Record<string, string | undefined> = process.env,
): string[] {
	const configured = envMap.CLIPROXY_CHAT_MODELS?.trim();
	if (!configured) return [...CLIPROXY_DEFAULT_MODELS];
	return Array.from(
		new Set(
			configured
				.split(",")
				.map((model) =>
					pickClipProxyAlias(model, Boolean(envMap.ECOM_AI_SETTINGS_DIR)),
				)
				.filter((alias): alias is string => alias !== null),
		),
	);
}

/** True when the server has xKiro credentials. */
export function xkiroConfigured(
	envMap: Record<string, string | undefined> = process.env,
): boolean {
	return Boolean(envMap.XKIRO_API_KEY?.trim());
}

/** True when the server has the private CLIProxyAPI gateway key. */
export function clipProxyConfigured(
	envMap: Record<string, string | undefined> = process.env,
): boolean {
	return (
		Boolean(envMap.CLIPROXY_API_KEY?.trim()) &&
		resolveClipProxyChatModels(envMap).length > 0
	);
}

/** True when the configured chat provider has usable credentials. */
export function chatAiConfigured(
	envMap: Record<string, string | undefined> = process.env,
): boolean {
	const provider = resolveChatProvider(envMap);
	if (provider === "xkiro") return xkiroConfigured(envMap);
	if (provider === "cliproxy") return clipProxyConfigured(envMap);
	return Boolean(
		envMap.ANTHROPIC_API_KEY?.trim() || envMap.ANTHROPIC_AUTH_TOKEN?.trim(),
	);
}
