import { expect, test } from "bun:test";
import {
	chatAiConfigured,
	DEFAULT_CLIPROXY_BASE_URL,
	resolveChatMode,
	resolveChatProvider,
	resolveClipProxyBaseUrl,
	resolveClipProxyChatModels,
} from "../../src/features/ai/client";
import {
	type AiChatOutput,
	type ChatContext,
	type ChatEvidenceBundle,
	hasCatalogEvidence,
	verifyChatReply,
} from "../../src/features/ai/investor-chat-intent";
import { runOpenAiCompatibleChatCompletion } from "../../src/features/ai/openai-compatible-chat";
import { runZaiChat } from "../../src/features/ai/zai-chat";

// ---------------------------------------------------------------------------
// 1. Config Helpers Tests
// ---------------------------------------------------------------------------

test("resolveChatProvider defaults to Z.ai", () => {
	expect(resolveChatProvider({})).toBe("zai");
});

test("resolveChatProvider returns zai on case-insensitive env var", () => {
	expect(resolveChatProvider({ ECOM_AI_CHAT_PROVIDER: "zai" })).toBe("zai");
	expect(resolveChatProvider({ ECOM_AI_CHAT_PROVIDER: " ZAI " })).toBe("zai");
});

test("resolveChatMode defaults to strict for Anthropic", () => {
	expect(resolveChatMode({})).toBe("hybrid");
	expect(resolveChatMode({ ECOM_AI_CHAT_PROVIDER: "anthropic" })).toBe(
		"strict",
	);
});

test("resolveChatMode defaults to hybrid for Z.ai", () => {
	expect(resolveChatMode({ ECOM_AI_CHAT_PROVIDER: "zai" })).toBe("hybrid");
});

test("resolveChatMode respects explicit overrides", () => {
	expect(
		resolveChatMode({
			ECOM_AI_CHAT_PROVIDER: "zai",
			ECOM_AI_CHAT_MODE: "strict",
		}),
	).toBe("strict");
	expect(
		resolveChatMode({
			ECOM_AI_CHAT_PROVIDER: "anthropic",
			ECOM_AI_CHAT_MODE: "hybrid",
		}),
	).toBe("hybrid");
});

test("resolveClipProxyBaseUrl defaults correctly and strips trailing slashes", () => {
	const base = resolveClipProxyBaseUrl({});
	expect(base).toBe(DEFAULT_CLIPROXY_BASE_URL);

	const custom = resolveClipProxyBaseUrl({
		CLIPROXY_BASE_URL: "https://custom.api.com/v1///",
	});
	expect(custom).toBe("https://custom.api.com/v1");
});

test("resolveClipProxyBaseUrl allows localhost http in non-production", () => {
	const url = resolveClipProxyBaseUrl({
		NODE_ENV: "development",
		CLIPROXY_BASE_URL: "http://127.0.0.1:8787/v1",
	});
	expect(url).toBe("http://127.0.0.1:8787/v1");
});

test("resolveClipProxyBaseUrl throws on localhost http in production", () => {
	expect(() =>
		resolveClipProxyBaseUrl({
			NODE_ENV: "production",
			CLIPROXY_BASE_URL: "http://127.0.0.1:8787/v1",
		}),
	).toThrow(/only https URLs are allowed/);
});

test("resolveClipProxyBaseUrl throws on non-localhost http", () => {
	expect(() =>
		resolveClipProxyBaseUrl({
			CLIPROXY_BASE_URL: "http://external-api.com/v1",
		}),
	).toThrow(/only https URLs are allowed/);
});

test("resolveClipProxyBaseUrl throws on embedded credentials", () => {
	expect(() =>
		resolveClipProxyBaseUrl({
			CLIPROXY_BASE_URL: "https://user:pass@api.zai.ai/v1",
		}),
	).toThrow(/embedded credentials are not allowed/);
});

test("resolveClipProxyBaseUrl throws on invalid URL", () => {
	expect(() =>
		resolveClipProxyBaseUrl({
			CLIPROXY_BASE_URL: "not-a-url",
		}),
	).toThrow(/must be an absolute URL/);
});

