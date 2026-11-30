import { expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { sanitizePublicCloseReason } from "../../src/features/inquiries/repository";
import {
	createOperatorSessionCookie,
	extractOperatorSessionClaims,
	OPERATOR_SESSION_COOKIE,
	revokeOperatorSession,
	verifyRequestOperatorSession,
} from "../../src/features/releases/authorization";
import { verifySameOriginMutation } from "../../src/lib/http";

test("PT-15 CSRF helper blocks cross-origin and unverified cookie mutations while allowing same-origin and bearer API", () => {
	const crossOrigin = verifySameOriginMutation(
		new Request("https://ecom.vn/api/internal/releases", {
			method: "POST",
			headers: { origin: "https://attacker.example" },
		}),
	);
	expect(crossOrigin?.status).toBe(403);

	const crossSiteFetch = verifySameOriginMutation(
		new Request("https://ecom.vn/api/internal/session", {
			method: "DELETE",
			headers: { "sec-fetch-site": "cross-site" },
		}),
	);
	expect(crossSiteFetch?.status).toBe(403);

	const cookieWithoutOrigin = verifySameOriginMutation(
		new Request("https://ecom.vn/api/projects", {
			method: "POST",
			headers: { cookie: `${OPERATOR_SESSION_COOKIE}=abc.def` },
		}),
	);
	expect(cookieWithoutOrigin?.status).toBe(403);

	const sameOrigin = verifySameOriginMutation(
		new Request("https://ecom.vn/api/internal/releases", {
			method: "POST",
			headers: {
				origin: "https://ecom.vn",
				cookie: `${OPERATOR_SESSION_COOKIE}=abc.def`,
			},
		}),
	);
	expect(sameOrigin).toBeNull();

	const bearerWithoutOrigin = verifySameOriginMutation(
		new Request("https://ecom.vn/api/internal/releases", {
			method: "POST",
			headers: { authorization: "Bearer test-token-value-12345" },
		}),
	);
	expect(bearerWithoutOrigin).toBeNull();
});

test("PT-14 jti revocation immediately invalidates revoked cookie sessions and respects decoupled ECOM_SESSION_SECRET", async () => {
	const originalOperators = process.env.ECOM_OPERATORS;
	const originalSessionSecret = process.env.ECOM_SESSION_SECRET;
	const token = randomBytes(32).toString("base64url");

	try {
		process.env.ECOM_OPERATORS = JSON.stringify([
			{ id: "alice-steward", role: "steward", token },
		]);
		process.env.ECOM_SESSION_SECRET =
			"decoupled-operator-session-secret-0123456789abcdef";

		const issued = createOperatorSessionCookie({
			actor: "alice-steward",
			role: "steward",
		});
		expect(issued).not.toBeNull();
		if (!issued) throw new Error("Expected cookie");

		const cookieHeader = `${OPERATOR_SESSION_COOKIE}=${issued.value}`;
		const claims = extractOperatorSessionClaims(cookieHeader);
		expect(claims?.jti).toMatch(/^[0-9a-f-]{36}$/);

		const req = new Request("http://localhost/api/internal/session", {
			headers: { cookie: cookieHeader },
		});
		expect(await verifyRequestOperatorSession(req)).toEqual({
			actor: "alice-steward",
			role: "steward",
		});

		if (!claims?.jti) throw new Error("Expected jti claim");
		await revokeOperatorSession({
			jti: claims.jti,
			actor: claims.actor,
			exp: claims.exp,
		});
		expect(await verifyRequestOperatorSession(req)).toBeNull();

		// Rotating ECOM_SESSION_SECRET independently invalidates existing session cookies.
		const second = createOperatorSessionCookie({
			actor: "alice-steward",
			role: "steward",
		});
		if (!second) throw new Error("Expected second cookie");
		process.env.ECOM_SESSION_SECRET =
			"rotated-operator-session-secret-0123456789abcdef";
		expect(
			await verifyRequestOperatorSession(
				new Request("http://localhost/api/internal/session", {
					headers: { cookie: `${OPERATOR_SESSION_COOKIE}=${second.value}` },
				}),
			),
		).toBeNull();
	} finally {
		if (originalOperators === undefined) delete process.env.ECOM_OPERATORS;
		else process.env.ECOM_OPERATORS = originalOperators;
		if (originalSessionSecret === undefined) {
			delete process.env.ECOM_SESSION_SECRET;
		} else {
			process.env.ECOM_SESSION_SECRET = originalSessionSecret;
		}
	}
});

test("PT-20 public inquiry status redacts internal spam closeReason and PT-13 Compose disables hardcoded insecure fallback", () => {
	expect(sanitizePublicCloseReason("closed", "spam")).toBeNull();
	expect(sanitizePublicCloseReason("closed", "resolved")).toBe("resolved");
	expect(sanitizePublicCloseReason("new", "spam")).toBeNull();

	const compose = readFileSync("docker-compose.yml", "utf8");
	const dollar = "$";
	expect(compose).not.toContain('ECOM_DATABASE_ALLOW_INSECURE: "1"');
	expect(compose).not.toContain(`${dollar}{ECOM_DATABASE_ALLOW_INSECURE:-1}`);
	expect(compose).toContain(
		`ECOM_DATABASE_ALLOW_INSECURE: ${dollar}{ECOM_DATABASE_ALLOW_INSECURE:-}`,
	);
});
