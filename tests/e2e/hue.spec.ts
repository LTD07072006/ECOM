import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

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
