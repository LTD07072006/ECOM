import { expect, type Page, test } from "@playwright/test";

import { serveOsmTiles } from "./osm-tiles";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3147";
test.use({ viewport: { width: 1366, height: 768 } });

async function offlineStreets(page: Page) {
	const failures: string[] = [];
	const mapErrors: string[] = [];
	page.on("pageerror", (error) => mapErrors.push(error.message));
	page.on("console", (m) => {
		if (
			m.type() === "error" &&
			/AJAXError|MapLibre|hydration|unhandled/i.test(m.text())
		)
			mapErrors.push(m.text());
	});
	await page.route("**/api/site-visit/wemap/style.json", (r) =>
		r.fulfill({ status: 204 }),
	);
	await page.route("https://tiles.openfreemap.org/**", (r) =>
		r.abort("namenotresolved"),
	);
	await page.route("https://tile.openstreetmap.org/**", (r) => {
		failures.push(r.request().url());
		return r.abort("namenotresolved");
	});
	return { failures, mapErrors };
}
async function recoverStreets(page: Page, selector: string) {
	await serveOsmTiles(page);
	const tile = page.waitForResponse(
		(r) => r.url().startsWith("https://tile.openstreetmap.org/") && r.ok(),
	);
	await page.locator(selector).click();
	await tile;
	if (selector.startsWith(".site-visit")) {
		await expect(
			page.locator(
				".site-visit-map-bar [data-map-attribution='openstreetmap']",
			),
		).toBeVisible();
	} else {
		await expect(page.locator(".province-map")).toHaveAttribute(
			"data-basemap-provider",
			"openstreetmap",
		);
		await expect(page.locator(".province-map-credit")).toHaveCount(0);
	}
}
for (const locale of ["vi", "en"] as const) {
	test(`offline site map preserves the pin and stops requesting failed tiles ${locale}`, async ({
		page,
	}, info) => {
		await page
			.context()
			.addCookies([{ name: "ecom_locale", value: locale, url: base }]);
		const { failures, mapErrors } = await offlineStreets(page);
		await page.goto(`${base}/site-visit?label=Test%20site&lng=105.8&lat=21`, {
			waitUntil: "domcontentloaded",
		});
		const map = page.locator(".site-visit-map");
		await expect(map).toHaveAttribute("data-map-status", "ready");
		await expect.poll(() => failures.length).toBeGreaterThan(0);
		await expect(map).toHaveAttribute("data-map-provider", "local");
		await expect(
			page.locator(
				".site-visit-map-bar [data-map-attribution='local'] a[href^='http']",
			),
		).toBeVisible();
		await expect(page.locator(".site-visit-candidate-marker")).toBeVisible();
		const count = failures.length;
		await map.locator(".maplibregl-ctrl-zoom-in").click();
		await page.locator(".site-visit-pin-center").click();
		await expect(page.locator(".site-visit-candidate-marker")).toBeVisible();
		await page.screenshot({
			path: info.outputPath("local.png"),
			caret: "initial",
		});
		expect(failures.length).toBe(count);
		await recoverStreets(page, ".site-visit-map-status button");
		await expect(map).toHaveAttribute("data-map-provider", "openstreetmap");
		await expect(page.locator(".site-visit-candidate-marker")).toBeVisible();
		await expect(page.locator(".site-visit-map-status button")).toHaveCount(0);
		expect(mapErrors).toEqual([]);
		await expect(
			page.locator("nextjs-portal [aria-label='Open issues overlay']"),
		).toHaveCount(0);
	});
}
test("offline provincial map keeps selected statistics visible", async ({
	page,
}) => {
	const { failures, mapErrors } = await offlineStreets(page);
	const { data } = await (
		await page.request.get(`${base}/api/geographies?q=ha%20noi&level=province`)
	).json();
	const boundaries = page.waitForResponse("**/api/map/provinces");
	await page.goto(`${base}/?province=${data[0].id}`, {
		waitUntil: "domcontentloaded",
	});
	expect((await boundaries).ok()).toBe(true);
	const map = page.locator(".province-map");
	await expect(map).toHaveAttribute("data-basemap-provider", "local");
	await expect(map).toHaveAttribute("data-map-status", "ready");
	await expect.poll(() => failures.length).toBeGreaterThan(0);
	await expect(map).toHaveAttribute("data-map-painted", "true");
	await expect(page.getByTestId("geo-profile")).toContainText("Hà Nội");
	await expect(
		page.locator(".province-map-overlay-bar > button[aria-pressed]"),
	).toHaveAttribute("aria-pressed", "false");
	await recoverStreets(
		page,
		".province-map-overlay-bar > button[aria-pressed]",
	);
	await expect(map).toHaveAttribute("data-basemap-provider", "openstreetmap");
	await expect(page.getByTestId("geo-profile")).toContainText("Hà Nội");
	expect(mapErrors).toEqual([]);
	await expect(
		page.locator("nextjs-portal [aria-label='Open issues overlay']"),
	).toHaveCount(0);
});
