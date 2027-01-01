import { expect, type Locator, test } from "@playwright/test";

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
	const source = page.locator('main [aria-haspopup="menu"]').first();
	await source.press("Enter");
	await expect(drawer).toBeHidden();
	await expect(source).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(page.getByRole("menuitemradio").first()).toBeFocused();
	await expect(page).toHaveURL(/heritage\?sight=ngo-mon$/);
	await tools.click();
	await expect(drawer).toBeVisible();
	await source.click();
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

test("Compare keeps both sets of map tools reachable without horizontal scrolling", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.goto(`${url}/hue/compare`);
	await page.getByRole("button", { name: "Nạp A/B mẫu" }).click();
	const bars = page.locator(".ol-compare-toolbar");
	await expect(bars).toHaveCount(2);
	const scales = page.locator(".ol-compare-map-info .ol-scale-line");
	await expect(scales).toHaveCount(2);
	for (const scale of await scales.all()) {
		await expect(scale).toBeVisible();
		expect(
			await scale.evaluate((el) => {
				const info = el
					.closest(".ol-compare-map-info")
					?.getBoundingClientRect();
				const box = el.getBoundingClientRect();
				return info && box.top >= info.top && box.bottom <= info.bottom;
			}),
		).toBe(true);
	}
	for (const bar of await bars.all()) {
		await bar.evaluate((el) => el.scrollIntoView({ block: "center" }));
		await expect
			.poll(() => bar.evaluate((el) => el.scrollWidth - el.clientWidth))
			.toBe(0);
		const buttons = bar.getByRole("button");
		await expect(buttons).toHaveCount(7);
		await expect
			.poll(() =>
				buttons.evaluateAll((items) =>
					items
						.filter((button) => {
							const box = button.getBoundingClientRect();
							return !button.contains(
								document.elementFromPoint(
									box.x + box.width / 2,
									box.y + box.height / 2,
								),
							);
						})
						.map((button) => button.outerHTML),
				),
			)
			.toEqual([]);
		const more = bar.getByRole("button", { name: "Thêm", exact: true });
		await more.press("Enter");
		await expect(buttons).toHaveCount(13);
		const extra = bar.locator(".ol-compare-more").getByRole("button");
		await expect(extra).toHaveCount(6);
		await expect(bar.getByRole("button", { name: "Xóa đo" })).toBeDisabled();
		for (const tool of await extra.all()) {
			await expect(tool).toBeInViewport({ ratio: 1 });
			expect(
				await tool.evaluate((el) => {
					const b = el.getBoundingClientRect();
					return el.contains(
						document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
					);
				}),
			).toBe(true);
		}
		const crosshair = bar.getByRole("button", { name: "Dấu tâm" });
		const before = await crosshair.getAttribute("aria-pressed");
		await crosshair.click();
		await expect(crosshair).toHaveAttribute(
			"aria-pressed",
			String(before !== "true"),
		);
		await page.keyboard.press("Escape");
		await expect(crosshair).toBeHidden();
	}
});

test("Customers distinguishes local distances from Compare street-network walking", async ({
	page,
	request,
}) => {
	const status = await request.get(`${url}/api/hue/isochrone?check=1`);
	expect(status.ok()).toBe(true);
	test.skip(
		(await status.json()).configured,
		"Local-only policy requires no Valhalla endpoint",
	);
	const calls: string[] = [];
	page.on("request", (req) => {
		if (req.url().includes("/api/hue/isochrone?lon=")) calls.push(req.url());
	});
	await page.goto(`${url}/hue/customers`);
	await page.getByRole("button", { name: /Tải hai tâm/ }).click();
	await page.locator(".hue-customers-advanced summary").first().click();
	const panel = page.locator(".hue-isochrone-panel");
	await panel.getByRole("button", { name: "Đi bộ" }).click();
	await expect(
		panel.locator("[data-isochrone-provider=fallback]"),
	).toContainText("Ước tính cục bộ");
	await expect(panel.locator("tbody th")).toHaveText([
		"300 m",
		"600 m",
		"900 m",
	]);
	await expect(panel).toContainText("không phải thời gian đi bộ");
	await page.goto(`${url}/hue/compare`);
	await expect(page.locator(".study-compare-walking-note")).toContainText(
		"Khách hàng",
	);
	await expect(
		page.getByRole("button", { name: /Đi bộ 5\/10\/15/ }),
	).toHaveCount(0);
	await expect(
		page.locator(".study-compare-walking-note summary"),
	).toContainText("Valhalla");
	expect(calls).toEqual([]);
});

