import { expect, test } from "bun:test";
import {
	chatAiConfigured,
	CLIPROXY_DEFAULT_MODELS,
	clipProxyConfigured,
	DEFAULT_CLIPROXY_BASE_URL,
	resolveChatMode,
	resolveChatProvider,
	resolveClipProxyBaseUrl,
	resolveClipProxyChatModels,
} from "../../src/features/ai/client";
import { runClipProxyChatCompletion } from "../../src/features/ai/cliproxy-chat";
import {
	type AiChatOutput,
	type ChatContext,
	type ChatEvidenceBundle,
	verifyChatReply,
} from "../../src/features/ai/investor-chat-intent";

// ---------------------------------------------------------------------------
// Local mock upstream: a real HTTP server standing in for the private
// CLIProxyAPI gateway. Keeps the suite offline and never touches a real account.
// ---------------------------------------------------------------------------

type MockUpstreamCall = {
	path: string;
	authorization: string | null;
	body: Record<string, unknown>;
};

function startMockGateway(handler: (call: MockUpstreamCall) => Response) {
	const calls: MockUpstreamCall[] = [];
	const server = Bun.serve({
		port: 0,
		fetch: async (request) => {
			const url = new URL(request.url);
			const call: MockUpstreamCall = {
				path: url.pathname,
				authorization: request.headers.get("authorization"),
				body: (await request.json()) as Record<string, unknown>,
			};
			calls.push(call);
			return handler(call);
		},
	});
	return {
		calls,
		baseUrl: `http://127.0.0.1:${server.port}/v1`,
		stop: () => server.stop(true),
	};
}

const okReply: AiChatOutput = {
	answer: "Hello world",
	citationIds: [],
	dataGaps: [],
	suggestedFollowUps: [],
	suggestInquiry: false,
};

function completionPayload(model: string, output: AiChatOutput = okReply) {
	return Response.json({
		model,
		choices: [{ message: { content: JSON.stringify(output) } }],
	});
}

function createMockResponse(body: unknown, status = 200) {
	return {
		ok: status >= 200 && status < 300,
		status,
		json: async () => body,
	};
}

// ---------------------------------------------------------------------------
// 1. Provider resolution and precedence
// ---------------------------------------------------------------------------

test("resolveChatProvider recognizes cliproxy spellings", () => {
	expect(resolveChatProvider({ ECOM_AI_CHAT_PROVIDER: "cliproxy" })).toBe(
		"cliproxy",
	);
	expect(resolveChatProvider({ ECOM_AI_CHAT_PROVIDER: "CLIProxyAPI" })).toBe(
		"cliproxy",
	);
	expect(resolveChatProvider({ ECOM_AI_CHAT_PROVIDER: " cli-proxy " })).toBe(
		"cliproxy",
	);
});

test("resolveChatProvider keeps anthropic default and xKiro opt-in", () => {
	expect(resolveChatProvider({})).toBe("anthropic");
	expect(resolveChatProvider({ ECOM_AI_CHAT_PROVIDER: "anthropic" })).toBe(
		"anthropic",
	);
	expect(resolveChatProvider({ ECOM_AI_CHAT_PROVIDER: "xkiro" })).toBe("xkiro");
	expect(resolveChatProvider({ ECOM_AI_CHAT_PROVIDER: "unknown" })).toBe(
		"anthropic",
	);
});

test("resolveChatMode keeps strict default for cliproxy and hybrid for xKiro", () => {
	expect(resolveChatMode({ ECOM_AI_CHAT_PROVIDER: "cliproxy" })).toBe("strict");
	expect(
		resolveChatMode({
			ECOM_AI_CHAT_PROVIDER: "cliproxy",
			ECOM_AI_CHAT_MODE: "hybrid",
		}),
	).toBe("hybrid");
	expect(resolveChatMode({ ECOM_AI_CHAT_PROVIDER: "xkiro" })).toBe("hybrid");
	expect(resolveChatMode({})).toBe("strict");
});

