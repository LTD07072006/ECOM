import { writeFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3147";
const apiEvents = new WeakMap<Page, unknown[]>();

for (const locale of ["vi", "en"] as const) {
	test(`country reset preserves numeric filters without restarting search ${locale}`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1366, height: 768 });
		await page
			.context()
			.addCookies([{ name: "ecom_locale", value: locale, url: base }]);
		await page.route("**/api/site-visit/wemap/style.json", (route) =>
			route.fulfill({
				json: {
					version: 8,
					sources: {},
					layers: [{ id: "water", type: "background" }],
				},
			}),
		);
		let searches = 0;
		page.on("request", (request) => {
			if (new URL(request.url()).pathname === "/api/geographies") searches += 1;
		});
		await page.goto(base, { waitUntil: "domcontentloaded" });
		await expect(page.locator(".province-map")).toHaveAttribute(
			"data-map-status",
			"ready",
			{ timeout: 25000 },
		);
		const filters = page.locator(".geo-search-filters");
		await filters.locator("summary").click();
		// The database also publishes a national aggregate. Count provinces only.
		await filters.locator("select").first().selectOption("province");
		const indicator = filters.locator("input[role=combobox]");
		await indicator.fill(
			locale === "vi" ? "Dân số trung bình" : "Average population",
		);
		await filters
			.locator(".searchable-select-option")
			.filter({ hasText: /Dân số trung bình|Average population/ })
			.first()
			.click();
		const min = filters.locator("input[type=number]").first();
		await min.fill("500000");
		await expect(page.locator(".search-results button")).toHaveCount(34);
		await page
			.locator(".search-results button")
			.filter({ hasText: "Đà Nẵng" })
			.click();
		await expect(page.locator(".admin-ward-picker-toggle")).toContainText("94");
		await page
			.getByRole("button", { name: /Toàn bản đồ Việt Nam|Full Vietnam map/ })
			.click();
		await expect(page.locator("#geo-search-input")).toHaveValue("");
		await expect(page.locator(".search-status")).toBeEmpty();
		const searchesAfterReset = searches;
		// Observe two complete 250ms debounce periods. Reset must not dispatch
		// another numeric-only search or reopen its results without user input.
		await page.waitForTimeout(500);
		expect(searches).toBe(searchesAfterReset);
		await expect(page.locator(".search-status")).toBeEmpty();
		await expect(page.locator(".search-results button")).toHaveCount(0);
		await filters.locator("summary").click();
		await expect(min).toHaveValue("500000");
		await min.fill("1000000");
		await expect.poll(() => searches).toBeGreaterThan(searchesAfterReset);
		await expect(page.locator(".search-results button").first()).toBeVisible();
	});
}

test("cold profile chunk keeps the desktop map and search mounted", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1366, height: 768 });
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "en", url: base }]);
	await page.route("**/api/site-visit/wemap/style.json", (route) =>
		route.fulfill({
			json: {
				version: 8,
				sources: {},
				layers: [{ id: "water", type: "background" }],
			},
		}),
	);
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	let notify!: () => void;
	const intercepted = new Promise<void>((resolve) => {
		notify = resolve;
	});
	let hold = true;
	await page.route("**/_next/static/chunks/**", async (route) => {
		if (!hold) return route.continue();
		const response = await route.fetch();
		// Production chunk filenames are hashed. Gate the actual panel module.
		if (
			route.request().url().includes("GeoProfilePanel") ||
			(await response.text()).includes('"data-testid":"geo-profile"')
		) {
			notify();
			await gate;
		}
		await route.fulfill({ response });
	});
	try {
		await page.goto(base, { waitUntil: "domcontentloaded" });
		await expect(page.locator(".province-map")).toHaveAttribute(
			"data-map-status",
			"ready",
			{ timeout: 25000 },
		);
		await page.locator("#geo-search-input").fill("da nang");
		await page.locator(".search-results button").first().click();
		await intercepted;
		await expect(
			page.getByTestId("workspace-panel-loading").first(),
		).toBeVisible();
		await expect(page.locator(".database-map-stage")).toBeVisible();
		await expect(page.locator("#geo-search-input")).toBeVisible();
		hold = false;
		release();
		await expect(page.getByTestId("geo-profile")).toBeVisible();
		await expect(page.locator(".admin-ward-picker-toggle")).toContainText("94");
	} finally {
		hold = false;
		release();
	}
});

