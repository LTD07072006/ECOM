import type { RfiQuestion } from "./types";

export type RfiComparisonRecipient = {
	recipientId: string;
	candidateId: string;
	candidateName: string;
	status: string;
	respondedAt: string | null;
	answers: Record<string, string>;
};

const MAX_QUESTIONS = new Set([
	"power_kva",
	"site_area_m2",
	"wastewater_m3_day",
	"ceiling_height_m",
	"lease_term_years",
]);

function numericValue(value: string | undefined): number | null {
	if (value === undefined || value.trim() === "") return null;
	const number = Number(value);
	return Number.isFinite(number) ? number : null;
}

/** Return all recipients tied for the best comparable answer for each question. */
export function bestAnswerByQuestion(
	questions: RfiQuestion[],
	recipients: RfiComparisonRecipient[],
): Record<string, string[]> {
	const best: Record<string, string[]> = {};

	for (const question of questions) {
		if (MAX_QUESTIONS.has(question.id)) {
			let bestValue: number | null = null;
			for (const recipient of recipients) {
				const value = numericValue(recipient.answers[question.id]);
				if (value !== null && (bestValue === null || value > bestValue)) {
					bestValue = value;
				}
			}
			if (bestValue !== null) {
				best[question.id] = recipients
					.filter(
						(recipient) =>
							numericValue(recipient.answers[question.id]) === bestValue,
					)
					.map((recipient) => recipient.recipientId);
			}
			continue;
		}

		if (question.id === "handover_date") {
			let earliest: string | null = null;
			for (const recipient of recipients) {
				const value = recipient.answers[question.id]?.trim();
				if (value && (earliest === null || value < earliest)) earliest = value;
			}
			if (earliest !== null) {
				best[question.id] = recipients
					.filter(
						(recipient) => recipient.answers[question.id]?.trim() === earliest,
					)
					.map((recipient) => recipient.recipientId);
			}
		}
	}

	return best;
}
