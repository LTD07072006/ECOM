/**
 * Server side of `POST /api/hue/study-ai`.
 *
 * This module owns the boundary: it recounts the figures from `public/hue`,
 * calls the provider the deployment already configured for the investor chat,
 * and refuses an answer it cannot trace to the evidence. The browser can change
 * the question and the scope, never a number, a citation or the model.
 *
 * No key, alias or gateway URL is ever returned: only a model name reaches the
 * response, and an error never echoes a coordinate or a question.
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { chatRouteSignal, chatSettings } from "../../ai/admin-settings";
import { answerPrefix } from "../../ai/chat-stream";
import {
	anthropic,
	clipProxyConfigured,
	REFUSAL_FALLBACK,
	resolveAiModel,
	resolveChatProvider,
	resolveClipProxyChatModels,
} from "../../ai/client";
import { runClipProxyChatCompletion } from "../../ai/cliproxy-chat";
import {
	type AiChatOutput,
	type ChatMessage,
	chatReplySchema,
} from "../../ai/investor-chat-intent";
import { runZaiChat } from "../../ai/zai-chat";
import { layerVersion } from "../dataset-version";
import {
	buildStudyAiActions,
	type StudyAiAnswer,
	type StudyAiFallbackReason,
	type StudyAiPage,
	type StudyAiRedactedKind,
	type StudyAiRequest,
	sanitizeStudyQuestion,
	studyAiAllPages,
	studyAiIndustries,
	studyAiMaxCenters,
	studyAiMaxQuestion,
	studyAiMaxRadiusKm,
	studyAiMaxWards,
	studyAiMinRadiusKm,
	studyAiRedactionWarning,
} from "./study-ai";
import {
	buildStudyEvidence,
	checkStudyAnswer,
	composeStudyReply,
	offTopicStudyQuestion,
	outOfScopeWardNames,
	type PublishedStudyData,
	studyFacts,
	studyPreviewClaims,
} from "./study-ai-evidence";

/* ------------------------------------------------------------------- input */

const financeEntry = z.object({
	rent: z.number().min(0).max(1e13),
	fitOut: z.number().min(0).max(1e13),
	payroll: z.number().min(0).max(1e13),
	utilities: z.number().min(0).max(1e13),
	operations: z.number().min(0).max(1e13),
	price: z.number().min(0).max(1e13),
	variableCost: z.number().min(0).max(1e13),
	days: z.number().int().min(1).max(31),
	orders: z.number().min(0).max(1e7),
});

/**
 * The accepted body. Unknown keys are stripped, so a `notes`, `contact` or
 * `email` field posted alongside the question can never reach the provider.
 */
export const studyAiBodySchema = z.object({
	page: z.enum(studyAiAllPages),
	locale: z.enum(["vi", "en"]),
	question: z.string().trim().min(1).max(studyAiMaxQuestion),
	consent: z.boolean(),
	redactedKinds: z
		.array(z.enum(["email", "phone", "cccd", "location"]))
		.max(4)
		.optional(),
	scope: z.object({
		wards: z.array(z.string().regex(/^\d{5}$/)).max(studyAiMaxWards),
		centers: z.array(z.string().min(1).max(120)).max(studyAiMaxCenters),
		industry: z.enum(studyAiIndustries),
		radiusKm: z
			.number()
			.finite()
			.min(studyAiMinRadiusKm)
			.max(studyAiMaxRadiusKm),
	}),
	finance: z.array(financeEntry).max(studyAiMaxCenters).optional(),
});

export type StudyAiBody = z.infer<typeof studyAiBodySchema>;

/* ---------------------------------------------------------------- published */

const datasetDir = join(process.cwd(), "public", "hue");

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * A type predicate from parsed JSON: the published files are this app's own
 * output, and every property read is guarded again by `pointProperties`.
 */
function isFeature(value: unknown): value is GeoJSON.Feature {
	return isRecord(value);
}

async function readCollection(
	file: string,
): Promise<GeoJSON.FeatureCollection> {
	const body: unknown = JSON.parse(
		await readFile(join(datasetDir, file), "utf8"),
	);
	const features: GeoJSON.Feature[] = [];
	if (isRecord(body) && Array.isArray(body.features))
		for (const entry of body.features)
			if (isFeature(entry)) features.push(entry);
	return { type: "FeatureCollection", features };
}

let published: Promise<PublishedStudyData> | null = null;