test("resolveClipProxyChatModels defaults and deduplication", () => {
	expect(
		resolveClipProxyChatModels({
			CLIPROXY_CHAT_MODELS: "zai/a1,zai/a1,codex/b2",
		}),
	).toEqual(["zai/a1", "codex/b2"]);
});
test("configuration flags", () => {
	expect(
		chatAiConfigured({
			ECOM_AI_CHAT_PROVIDER: "anthropic",
			ANTHROPIC_API_KEY: "key",
		}),
	).toBe(true);
	expect(
		chatAiConfigured({ ZAI_API_KEY: "key", ECOM_AI_CHAT_PROVIDER: "zai" }),
	).toBe(true);
	expect(chatAiConfigured({ ECOM_AI_CHAT_PROVIDER: "zai" })).toBe(false);
});

// ---------------------------------------------------------------------------
// 2. runZaiChat Tests
// ---------------------------------------------------------------------------

function createMockResponse(body: unknown, status = 200) {
	return {
		ok: status >= 200 && status < 300,
		status,
		json: async () => body,
	};
}

test("runZaiChat returns null without API key", async () => {
	let called = false;
	const mockFetch = (() => {
		called = true;
		return Promise.resolve(createMockResponse({}));
	}) as unknown as typeof fetch;

	const result = await runZaiChat({
		model: "glm-5.3",
		systemPrompt: "sys",
		messages: [{ role: "user", content: "hi" }],
		envMap: {},
		fetchImpl: mockFetch,
	});

	expect(result).toBeNull();
	expect(called).toBe(false);
});

test("runZaiChat succeeds on primary model with fenced JSON", async () => {
	const apiKey = "test-key";
	const baseUrl = "https://api.z.ai/api/paas/v4";

	const aiOutput: AiChatOutput = {
		answer: "Hello world",
		citationIds: [],
		dataGaps: [],
		suggestedFollowUps: [],
		suggestInquiry: false,
	};

	const mockPayload = {
		model: "glm-5.3",
		choices: [
			{
				message: {
					content: `\`\`\`json\n${JSON.stringify(aiOutput)}\n\`\`\``,
				},
			},
		],
	};

	let capturedUrl = "";
	let capturedHeaders: HeadersInit | undefined;
	let capturedBody = "";

	const mockFetch = ((url: string, opts: RequestInit) => {
		capturedUrl = url;
		capturedHeaders = opts.headers;
		capturedBody = String(opts.body);
		return Promise.resolve(createMockResponse(mockPayload));
	}) as unknown as typeof fetch;

	const result = await runZaiChat({
		model: "glm-5.3",
		systemPrompt: "sys",
		messages: [{ role: "user", content: "hi" }],
		envMap: {
			ZAI_API_KEY: apiKey,
		},
		fetchImpl: mockFetch,
	});

	expect(result).not.toBeNull();
	expect(result?.parsed.answer).toBe("Hello world");
	expect(result?.fallbackUsed).toBe(false);
	expect(result?.model).toBe("glm-5.3");

	expect(capturedUrl).toBe(`${baseUrl}/chat/completions`);
	const headers = capturedHeaders as Record<string, string>;
	expect(headers.authorization).toBe(`Bearer ${apiKey}`);
	expect(JSON.parse(capturedBody).model).toBe("glm-5.3");
});

test("runOpenAiCompatibleChatCompletion falls back when primary fails (503)", async () => {
	const fallbackModel = "backup";
	const aiOutput: AiChatOutput = {
		answer: "Fallback answer",
		citationIds: [],
		dataGaps: [],
		suggestedFollowUps: [],
		suggestInquiry: false,
	};

	const successPayload = {
		model: fallbackModel,
		choices: [{ message: { content: JSON.stringify(aiOutput) } }],
	};

	let callCount = 0;
	const mockFetch = (() => {
		callCount += 1;
		if (callCount === 1) {
			return Promise.resolve(createMockResponse({}, 503));
		}
		return Promise.resolve(createMockResponse(successPayload));
	}) as unknown as typeof fetch;

	const result = await runOpenAiCompatibleChatCompletion({
		systemPrompt: "sys",
		messages: [{ role: "user", content: "hi" }],
		apiKey: "key",
		baseUrl: "https://mock.example/v1",
		models: ["primary", "backup"],
		fetchImpl: mockFetch,
	});

	expect(callCount).toBe(2);
	expect(result).not.toBeNull();
	expect(result?.fallbackUsed).toBe(true);
	expect(result?.parsed.answer).toBe("Fallback answer");
});

