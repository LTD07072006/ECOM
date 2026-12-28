import { expect, test } from "bun:test";
import nextConfig from "../../next.config";
import { shortStudyPaths } from "../../src/features/navigation/hue-path";
import { defaultLocaleForPath } from "../../src/lib/i18n/locale";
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
	for (const path of [
		"/",
		"/hue",
		...[...shortStudyPaths, "/guide"].flatMap((path) => [path, `/hue${path}`]),
	]) {
		expect(defaultLocaleForPath(path)).toBe("vi");
		const request = new NextRequest(
			`https://ecom.test${path}?lang=en&compare=19789,19753`,
		);
		const response = await middleware(request);
		const target = new URL(
			response.headers.get("x-middleware-rewrite") ?? request.nextUrl.href,
		);
		expect(target.searchParams.get("compare")).toBe("19789,19753");
		expect(target.searchParams.get("lang")).toBe("en");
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