/** The three layers this route counts, read once per process. */
export function publishedStudyData(): Promise<PublishedStudyData> {
	published ??= (async () => {
		const [wards, pois, companies, version] = await Promise.all([
			readCollection("wards.geojson"),
			readCollection("pois.geojson"),
			readCollection("companies.geojson"),
			layerVersion(),
		]);
		return { version, wards, pois, companies };
	})().catch((cause: unknown) => {
		published = null;
		throw cause;
	});
	return published;
}

/* ----------------------------------------------------------------- provider */

export type StudyAiProviderKind = "zai" | "cliproxy" | "anthropic" | "none";

export type StudyAiProviderPlan = {
	kind: StudyAiProviderKind;
	models: string[];
	/** Environment the OpenAI-compatible helpers read; never leaves this module. */
	chatEnv: Record<string, string | undefined>;
};

/**
 * The provider the deployment already uses for the investor chat, resolved by
 * the same helpers. `managed` is the admin-selected alias list; a managed
 * deployment with an empty selection serves no model at all, exactly as the
 * chat surface behaves.
 */
export function planStudyAiProvider(
	envMap: Record<string, string | undefined>,
	managed: readonly string[] | null,
): StudyAiProviderPlan {
	if (managed !== null) {
		const chatEnv = {
			NODE_ENV: envMap.NODE_ENV,
			ECOM_AI_CHAT_PROVIDER: "cliproxy",
			CLIPROXY_BASE_URL: envMap.CLIPROXY_BASE_URL,
			CLIPROXY_API_KEY: envMap.CLIPROXY_API_KEY,
			ECOM_AI_SETTINGS_DIR: envMap.ECOM_AI_SETTINGS_DIR,
			CLIPROXY_CHAT_MODELS: managed.join(","),
		};
		// An empty admin selection cannot fall back to the default aliases.
		if (managed.length === 0) return { kind: "none", models: [], chatEnv };
		return {
			kind: clipProxyConfigured(chatEnv) ? "cliproxy" : "none",
			models: resolveClipProxyChatModels(chatEnv),
			chatEnv,
		};
	}
	const none: StudyAiProviderPlan = {
		kind: "none",
		models: [],
		chatEnv: envMap,
	};
	switch (resolveChatProvider(envMap)) {
		case "zai":
			return envMap.ZAI_API_KEY?.trim()
				? // Same slug the chat router pins for Z.ai.
					{ kind: "zai", models: ["glm-5.3"], chatEnv: envMap }
				: none;
		case "cliproxy":
			return clipProxyConfigured(envMap)
				? {
						kind: "cliproxy",
						models: resolveClipProxyChatModels(envMap),
						chatEnv: envMap,
					}
				: none;
		default:
			// `aiConfigured()` reads process.env only; these are the same two keys,
			// checked against the map a caller injected.
			return envMap.ANTHROPIC_API_KEY?.trim() ||
				envMap.ANTHROPIC_AUTH_TOKEN?.trim()
				? {
						kind: "anthropic",
						models: [resolveAiModel("chat", envMap)],
						chatEnv: envMap,
					}
				: none;
	}
}

const prompts: Record<"vi" | "en", string> = {
	vi: `Bạn là trợ lý phân tích thị trường TP. Huế, đứng cạnh bảng số trên một trang quyết định.
Trả lời tự nhiên, thực tế cho mọi câu hỏi về nghiên cứu thị trường Huế, cách dùng các trang của hệ thống, đặc thù địa phương (hai bờ sông Hương, kiệt/ngõ, mùa mưa lũ, phí đơn qua app) và tổng số toàn TP. Huế trong EVIDENCE JSON ngay cả khi chưa chọn phường hay tâm khảo sát.
Quy tắc kiểm chứng bắt buộc:
- Chỉ viết chữ số Ả Rập (0–9) khi con số đó có mặt đúng nguyên văn trong EVIDENCE JSON (hoặc bán kính radiusKm quy đổi ra mét). Với số đếm giao tiếp thông thường (như "vài bước", "hai bờ sông", "một vài phường"), hãy viết bằng chữ thay vì chữ số.
- Nếu EVIDENCE.wards rỗng, phạm vi đang là toàn TP. Huế nên bạn có thể nhắc tên các phường/xã ở Huế tự nhiên. Nếu EVIDENCE.wards có phần tử, không nhắc tên phường/xã nằm ngoài danh sách đó.
- Không bịa doanh thu, giá thuê, lưu lượng khách hay URL ngoài EVIDENCE.citations. Nếu thiếu số liệu, nói rõ là chưa có.
Nếu câu hỏi không liên quan đến Huế, nghiên cứu thị trường hoặc cách dùng ứng dụng, chỉ nói một câu về phạm vi hỗ trợ, không kèm số liệu. Trả lời trực tiếp bằng tiếng Việt trong một đến ba câu. Chỉ nêu số liệu liên quan, không mở đầu bằng tóm tắt. Chỉ áp dụng hướng dẫn trang khi câu hỏi yêu cầu.`,
	en: `You are a TP. Huế market analysis assistant standing beside the numbers on one decision page.
Answer naturally and practically for questions about Huế market research, how to use the app's pages, local context (two Hương River banks, alleys, seasonal flooding, delivery app fees) and city-wide totals in EVIDENCE JSON even when no ward or survey centre is selected yet.
Strict grounding rules:
- Write Arabic digits (0–9) only when the exact number appears in EVIDENCE JSON (or radiusKm converted to metres). For ordinary prose counts (such as "a few steps", "two river banks", "several wards"), spell them out in words instead of digits.
- When EVIDENCE.wards is empty, the scope is city-wide TP. Huế, so naming Huế wards is allowed. When EVIDENCE.wards is non-empty, never mention ward names outside that list.
- Never invent revenue, rent, customer footfall or URLs outside EVIDENCE.citations. If a figure is absent, state clearly that it is unavailable.
For questions unrelated to Huế, market research or using this app, reply with one sentence about the supported scope and no figures. Answer directly in English in one to three sentences. Include only relevant figures, without a summary preamble. Use page guidance only when asked.`,
};