// ---------------------------------------------------------------------------
// 2. Gateway base URL validation (fail closed on malformed configuration)
// ---------------------------------------------------------------------------

test("resolveClipProxyBaseUrl defaults to the local private gateway", () => {
	expect(resolveClipProxyBaseUrl({})).toBe(DEFAULT_CLIPROXY_BASE_URL);
	expect(DEFAULT_CLIPROXY_BASE_URL).toBe("http://127.0.0.1:8317/v1");
});

test("resolveClipProxyBaseUrl strips trailing slashes and accepts https", () => {
	expect(
		resolveClipProxyBaseUrl({
			CLIPROXY_BASE_URL: "https://ai-gateway.internal.example/v1///",
		}),
	).toBe("https://ai-gateway.internal.example/v1");
});

test("resolveClipProxyBaseUrl rejects plain http outside localhost", () => {
	expect(() =>
		resolveClipProxyBaseUrl({ CLIPROXY_BASE_URL: "http://gw.example/v1" }),
	).toThrow(/only https URLs are allowed/);
});

test("resolveClipProxyBaseUrl rejects localhost http in production", () => {
	expect(() =>
		resolveClipProxyBaseUrl({
			NODE_ENV: "production",
			CLIPROXY_BASE_URL: "http://127.0.0.1:8317/v1",
		}),
	).toThrow(/only https URLs are allowed/);
});

test("resolveClipProxyBaseUrl rejects embedded credentials", () => {
	expect(() =>
		resolveClipProxyBaseUrl({
			CLIPROXY_BASE_URL: "https://user:pass@ai-gateway.example/v1",
		}),
	).toThrow(/embedded credentials are not allowed/);
});

test("resolveClipProxyBaseUrl rejects malformed extra params", () => {
	expect(() =>
		resolveClipProxyBaseUrl({
			CLIPROXY_BASE_URL:
				"https://ai-gateway.example/v1?model=codex/gpt-5-codex",
		}),
	).toThrow(/query strings and fragments are not allowed/);
	expect(() =>
		resolveClipProxyBaseUrl({
			CLIPROXY_BASE_URL: "https://ai-gateway.example/v1#frag",
		}),
	).toThrow(/query strings and fragments are not allowed/);
	expect(() =>
		resolveClipProxyBaseUrl({ CLIPROXY_BASE_URL: "not-a-url" }),
	).toThrow(/must be an absolute URL/);
});

// ---------------------------------------------------------------------------
// 3. Approved alias allowlist and ordered fallback
// ---------------------------------------------------------------------------

test("resolveClipProxyChatModels defaults to the approved ordered list", () => {
	expect(resolveClipProxyChatModels({})).toEqual([
		"codex/gpt-5-codex",
		"xkiro/deepseek/deepseek-v4.1-flash",
	]);
	expect(CLIPROXY_DEFAULT_MODELS[0]).toBe("codex/gpt-5-codex");
});

test("resolveClipProxyChatModels keeps configured order and dedupes", () => {
	expect(
		resolveClipProxyChatModels({
			CLIPROXY_CHAT_MODELS:
				"xkiro/deepseek/deepseek-v4.1-flash, codex/gpt-5-codex , codex/gpt-5-codex",
		}),
	).toEqual(["xkiro/deepseek/deepseek-v4.1-flash", "codex/gpt-5-codex"]);
});

test("resolveClipProxyChatModels drops unapproved and malformed aliases", () => {
	expect(
		resolveClipProxyChatModels({
			CLIPROXY_CHAT_MODELS:
				"openai/gpt-4o,javascript:alert(1),codex/gpt-5-codex,codex/../../etc/passwd,xkiro/,codex/gpt-5",
		}),
	).toEqual(["codex/gpt-5-codex", "codex/gpt-5"]);
});

