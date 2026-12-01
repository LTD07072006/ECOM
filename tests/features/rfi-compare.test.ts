import { expect, test } from "bun:test";
import { bestAnswerByQuestion } from "../../src/features/rfi/compare";
import type { RfiQuestion } from "../../src/features/rfi/types";

const questions: RfiQuestion[] = [
	{
		id: "power_kva",
		topic: "power",
		prompt: "Power",
		answerType: "number",
		unit: "kVA",
	},
	{
		id: "handover_date",
		topic: "handover",
		prompt: "Handover",
		answerType: "date",
	},
	{
		id: "discharge_standard",
		topic: "wastewater",
		prompt: "Standard",
		answerType: "text",
	},
];
const recipients = [
	{
		recipientId: "a",
		candidateId: "ca",
		candidateName: "A",
		status: "responded",
		respondedAt: null,
		answers: { power_kva: "100", handover_date: "2027-05-01" },
	},
	{
		recipientId: "b",
		candidateId: "cb",
		candidateName: "B",
		status: "responded",
		respondedAt: null,
		answers: { power_kva: "200", handover_date: "2027-03-01" },
	},
	{
		recipientId: "c",
		candidateId: "cc",
		candidateName: "C",
		status: "responded",
		respondedAt: null,
		answers: { power_kva: "200", handover_date: "2027-03-01" },
	},
];

test("selects all recipients tied for maximum values", () => {
	const result = bestAnswerByQuestion(questions, recipients);
	expect(result.power_kva).toEqual(["b", "c"]);
});

test("selects all recipients with the earliest handover date", () => {
	const result = bestAnswerByQuestion(questions, recipients);
	expect(result.handover_date).toEqual(["b", "c"]);
});

test("does not rank non-comparable questions", () => {
	expect(
		bestAnswerByQuestion(questions, recipients).discharge_standard,
	).toBeUndefined();
});
