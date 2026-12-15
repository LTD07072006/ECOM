import { expect, test } from "bun:test";
import { planChat } from "../../src/features/ai/chat-routing";
import {
	readChatResponse,
	readModelStream,
} from "../../src/features/ai/chat-stream";
import {
	chatAiConfigured,
	resolveChatProvider,
	resolveClipProxyBaseUrl,
	resolveClipProxyChatModels,
} from "../../src/features/ai/client";
import { runInvestorChat } from "../../src/features/ai/investor-chat";
import { extractChatContext } from "../../src/features/ai/investor-chat-intent";
import { runZaiChat } from "../../src/features/ai/zai-chat";

const plan = (content: string) =>
	planChat(extractChatContext([{ role: "user", content }]));
const request = {
	messages: [{ role: "user" as const, content: "hello" }],
	model: "glm-5.3",
	systemPrompt: "test",
};
const answer = {
	answer: 'Xin chào "bạn"',
	citationIds: [],
	dataGaps: [],
	suggestInquiry: false,
	suggestedFollowUps: [],
};
function bytes(text: string) {
	return new ReadableStream<Uint8Array>({
		start(controller) {
			for (const byte of new TextEncoder().encode(text))
				controller.enqueue(Uint8Array.of(byte));
			controller.close();
		},
	});
}
function sse(part: string) {
	return `data: ${JSON.stringify({ choices: [{ delta: { content: part, reasoning_content: "hidden" } }] })}\r\n\r\n`;
}
test("Z.ai dispatch separates local stats, general questions and complex analysis", () => {
	expect(resolveChatProvider({ ECOM_AI_CHAT_PROVIDER: "Z.ai" })).toBe("zai");
	expect(
		chatAiConfigured({ ECOM_AI_CHAT_PROVIDER: "zai", XKIRO_API_KEY: "test" }),
	).toBe(false);
	expect(plan("Dân số Hải Phòng là bao nhiêu?").direct).toBe("POP_AVG");
	expect(plan("Dân số Hải Phòng năm 2026?").direct).toBeNull();
	expect(
		plan(
			"Tôi bán bánh ở chợ, khách ăn thử nhưng không mua. Làm sao kiểm tra lý do?",
		),
	).toMatchObject({ model: "glm-5.3", general: true });
	expect(plan("So sánh GRDP Hà Nội và Hải Phòng").general).toBe(false);
	for (const q of [
		"Tư vấn về giấy phép bán lẻ",
		"Ưu đãi thuế",
		"Analyze cash flow and IRR",
	])
		expect(plan(q)).toMatchObject({ model: "glm-5.3", general: false });
});
test("shop rental advice is not tax or industrial land research", () => {
	for (const content of [
		"Trước khi thuê mặt bằng mở quán cà phê ở Hà Nội, tôi nên hỏi chủ nhà 3 câu gì?",
		"What should I ask a landlord before renting a shop in Hanoi?",
		"Tôi nên lưu ý gì khi thuê mặt bằng mở quán cà phê ở Hà Nội?",
		"Truoc khi thue mat bang o Ha Noi, toi nen hoi chu nha gi?",
	]) {
		expect(plan(content)).toMatchObject({ general: true, legal: false });
	}
	expect(
		plan(
			"What should I ask the landlord before renting a shop in Hanoi, and how large is the local workforce?",
		).general,
	).toBe(false);
	expect(plan("Thuế đất ở Hà Nội?").legal).toBe(true);
	expect(plan("Ưu đãi thuế khi thuê mặt bằng ở Hà Nội?").legal).toBe(true);
	expect(plan("Giá thuê mặt bằng ở Hà Nội là bao nhiêu?").general).toBe(false);
	expect(plan("Hỏi chủ nhà về giấy phép ở Hà Nội").general).toBe(false);
	expect(plan("Dân số Hà Nội là bao nhiêu?").direct).toBe("POP_AVG");
	expect(
		extractChatContext([{ role: "user", content: "Tìm 5 ha ở Hà Nội" }])
			.intents,
	).toContain("parcels");
});
test("standard GLM streams only answer text across UTF-8 splits", async () => {
	const previews: string[] = [];
	let call: Request | undefined;
	const raw = JSON.stringify(answer);
	const result = await runZaiChat({
		...request,
		envMap: { ZAI_API_KEY: "direct", XKIRO_API_KEY: "backup" },
		onText: (t) => previews.push(t),
		fetchImpl: (async (url: string, init: RequestInit) => {
			call = new Request(url, init);
			return new Response(
				bytes(`${sse(raw.slice(0, 16)) + sse(raw.slice(16))}data: [DONE]\n`),
				{ headers: { "content-type": "text/event-stream" } },
			);
		}) as unknown as typeof fetch,
	});
	expect(call?.url).toBe("https://api.z.ai/api/paas/v4/chat/completions");
	expect(call?.headers.get("authorization")).toBe("Bearer direct");
	const body = await call?.json();
	expect(body).not.toHaveProperty("reasoning_effort");
	expect(body).not.toHaveProperty("thinking");
	expect(body).toMatchObject({
		model: "glm-5.3",
		stream: true,
		response_format: { type: "json_object" },
	});
	expect(previews).toEqual(["Xin c", answer.answer]);
	expect(result?.parsed).toEqual(answer);
});
test("failure or missing credentials never contacts a legacy provider", async () => {
	for (const key of ["", "direct"]) {
		const calls: string[] = [];
		const result = await runZaiChat({
			...request,
			model: "glm-5.3",
			envMap: { ZAI_API_KEY: key, XKIRO_API_KEY: "backup" },
			fetchImpl: (async (url: string, init: RequestInit) => {
				const model = JSON.parse(String(init.body)).model;
				calls.push(
					[
						new URL(url).hostname,
						new Headers(init.headers).get("authorization"),
						model,
					].join(" "),
				);
				if (url.startsWith("https://api.z.ai/"))
					return new Response(null, { status: 503 });
				return Response.json({
					model,
					choices: [{ message: { content: JSON.stringify(answer) } }],
				});
			}) as unknown as typeof fetch,
		});
		expect(calls).toEqual(key ? ["api.z.ai Bearer direct glm-5.3"] : []);
		expect(result).toBeNull();
	}
});
test("caller cancellation prevents fallback", async () => {
	const controller = new AbortController();
	let calls = 0;
	const result = await runZaiChat({
		...request,
		routeSignal: controller.signal,
		envMap: { ZAI_API_KEY: "direct", XKIRO_API_KEY: "backup" },
		fetchImpl: (async () => {
			calls++;
			controller.abort();
			throw new Error("abort");
		}) as unknown as typeof fetch,
	});
	expect(calls).toBe(1);
	expect(result).toBeNull();
});
test("interrupted upstream never becomes a completed reply", async () => {
	await expect(
		readModelStream(bytes(sse(JSON.stringify(answer))), () => {}),
	).rejects.toThrow("Interrupted");
});
test("widget accepts legacy JSON and streamed UTF-8 final event, rejects unfinished previews", async () => {
	const data = { answer: "Chào bạn" };
	const events = '{"text":"Chào"}\n';
	const previews: string[] = [];
	const read = (s: string) =>
		readChatResponse(
			new Response(bytes(s), {
				headers: { "content-type": "application/x-ndjson" },
			}),
			(t) => previews.push(t),
		);
	expect(await read(events + JSON.stringify({ data }))).toEqual({ data });
	expect(previews).toEqual(["Chào"]);
	expect(await read(events)).toBeNull();
	expect(await readChatResponse(Response.json({ data }), () => {})).toEqual({
		data,
	});
});

