import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const place = base + "/hue?sel=pois:node%2F5841558900&lang=vi&extra=keep";
test("UX01–02 public scan survives reload, share and history", async ({
	page,
	browser,
}) => {
	test.setTimeout(240000);
	const loaded = expect.configure({ timeout: 30000 });
	await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
	await page.goto(place + "#map");
	const card = page.locator(".hue-detail");
	await loaded(card).toContainText("Vạc đồng");
	await loaded(card).toContainText("16.4690844");
	await loaded(card).toContainText("107.5779533");
	const scan = (km: number) =>
		card.getByRole("button", { name: "Quét " + km + " km", exact: true });
	await expect(scan(1)).toHaveAttribute("aria-pressed", "false");
	for (const km of [1, 2, 5]) {
		await scan(km).press("Enter");
		await expect(page).toHaveURL(
			(url) =>
				url.searchParams.get("scanKm") === String(km) &&
				url.searchParams.get("extra") === "keep" &&
				url.hash === "#map",
		);
		await expect(card).toContainText("19753");
		const result = card.locator(".hue-detail-glance");
		await expect(result).toContainText(/\d+ POI/);
		const label = (await result.textContent()) ?? "";
		await page.reload();
		await loaded(scan(km)).toHaveAttribute("aria-pressed", "true");
		await card.getByRole("button", { name: "Chia sẻ", exact: true }).click();
		const url = await page.evaluate(() => navigator.clipboard.readText());
		expect(new URL(url).searchParams.get("extra")).toBe("keep");
		expect(new URL(url).searchParams.get("lang")).toBe("vi");
		expect(new URL(url).hash).toBe("#map");
		expect(url).not.toMatch(/survey=|lon=|lat=|%252F/);
		const fresh = await browser.newPage();
		try {
			await fresh.goto(url);
			await loaded(fresh.locator(".hue-detail-glance")).toHaveText(label);
			await expect(
				fresh.getByRole("button", { name: "Quét " + km + " km", exact: true }),
			).toHaveAttribute("aria-pressed", "true");
		} finally {
			await fresh.close();
		}
	}
	await page.goBack();
	await loaded(scan(2)).toHaveAttribute("aria-pressed", "true");
	await page.goForward();
	await loaded(scan(5)).toHaveAttribute("aria-pressed", "true");
	await card.locator(".hue-clear").click();
	await expect(page).toHaveURL(
		(url) =>
			!url.searchParams.has("sel") &&
			!url.searchParams.has("scanKm") &&
			url.searchParams.has("extra"),
	);
});
test("UX02 invalid radius and late POIs cannot override a coordinate jump", async ({
	page,
}) => {
	test.setTimeout(120000);
	await page.goto(place + "&scanKm=1&scanKm=5");
	await expect(page.locator(".hue-detail")).toContainText("Vạc đồng", {
		timeout: 30000,
	});
	await expect(page.locator(".hue-place-scan [aria-pressed=true]")).toHaveCount(
		0,
	);
	await expect(page).not.toHaveURL(/scanKm=/);
	let release!: () => void;
	const blocked = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route("**/hue/pois.geojson*", async (route) => {
		await blocked;
		await route.continue();
	});
	await page.goto(place + "&scanKm=2", { waitUntil: "domcontentloaded" });
	try {
		await expect(page.locator(".hue-readout output")).toContainText(/\d/, {
			timeout: 30000,
		});
		await page.locator("#hue-search").fill("16.46419, 107.57525");
		await expect(page.locator(".hue-jump-ward")).toContainText("Phú Xuân");
		await expect(page).not.toHaveURL(/sel=|scanKm=|16\.46419/);
	} finally {
		release();
	}
	await expect(page.locator(".hue-jump-place")).toHaveCount(10, {
		timeout: 30000,
	});
	await expect(page.locator(".hue-detail")).not.toContainText("Vạc đồng");
	await expect(page).not.toHaveURL(/sel=|scanKm=|16\.46419/);
});
test("UX04 compare has one next action", async ({ page }) => {
	await page.goto(base + "/hue/compare");
	const next = page.locator("[data-compare-primary]");
	await expect(next).toHaveCount(1);
	await expect(next).toContainText("điểm A");
	await page.getByRole("button", { name: "Nạp A/B mẫu" }).click();
	await expect(next).toHaveCount(1);
	await expect(next).toContainText("Tải lớp đường");
	await next.click();
	await expect(next).toContainText(/Khảo sát|Thực địa/, { timeout: 30000 });
});
