import { expect, test } from "@playwright/test";
const url = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
test.use({ viewport: { width: 1366, height: 768 }, serviceWorkers: "block" });
test("A dataset refresh cannot transfer road intent or scores to a new version", async ({
	page,
}) => {
	const key = "hue.study.roads.v1";
	const requests: string[] = [];
	page.on("request", (req) => {
		const u = new URL(req.url());
		if (u.pathname === "/hue/roads.geojson")
			requests.push(u.searchParams.get("v") ?? "");
	});
	await page.goto(url + "/hue/compare?lang=vi");
	await page.getByRole("button", { name: "Nạp A/B mẫu" }).click();
	await page
		.locator(".study-compare-verdict")
		.getByRole("button", { name: /Tải lớp đường/ })
		.click();
	const verdict = page.locator(".study-compare-verdict");
	await expect(verdict).toContainText(/70,1.*59,9/, { timeout: 20000 });
	const version = requests[0];
	expect(version).toBeTruthy();
	const next = "e".repeat(version.length);
	await page.route("**/hue/compare**", async (route) => {
		if (!route.request().headers().rsc) return route.continue();
		const response = await route.fetch();
		const body = (await response.text()).replaceAll(version, next);
		await route.fulfill({ response, body });
	});
	const reload = page.waitForRequest((req) =>
		req.url().includes("/hue/wards.geojson?v=" + next),
	);
	await page.locator("header .locale-switcher select").selectOption("en");
	await reload;
	await expect(
		verdict.getByRole("button", { name: "Load road layer" }),
	).toBeVisible();
	expect(await page.evaluate((k) => sessionStorage.getItem(k), key)).toBe(
		version,
	);
	expect(requests).toEqual([version]);
});

test("Automatic roads survive the sample fieldwork round trip", async ({
	page,
}) => {
	test.setTimeout(90000);
	await page.route("**/*", (r) =>
		new URL(r.request().url()).origin === new URL(url).origin
			? r.continue()
			: r.abort(),
	);
	const roads = page.waitForResponse(
		(r) => new URL(r.url()).pathname === "/hue/roads.geojson",
	);
	await page.goto(url + "/hue?lang=vi");
	await (await roads).finished();
	await page.locator('header a[href="/hue/compare"]:visible').first().click();
	await page.getByRole("button", { name: "Nạp A/B mẫu", exact: true }).click();
	const scores = page
		.getByRole("row")
		.filter({ hasText: "Chỉ số sàng lọc" })
		.first();
	await expect(scores).toContainText(/70,1.*59,9/, { timeout: 20000 });
	const verdict = page.locator(".study-compare-verdict");
	await expect(verdict).toContainText(/A: 70,1.*B: 59,9/);
	const save = verdict.getByRole("link", { name: "Lưu kết quả" });
	const primary = verdict.locator("[data-compare-primary]");
	const background = (selector: string) =>
		page
			.locator(selector)
			.evaluate((el) => getComputedStyle(el).backgroundColor);
	await expect(primary).toHaveCount(1);
	expect(await background('.study-heading a[href*="fieldwork"]')).not.toBe(
		await background("[data-compare-primary]"),
	);
	expect(
		await background(
			'.study-compare-pane:first-child .study-compare-engine-toggle button[aria-pressed="true"]',
		),
	).not.toBe(await background("[data-compare-primary]"));
	for (const [width, height] of [
		[1366, 768],
		[1440, 900],
	]) {
		await page.setViewportSize({ width, height });
		await expect(
			verdict.locator("strong").filter({ hasText: "70,1" }),
		).toBeInViewport({ ratio: 1 });
		await expect(save).toBeInViewport({ ratio: 1 });
	}
	await save.press("Enter");
	const target = page.locator("#rf-save-snapshot");
	await expect(target).toBeFocused();
	await expect
		.poll(() =>
			target.evaluate((el) => {
				const rect = el.getBoundingClientRect();
				return (
					rect.top >=
						(document.querySelector(".site-header")?.getBoundingClientRect()
							.bottom ?? 0) &&
					rect.bottom <= innerHeight &&
					document.elementFromPoint(
						rect.x + rect.width / 2,
						rect.y + rect.height / 2,
					) === el
				);
			}),
		)
		.toBe(true);
	await verdict.locator('a[data-compare-primary][href*="fieldwork"]').click();
	for (const [width, height] of [
		[1366, 768],
		[1440, 900],
	]) {
		await page.setViewportSize({ width, height });
		await page
			.locator("#hue-fieldwork-survey")
			.getByRole("button", { name: /^Đếm lưu lượng/ })
			.click();
		const drawer = page.getByRole("dialog", { name: "Thu thập sơ cấp" });
		await expect(
			drawer.getByRole("button", { name: "Lưu lượt đếm" }),
		).toBeInViewport({ ratio: 1 });
		await expect(
			drawer.getByRole("checkbox", { name: "Đồng ý lưu trên thiết bị này" }),
		).not.toBeChecked();
		if (width === 1440) {
			await drawer
				.getByRole("checkbox", { name: "Đồng ý lưu trên thiết bị này" })
				.check();
			for (const [label, value] of Object.entries({
				"Ngày đếm": "2026-12-22",
				"Khung giờ": "08:00-08:15",
				"Thời lượng": "15",
				"Số người qua": "90",
				"Hướng đếm": "Đông",
				"Mốc đứng": "Cổng A",
				"Thời tiết": "Nắng",
			}))
				await drawer.getByLabel(label).fill(value);
			await drawer.getByRole("button", { name: "Lưu lượt đếm" }).click();
			await expect(drawer.locator(".rf-survey-item")).toContainText(
				"360 người qua/giờ",
			);
		}
		await page.keyboard.press("Escape");
	}
	await page.locator(".rf-fieldwork-return-link").click();
	await expect(page.locator(".research-flow-consent input")).toBeChecked();
	await expect(scores).toContainText(/70,1.*59,9/, { timeout: 20000 });
});
