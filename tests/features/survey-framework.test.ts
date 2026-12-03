import { describe, expect, test } from "bun:test";
import {
	CANONICAL_NEEDS_WANTS_CODES,
	canonicalSurveyResponseType,
	formatSegmentSummary,
	getStudyDisclosures,
	parseSegmentProfile,
	resolveNeedsWantsIndicator,
	segmentProfileSchema,
} from "../../src/features/decision/survey-framework";
import {
	surveyIndicatorCode,
	surveySampleIssueCode,
} from "../../src/features/decision/survey-policy";

describe("5 needs/wants indicators (§2.5)", () => {
	test("exposes all 5 canonical indicator codes and maps response types", () => {
		expect(CANONICAL_NEEDS_WANTS_CODES).toEqual([
			"UNMET_NEEDS_RATE",
			"PURCHASE_CHANNEL_PREFERENCE",
			"WILLINGNESS_TO_PAY_BAND",
			"PURCHASE_FREQUENCY",
			"B2B_SUPPLIER_CRITERIA",
		]);
		expect(canonicalSurveyResponseType("UNMET_NEEDS_RATE")).toBe(
			"single_choice",
		);
		expect(canonicalSurveyResponseType("PURCHASE_CHANNEL_PREFERENCE")).toBe(
			"multi_choice",
		);
		expect(canonicalSurveyResponseType("WILLINGNESS_TO_PAY_BAND")).toBe(
			"scale",
		);
		expect(canonicalSurveyResponseType("PURCHASE_FREQUENCY")).toBe("scale");
		expect(canonicalSurveyResponseType("B2B_SUPPLIER_CRITERIA")).toBe(
			"multi_choice",
		);
		expect(surveyIndicatorCode("unmet_need_rate")).toBe("unmet_needs_rate");
		expect(surveyIndicatorCode("PURCHASE_CHANNEL_PREFERENCE")).toBe(
			"purchase_channel_preference",
		);
		expect(surveyIndicatorCode("Q1_CUSTOM")).toBe("Q1_CUSTOM");
		expect(resolveNeedsWantsIndicator("Q1_CUSTOM")).toBeNull();
	});

	test("allows multiple options per province for non-unmet indicators while keeping consistency checks", () => {
		const multiRows = [
			{ geoId: "p1", optionLabel: "Marketplace", sampleSize: 150 },
			{ geoId: "p1", optionLabel: "Modern trade", sampleSize: 150 },
			{ geoId: "p2", optionLabel: "Direct website", sampleSize: 150 },
		];
		expect(
			surveySampleIssueCode(multiRows, 300, "PURCHASE_CHANNEL_PREFERENCE"),
		).toBeNull();
		expect(surveySampleIssueCode(multiRows, 300, "UNMET_NEEDS_RATE")).toBe(
			"duplicateAggregate",
		);
		expect(
			surveySampleIssueCode(
				[
					{ geoId: "p1", optionLabel: "Low band", sampleSize: 150 },
					{ geoId: "p1", optionLabel: "Low band", sampleSize: 150 },
				],
				300,
				"WILLINGNESS_TO_PAY_BAND",
			),
		).toBe("duplicateAggregate");
		expect(
			surveySampleIssueCode(
				[
					{ geoId: "p1", optionLabel: "Weekly", sampleSize: 150 },
					{ geoId: "p1", optionLabel: "Monthly", sampleSize: 140 },
				],
				300,
				"PURCHASE_FREQUENCY",
			),
		).toBe("inconsistentSample");
	});
});

describe("4-dimension B2C/B2B segment framework (§2.3) & disclosures", () => {
	test("validates B2C and B2B 4-dimension profiles strictly", () => {
		const b2b = segmentProfileSchema.parse({
			customerType: "b2b",
			geography: "Bắc Ninh industrial belt",
			demographicsOrOrg: "FDI electronics assemblers (200-500 staff)",
			behavior: "Quarterly RFQ cycle via procurement team",
			needsWants: "ISO 9001 certified, <48h SLA delivery",
			buyerRole: "Head of Procurement",
		});
		expect(parseSegmentProfile(b2b)).toEqual(b2b);
		expect(formatSegmentSummary(b2b)).toContain("B2B — Bắc Ninh");

		expect(
			segmentProfileSchema.safeParse({
				customerType: "b2c",
				geography: "HN",
				demographicsOrOrg: "25-39 office workers",
				behavior: "Weekly omnichannel",
				needsWants: "Fresh cold-chain delivery",
				extraKey: "blocked",
			}).success,
		).toBe(false);
		expect(parseSegmentProfile(["invalid"])).toBeNull();
	});

	test("generates mandatory disclosures and flags missing metadata or B2C/B2B mismatch", () => {
		const wtp = getStudyDisclosures(["WILLINGNESS_TO_PAY_BAND"]);
		expect(wtp).toHaveLength(1);
		expect(wtp[0]).toMatchObject({
			indicatorCode: "WILLINGNESS_TO_PAY_BAND",
			severity: "warning",
			disclosureKey: "surveys.disclosure.WILLINGNESS_TO_PAY_BAND",
		});

		const freqMissingRecall = getStudyDisclosures(["PURCHASE_FREQUENCY"], {
			customerType: "b2c",
			geography: "HCMC districts",
			demographicsOrOrg: "Urban households",
			behavior: "Online grocery",
			needsWants: "Same-day cold delivery",
		});
		expect(
			freqMissingRecall.some((item) => item.missingField === "recallPeriod"),
		).toBe(true);

		const b2bOnB2c = getStudyDisclosures(["B2B_SUPPLIER_CRITERIA"], {
			customerType: "b2c",
			geography: "Hanoi",
			demographicsOrOrg: "Consumers",
			behavior: "Retail",
			needsWants: "Low price",
		});
		expect(
			b2bOnB2c.some((item) => item.missingField === "b2bSegmentMismatch"),
		).toBe(true);
		expect(b2bOnB2c.some((item) => item.missingField === "buyerRole")).toBe(
			true,
		);
	});
});
