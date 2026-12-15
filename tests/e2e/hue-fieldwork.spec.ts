import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

test("Huế does not mount or call the chat assistant", async ({ page }) => {
	const requests: string[] = [];
	page.on("request", (request) => {
		if (new URL(request.url()).pathname.startsWith("/api/ai/"))
			requests.push(request.url());
	});
	await page.goto(`${base}/hue`);
	await expect(page.locator(".hue-scope-stats")).toContainText(/30[.,]444/, {
		timeout: 30000,
	});
	await page.evaluate(() =>
		window.dispatchEvent(new CustomEvent("ecom:open-chat")),
	);
	await expect(
		page.locator(".chat-launcher, #investor-chat-drawer"),
	).toHaveCount(0);
	expect(requests).toEqual([]);
});
