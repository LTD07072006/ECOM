export type StagingPreflightCheckKey =
	| "databaseManagedTls"
	| "productionFlags"
	| "fourEyesOperators"
	| "strongSecrets"
	| "privacyController"
	| "wemapServer"
	| "valhallaManaged"
	| "anthropicConfigured"
	| "resendMailConfigured";

export type StagingPreflightReport = {
	ready: boolean;
	checks: Record<StagingPreflightCheckKey, boolean>;
	blockers: string[];
	warnings: string[];
};

const LOOPBACK_OR_LOCAL_HOSTS = new Set([
	"localhost",
	"127.0.0.1",
	"::1",
	"db",
]);
const STRICT_SSL_MODES = new Set(["verify-ca", "verify-full"]);
const OPERATOR_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,63}$/;
const STRONG_TOKEN_RE = /^[A-Za-z0-9_-]{43,128}$/;
const PRIVACY_EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const VALID_OPERATOR_ROLES = new Set([
	"steward",
	"reviewer",
	"publisher",
	"admin",
]);
const REQUIRED_SECRET_KEYS = [
	"ECOM_SESSION_SECRET",
	"ECOM_QUOTA_HMAC_KEY",
	"ECOM_EMBED_SECRET",
	"ECOM_TRUSTED_PROXY_TOKEN",
] as const;

function hasText(value: string | undefined): boolean {
	return Boolean(value && value.trim().length > 0);
}

function isHttpsUrl(value: string | undefined): URL | null {
	const trimmed = value?.trim();
	if (!trimmed) return null;
	try {
		const parsed = new URL(trimmed);
		return parsed.protocol === "https:" ? parsed : null;
	} catch {
		return null;
	}
}

