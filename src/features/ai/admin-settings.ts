import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
	DEFAULT_ZAI_BASE_URL,
	isRetiredChatHost,
	pickClipProxyAlias,
} from "./client";
import { MAX_CHAT_MODELS } from "./model-routing";

// Next may bundle the admin and chat routes separately in the single app process.
const shared = globalThis as typeof globalThis & {
	ecomChatRoute?: AbortController;
};
export function chatRouteSignal() {
	shared.ecomChatRoute ??= new AbortController();
	return shared.ecomChatRoute.signal;
}

export function approvedBaseUrls() {
	const entries = process.env.ECOM_AI_PROVIDER_URLS?.split(",") ?? [];
	return [
		...new Set(
			entries
				.map((s) => s.trim().replace(/\/+$/, ""))
				.filter((s) => {
					if (
						!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(?:\/[a-zA-Z0-9._~-]+)*$/.test(
							s,
						) ||
						s.length > 256
					)
						return false;
					return (
						URL.canParse(s) &&
						new URL(s).href.replace(/\/+$/, "") === s &&
						!isRetiredChatHost(new URL(s).hostname) &&
						s !== DEFAULT_ZAI_BASE_URL
					);
				}),
		),
	];
}

export const alias = z
	.string()
	.refine(
		(value) =>
			value.length > 0 &&
			!value.includes(",") &&
			pickClipProxyAlias(value, true) === value,
	);
export const selectedModels = z
	.array(alias)
	.max(MAX_CHAT_MODELS)
	.refine((models) => new Set(models).size === models.length);

// An unconfigured deployment retains the environment-based provider. A missing
// or unreadable selection on a managed deployment must never enable an LLM.
export async function chatSettings(forAdmin = false): Promise<string[] | null> {
	const dir = process.env.ECOM_AI_SETTINGS_DIR;
	if (!dir) return null;
	try {
		const data = JSON.parse(await readFile(join(dir, "chat.json"), "utf8"));
		const models = selectedModels.parse(
			Array.isArray(data) ? data : data.models,
		);
		if (forAdmin) return models;
		// Never keep sending questions to a custom upstream after approval is revoked.
		const approved = approvedBaseUrls();
		return models.filter(
			(model) =>
				!model.startsWith("custom-") ||
				approved.includes(data.endpoints?.[model.split("/")[0]]),
		);
	} catch {
		return [];
	}
}

export async function saveChatSettings(
	models: string[],
	endpoints: Record<string, string> = {},
) {
	const dir = process.env.ECOM_AI_SETTINGS_DIR;
	if (!dir) throw new Error("AI settings disabled");
	const path = join(dir, "chat.json");
	const temp = `${path}.${randomUUID()}`;
	try {
		selectedModels.parse(models);
		const settings = Object.keys(endpoints).length
			? { models, endpoints }
			: models;
		await writeFile(temp, JSON.stringify(settings), {
			flag: "wx",
			mode: 0o600,
		});
		await rename(temp, path);
		// Changing a selected account requires a save first. Invalidate even if
		// the same aliases are later reused for a different endpoint or login.
		shared.ecomChatRoute?.abort();
		shared.ecomChatRoute = undefined;
	} finally {
		await rm(temp, { force: true });
	}
}
