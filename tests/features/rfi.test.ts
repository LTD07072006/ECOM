import { expect, test } from "bun:test";
import { hashToken } from "../../src/features/rfi/repository";
import {
	DEFAULT_RFI_QUESTIONS,
	rfiQuestionsSchema,
	validateAnswers,
} from "../../src/features/rfi/types";

test("default RFI questions satisfy the schema", () => {
	expect(rfiQuestionsSchema.safeParse(DEFAULT_RFI_QUESTIONS).success).toBe(
		true,
	);
});

test("validateAnswers cleans valid answers and skips empty answers", () => {
	const result = validateAnswers(DEFAULT_RFI_QUESTIONS, {
		site_area_m2: " 1200 ",
		handover_date: "2027-05-10",
		discharge_standard: " QCVN 40:2011/BTNMT ",
		lease_term_years: "",
	});
	expect(result).toEqual({
		ok: true,
		clean: {
			site_area_m2: "1200",
			handover_date: "2027-05-10",
			discharge_standard: "QCVN 40:2011/BTNMT",
		},
	});
});

test("validateAnswers reports type, date, length, and unknown-key errors", () => {
	const result = validateAnswers(DEFAULT_RFI_QUESTIONS, {
		power_kva: "not a number",
		handover_date: "2027-02-30",
		discharge_standard: "x".repeat(2001),
		unexpected: "value",
	});
	expect(result.ok).toBe(false);
	if (!result.ok)
		expect(Object.keys(result.errors).sort()).toEqual([
			"discharge_standard",
			"handover_date",
			"power_kva",
			"unexpected",
		]);
});

test("hashToken is deterministic and produces a lowercase sha256 hex digest", () => {
	const first = hashToken("example-token");
	expect(first).toBe(hashToken("example-token"));
	expect(first).toMatch(/^[0-9a-f]{64}$/);
});
