import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

/**
 * The credits page outlives the national map: it is the public record of the
 * boundary release, the basemap vendors and their licences.
 */
test("credits page records the boundary release and licence", async ({
	page,
}) => {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "en", url: base }]);
	await page.goto(`${base}/credits`, { waitUntil: "domcontentloaded" });
	await expect(
		page.getByRole("heading", { level: 1, name: "Map credits and licences" }),
	).toBeVisible();
	await expect(page.locator(".read-column")).toContainText(
		"Cục Thống kê / OCHA HDX",
	);
	await expect(page.locator(".read-column")).toContainText("COD-AB v02");
	await expect(
		page.getByRole("link", { name: "CC BY 3.0 IGO" }),
	).toHaveAttribute("href", "https://creativecommons.org/licenses/by/3.0/igo/");
	await expect(page.getByRole("link", { name: "WeMap" })).toHaveAttribute(
		"href",
		"https://wemap.vn",
	);
	await expect(page.getByRole("link", { name: "OpenFreeMap" })).toHaveAttribute(
		"href",
		"https://openfreemap.org",
	);
	// The way back leads to the public map, whether it is spelled "/" or "/hue".
	await expect(
		page.getByRole("link", { name: "Return to map" }),
	).toHaveAttribute("href", /^\/(?:hue)?$/);
});
