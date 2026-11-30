import { createHash, randomBytes } from "node:crypto";
import { databasePool } from "../../db/pool";
import {
	normalizeOrigin,
	type PartnerApiScope,
	parseAllowedOriginsEnv,
	signEmbedToken,
} from "./origins";

export type PartnerApiClientStatus = "active" | "revoked";

export type PartnerApiClientSummary = {
	clientId: string;
	orgId: string | null;
	name: string;
	keyPrefix: string;
	scopes: PartnerApiScope[];
	allowedOrigins: string[];
	rateLimitPerMin: number;
	status: PartnerApiClientStatus;
	createdBy: string;
	createdAt: string;
	expiresAt: string | null;
	revokedAt: string | null;
	lastUsedAt: string | null;
};

type ClientRow = {
	client_id: string;
	org_id: string | null;
	name: string;
	key_prefix: string;
	scopes: PartnerApiScope[];
	allowed_origins: string[];
	rate_limit_per_min: number;
	status: PartnerApiClientStatus;
	created_by: string;
	created_at: Date;
	expires_at: Date | null;
	revoked_at: Date | null;
	last_used_at: Date | null;
};

const API_KEY_PATTERN = /^ecom_pk_[A-Za-z0-9_-]{24,112}$/;
let nextPartnerQuotaCleanup = 0;

function sha256Hex(value: string): string {
	return createHash("sha256").update(value, "utf8").digest("hex");
}

function rowToClientSummary(row: ClientRow): PartnerApiClientSummary {
	return {
		clientId: row.client_id,
		orgId: row.org_id,
		name: row.name,
		keyPrefix: row.key_prefix,
		scopes: [...row.scopes],
		allowedOrigins: [...row.allowed_origins],
		rateLimitPerMin: row.rate_limit_per_min,
		status: row.status,
		createdBy: row.created_by,
		createdAt: row.created_at.toISOString(),
		expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
		revokedAt: row.revoked_at ? row.revoked_at.toISOString() : null,
		lastUsedAt: row.last_used_at ? row.last_used_at.toISOString() : null,
	};
}

export function generatePartnerApiKey() {
	const rawKey = `ecom_pk_${randomBytes(32).toString("base64url")}`;
	return {
		rawKey,
		keyPrefix: rawKey.slice(0, 14),
		keyHash: sha256Hex(rawKey),
	};
}

export function normalizeAllowedOriginsList(rawOrigins: readonly string[]):
	| {
			ok: true;
			origins: string[];
	  }
	| {
			ok: false;
			invalidOrigin: string;
	  } {
	const out: string[] = [];
	for (const raw of rawOrigins) {
		const trimmed = raw.trim();
		if (!trimmed) continue;
		const clean = normalizeOrigin(trimmed);
		if (!clean) {
			return { ok: false, invalidOrigin: trimmed };
		}
		if (!out.includes(clean)) out.push(clean);
	}
	return { ok: true, origins: out };
}

export function partnerCorsHeaders(
	request: Request,
	allowedOrigins: readonly string[],
): Record<string, string> {
	const headers: Record<string, string> = {
		Vary: "Origin",
	};
	const originHeader = request.headers.get("origin");
	if (!originHeader) return headers;
	const normalized = normalizeOrigin(originHeader);
	if (normalized && allowedOrigins.includes(normalized)) {
		headers["Access-Control-Allow-Origin"] = normalized;
		headers["Access-Control-Allow-Methods"] = "GET, OPTIONS";
		headers["Access-Control-Allow-Headers"] =
			"Authorization, X-API-Key, Content-Type";
		headers["Access-Control-Max-Age"] = "600";
	}
	return headers;
}

export async function issueEmbedTokenForClient(
	client: Pick<
		PartnerApiClientSummary,
		"clientId" | "allowedOrigins" | "scopes"
	>,
	ttlSeconds = 90 * 24 * 60 * 60,
): Promise<string | null> {
	const secret = process.env.ECOM_EMBED_SECRET?.trim() ?? "";
	if (
		secret.length < 32 ||
		!client.scopes.includes("widget:embed") ||
		client.allowedOrigins.length === 0
	) {
		return null;
	}
	const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
	return signEmbedToken(
		{
			clientId: client.clientId,
			origins: client.allowedOrigins,
			exp,
		},
		secret,
	);
}

export async function listPartnerApiClients(): Promise<
	PartnerApiClientSummary[]
> {
	const rows = await databasePool()<ClientRow[]>`
		select
			client_id, org_id, name, key_prefix, scopes, allowed_origins,
			rate_limit_per_min, status, created_by, created_at,
			expires_at, revoked_at, last_used_at
		from market_entry.partner_api_clients
		order by created_at desc
		limit 200
	`;
	return rows.map(rowToClientSummary);
}

