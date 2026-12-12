import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { GET, POST, DELETE } from "../../src/app/api/admin/ai/route";
import { chatSettings } from "../../src/features/ai/admin-settings";
import {
	createOperatorSessionCookie,
	verifyOperatorSessionCookie,
} from "../../src/features/releases/authorization";

const origin = "https://ecom.test";
function req(method: string, payload?: unknown, cookie = "", site = origin) {
	return new Request(`${origin}/api/admin/ai`, {
		method,
		headers: { cookie, origin: site, "Content-Type": "application/json" },
		body: payload === undefined ? undefined : JSON.stringify(payload),
	});
}

test("AI administration: only the steward can edit the isolated gateway; no key is returned", async () => {
	const dir = await mkdtemp(join(tmpdir(), "ai-admin-"));
	const token = randomBytes(32).toString("base64url");
	const reviewer = randomBytes(32).toString("base64url");
	const env = {
		ECOM_OPERATORS: JSON.stringify([
			{ id: "ops", role: "steward", token },
			{ id: "rev", role: "reviewer", token: reviewer },
		]),
		ECOM_AI_SETTINGS_DIR: dir,
		CLIPROXY_MANAGEMENT_KEY: "qa-management",
		CLIPROXY_API_KEY: "qa-client",
		ECOM_TRUSTED_PROXY_TOKEN: "",
		DATABASE_URL: "",
		CLIPROXY_BASE_URL: "",
	};
	const old = new Map(Object.keys(env).map((k) => [k, process.env[k]]));
	const groups: Record<string, unknown[]> = {
		codex: [],
		"openai-compatibility": [],
	};
	let calls = 0;
	let stale = false;
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		async fetch(r) {
			calls++;
			const path = new URL(r.url).pathname;
			if (
				path === "/v1/models" &&
				r.headers.get("authorization") === "Bearer qa-client"
			) {
				const data = stale
					? []
					: Object.values(groups)
							.flat()
							.flatMap((item) => {
								const p = item as {
									prefix: string;
									models: { name: string }[];
								};
								return p.models.map((m) => ({ id: `${p.prefix}/${m.name}` }));
							});
				stale = false;
				return Response.json({ data });
			}
			const group = path.replace(/^\/v8\/management\/config\/api-keys\//, "");
			if (
				!Object.hasOwn(groups, group) ||
				r.headers.get("authorization") !== "Bearer qa-management"
			)
				return new Response(null, { status: 403 });
			if (r.method === "PUT") {
				groups[group] = (await r.json()) as unknown[];
				stale = true;
				return Response.json({ status: "ok" });
			}
			return Response.json(groups[group]);
		},
	});
	try {
		Object.assign(process.env, env, {
			CLIPROXY_BASE_URL: `http://127.0.0.1:${server.port}/v1`,
		});
		delete process.env.ECOM_AI_SETTINGS_DIR;
		expect((await GET(req("GET"))).status).toBe(503);
		process.env.ECOM_AI_SETTINGS_DIR = dir;
		expect(await chatSettings()).toEqual([]);
		expect((await GET(req("GET"))).status).toBe(401);
		const steward = { actor: "ops", role: "steward" } as const;
		const other = createOperatorSessionCookie(steward);
		expect(
			(await GET(req("GET", undefined, `ecom_ai_session=${other?.value}`)))
				.status,
		).toBe(401);
		const expired = createOperatorSessionCookie(
			steward,
			Date.now() - 901000,
			"ai",
		);
		expect(
			(await GET(req("GET", undefined, `ecom_ai_session=${expired?.value}`)))
				.status,
		).toBe(401);
		expect(
			(await POST(req("POST", { action: "login", token: reviewer }))).status,
		).toBe(403);
		expect(
			(
				await POST(
					req("POST", { action: "login", token }, "", "https://other.test"),
				)
			).status,
		).toBe(403);
		expect(calls).toBe(0);
		const login = await POST(req("POST", { action: "login", token }));
		expect(login.status).toBe(200);
		const header = login.headers.get("set-cookie") ?? "";
		expect(header).toContain("HttpOnly");
		expect(header).toContain("SameSite=Strict");
		expect(header).toContain("Path=/api/admin/ai;");
		expect(header).toContain("Max-Age=900");
		const cookie = header.split(";")[0];
		expect(cookie.startsWith("ecom_ai_session=")).toBe(true);
		expect(
			verifyOperatorSessionCookie(
				cookie.replace("ecom_ai_session=", "ecom_operator_session="),
			),
		).toBeNull();
		const send = (body: unknown) => POST(req("POST", body, cookie));
		expect(
			(await send({ action: "save", models: ["unapproved/model"] })).status,
		).toBe(400);
		expect(
			(await send({ action: "save", models: ["xkiro/not-available"] })).status,
		).toBe(400);
		const account = {
			action: "connect",
			provider: "xkiro",
			key: "example-qa-secret-not-a-real-api-key",
			models: ["qa-test"],
		};
		expect((await send({ ...account, url: "https://other.test" })).status).toBe(
			400,
		);
		const result = await send(account);
		expect(result.status).toBe(200);
		expect(result.headers.get("cache-control")).toContain("no-store");
		expect(groups["openai-compatibility"]).toMatchObject([
			{
				prefix: "xkiro",
				"base-url": "https://api.xkiro.com/v1",
				keys: [{ "api-key": account.key }],
			},
		]);
		const text = await (await GET(req("GET", undefined, cookie))).text();
		for (const secret of [token, account.key, "qa-client", "qa-management"])
			expect(text).not.toContain(secret);
		expect(JSON.parse(text).available).toEqual(["xkiro/qa-test"]);
		expect(
			(await send({ ...account, provider: "codex", models: ["qa-alt"] }))
				.status,
		).toBe(200);
		expect(groups.codex).toMatchObject([
			{
				prefix: "codex",
				"base-url": "https://api.openai.com/v1",
				models: [{ name: "qa-alt" }],
			},
		]);
		expect((await send({ ...account, models: ["xkiro/qa-test"] })).status).toBe(
			400,
		);
		const order = ["xkiro/qa-test", "codex/qa-alt"];
		expect((await send({ action: "save", models: order })).status).toBe(200);
		expect(await chatSettings()).toEqual(order);
		expect(
			(await send({ action: "disconnect", provider: "xkiro" })).status,
		).toBe(409);
		expect((await send({ action: "save", models: [] })).status).toBe(200);
		expect(
			(await send({ action: "disconnect", provider: "xkiro" })).status,
		).toBe(200);
		expect(groups["openai-compatibility"]).toHaveLength(0);
		expect(groups.codex[0]).toMatchObject({
			prefix: "codex",
			keys: [{ "api-key": account.key }],
		});
		await writeFile(join(dir, "chat.json"), "{corrupted");
		expect(await chatSettings()).toEqual([]);
		expect((await DELETE(req("DELETE", undefined, cookie))).status).toBe(200);
		expect((await GET(req("GET", undefined, cookie))).status).toBe(401);
	} finally {
		server.stop(true);
		for (const [k, v] of old)
			if (v === undefined) delete process.env[k];
			else process.env[k] = v;
		await rm(dir, { recursive: true, force: true });
	}
});