test("retired provider cannot be selected through gateway settings", () => {
	expect(
		resolveClipProxyChatModels({ CLIPROXY_CHAT_MODELS: "xkiro/old" }),
	).toEqual([]);
	expect(() =>
		resolveClipProxyBaseUrl({ CLIPROXY_BASE_URL: "https://api.xkiro.com/v1" }),
	).toThrow("Unsupported gateway host");
});

test("missing Z.ai key gives a visible local response for a general prompt", async () => {
	const settings = {
		ECOM_AI_CHAT_PROVIDER: "zai",
		ECOM_AI_SETTINGS_DIR: "",
		ZAI_API_KEY: "",
	};
	const old = Object.keys(settings).map((k) => [k, process.env[k]] as const);
	try {
		Object.assign(process.env, settings);
		const reply = await runInvestorChat({
			useAi: true,
			locale: "vi",
			messages: [
				{
					role: "user",
					content:
						"Tôi bán bánh ở chợ, khách ăn thử nhưng không mua. Làm sao kiểm tra lý do?",
				},
			],
		});
		expect(reply.model).toBe("grounded-rules");
		expect(reply.answer).toContain("chưa được cấu hình");
	} finally {
		for (const [k, v] of old) {
			if (v === undefined) delete process.env[k];
			else process.env[k] = v;
		}
	}
});
