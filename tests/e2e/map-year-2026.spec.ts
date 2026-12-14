import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3147";
for (const locale of ["vi", "en"]) {
	test(`2026 map buttons and reload ${locale}`, async ({ page }, info) => {
		await page.setViewportSize({ width: 1366, height: 768 });
		await page
			.context()
			.addCookies([{ name: "ecom_locale", value: locale, url: base }]);
		const waitForLayers = () =>
			page.waitForResponse(
				(response) => new URL(response.url()).pathname === "/api/map/layers",
			);
		const initial = waitForLayers();
		await page.goto(base, { waitUntil: "domcontentloaded" });
		expect((await initial).ok()).toBe(true);
		const buttons = page.locator(".timeseries-tick");
		await expect(buttons).toHaveText(["2022", "2023", "2024", "2025", "2026"]);
		await expect(page.locator(".timeseries-bar input")).toHaveCount(0);
		await buttons.last().click();
		await expect(page).toHaveURL(/year=2026/);
		await expect(page).toHaveURL(/layer=NSO_POP_PROJECTION-2026/);
		const reload = waitForLayers();
		await page.reload({ waitUntil: "domcontentloaded" });
		expect((await reload).ok()).toBe(true);
		await expect(page.locator(".timeseries-tick.is-active")).toHaveText("2026");
		await expect(page.locator(".stage-indicator-title")).toContainText(
			locale === "vi" ? "Dân số, 01/07/2026" : "Population, 1 July 2026",
		);
		await expect(page.locator(".timeseries-delta-pill")).toHaveCount(0);
		await expect(page.locator(".province-map")).toHaveAttribute(
			"data-map-painted",
			"true",
			{ timeout: 25000 },
		);
		await expect(page.locator(".timeseries-origin-badge")).toHaveCount(0);
		await expect(
			page.locator(".layer-legend a[href*='Bao-cao-du-bao-dan-so']"),
		).toBeAttached();
		await expect(page.locator(".workspace-panel")).toContainText(
			locale === "vi" ? "8.910.556" : "8,910,556",
		);
		await page.screenshot({
			path: info.outputPath("population.png"),
			caret: "initial",
		});
		await buttons.nth(3).press("Enter");
		await expect(page.locator(".timeseries-tick.is-active")).toHaveText("2025");
		await expect(page.locator(".timeseries-play-btn")).toBeEnabled();
		const input = page
			.locator(".layer-controls .tool-lead input[role=combobox]")
			.first();
		await input.fill("GRDP");
		await page
			.locator(".layer-controls .searchable-select-option")
			.filter({ hasText: /Tăng trưởng GRDP|GRDP growth/i })
			.first()
			.click();
		await buttons.filter({ hasText: "2026" }).click();
		await expect(page.locator(".stage-indicator-title")).toContainText(
			/6 tháng đầu năm 2026|H1 2026/,
		);
		await expect(page.locator(".timeseries-delta-pill")).toHaveCount(0);
		await expect(page).toHaveURL(/layer=NIEF_GRDP_H1-2026/);
		const grdpReload = waitForLayers();
		await page.reload({ waitUntil: "domcontentloaded" });
		expect((await grdpReload).ok()).toBe(true);
		await expect(page.locator(".timeseries-origin-badge")).toHaveText(
			locale === "vi" ? "6 tháng đầu năm" : "First half",
		);
		await expect(page.locator(".stage-indicator-title")).toContainText(
			/6 tháng đầu năm 2026|H1 2026/,
		);
		await expect(page.locator(".timeseries-delta-pill")).toHaveCount(0);
		await expect(input).toHaveValue(/GRDP/i);
		await expect(
			page.locator(".layer-legend a[href*='nief.mof.gov.vn']").first(),
		).toBeAttached();
	});
}
