import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { GET, POST, DELETE } from "../../src/app/api/admin/ai/route";
import {
	chatSettings,
	selectedModels,
} from "../../src/features/ai/admin-settings";
import {
	createOperatorSessionCookie,
	verifyOperatorSessionCookie,
} from "../../src/features/releases/authorization";

const origin = "https://ecom.test";
const file = {
	name: "codex-qa@example.invalid.json",
	provider: "codex",
	type: "codex",
	source: "file",
	disabled: false,
	email: "qa@example.invalid",
	access_token: "private-qa-token",
};
function req(method: string, payload?: unknown, cookie = "", site = origin) {
	return new Request(`${origin}/api/admin/ai`, {
		method,
		headers: { cookie, origin: site, "Content-Type": "application/json" },
		body: payload === undefined ? undefined : JSON.stringify(payload),
	});
}

test("model routing rejects repeated aliases and more than three fallbacks", () => {
	const models = ["codex/one", "xkiro/two", "codex/three", "xkiro/four"];
	expect(selectedModels.safeParse([...models, "codex/five"]).success).toBe(
		false,
	);
	expect(
		selectedModels.safeParse([models[0], models[1], models[0]]).success,
	).toBe(false);
});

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
	let xkiro: { models: { name: string }[] }[] = [];
	let linked = false;
	let prefixed = false;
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
					: xkiro.flatMap((p) =>
							p.models.map((m) => ({ id: `xkiro/${m.name}` })),
						);
				if (linked && prefixed)
					data.push({ id: "codex/qa-alt" }, { id: "codex/qa-last" });
				stale = false;
				return Response.json({ data });
			}
			if (r.headers.get("authorization") !== "Bearer qa-management")
				return new Response(null, { status: 403 });
			if (path === "/v8/management/credentials")
				return Response.json({ files: linked ? [file] : [] });
			if (path === "/v8/management/config/api-keys/codex" && r.method === "GET")
				return Response.json([]);
			if (path !== "/v8/management/config/api-keys/openai-compatibility")
				return new Response(null, { status: 404 });
			if (r.method === "PUT") {
				xkiro = (await r.json()) as typeof xkiro;
				stale = true;
				return Response.json({ status: "ok" });
			}
			return Response.json(xkiro);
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
			models: ["qa-test", "qa-next"],
		};
		expect((await send({ ...account, url: "https://other.test" })).status).toBe(
			400,
		);
		const result = await send(account);
		expect(result.status).toBe(200);
		expect(result.headers.get("cache-control")).toContain("no-store");
		expect(xkiro).toMatchObject([
			{
				prefix: "xkiro",
				"base-url": "https://api.xkiro.com/v1",
				keys: [{ "api-key": account.key }],
			},
		]);
		const text = await (await GET(req("GET", undefined, cookie))).text();
		for (const secret of [token, account.key, "qa-client", "qa-management"])
			expect(text).not.toContain(secret);
		expect(JSON.parse(text).available).toEqual(
			account.models.map((m) => `xkiro/${m}`),
		);
		expect(
			(await send({ ...account, provider: "codex", models: ["qa-alt"] }))
				.status,
		).toBe(400);
		linked = true;
		prefixed = true;
		expect((await send({ ...account, models: ["xkiro/qa-test"] })).status).toBe(
			400,
		);
		const order = ["xkiro/qa-test", "codex/qa-alt"];
		expect((await send({ action: "save", models: order })).status).toBe(200);
		expect(await chatSettings()).toEqual(order);
		const chain = ["codex/qa-last", ...order, "xkiro/qa-next"];
		expect((await send({ action: "save", models: chain })).status).toBe(200);
		expect(
			(await send({ action: "save", models: [...order, "codex/missing"] }))
				.status,
		).toBe(400);
		expect(await chatSettings()).toEqual(chain);
		expect(
			(await (await GET(req("GET", undefined, cookie))).json()).selected,
		).toEqual(chain);
		expect(
			(await send({ action: "disconnect", provider: "xkiro" })).status,
		).toBe(409);
		expect((await send({ action: "save", models: [] })).status).toBe(200);
		expect(
			(await send({ action: "disconnect", provider: "xkiro" })).status,
		).toBe(200);
		expect(xkiro).toHaveLength(0);
		expect(linked).toBe(true);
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
