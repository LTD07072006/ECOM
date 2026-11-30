import { createHash, randomBytes } from "node:crypto";
import { databasePool } from "../../db/pool";
import { sendMail } from "../../lib/mail";
import { verifyRequestOperatorSession } from "../releases/authorization";

export const PORTAL_SESSION_COOKIE = "ecom_portal_session";
export const PORTAL_SESSION_SECONDS = 8 * 60 * 60;
const LOGIN_TOKEN_MINUTES = 15;
const MAX_TOKENS_PER_HOUR = 5;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export type OrgKind = "investor" | "advisor" | "park_developer" | "ipa";
export type ProjectIdentity =
	| { kind: "operator"; actor: string; role: "reviewer" | "steward" }
	| {
			kind: "external";
			actor: string; // "ext-<user uuid>", stored in site_project_members.actor
			role: "investor" | "partner";
			userId: string;
			email: string;
			orgId: string | null;
			orgKind: OrgKind | null;
			provinceCode: string | null;
	  };

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
export const externalActor = (userId: string) => `ext-${userId}`;

export function normalizeEmail(email: string): string | null {
	const e = email.trim().toLowerCase();
	return /^[^@\s]{1,64}@[a-z0-9.-]+\.[a-z]{2,}$/.test(e) && e.length <= 254
		? e
		: null;
}

function readCookie(header: string | null, name: string) {
	for (const part of (header ?? "").split(";")) {
		const i = part.indexOf("=");
		if (i > 0 && part.slice(0, i).trim() === name)
			return part.slice(i + 1).trim();
	}
	return null;
}

/** Operators (bearer / operator cookie) first, then an external portal session. */
export async function projectIdentity(
	request: Request,
): Promise<ProjectIdentity | null> {
	const operator = await verifyRequestOperatorSession(request);
	if (operator)
		return { kind: "operator", actor: operator.actor, role: operator.role };
	if (request.headers.get("authorization") !== null) return null;
	return portalSessionIdentity(
		readCookie(request.headers.get("cookie"), PORTAL_SESSION_COOKIE),
	);
}

export async function portalSessionIdentity(
	session: string | null,
): Promise<ProjectIdentity | null> {
	if (!session || !TOKEN_PATTERN.test(session)) return null;
	const [row] = await databasePool()<
		{
			user_id: string;
			email: string;
			org_id: string | null;
			kind: OrgKind | null;
			province_code: string | null;
		}[]
	>`
		select u.user_id, u.email, u.org_id, o.kind, o.province_code
		from market_entry.portal_sessions s
		join market_entry.portal_users u on u.user_id = s.user_id
		left join market_entry.portal_organizations o on o.org_id = u.org_id and o.status = 'active'
		where s.session_hash = ${sha256(session)} and s.expires_at > now() and u.disabled_at is null`;
	if (!row) return null;
	return {
		kind: "external",
		actor: externalActor(row.user_id),
		role:
			row.kind === "park_developer" || row.kind === "ipa"
				? "partner"
				: "investor",
		userId: row.user_id,
		email: row.email,
		orgId: row.org_id,
		orgKind: row.kind,
		provinceCode: row.province_code,
	};
}

/**
 * Who may receive a login link: an existing (invited) user, or an address on a
 * registered organisation's email domain (auto-provisioned into that org).
 */
async function resolveLoginUser(email: string): Promise<string | null> {
	const sql = databasePool();
	const [existing] = await sql<{ user_id: string; disabled_at: Date | null }[]>`
		select user_id, disabled_at from market_entry.portal_users where email = ${email}`;
	if (existing) return existing.disabled_at ? null : existing.user_id;
	const domain = email.split("@")[1];
	const [org] = await sql<{ org_id: string }[]>`
		select org_id from market_entry.portal_organizations
		where status = 'active' and ${domain} = any(email_domains) order by created_at limit 1`;
	if (!org) return null;
	const [created] = await sql<{ user_id: string }[]>`
		insert into market_entry.portal_users (email, org_id) values (${email}, ${org.org_id})
		on conflict (email) do update set email = excluded.email returning user_id`;
	return created.user_id;
}

/**
 * Always resolves without revealing whether the address is known. Returns the
 * link only when ECOM_PORTAL_DEV_LINKS=1 outside production (local testing).
 */
export async function requestLoginLink(
	rawEmail: string,
	origin: string,
): Promise<{ devLink?: string }> {
	const email = normalizeEmail(rawEmail);
	if (!email) return {};
	const sql = databasePool();
	const [recent] = await sql<{ n: number }[]>`
		select count(*)::int as n from market_entry.portal_login_tokens
		where email = ${email} and created_at > now() - interval '1 hour'`;
	if (recent.n >= MAX_TOKENS_PER_HOUR) return {};
	const userId = await resolveLoginUser(email);
	if (!userId) return {};
	const token = randomBytes(32).toString("base64url");
	await sql`
		insert into market_entry.portal_login_tokens (token_hash, email, expires_at)
		values (${sha256(token)}, ${email}, now() + make_interval(mins => ${LOGIN_TOKEN_MINUTES}))`;
	const link = `${origin}/portal/verify#${token}`;
	await sendMail({
		to: email,
		subject: "Đăng nhập Cổng nhà đầu tư ECOM / ECOM portal sign-in",
		text: `Mở liên kết sau trong ${LOGIN_TOKEN_MINUTES} phút để đăng nhập (dùng một lần):\n${link}\n\nOpen within ${LOGIN_TOKEN_MINUTES} minutes to sign in (single use). Ignore this email if you did not request it.`,
	});
	const devLinks =
		process.env.ECOM_PORTAL_DEV_LINKS === "1" &&
		process.env.NODE_ENV !== "production";
	return devLinks ? { devLink: link } : {};
}

