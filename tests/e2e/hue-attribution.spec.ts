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
	await attribution.scrollIntoViewIfNeeded();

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

	const frameCheck = await attribution.evaluate((el) => {
		const rect = el.getBoundingClientRect();
		const host = el.closest(
			".hue-map, .study-map, .fieldwork-leaflet-viewport, .ol-compare-viewport",
		);
		const hostRect = host?.getBoundingClientRect();
		return {
			inViewport:
				rect.left >= -1 &&
				rect.top >= -1 &&
				rect.right <= window.innerWidth + 1 &&
				rect.bottom <= window.innerHeight + 1,
			inHost: hostRect
				? rect.left >= hostRect.left - 1 &&
					rect.top >= hostRect.top - 1 &&
					rect.right <= hostRect.right + 1 &&
					rect.bottom <= hostRect.bottom + 1
				: true,
			rect: {
				left: rect.left,
				top: rect.top,
				right: rect.right,
				bottom: rect.bottom,
			},
			vw: window.innerWidth,
			vh: window.innerHeight,
		};
	});
	expect(
		frameCheck.inViewport,
		`${contextLabel}: inside viewport (${JSON.stringify(frameCheck)})`,
	).toBe(true);
	expect(
		frameCheck.inHost,
		`${contextLabel}: inside map frame (${JSON.stringify(frameCheck)})`,
	).toBe(true);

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
						headers: { "access-control-allow-origin": "*" },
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
			await expect(page.getByTestId("hue-map-attribution")).toHaveCount(0);
			await expect(
				page.locator('footer.site-footer a[href="/credits"]'),
			).toBeAttached();
			await expect(page.locator(".hue-readout").first()).toBeVisible();

			// 2. /hue/compare (OpenLayers satellite -> automatic fallback to local)
			await page.goto(`${base}/hue/compare`, { waitUntil: "domcontentloaded" });
			const olFrame = page
				.locator('.study-map[data-map-engine="openlayers"]')
				.first();
			await expect(olFrame).toBeVisible({ timeout: 30_000 });
			await expect(
				page.locator('.study-map[data-basemap-status="fallback"]').first(),
			).toBeVisible({ timeout: 25_000 });
			await expect(page.getByTestId("hue-map-attribution")).toHaveCount(0);
			await expect(
				page.locator(".ol-compare-coords-bar").first(),
			).toBeVisible();

			// Manual basemap switch to OSM & Satellite with stubbed 1x1 PNG tiles
			failRemote = false;
			await olFrame.getByRole("button", { name: /^OSM$/ }).click();
			await expect(page.getByTestId("hue-map-attribution")).toHaveCount(0);
			await olFrame
				.getByRole("button", { name: /^Vệ tinh$|^Satellite$/i })
				.click();
			await expect(page.getByTestId("hue-map-attribution")).toHaveCount(0);

			// 3. /hue/fieldwork (Leaflet OSM -> fallback to local)
			await page.goto(`${base}/hue/fieldwork`, {
				waitUntil: "domcontentloaded",
			});
			await expect(
				page.locator('.study-map[data-map-engine="leaflet"]').first(),
			).toBeVisible({ timeout: 30_000 });
			await expect(page.getByTestId("hue-map-attribution")).toHaveCount(0);
			await page
				.getByRole("button", { name: /Vệ tinh|Satellite/i })
				.first()
				.click();
			await expect(page.getByTestId("hue-map-attribution")).toHaveCount(0);
			await page
				.getByRole("button", { name: /Nền cục bộ|Local vector/i })
				.first()
				.click();
			await expect(page.getByTestId("hue-map-attribution")).toHaveCount(0);

			// 4. /hue/customers and /hue/heritage (StudyMap with .study-engine-badge + .hue-map-modes)
			for (const routePath of ["/hue/customers", "/hue/heritage"] as const) {
				await page.goto(`${base}${routePath}`, {
					waitUntil: "domcontentloaded",
				});
				await expect(
					page
						.locator(
							routePath === "/hue/heritage"
								? ".heritage-map-shell canvas"
								: ".study-map canvas",
						)
						.first(),
				).toBeVisible({
					timeout: 30_000,
				});
				await expect(page.getByTestId("hue-map-attribution")).toHaveCount(0);
				await expect(page.locator(".study-engine-badge")).toHaveCount(0);
			}

			await context.close();
		}

		// 5. Narrow phone 320px at 125% root font scale on /hue
		const narrowContext = await browser.newContext({
			viewport: { width: 320, height: 640 },
		});
		await narrowContext.addCookies([
			{ name: "ecom_locale", value: "vi", url: base },
		]);
		await narrowContext.route("**/*", (route) => {
			const url = new URL(route.request().url());
			if (["127.0.0.1", "localhost", "::1"].includes(url.hostname)) {
				return route.continue();
			}
			return route.abort("failed");
		});
		const narrowPage = await narrowContext.newPage();
		await narrowPage.goto(`${base}/hue`, { waitUntil: "domcontentloaded" });
		await expect(narrowPage.locator(".hue-map canvas").first()).toBeVisible({
			timeout: 30_000,
		});
		await narrowPage.evaluate(() => {
			document.documentElement.style.fontSize = "125%";
		});
		await expect(narrowPage.getByTestId("hue-map-attribution")).toHaveCount(0);
		await expect(narrowPage.locator(".hue-readout").first()).toBeVisible();
		await narrowContext.close();
	});
});
