import { safeSourceUrl } from "../../lib/source-url";

export type CmsContentStatus = "draft" | "review" | "published" | "expired";

export type CmsLocalizedText = { vi: string; en: string };

export type CmsContentClaim = {
	text: string;
	sourceUrl: string | null;
};

export type CmsContentInput = {
	status: CmsContentStatus;
	title: CmsLocalizedText;
	description: CmsLocalizedText;
	officialUrl: string;
	claims: CmsContentClaim[];
};

export type CmsAuditEvent = {
	entityType:
		| "country"
		| "sector"
		| "province"
		| "opportunity"
		| "incentive"
		| "contact";
	entityId: string;
	fromStatus: CmsContentStatus;
	toStatus: CmsContentStatus;
	actor: string;
	note: string;
	changedAt: string;
};

export function buildCmsAuditEvent(
	input: Omit<CmsAuditEvent, "changedAt"> & { changedAt?: Date },
): CmsAuditEvent {
	return {
		...input,
		changedAt: (input.changedAt ?? new Date()).toISOString(),
	};
}

export function validateCmsContent(
	input: CmsContentInput,
): { ok: true; errors: [] } | { ok: false; errors: string[] } {
	const errors: string[] = [];
	for (const locale of ["vi", "en"] as const) {
		if (!input.title[locale]?.trim())
			errors.push(`title.${locale} is required`);
		if (!input.description[locale]?.trim())
			errors.push(`description.${locale} is required`);
	}
	if (!safeSourceUrl(input.officialUrl))
		errors.push("officialUrl must be a valid HTTPS URL");
	input.claims.forEach((claim, index) => {
		if (!claim.text.trim()) errors.push(`claims[${index}].text is required`);
		if (!safeSourceUrl(claim.sourceUrl)) {
			errors.push(`claims[${index}].sourceUrl must be a valid HTTPS URL`);
		}
	});
	if (input.status === "published" && errors.length > 0) {
		return { ok: false, errors };
	}
	return errors.length > 0 ? { ok: false, errors } : { ok: true, errors: [] };
}

export function canTransitionContentStatus(
	from: CmsContentStatus,
	to: CmsContentStatus,
): boolean {
	if (from === to) return true;
	return (
		(from === "draft" && to === "review") ||
		(from === "review" && to === "published") ||
		(from === "published" && to === "expired")
	);
}
