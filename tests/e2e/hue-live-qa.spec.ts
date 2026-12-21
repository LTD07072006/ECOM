import { expect, test } from "@playwright/test";

const url = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

test.use({ viewport: { width: 1366, height: 768 }, serviceWorkers: "block" });

test.beforeEach(async ({ context }) => {
	await context.addCookies([{ name: "ecom_locale", value: "vi", url }]);
	await context.route("**/*", (route) => {
		const request = new URL(route.request().url());
		return request.origin === new URL(url).origin &&
			!/^\/api\/(site-visit\/wemap|hue\/(vietmap|route|study-ai))/.test(
				request.pathname,
			)
			? route.continue()
			: route.abort();
	});
});

test("Escape dismisses the Heritage source menu without clearing the sight", async ({
	page,
}) => {
	await page.goto(`${url}/hue/heritage?sight=ngo-mon`);
	const trigger = page.locator('main [aria-haspopup="menu"]').first();
	const sight = page.getByRole("dialog");
	await expect(sight).toBeVisible();
	await trigger.click();
	const option = page.getByRole("menuitemradio", { name: /WeMap/ });
	await expect(option).toBeVisible();
	expect(
		await option.evaluate((button) => {
			const box = button.getBoundingClientRect();
			return button.contains(
				document.elementFromPoint(
					box.x + box.width / 2,
					box.y + box.height / 2,
				),
			);
		}),
	).toBe(true);
	await page.keyboard.press("Escape");
	await expect(option).toBeHidden();
	await expect(trigger).toBeFocused();
	await expect(sight).toBeVisible();
	await expect(page).toHaveURL(/sight=ngo-mon/);
	await trigger.press("Enter");
	await page.getByRole("menuitemradio").first().press("Enter");
	await expect(trigger).toBeFocused();
	await expect(sight).toBeVisible();
});

test("Heritage tools open in place, including counts deep links and the AI event", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.goto(`${url}/hue/heritage?sight=ngo-mon#heritage-counts`);
	const tools = page.locator('[aria-controls="heritage-tools"]');
	const drawer = page.locator("#heritage-tools");
	await expect(drawer).toBeVisible();
	await expect(drawer.locator("#heritage-counts table")).toContainText(
		"Lưu trú",
	);
	await expect(drawer).toBeInViewport({ ratio: 1 });
	const tabs = drawer.locator("nav a");
	await expect(tabs).toHaveCount(5);
	for (const tab of await tabs.all()) {
		await tab.click();
		const hash = await tab.getAttribute("href");
		if (!hash) throw new Error("Missing section anchor");
		await expect(drawer.locator(hash)).toBeVisible();
		await expect(drawer).toBeInViewport({ ratio: 1 });
		expect(await drawer.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
	}
	await page.keyboard.press("Escape");
	await expect(drawer).toBeHidden();
	await expect(tools).toBeFocused();
	await expect(page.getByRole("dialog")).toBeVisible();
	await expect(page).toHaveURL(/heritage\?sight=ngo-mon$/);
	await page.evaluate(() =>
		window.dispatchEvent(new CustomEvent("hue:open-ai")),
	);
	await expect(drawer.locator("#study-ai-question")).toBeVisible();
	await page.locator('main [aria-haspopup="menu"]').first().click();
	await expect(drawer).toBeHidden();
	await tools.click();
	await expect(page.getByRole("menuitemradio")).toHaveCount(0);
	await expect(drawer).toBeVisible();
});

test("Desktop tab navigation keeps each heading below the sticky header", async ({
	page,
}) => {
	await page.goto(`${url}/hue/heritage`);
	await expect(page.locator('[data-map-status="ready"]')).toBeVisible({
		timeout: 20000,
	});
	for (const suffix of [
		"",
		"/customers",
		"/compare",
		"/fieldwork",
		"/atlas",
		"/heritage",
	]) {
		if (suffix === "/compare")
			await page.evaluate(() => window.scrollTo(0, 600));
		const path = `/hue${suffix}`;
		await page.locator(`.site-nav--bar a[href="${path}"]`).click();
		await expect(page).toHaveURL(new URL(path, url).href);
		await expect(page.locator("main h1")).toHaveCount(1);
		await expect
			.poll(() =>
				page.evaluate(() => {
					const heading = document.querySelector("main h1");
					const header = document.querySelector("header.site-header");
					return [
						scrollY,
						!!heading &&
							!!header &&
							heading.getBoundingClientRect().top >=
								header.getBoundingClientRect().bottom,
					];
				}),
			)
			.toEqual([0, true]);
		if (suffix === "/customers") {
			await page.locator(".skip-link").focus();
			await page.keyboard.press("Enter");
			await expect(page.locator("#main-content")).toBeFocused();
			await expect(page).toHaveURL(/#main-content$/);
			expect(await page.evaluate(() => scrollY)).toBe(0);
		}
	}
});

test("Compare shares all three sites without storage or a saved visit", async ({
	page,
	context,
}) => {
	await page.goto(`${url}/hue/compare`);
	await page.getByRole("button", { name: "Nạp A/B mẫu" }).click();
	await page.getByRole("button", { name: "Bấm bản đồ để thêm điểm" }).click();
	await page
		.locator(".ol-compare-canvas")
		.first()
		.click({ position: { x: 130, y: 160 } });
	await expect(page.locator(".study-compare-sites > li")).toHaveCount(3);
	const link = page.locator('.study-compare-verdict a[href*="fieldwork"]');
	await expect(link).toHaveAttribute("href", /survey=[^&]+%3B[^&]+%3B[^&]+/);
	const href = await link.getAttribute("href");
	if (!href) throw new Error("Missing survey link");
	await expect(
		page.locator('.study-heading a[href*="fieldwork"]'),
	).toHaveAttribute("href", href);
	const destination = new URL(href, url);
	const points = destination.searchParams.get("survey")?.split(";");
	expect(new Set(points).size).toBe(3);
	await page.evaluate(() => localStorage.clear());
	await page.close();
	const fresh = await context.newPage();
	await fresh.goto(destination.href);
	const items = fresh.locator(
		'[data-import-source="url"] .fieldwork-recovery-list li',
	);
	await expect(items.locator("strong")).toHaveText(["[A]", "[B]", "[C]"]);
	for (const [index, pair] of (points ?? []).entries()) {
		const [lon, lat] = pair.split(",");
		await expect(items.nth(index).locator("code")).toContainText(lat);
		await expect(items.nth(index).locator("code")).toContainText(lon);
	}
	expect(
		await fresh.evaluate(() => localStorage.getItem("hue-fieldwork-plan-v1")),
	).toBeNull();
});