export async function createPartnerApiClient(input: {
	name: string;
	orgId?: string | null;
	scopes: PartnerApiScope[];
	allowedOrigins: string[];
	rateLimitPerMin: number;
	expiresAt?: Date | null;
	createdBy: string;
}): Promise<{
	client: PartnerApiClientSummary;
	apiKey: string;
	embedToken: string | null;
}> {
	const generated = generatePartnerApiKey();
	const [row] = await databasePool()<ClientRow[]>`
		insert into market_entry.partner_api_clients (
			org_id, name, key_prefix, key_hash, scopes, allowed_origins,
			rate_limit_per_min, created_by, expires_at
		)
		values (
			${input.orgId ?? null},
			${input.name},
			${generated.keyPrefix},
			${generated.keyHash},
			${input.scopes}::text[],
			${input.allowedOrigins}::text[],
			${input.rateLimitPerMin},
			${input.createdBy},
			${input.expiresAt ?? null}
		)
		returning
			client_id, org_id, name, key_prefix, scopes, allowed_origins,
			rate_limit_per_min, status, created_by, created_at,
			expires_at, revoked_at, last_used_at
	`;
	const client = rowToClientSummary(row);
	const embedToken = await issueEmbedTokenForClient(client);
	return { client, apiKey: generated.rawKey, embedToken };
}

export async function updatePartnerApiClient(
	clientId: string,
	patch: {
		name?: string;
		scopes?: PartnerApiScope[];
		allowedOrigins?: string[];
		rateLimitPerMin?: number;
		status?: PartnerApiClientStatus;
		rotateKey?: boolean;
	},
): Promise<{
	client: PartnerApiClientSummary;
	apiKey: string | null;
	embedToken: string | null;
} | null> {
	const generated = patch.rotateKey ? generatePartnerApiKey() : null;
	const [row] = await databasePool()<ClientRow[]>`
		update market_entry.partner_api_clients
		set
			name = coalesce(${patch.name ?? null}, name),
			scopes = coalesce(${patch.scopes ?? null}::text[], scopes),
			allowed_origins = coalesce(${patch.allowedOrigins ?? null}::text[], allowed_origins),
			rate_limit_per_min = coalesce(${patch.rateLimitPerMin ?? null}, rate_limit_per_min),
			status = coalesce(${patch.status ?? null}, status),
			revoked_at = case
				when ${patch.status ?? null} = 'revoked' then coalesce(revoked_at, now())
				when ${patch.status ?? null} = 'active' then null
				else revoked_at
			end,
			key_prefix = coalesce(${generated?.keyPrefix ?? null}, key_prefix),
			key_hash = coalesce(${generated?.keyHash ?? null}, key_hash)
		where client_id = ${clientId}::uuid
		returning
			client_id, org_id, name, key_prefix, scopes, allowed_origins,
			rate_limit_per_min, status, created_by, created_at,
			expires_at, revoked_at, last_used_at
	`;
	if (!row) return null;
	const client = rowToClientSummary(row);
	const embedToken =
		client.status === "active" ? await issueEmbedTokenForClient(client) : null;
	return { client, apiKey: generated?.rawKey ?? null, embedToken };
}

function extractApiKey(request: Request): string | null {
	const xKey = request.headers.get("x-api-key")?.trim();
	if (xKey) return API_KEY_PATTERN.test(xKey) ? xKey : null;
	const auth = request.headers.get("authorization") ?? "";
	const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
	if (!match) return null;
	const token = match[1].trim();
	return API_KEY_PATTERN.test(token) ? token : null;
}

export async function authenticatePartnerApiKey(
	request: Request,
	requiredScope?: PartnerApiScope,
): Promise<
	| {
			ok: true;
			client: PartnerApiClientSummary;
			corsHeaders: Record<string, string>;
	  }
	| {
			ok: false;
			status: 401 | 403;
			message: string;
			corsHeaders: Record<string, string>;
	  }
