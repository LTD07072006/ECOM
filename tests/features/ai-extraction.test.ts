import { expect, test } from "bun:test";
import {
	dropUnquoted,
	ruleRfiSummary,
	sanitizeLegalDraft,
	sanitizeParkSpecsDraft,
	verifyRfiSummary,
} from "../../src/features/ai/extraction";
import type { RfiQuestion } from "../../src/features/rfi/types";

const questions: RfiQuestion[] = [
	{
		id: "power_kva",
		topic: "power",
		prompt: "Công suất điện sẵn có",
		answerType: "number",
		unit: "kVA",
	},
	{
		id: "handover_date",
		topic: "handover",
		prompt: "Ngày bàn giao",
		answerType: "date",
	},
];
const recipients: {
	recipientId: string;
	candidateName: string;
	status: string;
	answers: Record<string, string>;
}[] = [
	{
		recipientId: "a",
		candidateName: "KCN A",
		status: "responded",
		answers: { power_kva: "2000", handover_date: "2027-03-01" },
	},
	{
		recipientId: "b",
		candidateName: "KCN B",
		status: "responded",
		answers: { power_kva: "3500", handover_date: "2026-12-15" },
	},
	{ recipientId: "c", candidateName: "KCN C", status: "pending", answers: {} },
];

test("extracted figures without a verbatim quote are dropped", () => {
	const { draft, dropped } = dropUnquoted(
		{
			powerCapacityMva: 120,
			waterSupplyM3Day: 15000,
			wastewaterCapacityM3Day: null,
			evidence: [
				{
					field: "powerCapacityMva",
					page: 3,
					quote: "Trạm biến áp 110/22kV công suất 2x63 MVA",
				},
			],
		},
		["powerCapacityMva", "waterSupplyM3Day", "wastewaterCapacityM3Day"],
	);
	expect(draft.powerCapacityMva).toBe(120);
	expect(draft.waterSupplyM3Day).toBeNull();
	expect(dropped).toEqual(["waterSupplyM3Day"]);
});

test("RFI summary claims that do not match the actual answers are removed", () => {
	const { summary, rejected } = verifyRfiSummary(
		{
			overview: "2/3 trả lời",
			questions: [
				{
					questionId: "power_kva",
					summary: "B cao hơn",
					claims: [
						{ recipientId: "b", value: "3500" },
						{ recipientId: "a", value: "2500" },
					],
				},
				{ questionId: "invented_q", summary: "x", claims: [] },
			],
		},
		recipients,
		questions,
	);
	expect(summary.questions).toHaveLength(1);
	expect(summary.questions[0].claims).toEqual([
		{ recipientId: "b", value: "3500" },
	]);
	expect(rejected).toBe(1);
});

test("rule-based RFI summary picks extremes from real answers only", () => {
	const s = ruleRfiSummary(questions, recipients);
	expect(s.overview).toBe("2/3 ứng viên đã trả lời.");
	expect(s.questions[0].summary).toContain("KCN B (3500 kVA)");
	expect(s.questions[0].summary).toContain("KCN A (2000 kVA)");
	expect(s.questions[0].questionPrompt).toBe("Công suất điện sẵn có");
	expect(s.questions[0].missingCandidates).toEqual(["KCN C"]);
	expect(s.questions[0].candidateNames?.a).toBe("KCN A");
	expect(s.questions[1].summary).toContain("Sớm nhất: KCN B (2026-12-15)");
});

