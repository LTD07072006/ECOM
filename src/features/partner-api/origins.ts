export const PARTNER_API_SCOPES = [
	"map:read",
	"geographies:read",
	"parcels:read",
	"flood:read",
	"widget:embed",
] as const;

export type PartnerApiScope = (typeof PARTNER_API_SCOPES)[number];

export type EmbedTokenPayload = {
	clientId: string;
	origins: string[];
	exp: number;
};

const MAX_ORIGIN_LENGTH = 512;
const MAX_EMBED_TOKEN_LENGTH = 2048;
const MIN_SECRET_LENGTH = 32;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

export function normalizeOrigin(raw: string): string | null {
	const trimmed = raw.trim();
	if (
		!trimmed ||
		trimmed.length > MAX_ORIGIN_LENGTH ||
		trimmed.includes("*") ||
		trimmed.includes("\\") ||
		/\s/.test(trimmed)
	) {
		return null;
	}
	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		return null;
	}
	if (parsed.username || parsed.password) return null;
	if (parsed.pathname !== "/" && parsed.pathname !== "") return null;
	if (parsed.search || parsed.hash) return null;
	if (!parsed.hostname) return null;

	if (parsed.protocol === "https:") {
		return parsed.origin;
	}
	if (
		parsed.protocol === "http:" &&
		process.env.NODE_ENV !== "production" &&
		(parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
	) {
		return parsed.origin;
	}
	return null;
}

export function parseAllowedOriginsEnv(raw?: string): string[] {
	if (!raw) return [];
	const normalized = new Set<string>();
	for (const part of raw.split(/[,\s]+/)) {
		if (!part) continue;
		const origin = normalizeOrigin(part);
		if (origin) normalized.add(origin);
	}
	return [...normalized];
}

function bytesToBase64Url(bytes: Uint8Array): string {
	let binary = "";
	for (const byte of bytes) {
		binary += String.fromCharCode(byte);
	}
	return btoa(binary)
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array | null {
	if (!/^[A-Za-z0-9_-]+$/.test(input)) return null;
	const padded =
		input.replace(/-/g, "+").replace(/_/g, "/") +
		"=".repeat((4 - (input.length % 4)) % 4);
	try {
		const binary = atob(padded);
		const out = new Uint8Array(binary.length);
		for (let i = 0; i < binary.length; i += 1) {
			out[i] = binary.charCodeAt(i);
		}
		return out;
	} catch {
		return null;
	}
}

async function importHmacKey(secret: string) {
	return crypto.subtle.importKey(
		"raw",
		encoder.encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
}

function constantTimeBytesEqual(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i += 1) {
		diff |= a[i] ^ b[i];
	}
	return diff === 0;
}

export async function signEmbedToken(
	payload: EmbedTokenPayload,
	secret: string,
): Promise<string> {
	const trimmedSecret = secret.trim();
	if (trimmedSecret.length < MIN_SECRET_LENGTH) {
		throw new Error("ECOM_EMBED_SECRET must be at least 32 characters.");
	}
	const origins = [
		...new Set(
			payload.origins
				.map(normalizeOrigin)
				.filter((v): v is string => v !== null),
		),
	];
	if (origins.length === 0 || origins.length !== payload.origins.length) {
		throw new Error("Embed token origins must be valid HTTPS origins.");
	}
	const encodedPayload = bytesToBase64Url(
		encoder.encode(
			JSON.stringify({
				clientId: payload.clientId,
				origins,
				exp: payload.exp,
			}),
		),
	);
	const key = await importHmacKey(trimmedSecret);
	const signature = new Uint8Array(
		await crypto.subtle.sign("HMAC", key, encoder.encode(encodedPayload)),
	);
	return `${encodedPayload}.${bytesToBase64Url(signature)}`;
}

export async function verifyEmbedToken(
	token: string,
	secret: string,
	nowSeconds = Math.floor(Date.now() / 1000),
): Promise<EmbedTokenPayload | null> {
	const trimmedSecret = secret.trim();
	if (
		!token ||
		token.length > MAX_EMBED_TOKEN_LENGTH ||
		trimmedSecret.length < MIN_SECRET_LENGTH
	) {
		return null;
	}
	const parts = token.split(".");
	if (parts.length !== 2) return null;
	const [encodedPayload, encodedSig] = parts;
	const sigBytes = base64UrlToBytes(encodedSig);
	const payloadBytes = base64UrlToBytes(encodedPayload);
	if (!sigBytes || !payloadBytes) return null;

	const key = await importHmacKey(trimmedSecret);
	const expectedSig = new Uint8Array(
		await crypto.subtle.sign("HMAC", key, encoder.encode(encodedPayload)),
	);
	if (!constantTimeBytesEqual(sigBytes, expectedSig)) return null;

	try {
		const raw = JSON.parse(decoder.decode(payloadBytes)) as unknown;
		if (typeof raw !== "object" || raw === null) return null;
		const candidate = raw as Record<string, unknown>;
		if (
			typeof candidate.clientId !== "string" ||
			candidate.clientId.length === 0 ||
			candidate.clientId.length > 128
		) {
			return null;
		}
		if (
			typeof candidate.exp !== "number" ||
			!Number.isFinite(candidate.exp) ||
			candidate.exp <= nowSeconds
		) {
			return null;
		}
		if (
			!Array.isArray(candidate.origins) ||
			candidate.origins.length === 0 ||
			candidate.origins.length > 32
		) {
			return null;
		}
		const normalized: string[] = [];
		for (const item of candidate.origins) {
			if (typeof item !== "string") return null;
			const clean = normalizeOrigin(item);
			if (!clean) return null;
			if (!normalized.includes(clean)) normalized.push(clean);
		}
		return {
			clientId: candidate.clientId,
			origins: normalized,
			exp: candidate.exp,
		};
	} catch {
		return null;
	}
}

export function buildEmbedFrameAncestors(origins: readonly string[]): string {
	const clean = [
		...new Set(
			origins.map(normalizeOrigin).filter((v): v is string => v !== null),
		),
	];
	if (clean.length === 0) return "frame-ancestors 'none'";
	return `frame-ancestors 'self' ${clean.join(" ")}`;
}
