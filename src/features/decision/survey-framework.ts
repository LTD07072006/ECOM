import { z } from "zod";
import type { MessageKey } from "../../lib/i18n/en";

export const CANONICAL_NEEDS_WANTS_CODES = [
	"UNMET_NEEDS_RATE",
	"PURCHASE_CHANNEL_PREFERENCE",
	"WILLINGNESS_TO_PAY_BAND",
	"PURCHASE_FREQUENCY",
	"B2B_SUPPLIER_CRITERIA",
] as const;

export type CanonicalNeedsWantsCode =
	(typeof CANONICAL_NEEDS_WANTS_CODES)[number];

export const CUSTOMER_TYPES = ["b2c", "b2b"] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export type SegmentProfile = {
	customerType: CustomerType;
	/** §2.3 Dimension 1 — Geography (province/commune, urban-rural / IP, service cluster, catchment). */
	geography: string;
	/** §2.3 Dimension 2 — Demographics (B2C) or Organization profile (B2B). */
	demographicsOrOrg: string;
	/** §2.3 Dimension 3 — Behavior (frequency, basket, channels / buying cycle, supplier criteria). */
	behavior: string;
	/** §2.3 Dimension 4 — Needs/Wants (priorities, unmet pain points, price band / quality, delivery, compliance). */
	needsWants: string;
	/** §2.5 Disclosure metadata for PURCHASE_FREQUENCY (recall window). */
	recallPeriod?: string;
	/** §2.5 Disclosure metadata for B2B_SUPPLIER_CRITERIA (decision maker / buying role). */
	buyerRole?: string;
};

export const segmentProfileSchema = z
	.object({
		customerType: z.enum(CUSTOMER_TYPES),
		geography: z.string().trim().min(2).max(240),
		demographicsOrOrg: z.string().trim().min(2).max(240),
		behavior: z.string().trim().min(2).max(240),
		needsWants: z.string().trim().min(2).max(240),
		recallPeriod: z.string().trim().min(2).max(120).optional(),
		buyerRole: z.string().trim().min(2).max(160).optional(),
	})
	.strict();

export function parseSegmentProfile(raw: unknown): SegmentProfile | null {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
	const parsed = segmentProfileSchema.safeParse(raw);
	return parsed.success ? parsed.data : null;
}

export type SurveyResponseType =
	| "single_choice"
	| "multi_choice"
	| "scale"
	| "numeric";

export type NeedsWantsIndicatorSpec = {
	readonly code: CanonicalNeedsWantsCode;
	readonly canonicalIndicatorCode: string;
	readonly aliases: readonly string[];
	readonly responseType: SurveyResponseType;
	readonly allowMultipleOptionsPerProvince: boolean;
	readonly allowedCustomerTypes: "both" | "b2b";
	readonly scoreEligible: boolean;
	readonly labelKey: MessageKey;
	readonly disclosureKey: MessageKey;
	readonly defaultPrompt: { readonly vi: string; readonly en: string };
};

export const NEEDS_WANTS_INDICATOR_SPECS: Record<
	CanonicalNeedsWantsCode,
	NeedsWantsIndicatorSpec
> = {
	UNMET_NEEDS_RATE: {
		code: "UNMET_NEEDS_RATE",
		canonicalIndicatorCode: "unmet_needs_rate",
		aliases: ["unmet_need_rate"],
		responseType: "single_choice",
		allowMultipleOptionsPerProvince: false,
		allowedCustomerTypes: "both",
		scoreEligible: true,
		labelKey: "surveys.indicator.UNMET_NEEDS_RATE",
		disclosureKey: "surveys.disclosure.UNMET_NEEDS_RATE",
		defaultPrompt: {
			vi: "Tỷ lệ khách hàng trong phân khúc nêu vấn đề/nhu cầu chưa được đáp ứng (%)",
			en: "Share of respondents reporting an unmet need in this segment (%)",
		},
	},
	PURCHASE_CHANNEL_PREFERENCE: {
		code: "PURCHASE_CHANNEL_PREFERENCE",
		canonicalIndicatorCode: "purchase_channel_preference",
		aliases: [],
		responseType: "multi_choice",
		allowMultipleOptionsPerProvince: true,
		allowedCustomerTypes: "both",
		scoreEligible: false,
		labelKey: "surveys.indicator.PURCHASE_CHANNEL_PREFERENCE",
		disclosureKey: "surveys.disclosure.PURCHASE_CHANNEL_PREFERENCE",
		defaultPrompt: {
			vi: "Tỷ lệ ưu tiên từng kênh mua sắm trong nhóm khảo sát (%)",
			en: "Share of surveyed customers preferring each purchase channel (%)",
		},
	},
	WILLINGNESS_TO_PAY_BAND: {
		code: "WILLINGNESS_TO_PAY_BAND",
		canonicalIndicatorCode: "willingness_to_pay_band",
		aliases: [],
		responseType: "scale",
		allowMultipleOptionsPerProvince: true,
		allowedCustomerTypes: "both",
		scoreEligible: false,
		labelKey: "surveys.indicator.WILLINGNESS_TO_PAY_BAND",
		disclosureKey: "surveys.disclosure.WILLINGNESS_TO_PAY_BAND",
		defaultPrompt: {
			vi: "Phân bố khoảng giá sẵn sàng chi trả theo cấu trúc câu hỏi khảo sát (%)",
			en: "Distribution of stated willingness-to-pay bands in survey responses (%)",
		},
	},
	PURCHASE_FREQUENCY: {
		code: "PURCHASE_FREQUENCY",
		canonicalIndicatorCode: "purchase_frequency",
		aliases: [],
		responseType: "scale",
		allowMultipleOptionsPerProvince: true,
		allowedCustomerTypes: "both",
		scoreEligible: false,
		labelKey: "surveys.indicator.PURCHASE_FREQUENCY",
		disclosureKey: "surveys.disclosure.PURCHASE_FREQUENCY",
		defaultPrompt: {
			vi: "Phân bố tần suất mua hoặc đặt hàng trong kỳ nhớ lại (%)",
			en: "Distribution of purchase or order frequency within the recall period (%)",
		},
	},
	B2B_SUPPLIER_CRITERIA: {
		code: "B2B_SUPPLIER_CRITERIA",
		canonicalIndicatorCode: "b2b_supplier_criteria",
		aliases: [],
		responseType: "multi_choice",
		allowMultipleOptionsPerProvince: true,
		allowedCustomerTypes: "b2b",
		scoreEligible: false,
		labelKey: "surveys.indicator.B2B_SUPPLIER_CRITERIA",
		disclosureKey: "surveys.disclosure.B2B_SUPPLIER_CRITERIA",
		defaultPrompt: {
			vi: "Tỷ lệ doanh nghiệp B2B chọn từng tiêu chí đánh giá nhà cung cấp (%)",
			en: "Share of B2B buyers prioritizing each supplier selection criterion (%)",
		},
	},
};

