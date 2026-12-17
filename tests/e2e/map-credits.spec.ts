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
	for (const [name, href] of [
		["Boundaries: OCHA HDX", "https://data.humdata.org/dataset/cod-ab-vnm"],
		["CC BY 3.0 IGO", "https://creativecommons.org/licenses/by/3.0/igo/"],
		["WeMap", "https://docs.wemap.asia/web-sdk"],
		["MapLibre GL", "https://maplibre.org/"],
		["Overture Places", "/hue/CDLA-Permissive-2.0.txt"],
		["Sights", "/hue/sights/credits.json"],
	] as const)
		await expect(
			page.getByRole("link", { name, exact: name === "CC BY 3.0 IGO" }),
		).toHaveAttribute("href", href);
	await expect(page.locator(".read-column")).toContainText("COD-AB v01");
	// The way back leads to the public map, whether it is spelled "/" or "/hue".
	await expect(
		page.getByRole("link", { name: "Return to map" }),
	).toHaveAttribute("href", /^\/(?:hue)?$/);
});