test("an invalid configured alias list does not activate default accounts", () => {
	const config = {
		CLIPROXY_CHAT_MODELS: "openai/gpt-4o,,",
		CLIPROXY_API_KEY: "gateway-key",
	};
	expect(resolveClipProxyChatModels(config)).toEqual([]);
	expect(clipProxyConfigured(config)).toBe(false);
});

// ---------------------------------------------------------------------------
// 4. Credentials and disabled path
// ---------------------------------------------------------------------------

test("clipProxyConfigured only reads the server gateway key", () => {
	expect(clipProxyConfigured({ CLIPROXY_API_KEY: "gateway-key" })).toBe(true);
	expect(clipProxyConfigured({ CLIPROXY_API_KEY: "  " })).toBe(false);
	expect(clipProxyConfigured({ XKIRO_API_KEY: "gateway-key" })).toBe(false);
});

test("chatAiConfigured follows the resolved chat provider", () => {
	expect(
		chatAiConfigured({
			ECOM_AI_CHAT_PROVIDER: "cliproxy",
			CLIPROXY_API_KEY: "gateway-key",
		}),
	).toBe(true);
	expect(chatAiConfigured({ ECOM_AI_CHAT_PROVIDER: "cliproxy" })).toBe(false);
	// A gateway key alone never enables the default Anthropic path.
	expect(chatAiConfigured({ CLIPROXY_API_KEY: "gateway-key" })).toBe(false);
});

test("runClipProxyChatCompletion returns null with no gateway key and never calls out", async () => {
	let called = false;
	const mockFetch = (() => {
		called = true;
		return Promise.resolve(createMockResponse({}));
	}) as unknown as typeof fetch;

	const result = await runClipProxyChatCompletion({
		systemPrompt: "sys",
		messages: [{ role: "user", content: "hi" }],
		envMap: { ECOM_AI_CHAT_PROVIDER: "cliproxy" },
		fetchImpl: mockFetch,
	});

	expect(result).toBeNull();
	expect(called).toBe(false);
});

test("runClipProxyChatCompletion fails closed on a malformed base URL", async () => {
	let called = false;
	const mockFetch = (() => {
		called = true;
		return Promise.resolve(createMockResponse({}));
	}) as unknown as typeof fetch;

	const result = await runClipProxyChatCompletion({
		systemPrompt: "sys",
		messages: [{ role: "user", content: "hi" }],
		envMap: {
			CLIPROXY_API_KEY: "gateway-key",
			CLIPROXY_BASE_URL: "https://ai-gateway.example/v1?x=1",
		},
		fetchImpl: mockFetch,
	});

	expect(result).toBeNull();
	expect(called).toBe(false);
});

// ---------------------------------------------------------------------------
// 5. Completion behaviour: request shape, failover, budget
// ---------------------------------------------------------------------------

test("runClipProxyChatCompletion sends only allowlisted request fields", async () => {
	const gateway = startMockGateway(() =>
		completionPayload("codex/gpt-5-codex"),
	);
	try {
		const result = await runClipProxyChatCompletion({
			systemPrompt: "sys",
			messages: [{ role: "user", content: "hi" }],
			envMap: {
				CLIPROXY_API_KEY: "gateway-key",
				CLIPROXY_BASE_URL: gateway.baseUrl,
			},
		});

		expect(result).not.toBeNull();
		expect(result?.fallbackUsed).toBe(false);
		expect(result?.model).toBe("codex/gpt-5-codex");

		expect(gateway.calls).toHaveLength(1);
		const call = gateway.calls[0];
		expect(call.path).toBe("/v1/chat/completions");
		expect(call.authorization).toBe("Bearer gateway-key");
		expect(Object.keys(call.body).sort()).toEqual([
			"max_tokens",
			"messages",
			"model",
			"temperature",
		]);
		expect(call.body.model).toBe("codex/gpt-5-codex");
		expect(Array.isArray(call.body.messages)).toBe(true);
	} finally {
		gateway.stop();
	}
});

