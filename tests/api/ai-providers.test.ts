import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	command,
	readAdmin,
	updateAdmin,
} from "../../src/features/ai/admin-gateway";
import { chatSettings } from "../../src/features/ai/admin-settings";

test("provider changes preserve other groups, enforce approved URLs and never return keys", async () => {
	const dir = await mkdtemp(join(tmpdir(), "ai-providers-"));
	const baseUrl = "https://gateway.example/v1";
	const path = "/v8/management/config/api-keys/openai-compatibility";
	type Group = {
		name: string;
		prefix: string;
		keys: { "api-key": string }[];
		models: { name: string }[];
	};
	let groups: Group[] = [];
	const server = Bun.serve({
		port: 0,
		hostname: "127.0.0.1",
		async fetch(r) {
			const route = new URL(r.url).pathname;
			if (route === "/v1/models")
				return Response.json({
					data: groups.flatMap((g) =>
						g.models.map((m) => ({ id: `${g.prefix}/${m.name}` })),
					),
				});
			if (route === "/v8/management/credentials")
				return Response.json({ files: [] });
			if (route === "/v8/management/config/api-keys/codex")
				return Response.json([]);
			if (route !== path) return new Response(null, { status: 404 });
			if (r.method === "PUT") groups = (await r.json()) as Group[];
			return Response.json(groups);
		},
	});
	const env = {
		ECOM_AI_SETTINGS_DIR: dir,
		CLIPROXY_MANAGEMENT_KEY: "mock",
		CLIPROXY_API_KEY: "mock",
		CLIPROXY_BASE_URL: `http://127.0.0.1:${server.port}/v1`,
		ECOM_AI_PROVIDER_URLS: baseUrl,
	};
	const old = new Map(Object.keys(env).map((k) => [k, process.env[k]]));
	try {
		Object.assign(process.env, env);
		const send = (input: unknown) => updateAdmin(command.parse(input), "test");
		const xkiro = {
			action: "connect",
			provider: "xkiro",
			key: "fictional-key-a",
			models: ["qa-model"],
		};
		const custom = {
			...xkiro,
			provider: "custom-lab",
			baseUrl,
			key: "fictional-key-b",
			extraKeys: ["fictional-key-c"],
		};
		expect(await send(xkiro)).toBe(200);
		const original = groups[0];
		expect(
			await send({ ...custom, baseUrl: "https://unapproved.example/v1" }),
		).toBe(400);
		expect(await send({ ...custom, extraKeys: [custom.key] })).toBe(400);
		expect(await send(custom)).toBe(200);
		expect(groups[0]).toEqual(original);
		expect(groups[1].keys).toHaveLength(2);
		expect(await send({ ...custom, provider: "custom-duplicate" })).toBe(409);
		const models = ["custom-lab/qa-model", "xkiro/qa-model"];
		expect(await send({ action: "save", models })).toBe(200);
		expect(await chatSettings()).toEqual(models);
		process.env.ECOM_AI_PROVIDER_URLS = "";
		expect(await chatSettings()).toEqual(["xkiro/qa-model"]);
		expect((await readAdmin()).selected).toEqual(models);
		expect((await readAdmin()).available).toEqual(["xkiro/qa-model"]);
		expect(await send({ action: "save", models })).toBe(400);
		process.env.ECOM_AI_PROVIDER_URLS = baseUrl;
		const append = {
			action: "add-key",
			provider: custom.provider,
			key: "fictional-key-d",
		};
		expect(await send(append)).toBe(200);
		expect(await send(append)).toBe(400);
		expect(
			await send({ ...append, provider: "xkiro", key: "fictional-key-e" }),
		).toBe(200);
		const view = await readAdmin();
		expect(JSON.stringify(view)).not.toContain("fictional-key");
		expect(view.accounts).toMatchObject([
			{ provider: "xkiro", keyCount: 2 },
			{ provider: custom.provider, keyCount: 3, baseUrl },
		]);
		expect(
			await send({ action: "disconnect", provider: custom.provider }),
		).toBe(409);
		for (let i = 3; i < 8; i++)
			expect(await send({ ...append, key: `fixture-key-${i}` })).toBe(200);
		expect(await send({ ...append, key: "fixture-key-over-limit" })).toBe(400);
		expect(groups[1].keys).toHaveLength(8);
		expect(await send({ action: "save", models: [] })).toBe(200);
		expect(await send({ ...custom, baseUrl: "https://other.example/v1" })).toBe(
			400,
		);
		expect(
			await send({ action: "disconnect", provider: custom.provider }),
		).toBe(200);
		expect(groups).toHaveLength(1);
		expect(groups[0].keys.map((k) => k["api-key"])).toEqual([
			xkiro.key,
			"fictional-key-e",
		]);
		groups[0].models.push({ name: "custom-partner/demo" });
		expect((await readAdmin()).available).toContain(
			"xkiro/custom-partner/demo",
		);
		groups[0].name = "unmanaged";
		await expect(send(xkiro)).rejects.toThrow();
		expect(groups[0].name).toBe("unmanaged");
	} finally {
		server.stop(true);
		for (const [key, value] of old)
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		await rm(dir, { recursive: true, force: true });
	}
});
