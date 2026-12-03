import { expect, test } from "bun:test";
import { evaluateStagingPreflight } from "../../src/lib/staging-preflight";

function buildValidStagingEnv(): Record<string, string> {
	return {
		NODE_ENV: "production",
		DATABASE_URL:
			"postgresql://staging_app:super_secret_db_pw_9981@pg-managed.internal.example.vn:5432/market_entry?sslmode=verify-full",
		ECOM_DATABASE_ALLOW_INSECURE: "0",
		REQUIRE_RELEASE_APPROVAL: "1",
		ECOM_REQUIRE_NAMED_OPERATORS: "1",
		ECOM_ALLOW_DIRECT_INGRESS: "0",
		ECOM_OPERATORS: JSON.stringify([
			{
				id: "steward-lead",
				role: "steward",
				token: "steward-token-value-0123456789abcdefghij1234",
			},
			{
				id: "reviewer-lead",
				role: "reviewer",
				token: "reviewer-token-value-0123456789klmnopqr5678",
			},
		]),
		ECOM_SESSION_SECRET: "session-secret-0123456789abcdef0123456789abcdef",
		ECOM_QUOTA_HMAC_KEY: "quota-hmac-key-0123456789abcdef0123456789abcdef",
		ECOM_EMBED_SECRET: "embed-secret-0123456789abcdef0123456789abcdef",
		ECOM_TRUSTED_PROXY_TOKEN: "proxy-token-0123456789abcdef0123456789abcdef12",
		INQUIRY_PRIVACY_CONTROLLER: "Cong ty Co phan Nghien cuu Thi truong ECOM",
		INQUIRY_PRIVACY_EMAIL: "privacy@ecom-staging.vn",
		NEXT_PUBLIC_WEMAP_TOKEN: "wemap-browser-secret-token-xyz",
		WEMAP_SERVER_TOKEN: "wemap-server-secret-token-abc",
		ECOM_VALHALLA_URL: "https://valhalla.ecom-staging.vn",
		ECOM_VALHALLA_LIVE_TRAFFIC: "1",
		ANTHROPIC_API_KEY: "sk-ant-api03-staging-secret-value-xyz",
		ECOM_MAIL_TRANSPORT: "resend",
		RESEND_API_KEY: "re_staging_secret_key_xyz",
		ECOM_MAIL_FROM: "noreply@mail.ecom-staging.vn",
		ECOM_PROJECT_EMAIL_ORIGIN: "https://staging.ecom-staging.vn",
	};
}

test("passes complete staging environment and emits zero secret values in report", () => {
	const env = buildValidStagingEnv();
	const report = evaluateStagingPreflight(env);

	expect(report.ready).toBe(true);
	expect(report.blockers).toEqual([]);
	expect(report.warnings).toEqual([]);
	expect(Object.values(report.checks).every(Boolean)).toBe(true);

	const serialized = JSON.stringify(report);
	for (const sensitiveValue of [
		"super_secret_db_pw_9981",
		"steward-token-value-0123456789abcdefghij1234",
		"reviewer-token-value-0123456789klmnopqr5678",
		env.ECOM_SESSION_SECRET,
		env.ECOM_QUOTA_HMAC_KEY,
		env.ECOM_EMBED_SECRET,
		env.ECOM_TRUSTED_PROXY_TOKEN,
		env.WEMAP_SERVER_TOKEN,
		env.ANTHROPIC_API_KEY,
		env.RESEND_API_KEY,
	]) {
		expect(serialized).not.toContain(sensitiveValue);
	}
});

test("flags individual staging blockers for loopback DB, missing TLS, direct ingress, four-eyes collision, short secrets, demo Valhalla, and non-Resend mail", () => {
	const loopback = evaluateStagingPreflight({
		...buildValidStagingEnv(),
		DATABASE_URL: "postgres://user:pw@127.0.0.1:5432/db?sslmode=verify-full",
	});
	expect(loopback.ready).toBe(false);
	expect(loopback.checks.databaseManagedTls).toBe(false);

	const noTls = evaluateStagingPreflight({
		...buildValidStagingEnv(),
		DATABASE_URL: "postgres://user:pw@pg.internal.vn:5432/db",
	});
	expect(noTls.checks.databaseManagedTls).toBe(false);

	const insecureFlag = evaluateStagingPreflight({
		...buildValidStagingEnv(),
		ECOM_DATABASE_ALLOW_INSECURE: "1",
	});
	expect(insecureFlag.checks.databaseManagedTls).toBe(false);

	const directIngress = evaluateStagingPreflight({
		...buildValidStagingEnv(),
		ECOM_ALLOW_DIRECT_INGRESS: "1",
	});
	expect(directIngress.checks.productionFlags).toBe(false);

	const sameOperatorId = evaluateStagingPreflight({
		...buildValidStagingEnv(),
		ECOM_OPERATORS: JSON.stringify([
			{
				id: "same-user",
				role: "steward",
				token: "steward-token-value-0123456789abcdefghij1234",
			},
			{
				id: "same-user",
				role: "reviewer",
				token: "reviewer-token-value-0123456789klmnopqr5678",
			},
		]),
	});
	expect(sameOperatorId.checks.fourEyesOperators).toBe(false);

	const malformedSiblingOperator = evaluateStagingPreflight({
		...buildValidStagingEnv(),
		ECOM_OPERATORS: JSON.stringify([
			{
				id: "steward-lead",
				role: "steward",
				token: "steward-token-value-0123456789abcdefghij1234",
			},
			{
				id: "reviewer-lead",
				role: "reviewer",
				token: "reviewer-token-value-0123456789klmnopqr5678",
			},
			{
				id: "broken-op",
				role: "steward",
				token: "too-short",
			},
		]),
	});
	expect(malformedSiblingOperator.checks.fourEyesOperators).toBe(false);

	const shortProxyToken = evaluateStagingPreflight({
		...buildValidStagingEnv(),
		ECOM_TRUSTED_PROXY_TOKEN: "only-35-chars-fails-43-char-token-check",
	});
	expect(shortProxyToken.checks.strongSecrets).toBe(false);

	const shortSecret = evaluateStagingPreflight({
		...buildValidStagingEnv(),
		ECOM_SESSION_SECRET: "too-short",
	});
	expect(shortSecret.checks.strongSecrets).toBe(false);

	const invalidPrivacyEmail = evaluateStagingPreflight({
		...buildValidStagingEnv(),
		INQUIRY_PRIVACY_EMAIL: "not-a-valid-domain@",
	});
	expect(invalidPrivacyEmail.checks.privacyController).toBe(false);

	const demoValhalla = evaluateStagingPreflight({
		...buildValidStagingEnv(),
		ECOM_VALHALLA_URL: "https://valhalla1.openstreetmap.de",
	});
	expect(demoValhalla.checks.valhallaManaged).toBe(false);

	const valhallaWithQuery = evaluateStagingPreflight({
		...buildValidStagingEnv(),
		ECOM_VALHALLA_URL: "https://valhalla.ecom-staging.vn/?token=abc",
	});
	expect(valhallaWithQuery.checks.valhallaManaged).toBe(false);

	const logMail = evaluateStagingPreflight({
		...buildValidStagingEnv(),
		ECOM_MAIL_TRANSPORT: "log",
		ECOM_VALHALLA_LIVE_TRAFFIC: "0",
	});
	expect(logMail.checks.resendMailConfigured).toBe(false);
	expect(logMail.warnings.length).toBe(1);
});
