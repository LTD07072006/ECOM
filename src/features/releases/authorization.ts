import {
	createHash,
	createHmac,
	randomUUID,
	timingSafeEqual,
} from "node:crypto";
import { z } from "zod";
import { databasePool } from "../../db/pool";
import type { ReleaseRole } from "./operations";

export type OperatorIdentity = {
	role: ReleaseRole;
	actor: string;
};

export const OPERATOR_SESSION_COOKIE = "ecom_operator_session";
export const OPERATOR_SESSION_TTL_SECONDS = 2 * 60 * 60;

const sessions = {
	operator: {
		name: OPERATOR_SESSION_COOKIE,
		path: "/",
		ttl: OPERATOR_SESSION_TTL_SECONDS,
	},
	ai: { name: "ecom_ai_session", path: "/api/admin/ai", ttl: 15 * 60 },
};
type SessionScope = keyof typeof sessions;

const tokenPattern = /^[A-Za-z0-9_-]{43,128}$/;
const operatorIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,63}$/;
const isoExpiresAtSchema = z.union([
	z.iso.datetime({ offset: true }),
	z.iso.date(),
]);

let warnedInvalidOperatorConfig = false;

function warnInvalidOperatorConfig() {
	if (warnedInvalidOperatorConfig || process.env.NODE_ENV === "test") return;
	warnedInvalidOperatorConfig = true;
	console.warn(JSON.stringify({ event: "operator_config_invalid" }));
}

function parseExpiresAtMs(value: unknown): number | null {
	if (
		typeof value !== "string" ||
		!isoExpiresAtSchema.safeParse(value).success
	) {
		return null;
	}
	const ms = Date.parse(value);
	return Number.isFinite(ms) ? ms : null;
}

function digest(value: string) {
	return createHash("sha256").update(value).digest();
}

type ConfiguredOperator = {
	id: string;
	role: ReleaseRole;
	token: string;
	expiresAtMs?: number;
};

type ConfiguredOperators = {
	entries: ConfiguredOperator[];
	keyMaterial: string;
};

function isOperatorExpired(entry: ConfiguredOperator, nowMs: number) {
	return entry.expiresAtMs !== undefined && entry.expiresAtMs <= nowMs;
}

function loadConfiguredOperators(): ConfiguredOperators | null {
	if (process.env.ECOM_OPERATORS) {
		try {
			const parsed: unknown = JSON.parse(process.env.ECOM_OPERATORS);
			if (
				!Array.isArray(parsed) ||
				parsed.length === 0 ||
				parsed.length > 100
			) {
				warnInvalidOperatorConfig();
				return null;
			}
			const entries: ConfiguredOperator[] = [];
			for (const entry of parsed) {
				if (
					!entry ||
					typeof entry !== "object" ||
					Array.isArray(entry) ||
					typeof entry.id !== "string" ||
					!operatorIdPattern.test(entry.id) ||
					(entry.role !== "reviewer" && entry.role !== "steward") ||
					typeof entry.token !== "string" ||
					!tokenPattern.test(entry.token)
				) {
					warnInvalidOperatorConfig();
					return null;
				}
				let expiresAtMs: number | undefined;
				if (entry.expiresAt !== undefined) {
					const parsedMs = parseExpiresAtMs(entry.expiresAt);
					if (parsedMs === null) {
						warnInvalidOperatorConfig();
						return null;
					}
					expiresAtMs = parsedMs;
				}
				entries.push({
					id: entry.id,
					role: entry.role,
					token: entry.token,
					expiresAtMs,
				});
			}
			if (
				new Set(entries.map((entry) => entry.id.toLowerCase())).size !==
					entries.length ||
				new Set(entries.map((entry) => entry.token)).size !== entries.length
			) {
				warnInvalidOperatorConfig();
				return null;
			}
			return {
				entries,
				keyMaterial: process.env.ECOM_OPERATORS,
			};
		} catch {
			warnInvalidOperatorConfig();
			return null;
		}
	}

	if (
		process.env.ECOM_REQUIRE_NAMED_OPERATORS === "1" ||
		process.env.NODE_ENV === "production"
	) {
		return null;
	}

	const reviewer = process.env.RELEASE_REVIEWER_TOKEN;
	const steward = process.env.RELEASE_STEWARD_TOKEN;
	if (
		!reviewer ||
		!steward ||
		!tokenPattern.test(reviewer) ||
		!tokenPattern.test(steward) ||
		reviewer === steward
	) {
		return null;
	}

	return {
		entries: [
			{ id: "reviewer", role: "reviewer", token: reviewer },
			{ id: "steward", role: "steward", token: steward },
		],
		keyMaterial: `${reviewer}:${steward}`,
	};
}

