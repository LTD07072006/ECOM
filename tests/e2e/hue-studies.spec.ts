import { expect, test } from "@playwright/test";

const url = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
test("Huế atlas to map retains the ward and reuses all four healthy layers", async ({
	page,
}) => {
	const files: string[] = [];
	page.on("request", (request) => {
		const { pathname: path, origin } = new URL(request.url());
		if (/^\/hue\/local\/(water|buildings)\.geojson$/.test(path)) {
			expect(origin).toBe(new URL(url).origin);
			return;
		}
		if (path.endsWith(".geojson")) files.push(path);
	});
	await page.goto(`${url}/hue/atlas?sel=wards:19815`);
	await page.locator('.study-actions a[href^="/hue?"]').click();
	await expect(page.locator(".hue-detail")).toContainText("An Cựu", {
		timeout: 30000,
	});
	await expect(
		page.locator("[aria-labelledby=hue-layers-heading]"),
	).toContainText("30.444 / 30.444", { timeout: 30000 });
	expect(files.sort()).toEqual(
		["city", "companies", "pois", "roads", "wards"].map(
			(key) => `/hue/${key}.geojson`,
		),
	);
});

const pages = ["atlas", "customers", "compare", "fieldwork", "heritage"];
for (const [width, height, locale] of [
	[1366, 768, "vi"],
	[390, 844, "en"],
] as const) {
	test(`Huế studies: ${locale} ${width}×${height} maps, scope, privacy and legacy navigation`, async ({
		page,
		context,
	}) => {
		test.setTimeout(180000);
		await context.addCookies([{ name: "ecom_locale", value: locale, url }]);
		await page.setViewportSize({ width, height });
		const errors: string[] = [],
			requests: string[] = [];
		page.on("pageerror", (e) => errors.push(e.message));
		await page.route(/\/api\/(?:ai\/|hue\/(?:route|ai))/, (route) => {
			requests.push(route.request().url());
			return route.abort();
		});
		let studyRequests = 0;
		await page.route("**/api/hue/study-ai", (route) => {
			studyRequests++;
			if (
				route.request().postDataJSON()?.consent !== false ||
				studyRequests > 1
			)
				return route.abort();
			return route.continue();
		});
		await page.route("**/api/site-visit/wemap/**", (route) => route.abort());
		for (const name of pages) {
			const response = await page.goto(
				`${url}/hue/${name}${name === "atlas" ? "?sel=wards:19789&radius=5" : ""}`,
			);
			expect(response?.status()).toBe(200);
			await expect(page.locator("main h1")).toHaveCount(1);
			await expect(page.locator(".chat-launcher")).toHaveCount(0);
			await expect(page.locator("#study-ai")).toBeVisible();
			const canvasSelector =
				name === "compare"
					? '.study-map[data-map-engine="openlayers"] canvas'
					: name === "fieldwork"
						? '.study-map[data-map-engine="leaflet"] canvas'
						: ".study-map canvas.maplibregl-canvas";
			await expect(page.locator(canvasSelector).first()).toBeVisible({
				timeout: 20000,
			});
			await expect
				.poll(() =>
					page.evaluate(
						() =>
							JSON.parse(sessionStorage.getItem("hue.study.v1") ?? "{}").wards,
					),
				)
				.toEqual(["19789"]);
			expect(
				await page.evaluate(
					() => document.documentElement.scrollWidth - innerWidth,
				),
				name,
			).toBeLessThanOrEqual(0);
			if (name === "heritage") {
				for (const id of [
					"lang-minh-mang",
					"cung-an-dinh",
					"dien-hon-chen",
					"lang-dong-khanh",
				]) {
					const photo = page.locator(
						`.heritage-picker img[src="/hue/sights/${id}.webp"]`,
					);
					await photo.scrollIntoViewIfNeeded();
					await expect(photo).toHaveAttribute("alt", /.+/);
					await photo.evaluate((img: HTMLImageElement) => img.decode());
				}
			}
			if (name === "customers") {
				const roads = page.waitForResponse((r) =>
					r.url().includes("/hue/roads.geojson"),
				);
				await page
					.getByRole("button", { name: /Tải lớp đường|Load the road layer/ })
					.click();
				expect((await roads).ok()).toBe(true);
				await page
					.getByRole("button", {
						name: /Tải hai tâm ví dụ công khai|Load the two public example centres/,
					})
					.click();
				const counts = page
					.locator(".hue-customers-table")
					.first()
					.locator("tbody tr");
				await expect(counts).toHaveCount(2);
				for (const [i, n] of [268, 266].entries())
					await expect(counts.nth(i).locator("td").nth(2)).toHaveText(
						String(n),
					);
				await page.getByRole("button", { name: "500 m", exact: true }).click();
				for (const [i, n] of [1, 41].entries())
					await expect(counts.nth(i).locator("td").nth(2)).toHaveText(
						String(n),
					);
				await expect(page.locator(".study-pin")).toHaveCount(2);
				await page.evaluate(() =>
					window.dispatchEvent(new CustomEvent("hue:open-ai")),
				);
				await expect(page.locator("#study-ai-body")).toBeVisible();
				await expect(page.locator("#study-ai-question")).toBeFocused();
				await page
					.locator("#study-ai-question")
					.fill("B có bao nhiêu quán cà phê trong 500 m?");
				const pending = page.waitForResponse((r) =>
					r.url().endsWith("/api/hue/study-ai"),
				);
				await page.locator(".study-ai-form button").click();
				const result = await pending;
				expect(result.status()).toBe(200);
				const payload = result.request().postDataJSON();
				expect(payload.consent).toBe(false);
				expect(payload.scope.centers).toEqual([
					"node/13764151602",
					"node/9852477504",
				]);
				expect((await result.json()).data.aiUsed).toBe(false);
				await expect(
					page.locator('.study-ai-live[aria-live="polite"] .study-ai-text'),
				).toContainText("41");
			}
			if (name === "atlas")
				expect(
					await page.evaluate(() =>
						performance
							.getEntriesByType("resource")
							.some((e) => e.name.includes("roads.geojson")),
					),
				).toBe(false);
		}
		expect(studyRequests).toBe(1);
		expect(errors).toEqual([]);
		expect(requests).toEqual([]);
		const menu = width < 1000 ? ".site-nav-disclosure" : ".site-nav--bar";
		if (width < 1000) await page.locator(`${menu} summary`).click();
		// Six Huế tabs stay reachable; the retired national screens are unlinked.
		for (const [href, vi, en] of [
			["/hue/atlas", "Địa bàn", "Areas"],
			["/hue", "Bản đồ Huế", "Huế map"],
			["/hue/customers", "Khách hàng", "Customers"],
			["/hue/compare", "Mặt bằng", "Sites"],
			["/hue/fieldwork", "Thực địa", "Fieldwork"],
			["/hue/heritage", "Bản sắc Huế", "Huế heritage"],
		] as const) {
			const link = page.locator(`header ${menu} a[href="${href}"]`);
			await expect(link).toHaveCount(1);
			await expect(link).toContainText(locale === "vi" ? vi : en);
		}
		for (const href of [
			"/customer-research",
			"/decision",
			"/site-visit",
			"/investor-guide",
		])
			await expect(page.locator(`header a[href="${href}"]`)).toHaveCount(0);
	});
}
