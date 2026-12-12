import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

test("map skeleton gives way to an unavailable state when boundaries fail", async ({
	page,
}) => {
	let complete = () => {};
	const delayed = new Promise<void>((resolve) => {
		complete = resolve;
	});
	await page.route("**/api/map/provinces", async (route) => {
		await delayed;
		await route.fulfill({ status: 503, json: { error: "Unavailable" } });
	});
	try {
		await page.goto(base, { waitUntil: "domcontentloaded" });
		await expect(page.locator(".map-stage-skeleton")).toBeVisible();
	} finally {
		complete();
	}
	await expect(page.locator(".province-map")).toHaveAttribute(
		"data-map-status",
		/empty|unavailable/,
	);
	await expect(page.locator(".map-stage-skeleton")).toBeHidden();
	await expect(page.locator(".province-map-status")).toBeVisible();
});
