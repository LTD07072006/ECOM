import { expect, test } from "bun:test";
import { AI_MODEL, resolveAiModel } from "../../src/features/ai/client";
import {
	buildClarifyingQuestions,
	composeDeterministicInquiryDraft,
	resolveInquirySector,
	verifyInquiryDraftReply,
} from "../../src/features/ai/inquiry-reply-draft";
import type { ChatEvidenceBundle } from "../../src/features/ai/investor-chat-intent";

function sampleBundle(): ChatEvidenceBundle {
	return {
		provinces: [
			{
				geoId: "geo-31",
				code: "31",
				name: "Hải Phòng",
				indicators: [
					{
						code: "POP_AVG",
						label: "Dân số trung bình",
						value: 2150000,
						unit: "người",
						period: "2025",
						source: "Cục Thống kê",
					},
					{
						code: "GRDP_GROWTH",
						label: "Tăng trưởng GRDP",
						value: null,
						unit: "%",
						period: "2025",
						source: "Cục Thống kê",
					},
				],
			},
		],
		parcels: [
			{
				id: "p-demo-1",
				code: "HP-01",
				parkName: "KCN Thí điểm C",
				provinceCode: "31",
				kind: "factory",
				areaM2: 20000,
				expectedHandover: "2027-03-01",
				isDemo: true,
				confirmedAt: "2026-02-01",
			},
		],
		legalItems: [
			{
				code: "RETAIL_FOREIGN_TRADING_342",
				title: {
					vi: "Quy định mua bán hàng hóa NĐT nước ngoài",
					en: "Foreign investor goods trading",
				},
				documentCode: "342/2026/NĐ-CP",
				effectiveFrom: "2026-10-18",
				officialUrl:
					"https://vanban.chinhphu.vn/?classid=1&docid=219372&orggroupid=2&pageid=27160",
				reviewStatus: "needs_specialist_review",
			},
		],
		incentives: [
			{
				code: "INC_HIGHTECH",
				title: { vi: "Ưu đãi thuế TNDN", en: "CIT Holiday" },
				headlineBenefit: {
					vi: "Miễn 4 năm, giảm 50% trong 9 năm",
					en: "4 yrs exempt, 9 yrs 50% reduction",
				},
				documentCode: "61/2020/QH14",
				officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=143072",
			},
		],
		surveys: [],
		citations: [
			{
				id: "legal-342/2026/NĐ-CP",
				label: "342/2026/NĐ-CP",
				source: "Chính phủ Việt Nam",
				period: "2026-10-18",
				url: "https://vanban.chinhphu.vn/?classid=1&docid=219372&orggroupid=2&pageid=27160",
			},
		],
		dataGaps: ["Chưa có khảo sát nhu cầu khách hàng thực tế."],
		geographyIds: ["geo-31"],
		geographyLabels: ["Hải Phòng"],
	};
}

test("resolveAiModel supports inquiry_reply override", () => {
	expect(resolveAiModel("inquiry_reply", {})).toBe(AI_MODEL);
	expect(
		resolveAiModel("inquiry_reply", {
			ECOM_AI_INQUIRY_MODEL: "claude-sonnet-4-6",
		}),
	).toBe("claude-sonnet-4-6");
});

test("resolveInquirySector and buildClarifyingQuestions tailor follow-ups to missing decision inputs", () => {
	expect(resolveInquirySector("Data Center", "Need 30 MVA")).toBe(
		"data_center",
	);
	expect(resolveInquirySector(null, "Tìm kho lạnh nông sản tại Cần Thơ")).toBe(
		"agritech_coldchain",
	);

	const dcQuestions = buildClarifyingQuestions({
		sector: "data_center",
		message: "We are evaluating Vietnam expansion.",
		hasGeographyIds: false,
		locale: "en",
	});
	expect(dcQuestions.length).toBeGreaterThanOrEqual(3);
	expect(dcQuestions.length).toBeLessThanOrEqual(5);
	expect(dcQuestions.some((q) => /province/i.test(q))).toBe(true);
	expect(dcQuestions.some((q) => /MVA\/MW/i.test(q))).toBe(true);
	expect(dcQuestions.some((q) => /timeline/i.test(q))).toBe(true);

	const retailQuestions = buildClarifyingQuestions({
		sector: "retail",
		message: "Mở chuỗi bán lẻ tại Hải Phòng",
		hasGeographyIds: true,
		locale: "vi",
	});
	expect(retailQuestions.some((q) => /342\/2026\/NĐ-CP/.test(q))).toBe(true);
});

