import { expect, test } from "bun:test";
import {
	buildCmsAuditEvent,
	canTransitionContentStatus,
	validateCmsContent,
} from "../../src/features/content/cms-domain";

const validContent = {
	status: "draft" as const,
	title: { vi: "Cơ hội đầu tư", en: "Investment opportunity" },
	description: {
		vi: "Mô tả tiếng Việt đủ dài",
		en: "A sufficiently detailed English description",
	},
	officialUrl: "https://example.gov.vn/opportunity",
	claims: [
		{
			text: "Available land: 100 ha",
			sourceUrl: "https://example.gov.vn/data",
		},
	],
};

test("validates bilingual CMS content and source-backed quantitative claims", () => {
	expect(validateCmsContent(validContent)).toEqual({ ok: true, errors: [] });
});

test("rejects publication when translation or claim source is missing", () => {
	const result = validateCmsContent({
		...validContent,
		status: "published",
		title: { vi: "", en: "Investment opportunity" },
		claims: [{ text: "Available land: 100 ha", sourceUrl: null }],
	});
	expect(result.ok).toBe(false);
	if (!result.ok) {
		expect(result.errors).toContain("title.vi is required");
		expect(result.errors).toContain(
			"claims[0].sourceUrl must be a valid HTTPS URL",
		);
	}
});

test("allows only forward CMS workflow transitions", () => {
	expect(canTransitionContentStatus("draft", "review")).toBe(true);
	expect(canTransitionContentStatus("review", "published")).toBe(true);
	expect(canTransitionContentStatus("published", "expired")).toBe(true);
	expect(canTransitionContentStatus("draft", "published")).toBe(false);
	expect(canTransitionContentStatus("expired", "published")).toBe(false);
});

test("records immutable audit metadata for content changes", () => {
	const event = buildCmsAuditEvent({
		entityType: "opportunity",
		entityId: "opp-1",
		fromStatus: "draft",
		toStatus: "review",
		actor: "steward@example.gov.vn",
		note: "Ready for editorial review",
		changedAt: new Date("2026-11-28T00:00:00.000Z"),
	});
	expect(event).toMatchObject({
		entityType: "opportunity",
		fromStatus: "draft",
		toStatus: "review",
		actor: "steward@example.gov.vn",
	});
	expect(event.changedAt).toBe("2026-11-28T00:00:00.000Z");
});
