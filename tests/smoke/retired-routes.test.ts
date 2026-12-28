import { describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { middleware, retiredRouteTarget } from "../../src/middleware";

const retired = [
	["/customer-research", "/hue/customers"],
	["/decision", "/hue/compare"],
	["/investor-guide", "/hue/atlas"],
	["/site-visit", "/hue/fieldwork"],
] as const;

describe("retired national routes", () => {
	for (const [from, to] of retired) {
		test(`${from || "/"} permanently opens ${to}`, async () => {
			expect(retiredRouteTarget(from)).toBe(to);

			const response = await middleware(
				new NextRequest(`https://ecom.test${from}`),
			);
			expect(response.status).toBe(308);
			expect(response.headers.get("location")).toBe(`https://ecom.test${to}`);
		});
	}

	test("a query on a retired link is dropped, not forwarded", async () => {
		const response = await middleware(
			new NextRequest("https://ecom.test/decision?lang=en&compare=19789,19753"),
		);
		expect(response.headers.get("location")).toBe(
			"https://ecom.test/hue/compare",
		);
	});

	test("every preserved surface still renders through the shell", async () => {
		const preserved = [
			"/",
			"/atlas",
			"/customers",
			"/compare",
			"/fieldwork",
			"/heritage",
			"/hue",
			"/hue/atlas",
			"/hue/customers",
			"/hue/compare",
			"/hue/fieldwork",
			"/hue/heritage",
			"/credits",
			"/privacy/inquiries",
			"/inquiries/status",
		];
		for (const path of preserved) {
			const response = await middleware(
				new NextRequest(`https://ecom.test${path}`),
			);
			expect({
				path,
				redirect: response.headers.get("location"),
				csp: response.headers.get("content-security-policy"),
			}).toEqual({
				path,
				redirect: null,
				csp: expect.stringContaining("default-src 'self'"),
			});
		}
	});

	test("backend and deeper paths are not retired", () => {
		for (const path of [
			"/api/decision/snapshots",
			"/api/hue/route",
			"/api/customer-research/surveys",
			"/api/site-visit/route",
			"/decision/snapshots",
		]) {
			expect({ path, target: retiredRouteTarget(path) }).toEqual({
				path,
				target: null,
			});
		}
	});
});
