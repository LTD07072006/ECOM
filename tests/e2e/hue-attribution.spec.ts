import { expect, type Locator, type Page, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

type Rect = { x: number; y: number; width: number; height: number };

function overlaps(a: Rect | null, b: Rect | null): boolean {
	if (!a || !b) return false;
	return !(
		a.x + a.width <= b.x + 0.5 ||
		b.x + b.width <= a.x + 0.5 ||
		a.y + a.height <= b.y + 0.5 ||
		b.y + b.height <= a.y + 0.5
	);
}

async function assertAttributionVisible(
	page: Page,
	attribution: Locator,
	expectedHrefs: readonly string[],
	contextLabel: string,
) {
	await expect(page.locator(".hue-map-credits"), contextLabel).toHaveCount(0);
	await expect(attribution, contextLabel).toBeVisible({ timeout: 25_000 });

	const insideDetails = await attribution.evaluate((el) =>
		Boolean(el.closest("details")),
	);
	expect(insideDetails, `${contextLabel}: must not sit inside <details>`).toBe(
		false,
	);

	const box = await attribution.boundingBox();
	expect(box, `${contextLabel}: bounding box`).not.toBeNull();
	expect(box?.width ?? 0, `${contextLabel}: width > 0`).toBeGreaterThan(20);
	expect(box?.height ?? 0, `${contextLabel}: height > 0`).toBeGreaterThan(12);

	const vp = page.viewportSize();
	if (vp && box) {
		expect(box.x, `${contextLabel}: left in viewport`).toBeGreaterThanOrEqual(
			0,
		);
		expect(box.y, `${contextLabel}: top in viewport`).toBeGreaterThanOrEqual(0);
		expect(
			box.x + box.width,
			`${contextLabel}: right in viewport`,
		).toBeLessThanOrEqual(vp.width + 1);
		expect(
			box.y + box.height,
			`${contextLabel}: bottom in viewport`,
		).toBeLessThanOrEqual(vp.height + 1);
	}

	const hrefs = await attribution
		.locator("a[href]")
		.evaluateAll((nodes) =>
			nodes.map((node) => node.getAttribute("href") ?? ""),
		);
	for (const expected of expectedHrefs) {
		expect(hrefs, `${contextLabel}: link ${expected}`).toContain(expected);
	}

	return box;
}

const ONE_BY_ONE_PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	"base64",
);

