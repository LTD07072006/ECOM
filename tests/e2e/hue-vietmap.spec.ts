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
	const vietmapButton = page.getByRole("button", {
		name: "Bật hoặc tắt nền VIETMAP",
	});
	const configured = (await vietmapButton.count()) > 0;
	if (configured) {
		await expect(vietmapButton).toBeEnabled({ timeout: 15_000 });
	}
	return { canvas, vietmapButton, configured };
}

test.describe("Huế VIETMAP raster basemap regression", () => {
	test("loads mocked VIETMAP raster style and PNG tiles cleanly with mode switches and zero console/worker errors", async ({
		page,
	}) => {
		const consoleErrors: string[] = [];
		const pageErrors: string[] = [];
		const externalVietmapCalls: string[] = [];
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

		const { vietmapButton, configured } = await openHueWithViLocale(page);
		// Clear any pre-VIETMAP boot noise so assertions strictly cover the VIETMAP lifecycle.
		consoleErrors.length = 0;
		pageErrors.length = 0;

		if (!configured) {
			// Zero-key server contract: VIETMAP toggle stays hidden and proxy fails closed with 503.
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

		await vietmapButton.click();

		const mapGroup = page.locator('[data-map-basemap="vietmap"]');
		await expect(mapGroup).toBeVisible({ timeout: 20_000 });
		await expect(mapGroup).toHaveAttribute("data-map-engine", "maplibre");
		await expect
			.poll(() => styleRequests, { timeout: 15_000 })
			.toBeGreaterThan(0);
		await expect
			.poll(() => tileRequests, { timeout: 15_000 })
			.toBeGreaterThan(0);
		await expect(page.locator(".hue-map-credits")).toContainText(
			"Nền: VIETMAP",
			{ timeout: 15_000 },
		);
		await expect(page.locator('[data-basemap-status="fallback"]')).toHaveCount(
			0,
		);

		// Mode switches: dark -> minimal -> 3d -> light all stay on VIETMAP cleanly.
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

		await expect(page.locator(".hue-map-credits")).toContainText(
			"Nền: VIETMAP",
		);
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

		const { vietmapButton, configured } = await openHueWithViLocale(page);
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

		await vietmapButton.click();

		const mapGroup = page.locator('[data-map-basemap="vietmap"]');
		await expect(mapGroup).toBeVisible({ timeout: 20_000 });
		await expect
			.poll(() => empty204Count, { timeout: 15_000 })
			.toBeGreaterThan(0);
		await expect
			.poll(() => png200Count, { timeout: 15_000 })
			.toBeGreaterThan(0);
		await expect(page.locator(".hue-map-credits")).toContainText(
			"Nền: VIETMAP",
		);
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

		const { vietmapButton, configured } = await openHueWithViLocale(page);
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
		await vietmapButton.click();

		const fallbackNotice = page.locator('[data-basemap-status="fallback"]');
		await expect(fallbackNotice).toBeVisible({ timeout: 20_000 });
		await expect(fallbackNotice).toContainText("Chưa tải được VIETMAP");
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
		await expect(page.locator(".hue-map-credits")).toContainText(
			"Nền: VIETMAP",
		);
		await expect(fallbackNotice).toHaveCount(0);
		expect(pageErrors).toEqual([]);
	});
});