test.beforeEach(async ({ request, page }) => {
	const events: unknown[] = [];
	apiEvents.set(page, events);
	page.on("requestfailed", (request) =>
		events.push({
			type: "failed",
			url: request.url(),
			failure: request.failure(),
			ms: Date.now(),
		}),
	);
	page.on("response", async (response) => {
		if (!response.url().includes("/api/")) return;
		events.push({
			type: "response",
			url: response.url(),
			status: response.status(),
			ms: Date.now(),
		});
		if (response.url().endsWith("/districts")) {
			const body = await response.json().catch(() => null);
			events.push({
				type: "districts",
				count: Array.isArray(body?.data) ? body.data.length : null,
				ms: Date.now(),
			});
		}
	});
	// Validate the exact local demo server and finish any cold API compilation
	// before measuring browser paint. These remain real, uncached UI requests.
	for (const path of ["/api/map/provinces", "/api/map/layers"]) {
		const response = await request.get(base + path);
		expect(response.ok()).toBe(true);
	}
	const search = await request.get(
		`${base}/api/geographies?q=da+nang&level=province`,
	);
	expect(search.ok()).toBe(true);
	const { data } = await search.json();
	const province = data.find((place: { code: string }) => place.code === "48");
	expect(province).toBeTruthy();
	for (const path of [
		`/api/geographies/${province.id}`,
		`/api/geographies/${province.id}/districts`,
	]) {
		expect((await request.get(base + path)).ok()).toBe(true);
	}
	await page.addInitScript(() => {
		(
			window as typeof window & { mapStatusHistory: unknown[] }
		).mapStatusHistory = [];
		new MutationObserver(() => {
			const map = document.querySelector<HTMLElement>(".province-map");
			if (map)
				(
					window as typeof window & { mapStatusHistory: unknown[] }
				).mapStatusHistory.push({
					ms: performance.now(),
					status: map.dataset.mapStatus,
					painted: map.dataset.mapPainted,
				});
		}).observe(document, {
			subtree: true,
			attributes: true,
			attributeFilter: ["data-map-status", "data-map-painted"],
		});
	});
});

test.afterEach(async ({ page }, testInfo) => {
	const timing = await page
		.evaluate(() => ({
			history: (window as typeof window & { mapStatusHistory?: unknown[] })
				.mapStatusHistory,
			resources: performance.getEntriesByType("resource").map((entry) => ({
				name: entry.name,
				start: entry.startTime,
				duration: entry.duration,
			})),
		}))
		.catch((error) => ({ error: String(error) }));
	await testInfo.attach("paint-timing", {
		body: JSON.stringify(timing, null, 2),
		contentType: "application/json",
	});
	await writeFile(
		testInfo.outputPath("paint-timing.json"),
		JSON.stringify(timing, null, 2),
	);
	await writeFile(
		testInfo.outputPath("api-events.json"),
		JSON.stringify(apiEvents.get(page), null, 2),
	);
});