test("rule-based RFI summary handles yes_no counts and single-answer metrics", () => {
	const extraQuestions: RfiQuestion[] = [
		{
			id: "solar_ready",
			topic: "power",
			prompt: "Hỗ trợ DPPA",
			answerType: "yes_no",
		},
		{
			id: "substation_mva",
			topic: "power",
			prompt: "Công suất trạm riêng",
			answerType: "number",
			unit: "MVA",
		},
	];
	const extraRecipients: {
		recipientId: string;
		candidateName: string;
		status: string;
		answers: Record<string, string>;
	}[] = [
		{
			recipientId: "a",
			candidateName: "KCN A",
			status: "responded",
			answers: { solar_ready: "Có", substation_mva: "40" },
		},
		{
			recipientId: "b",
			candidateName: "KCN B",
			status: "responded",
			answers: { solar_ready: "Không" },
		},
	];
	const summary = ruleRfiSummary(extraQuestions, extraRecipients);
	expect(summary.questions[0].summary).toBe("Có: 1; Không: 1.");
	expect(summary.questions[1].summary).toBe("KCN A (40 MVA).");
	expect(summary.questions[1].missingCandidates).toEqual(["KCN B"]);
});

test("verifyRfiSummary replaces AI question prose that contains ungrounded numbers", () => {
	const verified = verifyRfiSummary(
		{
			overview: "2/3 trả lời",
			questions: [
				{
					questionId: "power_kva",
					summary: "KCN B cung cấp tới 4500 kVA, vượt KCN A 2000 kVA.",
					claims: [
						{ recipientId: "b", value: "3500" },
						{ recipientId: "a", value: "2000" },
					],
				},
			],
		},
		recipients,
		questions,
	);
	expect(verified.fallbackQuestions).toEqual(["power_kva"]);
	expect(verified.warnings).toHaveLength(1);
	expect(verified.summary.questions[0]?.summary).toContain("KCN B (3500 kVA)");
});

test("sanitizeParkSpecsDraft drops invalid dates and non-positive values and warns on mismatched quote digits", () => {
	const sanitized = sanitizeParkSpecsDraft({
		parkName: "KCN Mẫu",
		powerCapacityMva: 63,
		waterSupplyM3Day: 15000,
		wastewaterCapacityM3Day: -10,
		availableLandHa: null,
		documentDate: "Q4/2026",
		evidence: [
			{
				field: "powerCapacityMva",
				page: 2,
				quote: "Trạm 110kV công suất 2x63 MVA.",
			},
			{
				field: "waterSupplyM3Day",
				page: 3,
				quote: "Nhà máy nước công suất lớn ổn định.",
			},
			{
				field: "wastewaterCapacityM3Day",
				page: 3,
				quote: "Xử lý nước thải -10 m3/ngày",
			},
		],
	});
	expect(sanitized.draft.documentDate).toBeNull();
	expect(sanitized.draft.wastewaterCapacityM3Day).toBeNull();
	expect(sanitized.draft.powerCapacityMva).toBe(63);
	expect(sanitized.dropped).toContain("wastewaterCapacityM3Day");
	expect(sanitized.quoteWarnings.length).toBeGreaterThanOrEqual(2);
});

test("sanitizeLegalDraft drops unquoted metadata and requirements lacking both article and matching quote", () => {
	const sanitized = sanitizeLegalDraft({
		documentNumber: "91/2025/QH15",
		title: "Luật Bảo vệ dữ liệu cá nhân",
		issuedDate: "2025-13-40",
		effectiveDate: "2026-01-01",
		requirements: [
			{
				text: "Lập hồ sơ đánh giá tác động xử lý dữ liệu cá nhân.",
				article: "Điều 24",
				sectors: ["enterprise"],
			},
			{
				text: "Nghĩa vụ tự suy diễn không có điều khoản hay trích dẫn.",
				article: null,
				sectors: ["all"],
			},
		],
		evidence: [
			{
				field: "documentNumber",
				page: 1,
				quote: "Luật số 91/2025/QH15 ngày 26/06/2025",
			},
			{
				field: "issuedDate",
				page: 1,
				quote: "Ban hành năm 2025",
			},
		],
	});
	expect(sanitized.draft.documentNumber).toBe("91/2025/QH15");
	expect(sanitized.draft.effectiveDate).toBeNull();
	expect(sanitized.draft.issuedDate).toBeNull();
	expect(sanitized.draft.requirements).toHaveLength(1);
	expect(sanitized.droppedRequirements).toBe(1);
	expect(sanitized.warnings.length).toBeGreaterThanOrEqual(2);
});
