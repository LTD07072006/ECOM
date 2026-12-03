import {
	createHash,
	randomBytes,
	scrypt as scryptCb,
	timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { databasePool } from "../../db/pool";

const scrypt = promisify(scryptCb) as (
	password: string,
	salt: string,
	keylen: number,
) => Promise<Buffer>;

export const MEMO_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const MEMO_SESSION_COOKIE = "ecom_memo_session";
export const MEMO_SESSION_SECONDS = 4 * 60 * 60;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

export const sha256 = (value: string) =>
	createHash("sha256").update(value).digest("hex");

async function hashPassword(password: string, salt: string) {
	return (await scrypt(password, salt, 32)).toString("hex");
}

export type MemoShareSummary = {
	id: string;
	label: string;
	expiresAt: string;
	createdBy: string;
	createdAt: string;
	revokedAt: string | null;
	viewCount: number;
};

export async function createMemoShare(input: {
	projectId: string;
	actor: string;
	label: string;
	password: string;
	expiresInDays: number;
	payload: object;
}): Promise<{ id: string; token: string; expiresAt: string }> {
	const token = randomBytes(32).toString("base64url");
	const salt = randomBytes(16).toString("hex");
	const passwordHash = await hashPassword(input.password, salt);
	const sql = databasePool();
	const [row] = await sql<{ share_id: string; expires_at: Date }[]>`
		insert into market_entry.project_memo_shares
			(project_id, label, token_hash, password_salt, password_hash, payload, expires_at, created_by)
		values (${input.projectId}, ${input.label}, ${sha256(token)}, ${salt}, ${passwordHash},
			${sql.json(input.payload as never)}, now() + make_interval(days => ${input.expiresInDays}), ${input.actor})
		returning share_id, expires_at`;
	return {
		id: row.share_id,
		token,
		expiresAt: new Date(row.expires_at).toISOString(),
	};
}

export async function listMemoShares(
	projectId: string,
): Promise<MemoShareSummary[]> {
	const rows = await databasePool()<
		{
			share_id: string;
			label: string;
			expires_at: Date;
			created_by: string;
			created_at: Date;
			revoked_at: Date | null;
			view_count: number;
		}[]
	>`
		select share_id, label, expires_at, created_by, created_at, revoked_at, view_count
		from market_entry.project_memo_shares where project_id = ${projectId}
		order by created_at desc limit 50`;
	return rows.map((r) => ({
		id: r.share_id,
		label: r.label,
		expiresAt: new Date(r.expires_at).toISOString(),
		createdBy: r.created_by,
		createdAt: new Date(r.created_at).toISOString(),
		revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
		viewCount: r.view_count,
	}));
}

export async function revokeMemoShare(projectId: string, shareId: string) {
	const sql = databasePool();
	const rows = await sql`
		update market_entry.project_memo_shares set revoked_at = coalesce(revoked_at, now())
		where project_id = ${projectId} and share_id = ${shareId} returning 1`;
	await sql`delete from market_entry.project_memo_sessions where share_id = ${shareId}`;
	return rows.length > 0;
}

type ShareRow = {
	share_id: string;
	label: string;
	password_salt: string;
	password_hash: string;
	expires_at: Date;
	revoked_at: Date | null;
	locked_until: Date | null;
	failed_attempts: number;
};

async function activeShare(token: string): Promise<ShareRow | null> {
	if (!MEMO_TOKEN_PATTERN.test(token)) return null;
	const [row] = await databasePool()<ShareRow[]>`
		select share_id, label, password_salt, password_hash, expires_at, revoked_at, locked_until, failed_attempts
		from market_entry.project_memo_shares where token_hash = ${sha256(token)}`;
	if (!row || row.revoked_at || new Date(row.expires_at) <= new Date())
		return null;
	return row;
}

export type UnlockResult =
	| { ok: true; session: string; maxAge: number }
	| { ok: false; reason: "not_found" | "locked" | "wrong_password" };

export async function unlockMemoShare(
	token: string,
	password: string,
): Promise<UnlockResult> {
	const share = await activeShare(token);
	if (!share) return { ok: false, reason: "not_found" };
	if (share.locked_until && new Date(share.locked_until) > new Date())
		return { ok: false, reason: "locked" };
	const expected = Buffer.from(share.password_hash, "hex");
	const actual = Buffer.from(
		await hashPassword(password, share.password_salt),
		"hex",
	);
	const sql = databasePool();
	if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
		await sql`
			update market_entry.project_memo_shares set
				failed_attempts = case when failed_attempts + 1 >= ${MAX_FAILED} then 0 else failed_attempts + 1 end,
				locked_until = case when failed_attempts + 1 >= ${MAX_FAILED}
					then now() + make_interval(mins => ${LOCK_MINUTES}) else locked_until end
			where share_id = ${share.share_id}`;
		return { ok: false, reason: "wrong_password" };
	}
	const session = randomBytes(32).toString("base64url");
	const maxAge = await sql.begin(async (tx) => {
		const [current] = await tx<{ expires_at: Date }[]>`
			select expires_at
			from market_entry.project_memo_shares
			where share_id = ${share.share_id}
				and revoked_at is null
			for update
		`;
		if (!current || new Date(current.expires_at) <= new Date()) return null;

		const remaining = Math.floor(
			(new Date(current.expires_at).getTime() - Date.now()) / 1000,
		);
		if (remaining <= 0) return null;

		const sessionMaxAge = Math.min(
			MEMO_SESSION_SECONDS,
			Math.max(1, remaining),
		);
		await tx`update market_entry.project_memo_shares set failed_attempts = 0, locked_until = null where share_id = ${share.share_id}`;
		await tx`delete from market_entry.project_memo_sessions where share_id = ${share.share_id} and expires_at < now()`;
		await tx`insert into market_entry.project_memo_sessions (session_hash, share_id, expires_at)
			values (${sha256(session)}, ${share.share_id}, now() + make_interval(secs => ${sessionMaxAge}))`;
		return sessionMaxAge;
	});
	if (maxAge === null) return { ok: false, reason: "not_found" };
	return { ok: true, session, maxAge };
}

/** Payload for a token + session cookie pair, or null (expired, revoked, wrong session). */
export async function readMemoShare(
	token: string,
	session: string | null,
): Promise<{ label: string; expiresAt: string; payload: unknown } | null> {
	if (!session || !/^[A-Za-z0-9_-]{43}$/.test(session)) return null;
	const share = await activeShare(token);
	if (!share) return null;
	const sql = databasePool();
	const [row] = await sql<{ payload: unknown }[]>`
		select s.payload from market_entry.project_memo_shares s
		join market_entry.project_memo_sessions x on x.share_id = s.share_id
		where s.share_id = ${share.share_id} and x.session_hash = ${sha256(session)} and x.expires_at > now()`;
	if (!row) return null;
	await sql`update market_entry.project_memo_shares set view_count = view_count + 1 where share_id = ${share.share_id}`;
	return {
		label: share.label,
		expiresAt: new Date(share.expires_at).toISOString(),
		payload: row.payload,
	};
}

export async function memoShareExists(token: string) {
	return (await activeShare(token)) !== null;
}

export function memoSessionCookie(
	token: string,
	session: string,
	maxAge: number,
) {
	const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
	return `${MEMO_SESSION_COOKIE}=${session}; HttpOnly; SameSite=Strict; Path=/memo/${token}; Max-Age=${maxAge}${secure}`;
}
