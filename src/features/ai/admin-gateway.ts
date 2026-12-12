import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import {
	alias,
	chatSettings,
	saveChatSettings,
	selectedModels,
} from "./admin-settings";
import { DEFAULT_XKIRO_BASE_URL, resolveClipProxyBaseUrl } from "./client";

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
		provider: z.literal("xkiro"),
		key: z
			.string()
			.trim()
			.regex(/^[\x21-\x7e]{12,512}$/),
		models,
	}),
	z.strictObject({
		action: z.literal("disconnect"),
		provider: z.enum(["codex", "xkiro"]),
	}),
	z.strictObject({ action: z.literal("codex-start") }),
	z.strictObject({ action: z.literal("codex-cancel") }),
	z.strictObject({
		action: z.literal("codex-finish"),
		redirectUrl: z.string().trim().max(4096),
	}),
]);
const xkiroPath = "/config/api-keys/openai-compatibility";
const xkiroEntry = z.object({
	name: z.literal("xkiro"),
	prefix: z.literal("xkiro"),
	"base-url": z.literal(DEFAULT_XKIRO_BASE_URL),
	keys: z.array(z.object({ "api-key": z.string().min(1) })).length(1),
	models: z.array(z.object({ name: id })).min(1),
});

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

async function xkiroAccount() {
	return z
		.array(xkiroEntry)
		.max(1)
		.parse(await gateway(xkiroPath))[0];
}

// Never mix OAuth with legacy API-key routing, or guess which file to remove.
async function codexAccount() {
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
					disabled: z.boolean().optional(),
				}),
			),
		})
		.parse(result);
	const codex = files.filter((f) => f.provider === "codex");
	if (!codex.length) return null;
	const [file] = codex;
	if (
		codex.length !== 1 ||
		file.source !== "file" ||
		!file.name ||
		!/^codex-[^/\\\p{Cc}]+\.json$/u.test(file.name)
	)
		throw new Error("Unexpected Codex credential");
	return { name: file.name, disabled: file.disabled };
}

export async function readAdmin() {
	const [codex, xkiro, selected] = await Promise.all([
		codexAccount(),
		xkiroAccount(),
		chatSettings(),
	]);
	const expected = xkiro?.models.map((m) => `xkiro/${m.name}`) ?? [];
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
		codexModels =
			codex && !codex.disabled
				? [...ids].filter((x) => x.startsWith("codex/"))
				: [];
		const ready = expected.filter((x) => ids.has(x));
		available = [...codexModels, ...ready];
		if (
			ready.length === expected.length &&
			(!codex || codex.disabled || codexModels.length)
		)
			break;
	}
	const accounts = [];
	if (codex)
		accounts.push({
			provider: "codex",
			models: codexModels.map((m) => m.slice(6)),
		});
	if (xkiro)
		accounts.push({
			provider: "xkiro",
			models: xkiro.models.map((m) => m.name),
		});
	return { available, selected: selected ?? [], accounts };
}

const callback = "http://localhost:1455/auth/callback";
const login = z.object({
	status: z.literal("ok"),
	state: z.string().regex(/^[a-f0-9]{32}$/),
	url: z.string().url(),
});
// The dedicated gateway owns PKCE. Keep only one five-minute, session-bound attempt.
let pending: { jti: string; state: string; expires: number } | undefined;
async function startCodex(jti: string) {
	if (pending) {
		if (pending.expires > Date.now() && pending.jti !== jti) return 409;
		await cancelCodex(pending.jti);
	}
	if (await codexAccount()) return 409;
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
	pending = { jti, state: result.state, expires: Date.now() + 300000 };
	return { url: url.href };
}
export async function cancelCodex(jti: string) {
	if (pending?.jti !== jti) return;
	const { state } = pending;
	pending = undefined;
	await gateway(`/oauth/session?state=${state}`, "DELETE");
}
async function finishCodex(jti: string, redirectUrl: string) {
	if (!pending || pending.expires <= Date.now()) return 410;
	if (pending.jti !== jti || !redirectUrl.startsWith(`${callback}?`))
		return 400;
	const { state } = pending;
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
	if (await codexAccount()) return 409;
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
		const file = await codexAccount();
		if (!file || file.disabled) return 503;
		await gateway("/credentials/fields", "PATCH", {
			name: file.name,
			prefix: "codex",
		});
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
			if (input.models.length) {
				const { available } = await readAdmin();
				if (input.models.some((x) => !available.includes(x))) return 400;
			}
			await saveChatSettings(input.models);
			return 200;
		}
		if (input.action === "codex-cancel") {
			await cancelCodex(jti);
			return 200;
		}
		if (input.action === "codex-finish")
			return await finishCodex(jti, input.redirectUrl);
		const selected = await chatSettings();
		const provider = input.action === "codex-start" ? "codex" : input.provider;
		if (selected?.some((x) => x.startsWith(`${provider}/`))) return 409;
		if (input.action === "codex-start") return await startCodex(jti);
		if (input.provider === "codex") {
			const file = await codexAccount();
			if (!file) return 400;
			await gateway(
				`/credentials?name=${encodeURIComponent(file.name)}`,
				"DELETE",
			);
			return 200;
		}
		await xkiroAccount();
		const list =
			input.action === "connect"
				? [
						{
							name: "xkiro",
							prefix: "xkiro",
							"base-url": DEFAULT_XKIRO_BASE_URL,
							keys: [{ "api-key": input.key }],
							models: input.models.map((name) => ({ name })),
						},
					]
				: [];
		await gateway(xkiroPath, "PUT", list);
		return 200;
	} finally {
		writing = false;
	}
}
