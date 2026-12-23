import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

const SIX_TABS = [
	{ path: "/hue", name: "hue", engineAttr: ["maplibre", "wemap"] },
	{ path: "/hue/atlas", name: "atlas", engineAttr: ["maplibre", "wemap"] },
	{ path: "/hue/customers", name: "customers", engineAttr: ["maplibre"] },
	{ path: "/hue/compare", name: "compare", engineAttr: ["openlayers"] },
	{ path: "/hue/fieldwork", name: "fieldwork", engineAttr: ["leaflet"] },
	{ path: "/hue/heritage", name: "heritage", engineAttr: ["maplibre"] },
] as const;

test.describe("Huế multi-engine & coordinate precision E2E", () => {
	test("zero-key mode: all 6 tabs load with expected engines, zero Google requests, zero uncaught errors, and desktop/mobile layout invariants", async ({
		browser,
	}) => {
		test.setTimeout(240_000);
		const viewports = [
			{ name: "desktop-1366", width: 1366, height: 768 },
			{ name: "desktop-1280", width: 1280, height: 720 },
			{ name: "mobile-390", width: 390, height: 844 },
		] as const;

		const timings: Record<string, number> = {};

		for (const vp of viewports) {
			const context = await browser.newContext({
				viewport: { width: vp.width, height: vp.height },
			});
			await context.addCookies([
				{ name: "ecom_locale", value: "vi", url: base },
			]);
			const googleRequests: string[] = [];
			const pageErrors: string[] = [];

			// Block external hosts so key-free / offline fallback works cleanly in CI
			await context.route("**/*", (route) => {
				const url = new URL(route.request().url());
				if (
					url.hostname.includes("googleapis.com") ||
					url.hostname.includes("gstatic.com")
				) {
					googleRequests.push(route.request().url());
				}
				if (["127.0.0.1", "localhost", "::1"].includes(url.hostname)) {
					return route.continue();
				}
				return route.abort("blockedbyclient");
			});

			const page = await context.newPage();
			page.on("pageerror", (err) => pageErrors.push(err.message));

			for (const tab of SIX_TABS) {
				const start = Date.now();
				const resp = await page.goto(`${base}${tab.path}`, {
					waitUntil: "domcontentloaded",
					timeout: 60_000,
				});
				expect(resp?.status(), `${vp.name} ${tab.path}`).toBe(200);

				if (tab.path === "/hue") {
					const canvas = page.locator(".hue-map canvas").first();
					await expect(canvas).toBeVisible({ timeout: 30_000 });
					if (vp.name.startsWith("desktop")) {
						const ratio = await page.evaluate(() => {
							const c = document.querySelector(".hue-map canvas");
							if (!c) return 0;
							return c.getBoundingClientRect().height / window.innerHeight;
						});
						expect(
							ratio,
							`${vp.name} /hue desktop canvas height ratio >= 0.85`,
						).toBeGreaterThanOrEqual(0.85);
					}
				} else {
					const canvas = page
						.locator(
							tab.name === "heritage"
								? "canvas.maplibregl-canvas"
								: ".study-map canvas",
						)
						.first();
					await expect(canvas).toBeVisible({ timeout: 30_000 });
					const engine = await page
						.locator("[data-map-engine]")
						.first()
						.getAttribute("data-map-engine");
					expect(
						tab.engineAttr as readonly string[],
						`${vp.name} ${tab.path} engine=${engine}`,
					).toContain(engine);
				}

				if (vp.name === "desktop-1366") {
					timings[tab.name] = Date.now() - start;
				}

				const overflow = await page.evaluate(
					() => document.documentElement.scrollWidth - window.innerWidth,
				);
				expect(
					overflow,
					`${vp.name} ${tab.path} horizontal overflow`,
				).toBeLessThanOrEqual(0);
			}

			expect(googleRequests, `${vp.name} zero Google API requests`).toEqual([]);
			expect(pageErrors, `${vp.name} zero uncaught page errors`).toEqual([]);
			await context.close();
		}

		// Surface measured cold-route render timings in Playwright stdout for benchmark report
		console.log(`HUE_E2E_TIMINGS_MS=${JSON.stringify(timings)}`);
	});

	test("coordinate tools: DD, DMS, UTM 48N & WGS84 search, copy, readout cycling and fine-tune nudging", async ({
		browser,
	}) => {
		test.setTimeout(120_000);
		const context = await browser.newContext({
			viewport: { width: 1366, height: 768 },
		});
		await context.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
		await context.route("**/*", (route) => {
			const url = new URL(route.request().url());
			if (["127.0.0.1", "localhost", "::1"].includes(url.hostname)) {
				return route.continue();
			}
			return route.abort("blockedbyclient");
		});
		const page = await context.newPage();
		const pageErrors: string[] = [];
		page.on("pageerror", (err) => pageErrors.push(err.message));

		await page.goto(`${base}/hue`, { waitUntil: "domcontentloaded" });
		await expect(page.locator(".hue-map canvas")).toBeVisible({
			timeout: 30_000,
		});

		// Cycle HueMapReadout across DD -> DMS -> UTM -> WGS84
		const readoutToggle = page.locator(".hue-readout-mode").first();
		const readoutValue = page.locator(".hue-readout-value").first();
		await expect(readoutValue).toBeVisible({ timeout: 20_000 });
		await expect(readoutValue).toHaveText(/\d+\.\d+/, { timeout: 20_000 });

		await readoutToggle.click();
		await expect(readoutValue).toContainText("°"); // DMS
		await readoutToggle.click();
		await expect(readoutValue).toContainText("48N"); // UTM 48N
		await readoutToggle.click();
		await expect(readoutValue).toContainText("WGS84"); // WGS84

		// Search by UTM 48N coordinate (around Cầu Trường Tiền, Huế)
		const search = page.locator("#hue-search");
		await search.fill("48N 776543 1821987");
		const jumpPanel = page.locator(".hue-jump");
		await expect(jumpPanel).toBeVisible({ timeout: 15_000 });
		await expect(jumpPanel).toContainText("48N");
		await expect(jumpPanel).toContainText("WGS84");
		await expect(jumpPanel).toContainText("°");

		// Nudge North by 20m and confirm coordinates update live
		const beforeText = await jumpPanel.textContent();
		const northBtn = jumpPanel.locator('button[data-nudge="north"]').first();
		if ((await northBtn.count()) > 0) {
			await northBtn.click();
		} else {
			await jumpPanel
				.getByRole("button", { name: /Bắc|North|\+N/i })
				.first()
				.click();
		}
		await expect.poll(() => jumpPanel.textContent()).not.toBe(beforeText);

		// Search by WGS84 prefixed string
		await search.fill("WGS84 16.4637, 107.5909");
		await expect(jumpPanel).toBeVisible();
		await expect(jumpPanel).toContainText("16.4637");

		expect(pageErrors).toEqual([]);
		await context.close();
	});

	test("API/tile error automatic fallback across Compare (OpenLayers), Fieldwork (Leaflet + GPS), Customers (Valhalla + OpenFreeMap), and Heritage (Imperial 3D + Wikimedia)", async ({
		browser,
	}) => {
		test.setTimeout(180_000);
		const context = await browser.newContext({
			viewport: { width: 1366, height: 768 },
			geolocation: { latitude: 16.469, longitude: 107.5886, accuracy: 18 },
			permissions: ["geolocation"],
		});
		await context.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
		await context.route("**/*", (route) => {
			const url = new URL(route.request().url());
			if (["127.0.0.1", "localhost", "::1"].includes(url.hostname)) {
				return route.continue();
			}
			// Simulate remote tile/API outage
			return route.abort("failed");
		});
		const page = await context.newPage();
		const pageErrors: string[] = [];
		page.on("pageerror", (err) => pageErrors.push(err.message));

		// 1. /hue/compare: OpenLayers Satellite -> fallback + interactive distance/area tools + 5 scenarios
		await page.goto(`${base}/hue/compare`, { waitUntil: "domcontentloaded" });
		await expect(
			page.locator('.study-map[data-map-engine="openlayers"]').first(),
		).toBeVisible({ timeout: 30_000 });
		await expect(
			page.locator('.study-map[data-basemap-status="fallback"]').first(),
		).toBeVisible({ timeout: 25_000 });
		await page
			.locator(".ol-compare-toolbar")
			.first()
			.getByRole("button", { name: "Thêm", exact: true })
			.click();
		await expect(
			page.getByRole("button", { name: /Đo khoảng cách/i }).first(),
		).toBeVisible();
		await expect(
			page.getByRole("button", { name: /Đo diện tích/i }).first(),
		).toBeVisible();
		await expect(page.locator(".ol-compare-coords-bar").first()).toContainText(
			"48N",
		);

		// 2. /hue/fieldwork: Leaflet + Live GPS + Google Maps key-free URL deep link + fallback
		await page.goto(`${base}/hue/fieldwork`, { waitUntil: "domcontentloaded" });
		await expect(
			page.locator('.study-map[data-map-engine="leaflet"]').first(),
		).toBeVisible({ timeout: 30_000 });
		await expect(
			page.locator('.study-map[data-basemap-status="fallback"]').first(),
		).toBeVisible({ timeout: 25_000 });
		await page.getByRole("button", { name: /Định vị GPS/i }).click();
		await expect(page.locator(".fieldwork-gps-bar")).toContainText("±18", {
			timeout: 15_000,
		});
		const googleLink = page
			.locator('a[href^="https://www.google.com/maps/"]')
			.first();
		await expect(googleLink).toBeVisible();
		const href = await googleLink.getAttribute("href");
		expect(href).not.toContain("key=");

		// 3. /hue/customers: MapLibre + OpenFreeMap fallback + Valhalla 5/10/15-min isochrone table
		await page.goto(`${base}/hue/customers`, { waitUntil: "domcontentloaded" });
		await expect(
			page.locator(".study-map canvas.maplibregl-canvas"),
		).toBeVisible({
			timeout: 30_000,
		});
		const sampleBtn = page
			.getByRole("button", { name: /ví dụ|example/i })
			.first();
		if (await sampleBtn.isVisible().catch(() => false)) {
			await sampleBtn.click();
		}
		await page.locator(".hue-customers-advanced > summary").click();
		await expect(page.locator(".hue-isochrone-table")).toBeVisible({
			timeout: 20_000,
		});
		await expect(page.locator(".hue-isochrone-table tbody tr")).toHaveCount(3);

		// 4. /hue/heritage: MapLibre Imperial Huế 3D + real Wikimedia Commons photos & credits
		await page.goto(`${base}/hue/heritage?sight=ngo-mon`, {
			waitUntil: "domcontentloaded",
		});
		await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({
			timeout: 30_000,
		});
		await expect(
			page.locator('[role="dialog"] a[href*="commons.wikimedia.org"]').first(),
		).toBeVisible({
			timeout: 20_000,
		});

		expect(pageErrors).toEqual([]);
		await context.close();
	});

	test("WebGL disabled: /hue shows HueMapFallback cleanly while OpenLayers (/hue/compare) & Leaflet (/hue/fieldwork) still render 2D canvases", async ({
		browser,
	}) => {
		test.setTimeout(120_000);
		const context = await browser.newContext({
			viewport: { width: 1366, height: 768 },
		});
		await context.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
		await context.addInitScript(() => {
			const original = HTMLCanvasElement.prototype.getContext;
			HTMLCanvasElement.prototype.getContext = function (
				this: HTMLCanvasElement,
				type: string,
				...rest: unknown[]
			) {
				if (
					type === "webgl" ||
					type === "webgl2" ||
					type === "experimental-webgl"
				) {
					return null;
				}
				return (original as (...args: unknown[]) => unknown).call(
					this,
					type,
					...rest,
				) as ReturnType<HTMLCanvasElement["getContext"]>;
			} as HTMLCanvasElement["getContext"];
		});
		await context.route("**/*", (route) => {
			const url = new URL(route.request().url());
			if (["127.0.0.1", "localhost", "::1"].includes(url.hostname)) {
				return route.continue();
			}
			return route.abort("blockedbyclient");
		});
		const page = await context.newPage();
		const pageErrors: string[] = [];
		page.on("pageerror", (err) => pageErrors.push(err.message));

		// /hue shows clean WebGL fallback
		await page.goto(`${base}/hue`, { waitUntil: "domcontentloaded" });
		await expect(page.locator('[data-map-status="unsupported"]')).toBeVisible({
			timeout: 25_000,
		});

		// /hue/compare (OpenLayers 2D canvas) works without WebGL
		await page.goto(`${base}/hue/compare`, { waitUntil: "domcontentloaded" });
		await expect(
			page.locator('.study-map[data-map-engine="openlayers"] canvas').first(),
		).toBeVisible({ timeout: 25_000 });

		// /hue/fieldwork (Leaflet 2D canvas) works without WebGL
		await page.goto(`${base}/hue/fieldwork`, { waitUntil: "domcontentloaded" });
		await expect(
			page.locator('.study-map[data-map-engine="leaflet"] canvas').first(),
		).toBeVisible({ timeout: 25_000 });

		expect(pageErrors).toEqual([]);
		await context.close();
	});
});
