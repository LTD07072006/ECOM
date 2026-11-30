import { expect, test } from "bun:test";
import {
	buildEmbedFrameAncestors,
	normalizeOrigin,
	parseAllowedOriginsEnv,
	signEmbedToken,
	verifyEmbedToken,
} from "../../src/features/partner-api/origins";
import { partnerCorsHeaders } from "../../src/features/partner-api/repository";

test("normalizeOrigin and parseAllowedOriginsEnv reject wildcards, paths, credentials, and HTTP hosts", () => {
	expect(normalizeOrigin("https://ipa.danang.gov.vn/")).toBe(
		"https://ipa.danang.gov.vn",
	);
	expect(normalizeOrigin("https://eurochamvn.org:8443")).toBe(
		"https://eurochamvn.org:8443",
	);
	expect(normalizeOrigin("*")).toBeNull();
	expect(normalizeOrigin("https://*.danang.gov.vn")).toBeNull();
	expect(normalizeOrigin("http://ipa.danang.gov.vn")).toBeNull();
	expect(normalizeOrigin("https://user:pass@ipa.danang.gov.vn")).toBeNull();
	expect(normalizeOrigin("https://ipa.danang.gov.vn/embed")).toBeNull();
	expect(normalizeOrigin("https://ipa.danang.gov.vn?x=1")).toBeNull();
	expect(normalizeOrigin("javascript:alert(1)")).toBeNull();

	expect(
		parseAllowedOriginsEnv(
			"https://ipa.danang.gov.vn, *, https://amchamvietnam.com/",
		),
	).toEqual(["https://ipa.danang.gov.vn", "https://amchamvietnam.com"]);
});

test("Edge-safe embedToken signing and verification enforce HMAC, expiry, and origin normalization", async () => {
	const secret = "partner-embed-hmac-secret-at-least-32-chars!!";
	const now = Math.floor(Date.now() / 1000);
	const token = await signEmbedToken(
		{
			clientId: "11111111-1111-4111-8111-111111111111",
			origins: ["https://ipa.danang.gov.vn/"],
			exp: now + 3600,
		},
		secret,
	);

	const verified = await verifyEmbedToken(token, secret, now);
	expect(verified).toEqual({
		clientId: "11111111-1111-4111-8111-111111111111",
		origins: ["https://ipa.danang.gov.vn"],
		exp: now + 3600,
	});

	expect(
		await verifyEmbedToken(
			token,
			"wrong-secret-at-least-32-characters-long!",
			now,
		),
	).toBeNull();
	expect(await verifyEmbedToken(token, secret, now + 4000)).toBeNull();
	expect(await verifyEmbedToken(`${token}tamper`, secret, now)).toBeNull();

	expect(buildEmbedFrameAncestors([])).toBe("frame-ancestors 'none'");
	expect(buildEmbedFrameAncestors(verified?.origins ?? [])).toBe(
		"frame-ancestors 'self' https://ipa.danang.gov.vn",
	);
});

test("partnerCorsHeaders echoes exact allowlisted origin and never emits wildcard *", () => {
	const allowlist = ["https://ipa.danang.gov.vn", "https://kocham.kr"];
	const allowedReq = new Request(
		"https://api.ecom.vn/api/v1/partner/map/provinces",
		{
			headers: { origin: "https://ipa.danang.gov.vn" },
		},
	);
	const allowedHeaders = partnerCorsHeaders(allowedReq, allowlist);
	expect(allowedHeaders["Access-Control-Allow-Origin"]).toBe(
		"https://ipa.danang.gov.vn",
	);
	expect(allowedHeaders.Vary).toBe("Origin");

	const disallowedReq = new Request(
		"https://api.ecom.vn/api/v1/partner/map/provinces",
		{
			headers: { origin: "https://evil.example" },
		},
	);
	const disallowedHeaders = partnerCorsHeaders(disallowedReq, allowlist);
	expect(disallowedHeaders["Access-Control-Allow-Origin"]).toBeUndefined();
	expect(disallowedHeaders.Vary).toBe("Origin");
});
