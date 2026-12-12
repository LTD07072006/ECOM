import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import {
	alias,
	approvedBaseUrls,
	chatSettings,
	saveChatSettings,
	selectedModels,
} from "./admin-settings";
import { DEFAULT_XKIRO_BASE_URL, resolveClipProxyBaseUrl } from "./client";

const oauthProvider = z.string().regex(/^codex(?:-[a-z][a-z0-9-]{0,23})?$/);
const apiProvider = z.string().regex(/^(?:xkiro|custom-[a-z][a-z0-9-]{0,23})$/);
const apiKey = z
	.string()
	.trim()
	.regex(/^[\x21-\x7e]{12,512}$/);
const id = z
	.string()
	.regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{1,109}$/)
	.refine((x) => !/^(codex|xkiro)\//i.test(x))
	.refine((x) => !x.split("/").some((s) => !s || s === "." || s === ".."));
const models = z
	.array(id.refine((x) => !/^(?:custom|codex)-[a-z][a-z0-9-]{0,23}\//i.test(x)))
	.min(1)
	.max(30)
	.refine((xs) => new Set(xs).size === xs.length);
export const command = z.discriminatedUnion("action", [
	z.strictObject({ action: z.literal("save"), models: selectedModels }),
	z.strictObject({
		action: z.literal("connect"),
		provider: apiProvider,
		baseUrl: z.string().max(256).optional(),
		key: apiKey,
		extraKeys: z.array(apiKey).max(7).optional(),
		models,
	}),
	z.strictObject({
		action: z.literal("add-key"),
		provider: apiProvider,
		key: apiKey,
	}),
	z.strictObject({
		action: z.literal("disconnect"),
		provider: z.union([oauthProvider, apiProvider]),
	}),
	z.strictObject({
		action: z.literal("codex-start"),
		provider: oauthProvider.default("codex"),
	}),
	z.strictObject({ action: z.literal("codex-cancel") }),
	z.strictObject({
		action: z.literal("codex-finish"),
		redirectUrl: z.string().trim().max(4096),
	}),
]);
const apiPath = "/config/api-keys/openai-compatibility";
const group = z
	.strictObject({
		name: apiProvider,
		prefix: apiProvider,
		"base-url": z.string(),
		keys: z
			.array(
				z
					.strictObject({
						"api-key": apiKey,
						auth_index: z.string().optional(),
					})
					.transform((k) => ({ "api-key": k["api-key"] })),
			)
			.min(1)
			.max(8),
		models: z
			.array(z.strictObject({ name: id }))
			.min(1)
			.max(30),
	})
	.refine(
		(g) =>
			g.name === g.prefix &&
			(g.name !== "xkiro" || g["base-url"] === DEFAULT_XKIRO_BASE_URL),
	);

async function gateway(path: string, method = "GET", body?: unknown) {
	const base = resolveClipProxyBaseUrl();
	if (!base.endsWith("/v1")) throw new Error("Invalid gateway path");
	const catalog = path === "/v1/models";
	const key = catalog
		? process.env.CLIPROXY_API_KEY
		: process.env.CLIPROXY_MANAGEMENT_KEY;
	if (!key) throw new Error("Missing gateway credential");
	const response = await fetch(
		base.slice(0, -3) + (catalog ? "" : "/v8/management") + path,
		{
			method,
			cache: "no-store",
			redirect: "error",
			signal: AbortSignal.timeout(5000),
			headers: {
				Authorization: `Bearer ${key}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify(body),
		},
	);
	if (
		response.status === 404 &&
		path.startsWith("/config/api-keys/") &&
		method === "GET" &&
		(await response.json()).error === "not_found"
	)
		return [];
	if (
		response.status === 404 &&
		method === "DELETE" &&
		path.startsWith("/oauth/session?")
	)
		return null;
	if (!response.ok) throw new Error("Gateway unavailable");
	return response.json() as Promise<unknown>;
}

async function apiGroups() {
	return z
		.array(group)
		.refine((gs) => new Set(gs.map((g) => g.name)).size === gs.length)
		.parse(await gateway(apiPath));
}

async function updateApiGroup(
	input: Extract<
		z.infer<typeof command>,
		{ action: "connect" | "add-key" | "disconnect" }
	>,
) {
	const groups = await apiGroups();
	const current = groups.find((g) => g.name === input.provider);
	if (input.action === "disconnect") {
		if (!current) return 400;
		await gateway(
			apiPath,
			"PUT",
			groups.filter((g) => g !== current),
		);
		return 200;
	}
	const base =
		current?.["base-url"] ??
		(input.provider === "xkiro"
			? DEFAULT_XKIRO_BASE_URL
			: input.action === "connect"
				? input.baseUrl
				: undefined);
	if (
		!base ||
		(input.provider !== "xkiro" && !approvedBaseUrls().includes(base))
	)
		return 400;
	if (input.action === "add-key") {
		if (
			!current ||
			current.keys.length >= 8 ||
			current.keys.some((k) => k["api-key"] === input.key)
		)
			return 400;
		current.keys.push({ "api-key": input.key });
	} else {
		if (input.baseUrl !== undefined && (current || input.provider === "xkiro"))
			return 400;
		if (
			input.provider !== "xkiro" &&
			!current &&
			groups.some((g) => g["base-url"] === base)
		)
			return 409;
		const keys = [input.key, ...(input.extraKeys ?? [])];
		if (new Set(keys).size !== keys.length) return 400;
		const entry = {
			name: input.provider,
			prefix: input.provider,
			"base-url": base,
			keys: keys.map((key) => ({ "api-key": key })),
			models: input.models.map((name) => ({ name })),
		};
		if (current) groups[groups.indexOf(current)] = entry;
		else groups.push(entry);
	}
	await gateway(apiPath, "PUT", groups);
	return 200;
}

// Never mix OAuth with legacy API-key routing, or guess which file to remove.
async function codexFiles() {
	const [legacy, result] = await Promise.all([
		gateway("/config/api-keys/codex"),
		gateway("/credentials"),
	]);
	z.array(z.unknown()).max(0).parse(legacy);
	const { files } = z
		.object({
			files: z.array(
				z.object({
					provider: z.string(),
					source: z.string().optional(),
					name: z.string().optional(),
					note: z.string().optional(),
					disabled: z.boolean().optional(),
				}),
			),
		})
		.parse(result);
	return files
		.filter((f) => f.provider === "codex")
		.map((file) => {
			if (
				file.source !== "file" ||
				!file.name ||
				!/^codex-[^/\\\p{Cc}]+\.json$/u.test(file.name)
			)
				throw new Error("Unexpected Codex credential");
			// v8 /credentials omits prefix. Keep the same non-secret alias in its note.
			const provider = file.note
				? oauthProvider.parse(
						file.note.startsWith("ecom:") ? file.note.slice(5) : "",
					)
				: "codex";
			return { name: file.name, provider, disabled: file.disabled };
		});
}

async function codexAccounts() {
	const files = await codexFiles();
	if (new Set(files.map((f) => f.provider)).size !== files.length)
		throw new Error("Ambiguous Codex aliases");
	return files;
}

export async function readAdmin() {
	const [codex, groups, selected] = await Promise.all([
		codexAccounts(),
		apiGroups(),
		chatSettings(true),
	]);
	const approved = approvedBaseUrls();
	const expected = groups
		.filter((g) => g.name === "xkiro" || approved.includes(g["base-url"]))
		.flatMap((g) => g.models.map((m) => `${g.name}/${m.name}`));
	const catalog = z.object({ data: z.array(z.object({ id: z.string() })) });
	let available: string[] = [];
	let codexModels: string[] = [];
	// CLIProxyAPI reloads its model registry asynchronously after each write.
	for (const wait of [0, 200, 400]) {
		if (wait) await delay(wait);
		const { data } = catalog.parse(await gateway("/v1/models"));
		const ids = new Set(
			data.map((x) => x.id).filter((x) => alias.safeParse(x).success),
		);
		const active = codex.filter((f) => !f.disabled);
		codexModels = [...ids].filter((id) =>
			active.some((f) => id.startsWith(`${f.provider}/`)),
		);
		const ready = expected.filter((x) => ids.has(x));
		available = [...codexModels, ...ready];
		if (
			ready.length === expected.length &&
			active.every((f) =>
				codexModels.some((m) => m.startsWith(`${f.provider}/`)),
			)
		)
			break;
	}
	const accounts = [];
	for (const { provider } of codex)
		accounts.push({
			provider,
			models: codexModels
				.filter((m) => m.startsWith(`${provider}/`))
				.map((m) => m.slice(provider.length + 1)),
		});
	for (const g of groups)
		accounts.push({
			provider: g.name,
			models: g.models.map((m) => m.name),
			keyCount: g.keys.length,
			...(g.name !== "xkiro" && approved.includes(g["base-url"])
				? { baseUrl: g["base-url"] }
				: {}),
		});
	return {
		available,
		selected: selected ?? [],
		accounts,
		approvedBaseUrls: approved,
	};
}

const callback = "http://localhost:1455/auth/callback";
const login = z.object({
	status: z.literal("ok"),
	state: z.string().regex(/^[a-f0-9]{32}$/),
	url: z.string().url(),
});
// The dedicated gateway owns PKCE. Keep only one five-minute, session-bound attempt.
let pending:
	| { jti: string; state: string; expires: number; provider: string }
	| undefined;
async function startCodex(jti: string, provider: string) {
	if (pending) {
		if (pending.expires > Date.now() && pending.jti !== jti) return 409;
		await cancelCodex(pending.jti);
	}
	if ((await codexAccounts()).some((f) => f.provider === provider)) return 409;
	const result = login.parse(await gateway("/oauth/auth-url?provider=codex"));
	const url = new URL(result.url);
	const q = url.searchParams;
	if (
		url.origin !== "https://auth.openai.com" ||
		url.username ||
		url.password ||
		url.pathname !== "/oauth/authorize" ||
		url.hash ||
		q.get("state") !== result.state ||
		q.get("redirect_uri") !== callback ||
		q.getAll("redirect_uri").length !== 1 ||
		q.get("response_type") !== "code" ||
		q.get("code_challenge_method") !== "S256" ||
		!q.get("code_challenge")
	)
		throw new Error("Invalid Codex authorization URL");
	pending = {
		jti,
		provider,
		state: result.state,
		expires: Date.now() + 300000,
	};
	return { url: url.href };
}
export async function cancelCodex(jti: string) {
	if (pending?.jti !== jti) return;
	const { state } = pending;
	pending = undefined;
	await gateway(`/oauth/session?state=${state}`, "DELETE");
}
async function removeCodexFile(name: string) {
	await gateway(`/credentials?name=${encodeURIComponent(name)}`, "DELETE");
}

async function finishCodex(jti: string, redirectUrl: string) {
	if (!pending || pending.expires <= Date.now()) return 410;
	if (pending.jti !== jti || !redirectUrl.startsWith(`${callback}?`))
		return 400;
	const { state, provider } = pending;
	const url = new URL(redirectUrl);
	const q = url.searchParams;
	const code = q.get("code");
	if (
		url.hash ||
		q.has("error") ||
		q.getAll("state").length !== 1 ||
		q.get("state") !== state ||
		q.getAll("code").length !== 1 ||
		!code ||
		!/^[\x21-\x7e]+$/.test(code)
	)
		return 400;
	const before = await codexAccounts();
	if (before.some((f) => f.provider === provider)) return 409;
	pending = undefined;
	// Never fetch the submitted URL. Send only the verified fields to the gateway.
	await gateway("/oauth/callback", "POST", { provider: "codex", state, code });
	const deadline = Date.now() + 20000;
	do {
		await delay(500);
		const { status } = z
			.object({ status: z.enum(["ok", "wait", "error"]) })
			.parse(await gateway(`/oauth/status?state=${state}`));
		if (status === "error") return 410;
		if (status === "wait") continue;
		const files = await codexFiles();
		const added = files.filter(
			(f) => !before.some((old) => old.name === f.name),
		);
		if (!added.length) return 409;
		if (
			added.length !== 1 ||
			files.length !== before.length + 1 ||
			added[0].disabled
		)
			return 503;
		const [file] = added;
		try {
			await gateway("/credentials/fields", "PATCH", {
				name: file.name,
				prefix: provider,
				note: `ecom:${provider}`,
			});
		} catch (error) {
			// Only this newly created file can be rolled back. An unmarked second
			// credential would collide with a legacy account on the next read.
			await removeCodexFile(file.name);
			throw error;
		}
		return 200;
	} while (Date.now() < deadline);
	return 503;
}

// A single app instance owns the gateway. Serialize changes across steward sessions.
let writing = false;
export async function updateAdmin(input: z.infer<typeof command>, jti: string) {
	if (writing) return 409;
	writing = true;
	try {
		if (input.action === "save") {
			const endpoints: Record<string, string> = {};
			if (input.models.length) {
				const { available, accounts } = await readAdmin();
				if (input.models.some((x) => !available.includes(x))) return 400;
				for (const account of accounts) {
					if (
						"baseUrl" in account &&
						account.baseUrl &&
						input.models.some((m) => m.startsWith(`${account.provider}/`))
					)
						endpoints[account.provider] = account.baseUrl;
				}
			}
			await saveChatSettings(input.models, endpoints);
			return 200;
		}
		if (input.action === "codex-cancel") {
			await cancelCodex(jti);
			return 200;
		}
		if (input.action === "codex-finish")
			return await finishCodex(jti, input.redirectUrl);
		const selected = await chatSettings(true);
		const { provider } = input;
		if (
			input.action !== "add-key" &&
			selected?.some((x) => x.startsWith(`${provider}/`))
		)
			return 409;
		if (input.action === "codex-start") return await startCodex(jti, provider);
		if (oauthProvider.safeParse(provider).success) {
			const file = (await codexAccounts()).find((f) => f.provider === provider);
			if (!file) return 400;
			await removeCodexFile(file.name);
			return 200;
		}
		return await updateApiGroup(input);
	} finally {
		writing = false;
	}
}
