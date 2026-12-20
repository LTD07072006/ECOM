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

const WIDTHS = [320, 360, 375, 390, 412, 430, 640, 768, 769, 900] as const;
const LOCALES = ["vi", "en"] as const;

async function setupMockRoutes(page: Page) {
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
			return route.fulfill({
				status: 200,
				contentType: "image/png",
				body: VALID_PNG_BYTES,
			});
		}
		return route.continue();
	});
}

async function activateVietmapIfConfigured(page: Page): Promise<boolean> {
	const trigger = page.locator(".hue-basemap-menu-trigger");
	await expect(trigger).toBeVisible({ timeout: 20_000 });
	await expect(trigger).toBeEnabled({ timeout: 20_000 });
	await trigger.click();
	const menu = page.locator(".hue-basemap-menu-popover");
	await expect(menu).toBeVisible({ timeout: 5_000 });

	// Confirm the open popover never clips outside the viewport at narrow widths.
	const popoverBox = await menu.boundingBox();
	const vp = page.viewportSize();
	if (popoverBox && vp) {
		expect(popoverBox.x).toBeGreaterThanOrEqual(-1);
		expect(popoverBox.x + popoverBox.width).toBeLessThanOrEqual(vp.width + 1);
	}

	const vietmapItem = menu.locator(
		'[role="menuitemradio"][data-source="vietmap"]',
	);
	const configured = (await vietmapItem.count()) > 0;
	if (configured) {
		await vietmapItem.click();
		await expect(page.locator(".hue-vietmap-purpose-pill")).toBeVisible({
			timeout: 15_000,
		});
	} else {
		await trigger.click();
		await expect(menu).toBeHidden();
	}
	return configured;
}

async function assertNoToolsSearchOverlap(page: Page, contextLabel: string) {
	const metrics = await page.evaluate(() => {
		const tools = document.querySelector(".hue-map-first .hue-tools");
		const search = document.querySelector(".hue-search");
		if (!tools || !search) return null;
		const tRect = tools.getBoundingClientRect();
		const sRect = search.getBoundingClientRect();
		return {
			gap: sRect.top - tRect.bottom,
			toolsBottom: tRect.bottom,
			searchTop: sRect.top,
			overflowX:
				document.documentElement.scrollWidth -
				document.documentElement.clientWidth,
		};
	});
	expect(
		metrics,
		`${contextLabel}: missing .hue-tools or .hue-search`,
	).not.toBeNull();
	expect(metrics?.gap ?? -999, `${contextLabel}: gap`).toBeGreaterThanOrEqual(
		8,
	);
	expect(metrics?.overflowX ?? 999, `${contextLabel}: overflowX`).toBe(0);
}

test.describe("P1.1 · mobile VIETMAP HUD overlap matrix", () => {
	test("keeps search >= 8px below wrapped tools with zero horizontal overflow across 320–900px × VI/EN", async ({
		page,
	}) => {
		test.setTimeout(180_000);
		await setupMockRoutes(page);

		for (const locale of LOCALES) {
			await page
				.context()
				.addCookies([{ name: "ecom_locale", value: locale, url: base }]);
			await page.setViewportSize({ width: 390, height: 844 });
			await page.goto(`${base}/hue`, { waitUntil: "domcontentloaded" });
			await expect(page.locator(".hue-map canvas")).toHaveCount(1, {
				timeout: 30_000,
			});
			await expect(page.locator("[data-map-status]")).toHaveCount(0, {
				timeout: 30_000,
			});

			const configured = await activateVietmapIfConfigured(page);
			if (process.env.E2E_REQUIRE_VIETMAP === "1")
				expect(configured).toBe(true);
			if (configured) {
				const search = page.locator("#hue-search");
				const buttons = page.locator(".hue-vietmap-purpose-btn");
				await expect(buttons).toHaveCount(3);
				for (const purpose of ["analysis", "original", "explore"]) {
					const button = page.locator(
						`.hue-vietmap-purpose-btn[data-purpose="${purpose}"]`,
					);
					await button.click();
					await expect(button).toHaveAttribute("aria-checked", "true");
					const box = await search.boundingBox();
					if (!box) throw new Error("Search hidden after VIETMAP mode change");
					const boxes = [box];
					for (const control of await page
						.locator(".hue-vietmap-purpose-btn, .hue-basemap-menu-trigger")
						.all()) {
						const rect = await control.boundingBox();
						if (!rect) throw new Error("VIETMAP control hidden");
						for (const other of boxes)
							expect(
								rect.x + rect.width <= other.x ||
									other.x + other.width <= rect.x ||
									rect.y + rect.height <= other.y ||
									other.y + other.height <= rect.y,
							).toBe(true);
						boxes.push(rect);
					}
				}
				await search.click();
				await expect(search).toBeFocused();
				await page.keyboard.press("Escape");
			}
			for (const width of WIDTHS) {
				await page.setViewportSize({ width, height: 844 });
				await assertNoToolsSearchOverlap(
					page,
					`${locale} ${width}px (${configured ? "vietmap" : "default"})`,
				);
			}
		}
	});

	test("holds layout under 125% font scale, landscape, open suggestions, and real #hue-search click", async ({
		page,
	}) => {
		await setupMockRoutes(page);
		await page
			.context()
			.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
		await page.setViewportSize({ width: 320, height: 640 });
		await page.goto(`${base}/hue`, { waitUntil: "domcontentloaded" });
		await expect(page.locator(".hue-map canvas")).toHaveCount(1, {
			timeout: 30_000,
		});
		await expect(page.locator("[data-map-status]")).toHaveCount(0, {
			timeout: 30_000,
		});

		await activateVietmapIfConfigured(page);

		// 320px at 125% root font scale
		await page.evaluate(() => {
			document.documentElement.style.fontSize = "20px";
		});
		await assertNoToolsSearchOverlap(page, "vi 320px 125% font");

		// Landscape phone
		await page.setViewportSize({ width: 667, height: 375 });
		await assertNoToolsSearchOverlap(page, "vi 667x375 landscape 125% font");

		const toggle = page.locator(".hue-toolbox > summary");
		await toggle.click();
		for (const width of [667, 769, 1023]) {
			await page.setViewportSize({ width, height: 375 });
			const search = await page.locator(".hue-search").boundingBox();
			const panel = await page.locator(".hue-tools-panel").boundingBox();
			if (!search || !panel) throw new Error("Missing search or tools panel");
			expect(panel.height).toBeGreaterThan(0);
			expect(
				panel.y - search.y - search.height,
				`${width}px`,
			).toBeGreaterThanOrEqual(0);
		}
		await toggle.click();

		// Restore base font scale on 375px and exercise real click + open suggestions sheet
		await page.evaluate(() => {
			document.documentElement.style.fontSize = "";
		});
		await page.setViewportSize({ width: 375, height: 812 });
		const searchInput = page.locator("#hue-search");
		await searchInput.click();
		await searchInput.fill("Huế");
		await expect(
			page.locator('.hue-search-sheet[data-open="true"]'),
		).toBeVisible({ timeout: 10_000 });
		await assertNoToolsSearchOverlap(page, "vi 375px open suggestions");
	});
});