test("runClipProxyChatCompletion keeps redirects fail-closed and bounded", async () => {
	let captured: RequestInit | undefined;
	const mockFetch = ((_url: string, opts: RequestInit) => {
		captured = opts;
		return Promise.resolve(
			createMockResponse({
				choices: [{ message: { content: JSON.stringify(okReply) } }],
			}),
		);
	}) as unknown as typeof fetch;

	await runClipProxyChatCompletion({
		systemPrompt: "sys",
		messages: [{ role: "user", content: "hi" }],
		envMap: {
			CLIPROXY_API_KEY: "gateway-key",
			CLIPROXY_BASE_URL: "https://ai-gateway.example/v1",
		},
		fetchImpl: mockFetch,
	});

	expect(captured?.redirect).toBe("error");
	expect(captured?.signal).toBeInstanceOf(AbortSignal);
});

test("runClipProxyChatCompletion follows the configured alias order on failover", async () => {
	const gateway = startMockGateway((call) =>
		call.body.model === "xkiro/deepseek/deepseek-v4.1-flash"
			? completionPayload("xkiro/deepseek/deepseek-v4.1-flash")
			: new Response("overloaded", { status: 503 }),
	);
	try {
		const result = await runClipProxyChatCompletion({
			systemPrompt: "sys",
			messages: [{ role: "user", content: "hi" }],
			envMap: {
				CLIPROXY_API_KEY: "gateway-key",
				CLIPROXY_BASE_URL: gateway.baseUrl,
			},
		});

		expect(gateway.calls.map((c) => c.body.model)).toEqual([
			"codex/gpt-5-codex",
			"xkiro/deepseek/deepseek-v4.1-flash",
		]);
		expect(result?.fallbackUsed).toBe(true);
		expect(result?.model).toBe("xkiro/deepseek/deepseek-v4.1-flash");
	} finally {
		gateway.stop();
	}
});

test("a slow primary leaves time for all three fallbacks", async () => {
	const models = ["codex/primary", "xkiro/second", "codex/third", "xkiro/last"];
	const calls: string[] = [];
	const result = await runClipProxyChatCompletion({
		systemPrompt: "sys",
		messages: [{ role: "user", content: "hi" }],
		envMap: {
			CLIPROXY_API_KEY: "gateway-key",
			CLIPROXY_BASE_URL: "https://ai-gateway.example/v1",
			CLIPROXY_CHAT_MODELS: models.join(","),
		},
		totalBudgetMs: 600,
		fetchImpl: (async (_url: string, opts: RequestInit) => {
			const { model } = JSON.parse(String(opts.body));
			calls.push(model);
			if (calls.length === 1)
				return new Promise<Response>((_, reject) => {
					opts.signal?.addEventListener(
						"abort",
						() => reject(opts.signal?.reason),
						{ once: true },
					);
				});
			if (calls.length === 2) return new Response(null, { status: 429 });
			if (calls.length === 3) return Response.json({ choices: [] });
			return completionPayload(model);
		}) as unknown as typeof fetch,
	});
	expect(calls).toEqual(models);
	expect(result?.model).toBe(models[3]);
	expect(result?.fallbackUsed).toBe(true);
});

test("runClipProxyChatCompletion never requests an unapproved alias", async () => {
	const gateway = startMockGateway(() =>
		completionPayload("codex/gpt-5-codex"),
	);
	try {
		const result = await runClipProxyChatCompletion({
			systemPrompt: "sys",
			messages: [{ role: "user", content: "hi" }],
			envMap: {
				CLIPROXY_API_KEY: "gateway-key",
				CLIPROXY_BASE_URL: gateway.baseUrl,
				CLIPROXY_CHAT_MODELS: "openai/gpt-4o,codex/gpt-5-codex",
			},
		});

		expect(result).not.toBeNull();
		expect(gateway.calls.map((c) => c.body.model)).toEqual([
			"codex/gpt-5-codex",
		]);
	} finally {
		gateway.stop();
	}
});

