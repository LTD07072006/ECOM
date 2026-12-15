import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

test("Huế keeps one canvas and selection while switching a proxied vector style", async ({
	page,
}) => {
	const proxy = "/api/site-visit/wemap";
	let tileRequests = 0;
	await page.route("**/api/site-visit/wemap/**", (route) => {
		const path = new URL(route.request().url()).pathname;
		if (path.endsWith("/style.json"))
			return route.fulfill({
				json: {
					version: 8,
					sources: {
						openmaptiles: { type: "vector", url: `${proxy}/data/vietnam.json` },
					},
					layers: [
						{
							id: "water",
							type: "fill",
							source: "openmaptiles",
							"source-layer": "water",
						},
					],
				},
			});
		if (path.endsWith("/vietnam.json"))
			return route.fulfill({
				json: {
					tiles: [`${proxy}/data/vietnam/{z}/{x}/{y}.pbf`],
					minzoom: 0,
					maxzoom: 16,
				},
			});
		if (path.endsWith(".pbf")) tileRequests++;
		return route.fulfill({
			status: 200,
			contentType: "application/x-protobuf",
			body: Buffer.alloc(0),
		});
	});
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.goto(`${base}/hue`);
	const canvas = page.locator(".hue-map canvas");
	await expect(canvas).toBeVisible({ timeout: 30000 });
	await expect(page.locator("[data-map-status]")).toHaveCount(0, {
		timeout: 30000,
	});
	await canvas.evaluate((el) => el.setAttribute("data-original", "yes"));
	const search = page.locator("#hue-search");
	await search.fill("19753");
	await page
		.getByRole("option")
		.filter({ hasText: "Phú Xuân" })
		.first()
		.click();
	const toggle = page.getByRole("button", { name: "Đổi nền bản đồ" });
	await toggle.click();
	await expect.poll(() => tileRequests).toBeGreaterThan(0);
	const credit = page.getByRole("link", { name: /Nền: WeMap/ });
	await expect(credit).toBeVisible();
	await toggle.click();
	await expect(credit).toHaveCount(0);
	await expect(canvas).toHaveAttribute("data-original", "yes");
	await expect(page.locator(".hue-detail")).toContainText("Phú Xuân");
});

test("Huế retries a failed basemap without replacing the map or losing local layers", async ({
	page,
}) => {
	let requests = 0;
	await page.route("**/api/site-visit/wemap/style.json", (route) => {
		requests++;
		return route.fulfill({ status: 204 });
	});
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.goto(`${base}/hue`);
	await expect(page.locator(".hue-map canvas")).toBeVisible({ timeout: 30000 });
	await expect(page.locator("[data-map-status]")).toHaveCount(0, {
		timeout: 30000,
	});
	const toggle = page.getByRole("button", { name: "Đổi nền bản đồ" });
	await toggle.click();
	const failed = page.locator("[data-basemap-status=failed]");
	await expect(failed).toBeVisible();
	await failed.getByRole("button").click();
	await expect.poll(() => requests, { timeout: 3500 }).toBe(2);
	await expect(failed).toBeVisible();
	await toggle.click();
	await expect(failed).toHaveCount(0);
	await expect(page.locator(".hue-map canvas")).toHaveCount(1);
	await page.locator("#hue-search").fill("19753");
	await expect(
		page.getByRole("option").filter({ hasText: "Phú Xuân" }).first(),
	).toBeVisible();
});

test("Huế draws data received during SDK startup and supports keyboard drill-down", async ({
	page,
}) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("request", (request) => {
		if (request.url().includes("/hue/fonts/"))
			errors.push("Unexpected remote glyph request");
	});
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.goto(`${base}/hue`, { waitUntil: "domcontentloaded" });
	const canvas = page.locator(".hue-map canvas");
	await expect(canvas).toBeVisible({ timeout: 30000 });
	await expect(page.locator("[data-map-status]")).toHaveCount(0, {
		timeout: 30000,
	});
	await expect(
		page.locator("[aria-labelledby=hue-layers-heading] fieldset input"),
	).toHaveCount(6);
	await expect(
		page.getByRole("checkbox", { name: /Chỉ giữ kiệt/ }),
	).toBeEnabled();
	await expect(page.getByText("Thử lại", { exact: true })).toHaveCount(0);
	// A canvas can exist even if the SDK missed the first setData call.
	await expect(async () => {
		await canvas.click();
		await expect(page.locator(".hue-focus")).toBeVisible({ timeout: 1500 });
	}).toPass({ timeout: 20000 });
	const search = page.locator("#hue-search");
	const options = page.getByRole("listbox").getByRole("option");
	await search.fill("19753");
	await expect(options.first()).toContainText("Phú Xuân");
	await search.fill("phuong phu xuan");
	await expect(options.first()).toContainText("Phú Xuân");
	await search.press("ArrowDown");
	await search.press("Enter");
	await expect(page.locator(".hue-detail")).toContainText("người");
	await expect(page.locator(".hue-detail")).toContainText(
		"Chưa có điểm trong mẫu",
	);
	await page.getByRole("button", { name: "Bỏ lựa chọn" }).click();
	await page.setViewportSize({ width: 390, height: 844 });
	await search.fill("cong ty");
	await expect(options).toHaveCount(17);
	await search.fill("cong ty tnhh my hoang");
	await page
		.getByRole("option")
		.filter({ hasText: /công ty/i })
		.first()
		.click();
	await expect(page.locator(".hue-map .hue-point-name")).toHaveText(
		"Công Ty TNHH Mỹ Hoàng",
	);
	await expect(page.locator(".hue-detail")).toContainText("WGS84");
	await expect(
		page.locator('.hue-detail a[href*="openstreetmap.org/node/"]').first(),
	).toHaveAttribute("href", /openstreetmap.org\/node\/\d+/);
	await page.getByRole("checkbox", { name: /Điểm công ty/ }).uncheck();
	await expect(page.locator(".hue-point-name")).toHaveCount(0);
	await search.fill("cho dong ba");
	await options
		.filter({ hasText: /Chợ Đông Ba/i })
		.first()
		.click();
	await expect(page.locator(".hue-point-name")).toContainText(/Chợ Đông Ba/i);
	await expect(
		page.locator('.hue-detail a[href*="openstreetmap.org/way/"]').first(),
	).toHaveAttribute("href", /openstreetmap.org\/way\/161714451$/);
	await page.getByRole("checkbox", { name: /Tô màu/ }).uncheck();
	await expect(page.locator("#hue-ward-legend-heading")).toBeHidden();
	await page.getByRole("checkbox", { name: /Chỉ giữ kiệt/ }).check();
	await search.fill("kiet");
	await expect(options.first()).toContainText(/kiệt/i);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - innerWidth,
		),
	).toBeLessThanOrEqual(0);
	expect(errors).toEqual([]);
});