export function evaluateStagingPreflight(
	envMap: Record<string, string | undefined>,
): StagingPreflightReport {
	const blockers: string[] = [];
	const warnings: string[] = [];

	// 1. Managed PostgreSQL + TLS check (never print connection strings or credentials)
	let databaseManagedTls = true;
	const rawDbUrl = envMap.DATABASE_URL?.trim();
	if (!rawDbUrl) {
		databaseManagedTls = false;
		blockers.push("DATABASE_URL is not set.");
	} else {
		try {
			const dbUrl = new URL(rawDbUrl);
			const host = dbUrl.hostname.replace(/^\[|\]$/g, "").toLowerCase();
			if (dbUrl.protocol !== "postgres:" && dbUrl.protocol !== "postgresql:") {
				databaseManagedTls = false;
				blockers.push(
					"DATABASE_URL must use the postgres:// or postgresql:// scheme.",
				);
			}
			if (!host || LOOPBACK_OR_LOCAL_HOSTS.has(host)) {
				databaseManagedTls = false;
				blockers.push(
					"DATABASE_URL must point to an external managed PostGIS host (not localhost/127.0.0.1/::1/db).",
				);
			}
			const sslModes = dbUrl.searchParams.getAll("sslmode");
			const mode = sslModes.length === 1 ? sslModes[0] : "";
			const allowRequire =
				envMap.ECOM_DATABASE_ALLOW_SSL_REQUIRE?.trim() === "1" &&
				mode === "require";
			if (!STRICT_SSL_MODES.has(mode) && !allowRequire) {
				databaseManagedTls = false;
				blockers.push(
					"DATABASE_URL must specify sslmode=verify-full or sslmode=verify-ca (or sslmode=require with ECOM_DATABASE_ALLOW_SSL_REQUIRE=1).",
				);
			}
		} catch {
			databaseManagedTls = false;
			blockers.push("DATABASE_URL is not a valid PostgreSQL URL.");
		}
	}
	if (envMap.ECOM_DATABASE_ALLOW_INSECURE?.trim() === "1") {
		databaseManagedTls = false;
		blockers.push(
			"ECOM_DATABASE_ALLOW_INSECURE=1 must not be enabled in staging.",
		);
	}

	// 2. Production & ingress governance flags
	let productionFlags = true;
	if (envMap.NODE_ENV?.trim() !== "production") {
		productionFlags = false;
		blockers.push("NODE_ENV must be set to production.");
	}
	if (envMap.REQUIRE_RELEASE_APPROVAL?.trim() !== "1") {
		productionFlags = false;
		blockers.push("REQUIRE_RELEASE_APPROVAL=1 is required in staging.");
	}
	if (envMap.ECOM_REQUIRE_NAMED_OPERATORS?.trim() !== "1") {
		productionFlags = false;
		blockers.push("ECOM_REQUIRE_NAMED_OPERATORS=1 is required in staging.");
	}
	if (envMap.ECOM_ALLOW_DIRECT_INGRESS?.trim() === "1") {
		productionFlags = false;
		blockers.push(
			"ECOM_ALLOW_DIRECT_INGRESS=1 must be disabled behind the trusted proxy.",
		);
	}

	// 3. Named four-eyes operators (steward + distinct reviewer)
	let fourEyesOperators = false;
	const rawOperators = envMap.ECOM_OPERATORS?.trim();
	if (!rawOperators) {
		blockers.push(
			"ECOM_OPERATORS must define named steward and reviewer accounts.",
		);
	} else {
		try {
			const parsed = JSON.parse(rawOperators) as unknown;
			if (!Array.isArray(parsed) || parsed.length === 0) {
				blockers.push("ECOM_OPERATORS must be a non-empty JSON array.");
			} else {
				const seenIds = new Set<string>();
				const validOps: Array<{ id: string; role: string; token: string }> = [];
				let invalidOperators = false;
				const now = Date.now();
				for (const item of parsed) {
					if (!item || typeof item !== "object") {
						invalidOperators = true;
						continue;
					}
					const record = item as {
						id?: unknown;
						role?: unknown;
						token?: unknown;
						expiresAt?: unknown;
					};
					const id = typeof record.id === "string" ? record.id.trim() : "";
					const role =
						typeof record.role === "string" ? record.role.trim() : "";
					const token =
						typeof record.token === "string" ? record.token.trim() : "";
					if (
						!OPERATOR_ID_RE.test(id) ||
						!VALID_OPERATOR_ROLES.has(role) ||
						!STRONG_TOKEN_RE.test(token) ||
						seenIds.has(id)
					) {
						invalidOperators = true;
						continue;
					}
					if (record.expiresAt !== undefined) {
						if (typeof record.expiresAt !== "string") {
							invalidOperators = true;
							continue;
						}
						const parsedExpiry = Date.parse(record.expiresAt);
						if (!Number.isFinite(parsedExpiry) || parsedExpiry <= now) {
							invalidOperators = true;
							continue;
						}
					}
					seenIds.add(id);
					validOps.push({ id, role, token });
				}
				const stewards = validOps.filter((op) => op.role === "steward");
				const reviewers = validOps.filter((op) => op.role === "reviewer");
				const hasDistinctPair = stewards.some((s) =>
					reviewers.some((r) => r.id !== s.id),
				);
				if (!invalidOperators && hasDistinctPair) {
					fourEyesOperators = true;
				} else {
					blockers.push(
						"ECOM_OPERATORS must contain only valid unique operators with 43–128 char URL-safe tokens, valid future expiresAt (if set), and distinct steward/reviewer IDs.",
					);
				}
			}
		} catch {
			blockers.push("ECOM_OPERATORS is not valid JSON.");
		}
	}

	// 4. Strong secrets (never report secret contents)
	let strongSecrets = true;
	for (const key of REQUIRED_SECRET_KEYS) {
		const value = envMap[key]?.trim() ?? "";
		if (key === "ECOM_TRUSTED_PROXY_TOKEN") {
			if (!STRONG_TOKEN_RE.test(value)) {
				strongSecrets = false;
				blockers.push(
					"ECOM_TRUSTED_PROXY_TOKEN must be a 43–128 character URL-safe token.",
				);
			}
		} else if (value.length < 32) {
			strongSecrets = false;
			blockers.push(
				`${key} must be set to a random secret of at least 32 characters.`,
			);
		}
	}

	// 5. Law 91/2025/QH15 inquiry privacy controller metadata
	const controllerName = envMap.INQUIRY_PRIVACY_CONTROLLER?.trim() ?? "";
	const privacyEmail = envMap.INQUIRY_PRIVACY_EMAIL?.trim() ?? "";
	const privacyController =
		controllerName.length > 0 &&
		controllerName.length <= 200 &&
		privacyEmail.length > 0 &&
		privacyEmail.length <= 254 &&
		PRIVACY_EMAIL_RE.test(privacyEmail);
	if (!privacyController) {
		blockers.push(
			"INQUIRY_PRIVACY_CONTROLLER (<= 200 chars) and a valid INQUIRY_PRIVACY_EMAIL (<= 254 chars) are required under Law 91/2025/QH15.",
		);
	}

	// 6. WeMap browser & server routing tokens
	const wemapServer =
		hasText(envMap.NEXT_PUBLIC_WEMAP_TOKEN) &&
		hasText(envMap.WEMAP_SERVER_TOKEN);
	if (!wemapServer) {
		blockers.push(
			"Both NEXT_PUBLIC_WEMAP_TOKEN and WEMAP_SERVER_TOKEN must be configured.",
		);
	}

	// 7. Managed HTTPS Valhalla (reject public OSM demo host, query, fragment, or userinfo)
	const valhallaUrl = isHttpsUrl(envMap.ECOM_VALHALLA_URL);
	const valhallaManaged =
		valhallaUrl !== null &&
		valhallaUrl.hostname.toLowerCase() !== "valhalla1.openstreetmap.de" &&
		!valhallaUrl.search &&
		!valhallaUrl.hash &&
		!valhallaUrl.username &&
		!valhallaUrl.password;
	if (!valhallaManaged) {
		blockers.push(
			"ECOM_VALHALLA_URL must be a clean HTTPS URL pointing to a managed Valhalla instance (not valhalla1.openstreetmap.de).",
		);
	}

	// 8. Anthropic AI extraction/screening key
	const anthropicConfigured =
		hasText(envMap.ANTHROPIC_API_KEY) || hasText(envMap.ANTHROPIC_AUTH_TOKEN);
	if (!anthropicConfigured) {
		blockers.push(
			"ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN) must be configured.",
		);
	}

	// 9. Resend transactional email + portal HTTPS origin
	const resendMailConfigured =
		envMap.ECOM_MAIL_TRANSPORT?.trim() === "resend" &&
		hasText(envMap.RESEND_API_KEY) &&
		hasText(envMap.ECOM_MAIL_FROM) &&
		Boolean(isHttpsUrl(envMap.ECOM_PROJECT_EMAIL_ORIGIN));
	if (!resendMailConfigured) {
		blockers.push(
			"Resend mail requires ECOM_MAIL_TRANSPORT=resend, RESEND_API_KEY, ECOM_MAIL_FROM, and HTTPS ECOM_PROJECT_EMAIL_ORIGIN.",
		);
	}

	if (envMap.ECOM_VALHALLA_LIVE_TRAFFIC?.trim() !== "1") {
		warnings.push(
			"ECOM_VALHALLA_LIVE_TRAFFIC is not set to 1; live traffic feed probe will report not_configured.",
		);
	}

	return {
		ready: blockers.length === 0,
		checks: {
			databaseManagedTls,
			productionFlags,
			fourEyesOperators,
			strongSecrets,
			privacyController,
			wemapServer,
			valhallaManaged,
			anthropicConfigured,
			resendMailConfigured,
		},
		blockers,
		warnings,
	};
}
