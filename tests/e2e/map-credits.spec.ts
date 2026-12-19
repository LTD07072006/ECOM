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
		["VIETMAP", "https://maps.vietmap.vn/"],
		["OpenFreeMap", "https://openfreemap.org"],
		[
			"Esri World Imagery",
			"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer",
		],
		["Leaflet", "https://leafletjs.com/"],
		["OpenLayers", "https://openlayers.org/"],
		["Proj4js", "https://proj4js.org/"],
		["local/SOURCES.md", "/hue/local/SOURCES.md"],
		["maplibre-LICENSE.txt", "/hue/maplibre-LICENSE.txt"],
		["Heritage and daily life", "/hue/media/credits.json"],
		["Businesses", "/hue/business-media/credits.json"],
		[
			"NQ 1675/NQ-UBTVQH15",
			"https://xaydungchinhsach.chinhphu.vn/toan-van-nghi-quyet-so-1675-nq-ubtvqh15-sap-xep-cac-dvhc-cap-xa-cua-thanh-pho-hue-nam-2025-119250616195617897.htm",
		],
		["GSO PX-Web", "https://www.nso.gov.vn/px-web-2/"],
	] as const)
		await expect(
			page.getByRole("link", { name, exact: name === "CC BY 3.0 IGO" }),
		).toHaveAttribute("href", href);
	await expect(page.locator(".read-column")).toContainText("COD-AB v01");
	await expect(
		page.locator('footer.site-footer a[href="/credits"]'),
	).toBeVisible();
	// The way back leads to the public map, whether it is spelled "/" or "/hue".
	await expect(
		page.getByRole("link", { name: "Return to map" }),
	).toHaveAttribute("href", /^\/(?:hue)?$/);
});