function systemPrompt(page: StudyAiPage, locale: "vi" | "en") {
	const focus: Record<StudyAiPage, { vi: string; en: string }> = {
		atlas: {
			vi: "Trang này chọn địa bàn: giải thích vì sao một phường được giữ hoặc loại khi chỉ tiêu đổi, kèm tử số và mẫu số.",
			en: "This page chooses a study area: explain why a ward is kept or dropped when the metric changes, with numerator and denominator.",
		},
		compare: {
			vi: "Trang này so sánh mặt bằng: nêu điều kiện đảo thứ hạng từ bảng chi phí đã tính, không sinh giá thuê hay dự báo.",
			en: "This page compares sites: state what would swap the ranking from the computed cost table; never invent rent or forecasts.",
		},
		customers: {
			vi: "Trang này kiểm chứng cụm khách hàng: so hai vòng cùng bán kính và soạn câu hỏi kiểm chứng.",
			en: "This page tests a customer cluster: compare two circles at the same radius and draft verification questions.",
		},
		fieldwork: {
			vi: "Trang này chuẩn bị đi thực địa: liệt kê mục cần kiểm tra tại chỗ và mục còn thiếu. Không suy thời gian đi đường.",
			en: "This page prepares a site visit: list what to check on site and what is still missing. Never infer drive times.",
		},
		heritage: {
			vi: "Trang này chuẩn bị câu hỏi cho cơ quan có thẩm quyền: mỗi mục ghi cơ quan, nguồn và ngày rà soát hoặc ghi chưa xác minh.",
			en: "This page prepares questions for a competent office: each item names the office, source and review date, or is marked unverified.",
		},
		map: {
			vi: "Trang này là bản đồ thị trường Huế: tóm tắt đúng số POI, cơ sở thuộc mẫu (chưa xác minh) và dân số hồ sơ trong phạm vi đang chọn; nêu rõ giới hạn nguồn và bước kiểm tra thực địa.",
			en: "This page is the Huế market map: summarise only the POIs, sample establishments (unverified) and population records in the selected scope; state source limits and the next field check.",
		},
	};
	return `${prompts[locale]}\n${focus[page][locale]}`;
}

