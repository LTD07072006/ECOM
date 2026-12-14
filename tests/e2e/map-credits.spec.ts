import { expect, test } from "@playwright/test";

import { serveOsmTiles } from "./osm-tiles";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

async function waitForMap(page: import("@playwright/test").Page) {
	await expect(page.locator(".province-map")).toHaveAttribute(
		"data-map-status",
		"ready",
		{ timeout: 25_000 },
	);
}

test("province map switches basemap without restoring the footer", async ({
	page,
}) => {
	await page.route("**/api/site-visit/wemap/style.json", (route) =>
		route.fulfill({
			json: {
				version: 8,
				sources: {},
				layers: [{ id: "water", type: "background" }],
			},
		}),
	);
	await page.goto(base, { waitUntil: "domcontentloaded" });
	await waitForMap(page);
	const checkCanvas = async (provider: string) => {
		const map = page.locator(".province-map");
		await expect(map).toHaveAttribute("data-basemap-provider", provider);
		await expect(map).toHaveAttribute("data-map-painted", "true");
		await expect(map.locator("canvas")).toBeVisible();
		await expect(
			page.locator(
				".province-map-credit, .map-stage [data-map-attribution], .map-stage a[href='/credits']",
			),
		).toHaveCount(0);
		await expect(page.locator(".map-hud-bar .map-fit-btn")).toBeVisible();
	};
	await checkCanvas("wemap");

	await page.unroute("**/api/site-visit/wemap/style.json");
	await page.route("**/api/site-visit/wemap/style.json", (route) =>
		route.fulfill({ status: 503 }),
	);
	await page.route("https://tiles.openfreemap.org/styles/bright", (route) =>
		route.fulfill({
			json: {
				version: 8,
				sources: {},
				layers: [{ id: "water", type: "background" }],
			},
		}),
	);
	await page.goto(base, { waitUntil: "domcontentloaded" });
	await expect(page.locator(".province-map")).toHaveAttribute(
		"data-basemap-provider",
		"openfreemap",
		{ timeout: 25_000 },
	);
	await waitForMap(page);
	await checkCanvas("openfreemap");
});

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
	await expect(
		page.getByRole("link", { name: "Return to map" }),
	).toHaveAttribute("href", "/");
});

test("site-visit credit sits with the map and follows the provider", async ({
	page,
}) => {
	await page.route("**/api/site-visit/wemap/style.json", (route) =>
		route.fulfill({ status: 503 }),
	);
	await page.route("https://tiles.openfreemap.org/styles/bright", (r) =>
		r.fulfill({ status: 503 }),
	);
	await serveOsmTiles(page);
	await page.goto(`${base}/site-visit`, { waitUntil: "domcontentloaded" });
	const credit = page.locator(
		".site-visit-map-bar [data-map-attribution]:not([data-map-attribution='none'])",
	);
	await expect(credit).toBeVisible({ timeout: 25_000 });
	await expect(credit).toContainText("OpenStreetMap");
	await expect(credit).not.toContainText("Powered by WeMap");
	await expect(credit.getByRole("link", { name: "Credits" })).toHaveAttribute(
		"href",
		"/credits",
	);
});
