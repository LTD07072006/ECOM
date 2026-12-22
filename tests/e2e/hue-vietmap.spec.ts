import { expect, type Page, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

const VALID_PNG_BYTES = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	"base64",
);

const MOCK_VIETMAP_STYLE = {
	version: 8,
	sources: {
		"vietmap-raster": {
			type: "raster",
			tiles: ["/api/hue/vietmap/raster/{z}/{x}/{y}.png"],
			tileSize: 256,
			minzoom: 0,
			maxzoom: 18,
		},
	},
	layers: [
		{
			id: "vietmap-raster",
			type: "raster",
			source: "vietmap-raster",
			paint: { "raster-opacity": 1 },
		},
	],
};

async function openBasemapMenu(page: Page) {
	const trigger = page.locator(".hue-basemap-menu-trigger");
	await expect(trigger).toBeVisible({ timeout: 15_000 });
	await expect(trigger).toBeEnabled({ timeout: 15_000 });
	if ((await trigger.getAttribute("aria-expanded")) !== "true") {
		await trigger.click();
	}
	const menu = page.locator(".hue-basemap-menu-popover");
	await expect(menu).toBeVisible({ timeout: 5_000 });
	return { trigger, menu };
}

async function selectBasemapSource(
	page: Page,
	source: "vietmap" | "wemap" | "local",
) {
	const { menu } = await openBasemapMenu(page);
	const item = menu.locator(`[role="menuitemradio"][data-source="${source}"]`);
	await expect(item).toBeVisible({ timeout: 5_000 });
	await item.click();
}

async function openHueWithViLocale(page: Page) {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.goto(`${base}/hue`, { waitUntil: "domcontentloaded" });
	const canvas = page.locator(".hue-map canvas");
	await expect(canvas).toHaveCount(1, { timeout: 30_000 });
	await expect(canvas).toBeVisible({ timeout: 30_000 });
	await expect(page.locator("[data-map-status]")).toHaveCount(0, {
		timeout: 30_000,
	});

	// Unified basemap menu replaces the old separate WeMap / VIETMAP buttons.
	await expect(
		page.getByRole("button", { name: "Bật hoặc tắt nền VIETMAP" }),
	).toHaveCount(0);
	const { trigger, menu } = await openBasemapMenu(page);
	const vietmapItem = menu.locator(
		'[role="menuitemradio"][data-source="vietmap"]',
	);
	const wemapItem = menu.locator('[role="menuitemradio"][data-source="wemap"]');
	const configured = (await vietmapItem.count()) > 0;
	// Unconfigured WeMap remains listed but disabled; exercise Local instead.
	const wemapAvailable =
		(await wemapItem.count()) > 0 && (await wemapItem.isEnabled());
	// Close menu so callers start from a clean closed toolbar state.
	await trigger.click();
	await expect(menu).toBeHidden();
	return { canvas, trigger, configured, wemapAvailable };
}

