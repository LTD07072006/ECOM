import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { resolveClipProxyChatModels } from "./client";
import { MAX_CHAT_MODELS } from "./model-routing";

export const alias = z
	.string()
	.refine(
		(value) =>
			value.length > 0 &&
			!value.includes(",") &&
			resolveClipProxyChatModels({ CLIPROXY_CHAT_MODELS: value })[0] === value,
	);
export const selectedModels = z
	.array(alias)
	.max(MAX_CHAT_MODELS)
	.refine((models) => new Set(models).size === models.length);

// An unconfigured deployment retains the environment-based provider. A missing
// or unreadable selection on a managed deployment must never enable an LLM.
export async function chatSettings(): Promise<string[] | null> {
	const dir = process.env.ECOM_AI_SETTINGS_DIR;
	if (!dir) return null;
	try {
		return selectedModels.parse(
			JSON.parse(await readFile(join(dir, "chat.json"), "utf8")),
		);
	} catch {
		return [];
	}
}

export async function saveChatSettings(models: string[]) {
	const dir = process.env.ECOM_AI_SETTINGS_DIR;
	if (!dir) throw new Error("AI settings disabled");
	const path = join(dir, "chat.json");
	const temp = `${path}.${randomUUID()}`;
	try {
		await writeFile(temp, JSON.stringify(selectedModels.parse(models)), {
			flag: "wx",
			mode: 0o600,
		});
		await rename(temp, path);
	} finally {
		await rm(temp, { force: true });
	}
}
