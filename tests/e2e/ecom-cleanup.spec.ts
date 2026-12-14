import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3147";
for (const locale of ["vi", "en"] as const) {
	test(`desktop empty research and guide progress ${locale}`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1366, height: 768 });
		await page
			.context()
			.addCookies([{ name: "ecom_locale", value: locale, url: base }]);
		await page.goto(`${base}/customer-research`, {
			waitUntil: "domcontentloaded",
		});
		const filters = page.getByLabel(locale === "vi" ? "Bộ lọc" : "Filters", {
			exact: true,
		});
		await expect(filters).toHaveAttribute("aria-busy", "false");
		const original = await page
			.getByTestId("research-total-respondents")
			.innerText();
		await filters
			.locator('input[type="text"]')
			.last()
			.fill("no-match-ecom-retest-98421");
		await expect(page.getByTestId("research-empty")).toBeVisible();
		await expect(page.getByTestId("research-ai")).toHaveCount(0);
		const reset = page.getByRole("button", {
			name: locale === "vi" ? "Đặt lại bộ lọc" : "Reset filters",
			exact: true,
		});
		await expect(reset).toHaveCount(1);
		await reset.click();
		await expect(page.getByTestId("research-total-respondents")).toHaveText(
			original,
		);
		await page
			.getByRole("tab", {
				name: locale === "vi" ? "Dữ liệu MIS" : "MIS table",
				exact: true,
			})
			.click();
		const scroll = page.locator('[class*="tableScroll"]');
		const province = scroll.locator("tbody tr td:first-child").first();
		const provinceName = await province.innerText();
		const cancelClear = page
			.waitForEvent("dialog")
			.then((dialog) => dialog.dismiss());
		await page
			.getByRole("button", {
				name:
					locale === "vi"
						? "Xóa bản ghi trên thiết bị"
						: "Clear device records",
				exact: true,
			})
			.click();
		await cancelClear;
		await scroll.evaluate((e) => {
			e.scrollLeft = e.scrollWidth;
		});
		await expect(province).toHaveText(provinceName);
		expect(await province.evaluate((e) => getComputedStyle(e).position)).toBe(
			"sticky",
		);
		const offset = await province.evaluate(
			(e) =>
				e.getBoundingClientRect().left -
				(e.closest("div")?.getBoundingClientRect().left ?? 0),
		);
		expect(Math.abs(offset)).toBeLessThanOrEqual(2);
		let releaseGuide!: () => void;
		const guideGate = new Promise<void>((resolve) => {
			releaseGuide = resolve;
		});
		let holdGuide = true;
		await page.route("**/_next/static/chunks/**", async (route) => {
			if (holdGuide && !/webpack|polyfills/.test(route.request().url()))
				await guideGate;
			await route.continue();
		});
		await page.goto(`${base}/investor-guide`, {
			waitUntil: "domcontentloaded",
		});
		const guide = page.getByTestId("fdi-licensing-roadmap");
		await expect(guide).toHaveAttribute("aria-busy", "true");
		await expect(guide.getByRole("checkbox").first()).toBeDisabled();
		holdGuide = false;
		releaseGuide();
		await expect(guide).toHaveAttribute("aria-busy", "false");
		const remaining = guide.getByText(
			locale === "vi" ? "Thời gian còn lại dự kiến" : "Remaining estimated SLA",
			{ exact: true },
		);
		await expect(remaining).toHaveCount(0);
		const first = guide.getByRole("checkbox").first();
		await first.check();
		await expect(remaining).toBeVisible();
		await first.uncheck();
		await expect(remaining).toHaveCount(0);
	});
}
