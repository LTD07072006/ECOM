import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

test("mobile chat keeps the reply above the composer in a short viewport", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(`${base}/hue`);
	await page.locator(".hue-map-modes").waitFor();
	await page.locator(".site-ai-trigger").click();
	const input = page.locator("#study-ai-question");
	await expect(page.locator(".study-ai-consent input")).not.toBeChecked();
	await input.fill("binary tree là gì?");
	await page.setViewportSize({ width: 390, height: 420 });
	await page.locator(".study-ai-form button").click();
	const reply = page.locator(".study-ai-live .study-ai-text");
	await expect(reply).toContainText("Mình chỉ hỗ trợ");
	await expect(reply).not.toContainText("POI");
	await expect(input).toBeInViewport({ ratio: 1 });
	await input.click({ trial: true });
	await expect
		.poll(
			async () =>
				(await reply.boundingBox())!.y < (await input.boundingBox())!.y,
		)
		.toBe(true);
});

for (const width of [320, 430]) {
	test(`mobile shell keeps controls and overlays reachable at ${width}px`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height: 568 });
		await page.goto(`${base}/hue`);
		const controls = page.locator(
			".site-header-actions select, .site-header-actions > button, .site-nav-toggle",
		);
		await expect(controls).toHaveCount(4);
		for (const control of await controls.all()) {
			await expect(control).toHaveCSS("width", "44px");
			await expect(control).toHaveCSS("height", "44px");
		}
		await page.locator(".hue-demo-bar-trigger").click();
		const panel = page.locator(".hue-demo-bar-panel");
		await expect(panel).toBeInViewport({ ratio: 1 });
		await expect(panel).toHaveCSS("overflow-y", "auto");
		await panel.locator(".hue-demo-bar-btn").last().click({ trial: true });
		await page.keyboard.press("Escape");
		await page.locator(".site-nav-toggle").click();
		await expect(page.locator(".site-nav--sheet")).toBeVisible();
		for (const selector of [".site-nav--sheet", ".dialog-backdrop"]) {
			if (selector === ".dialog-backdrop")
				await page.locator(".site-header-actions > .btn-cta").click();
			await expect(page.locator(selector)).toBeVisible();
			const target =
				selector === ".dialog-backdrop"
					? ".hue-mobile-nav"
					: ".hue-demo-bar-trigger";
			expect(
				await page.locator(target).evaluate((el, layer) => {
					const rect = el.getBoundingClientRect();
					return Boolean(
						document.elementFromPoint(rect.x + 10, rect.y + 10)?.closest(layer),
					);
				}, selector),
			).toBe(true);
		}
	});
}