test("runOpenAiCompatibleChatCompletion returns null when both models fail", async () => {
	const mockFetch = (() =>
		Promise.resolve(createMockResponse({}, 500))) as unknown as typeof fetch;

	const result = await runOpenAiCompatibleChatCompletion({
		systemPrompt: "sys",
		messages: [{ role: "user", content: "hi" }],
		apiKey: "key",
		baseUrl: "https://mock.example/v1",
		models: ["primary", "backup"],
		fetchImpl: mockFetch,
	});

	expect(result).toBeNull();
});

// ---------------------------------------------------------------------------
// 3. verifyChatReply & hasCatalogEvidence Hybrid Mode Tests
// ---------------------------------------------------------------------------

const emptyEvidence: ChatEvidenceBundle = {
	provinces: [],
	parcels: [],
	legalItems: [],
	incentives: [],
	surveys: [],
	citations: [],
	dataGaps: [],
	geographyIds: [],
	geographyLabels: [],
};

const populatedEvidence: ChatEvidenceBundle = {
	...emptyEvidence,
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
	citations: [
		{
			id: "c1",
			label: "Source",
			source: "Gov",
			period: "2025",
			url: "https://gov.vn/data",
		},
	],
};

const baseContext: ChatContext = {
	provinceCodes: [],
	sector: null,
	intents: ["general_help"],
	carriedProvinceContext: false,
	carriedSectorContext: false,
	latestUserQuery: "Tell me about tax rates.",
};

test("hasCatalogEvidence detects empty vs populated bundles", () => {
	expect(hasCatalogEvidence(emptyEvidence)).toBe(false);
	expect(hasCatalogEvidence(populatedEvidence)).toBe(true);
});

test("verifyChatReply hybrid mode allows general numeric advice with empty evidence", () => {
	const aiOutput: AiChatOutput = {
		answer: "The CIT rate is typically 20% and processing takes 15 days.",
		citationIds: [],
		dataGaps: [],
		suggestedFollowUps: [],
		suggestInquiry: false,
	};

	const result = verifyChatReply(aiOutput, baseContext, emptyEvidence, "en", {
		mode: "hybrid",
		modelLabel: "glm-5.3",
	});

	expect(result.model).toBe("glm-5.3");
	expect(result.answer).toContain("20%");
	expect(result.warnings.length).toBeGreaterThan(0);
	expect(result.warnings[0]).toContain("general AI reference guidance");
	expect(result.rejectedNumbers).toHaveLength(0);
});

test("verifyChatReply hybrid mode still rejects unverified URLs even with empty evidence", () => {
	const aiOutput: AiChatOutput = {
		answer: "See details at https://invented.example/doc",
		citationIds: [],
		dataGaps: [],
		suggestedFollowUps: [],
		suggestInquiry: false,
	};

	const result = verifyChatReply(aiOutput, baseContext, emptyEvidence, "en", {
		mode: "hybrid",
		modelLabel: "zai",
	});

	expect(result.model).toBe("grounded-rules");
	expect(
		result.warnings.some((w) => w.includes("unverified figures or URLs")),
	).toBe(true);
});

test("verifyChatReply hybrid mode appends legal disclaimer when intent is legal", () => {
	const legalContext: ChatContext = {
		...baseContext,
		intents: ["legal"],
	};

	const aiOutput: AiChatOutput = {
		answer: "Here is the regulation info.",
		citationIds: [],
		dataGaps: [],
		suggestedFollowUps: [],
		suggestInquiry: false,
	};

	const result = verifyChatReply(aiOutput, legalContext, emptyEvidence, "en", {
		mode: "hybrid",
		modelLabel: "zai",
	});

	expect(result.answer).toContain("does not certify market-entry eligibility");
});

test("verifyChatReply hybrid mode rejects fabricated stats when DB evidence exists", () => {
	const dbContext: ChatContext = {
		...baseContext,
		provinceCodes: ["01"],
		intents: ["province_stats"],
		latestUserQuery: "What is the population?",
	};

	const aiOutput: AiChatOutput = {
		answer: "The population is 99.999.999 million people.",
		citationIds: [],
		dataGaps: [],
		suggestedFollowUps: [],
		suggestInquiry: false,
	};

	const result = verifyChatReply(aiOutput, dbContext, populatedEvidence, "en", {
		mode: "hybrid",
		modelLabel: "zai",
	});

	expect(result.model).toBe("grounded-rules");
	expect(result.warnings.some((w) => w.includes("unverified figures"))).toBe(
		true,
	);
	expect(result.rejectedNumbers.length).toBeGreaterThan(0);
});
