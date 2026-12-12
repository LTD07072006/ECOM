import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	command,
	readAdmin,
	updateAdmin,
} from "../../src/features/ai/admin-gateway";

test("a named OAuth account never replaces or removes the first account", async () => {
	const dir = await mkdtemp(join(tmpdir(), "ai-accounts-"));
	const state = "a".repeat(32);
	const callback = "http://localhost:1455/auth/callback";
	const first = {
		provider: "codex",
		source: "file",
		name: "codex-first@example.invalid.json",
	};
	const second = {
		...first,
		name: "codex-second@example.invalid.json",
		note: "",
	};
	let files = [first];
	let failPatch = true;
	const changes: string[] = [];
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		async fetch(r) {
			const u = new URL(r.url);
			const path = u.pathname.replace(/^\/v8\/management/, "");
			if (path === "/v1/models")
				return Response.json({
					data: [
						{ id: "codex/same" },
						{ id: "codex-team/same" },
						{ id: "codex-unknown/same" },
					],
				});
			if (path.startsWith("/config/")) return Response.json([]);
			if (path === "/credentials" && r.method === "GET")
				return Response.json({ files });
			if (path === "/oauth/auth-url")
				return Response.json({
					status: "ok",
					state,
					url: `https://auth.openai.com/oauth/authorize?state=${state}&response_type=code&code_challenge=fixture&code_challenge_method=S256&redirect_uri=${encodeURIComponent(callback)}`,
				});
			if (path === "/oauth/callback") {
				files = [second, first];
				return Response.json({ status: "ok" });
			}
			if (path === "/oauth/status") return Response.json({ status: "ok" });
			if (path === "/credentials/fields") {
				if (failPatch) return new Response(null, { status: 503 });
				const body = (await r.json()) as Record<string, string>;
				changes.push(body.name, body.prefix);
				second.note = body.note;
				return Response.json({ status: "ok" });
			}
			if (path === "/credentials" && r.method === "DELETE") {
				const name = u.searchParams.get("name");
				changes.push(String(name));
				files = files.filter((f) => f.name !== name);
				return Response.json({ status: "ok" });
			}
			return new Response(null, { status: 404 });
		},
	});
	const env = {
		ECOM_AI_SETTINGS_DIR: dir,
		CLIPROXY_BASE_URL: `http://127.0.0.1:${server.port}/v1`,
		CLIPROXY_API_KEY: "qa",
		CLIPROXY_MANAGEMENT_KEY: "qa-admin",
	};
	const old = new Map(Object.keys(env).map((k) => [k, process.env[k]]));
	try {
		Object.assign(process.env, env);
		const send = (body: unknown) => updateAdmin(command.parse(body), "steward");
		const start = { action: "codex-start", provider: "codex-team" };
		const finish = {
			action: "codex-finish",
			redirectUrl: `${callback}?state=${state}&code=test`,
		};
		expect(await send({ action: "save", models: ["codex/same"] })).toBe(200);
		expect(await send(start)).toHaveProperty("url");
		await expect(send(finish)).rejects.toThrow();
		expect(files).toEqual([first]);
		expect(changes.splice(0)).toEqual([second.name]);
		expect((await readAdmin()).available).toEqual(["codex/same"]);
		failPatch = false;
		expect(await send(start)).toHaveProperty("url");
		expect(await send(finish)).toBe(200);
		expect(changes).toEqual([second.name, "codex-team"]);
		const view = await readAdmin();
		expect(view.available.sort()).toEqual(["codex-team/same", "codex/same"]);
		expect(JSON.stringify(view)).not.toContain("@example");
		expect(await send(start)).toBe(409);
		expect(await send({ ...start, provider: "codex-another" })).toHaveProperty(
			"url",
		);
		expect(await send(finish)).toBe(409);
		expect(await send({ action: "disconnect", provider: "codex" })).toBe(409);
		expect(await send({ action: "disconnect", provider: "codex-team" })).toBe(
			200,
		);
		expect(changes).toEqual([second.name, "codex-team", second.name]);
		expect((await readAdmin()).available).toEqual(["codex/same"]);
	} finally {
		server.stop(true);
		for (const [k, v] of old)
			if (v === undefined) delete process.env[k];
			else process.env[k] = v;
		await rm(dir, { recursive: true, force: true });
	}
});
