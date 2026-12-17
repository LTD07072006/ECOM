import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

/** Credits, the inquiry privacy notice, the status lookup and 404 all survive. */
const retainedRoutes = [
	"/credits",
	"/privacy/inquiries",
	"/inquiries/status",
	"/does-not-exist",
];

for (const viewport of [
	{ width: 1280, height: 800 },
	{ width: 390, height: 844 },
]) {
	test(`retained pages keep the page inside a ${viewport.width}px viewport`, async ({
		page,
	}) => {
		for (const route of retainedRoutes) {
			await page.setViewportSize(viewport);
			await page.goto(`${base}${route}`, { waitUntil: "domcontentloaded" });
			await expect(page.locator("main#main-content")).toBeVisible();
			const metrics = await page.evaluate(() => ({
				scrollWidth: document.documentElement.scrollWidth,
				innerWidth: window.innerWidth,
			}));
			expect(
				metrics.scrollWidth,
				`route=${route} width=${viewport.width} scrollWidth=${metrics.scrollWidth} innerWidth=${metrics.innerWidth}`,
			).toBeLessThanOrEqual(metrics.innerWidth);
		}
	});
}

test("privacy page never tells visitors to write to a contact that is not published", async ({
	page,
}) => {
	for (const locale of ["vi", "en"] as const) {
		await page
			.context()
			.addCookies([{ name: "ecom_locale", value: locale, url: base }]);
		await page.setViewportSize({ width: 1366, height: 768 });
		await page.goto(`${base}/privacy/inquiries`);
		await page.waitForLoadState("networkidle");

		const main = page.locator("main#main-content");
		await expect(main).not.toContainText("example.test");
		await expect(main).toContainText(
			locale === "vi"
				? "chưa công bố đầu mối liên hệ"
				: "No privacy contact has been published",
		);
		await expect(main).not.toContainText(
			locale === "vi"
				? "Viết cho đầu mối quyền riêng tư ở trên"
				: "Write to the privacy contact above",
		);
	}
});

test("an unknown route answers 404 with a way back", async ({ page }) => {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "en", url: base }]);
	const response = await page.goto(`${base}/does-not-exist`);
	expect(response?.status()).toBe(404);
	await expect(
		page.getByRole("heading", { name: "Page not found" }),
	).toBeVisible();
	const back = page.locator("main#main-content a");
	await expect(back).toHaveAttribute("href", /^\/(?:hue)?$/);
	await back.click();
	await expect(page).toHaveURL((url) => url.pathname === "/hue");
	await expect(page.locator("main h1")).toHaveText("Huế city market");
});