test("runClipProxyChatCompletion tries the next alias on an invalid schema", async () => {
	let attempt = 0;
	const mockFetch = (() => {
		attempt += 1;
		if (attempt === 1) {
			return Promise.resolve(
				createMockResponse({
					choices: [{ message: { content: '{"answer":42}' } }],
				}),
			);
		}
		return Promise.resolve(
			createMockResponse({
				choices: [
					{
						message: {
							content: `\`\`\`json\n${JSON.stringify(okReply)}\n\`\`\``,
						},
					},
				],
			}),
		);
	}) as unknown as typeof fetch;

	const result = await runClipProxyChatCompletion({
		systemPrompt: "sys",
		messages: [{ role: "user", content: "hi" }],
		envMap: {
			CLIPROXY_API_KEY: "gateway-key",
			CLIPROXY_BASE_URL: "https://ai-gateway.example/v1",
		},
		fetchImpl: mockFetch,
	});

	expect(attempt).toBe(2);
	expect(result?.fallbackUsed).toBe(true);
	expect(result?.parsed.answer).toBe("Hello world");
});

test("runClipProxyChatCompletion returns null when every alias fails", async () => {
	const mockFetch = (() =>
		Promise.resolve(createMockResponse({}, 500))) as unknown as typeof fetch;

	const result = await runClipProxyChatCompletion({
		systemPrompt: "sys",
		messages: [{ role: "user", content: "hi" }],
		envMap: {
			CLIPROXY_API_KEY: "gateway-key",
			CLIPROXY_BASE_URL: "https://ai-gateway.example/v1",
		},
		fetchImpl: mockFetch,
	});

	expect(result).toBeNull();
});

test("runClipProxyChatCompletion skips all attempts when the budget is spent", async () => {
	let called = false;
	const mockFetch = (() => {
		called = true;
		return Promise.resolve(createMockResponse({}));
	}) as unknown as typeof fetch;

	const result = await runClipProxyChatCompletion({
		systemPrompt: "sys",
		messages: [{ role: "user", content: "hi" }],
		envMap: {
			CLIPROXY_API_KEY: "gateway-key",
			CLIPROXY_BASE_URL: "https://ai-gateway.example/v1",
		},
		fetchImpl: mockFetch,
		totalBudgetMs: 0,
	});

	expect(result).toBeNull();
	expect(called).toBe(false);
});

// ---------------------------------------------------------------------------
// 6. Grounded validation is unchanged by the new provider
// ---------------------------------------------------------------------------

const populatedEvidence: ChatEvidenceBundle = {
	provinces: [
		{
			geoId: "g1",
			code: "01",
			name: "Hanoi",
			indicators: [
				{
					code: "POP",
					label: "Pop",
					value: 8000000,
					unit: "",
					period: "2025",
					source: "Gov",
				},
			],
		},
	],
	parcels: [],
	legalItems: [],
	incentives: [],
	surveys: [],
	citations: [
		{
			id: "c1",
			label: "Source",
			source: "Gov",
			period: "2025",
			url: "https://gov.vn/data",
		},
	],
	dataGaps: [],
	geographyIds: ["g1"],
	geographyLabels: ["Hanoi"],
};

const statsContext: ChatContext = {
	provinceCodes: ["01"],
	sector: null,
	intents: ["province_stats"],
	carriedProvinceContext: false,
	carriedSectorContext: false,
	latestUserQuery: "What is the population?",
};

test("verifyChatReply still rejects fabricated numbers behind the cliproxy provider", () => {
	const result = verifyChatReply(
		{
			answer: "The population is 99.999.999 million people.",
			citationIds: [],
			dataGaps: [],
			suggestedFollowUps: [],
			suggestInquiry: false,
		},
		statsContext,
		populatedEvidence,
		"en",
		{ mode: "hybrid", modelLabel: "codex-gpt-5-codex" },
	);

	expect(result.model).toBe("grounded-rules");
	expect(result.rejectedNumbers.length).toBeGreaterThan(0);
});