test("Fieldwork keeps OSM on DNS failure until the user switches providers", async ({
	page,
}) => {
	let osm = 0;
	const automatic: string[] = [];
	page.on("request", (req) => {
		if (/arcgisonline|wemap/i.test(req.url())) automatic.push(req.url());
	});
	await page.route("**/tile.openstreetmap.org/**", (route) => {
		osm++;
		return route.abort("namenotresolved");
	});
	await page.goto(`${url}/hue/fieldwork`);
	const map = page.locator(".fieldwork-leaflet-frame");
	const osmButton = map.getByRole("button", { name: "OSM", exact: true });
	await expect(osmButton).toHaveAttribute("aria-pressed", "true");
	const retry = map.getByRole("button", { name: "Thử lại", exact: true });
	await expect(retry).toBeVisible();
	await expect(osmButton).toHaveAttribute("aria-pressed", "true");
	const initial = osm;
	expect(initial).toBeGreaterThan(0);
	await retry.click();
	await expect.poll(() => osm).toBeGreaterThan(initial);
	await expect(retry).toBeVisible();
	expect(automatic).toEqual([]);
	const toolbar = map.locator(".fieldwork-leaflet-toolbar");
	await toolbar.getByRole("button", { name: "Vệ tinh", exact: true }).click();
	await expect(retry).toBeVisible();
	await expect(map).toHaveAttribute("data-map-basemap", "satellite");
	const esri = automatic.length;
	expect(esri).toBeGreaterThan(0);
	await retry.click();
	await expect.poll(() => automatic.length).toBeGreaterThan(esri);
	await expect(map).toHaveAttribute("data-map-basemap", "satellite");
	expect(automatic.every((request) => request.includes("arcgisonline"))).toBe(
		true,
	);
	await toolbar.getByRole("button", { name: "Nền cục bộ" }).click();
	await expect(map).toHaveAttribute("data-map-basemap", "local");
	await page.context().setOffline(true);
	await page.evaluate(() => window.dispatchEvent(new Event("offline")));
	await expect(map).toHaveAttribute("data-basemap-status", "ready");
	await expect(retry).toBeHidden();
});

test("Fieldwork offers local distances for all three stops before consent", async ({
	page,
}) => {
	const sent: string[] = [];
	page.on("request", (req) => {
		if (req.url().includes("/api/hue/route")) sent.push(req.url());
	});
	await page.goto(`${url}/hue/compare`);
	await page.getByRole("button", { name: "Nạp A/B mẫu" }).click();
	await page.getByRole("button", { name: "Bấm bản đồ để thêm điểm" }).click();
	await page
		.locator(".ol-compare-canvas")
		.first()
		.click({ position: { x: 130, y: 160 } });
	await expect(page.locator(".study-compare-sites > li")).toHaveCount(3);
	await page.locator('.study-compare-verdict a[href*="fieldwork"]').click();
	await page
		.locator("[data-import-source]")
		.getByRole("button", { name: /Tạo phiếu từ 3 điểm/ })
		.click();
	const sheet = page.locator("#hue-fieldwork-summary .fieldwork-summary");
	await expect(sheet).toContainText("Phường Thuận Hóa");
	await expect(sheet).not.toContainText(/phường (phường|xã)/i);
	const actions = page.locator(
		"#hue-fieldwork-plan .fieldwork-plan button[aria-pressed]",
	);
	await expect(actions).toHaveText([
		"Đường thẳng",
		"Đường thẳng",
		"Đường thẳng",
	]);
	for (const action of await actions.all()) {
		await action.click();
		await expect(action).toHaveAttribute("aria-pressed", "true");
		await expect(
			page.locator("#hue-fieldwork-route .fieldwork-route"),
		).toContainText("Đường thẳng, chưa có tuyến thực tế");
	}
	const consent = page.locator("#hue-fieldwork-route .fieldwork-consent input");
	if (await consent.isVisible()) {
		await consent.check();
		await expect(actions).toHaveText(["Tuyến", "Tuyến", "Đường thẳng"]);
		await actions.last().click();
		await consent.uncheck();
	}
	expect(sent).toEqual([]);
});

test("Study AI returns focus to whichever control opened it", async ({
	page,
}) => {
	await page.goto(`${url}/hue/customers`);
	await expect(page.locator(".hue-customers-intro")).toBeVisible();
	for (const selector of [
		".site-ai-trigger",
		".study-heading button",
		".study-ai-toggle",
	]) {
		const trigger = page.locator(selector);
		await trigger.click();
		await expect(page.locator("#study-ai-body")).toBeVisible();
		if (selector !== ".study-ai-toggle")
			await expect(page.locator("#study-ai-question")).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(page.locator("#study-ai-body")).toBeHidden();
		await expect(trigger).toBeFocused();
	}
});