async function askProvider(input: {
	plan: StudyAiProviderPlan;
	prompt: string;
	onText?: (text: string) => void;
	messages: ChatMessage[];
	anonymous: boolean;
	signal: AbortSignal;
	fetchImpl?: typeof fetch;
}): Promise<{ output: AiChatOutput; model: string } | null> {
	const { plan, prompt, messages, anonymous, signal, fetchImpl } = input;
	const { onText } = input;
	if (plan.kind === "zai") {
		const completion = await runZaiChat({
			systemPrompt: prompt,
			messages,
			model: plan.models[0],
			routeSignal: signal,
			fetchImpl,
			onText,
		});
		return completion
			? { output: completion.parsed, model: completion.model }
			: null;
	}
	if (plan.kind === "cliproxy") {
		const completion = await runClipProxyChatCompletion({
			envMap: plan.chatEnv,
			systemPrompt: prompt,
			messages,
			anonymous,
			routeSignal: signal,
			fetchImpl,
			onText,
		});
		return completion
			? { output: completion.parsed, model: completion.model }
			: null;
	}
	if (plan.kind === "anthropic") {
		const request = {
			model: plan.models[0] ?? resolveAiModel("chat", plan.chatEnv),
			max_tokens: 2048,
			...REFUSAL_FALLBACK,
			system: prompt,
			output_config: {
				effort: "low" as const,
				format: betaZodOutputFormat(chatReplySchema),
			},
			messages,
		};
		const response = onText
			? await anthropic()
					.beta.messages.stream(request, { signal })
					.on("text", (_delta, snapshot) => onText(answerPrefix(snapshot)))
					.finalMessage()
			: await anthropic().beta.messages.parse(request, { signal });
		if (response.stop_reason === "refusal" || !response.parsed_output)
			return null;
		return { output: response.parsed_output, model: response.model };
	}
	return null;
}

/* -------------------------------------------------------------------- answer */

export type StudyAiDeps = {
	readPublished?: () => Promise<PublishedStudyData>;
	settings?: () => Promise<string[] | null>;
	envMap?: Record<string, string | undefined>;
	fetchImpl?: typeof fetch;
};

export type StudyAiInput = {
	/** An already schema-checked body. */
	request: StudyAiRequest;
	/** Redaction kinds reported by the browser when it masked PII/coordinates pre-flight. */
	redactedKinds?: readonly StudyAiRedactedKind[];
	/** False when the deployment serves no model to this visitor. */
	allowAi: boolean;
	anonymous: boolean;
	signal?: AbortSignal;
	/** Called with verified deterministic facts while the provider is checked. */
	onFacts?: (text: string) => void;
};

/**
 * One question in, one grounded answer out. Nothing is sent before consent, and
 * every failure path returns the rule table with a warning instead of an empty
 * panel, so the page stays usable when the provider is down.
 */