function sessionSigningKey(
	config: ConfiguredOperators,
	scope: SessionScope,
): Buffer {
	const explicit = process.env.ECOM_SESSION_SECRET?.trim();
	const material =
		explicit && explicit.length >= 32 ? explicit : config.keyMaterial;
	return createHash("sha256")
		.update(`ecom-${scope}-session-v1:${material}`)
		.digest();
}

export function verifyOperatorToken(
	token: string,
	nowMs = Date.now(),
): OperatorIdentity | null {
	if (!tokenPattern.test(token)) return null;
	const config = loadConfiguredOperators();
	if (!config) return null;
	const actual = digest(token);
	let match: ConfiguredOperator | null = null;
	for (const entry of config.entries) {
		if (timingSafeEqual(actual, digest(entry.token))) {
			match = entry;
		}
	}
	if (!match || isOperatorExpired(match, nowMs)) return null;
	return { role: match.role, actor: match.id };
}

export function createOperatorSessionCookie(
	identity: OperatorIdentity,
	nowMs = Date.now(),
	scope: SessionScope = "operator",
): { value: string; expiresAt: string; header: string } | null {
	const config = loadConfiguredOperators();
	if (!config) return null;
	const entry = config.entries.find(
		(candidate) =>
			candidate.id === identity.actor && candidate.role === identity.role,
	);
	if (!entry || isOperatorExpired(entry, nowMs)) return null;
	const nowSeconds = Math.floor(nowMs / 1000);
	const { name, path, ttl } = sessions[scope];
	const defaultExpSeconds = nowSeconds + ttl;
	const expSeconds =
		entry.expiresAtMs === undefined
			? defaultExpSeconds
			: Math.min(defaultExpSeconds, Math.floor(entry.expiresAtMs / 1000));
	const maxAge = expSeconds - nowSeconds;
	if (maxAge <= 0) return null;
	const jti = randomUUID();
	const payload = Buffer.from(
		JSON.stringify({
			actor: identity.actor,
			role: identity.role,
			jti,
			exp: expSeconds,
		}),
		"utf8",
	).toString("base64url");
	const sig = createHmac("sha256", sessionSigningKey(config, scope))
		.update(payload)
		.digest("base64url");
	const value = `${payload}.${sig}`;
	const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
	const header = `${name}=${value}; HttpOnly; SameSite=Strict; Path=${path}; Max-Age=${maxAge}${secure}`;
	return {
		value,
		expiresAt: new Date(expSeconds * 1000).toISOString(),
		header,
	};
}

export function clearOperatorSessionCookie(
	scope: SessionScope = "operator",
): string {
	const { name, path } = sessions[scope];
	const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
	return `${name}=; HttpOnly; SameSite=Strict; Path=${path}; Max-Age=0${secure}`;
}

function readCookieValue(
	cookieHeader: string | null,
	name: string,
): string | null {
	if (!cookieHeader) return null;
	for (const part of cookieHeader.split(";")) {
		const index = part.indexOf("=");
		if (index <= 0) continue;
		if (part.slice(0, index).trim() === name) {
			return part.slice(index + 1).trim();
		}
	}
	return null;
}

export type OperatorSessionClaims = OperatorIdentity & {
	jti: string | null;
	exp: number;
};

const REVOKED_JTI_CACHE_MAX = 10_000;
const revokedJtiCache = new Map<string, number>();

function pruneRevokedJtiCache(nowSeconds: number) {
	if (revokedJtiCache.size <= REVOKED_JTI_CACHE_MAX) return;
	for (const [key, exp] of revokedJtiCache) {
		if (exp <= nowSeconds) revokedJtiCache.delete(key);
	}
	while (revokedJtiCache.size > REVOKED_JTI_CACHE_MAX) {
		const oldest = revokedJtiCache.keys().next().value;
		if (!oldest) break;
		revokedJtiCache.delete(oldest);
	}
}