> {
	const rawKey = extractApiKey(request);
	if (!rawKey) {
		return {
			ok: false,
			status: 401,
			message: "A valid Partner API key is required.",
			corsHeaders: { Vary: "Origin" },
		};
	}
	const keyHash = sha256Hex(rawKey);
	const [row] = await databasePool()<ClientRow[]>`
		select
			client_id, org_id, name, key_prefix, scopes, allowed_origins,
			rate_limit_per_min, status, created_by, created_at,
			expires_at, revoked_at, last_used_at
		from market_entry.partner_api_clients
		where key_hash = ${keyHash}
		limit 1
	`;
	if (
		!row ||
		row.status !== "active" ||
		(row.expires_at && row.expires_at.valueOf() <= Date.now())
	) {
		return {
			ok: false,
			status: 401,
			message: "Partner API key is invalid, revoked, or expired.",
			corsHeaders: { Vary: "Origin" },
		};
	}

	const client = rowToClientSummary(row);
	const originHeader = request.headers.get("origin");
	if (originHeader !== null) {
		const normalizedOrigin = normalizeOrigin(originHeader);
		if (
			!normalizedOrigin ||
			client.allowedOrigins.length === 0 ||
			!client.allowedOrigins.includes(normalizedOrigin)
		) {
			return {
				ok: false,
				status: 403,
				message: "Origin is not included in this partner client's allowlist.",
				corsHeaders: { Vary: "Origin" },
			};
		}
	}

	const corsHeaders = partnerCorsHeaders(request, client.allowedOrigins);
	if (requiredScope && !client.scopes.includes(requiredScope)) {
		return {
			ok: false,
			status: 403,
			message: `Partner API key lacks required scope: ${requiredScope}.`,
			corsHeaders,
		};
	}

	void databasePool()`
		update market_entry.partner_api_clients
		set last_used_at = now()
		where client_id = ${client.clientId}::uuid
		  and (last_used_at is null or last_used_at < now() - interval '1 minute')
	`.catch(() => {});

	return { ok: true, client, corsHeaders };
}

export async function consumePartnerQuota(
	clientId: string,
	limitPerMin: number,
): Promise<{
	allowed: boolean;
	limit: number;
	remaining: number;
	resetAt: string;
	retryAfterSeconds: number;
}> {
	const sql = databasePool();
	const now = Date.now();
	if (now >= nextPartnerQuotaCleanup) {
		nextPartnerQuotaCleanup = now + 5 * 60_000;
		void sql`
			delete from market_entry.partner_api_quotas
			where window_start < statement_timestamp() - interval '7 days'
		`.catch(() => {});
	}
	const [row] = await sql<
		{
			requests: number;
			reset_iso: string;
			retry_after: number;
		}[]
	>`
		insert into market_entry.partner_api_quotas (client_id, window_start, requests)
		values (${clientId}::uuid, date_trunc('minute', statement_timestamp()), 1)
		on conflict (client_id, window_start) do update set
			requests = least(partner_api_quotas.requests + 1, ${limitPerMin + 1})
		returning
			requests,
			to_char(
				(date_trunc('minute', statement_timestamp()) + interval '1 minute') at time zone 'UTC',
				'YYYY-MM-DD"T"HH24:MI:SS"Z"'
			) as reset_iso,
			greatest(
				1,
				ceil(extract(epoch from (date_trunc('minute', statement_timestamp()) + interval '1 minute' - clock_timestamp())))
			)::int as retry_after
	`;
	const used = row?.requests ?? 1;
	const allowed = used <= limitPerMin;
	return {
		allowed,
		limit: limitPerMin,
		remaining: Math.max(0, limitPerMin - Math.min(used, limitPerMin)),
		resetAt:
			row?.reset_iso ??
			new Date(Math.ceil(now / 60_000) * 60_000).toISOString(),
		retryAfterSeconds: row?.retry_after ?? 60,
	};
}

export async function getPartnerUsageSummary(clientId: string) {
	const sql = databasePool();
	const [row] = await sql<
		{
			current_minute: number;
			last_24h: number;
		}[]
	>`
		select
			coalesce(sum(requests) filter (where window_start = date_trunc('minute', statement_timestamp())), 0)::int as current_minute,
			coalesce(sum(requests) filter (where window_start >= statement_timestamp() - interval '24 hours'), 0)::int as last_24h
		from market_entry.partner_api_quotas
		where client_id = ${clientId}::uuid
	`;
	return {
		currentMinuteRequests: row?.current_minute ?? 0,
		last24HoursRequests: row?.last_24h ?? 0,
	};
}

export async function isAllowedPartnerCorsOrigin(
	originHeader: string | null,
): Promise<string | null> {
	if (!originHeader) return null;
	const normalized = normalizeOrigin(originHeader);
	if (!normalized) return null;
	if (
		parseAllowedOriginsEnv(process.env.ECOM_EMBED_ALLOWED_ORIGINS).includes(
			normalized,
		)
	) {
		return normalized;
	}
	try {
		const [row] = await databasePool()<{ client_id: string }[]>`
			select client_id
			from market_entry.partner_api_clients
			where status = 'active'
			  and (expires_at is null or expires_at > now())
			  and ${normalized} = any(allowed_origins)
			limit 1
		`;
		return row ? normalized : null;
	} catch {
		return null;
	}
}
