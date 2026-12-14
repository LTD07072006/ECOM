import { expect, test } from "@playwright/test";
import profiles from "../../data/communes/profiles.json";
import administration from "../../data/sprint1/administration.json";
import type { ProvinceDistrictProfile } from "../../src/features/map/province-districts";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3147";

test("published province lists match the two-level administrative release", async ({
	request,
}) => {
	const res = await request.get(`${base}/api/map/provinces`);
	expect(res.ok()).toBe(true);
	const provinces = (await res.json()).data.features.map(
		(f: { properties: { id: string; code: string } }) => f.properties,
	);
	const codes = administration
		.filter((x) => x.parent === "VN")
		.map((x) => x.code);
	expect(provinces.map((p: { code: string }) => p.code).sort()).toEqual(
		codes.sort(),
	);
	for (const { code, id } of provinces) {
		const r = await request.get(`${base}/api/geographies/${id}/districts`);
		expect(r.ok()).toBe(true);
		const rows: ProvinceDistrictProfile[] = (await r.json()).data;
		const stats: Record<
			string,
			{ population: number; areaKm2: number; airport: string }
		> = profiles[code as keyof typeof profiles];
		expect(
			rows
				.map((x) => [
					x.code,
					x.demographics.population,
					x.reference?.areaKm2,
					x.demographics.density,
					x.reference?.airport,
				])
				.sort(),
		).toEqual(
			Object.entries(stats)
				.map(([key, v]) => [
					key,
					v.population,
					v.areaKm2,
					Math.round(v.population / v.areaKm2),
					v.airport,
				])
				.sort(),
		);
		const expected = administration
			.filter((x) => x.parent === code)
			.map((x) => [x.code, x.name, code, "current"]);
		expect(
			rows
				.map(
					(x: {
						code: string;
						name: { vi: string };
						provinceCode: string;
						scope: string;
					}) => [x.code, x.name.vi, x.provinceCode, x.scope],
				)
				.sort(),
		).toEqual(expected.sort());
	}
});

for (const locale of ["vi", "en"] as const) {
	test(
		"commune picker and province profile keep investment areas separate " +
			locale,
		async ({ page }, info) => {
			await page.setViewportSize({ width: 1366, height: 768 });
			await page
				.context()
				.addCookies([{ name: "ecom_locale", value: locale, url: base }]);
			await page.route("**/api/site-visit/wemap/style.json", (route) =>
				route.fulfill({
					json: {
						version: 8,
						sources: {},
						layers: [{ id: "water", type: "background" }],
					},
				}),
			);
			const layers = page.waitForResponse(
				(r) => new URL(r.url()).pathname === "/api/map/layers",
			);
			await page.goto(base, { waitUntil: "domcontentloaded" });
			expect((await layers).ok()).toBe(true);
			await expect(page.locator(".admin-crumb-count")).toContainText(
				locale === "vi" ? "3.321" : "3,321",
			);
			await page.locator("#geo-search-input").fill("da nang");
			await expect(
				page.locator(".search-results button").first(),
			).toBeVisible();
			await page.locator(".search-results button").first().click();
			const toggle = page.locator(".admin-ward-picker-toggle");
			await expect(toggle.locator(".picker-count")).toHaveText("94");
			await toggle.click();
			const options = page.locator(".admin-ward-option");
			await expect(options).toHaveCount(94);
			await page.locator(".admin-ward-search").fill("20333");
			await expect(options).toHaveCount(1);
			await expect(options).toContainText("Đặc khu Hoàng Sa");
			await page.screenshot({ path: info.outputPath("special-zone.png") });
			await options.click();
			await expect(toggle).toContainText("Hoàng Sa");
			await page
				.getByRole("tab", {
					name: /Xã, phường, đặc khu|Communes, wards & special zones/,
				})
				.click();
			await expect(page.locator(".district-card")).toHaveCount(94);
			await page.locator(".district-filters select").first().selectOption("");
			await expect(page.locator(".district-card")).toHaveCount(4);
			await page.locator(".district-card button").first().click();
			await expect(page.locator(".district-panel")).toContainText(
				/tham khảo|Advisory area/i,
			);
			await expect(toggle.locator(".picker-count")).toHaveText("94");
			await expect(page.locator(".admin-crumb-text.active")).toHaveCount(0);
			await page.locator("#geo-search-input").fill("phuong cau giay");
			await expect(
				page.locator(".search-results button").first(),
			).toBeVisible();
			await page.locator(".search-results button").first().click();
			await expect(page.locator(".admin-crumb-text.active")).toContainText(
				"Cầu Giấy",
			);
			await expect(toggle).toHaveCount(0);
			const facts = page.getByTestId("commune-facts");
			const checkCauGiay = async () => {
				await expect(facts).toHaveAttribute("data-code", "00166");
				for (const n of [74516, 3.74, 19924])
					await expect(facts).toContainText(
						n.toLocaleString(locale === "vi" ? "vi-VN" : "en-US"),
					);
				await expect(
					facts.locator('a[href*="caugiay.hanoi.gov.vn"]'),
				).toBeVisible();
			};
			await checkCauGiay();
			await facts.scrollIntoViewIfNeeded();
			await page.screenshot({ path: info.outputPath("cau-giay.png") });
			await page.locator(".admin-crumb-btn").last().click();
			await expect(toggle.locator(".picker-count")).toHaveText("126");
			for (const [code, pop] of [
				["00004", 65023],
				["00008", 93536],
				["00145", 62887],
			] as const) {
				await toggle.click();
				await page.locator(".admin-ward-search").fill(code);
				await options.click();
				await expect(facts).toHaveAttribute("data-code", code);
				await expect(facts).toContainText(
					pop.toLocaleString(locale === "vi" ? "vi-VN" : "en-US"),
				);
				if (code === "00145") {
					await expect(facts).toContainText("100% · ");
					await expect(facts).toContainText("GHSL 2025");
					await expect(facts).toContainText(
						locale === "vi" ? "253.620" : "253,620",
					);
					await expect(facts).toContainText(
						locale === "vi" ? "5 chợ" : "five local markets",
					);
					await facts.locator("summary").first().click();
					await expect(
						facts.locator('a[href*="longbien.hanoi.gov.vn"]'),
					).toBeVisible();
					await facts.screenshot({ path: info.outputPath("long-bien.png") });
				}
			}
			await page
				.getByRole("tab", {
					name: /Xã, phường, đặc khu|Communes, wards & special zones/,
				})
				.click();
			await page.locator(".district-filters select").first().selectOption("");
			await page
				.locator(".district-card")
				.filter({ hasText: "Cầu Giấy" })
				.locator("button")
				.first()
				.click();
			await checkCauGiay();
			await facts.scrollIntoViewIfNeeded();
			await page.screenshot({ path: info.outputPath("area.png") });
			expect(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
			).toBe(true);
		},
	);
}
