import { expect, test } from "bun:test";
import nextConfig from "../../next.config";
import { shortStudyPaths } from "../../src/features/navigation/hue-path";
import { middleware } from "../../src/middleware";
import { NextRequest } from "next/server";

test("short study paths rewrite to the existing Huế pages", async () => {
	const rewrites = await nextConfig.rewrites!();
	expect(rewrites).toEqual(
		[...shortStudyPaths, "/guide"].map((source) => ({
			source,
			destination: `/hue${source}`,
		})),
	);
});

test("short paths stay 200 and keep query, locale and CSP headers", async () => {
	for (const path of ["/", ...shortStudyPaths]) {
		const response = await middleware(
			new NextRequest(`https://ecom.test${path}?lang=en&compare=19789,19753`),
		);
		expect(response.status).toBe(200);
		expect(response.headers.get("location")).toBeNull();
		expect(response.headers.get("x-middleware-request-x-ecom-locale")).toBe(
			"en",
		);
		expect(response.headers.get("content-security-policy")).toContain(
			"default-src 'self'",
		);
	}
});
