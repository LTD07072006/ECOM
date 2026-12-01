import { z } from "zod";

export type RfiQuestion = {
	id: string;
	topic: "site" | "power" | "wastewater" | "handover" | "other";
	prompt: string;
	answerType: "text" | "number" | "date" | "yes_no";
	unit?: string;
};

export const DEFAULT_RFI_QUESTIONS: RfiQuestion[] = [
	{
		id: "site_area_m2",
		topic: "site",
		prompt: "Diện tích khu đất có thể bàn giao là bao nhiêu?",
		answerType: "number",
		unit: "m²",
	},
	{
		id: "ceiling_height_m",
		topic: "site",
		prompt: "Chiều cao thông thủy của nhà xưởng hoặc kho là bao nhiêu?",
		answerType: "number",
		unit: "m",
	},
	{
		id: "power_kva",
		topic: "power",
		prompt: "Công suất điện khả dụng tại địa điểm là bao nhiêu?",
		answerType: "number",
		unit: "kVA",
	},
	{
		id: "voltage_kv",
		topic: "power",
		prompt: "Điện áp cấp tại địa điểm là bao nhiêu?",
		answerType: "number",
		unit: "kV",
	},
	{
		id: "wastewater_m3_day",
		topic: "wastewater",
		prompt: "Công suất xử lý nước thải của hệ thống là bao nhiêu?",
		answerType: "number",
		unit: "m³/day",
	},
	{
		id: "discharge_standard",
		topic: "wastewater",
		prompt: "Hệ thống xử lý nước thải áp dụng quy chuẩn xả thải nào?",
		answerType: "text",
	},
	{
		id: "handover_date",
		topic: "handover",
		prompt: "Ngày dự kiến bàn giao mặt bằng là ngày nào?",
		answerType: "date",
	},
	{
		id: "lease_term_years",
		topic: "handover",
		prompt: "Thời hạn thuê dự kiến là bao nhiêu năm?",
		answerType: "number",
		unit: "năm",
	},
];

const questionId = z.string().regex(/^[a-z0-9_]{2,40}$/);

export const rfiQuestionSchema = z
	.strictObject({
		id: questionId,
		topic: z.enum(["site", "power", "wastewater", "handover", "other"]),
		prompt: z.string().min(3).max(300),
		answerType: z.enum(["text", "number", "date", "yes_no"]),
		unit: z.string().min(1).optional(),
	})
	.transform((question) => ({
		...question,
		...(question.unit === undefined ? {} : { unit: question.unit }),
	}));

export const rfiQuestionsSchema = z
	.array(rfiQuestionSchema)
	.min(1)
	.max(30)
	.refine(
		(questions) =>
			new Set(questions.map((question) => question.id)).size ===
			questions.length,
		{ message: "Question IDs must be unique" },
	);

type AnswerValidationSuccess = { ok: true; clean: Record<string, string> };
type AnswerValidationFailure = { ok: false; errors: Record<string, string> };

function isValidDate(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const [year, month, day] = value.split("-").map(Number);
	const date = new Date(Date.UTC(year, month - 1, day));
	return (
		date.getUTCFullYear() === year &&
		date.getUTCMonth() === month - 1 &&
		date.getUTCDate() === day
	);
}

export function validateAnswers(
	questions: RfiQuestion[],
	answers: Record<string, string>,
): AnswerValidationSuccess | AnswerValidationFailure {
	const errors: Record<string, string> = {};
	const clean: Record<string, string> = {};
	const known = new Map(questions.map((question) => [question.id, question]));

	for (const key of Object.keys(answers)) {
		if (!known.has(key)) errors[key] = "Unknown question";
	}

	for (const question of questions) {
		if (!(question.id in answers)) continue;
		const value = answers[question.id];
		if (typeof value !== "string") {
			errors[question.id] = "Answer must be text";
			continue;
		}
		const trimmed = value.trim();
		if (trimmed.length === 0) continue;

		switch (question.answerType) {
			case "number":
				if (trimmed === "" || !Number.isFinite(Number(trimmed))) {
					errors[question.id] = "Answer must be a number";
				} else {
					clean[question.id] = trimmed;
				}
				break;
			case "date":
				if (!isValidDate(trimmed)) {
					errors[question.id] = "Answer must be a date in YYYY-MM-DD format";
				} else {
					clean[question.id] = trimmed;
				}
				break;
			case "yes_no":
				if (trimmed !== "yes" && trimmed !== "no") {
					errors[question.id] = "Answer must be yes or no";
				} else {
					clean[question.id] = trimmed;
				}
				break;
			case "text":
				if (trimmed.length > 2000) {
					errors[question.id] = "Answer must be at most 2000 characters";
				} else {
					clean[question.id] = trimmed;
				}
				break;
		}
	}

	return Object.keys(errors).length > 0
		? { ok: false, errors }
		: { ok: true, clean };
}