/** Consume a one-time login token; returns a new session token or null. */
export async function consumeLoginToken(
	token: string,
): Promise<{ session: string; maxAge: number } | null> {
	if (!TOKEN_PATTERN.test(token)) return null;
	return databasePool().begin(async (tx) => {
		const [row] = await tx<{ email: string }[]>`
			update market_entry.portal_login_tokens set used_at = now()
			where token_hash = ${sha256(token)} and used_at is null and expires_at > now()
			returning email`;
		if (!row) return null;
		const [user] = await tx<{ user_id: string }[]>`
			update market_entry.portal_users set last_login_at = now()
			where email = ${row.email} and disabled_at is null returning user_id`;
		if (!user) return null;
		const session = randomBytes(32).toString("base64url");
		await tx`delete from market_entry.portal_sessions where user_id = ${user.user_id} and expires_at < now()`;
		await tx`
			insert into market_entry.portal_sessions (session_hash, user_id, expires_at)
			values (${sha256(session)}, ${user.user_id}, now() + make_interval(secs => ${PORTAL_SESSION_SECONDS}))`;
		return { session, maxAge: PORTAL_SESSION_SECONDS };
	});
}

export async function endPortalSession(session: string | null) {
	if (session && TOKEN_PATTERN.test(session))
		await databasePool()`delete from market_entry.portal_sessions where session_hash = ${sha256(session)}`;
}

export function portalSessionCookie(session: string, maxAge: number) {
	const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
	// Lax: the first request after the email link is a cross-site navigation.
	return `${PORTAL_SESSION_COOKIE}=${session}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
}

export function clearPortalSessionCookie() {
	const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
	return `${PORTAL_SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`;
}

/** Invite by email (any domain): creates a pending portal user if needed. Returns its project actor. */
export async function ensureInvitedUser(
	rawEmail: string,
	invitedBy: string,
): Promise<string | null> {
	const email = normalizeEmail(rawEmail);
	if (!email) return null;
	const domain = email.split("@")[1];
	const [row] = await databasePool()<{ user_id: string }[]>`
		insert into market_entry.portal_users (email, org_id, invited_by)
		values (${email}, (select org_id from market_entry.portal_organizations
			where status = 'active' and ${domain} = any(email_domains) order by created_at limit 1), ${invitedBy})
		on conflict (email) do update set email = excluded.email
		returning user_id`;
	return externalActor(row.user_id);
}

export async function createOrganization(input: {
	name: string;
	kind: OrgKind;
	emailDomains: string[];
	provinceCode: string | null;
	createdBy: string;
}) {
	const [row] = await databasePool()<{ org_id: string }[]>`
		insert into market_entry.portal_organizations (name, kind, email_domains, province_code, created_by)
		values (${input.name}, ${input.kind}, ${input.emailDomains}, ${input.provinceCode}, ${input.createdBy})
		returning org_id`;
	return row.org_id;
}

export async function listOrganizations() {
	return databasePool()<
		{
			org_id: string;
			name: string;
			kind: OrgKind;
			email_domains: string[];
			province_code: string | null;
			status: string;
			users: number;
		}[]
	>`
		select o.org_id, o.name, o.kind, o.email_domains, o.province_code, o.status,
			(select count(*)::int from market_entry.portal_users u where u.org_id = o.org_id) as users
		from market_entry.portal_organizations o order by o.created_at desc limit 200`;
}

/** Attach the email of portal users ("ext-<uuid>" actors) to member rows. */
export async function withMemberEmails<T extends { actor: string }>(
	members: T[],
) {
	const ids = members.flatMap((m) =>
		m.actor.startsWith("ext-") ? [m.actor.slice(4)] : [],
	);
	if (ids.length === 0)
		return members.map((m) => ({ ...m, email: null as string | null }));
	const rows = await databasePool()<{ user_id: string; email: string }[]>`
		select user_id, email from market_entry.portal_users where user_id = any(${ids}::uuid[])`;
	const byId = new Map(rows.map((r) => [r.user_id, r.email]));
	return members.map((m) => ({
		...m,
		email: m.actor.startsWith("ext-")
			? (byId.get(m.actor.slice(4)) ?? null)
			: null,
	}));
}

/** Signed-in park-developer / IPA partner, or null. */
export async function requirePartner(request: Request) {
	const identity = await projectIdentity(request);
	return identity?.kind === "external" &&
		identity.role === "partner" &&
		identity.orgId
		? identity
		: null;
}
