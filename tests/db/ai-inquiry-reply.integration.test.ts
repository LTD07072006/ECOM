import { afterAll, describe, expect, test } from "bun:test";
import { databasePool } from "../../src/db/pool";
import { draftInquiryReply } from "../../src/features/ai/inquiry-reply-service";
import { createInquiry } from "../../src/features/inquiries/repository";

const run = process.env.RUN_DB_TESTS === "1";
const createdIds: string[] = [];

describe.skipIf(!run)(
	"grounded steward inquiry reply draft on live PostgreSQL",
	() => {
		afterAll(async () => {
			if (createdIds.length === 0) return;
			const sql = databasePool();
			await sql`delete from market_entry.inquiry_audit where inquiry_id = any(${createdIds}::uuid[])`;
			await sql`delete from market_entry.inquiry_notifications where inquiry_id = any(${createdIds}::uuid[])`;
			await sql`delete from market_entry.investor_inquiries where inquiry_id = any(${createdIds}::uuid[])`;
		});

		test("drafts grounded reply + clarifying questions without leaking PII and blocks anonymized inquiries", async () => {
			const sql = databasePool();
			const [haiPhong] = await sql<{ geo_id: string }[]>`
			select g.geo_id
			from market_entry.geo_units g
			join market_entry.geography_versions gv using (geography_version_id)
			where gv.status = 'active' and g.level = 'province' and g.admin_code = '31'
			limit 1
		`;
			expect(haiPhong).toBeDefined();

			const created = await createInquiry({
				email: "secret-investor@private-corp.vn",
				name: "Nguyen Private",
				organization: "Private Holdings Ltd",
				country: "Japan",
				sector: "Retail",
				message:
					"We want to enter Hai Phong retail; call me at 0912345678 or secret-investor@private-corp.vn.",
				geographyIds: [haiPhong.geo_id],
				noticeVersion: "2026-01",
			});
			createdIds.push(created.inquiryId);

			const outcome = await draftInquiryReply({
				referenceCode: created.referenceCode,
				locale: "vi",
				useClaude: false,
			});
			expect(outcome.ok).toBe(true);
			if (!outcome.ok) return;

			const draft = outcome.data;
			expect(draft.model).toBe("grounded-rules");
			expect(draft.subject).toContain(created.referenceCode);
			expect(draft.replyBody).toContain("Hải Phòng");
			expect(draft.replyBody).toContain("342/2026/NĐ-CP");
			expect(draft.replyBody).toContain("122/2025/QH15");
			expect(draft.replyBody).toContain(
				"không cấu thành ý kiến tư vấn pháp lý",
			);
			expect(draft.replyBody).not.toContain("secret-investor@private-corp.vn");
			expect(draft.replyBody).not.toContain("0912345678");
			expect(draft.replyBody).not.toContain("Nguyen Private");
			expect(draft.replyBody).not.toContain("Private Holdings Ltd");
			expect(draft.clarifyingQuestions.length).toBeGreaterThanOrEqual(3);
			expect(draft.warnings.some((w) => w.includes("91/2025/QH15"))).toBe(true);

			await sql`update market_entry.investor_inquiries set anonymized_at = now() where inquiry_id = ${created.inquiryId}`;
			const anonymizedOutcome = await draftInquiryReply({
				referenceCode: created.referenceCode,
				locale: "vi",
				useClaude: false,
			});
			expect(anonymizedOutcome).toMatchObject({ ok: false, status: 409 });
		});
	},
);
