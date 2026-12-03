import type { TransactionSql } from "postgres";
import { databasePool } from "../../db/pool";
import { mailTransport, sendMail } from "../../lib/mail";

export function projectEmailOrigin() {
	const url = URL.parse(process.env.ECOM_PROJECT_EMAIL_ORIGIN?.trim() ?? "");
	return url?.protocol === "https:" && !url.username && !url.password
		? url.origin
		: null;
}

export function projectEmailDeliveryConfigured() {
	return Boolean(
		projectEmailOrigin() &&
			mailTransport() === "resend" &&
			process.env.ECOM_MAIL_FROM?.trim() &&
			process.env.RESEND_API_KEY?.trim(),
	);
}

export async function projectEmailEnabled(projectId: string, userId: string) {
	const [entry] = await databasePool()`
		select 1 from market_entry.project_email_preferences
		where project_id = ${projectId} and user_id = ${userId}`;
	return Boolean(entry);
}

export async function setProjectEmail(
	projectId: string,
	userId: string,
	enabled: boolean,
) {
	const sql = databasePool();
	if (!enabled) {
		await sql`delete from market_entry.project_email_preferences
			where project_id = ${projectId} and user_id = ${userId}`;
		return false;
	}
	return sql.begin(async (tx) => {
		const [member] = await tx`
			select 1 from market_entry.site_project_members m
			join market_entry.portal_users u on m.actor = 'ext-' || u.user_id::text
			where m.project_id = ${projectId} and u.user_id = ${userId} and u.disabled_at is null
			for key share of m`;
		if (!member) return false;
		await tx`
			insert into market_entry.project_email_preferences (project_id, user_id)
			values (${projectId}, ${userId}) on conflict do nothing`;
		return true;
	});
}

export async function queueProjectEmail(
	tx: TransactionSql,
	projectId: string,
	notificationId: string,
) {
	await tx`
		insert into market_entry.project_email_deliveries (notification_id, user_id)
		select ${notificationId}, p.user_id
		from market_entry.project_email_preferences p
		join market_entry.portal_users u on u.user_id = p.user_id and u.disabled_at is null
		join market_entry.site_project_members m on m.project_id = p.project_id
			and m.actor = 'ext-' || p.user_id::text
		where p.project_id = ${projectId}
		on conflict do nothing`;
}

export async function flushProjectEmails(
	{
		dryRun,
		limit,
	}: {
		dryRun: boolean;
		limit: number;
	},
	deliver: typeof sendMail = sendMail,
) {
	const sql = databasePool();
	const origin = projectEmailOrigin();
	const summary = {
		pending: 0,
		sent: 0,
		skipped: 0,
		failed: 0,
		deferred: 0,
		configured: projectEmailDeliveryConfigured(),
	};
	if (dryRun || !summary.configured || !origin) {
		const [row] = await sql<
			{ pending: number }[]
		>`select count(*)::int as pending
			from market_entry.project_email_deliveries where status = 'pending'`;
		return { ...summary, pending: row.pending };
	}
	await sql`delete from market_entry.project_email_deliveries
		where (notification_id, user_id) in (
			select notification_id, user_id from market_entry.project_email_deliveries
			where created_at < now() - interval '30 days' limit 1000
		)`;
	for (let i = 0; i < limit; i++) {
		const state = await sql.begin(async (tx) => {
			const [job] = await tx<
				{
					notification_id: string;
					user_id: string;
					email: string | null;
					attempts: number;
					eligible: boolean;
					project_id: string;
				}[]
			>`
				select d.notification_id, d.user_id, d.attempts, u.email, n.project_id,
					(u.disabled_at is null and p.user_id is not null and m.actor is not null
						and p.enabled_at <= d.created_at and d.created_at > now() - interval '23 hours') as eligible
				from market_entry.project_email_deliveries d
				join market_entry.project_notifications n using (notification_id)
				join market_entry.portal_users u using (user_id)
				left join market_entry.project_email_preferences p on p.project_id = n.project_id and p.user_id = d.user_id
				left join market_entry.site_project_members m on m.project_id = n.project_id
					and m.actor = 'ext-' || d.user_id::text
				where d.status = 'pending' and d.next_attempt_at <= now()
				order by d.next_attempt_at, d.notification_id, d.user_id
				limit 1 for update of d skip locked`;
			if (!job) return null;
			const result =
				job.eligible && job.email
					? await deliver(
							{
								to: job.email,
								subject: "ECOM · Thông báo dự án / Project notification",
								text: `Dự án của bạn có cập nhật. Đăng nhập ECOM để xem và thay đổi tùy chọn nhận email.\nYour project has an update. Sign in to ECOM to view it and manage email preferences.\n\n${origin}/projects/${job.project_id}`,
							},
							{
								idempotencyKey: `ecom-project/${job.notification_id}/${job.user_id}`,
							},
						)
					: null;
			const attempts = job.attempts + (result ? 1 : 0);
			const status = !result
				? "skipped"
				: result.ok
					? "sent"
					: result.retryable && attempts < 5
						? "pending"
						: "failed";
			await tx`update market_entry.project_email_deliveries
				set status = ${status}, attempts = ${attempts},
					next_attempt_at = now() + make_interval(mins => ${2 ** attempts})
				where notification_id = ${job.notification_id} and user_id = ${job.user_id}`;
			return status === "pending" ? "deferred" : status;
		});
		if (state === null) break;
		summary[state]++;
	}
	return summary;
}