export function resolveNeedsWantsIndicator(
	questionCode: string,
): NeedsWantsIndicatorSpec | null {
	const normalized = questionCode.trim().toLowerCase();
	if (!normalized) return null;
	for (const code of CANONICAL_NEEDS_WANTS_CODES) {
		const spec = NEEDS_WANTS_INDICATOR_SPECS[code];
		if (
			normalized === spec.canonicalIndicatorCode ||
			spec.aliases.includes(normalized)
		) {
			return spec;
		}
	}
	return null;
}

export function canonicalSurveyResponseType(
	questionCode: string,
): SurveyResponseType {
	return (
		resolveNeedsWantsIndicator(questionCode)?.responseType ?? "single_choice"
	);
}

export type SurveyDisclosure = {
	questionCode: string;
	indicatorCode: CanonicalNeedsWantsCode;
	disclosureKey: MessageKey;
	severity: "info" | "warning";
	missingField?: "recallPeriod" | "buyerRole" | "b2bSegmentMismatch";
};

export function getStudyDisclosures(
	questionCodes: readonly string[],
	segmentProfile?: SegmentProfile | null,
): SurveyDisclosure[] {
	const seen = new Set<CanonicalNeedsWantsCode>();
	const disclosures: SurveyDisclosure[] = [];

	for (const rawCode of questionCodes) {
		const spec = resolveNeedsWantsIndicator(rawCode);
		if (!spec || seen.has(spec.code)) continue;
		seen.add(spec.code);

		if (
			spec.code === "B2B_SUPPLIER_CRITERIA" &&
			segmentProfile?.customerType === "b2c"
		) {
			disclosures.push({
				questionCode: rawCode,
				indicatorCode: spec.code,
				disclosureKey: "surveys.disclosure.b2bSegmentMismatch",
				severity: "warning",
				missingField: "b2bSegmentMismatch",
			});
		}

		disclosures.push({
			questionCode: rawCode,
			indicatorCode: spec.code,
			disclosureKey: spec.disclosureKey,
			severity:
				spec.code === "WILLINGNESS_TO_PAY_BAND" ||
				spec.code === "PURCHASE_CHANNEL_PREFERENCE"
					? "warning"
					: "info",
		});

		if (
			spec.code === "PURCHASE_FREQUENCY" &&
			!segmentProfile?.recallPeriod?.trim()
		) {
			disclosures.push({
				questionCode: rawCode,
				indicatorCode: spec.code,
				disclosureKey: "surveys.disclosure.missingRecallPeriod",
				severity: "warning",
				missingField: "recallPeriod",
			});
		}

		if (
			spec.code === "B2B_SUPPLIER_CRITERIA" &&
			!segmentProfile?.buyerRole?.trim()
		) {
			disclosures.push({
				questionCode: rawCode,
				indicatorCode: spec.code,
				disclosureKey: "surveys.disclosure.missingBuyerRole",
				severity: "warning",
				missingField: "buyerRole",
			});
		}
	}

	return disclosures;
}

export function formatSegmentSummary(profile: SegmentProfile): string {
	const prefix = profile.customerType.toUpperCase();
	const parts = [
		profile.geography.trim(),
		profile.demographicsOrOrg.trim(),
		profile.behavior.trim(),
		profile.needsWants.trim(),
	].filter(Boolean);
	return `${prefix} — ${parts.join(" · ")}`.slice(0, 160);
}
