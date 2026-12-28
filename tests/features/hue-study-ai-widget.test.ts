import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HueAiDrawer } from "../../src/features/hue/HueAiDrawer";
import { sights } from "../../src/features/hue/sights-data";
import {
	StudyAI,
	studyAiAskLabel,
	trackAiViewport,
} from "../../src/features/hue/studies/StudyAI";
import {
	askStudyAi,
	buildStudyAiActions,
	readStudyAiAnswer,
	readStudyAiRequest,
	type StudyAiAnswer,
	type StudyAiScope,
	sanitizeStudyQuestion,
	studyAiMapHref,
	studyAiPageLabel,
	studyAiSuggestedQuestions,
} from "../../src/features/hue/studies/study-ai";

const scope: StudyAiScope = {
	wards: ["19789", "19753", "19815", "19804"],
	centers: [
		{ lon: 107.5616013, lat: 16.4539007 },
		{ lon: 107.5983449, lat: 16.4695754 },
		{ lon: 107.58, lat: 16.46 },
		{ lon: 107.59, lat: 16.47 },
	],
	industry: "cafe",
	radiusKm: 0.5,
};

const props = {
	locale: "vi" as const,
	onlineBasemap: false,
	data: {},
	scope,
	update: () => undefined,
	loadRoads: () => undefined,
};

/* ---------------------------------------------------------------- the widget */

