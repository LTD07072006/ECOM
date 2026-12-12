import { expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GET, POST } from "../../src/app/api/admin/ai/route";
import { createOperatorSessionCookie } from "../../src/features/releases/authorization";

const origin = "https://ecom.test";
const callback = "http://localhost:1455/auth/callback";
const state = "1234567890abcdef1234567890abcdef";
const url = `https://auth.openai.com/oauth/authorize?state=${state}&redirect_uri=${encodeURIComponent(callback)}&code_challenge_method=S256&code_challenge=qa&response_type=code`;
test("Codex OAuth binds the callback to the steward session and only exposes registered aliases", async () => {
	const name = "codex-qa@example.invalid.json";
	const events: string[] = [];
	let linked = false;
	let prefixed = false;
	let submitted = false;
	let badUrl = true;
	let polls = 0;
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		async fetch(r) {
			const u = new URL(r.url);
			if (
				u.pathname === "/v1/models" &&
				r.headers.get("authorization") === "Bearer qa-client"
			)
				return Response.json({
					data: prefixed
						? [{ id: "codex/test-model" }, { id: "other/test" }]
						: [],
				});
			if (r.headers.get("authorization") !== "Bearer qa-management")
				return new Response(null, { status: 403 });
			const path = u.pathname.replace(/^\/v8\/management/, "");
			events.push(`${r.method} ${path}`);
			if (path === "/credentials" && r.method === "GET")
				return Response.json({
					files: [
						{ provider: "other", name: "ignore.json" },
						...(linked
							? [
									{
										provider: "codex",
										source: "file",
										name,
										disabled: false,
										email: "qa@example.invalid",
										access_token: "secret-access",
									},
								]
							: []),
					],
				});
			if (
				path === "/config/api-keys/openai-compatibility" ||
				path === "/config/api-keys/codex"
			)
				return Response.json({ error: "not_found" }, { status: 404 });
			if (
				path === "/oauth/auth-url" &&
				u.searchParams.get("provider") === "codex"
			)
				return Response.json({
					url: badUrl ? url.replace("auth.openai.com", "wrong.invalid") : url,
					state,
					status: "ok",
					secret: "private",
				});
			if (
				path === "/oauth/session" &&
				r.method === "DELETE" &&
				u.searchParams.get("state") === state
			)
				return Response.json({ error: "not_found" }, { status: 404 });
			if (path === "/oauth/callback" && r.method === "POST") {
				const body = (await r.json()) as Record<string, string>;
				if (body.code === "expired") return Response.json({ status: "ok" });
				if (
					body.code === "one-time" &&
					body.state === state &&
					body.provider === "codex"
				)
					submitted = true;
				return Response.json({ status: "ok", access_token: "secret-access" });
			}
			if (path === "/oauth/status" && u.searchParams.get("state") === state) {
				if (!submitted) return Response.json({ status: "error" });
				linked = ++polls >= 2;
				return Response.json({ status: linked ? "ok" : "wait" });
			}
			if (path === "/credentials/fields" && r.method === "PATCH") {
				const body = (await r.json()) as Record<string, string>;
				prefixed = linked && body.name === name && body.prefix === "codex";
				return Response.json({ status: "ok" });
			}
			if (
				path === "/credentials" &&
				r.method === "DELETE" &&
				u.searchParams.get("name") === name
			) {
				linked = false;
				return Response.json({ status: "ok" });
			}
			return new Response(null, { status: 400 });
		},
	});
	const dir = await mkdtemp(join(tmpdir(), "ecom-oauth-"));
	const random = () => randomBytes(32).toString("base64url");
	const env = {
		ECOM_OPERATORS: JSON.stringify([
			{ id: "ops", role: "steward", token: random() },
		]),
		DATABASE_URL: "",
		ECOM_AI_SETTINGS_DIR: dir,
		ECOM_AI_PROVIDER_URLS: "",
		ECOM_TRUSTED_PROXY_TOKEN: random(),
		CLIPROXY_BASE_URL: `http://127.0.0.1:${server.port}/v1`,
		CLIPROXY_API_KEY: "qa-client",
		CLIPROXY_MANAGEMENT_KEY: "qa-management",
	};
	const old = new Map(Object.keys(env).map((k) => [k, process.env[k]]));
	try {
		Object.assign(process.env, env);
		const cookie = () =>
			`ecom_ai_session=${createOperatorSessionCookie({ actor: "ops", role: "steward" }, Date.now(), "ai")?.value}`;
		const own = cookie();
		const request = (body?: unknown, session = own) => {
			const method = body ? "POST" : "GET";
			return (body ? POST : GET)(
				new Request(`${origin}/api/admin/ai`, {
					method,
					headers: {
						origin,
						cookie: session,
						"Content-Type": "application/json",
						"x-ecom-ingress-token": env.ECOM_TRUSTED_PROXY_TOKEN,
						"x-ecom-client-ip": "192.0.2.11",
					},
					body: JSON.stringify(body),
				}),
			);
		};
		const start = { action: "codex-start" };
		const cancel = { action: "codex-cancel" };
		const finish = {
			action: "codex-finish",
			redirectUrl: `${callback}?state=${state}&code=one-time`,
		};
		expect((await request(start, "")).status).toBe(401);
		expect((await request(start)).status).toBe(503);
		badUrl = false;
		expect(await (await request(start)).json()).toEqual({ url });
		expect((await request(cancel)).status).toBe(200);
		expect(events).toContain("DELETE /oauth/session");
		expect((await request(finish)).status).toBe(410);
		expect((await request(start)).status).toBe(200);
		expect((await request(finish, cookie())).status).toBe(400);
		for (const redirectUrl of [
			finish.redirectUrl.replace(state, "other"),
			finish.redirectUrl.replace("localhost", "wrong.invalid"),
			`${finish.redirectUrl}&code=duplicate`,
		])
			expect((await request({ ...finish, redirectUrl })).status).toBe(400);
		expect(submitted).toBe(false);
		expect(
			(
				await request({
					...finish,
					redirectUrl: finish.redirectUrl.replace("one-time", "expired"),
				})
			).status,
		).toBe(410);
		expect((await request(start)).status).toBe(200);
		expect(await (await request(finish)).json()).toEqual({ ok: true });
		expect(prefixed).toBe(true);
		expect(polls).toBe(2);
		expect((await request(finish)).status).toBe(410);
		expect(await (await request()).json()).toEqual({
			approvedBaseUrls: [],
			accounts: [{ provider: "codex", models: ["test-model"] }],
			available: ["codex/test-model"],
			selected: [],
		});
		expect(
			(await request({ action: "disconnect", provider: "codex" })).status,
		).toBe(200);
		expect(linked).toBe(false);
	} finally {
		server.stop(true);
		for (const [k, v] of old)
			if (v === undefined) delete process.env[k];
			else process.env[k] = v;
		await rm(dir, { recursive: true, force: true });
	}
});
