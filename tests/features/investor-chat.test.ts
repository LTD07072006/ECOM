import { expect, spyOn, test } from "bun:test";
import {
	AI_MODEL,
	anthropic,
	resolveAiModel,
} from "../../src/features/ai/client";
import { runInvestorChat } from "../../src/features/ai/investor-chat";
import {
	type ChatEvidenceBundle,
	composeDeterministicReply,
	extractChatContext,
	redactPii,
	verifyChatReply,
} from "../../src/features/ai/investor-chat-intent";

function sampleEvidence(): ChatEvidenceBundle {
	return {
		provinces: [
			{
				geoId: "geo-01",
				code: "01",
				name: "Hà Nội",
				indicators: [
					{
						code: "POP_AVG",
						label: "Dân số trung bình",
						value: 8718000,
						unit: "người",
						period: "2025",
						source: "Cục Thống kê",
					},
					{
						code: "FDI_LICENSED",
						label: "FDI cấp mới",
						value: null,
						unit: "triệu USD",
						period: "2025",
						source: "Cục Thống kê",
					},
				],
			},
		],
		parcels: [
			{
				id: "p-1",
				code: "B-01",
				parkName: "KCN Thí điểm B",
				provinceCode: "31",
				kind: "land",
				areaM2: 50000,
				expectedHandover: "2027-06-30",
				isDemo: true,
				confirmedAt: "2026-03-01",
			},
		],
		legalItems: [
			{
				code: "RETAIL_FOREIGN_TRADING_342",
				title: {
					vi: "Quy định mua bán hàng hóa NĐT nước ngoài",
					en: "Foreign investor goods trading regulations",
				},
				documentCode: "342/2026/NĐ-CP",
				effectiveFrom: "2026-10-18",
				officialUrl:
					"https://vanban.chinhphu.vn/?classid=1&docid=219372&orggroupid=2&pageid=27160",
				reviewStatus: "needs_specialist_review",
			},
		],
		incentives: [],
		surveys: [],
		citations: [
			{
				id: "source-gso-pop",
				label: "Dân số trung bình (POP_AVG)",
				source: "Cục Thống kê",
				period: "2025",
				url: "https://www.nso.gov.vn/",
			},
			{
				id: "legal-342/2026/NĐ-CP",
				label: "342/2026/NĐ-CP",
				source: "Chính phủ Việt Nam",
				period: "2026-10-18",
				url: "https://vanban.chinhphu.vn/?classid=1&docid=219372&orggroupid=2&pageid=27160",
			},
		],
		dataGaps: ["Hà Nội có chỉ tiêu chưa có dữ liệu chính thức."],
		geographyIds: ["geo-01"],
		geographyLabels: ["Hà Nội"],
	};
}

test("resolveAiModel supports chat override", () => {
	expect(resolveAiModel("chat", {})).toBe(AI_MODEL);
	expect(
		resolveAiModel("chat", { ECOM_AI_CHAT_MODEL: "claude-sonnet-4-6" }),
	).toBe("claude-sonnet-4-6");
});

test("redactPii masks emails, 12-digit CCCD, and VN mobile phone numbers", () => {
	const result = redactPii(
		"Liên hệ investor@corp.vn, SĐT 0912 345 678 hoặc +84987654321, CCCD 036099001234.",
	);
	expect(result.redactedKinds).toEqual(["email", "cccd", "phone"]);
	expect(result.sanitized).not.toContain("investor@corp.vn");
	expect(result.sanitized).not.toContain("0912");
	expect(result.sanitized).not.toContain("036099001234");
	expect(result.sanitized).toContain("[email đã ẩn]");
	expect(result.sanitized).toContain("[CCCD đã ẩn]");
	expect(result.sanitized).toContain("[số điện thoại đã ẩn]");
});

test("extractChatContext carries provinces and sector across multi-turn follow-up questions", () => {
	const context = extractChatContext([
		{
			role: "user",
			content: "So sánh Hà Nội và Hải Phòng cho ngành bán lẻ (retail)",
		},
		{
			role: "assistant",
			content: "Số liệu Hà Nội và Hải Phòng...",
		},
		{
			role: "user",
			content: "Cần kiểm tra giấy phép pháp lý và khảo sát nhu cầu nào?",
		},
	]);

	expect(context.provinceCodes).toEqual(["01", "31"]);
	expect(context.sector).toBe("retail");
	expect(context.carriedProvinceContext).toBe(true);
	expect(context.carriedSectorContext).toBe(true);
	expect(context.intents).toContain("legal");
	expect(context.intents).toContain("survey_needs");
});