// Chromium reports the input's appearance even when the native × is hidden.
async function expectNoNativeClear(input: Locator) {
	const value = await input.inputValue();
	expect(value.length).toBeGreaterThan(0);
	const box = await input.boundingBox();
	if (!box) throw new Error("Search field missing");
	const padding = await input.evaluate((el) =>
		parseFloat(getComputedStyle(el).paddingRight),
	);
	await input.click({
		position: { x: box.width - padding - 8, y: box.height / 2 },
	});
	await expect(input).toHaveValue(value);
}

test("Heritage fits five category buttons and has a single search clear action", async ({
	page,
}) => {
	await page.goto(`${url}/hue/heritage`);
	const chips = page.locator(
		"main nav:has([aria-controls=heritage-discover-menu])",
	);
	await expect(chips.getByRole("button")).toHaveCount(5);
	await page.evaluate(() => document.fonts.ready);
	expect(await chips.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
	const input = page.locator("main [role=search] input");
	await input.fill("Ngọ");
	const clear = page.locator("main [role=search] button");
	await expect(clear).toHaveCount(1);
	await expectNoNativeClear(input);
	await clear.click();
	await expect(input).toHaveValue("");
	await expect(input).toBeFocused();
});

test("Hotel search shows an icon through image failure and keeps DMS horizontal", async ({
	page,
}) => {
	let release!: () => void;
	const pending = new Promise<void>((done) => {
		release = done;
	});
	await page.route(/\.webp(\?|$)/, async (route) => {
		await pending;
		await route.abort();
	});
	await page.goto(`${url}/hue`, { waitUntil: "domcontentloaded" });
	const input = page.locator("#hue-search");
	await input.fill("Saigon Morin");
	const option = page
		.getByRole("option", { name: /Hotel Saigon Morin/ })
		.first();
	const icon = option.locator('.hue-search-icon svg[data-icon="bed-double"]');
	try {
		await expect(option.locator("img")).toHaveCount(1);
		await expect(icon).toBeVisible();
	} finally {
		release();
	}
	await expect(option.locator("img")).toHaveCount(0);
	await expect(icon).toBeVisible();
	await expectNoNativeClear(input);
	await page.locator(".hue-search-clear").click();
	await expect(input).toHaveValue("");
	await input.fill("Mọt");
	await expect(
		page
			.locator(".hue-search-results [role=option]")
			.first()
			.locator('.hue-search-icon svg[data-icon="coffee"]'),
	).toBeVisible();
	await input.fill("Saigon Morin");
	await option.click();
	await page.locator(".hue-detail .hue-coord-formats summary").click();
	const labels = page.locator(".hue-coord-row dt");
	await expect(labels.nth(1)).toBeVisible();
	for (const label of await labels.all()) {
		expect(
			await label.evaluate(
				(el) =>
					el.clientWidth >= el.scrollWidth &&
					el.getBoundingClientRect().height <=
						Math.ceil(parseFloat(getComputedStyle(el).lineHeight)),
			),
		).toBe(true);
	}
});

test("Compare names all pins and prints valid Hue coordinates before roads load", async ({
	page,
}) => {
	await page.goto(`${url}/hue/compare`);
	await page.getByRole("button", { name: "Nạp A/B mẫu" }).click();
	await page.getByRole("button", { name: "Bấm bản đồ để thêm điểm" }).click();
	await page
		.locator(".ol-compare-canvas")
		.first()
		.click({ position: { x: 130, y: 160 } });
	const names = page.locator(".study-compare-site-head strong");
	await expect(names).toHaveCount(3);
	await expect(names.nth(0)).toContainText("Cà phê Chân Cầu");
	await expect(names.nth(1)).toContainText("Mọt");
	await expect(names.nth(2)).toHaveText(/^C · [^—\s]/);
	const axis = page.locator(".matrix-y");
	await expect(axis).toBeVisible();
	expect(
		await axis.evaluate(
			(el) =>
				el.clientWidth > el.clientHeight && el.clientWidth >= el.scrollWidth,
		),
	).toBe(true);
	await page.getByRole("tab", { name: /Báo cáo/ }).click();
	const scope = page
		.locator(".study-compare-report-list dt")
		.filter({ hasText: "Phạm vi đã dùng" })
		.locator("+ dd");
	for (const media of ["screen", "print"] as const) {
		if (media === "print")
			await page.setViewportSize({ width: 794, height: 1123 });
		await page.emulateMedia({ media });
		if (media === "print") {
			await expect(page.locator(".skip-link")).toBeHidden();
			await expect(page.locator(".hue-mobile-nav")).toBeHidden();
		}
		await expect(scope).toBeVisible();
		await expect(scope).toContainText("A · Cà phê Chân Cầu");
		await expect(scope).toContainText("B · Mọt");
		await expect(scope).toContainText(/C · [^—\s]/);
		expect(
			(await scope.innerText()).match(/16\.\d+° N · 107\.\d+° E/g),
		).toHaveLength(3);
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
