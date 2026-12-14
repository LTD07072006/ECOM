import { expect, test } from "@playwright/test";

import { serveOsmTiles } from "./osm-tiles";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

test("provincial map prefers WeMap and keeps selection on a 503 fallback", async ({
	page,
}) => {
	await serveOsmTiles(page);
	let unavailable = false;
	await page.route("**/api/site-visit/wemap/style.json", (route) =>
		unavailable
			? route.fulfill({ status: 503 })
			: route.fulfill({
					json: {
						version: 8,
						sources: {},
						layers: [{ id: "water", type: "background" }],
					},
				}),
	);
	await page.route("https://tiles.openfreemap.org/styles/bright", (route) =>
		route.fulfill({ status: 503 }),
	);
	const map = page.locator(".province-map");
	for (const provider of ["wemap", "openstreetmap"]) {
		unavailable = provider !== "wemap";
		await page.goto(base, { waitUntil: "domcontentloaded" });
		await expect(map).toHaveAttribute("data-map-status", "ready", {
			timeout: 25_000,
		});
		await expect(map).toHaveAttribute("data-basemap-provider", provider);
		const search = page.locator("#geo-search-input");
		await search.fill("Hà Nội");
		await page
			.locator(".search-results button")
			.filter({ hasText: "Hà Nội" })
			.first()
			.click();
		await expect(page.locator(".province-map-overlay-bar")).toBeVisible();
		await expect(page.getByTestId("geo-profile")).toContainText("Hà Nội");
		await expect(page).toHaveURL(/[?&]province=/);
	}
});

test("a WeMap tile failure falls back without losing the selected province", async ({
	page,
}) => {
	await page.route("**/api/site-visit/wemap/style.json", (route) =>
		route.fulfill({
			json: {
				version: 8,
				sources: {
					openmaptiles: {
						type: "vector",
						url: "/api/site-visit/wemap/data/vietnam.json",
					},
				},
				layers: [
					{
						id: "land",
						type: "fill",
						source: "openmaptiles",
						"source-layer": "land",
					},
				],
			},
		}),
	);
	await page.route("**/api/site-visit/wemap/data/vietnam.json", (route) =>
		route.fulfill({
			json: {
				bounds: [95, 0, 125, 35],
				minzoom: 0,
				maxzoom: 14,
				tiles: ["/api/site-visit/wemap/data/vietnam/{z}/{x}/{y}.pbf"],
			},
		}),
	);
	await serveOsmTiles(page);
	let failedTiles = 0;
	await page.route(
		/\/api\/site-visit\/wemap\/data\/vietnam\/.*\.pbf$/,
		(route) => {
			failedTiles += 1;
			return route.fulfill({ status: 502 });
		},
	);
	await page.route("https://tiles.openfreemap.org/styles/bright", (route) =>
		route.fulfill({ status: 503 }),
	);
	const map = page.locator(".province-map");
	const selected = await page.request.get(
		`${base}/api/geographies?q=ha%20noi&level=province`,
	);
	expect(selected.ok()).toBe(true);
	const { id } = (await selected.json()).data[0];
	await page.goto(`${base}/?province=${id}`, { waitUntil: "domcontentloaded" });
	await expect.poll(() => failedTiles, { timeout: 25_000 }).toBeGreaterThan(0);
	await expect(page.getByTestId("geo-profile")).toContainText("Hà Nội");
	await expect(map).toHaveAttribute("data-basemap-provider", "openstreetmap", {
		timeout: 25_000,
	});
	await expect(map).toHaveAttribute("data-map-status", "ready");
	await expect(page.locator(".province-map-overlay-bar")).toBeVisible();
	await expect(page).toHaveURL(new RegExp(`[?&]province=${id}`));
});

test("phone users can reach the site-visit map before the route inputs", async ({
	page,
}) => {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(`${base}/site-visit`, { waitUntil: "domcontentloaded" });
	const map = page.locator(".site-visit-map-wrap");
	const destination = page.locator("#site-visit-destination");
	await expect(map).toBeVisible();
	await expect(destination).toBeVisible();
	const boxes = await Promise.all([
		map.boundingBox(),
		destination.boundingBox(),
	]);
	const [mapBox, destinationBox] = boxes;
	expect(mapBox?.y ?? Infinity).toBeLessThan(600);
	expect(mapBox?.y ?? Infinity).toBeLessThan(destinationBox?.y ?? 0);
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth),
	).toBeLessThanOrEqual(390);
	await expect(page.locator(".site-visit-map")).toHaveAccessibleName(
		"Bản đồ khảo sát địa điểm",
	);
	await expect(page.locator(".site-visit-map-hint")).toContainText(
		/kéo ghim để chỉnh/i,
		{ timeout: 25_000 },
	);
	const pin = page.getByRole("button", { name: "Đặt điểm tại tâm bản đồ" });
	await pin.focus();
	await pin.press("Enter");
	await expect(page).toHaveURL(/[?&]lng=.*&lat=/);
});
