import { expect, test } from "bun:test";
import {
	dropUnquoted,
	ruleRfiSummary,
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
	expect(s.questions[1].summary).toContain("Sớm nhất: KCN B (2026-12-15)");
});