test.describe("P0.3 on-map compact basemap attribution E2E", () => {
	test("desktop & mobile: /hue, /hue/compare, and /hue/fieldwork show clickable, non-overlapping attribution across basemap switches, fallback, and fullscreen", async ({
		browser,
	}) => {
		test.setTimeout(180_000);
		for (const vp of [
			{ name: "desktop-1366", width: 1366, height: 768 },
			{ name: "mobile-390", width: 390, height: 844 },
		] as const) {
			const context = await browser.newContext({ viewport: vp });
			await context.addCookies([
				{ name: "ecom_locale", value: "vi", url: base },
			]);
			let failRemote = true;
			await context.route("**/*", (route) => {
				const url = new URL(route.request().url());
				if (["127.0.0.1", "localhost", "::1"].includes(url.hostname)) {
					return route.continue();
				}
				if (
					!failRemote &&
					(url.hostname === "tile.openstreetmap.org" ||
						url.hostname === "server.arcgisonline.com")
				) {
					return route.fulfill({
						status: 200,
						contentType: "image/png",
						body: ONE_BY_ONE_PNG,
					});
				}
				return route.abort("failed");
			});
			const page = await context.newPage();

			// 1. /hue (local MapLibre fallback)
			await page.goto(`${base}/hue`, { waitUntil: "domcontentloaded" });
			await expect(page.locator(".hue-map canvas").first()).toBeVisible({
				timeout: 30_000,
			});
			const hueAttr = page.getByTestId("hue-map-attribution").first();
			const hueBox = await assertAttributionVisible(
				page,
				hueAttr,
				["https://www.openstreetmap.org/copyright", "/credits"],
				`${vp.name} /hue`,
			);
			for (const selector of [
				".hue-readout",
				".hue-route-tools",
				".hue-toolbox > summary",
				".hue-map-modes",
			]) {
				const target = page.locator(selector).first();
				if (await target.isVisible().catch(() => false)) {
					const targetBox = await target.boundingBox();
					expect(
						overlaps(hueBox, targetBox),
						`${vp.name} /hue attribution overlaps ${selector}`,
					).toBe(false);
				}
			}

			// 2. /hue/compare (OpenLayers satellite -> automatic fallback to local)
			await page.goto(`${base}/hue/compare`, { waitUntil: "domcontentloaded" });
			const olFrame = page
				.locator('.study-map[data-map-engine="openlayers"]')
				.first();
			await expect(olFrame).toBeVisible({ timeout: 30_000 });
			await expect(
				page.locator('.study-map[data-basemap-status="fallback"]').first(),
			).toBeVisible({ timeout: 25_000 });
			const compareAttr = page.getByTestId("hue-map-attribution").first();
			const compareBox = await assertAttributionVisible(
				page,
				compareAttr,
				["https://www.openstreetmap.org/copyright"],
				`${vp.name} /hue/compare fallback`,
			);
			const coordsBox = await page
				.locator(".ol-compare-coords-bar")
				.first()
				.boundingBox();
			expect(
				overlaps(compareBox, coordsBox),
				`${vp.name} /hue/compare attribution overlaps coords bar`,
			).toBe(false);

			// Fullscreen keeps attribution visible inside OpenLayers root frame
			if (vp.name === "desktop-1366") {
				const fsBtn = page
					.getByRole("button", { name: /Toàn màn hình|Fullscreen/i })
					.first();
				if (await fsBtn.isVisible().catch(() => false)) {
					await fsBtn.click();
					await assertAttributionVisible(
						page,
						compareAttr,
						["https://www.openstreetmap.org/copyright"],
						`${vp.name} /hue/compare fullscreen`,
					);
					await page
						.getByRole("button", { name: /Thoát toàn màn hình|Exit/i })
						.first()
						.click()
						.catch(() => {});
				}
			}

			// Manual basemap switch to OSM & Satellite with stubbed 1x1 PNG tiles
			failRemote = false;
			await page.getByRole("button", { name: /^OSM$/ }).first().click();
			await assertAttributionVisible(
				page,
				compareAttr,
				["https://www.openstreetmap.org/copyright"],
				`${vp.name} /hue/compare osm`,
			);
			await page
				.getByRole("button", { name: /Vệ tinh|Satellite/i })
				.first()
				.click();
			await assertAttributionVisible(
				page,
				compareAttr,
				[
					"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer",
				],
				`${vp.name} /hue/compare satellite`,
			);

			// 3. /hue/fieldwork (Leaflet OSM -> fallback to local)
			await page.goto(`${base}/hue/fieldwork`, {
				waitUntil: "domcontentloaded",
			});
			await expect(
				page.locator('.study-map[data-map-engine="leaflet"]').first(),
			).toBeVisible({ timeout: 30_000 });
			const fieldworkAttr = page.getByTestId("hue-map-attribution").first();
			await page
				.getByRole("button", { name: /Vệ tinh|Satellite/i })
				.first()
				.click();
			await assertAttributionVisible(
				page,
				fieldworkAttr,
				[
					"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer",
				],
				`${vp.name} /hue/fieldwork satellite`,
			);
			await page
				.getByRole("button", { name: /Nền cục bộ|Local vector/i })
				.first()
				.click();
			await assertAttributionVisible(
				page,
				fieldworkAttr,
				["https://www.openstreetmap.org/copyright", "/credits"],
				`${vp.name} /hue/fieldwork local`,
			);

			await context.close();
		}
	});
});