export async function answerStudyQuestion(
	input: StudyAiInput,
	deps: StudyAiDeps = {},
): Promise<StudyAiAnswer> {
	const { request } = input;
	const locale = request.locale;
	const envMap = deps.envMap ?? process.env;
	const read = deps.readPublished ?? publishedStudyData;
	const settings = deps.settings ?? (() => chatSettings());
	const warnings: string[] = [];

	const redacted = sanitizeStudyQuestion(request.question);
	const mergedRedactedKinds = [
		...new Set<StudyAiRedactedKind>([
			...(input.redactedKinds ?? []),
			...redacted.redactedKinds,
		]),
	];
	const redactionWarning = studyAiRedactionWarning(mergedRedactedKinds, locale);
	if (redactionWarning) warnings.push(redactionWarning);

	const offTopic = offTopicStudyQuestion(redacted.sanitized);
	const data = await read();
	// Money is user-typed, so the server reads it only on explicit consent.
	const finance =
		!offTopic && request.consent && request.finance?.length
			? request.finance
			: undefined;
	const scope = request.scope;
	const evidence = buildStudyEvidence({
		page: request.page,
		locale,
		data,
		scope: offTopic ? { ...scope, centers: [], wards: [] } : scope,
		finance,
	});
	if (offTopic) {
		return {
			answer:
				locale === "vi"
					? "Mình chỉ hỗ trợ các câu hỏi về thị trường Huế và cách dùng bản đồ."
					: "I can only help with Huế market research and using the map.",
			model: "off-topic",
			aiUsed: false,
			citations: [],
			actions: [],
			warnings,
			dataGaps: [],
			followUps: [],
			evidence,
		};
	}
	const actions = buildStudyAiActions(request.page, locale, scope);
	const allowed = studyFacts(evidence, locale);
	const scoped = allowed.slice(
		0,
		evidence.wards.length && evidence.centers.length ? 2 : 1,
	);
	const preview =
		request.consent && input.allowAi && !evidence.centers.length
			? [
					evidence.wards.map((ward) => ward.name).join(", ") ||
						(locale === "vi" ? "Toàn TP. Huế" : "Huế city"),
				]
			: scoped;
	input.onFacts?.(preview.join(" "));

	const fallback = (
		reason: StudyAiFallbackReason,
		model = "grounded-rules",
	): StudyAiAnswer => ({
		answer: composeStudyReply(
			evidence,
			locale,
			reason,
			allowed.slice(0, scoped.length + evidence.finance.length),
		),
		model,
		aiUsed: false,
		reason,
		citations: evidence.citations,
		actions,
		evidence,
		dataGaps: evidence.dataGaps,
		warnings,
		followUps: [],
	});

	if (!request.consent) return fallback("no-consent");
	if (!input.allowAi) return fallback("unavailable");

	const managed = await settings().catch(() => []);
	const plan = planStudyAiProvider(envMap, managed);
	if (plan.kind === "none") return fallback("unavailable");

	const signals: AbortSignal[] = [AbortSignal.timeout(50_000)];
	if (input.signal) signals.push(input.signal);
	// A managed deployment can withdraw the route at any moment.
	if (managed !== null) signals.push(chatRouteSignal());

	const outOfScopeWards = outOfScopeWardNames(data, scope.wards);
	const userMessage = `LOCALE: ${locale}\nPAGE: ${request.page}\nQUESTION: ${redacted.sanitized}\n\nEVIDENCE JSON:\n${JSON.stringify(evidence)}`;
	const prompt = systemPrompt(request.page, locale);
	const signal = AbortSignal.any(signals);

	// Draft words select evidence only. Even a valid number can describe the wrong metric.
	const shown = new Set(preview);
	let offset = 0;
	const onText = input.onFacts
		? (prefix: string) => {
				if (signal.aborted || prefix.length > 4000) return;
				if (!prefix) {
					offset = 0;
					return;
				}
				const pending = prefix.slice(offset);
				let start = 0;
				for (const match of pending.matchAll(/[,;](?=\s)|[.!?](?=\s|$)|\n/gu)) {
					const statement = pending.slice(start, match.index + 1);
					start = match.index + 1;
					offset += statement.length;
					if (
						statement.length > 500 ||
						!checkStudyAnswer({
							answer: statement,
							citationIds: [],
							evidence,
							outOfScopeWards,
						}).ok
					)
						continue;
					const count = shown.size;
					for (const claim of studyPreviewClaims(
						statement,
						evidence,
						allowed,
						locale,
					))
						shown.add(claim);
					if (shown.size > count) input.onFacts?.([...shown].join(" "));
				}
			}
		: undefined;

	const accept = (candidate: { output: AiChatOutput; model: string }) => {
		const check = checkStudyAnswer({
			answer: candidate.output.answer,
			citationIds: candidate.output.citationIds,
			evidence,
			outOfScopeWards,
		});
		if (!check.ok) return { ok: false as const, check };
		return {
			ok: true as const,
			value: {
				answer: candidate.output.answer,
				model: candidate.model,
				aiUsed: true,
				citations:
					check.citations.length > 0 ? check.citations : evidence.citations,
				actions,
				evidence,
				dataGaps: evidence.dataGaps,
				warnings,
				followUps: [],
			},
		};
	};

	try {
		const reply = await askProvider({
			plan,
			prompt,
			onText,
			messages: [{ role: "user", content: userMessage }],
			anonymous: input.anonymous,
			signal,
			fetchImpl: deps.fetchImpl,
		});
		if (!reply) return fallback("outage");
		const first = accept(reply);
		if (first.ok) return first.value;

		onText?.("");
		const repairHint =
			locale === "vi"
				? `Bản nháp trước không đạt kiểm chứng (${first.check.problem}: ${first.check.detail}). Hãy viết lại tự nhiên bằng tiếng Việt: chỉ dùng chữ số có trong EVIDENCE JSON (số đếm thông thường hãy viết bằng chữ), không nhắc phường ngoài EVIDENCE.wards khi danh sách đó có phần tử, và chỉ dùng nguồn trong EVIDENCE.citations.`
				: `The previous draft failed grounding (${first.check.problem}: ${first.check.detail}). Rewrite naturally in English: use digits only from EVIDENCE JSON (spell casual counts in words), do not mention wards outside EVIDENCE.wards when non-empty, and use only URLs from EVIDENCE.citations.`;

		try {
			const repaired = await askProvider({
				plan,
				prompt,
				onText,
				messages: [
					{ role: "user", content: userMessage },
					{ role: "assistant", content: JSON.stringify(reply.output) },
					{ role: "user", content: repairHint },
				],
				anonymous: input.anonymous,
				signal,
				fetchImpl: deps.fetchImpl,
			});
			if (repaired) {
				const second = accept(repaired);
				if (second.ok) return second.value;
			}
		} catch {
			// Fall back to the original invalid-grounding rule table below.
		}
		return fallback("invalid");
	} catch {
		return fallback("outage");
	}
}