test("composeDeterministicReply keeps missing values explicit, marks demo parcels, states M03 gap, and includes §6 disclaimer", () => {
	const context = extractChatContext([
		{
			role: "user",
			content:
				"Cho biết dân số Hà Nội, lô đất KCN, pháp lý bán lẻ và khảo sát nhu cầu",
		},
	]);
	const reply = composeDeterministicReply(context, sampleEvidence(), "vi");

	expect(reply.model).toBe("grounded-rules");
	expect(reply.answer).toContain("8.718.000 người");
	expect(reply.answer).toContain("Chưa có dữ liệu");
	expect(reply.answer).toContain("[Dữ liệu thí điểm DEMO]");
	expect(reply.answer).toContain("342/2026/NĐ-CP");
	expect(reply.answer).toContain("không thay thế tư vấn luật sư");
	expect(reply.answer).toContain("chưa có nghiên cứu khảo sát thực tế");
	expect(reply.suggestInquiry).toBe(true);
});

test("verifyChatReply rejects fabricated numbers and unknown citation IDs, and enforces §6 disclaimer", () => {
	const evidence = sampleEvidence();
	const context = extractChatContext([
		{ role: "user", content: "Kiểm tra pháp lý bán lẻ ở Hà Nội" },
	]);

	const hallucinated = verifyChatReply(
		{
			answer: "Hà Nội có dân số 99.999.999 người và tăng trưởng 18.5%.",
			citationIds: ["source-gso-pop", "invented-id"],
			dataGaps: [],
			suggestedFollowUps: ["Hỏi tiếp"],
			suggestInquiry: false,
		},
		context,
		evidence,
		"vi",
	);

	expect(hallucinated.rejectedNumbers.length).toBeGreaterThan(0);
	expect(hallucinated.warnings.length).toBeGreaterThan(0);
	expect(hallucinated.answer).toContain("8.718.000 người");
	expect(hallucinated.citations.some((c) => c.id === "invented-id")).toBe(
		false,
	);

	const validLegal = verifyChatReply(
		{
			answer:
				"Ngành bán lẻ áp dụng Nghị định 342/2026/NĐ-CP có hiệu lực từ 2026-10-18.",
			citationIds: ["legal-342/2026/NĐ-CP", "invented-url-id"],
			dataGaps: [],
			suggestedFollowUps: ["Kiểm tra ưu đãi thuế?"],
			suggestInquiry: false,
		},
		context,
		evidence,
		"vi",
	);

	expect(validLegal.rejectedNumbers).toEqual([]);
	expect(validLegal.citations.map((c) => c.id)).toEqual([
		"legal-342/2026/NĐ-CP",
	]);
	expect(validLegal.answer).toContain("không thay thế tư vấn luật sư");
	expect(validLegal.suggestInquiry).toBe(true);
});

test("composeDeterministicReply says a source is unreachable instead of reporting no records", () => {
	const query = "Có lô đất công nghiệp, đối thủ và khảo sát nhu cầu nào?";
	const context = extractChatContext([{ role: "user", content: query }]);
	context.intents = ["parcels", "competition", "survey_needs"];
	const evidence = { ...sampleEvidence(), parcels: [], marketActors: [] };
	const outage = composeDeterministicReply(
		context,
		{ ...evidence, unavailable: ["parcels", "surveys", "marketActors"] },
		"vi",
	);
	expect(outage.answer.match(/tạm thời không đọc được/g)).toHaveLength(3);
	expect(outage.answer).not.toContain("Chưa có");
	expect(outage.answer).not.toContain("chưa có nghiên cứu");

	const empty = composeDeterministicReply(context, evidence, "vi");
	expect(empty.answer).toContain("Chưa có lô KCN phù hợp");
	expect(empty.answer).not.toContain("tạm thời");
});

test("a cancelled chat stops the Anthropic request and still returns the grounded reply", async () => {
	const settings = {
		ECOM_AI_CHAT_PROVIDER: "anthropic",
		ECOM_AI_SETTINGS_DIR: undefined,
		ANTHROPIC_API_KEY: "test-only",
	};
	const old = Object.keys(settings).map(
		(key) => [key, process.env[key]] as const,
	);
	const setEnv = (key: string, value: string | undefined) => {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	};
	for (const [key, value] of Object.entries(settings)) setEnv(key, value);
	const abort = new AbortController();
	const parse = spyOn(anthropic().beta.messages, "parse").mockImplementation(
		((_body: unknown, options?: { signal?: AbortSignal }) =>
			new Promise((_, reject) => {
				if (!options?.signal) return reject(new Error("missing signal"));
				options.signal.addEventListener("abort", () =>
					reject(new Error("aborted")),
				);
				abort.abort();
			})) as never,
	);
	try {
		const reply = await runInvestorChat({
			messages: [{ role: "user", content: "Xin chào" }],
			locale: "vi",
			useAi: true,
			signal: abort.signal,
		});
		expect(reply.model).toBe("grounded-rules");
		expect(parse).toHaveBeenCalledTimes(1);
		expect(parse.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
	} finally {
		parse.mockRestore();
		for (const [key, value] of old) setEnv(key, value);
	}
});
