import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import {
	alias,
	chatSettings,
	saveChatSettings,
	selectedModels,
} from "./admin-settings";
import { DEFAULT_XKIRO_BASE_URL, resolveClipProxyBaseUrl } from "./client";

const provider = z.enum(["codex", "xkiro"]);
const urls = {
	codex: "https://api.openai.com/v1",
	xkiro: DEFAULT_XKIRO_BASE_URL,
};
const id = z
	.string()
	.regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{1,109}$/)
	.refine((x) => !/^(codex|xkiro)\//i.test(x))
	.refine((x) => !x.split("/").some((s) => !s || s === "." || s === ".."));
const models = z
	.array(id)
	.min(1)
	.max(30)
	.refine((xs) => new Set(xs).size === xs.length);
export const command = z.discriminatedUnion("action", [
	z.strictObject({ action: z.literal("save"), models: selectedModels }),
	z.strictObject({
		action: z.literal("connect"),
		provider,
		key: z
			.string()
			.trim()
			.regex(/^[\x21-\x7e]{12,512}$/),
		models,
	}),
	z.strictObject({ action: z.literal("disconnect"), provider }),
]);
const entry = z
	.object({
		name: z.literal("xkiro").optional(),
		prefix: provider,
		"base-url": z.string(),
		keys: z.array(z.object({ "api-key": z.string().min(1) })).length(1),
		models: z.array(z.object({ name: id })).min(1),
	})
	.refine(
		(x) =>
			x["base-url"] === urls[x.prefix] &&
			(x.prefix === "codex" ? !x.name : x.name === x.prefix),
	);
// The native Codex executor translates Chat Completions to the Responses API.
const endpoints = {
	codex: "/v8/management/config/api-keys/codex",
	xkiro: "/v8/management/config/api-keys/openai-compatibility",
} as const;
type Provider = keyof typeof endpoints;

async function gateway(
	path: (typeof endpoints)[Provider] | "/v1/models",
	body?: unknown,
) {
	const base = resolveClipProxyBaseUrl();
	if (!base.endsWith("/v1")) throw new Error("Invalid gateway path");
	const key =
		path === "/v1/models"
			? process.env.CLIPROXY_API_KEY
			: process.env.CLIPROXY_MANAGEMENT_KEY;
	if (!key) throw new Error("Missing gateway credential");
	const response = await fetch(base.slice(0, -3) + path, {
		method: body === undefined ? "GET" : "PUT",
		cache: "no-store",
		redirect: "error",
		signal: AbortSignal.timeout(5000),
		headers: {
			Authorization: `Bearer ${key}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify(body),
	});
	if (
		response.status === 404 &&
		path !== "/v1/models" &&
		body === undefined &&
		(await response.json()).error === "not_found"
	)
		return [];
	if (!response.ok) throw new Error("Gateway unavailable");
	return response.json();
}

async function accounts(provider: Provider) {
	const list = z
		.array(entry)
		.max(1)
		.parse(await gateway(endpoints[provider]));
	if (list.some((x) => x.prefix !== provider))
		throw new Error("Unexpected upstream");
	return list;
}

export async function readAdmin() {
	const [codex, xkiro, selected] = await Promise.all([
		accounts("codex"),
		accounts("xkiro"),
		chatSettings(),
	]);
	const providers = [...codex, ...xkiro];
	const expected = providers.flatMap((p) =>
		p.models.map((m) => `${p.prefix}/${m.name}`),
	);
	const catalog = z.object({ data: z.array(z.object({ id: z.string() })) });
	let available: string[] = [];
	// CLIProxyAPI reloads its model registry asynchronously after a config PUT.
	for (const wait of [0, 200, 400]) {
		if (wait) await delay(wait);
		const { data } = catalog.parse(await gateway("/v1/models"));
		const ids = new Set(data.map((x) => x.id));
		available = expected.filter(
			(x) => ids.has(x) && alias.safeParse(x).success,
		);
		if (available.length === expected.length) break;
	}
	return {
		available,
		selected: selected ?? [],
		accounts: providers.map((x) => ({
			provider: x.prefix,
			models: x.models.map((m) => m.name),
		})),
	};
}

// One app instance owns this private gateway. Serialize v8's whole-list writes.
let writing = false;
export async function updateAdmin(input: z.infer<typeof command>) {
	if (writing) return 409;
	writing = true;
	try {
		if (input.action === "save") {
			if (input.models.length) {
				const { available } = await readAdmin();
				if (input.models.some((x) => !available.includes(x))) return 400;
			}
			await saveChatSettings(input.models);
			return 200;
		}
		const selected = await chatSettings();
		if (selected?.some((x) => x.startsWith(`${input.provider}/`))) return 409;
		// Refuse to overwrite groups not owned by this single-account setup.
		await accounts(input.provider);
		const list = [];
		if (input.action === "connect")
			list.push({
				...(input.provider === "xkiro" ? { name: input.provider } : {}),
				prefix: input.provider,
				"base-url": urls[input.provider],
				keys: [{ "api-key": input.key }],
				models: input.models.map((name) => ({ name })),
			});
		await gateway(endpoints[input.provider], list);
		return 200;
	} finally {
		writing = false;
	}
}
