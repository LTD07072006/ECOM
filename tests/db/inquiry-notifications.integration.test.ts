import { expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { databasePool } from "../../src/db/pool";
import { deliverInquiryNotifications } from "../../src/features/inquiries/notifications";
import type { sendMail } from "../../src/lib/mail";

const databaseTest = process.env.RUN_DB_TESTS === "1" ? test : test.skip;

databaseTest(
	"failed inquiry mail keeps one idempotency key and waits before each retry",
	async () => {
		const sql = databasePool();
		const [inquiry] = await sql<{ inquiry_id: string }[]>`
			insert into market_entry.investor_inquiries
				(reference_code, email, message, provenance, status, retention_at)
			values (${`INQ-2026-${randomBytes(4).toString("hex").toUpperCase()}`}, 'investor@example.test',
				'Retry verification.', '{}'::jsonb, 'new', now() + interval '1 year')
			returning inquiry_id`;
		const id = inquiry.inquiry_id;
		const keys: (string | undefined)[] = [];
		const sendImpl: typeof sendMail = async (_message, options) => {
			keys.push(options?.idempotencyKey);
			return { ok: false, error: "provider 500", retryable: true };
		};
		const deliver = () =>
			deliverInquiryNotifications(id, {
				sendImpl,
				stewardRecipient: "steward@example.test",
			});
		try {
			const [notification] = await sql<{ notification_id: string }[]>`
				insert into market_entry.inquiry_notifications (inquiry_id, kind, locale, status)
				values (${id}, 'steward_alert', 'en', 'pending') returning notification_id`;
			expect((await deliver()).failed).toBe(1);
			expect((await deliver()).processed).toBe(0);

			await sql`
				update market_entry.inquiry_notifications set created_at = now() - interval '3 minutes'
				where inquiry_id = ${id}`;
			expect((await deliver()).failed).toBe(1);
			expect((await deliver()).processed).toBe(0);
			expect(keys).toEqual(
				Array(2).fill(`ecom-inquiry/${notification.notification_id}`),
			);
		} finally {
			await sql`delete from market_entry.inquiry_notifications where inquiry_id = ${id}`;
			await sql`delete from market_entry.investor_inquiries where inquiry_id = ${id}`;
		}
	},
);