export function extractOperatorSessionClaims(
	cookieHeader: string | null,
	nowMs = Date.now(),
	scope: SessionScope = "operator",
): OperatorSessionClaims | null {
	const raw = readCookieValue(cookieHeader, sessions[scope].name);
	if (!raw || raw.length > 1024) return null;
	const dot = raw.indexOf(".");
	if (dot <= 0 || dot !== raw.lastIndexOf(".")) return null;
	const payload = raw.slice(0, dot);
	const sig = raw.slice(dot + 1);
	if (!payload || !sig) return null;

	const config = loadConfiguredOperators();
	if (!config) return null;

	const expected = createHmac("sha256", sessionSigningKey(config, scope))
		.update(payload)
		.digest();
	const actual = Buffer.from(sig, "base64url");
	if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
		return null;
	}

	try {
		const decoded = JSON.parse(
			Buffer.from(payload, "base64url").toString("utf8"),
		) as { actor?: unknown; role?: unknown; jti?: unknown; exp?: unknown };
		if (
			typeof decoded.actor !== "string" ||
			(decoded.role !== "steward" && decoded.role !== "reviewer") ||
			typeof decoded.exp !== "number" ||
			decoded.exp <= Math.floor(nowMs / 1000)
		) {
			return null;
		}
		// Ensure the operator is still active and unexpired in the current configuration.
		const active = config.entries.some(
			(entry) =>
				entry.id === decoded.actor &&
				entry.role === decoded.role &&
				!isOperatorExpired(entry, nowMs),
		);
		if (!active) return null;
		const jti =
			typeof decoded.jti === "string" &&
			/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
				decoded.jti,
			)
				? decoded.jti.toLowerCase()
				: null;
		return {
			actor: decoded.actor,
			role: decoded.role,
			jti,
			exp: decoded.exp,
		};
	} catch {
		return null;
	}
}

export function verifyOperatorSessionCookie(
	cookieHeader: string | null,
	nowMs = Date.now(),
): OperatorIdentity | null {
	const claims = extractOperatorSessionClaims(cookieHeader, nowMs);
	return claims ? { actor: claims.actor, role: claims.role } : null;
}

export async function revokeOperatorSession(claims: {
	jti: string;
	actor: string;
	exp: number;
}): Promise<void> {
	const jti = claims.jti.toLowerCase();
	const nowSeconds = Math.floor(Date.now() / 1000);
	pruneRevokedJtiCache(nowSeconds);
	revokedJtiCache.set(jti, claims.exp);
	if (!process.env.DATABASE_URL) return;
	try {
		await databasePool()`
			insert into market_entry.revoked_operator_sessions (jti, actor, expires_at)
			values (${jti}::uuid, ${claims.actor}, to_timestamp(${claims.exp}))
			on conflict (jti) do nothing
		`;
	} catch {
		if (process.env.NODE_ENV === "production") {
			console.warn(JSON.stringify({ event: "session_revocation_db_error" }));
		}
	}
}

async function isOperatorSessionRevoked(jti: string): Promise<boolean> {
	const key = jti.toLowerCase();
	const nowSeconds = Math.floor(Date.now() / 1000);
	const cachedExp = revokedJtiCache.get(key);
	if (cachedExp !== undefined) {
		if (cachedExp > nowSeconds) return true;
		revokedJtiCache.delete(key);
	}
	if (!process.env.DATABASE_URL) return false;
	try {
		const [row] = await databasePool()<{ jti: string }[]>`
			select jti
			from market_entry.revoked_operator_sessions
			where jti = ${key}::uuid and expires_at > now()
			limit 1
		`;
		if (row) {
			pruneRevokedJtiCache(nowSeconds);
			revokedJtiCache.set(key, nowSeconds + OPERATOR_SESSION_TTL_SECONDS);
			return true;
		}
		return false;
	} catch {
		return process.env.NODE_ENV === "production";
	}
}

export async function verifyRequestOperatorSession(
	request: Request,
	scope: SessionScope = "operator",
): Promise<OperatorIdentity | null> {
	const authHeader = request.headers.get("authorization");
	if (authHeader !== null) {
		if (scope === "ai") return null;
		const token = authHeader.match(/^Bearer ([A-Za-z0-9_-]{43,128})$/)?.[1];
		return token ? verifyOperatorToken(token) : null;
	}
	const claims = extractOperatorSessionClaims(
		request.headers.get("cookie"),
		Date.now(),
		scope,
	);
	if (!claims || (scope === "ai" && !claims.jti)) return null;
	if (claims.jti && (await isOperatorSessionRevoked(claims.jti))) {
		return null;
	}
	return { actor: claims.actor, role: claims.role };
}

export function releaseIdentity(request: Request): OperatorIdentity | null {
	const authHeader = request.headers.get("authorization");
	if (authHeader !== null) {
		const token = authHeader.match(/^Bearer ([A-Za-z0-9_-]{43,128})$/)?.[1];
		return token ? verifyOperatorToken(token) : null;
	}
	return verifyOperatorSessionCookie(request.headers.get("cookie"));
}

export function releaseRole(request: Request): ReleaseRole | null {
	return releaseIdentity(request)?.role ?? null;
}