for (const locale of ["vi", "en"] as const) {
	for (const [width, height] of [
		[1366, 768],
		[1280, 720],
		[1440, 900],
		[1920, 1080],
	]) {
		test(`desktop map paint, fit and source sharing ${locale} ${width}x${height}`, async ({
			page,
		}, testInfo) => {
			await page.setViewportSize({ width, height });
			await page
				.context()
				.grantPermissions(["clipboard-read", "clipboard-write"]);
			await page
				.context()
				.addCookies([{ name: "ecom_locale", value: locale, url: base }]);
			await page.route("**/api/site-visit/wemap/style.json", (route) =>
				route.fulfill({ status: 503, json: { error: "test offline" } }),
			);
			await page.route("https://tiles.openfreemap.org/**", (route) =>
				route.fulfill({ status: 503, json: { error: "test offline" } }),
			);
			const hiddenRasterRequests: string[] = [];
			let allowDetailTiles = false;
			await page.route("https://tile.openstreetmap.org/**", (route) => {
				if (allowDetailTiles)
					return route.fulfill({
						contentType: "image/png",
						body: Buffer.from(
							"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==",
							"base64",
						),
					});
				hiddenRasterRequests.push(route.request().url());
				return route.abort();
			});
			await page.goto(base, { waitUntil: "domcontentloaded" });
			const map = page.locator(".province-map");
			// Match the existing map-credits helper's WebGL initialization budget.
			await expect(map).toHaveAttribute("data-map-status", "ready", {
				timeout: 25_000,
			});
			await expect(map).toHaveAttribute("data-map-painted", "true");
			expect(
				hiddenRasterRequests,
				"the hidden street basemap must not load OSM tiles",
			).toEqual([]);
			await expect(page.locator(".timeseries-tick")).toHaveText([
				"2022",
				"2023",
				"2024",
				"2025",
				"2026",
			]);
			await expect(
				page.locator(".timeseries-bar input[type=range]"),
			).toHaveCount(0);
			const stage = page.locator(".database-map-stage");
			const rect = await stage.boundingBox();
			expect(rect).toBeTruthy();
			if (!rect) throw new Error("The map stage has no layout box");
			// The expanded desktop canvas has a 580px minimum even on short displays.
			const assertStage = async () => {
				await expect
					.poll(async () =>
						stage.evaluate((el) => {
							const box = el.getBoundingClientRect();
							const top = box.top + scrollY;
							return (
								top < innerHeight / 2 &&
								box.height ===
									Math.floor(
										Math.max(580, Math.min(840, innerHeight - top - 12)),
									)
							);
						}),
					)
					.toBe(true);
				await expect(page.locator(".province-map-credit")).toHaveCount(0);
				await expect(page.locator(".map-hud-bar")).toBeVisible();
				await expect(page.locator(".map-canvas-wrap")).toHaveCount(1);
			};
			await assertStage();
			await page.screenshot({ path: testInfo.outputPath("initial.png") });
			allowDetailTiles = true;
			await page.locator("#geo-search-input").fill("da nang");
			await page.locator(".search-results button").first().click();
			await expect(page.locator(".admin-ward-picker-toggle")).toContainText(
				"94",
			);
			await page
				.getByRole("button", { name: /Toàn bản đồ Việt Nam|Full Vietnam map/ })
				.click();
			await expect(page.locator("#geo-search-input")).toHaveValue("");
			await expect(page.locator(".search-status")).toBeEmpty();
			await expect(page.locator(".province-map-overlay-bar")).toHaveCount(0);
			await assertStage();
			await page
				.locator(".province-row", { hasText: "Đà Nẵng" })
				.first()
				.click();
			await expect(page.locator(".layer-legend-details > summary")).toHaveCount(
				2,
			);
			await page.locator(".workspace-compare").click();
			await expect(page.locator(".region-panel")).toBeVisible();
			for (const summary of await page
				.locator(".layer-legend-details > summary")
				.all()) {
				await summary.click();
			}
			const layout = await page.evaluate(() => {
				const stage = document
					.querySelector(".map-stage-body")
					?.getBoundingClientRect();
				const controls = document
					.querySelector(".stage-controls-slot")
					?.getBoundingClientRect();
				const canvas = document
					.querySelector(".database-map-stage")
					?.getBoundingClientRect();
				const legend = document
					.querySelector(".stage-legend-column")
					?.getBoundingClientRect();
				if (!stage || !controls || !canvas || !legend)
					throw new Error("Map layout is incomplete");
				return {
					controlsGap: controls.top - Math.max(canvas.bottom, legend.bottom),
					stage: stage.toJSON(),
					controls: controls.toJSON(),
				};
			});
			await testInfo.attach("region-layout", {
				body: JSON.stringify(layout, null, 2),
				contentType: "application/json",
			});
			await writeFile(
				testInfo.outputPath("region-layout.json"),
				JSON.stringify(layout, null, 2),
			);
			// Only the stage padding may separate the tools from the canvas/legend.
			// A tall regional rail must not create another blank row in this column.
			expect(layout.controlsGap).toBeGreaterThanOrEqual(0);
			expect(layout.controlsGap).toBeLessThanOrEqual(32);
			const copy = page.locator(".tool-lead-actions button").first();
			await copy.scrollIntoViewIfNeeded();
			const copyHit = await copy.evaluate((button) => {
				const r = button.getBoundingClientRect();
				const target = document.elementFromPoint(
					r.x + r.width / 2,
					r.y + r.height / 2,
				);
				return {
					hit: button.contains(target),
					rect: r.toJSON(),
					target: target?.outerHTML,
					scrollY,
				};
			});
			await testInfo.attach("copy-hit", {
				body: JSON.stringify(copyHit, null, 2),
				contentType: "application/json",
			});
			expect(copyHit.hit).toBe(true);
			await copy.click();
			expect(
				await page.evaluate(() => navigator.clipboard.readText()),
			).toContain("province=");
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth),
			).toBeLessThanOrEqual(width);
			await page.screenshot({
				path: testInfo.outputPath("sources-and-copy.png"),
			});
		});
	}
}