describe("study ai widget", () => {
	test("starts collapsed so it never sits on the map until asked", () => {
		const markup = renderToStaticMarkup(
			createElement(StudyAI, { ...props, page: "compare" as const }),
		);
		expect(markup).toContain('aria-expanded="false"');
		expect(markup).toContain('aria-controls="study-ai-body"');
		expect(markup).toContain("Mở trợ lý");
		// The body is present but hidden, and nothing has been asked yet.
		expect(markup).toContain("hidden");
		expect(markup).not.toContain("Answered by");
		expect(markup).not.toContain("Trả lời từ");
	});

	test("states what is sent, asks consent and offers page questions in both locales", () => {
		const vi = renderToStaticMarkup(
			createElement(StudyAI, { ...props, page: "compare" as const }),
		);
		expect(vi).toContain("So sánh mặt bằng");
		expect(vi).toContain("Không gửi tọa độ riêng");
		expect(vi).toContain("Tôi đồng ý gửi bảng tổng hợp");
		const en = renderToStaticMarkup(
			createElement(StudyAI, {
				...props,
				locale: "en" as const,
				page: "heritage" as const,
			}),
		);
		expect(en).toContain("Heritage, seasons &amp; permits");
		expect(en).toContain("No private coordinates");
		for (const suggestion of studyAiSuggestedQuestions("compare", "vi"))
			expect(vi).toContain(suggestion.replace(/'/g, "&#x27;"));
		expect(en).toContain('type="checkbox"');
		expect(vi).toContain(
			"Có bao nhiêu quán cà phê trong bán kính 500 m quanh B?",
		);
		expect(en).toContain("How many cafés are within 500 m of B?");
	});

	test("asks without consent from the local rule table, and says so on the button", () => {
		// The unchecked state still asks: `POST /api/hue/study-ai` answers from the
		// rule table without a provider call (`aiUsed: false`). The label has to
		// carry that, so an unlocked button never reads as a consented AI ask.
		expect(studyAiAskLabel("vi", false)).toBe("Xem tóm tắt dữ liệu");
		expect(studyAiAskLabel("vi", true)).toBe("Hỏi Trợ lý AI");
		expect(studyAiAskLabel("en", false)).toBe("Summarize data only");
		expect(studyAiAskLabel("en", true)).toBe("Ask the AI assistant");
		const vi = renderToStaticMarkup(
			createElement(StudyAI, { ...props, page: "compare" as const }),
		);
		// Server markup is the untouched, unchecked state.
		expect(vi).toContain("Xem tóm tắt dữ liệu");
		expect(vi).not.toContain("Hỏi Trợ lý AI");
	});

	test("keeps the conversation before the composer and provider consent off", () => {
		for (const locale of ["vi", "en"] as const) {
			const html = renderToStaticMarkup(
				createElement(StudyAI, {
					...props,
					locale,
					page: "map",
					embedded: true,
				}),
			);
			const [messages, composer] = html.split('<form class="study-ai-form"');
			expect(messages).toContain('class="study-ai-live"');
			expect(messages).toContain("<details");
			expect(composer).toContain('type="checkbox"');
			expect(composer).not.toContain("checked=");
			expect(composer).toContain(
				locale === "vi" ? "nhà cung cấp AI" : "AI provider",
			);
			expect(composer).toContain('type="submit"');
		}
	});

	test("tracks keyboard resize and viewport pan only while open", () => {
		const viewport = Object.assign(new EventTarget(), {
			height: 720,
			offsetTop: 0,
		});
		const style = new Map<string, string>();
		const panel = {
			style: { setProperty: style.set.bind(style) },
		} as unknown as HTMLElement;
		const stop = trackAiViewport(panel, viewport as VisualViewport);
		expect(style.get("--ai-height")).toBe("720px");
		viewport.height = 320;
		viewport.dispatchEvent(new Event("resize"));
		expect(style.get("--ai-height")).toBe("320px");
		viewport.offsetTop = 50;
		viewport.dispatchEvent(new Event("scroll"));
		expect(style.get("--ai-top")).toBe("50px");
		stop?.();
		viewport.height = 720;
		viewport.dispatchEvent(new Event("resize"));
		expect(style.get("--ai-height")).toBe("320px");
	});

	test("labels every page including map in both locales", () => {
		for (const page of [
			"atlas",
			"compare",
			"customers",
			"fieldwork",
			"heritage",
			"map",
		] as const) {
			expect(studyAiPageLabel(page, "vi")).not.toBe("");
			expect(studyAiPageLabel(page, "en")).not.toBe("");
			expect(studyAiSuggestedQuestions(page, "vi").length).toBeGreaterThan(0);
			expect(studyAiSuggestedQuestions(page, "en").length).toBeGreaterThan(0);
		}
	});

	test("supports defaultOpen and embedded mode without nested aside landmarks", () => {
		const openMarkup = renderToStaticMarkup(
			createElement(StudyAI, {
				...props,
				page: "map" as const,
				defaultOpen: true,
			}),
		);
		expect(openMarkup).toContain('aria-expanded="true"');
		expect(openMarkup).toContain('aria-live="polite"');
		expect(openMarkup).not.toContain('id="study-ai-body" hidden=""');

		const embeddedMarkup = renderToStaticMarkup(
			createElement(StudyAI, {
				...props,
				page: "map" as const,
				defaultOpen: true,
				embedded: true,
			}),
		);
		expect(embeddedMarkup).not.toContain("<aside");
		expect(embeddedMarkup).toContain("study-ai--embedded");
		expect(embeddedMarkup).not.toContain("study-ai-toggle");
	});

	test("explains when a public catalogue monument is not sendable without calling it private", () => {
		const gaHue = sights.find((sight) => sight.id === "ga-hue");
		if (!gaHue) throw new Error("missing ga-hue fixture");
		const markup = renderToStaticMarkup(
			createElement(StudyAI, {
				...props,
				page: "heritage" as const,
				scope: { ...scope, centers: [{ lon: gaHue.lon, lat: gaHue.lat }] },
			}),
		);
		expect(markup).not.toContain("Có tâm riêng");
		expect(markup).toContain("chưa gắn dữ liệu địa điểm");
	});

	test("HueAiDrawer renders a discoverable floating launcher in both locales", () => {
		const vi = renderToStaticMarkup(
			createElement(HueAiDrawer, { locale: "vi", data: {}, scope }),
		);
		expect(vi).toContain('data-testid="hue-ai-launcher"');
		expect(vi).toContain("Trợ lý AI");
		expect(vi).toContain("<svg");
		const en = renderToStaticMarkup(
			createElement(HueAiDrawer, { locale: "en", data: {}, scope }),
		);
		expect(en).toContain('data-testid="hue-ai-launcher"');
		expect(en).toContain("AI Assistant");
	});
});

/* ------------------------------------------------------------ the payload */

describe("study ai payload", () => {
	test("caps wards and centres and carries only the known keys", () => {
		const request = readStudyAiRequest(
			"compare",
			"vi",
			"  A hay B chịu được mức thuê này?  ",
			true,
			scope,
		);
		expect(request).not.toBeNull();
		if (!request) return;
		expect(Object.keys(request).sort()).toEqual([
			"consent",
			"locale",
			"page",
			"question",
			"scope",
		]);
		expect(request.question).toBe("A hay B chịu được mức thuê này?");
		expect(request.scope.wards).toHaveLength(3);
		expect(request.scope.centers).toHaveLength(3);
		expect(Object.keys(request.scope).sort()).toEqual([
			"centers",
			"industry",
			"radiusKm",
			"wards",
		]);
	});

	test("attaches typed money only after consent", () => {
		const finance = [
			{
				rent: 30_000_000,
				fitOut: 200_000_000,
				payroll: 20_000_000,
				utilities: 5_000_000,
				operations: 5_000_000,
				price: 60_000,
				variableCost: 20_000,
				days: 30,
				orders: 40,
			},
		];
		const denied = readStudyAiRequest(
			"compare",
			"vi",
			"Hòa vốn?",
			false,
			scope,
			finance,
		);
		expect(denied?.finance).toBeUndefined();
		const agreed = readStudyAiRequest(
			"compare",
			"vi",
			"Hòa vốn?",
			true,
			scope,
			finance,
		);
		expect(agreed?.finance).toHaveLength(1);
	});

	test("refuses an empty or over-long question", () => {
		expect(readStudyAiRequest("atlas", "vi", "   ", true, scope)).toBeNull();
		expect(
			readStudyAiRequest("atlas", "vi", "x".repeat(501), true, scope),
		).toBeNull();
	});
});

/* --------------------------------------------------------------- the links */

describe("study ai links", () => {
	test("opens the published survey link when centres exist", () => {
		const href = studyAiMapHref(scope);
		expect(href).toBe(
			"/hue?survey=107.5616013,16.4539007;107.5983449,16.4695754&radius=0.5",
		);
	});

	test("falls back to the selected ward, then the whole map", () => {
		expect(studyAiMapHref({ ...scope, centers: [], wards: ["19789"] })).toBe(
			"/hue?sel=wards:19789",
		);
		expect(
			studyAiMapHref({ ...scope, centers: [], wards: ["19789", "19753"] }),
		).toBe("/hue?compare=19789,19753");
		expect(studyAiMapHref({ ...scope, centers: [], wards: [] })).toBe("/hue");
	});

	test("clamps a radius outside the published band", () => {
		expect(studyAiMapHref({ ...scope, radiusKm: 0.01 })).toContain(
			"radius=0.05",
		);
		expect(studyAiMapHref({ ...scope, radiusKm: 90 })).toContain("radius=50");
	});

	test("offers explain, sources, the map and a comparison, never a retired survey link", () => {
		const actions = buildStudyAiActions("atlas", "vi", scope);
		expect(actions.map((action) => action.id)).toEqual([
			"explain",
			"sources",
			"map",
			"compare",
			"survey",
		]);
		expect(actions.find((action) => action.id === "survey")?.href).toBe(
			"/hue/customers",
		);
		expect(actions.find((action) => action.id === "map")?.href).toContain(
			"/hue?survey=",
		);
		for (const action of actions)
			expect(action.href ?? "").not.toContain("/customer-research");
		expect(
			buildStudyAiActions("compare", "en", scope).map((action) => action.id),
		).not.toContain("compare");
		expect(
			buildStudyAiActions("map", "vi", scope).map((action) => action.id),
		).not.toContain("map");
	});
});

/* ------------------------------------------------------------- the response */

const answer: StudyAiAnswer = {
	answer: "Tâm B có 1 POI trong 0,5 km.",
	model: "custom-a/glm-5.3",
	aiUsed: true,
	citations: [
		{
			id: "osm",
			label: "OpenStreetMap",
			source: "OSM",
			period: "2026-12-03",
			url: null,
		},
	],
	actions: [{ id: "explain", label: "Xem phép tính" }],
	evidence: {
		version: "abc",
		page: "compare",
		industry: "cafe",
		industryLabel: "quán cà phê",
		radiusKm: 0.5,
		totals: {
			wards: 40,
			pois: 2935,
			namedPois: 1750,
			companyRows: 970,
			companySample: 968,
			companyReview: 2,
		},
		wards: [],
		centers: [],
		finance: [],
		limits: [],
		citations: [],
		dataGaps: [],
	},
	dataGaps: ["Không có số khách."],
	warnings: [],
	followUps: ["Cần đếm khách theo ca."],
};

describe("study ai response", () => {
	test("reads a well-formed answer and drops unknown citations and actions", () => {
		const parsed = readStudyAiAnswer({
			...answer,
			citations: [
				...answer.citations,
				{ id: 42, label: null },
				{ id: "overture", label: "Overture", source: "Overture" },
			],
			actions: [...answer.actions, { id: "deploy", label: "Deploy" }],
		});
		expect(parsed?.answer).toBe(answer.answer);
		expect(parsed?.citations.map((citation) => citation.id)).toEqual([
			"osm",
			"overture",
		]);
		expect(parsed?.actions.map((action) => action.id)).toEqual(["explain"]);
	});

	test("refuses a response without an answer or evidence", () => {
		expect(readStudyAiAnswer(null)).toBeNull();
		expect(readStudyAiAnswer({ ...answer, answer: "  " })).toBeNull();
		expect(readStudyAiAnswer({ ...answer, evidence: undefined })).toBeNull();
		expect(readStudyAiAnswer({ ...answer, actions: "none" })).toBeNull();
	});

	test("receives facts before the final NDJSON frame and times out stalled bodies", async () => {
		const request = readStudyAiRequest(
			"compare",
			"vi",
			"Hòa vốn?",
			true,
			scope,
		);
		if (!request) throw new Error("request must build");
		const facts: string[] = [];
		let c!: ReadableStreamDefaultController<Uint8Array>;
		const fetcher = (async () =>
			new Response(
				new ReadableStream({
					start(controller) {
						c = controller;
					},
				}),
				{ headers: { "Content-Type": "application/x-ndjson" } },
			)) as unknown as typeof fetch;
		const pending = askStudyAi(
			request,
			fetcher,
			undefined,
			undefined,
			1000,
			(text) => facts.push(text),
		);
		const bytes = new TextEncoder().encode('{"facts":"Huế"}\n');
		c.enqueue(bytes.slice(0, 13));
		c.enqueue(bytes.slice(13));
		await Bun.sleep(10);
		expect(facts).toEqual(["Huế"]);
		c.enqueue(
			new TextEncoder().encode(`${JSON.stringify({ data: answer })}\n`),
		);
		c.close();
		expect((await pending).ok).toBe(true);
		expect(
			await askStudyAi(request, fetcher, undefined, undefined, 10, () => {}),
		).toMatchObject({ timedOut: true });
	});

	test("surfaces NDJSON error frames and external abort during streaming", async () => {
		const request = readStudyAiRequest(
			"compare",
			"vi",
			"Hòa vốn?",
			true,
			scope,
		);
		if (!request) throw new Error("request must build");
		const errorFetcher = (async () =>
			new Response(
				`${JSON.stringify({ facts: "Dữ liệu công bố" })}\n${JSON.stringify({ error: "study-unavailable" })}\n`,
				{ headers: { "Content-Type": "application/x-ndjson" } },
			)) as unknown as typeof fetch;
		expect(
			await askStudyAi(request, errorFetcher, undefined, undefined, 1000),
		).toMatchObject({
			ok: false,
		});

		const controller = new AbortController();
		let streamController!: ReadableStreamDefaultController<Uint8Array>;
		const stalledFetcher = (async () =>
			new Response(
				new ReadableStream({
					start(c) {
						streamController = c;
					},
				}),
				{ headers: { "Content-Type": "application/x-ndjson" } },
			)) as unknown as typeof fetch;
		const pending = askStudyAi(
			request,
			stalledFetcher,
			undefined,
			controller.signal,
			5000,
			(facts) => {
				if (facts) controller.abort();
			},
		);
		streamController.enqueue(
			new TextEncoder().encode(
				`${JSON.stringify({ facts: "Dữ liệu công bố" })}\n`,
			),
		);
		const abortedReply = await pending;
		expect(abortedReply).toMatchObject({ ok: false });
		if (!abortedReply.ok) expect(abortedReply.message).toContain("Mất kết nối");
	});
	test("posts one question and reports a rate limit or a lost connection", async () => {
		const calls: { url: string; body: string }[] = [];
		const request = readStudyAiRequest(
			"compare",
			"vi",
			"Hòa vốn?",
			true,
			scope,
		);
		if (!request) throw new Error("request must build");

		const ok = await askStudyAi(request, (async (
			url: string,
			init: RequestInit,
		) => {
			calls.push({ url: String(url), body: String(init.body) });
			return new Response(JSON.stringify({ data: answer }), { status: 200 });
		}) as unknown as typeof fetch);
		expect(ok.ok).toBe(true);
		if (ok.ok) expect(ok.answer.model).toBe("custom-a/glm-5.3");
		expect(calls[0]?.url).toBe("/api/hue/study-ai");
		expect(calls[0]?.body).not.toContain("notes");
		expect(calls[0]?.body).not.toContain("107.58");
		expect(calls[0]?.body).not.toContain('"lon"');

		const limited = await askStudyAi(
			request,
			(async () =>
				new Response("{}", { status: 429 })) as unknown as typeof fetch,
		);
		expect(limited).toMatchObject({ ok: false });

		const broken = await askStudyAi(request, (async () => {
			throw new Error("offline");
		}) as unknown as typeof fetch);
		expect(broken).toMatchObject({ ok: false });
		if (!broken.ok) expect(broken.message).toContain("Mất kết nối");

		const invalid = await askStudyAi(
			request,
			(async () =>
				new Response(JSON.stringify({ data: { answer: "" } }), {
					status: 200,
				})) as unknown as typeof fetch,
		);
		expect(invalid).toMatchObject({ ok: false });
	});

	test("tracks redacted PII/coordinates and surfaces the warning plus timeout", async () => {
		const safe = sanitizeStudyQuestion(
			"Gọi 0905 123 456 tại 16.4695, 107.5983",
		);
		expect(safe.redactedKinds).toContain("phone");
		expect(safe.redactedKinds).toContain("location");
		expect(safe.sanitized).not.toContain("0905 123 456");
		expect(safe.sanitized).not.toContain("16.4695");

		const request = readStudyAiRequest(
			"map",
			"vi",
			"Gọi 0905 123 456 tại 16.4695, 107.5983",
			false,
			{ ...scope, centers: [] },
		);
		if (!request) throw new Error("request must build");
		let postedBody = "";
		const reply = await askStudyAi(request, (async (
			_url: string,
			init: RequestInit,
		) => {
			postedBody = String(init.body);
			return new Response(
				JSON.stringify({ data: { ...answer, warnings: [] } }),
				{ status: 200 },
			);
		}) as unknown as typeof fetch);
		expect(postedBody).toContain('"redactedKinds"');
		expect(postedBody).toContain('"phone"');
		expect(postedBody).toContain('"location"');
		expect(reply.ok).toBe(true);
		if (reply.ok) {
			expect(reply.answer.warnings.join(" ")).toContain("ẩn thông tin cá nhân");
			expect(reply.answer.warnings.join(" ")).toContain("tọa độ");
		}

		const timedOut = await askStudyAi(
			request,
			(() => new Promise<Response>(() => {})) as unknown as typeof fetch,
			{},
			undefined,
			15,
		);
		expect(timedOut).toMatchObject({ ok: false, timedOut: true });
	});
});