test("composeDeterministicInquiryDraft grounds facts, tags DEMO parcels, states M03 gap, and enforces §6 disclaimer", () => {
	const draft = composeDeterministicInquiryDraft(
		{
			referenceCode: "INQ-2026-ABCD1234",
			country: "Japan",
			sector: "Retail",
			message: "Quan tâm mở cửa hàng tại Hải Phòng",
			locale: "vi",
		},
		"retail",
		sampleBundle(),
	);

	expect(draft.model).toBe("grounded-rules");
	expect(draft.subject).toContain("INQ-2026-ABCD1234");
	expect(draft.replyBody).toContain("2.150.000 người");
	expect(draft.replyBody).toContain("Chưa có dữ liệu");
	expect(draft.replyBody).toContain("[Dữ liệu thí điểm DEMO]");
	expect(draft.replyBody).toContain("342/2026/NĐ-CP");
	expect(draft.replyBody).toContain("không cấu thành ý kiến tư vấn pháp lý");
	expect(draft.replyBody).toContain("M03");
	expect(draft.clarifyingQuestions.length).toBeGreaterThanOrEqual(3);
});

test("verifyInquiryDraftReply blocks fabricated numbers and unknown citation IDs", () => {
	const evidence = sampleBundle();
	const input = {
		referenceCode: "INQ-2026-ABCD1234",
		country: "Japan",
		sector: "Retail",
		message: "Quan tâm Hải Phòng",
		locale: "vi" as const,
	};

	const fabricated = verifyInquiryDraftReply(
		{
			subject: "[ECOM] Trả lời INQ-2026-ABCD1234",
			replyBody: "Hải Phòng có 88.888.888 dân và ưu đãi 99% trong 25 năm.",
			clarifyingQuestions: [
				"Câu hỏi 1 dài hơn tám ký tự?",
				"Câu hỏi 2 dài hơn tám ký tự?",
			],
			citationIds: ["legal-342/2026/NĐ-CP", "fake-citation-id"],
			dataGaps: [],
		},
		input,
		"retail",
		evidence,
	);
	expect(fabricated.rejectedNumbers.length).toBeGreaterThan(0);
	expect(fabricated.warnings).toHaveLength(1);
	expect(fabricated.replyBody).toContain("2.150.000 người");

	const valid = verifyInquiryDraftReply(
		{
			subject: "[ECOM] Trả lời INQ-2026-ABCD1234",
			replyBody:
				"Hải Phòng có dân số 2.150.000 người năm 2025. Cần kiểm tra Nghị định 342/2026/NĐ-CP.",
			clarifyingQuestions: [
				"Câu hỏi 1 dài hơn tám ký tự?",
				"Câu hỏi 2 dài hơn tám ký tự?",
				"Câu hỏi 3 dài hơn tám ký tự?",
			],
			citationIds: ["legal-342/2026/NĐ-CP", "invented-id"],
			dataGaps: [],
		},
		input,
		"retail",
		evidence,
	);
	expect(valid.rejectedNumbers).toEqual([]);
	expect(valid.citations.map((c) => c.id)).toEqual(["legal-342/2026/NĐ-CP"]);
	expect(valid.replyBody).toContain("không cấu thành ý kiến tư vấn pháp lý");
});
