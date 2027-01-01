import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

for (const [width, height] of [
	[1366, 768],
	[1280, 720],
	[390, 844],
	[820, 1180],
] as const) {
	test(`Huế first screen and coordinate HUD at ${width}×${height}`, async ({
		page,
	}) => {
		await page.setViewportSize({ width, height });
		await page.goto(`${base}/hue`);
		const canvas = page.locator(".hue-map canvas");
		await expect(canvas).toBeVisible();
		const box = await canvas.boundingBox();
		if (!box) throw Error("Map not mounted");
		if (width >= 1024) {
			expect(box.width).toBeGreaterThanOrEqual(width - 20);
			expect(box.height).toBeGreaterThanOrEqual(520);
			expect(
				(box.width * Math.min(box.height, height - box.y)) / (width * height),
			).toBeGreaterThanOrEqual(0.85);
			await expect(page.locator("[data-rail=folded]").first()).toBeVisible();
			expect(
				(await page.locator(".hue-search-chips button").first().boundingBox())
					?.height,
			).toBeLessThanOrEqual(30);
			expect(
				(await page.locator("#hue-analytics").boundingBox())?.width,
			).toBeGreaterThanOrEqual(900);
		}
		const hud = page.locator(".hue-readout");
		await expect(hud).toContainText(/\d+\.\d{5}/);
		// The first boundary fit clears the cursor. Wait for ward data before hovering.
		await expect(page.locator(".hue-deck-bar").first()).toBeVisible();
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await expect(hud).toHaveAttribute("data-source", "cursor");
		await page.mouse.move(1, 1);
		await expect(hud).toHaveAttribute("data-source", "center");
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth - innerWidth,
			),
		).toBeLessThanOrEqual(0);
	});
}

test("Pasted coordinates fly locally, show ten neighbours and export only published rows", async ({
	page,
}) => {
	const leaks: string[] = [];
	page.on("request", (r) => {
		if (
			/16\.46419|107\.57525/.test(
				decodeURIComponent(r.url()) + (r.postData() ?? ""),
			)
		)
			leaks.push(r.url());
	});
	await page.goto(`${base}/hue`);
	await expect(page.locator(".hue-readout output")).toContainText(/\d/);
	const search = page.locator("#hue-search");
	await search.fill("16.46419, 107.57525");
	await expect(page.locator(".hue-jump-ward")).toContainText("Phú Xuân");
	await expect(page.locator(".hue-jump-place")).toHaveCount(10);
	await expect(page.locator(".hue-readout output")).toContainText("16.46419");
	await search.fill("16°27'51.1\"N 107°34'30.9\"E");
	await expect(page.locator(".hue-jump-place")).toHaveCount(10);
	await search.fill("21.0, 105.0");
	await expect(page.locator(".hue-jump-outside")).toBeVisible();
	await search.fill("16°99'N 107°34'E");
	await expect(page.locator("#hue-search-status")).toContainText(
		"không hợp lệ",
	);
	await search.press("Escape");
	expect(page.url()).not.toMatch(/16\.46419|107\.57525/);
	expect(leaks).toEqual([]);
	await page.locator("#hue-section-filter").selectOption("all");
	const download = page.waitForEvent("download");
	await page.getByRole("button", { name: /Xuất CSV kèm tọa độ/ }).click();
	const csv = await readFile(await (await download).path(), "utf8");
	expect(csv.split("\r\n")[0]).toBe(
		"id,name,dataset,category,ward_code,ward_name,address,latitude,longitude,source,source_date,confidence,site_type,sample,verification",
	);
	expect(csv).toContain(",16.46419,107.57525,");
});

test("All four chart groups support ward and category navigation", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.goto(`${base}/hue`);
	const deck = page.locator("#hue-analytics");
	const filter = page.locator("#hue-section-filter");
	await expect(filter).toHaveValue("overview");
	await expect(deck.locator(".hue-deck-card")).toHaveCount(2);
	await filter.selectOption("all");
	await expect(deck.locator(".hue-deck-card")).toHaveCount(4);
	await expect(deck.locator(".hue-deck-row")).toHaveCount(17);
	await expect(deck.locator(".hue-deck-bubble")).toHaveCount(40);
	const bar = deck.locator(".hue-deck-bar").first();
	const ward = await bar.locator(".hue-deck-bar-name").innerText();
	await bar.press("Enter");
	await expect(page.locator(".hue-detail")).toContainText(ward);
	await expect(page.locator(".hue-map canvas")).toBeInViewport();
	const group = deck.locator(".hue-deck-row").first();
	await group.click();
	await expect(group).toHaveAttribute("aria-pressed", "true");
	await expect(page.locator(".hue-map canvas")).toBeInViewport();
});

test("Point detail preserves both coordinate orders and source precision", async ({
	page,
	context,
}) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	for (const [id, lat, lng] of [
		[
			"companies:overture/2332cccb-ae4c-41c8-9333-da0057e96c20",
			"16.464190",
			"107.575250",
		],
		["pois:node/12620728401", "16.4559186", "107.5809333"],
	]) {
		await page.goto(`${base}/hue?sel=${id.replace("/", "%2F")}`);
		const detail = page.locator(".hue-detail");
		await expect(detail).toContainText(`${lat}, ${lng}`);
		await expect(detail).toContainText(`[${lng}, ${lat}]`);
		await detail.locator(".hue-coord-formats summary").press("Enter");
		await expect(detail.locator(".hue-coord-where")).toBeVisible();
		await expect(detail).toContainText(/Trường Tiền/);
		await expect(detail).toContainText(/°.*['′].*["″]/);
		for (const [axis, value] of [
			["Lat, Lng", `${lat}, ${lng}`],
			["Lng, Lat", `[${lng}, ${lat}]`],
		]) {
			await detail
				.getByRole("button")
				.filter({ hasText: axis })
				.first()
				.click();
			await expect
				.poll(() => page.evaluate(() => navigator.clipboard.readText()))
				.toBe(value);
		}
	}
});
