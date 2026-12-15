import { expect, test } from "bun:test";
import { GET, POST } from "../../src/app/api/ai/chat/route";

test("POST /api/ai/chat rejects non-JSON requests with 415", async () => {
	const response = await POST(
		new Request("http://localhost/api/ai/chat", {
			method: "POST",
			headers: { "content-type": "text/plain" },
			body: "hello",
		}),
	);
	expect(response.status).toBe(415);
});

test("POST /api/ai/chat rejects unexpected query parameters, empty messages, >12 turns, and assistant final turn", async () => {
	const badQuery = await POST(
		new Request("http://localhost/api/ai/chat?debug=1", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				messages: [{ role: "user", content: "So sánh Hà Nội" }],
			}),
		}),
	);
	expect(badQuery.status).toBe(400);

	const emptyMsgs = await POST(
		new Request("http://localhost/api/ai/chat", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ messages: [] }),
		}),
	);
	expect(emptyMsgs.status).toBe(400);

	const assistantLast = await POST(
		new Request("http://localhost/api/ai/chat", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				messages: [
					{ role: "user", content: "Hà Nội" },
					{ role: "assistant", content: "Trả lời" },
				],
			}),
		}),
	);
	expect(assistantLast.status).toBe(400);

	const tooManyTurns = await POST(
		new Request("http://localhost/api/ai/chat", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				messages: Array.from({ length: 13 }, (_, idx) => ({
					role: idx % 2 === 0 ? "user" : "assistant",
					content: `Turn ${idx + 1}`,
				})),
			}),
		}),
	);
	expect(tooManyTurns.status).toBe(400);
});

test("POST /api/ai/chat rejects oversized payloads (>16 KB) with 413", async () => {
	const largeBody = JSON.stringify({
		messages: [{ role: "user", content: "a".repeat(900) }],
		padding: "x".repeat(17_000),
	});
	const response = await POST(
		new Request("http://localhost/api/ai/chat", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: largeBody,
		}),
	);
	expect(response.status).toBe(413);
});

test("direct GLM-5.3 streams for guests and signed-in users while private providers stay opt-in", async () => {
	const settings = {
		ECOM_PUBLIC_AI_CHAT: "0",
		ECOM_AI_CHAT_PROVIDER: "zai",
		ECOM_AI_CHAT_MODE: "hybrid",
		ECOM_AI_SETTINGS_DIR: "",
		ZAI_API_KEY: "mock-only",
		ECOM_OPERATORS: "",
		ECOM_REQUIRE_NAMED_OPERATORS: "0",
		RELEASE_REVIEWER_TOKEN: "r".repeat(48),
		RELEASE_STEWARD_TOKEN: "s".repeat(48),
	};
	const old = Object.keys(settings).map(
		(key) => [key, process.env[key]] as const,
	);
	const original = globalThis.fetch;
	const calls: unknown[] = [];
	const answer = "Thử thay bao bì trước và giữ nguyên giá bán.";
	const ask = (signedIn: boolean) =>
		POST(
			new Request("http://localhost/api/ai/chat", {
				method: "POST",
				headers: {
					accept: "application/x-ndjson",
					"content-type": "application/json",
					...(signedIn
						? { authorization: `Bearer ${settings.RELEASE_REVIEWER_TOKEN}` }
						: {}),
				},
				body: JSON.stringify({
					locale: "vi",
					messages: [
						{
							role: "user",
							content: "Làm sao biết khách không mua vì bao bì hay vì giá?",
						},
					],
				}),
			}),
		);
	try {
		Object.assign(process.env, settings);
		globalThis.fetch = (async (url: string, init: RequestInit) => {
			const body = JSON.parse(String(init.body));
			calls.push({ url, model: body.model, stream: body.stream });
			const content = JSON.stringify({
				answer,
				citationIds: [],
				dataGaps: [],
				suggestedFollowUps: [],
				suggestInquiry: false,
			});
			const data = JSON.stringify({
				model: body.model,
				choices: [{ delta: { content } }],
			});
			return new Response(`data: ${data}\n\ndata: [DONE]\n\n`, {
				headers: { "content-type": "text/event-stream" },
			});
		}) as unknown as typeof fetch;
		const access = (signedIn = false) =>
			GET(
				new Request("http://localhost/api/ai/chat", {
					headers: signedIn
						? { authorization: `Bearer ${settings.RELEASE_REVIEWER_TOKEN}` }
						: {},
				}),
			);
		const guestAccess = await access();
		expect(guestAccess.headers.get("cache-control")).toContain("no-store");
		expect(await guestAccess.json()).toEqual({ access: "glm" });
		expect(await (await access(true)).json()).toEqual({ access: "glm" });
		delete process.env.ECOM_PUBLIC_AI_CHAT;
		expect(await (await access()).json()).toEqual({ access: "glm" });
		process.env.ZAI_API_KEY = "";
		expect(await (await access()).json()).toEqual({ access: "unavailable" });
		Object.assign(process.env, settings);
		expect(calls).toHaveLength(0);
		const guestEvents = (await (await ask(false)).text())
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line));
		const guest = guestEvents.at(-1).data;
		expect(guest.requiresLogin).toBeUndefined();
		expect(guestEvents).toContainEqual({ text: answer });
		expect(guest).toMatchObject({ model: "glm-5.3", answer });
		expect(calls).toHaveLength(1);
		process.env.ECOM_AI_CHAT_PROVIDER = "cliproxy";
		expect(await (await access()).json()).toEqual({ access: "guest" });
		const restricted = (await (await ask(false)).text()).trim().split("\n");
		expect(JSON.parse(restricted.at(-1) ?? "").data.requiresLogin).toBe(true);
		expect(calls).toHaveLength(1);
		process.env.ECOM_AI_CHAT_PROVIDER = "zai";
		const res = await ask(true);
		expect(res.status).toBe(200);
		const events = (await res.text())
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line));
		const expectedCall = {
			url: "https://api.z.ai/api/paas/v4/chat/completions",
			model: "glm-5.3",
			stream: true,
		};
		expect(calls).toEqual([expectedCall, expectedCall]);
		expect(events).toContainEqual({ text: answer });
		expect(events.at(-1).data).toMatchObject({ model: "glm-5.3", answer });
	} finally {
		globalThis.fetch = original;
		for (const [key, value] of old) {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
	}
});