test.describe("Huế VIETMAP raster basemap regression", () => {
	test("loads mocked VIETMAP via unified basemap menu, switches 3 VIETMAP modes & styles cleanly with zero console/worker errors", async ({
		page,
	}) => {
		const consoleErrors: string[] = [];
		const pageErrors: string[] = [];
		const externalVietmapCalls: string[] = [];
		const browserVietmapRequests: string[] = [];
		let styleRequests = 0;
		let tileRequests = 0;

		page.on("console", (msg) => {
			if (msg.type() === "error") consoleErrors.push(msg.text());
		});
		page.on("pageerror", (err) => pageErrors.push(err.message));

		await page.route("**/*", (route) => {
			const url = new URL(route.request().url());
			if (url.hostname.includes("vietmap.vn")) {
				externalVietmapCalls.push(route.request().url());
			}
			if (!["127.0.0.1", "localhost", "::1"].includes(url.hostname)) {
				return route.abort("blockedbyclient");
			}
			if (url.pathname.startsWith("/api/hue/vietmap/")) {
				browserVietmapRequests.push(url.pathname);
			}
			if (url.pathname === "/api/hue/vietmap/style.json") {
				styleRequests++;
				return route.fulfill({
					status: 200,
					contentType: "application/json; charset=utf-8",
					body: JSON.stringify(MOCK_VIETMAP_STYLE),
				});
			}
			if (url.pathname.startsWith("/api/hue/vietmap/raster/")) {
				tileRequests++;
				return route.fulfill({
					status: 200,
					contentType: "image/png",
					body: VALID_PNG_BYTES,
				});
			}
			return route.continue();
		});

		const { configured } = await openHueWithViLocale(page);
		// Clear any pre-VIETMAP boot noise so assertions strictly cover the VIETMAP lifecycle.
		consoleErrors.length = 0;
		pageErrors.length = 0;

		if (!configured) {
			// Zero-key server contract: VIETMAP omitted from unified menu, never requested, proxy fails closed with 503.
			expect(browserVietmapRequests).toEqual([]);
			const styleProbe = await page.request.get(
				`${base}/api/hue/vietmap/style.json`,
			);
			expect(styleProbe.status()).toBe(503);
			expect(await styleProbe.json()).toEqual({ error: "vietmap-unavailable" });
			expect(externalVietmapCalls).toEqual([]);
			expect(consoleErrors).toEqual([]);
			expect(pageErrors).toEqual([]);
			return;
		}

		await selectBasemapSource(page, "vietmap");

		const mapGroup = page.locator('[data-map-basemap="vietmap"]');
		await expect(mapGroup).toBeVisible({ timeout: 20_000 });
		await expect(mapGroup).toHaveAttribute("data-map-engine", "maplibre");
		await expect
			.poll(() => styleRequests, { timeout: 15_000 })
			.toBeGreaterThan(0);
		await expect
			.poll(() => tileRequests, { timeout: 15_000 })
			.toBeGreaterThan(0);
		await expect(page.locator(".hue-map-credits")).toHaveCount(0);
		await expect(
			page.locator('.hue-basemap-control[data-basemap-source="vietmap"]'),
		).toBeVisible({ timeout: 15_000 });
		await expect(
			page.locator('[data-map-basemap="vietmap"][data-map-provider="vietmap"]'),
		).toBeVisible({ timeout: 15_000 });
		await expect(page.locator('[data-basemap-status="fallback"]')).toHaveCount(
			0,
		);

		// Default VIETMAP mode is "explore" with honest layer count (3/6, never fake 6/6)
		// and overlay-only labels wording ("Nhãn bổ sung: bật").
		const purposePill = page.locator(".hue-vietmap-purpose-pill");
		await expect(purposePill).toBeVisible();
		await expect(
			purposePill.locator('[role="radio"][data-purpose="explore"]'),
		).toHaveAttribute("aria-checked", "true");
		await expect(page.locator(".hue-rail-fold")).toContainText("3/6");

		const labelsButton = page.getByRole("button", {
			name: "Bật hoặc tắt nhãn lớp dữ liệu bổ sung",
		});
		await expect(labelsButton).toContainText("Nhãn bổ sung: bật");
		await labelsButton.click();
		await expect(labelsButton).toContainText("Nhãn bổ sung: tắt");
		await labelsButton.click();
		await expect(labelsButton).toContainText("Nhãn bổ sung: bật");

		// Switch to Dark style, then enter Original (forces temporary neutral Light override),
		// then return to Explore (restores Dark style cleanly).
		await page.locator('label.hue-map-mode[data-mode="dark"]').click();
		await expect(
			page.locator('.hue-map-modes[data-mode="dark"]'),
		).toBeVisible();

		await purposePill
			.locator('[role="radio"][data-purpose="original"]')
			.click();
		await expect(
			purposePill.locator('[role="radio"][data-purpose="original"]'),
		).toHaveAttribute("aria-checked", "true");
		await expect(page.locator(".hue-rail-fold")).toContainText("0/6");
		await expect(
			page.locator('.hue-map-modes[data-mode="light"]'),
		).toBeVisible();
		await expect(page.locator(".hue-map-modes-override")).toBeVisible();

		// Switch to Analysis (4/6 layers, population off by default), then back to Explore (restores Dark + 3/6).
		await purposePill
			.locator('[role="radio"][data-purpose="analysis"]')
			.click();
		await expect(
			purposePill.locator('[role="radio"][data-purpose="analysis"]'),
		).toHaveAttribute("aria-checked", "true");
		await expect(page.locator(".hue-rail-fold")).toContainText("4/6");

		await purposePill.locator('[role="radio"][data-purpose="explore"]').click();
		await expect(
			purposePill.locator('[role="radio"][data-purpose="explore"]'),
		).toHaveAttribute("aria-checked", "true");
		await expect(
			page.locator('.hue-map-modes[data-mode="dark"]'),
		).toBeVisible();
		await expect(page.locator(".hue-rail-fold")).toContainText("3/6");

		// Style switches: dark -> minimal -> 3d -> light all stay on VIETMAP cleanly.
		for (const mode of ["dark", "minimal", "3d", "light"] as const) {
			await page.locator(`label.hue-map-mode[data-mode="${mode}"]`).click();
			await expect(
				page.locator(`.hue-map-modes[data-mode="${mode}"]`),
			).toBeVisible();
			await expect(mapGroup).toBeVisible();
			await expect(
				page.locator('[data-basemap-status="fallback"]'),
			).toHaveCount(0);
		}

		await expect(page.locator(".hue-map-credits")).toHaveCount(0);
		await expect(
			page.locator('.hue-basemap-control[data-basemap-source="vietmap"]'),
		).toBeVisible();
		expect(externalVietmapCalls).toEqual([]);
		expect(consoleErrors).toEqual([]);
		expect(pageErrors).toEqual([]);
	});

	test("keeps VIETMAP active when out-of-bounds raster tiles return 204 No Content", async ({
		page,
	}) => {
		const consoleErrors: string[] = [];
		const pageErrors: string[] = [];
		let empty204Count = 0;
		let png200Count = 0;

		page.on("console", (msg) => {
			if (msg.type() === "error") consoleErrors.push(msg.text());
		});
		page.on("pageerror", (err) => pageErrors.push(err.message));

		await page.route("**/*", (route) => {
			const url = new URL(route.request().url());
			if (!["127.0.0.1", "localhost", "::1"].includes(url.hostname)) {
				return route.abort("blockedbyclient");
			}
			if (url.pathname === "/api/hue/vietmap/style.json") {
				return route.fulfill({
					status: 200,
					contentType: "application/json; charset=utf-8",
					body: JSON.stringify(MOCK_VIETMAP_STYLE),
				});
			}
			if (url.pathname.startsWith("/api/hue/vietmap/raster/")) {
				// Return 204 for half the tiles (simulating out-of-coverage ocean tiles)
				// and valid PNGs for the rest.
				if ((empty204Count + png200Count) % 2 === 0) {
					empty204Count++;
					return route.fulfill({ status: 204, body: "" });
				}
				png200Count++;
				return route.fulfill({
					status: 200,
					contentType: "image/png",
					body: VALID_PNG_BYTES,
				});
			}
			return route.continue();
		});

		const { configured } = await openHueWithViLocale(page);
		consoleErrors.length = 0;
		pageErrors.length = 0;

		if (!configured) {
			// Zero-key server contract: valid raster path returns 503 while invalid/query paths return 404.
			const unconfiguredTile = await page.request.get(
				`${base}/api/hue/vietmap/raster/14/13088/7457.png`,
			);
			expect(unconfiguredTile.status()).toBe(503);
			const badZoom = await page.request.get(
				`${base}/api/hue/vietmap/tiles/99/0/0.pbf`,
			);
			expect(badZoom.status()).toBe(404);
			const withQuery = await page.request.get(
				`${base}/api/hue/vietmap/style.json?host=evil.test`,
			);
			expect(withQuery.status()).toBe(404);
			expect(consoleErrors).toEqual([]);
			expect(pageErrors).toEqual([]);
			return;
		}

		await selectBasemapSource(page, "vietmap");

		const mapGroup = page.locator('[data-map-basemap="vietmap"]');
		await expect(mapGroup).toBeVisible({ timeout: 20_000 });
		await expect
			.poll(() => empty204Count, { timeout: 15_000 })
			.toBeGreaterThan(0);
		await expect
			.poll(() => png200Count, { timeout: 15_000 })
			.toBeGreaterThan(0);
		await expect(page.locator(".hue-map-credits")).toHaveCount(0);
		await expect(
			page.locator('.hue-basemap-control[data-basemap-source="vietmap"]'),
		).toBeVisible();
		await expect(page.locator('[data-basemap-status="fallback"]')).toHaveCount(
			0,
		);
		expect(consoleErrors).toEqual([]);
		expect(pageErrors).toEqual([]);
	});

	test("falls back cleanly with notice and retry button when style.json returns 503, then recovers on retry", async ({
		page,
	}) => {
		const pageErrors: string[] = [];
		let failStyle = true;
		let styleRequests = 0;

		page.on("pageerror", (err) => pageErrors.push(err.message));

		await page.route("**/*", (route) => {
			const url = new URL(route.request().url());
			if (!["127.0.0.1", "localhost", "::1"].includes(url.hostname)) {
				return route.abort("blockedbyclient");
			}
			if (url.pathname === "/api/hue/vietmap/style.json") {
				styleRequests++;
				if (failStyle) {
					return route.fulfill({
						status: 503,
						contentType: "application/json; charset=utf-8",
						body: JSON.stringify({ error: "vietmap-unavailable" }),
					});
				}
				return route.fulfill({
					status: 200,
					contentType: "application/json; charset=utf-8",
					body: JSON.stringify(MOCK_VIETMAP_STYLE),
				});
			}
			if (url.pathname.startsWith("/api/hue/vietmap/raster/")) {
				return route.fulfill({
					status: 200,
					contentType: "image/png",
					body: VALID_PNG_BYTES,
				});
			}
			return route.continue();
		});

		const { configured } = await openHueWithViLocale(page);
		if (!configured) {
			// Zero-key server contract: /hue stays on wemap/local with no VIETMAP fallback banner.
			const activeBasemap = await page
				.locator("[data-map-basemap]")
				.getAttribute("data-map-basemap");
			expect(["wemap", "local"]).toContain(activeBasemap);
			await expect(
				page.locator('[data-basemap-status="fallback"]'),
			).toHaveCount(0);
			expect(pageErrors).toEqual([]);
			return;
		}
		await selectBasemapSource(page, "vietmap");

		const fallbackNotice = page.locator('p[data-basemap-status="fallback"]');
		await expect(fallbackNotice).toBeVisible({ timeout: 20_000 });
		await expect(fallbackNotice).toContainText("Chưa tải được VIETMAP");
		await expect(
			page.locator('.hue-basemap-control[data-basemap-status="fallback"]'),
		).toBeVisible();
		const mapGroup = page.locator("[data-map-basemap]");
		const fallbackBasemap = await mapGroup.getAttribute("data-map-basemap");
		expect(["wemap", "local"]).toContain(fallbackBasemap);

		const retryButton = fallbackNotice.getByRole("button", {
			name: "Thử VIETMAP",
		});
		await expect(retryButton).toBeVisible();
		await expect(retryButton).toBeEnabled();

		// Recover cleanly on retry
		failStyle = false;
		const beforeRetry = styleRequests;
		await retryButton.click();

		await expect
			.poll(() => styleRequests, { timeout: 15_000 })
			.toBeGreaterThan(beforeRetry);
		await expect(page.locator('[data-map-basemap="vietmap"]')).toBeVisible({
			timeout: 20_000,
		});
		await expect(page.locator(".hue-map-credits")).toHaveCount(0);
		await expect(
			page.locator('.hue-basemap-control[data-basemap-source="vietmap"]'),
		).toBeVisible();
		await expect(page.locator('[data-basemap-status="fallback"]')).toHaveCount(
			0,
		);
		expect(pageErrors).toEqual([]);
	});

	test("handles rapid VIETMAP → Local/WeMap → VIETMAP switches with last-write-wins and zero console errors", async ({
		page,
	}) => {
		const consoleErrors: string[] = [];
		const pageErrors: string[] = [];
		let styleCall = 0;

		page.on("console", (msg) => {
			if (msg.type() === "error") consoleErrors.push(msg.text());
		});
		page.on("pageerror", (err) => pageErrors.push(err.message));

		await page.route("**/*", async (route) => {
			const url = new URL(route.request().url());
			if (!["127.0.0.1", "localhost", "::1"].includes(url.hostname)) {
				return route.abort("blockedbyclient");
			}
			if (url.pathname === "/api/hue/vietmap/style.json") {
				styleCall++;
				const currentCall = styleCall;
				// Delay the first style request so rapid switching exercises out-of-order cancellation/sequencing.
				if (currentCall === 1) {
					await new Promise((resolve) => setTimeout(resolve, 450));
				}
				return route.fulfill({
					status: 200,
					contentType: "application/json; charset=utf-8",
					body: JSON.stringify(MOCK_VIETMAP_STYLE),
				});
			}
			if (url.pathname.startsWith("/api/hue/vietmap/raster/")) {
				return route.fulfill({
					status: 200,
					contentType: "image/png",
					body: VALID_PNG_BYTES,
				});
			}
			return route.continue();
		});

		const { configured, wemapAvailable } = await openHueWithViLocale(page);
		consoleErrors.length = 0;
		pageErrors.length = 0;

		if (!configured) {
			expect(consoleErrors).toEqual([]);
			expect(pageErrors).toEqual([]);
			return;
		}

		// Rapid switch: VIETMAP -> Local (or WeMap) -> VIETMAP
		await selectBasemapSource(page, "vietmap");
		await selectBasemapSource(page, wemapAvailable ? "wemap" : "local");
		await selectBasemapSource(page, "vietmap");

		await expect(page.locator('[data-map-basemap="vietmap"]')).toBeVisible({
			timeout: 20_000,
		});
		await expect(page.locator(".hue-map-credits")).toHaveCount(0);
		await expect(page.locator('[data-basemap-status="fallback"]')).toHaveCount(
			0,
		);
		await expect(
			page.locator('.hue-basemap-control[data-basemap-source="vietmap"]'),
		).toBeVisible({ timeout: 15_000 });
		expect(consoleErrors).toEqual([]);
		expect(pageErrors).toEqual([]);
	});
});
