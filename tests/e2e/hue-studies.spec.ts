import { expect, type Page, test } from "@playwright/test";

const url = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

function sightSearch(page: Page) {
	// Inside main: the header's language select is a combobox too.
	const main = page.getByRole("main");
	return main.getByRole("combobox").or(main.getByRole("searchbox")).first();
}

async function chooseSightFromSearch(page: Page, query: string, name: RegExp) {
	const box = sightSearch(page);
	await expect(box).toBeVisible();
	await box.fill(query);
	const option = page.getByRole("option", { name }).filter({ visible: true });
	await expect(option.first()).toBeVisible();
	await option.first().click();
}

async function waitForHeritageMap(page: Page) {
	await expect(page.locator("canvas.maplibregl-canvas").first()).toBeVisible({
		timeout: 20000,
	});
	await expect(sightSearch(page)).toBeVisible();
}

async function mockHeritageWemap(page: Page) {
	await page.route("**/api/site-visit/wemap/**", (route) => {
		const path = new URL(route.request().url()).pathname;
		if (path.endsWith("/style.json"))
			return route.fulfill({
				json: {
					version: 8,
					sources: {},
					layers: [
						{
							id: "heritage-background",
							type: "background",
							paint: { "background-color": "#f6ecd6" },
						},
					],
				},
			});
		return route.fulfill({ status: 204 });
	});
}

async function chooseHeritageSource(page: Page, name: RegExp) {
	const trigger = page.locator('[aria-haspopup="menu"]').first();
	await expect(trigger).toBeVisible({ timeout: 20000 });
	await trigger.click();
	const option = page.getByRole("menuitemradio", { name });
	if (!(await option.isEnabled())) {
		await page.keyboard.press("Escape");
		return false;
	}
	await option.click();
	return true;
}

async function hitControlCentre(page: Page, name: string) {
	const button = page
		.getByRole("button", { name, exact: true })
		.filter({ visible: true })
		.first();
	await expect(button).toBeVisible();
	await expect(button).toBeInViewport();
	const box = await button.boundingBox();
	expect(box, name).toBeTruthy();
	if (!box) throw new Error(`missing control ${name}`);
	const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	await expect
		.poll(() =>
			page.evaluate(({ x, y }) => {
				const top = document.elementFromPoint(x, y);
				const target = top?.closest("button");
				return {
					text: target?.textContent?.trim() ?? null,
					inDialog: Boolean(top?.closest('[role="dialog"]')),
				};
			}, point),
		)
		.toEqual({ text: name, inDialog: false });
	return { button, box, point };
}

const SIX_CENTRAL_SIGHTS = [
	"Ngọ Môn",
	"Điện Thái Hòa",
	"Kỳ Đài",
	"Bảo tàng Cổ vật Cung đình Huế",
	"Cầu Trường Tiền",
	"Chợ Đông Ba",
] as const;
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

const pages = ["atlas", "customers", "compare", "fieldwork"];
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
				await page
					.getByRole("tab", { name: /^(Đối thủ|Competitors)$/ })
					.click();
				const counts = page.locator(
					"#hue-customers-counts .hue-customers-table tbody tr",
				);
				await expect(counts.first()).toBeVisible();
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
				expect(result.headers()["content-type"]).toContain(
					"application/x-ndjson",
				);
				const frames = (await result.text())
					.trim()
					.split("\n")
					.map((line) => JSON.parse(line));
				expect(frames[0].facts).toEqual(expect.any(String));
				expect(frames.at(-1).data).toMatchObject({
					aiUsed: false,
					reason: "no-consent",
				});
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

test("Huế heritage opens as a sight-only map framed on the six central sights", async ({
	page,
	context,
}) => {
	test.setTimeout(180000);
	await context.addCookies([{ name: "ecom_locale", value: "vi", url }]);
	await page.setViewportSize({ width: 1366, height: 768 });
	const errors: string[] = [];
	const requests: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("request", (request) => {
		const target = new URL(request.url());
		requests.push(`${target.pathname}${target.search}`);
	});
	await page.route("**/api/site-visit/wemap/**", (route) => route.abort());
	const response = await page.goto(`${url}/hue/heritage`);
	await expect(page.locator('[data-sight-label="ngo-mon"]')).toBeVisible({
		timeout: 20000,
	});
	expect(response?.status()).toBe(200);
	await waitForHeritageMap(page);
	await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
	await expect(
		page.getByRole("button", { name: /Khám phá/ }).first(),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: /Cố đô/ }).first(),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: /Về trung tâm/ }).first(),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: /Toàn Huế/ }).first(),
	).toBeVisible();
	await expect(page.locator('a[href="/credits"]').first()).toBeVisible();
	for (const name of [
		"Ngọ Môn",
		"Điện Thái Hòa",
		"Kỳ Đài",
		"Bảo tàng Cổ vật Cung đình Huế",
		"Cầu Trường Tiền",
		"Chợ Đông Ba",
	]) {
		const marker = page
			.getByRole("button", { name: new RegExp(name) })
			.filter({ visible: true })
			.first();
		await expect(marker, name).toBeVisible();
		await expect(marker, name).toBeInViewport();
	}
	await expect(page.locator("#study-ai")).toHaveCount(0);
	await expect(page.getByRole("button", { name: /Hỏi AI|Ask AI/ })).toHaveCount(
		0,
	);
	await expect(page.getByText("Bán kính vòng tham chiếu")).toHaveCount(0);
	await expect(page.getByText("Chọn cụm di tích để kiểm chứng")).toHaveCount(0);
	await expect(page.getByText("Lịch 12 tháng có nguồn")).toHaveCount(0);
	await expect(page.getByText("Kiểm tra thủ tục và đầu mối")).toHaveCount(0);
	await expect(page.getByText("Làng nghề có bằng chứng")).toHaveCount(0);
	await expect(page.getByText("Đếm trong vòng tham chiếu")).toHaveCount(0);
	await expect(
		page.getByRole("link", { name: /Mở trong Bản đồ Huế/ }),
	).toHaveCount(0);
	expect(
		await page.evaluate(() => sessionStorage.getItem("hue.study.v1")),
	).toBeNull();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollHeight - innerHeight,
	);
	expect(overflow).toBeLessThanOrEqual(2);
	expect(
		requests.filter((path) => /^\/api\/(?:ai\/|hue\/study-ai)/.test(path)),
	).toEqual([]);
	expect(
		requests.some((path) => path.startsWith("/hue/companies.geojson")),
	).toBe(false);
	expect(errors).toEqual([]);
});

test("Huế heritage ignores legacy survey params, writes no StudyScope and offers no radius controls", async ({
	page,
	context,
}) => {
	test.setTimeout(180000);
	await context.addCookies([{ name: "ecom_locale", value: "vi", url }]);
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.route("**/api/site-visit/wemap/**", (route) => route.abort());
	const response = await page.goto(
		`${url}/hue/heritage?radius=0.5&industry=cafe&sel=pois:way%2F161714451`,
	);
	expect(response?.status()).toBe(200);
	await waitForHeritageMap(page);
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await expect(page.getByText("Bán kính vòng tham chiếu")).toHaveCount(0);
	await expect(page.getByRole("radio", { name: /km/i })).toHaveCount(0);
	await expect(page.getByText("250 m", { exact: true })).toHaveCount(0);
	await expect(page.getByText("500 m", { exact: true })).toHaveCount(0);
	await expect(page.getByText(/Đang phân tích|Quét quanh|Đặt tâm/)).toHaveCount(
		0,
	);
	expect(
		await page.evaluate(() => sessionStorage.getItem("hue.study.v1")),
	).toBeNull();
	for (const name of ["Ngọ Môn", "Chợ Đông Ba"]) {
		await expect(
			page
				.getByRole("button", { name: new RegExp(name) })
				.filter({ visible: true })
				.first(),
		).toBeInViewport();
	}
});

test("Huế heritage search opens a sight, writes ?sight, links only a validated POI and closes on Escape or close", async ({
	page,
	context,
}) => {
	test.setTimeout(180000);
	await context.addCookies([{ name: "ecom_locale", value: "vi", url }]);
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.route("**/api/site-visit/wemap/**", (route) => route.abort());
	await page.goto(`${url}/hue/heritage`);
	await waitForHeritageMap(page);
	await chooseSightFromSearch(page, "ngo mon", /Ngọ Môn/);
	await expect(page).toHaveURL(/[?&]sight=ngo-mon(?:&|$)/);
	const dialog = page.getByRole("dialog");
	await expect(dialog).toBeVisible();
	await expect(dialog).toContainText("Ngọ Môn");
	await expect(dialog.getByText(/vĩ độ/i)).toBeVisible();
	await expect(dialog.getByText(/kinh độ/i)).toBeVisible();
	await expect(dialog).toContainText("16.4676837");
	await expect(dialog).toContainText("107.5790797");
	await expect(
		dialog.getByRole("link", { name: /Mở trên Bản đồ Huế/ }),
	).toHaveAttribute("href", /^\/hue\?sel=pois(?:%3A|:)way(?:%2F|\/)172657562$/);
	await page.keyboard.press("Escape");
	await expect(dialog).toHaveCount(0);
	await expect(page).not.toHaveURL(/[?&]sight=/);
	await expect(sightSearch(page)).toBeFocused();
	await chooseSightFromSearch(page, "Ngọ Môn", /Ngọ Môn/);
	await dialog.getByRole("button", { name: /Đóng/ }).click();
	await expect(sightSearch(page)).toBeFocused();
	await expect(page.getByRole("listbox")).toBeHidden();
	await page.goto(`${url}/hue/heritage?sight=ngo-mon`);
	await waitForHeritageMap(page);
	await expect(page.getByRole("dialog")).toBeVisible();
	await page.getByRole("dialog").getByRole("button", { name: /Đóng/ }).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await expect(page).not.toHaveURL(/[?&]sight=/);
});

test("Huế heritage handles Kỳ Đài, copies its exact coordinates, and clears a no-result search", async ({
	page,
	context,
}) => {
	test.setTimeout(180000);
	await context.addCookies([{ name: "ecom_locale", value: "vi", url }]);
	await context.grantPermissions(["clipboard-read", "clipboard-write"], {
		origin: url,
	});
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.route("**/api/site-visit/wemap/**", (route) => route.abort());
	const companies: string[] = [];
	page.on("request", (request) => {
		const target = new URL(request.url());
		if (target.pathname.endsWith(".geojson")) companies.push(target.pathname);
	});
	await page.goto(`${url}/hue/heritage`);
	await waitForHeritageMap(page);
	await chooseSightFromSearch(page, "ky dai", /Kỳ Đài/);
	await expect(page).toHaveURL(/[?&]sight=ky-dai(?:&|$)/);
	const dialog = page.getByRole("dialog");
	await expect(dialog).toBeVisible();
	await expect(dialog).toContainText("Kỳ Đài");
	await expect(dialog).toContainText("16.466352");
	await expect(dialog).toContainText("107.580276");
	await expect(
		dialog.getByRole("link", { name: /Mở trên Bản đồ Huế/ }),
	).toHaveCount(0);
	await expect(
		page.getByText(
			/không thành tâm|Không có điểm trong dữ liệu|Chưa tải lớp đường/,
		),
	).toHaveCount(0);
	await dialog.getByRole("button", { name: /Sao chép/ }).click();
	await expect
		.poll(() => page.evaluate(() => navigator.clipboard.readText()))
		.toContain("107.580276");
	expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
		"16.466352",
	);
	await page.keyboard.press("Escape");
	await expect(dialog).toHaveCount(0);
	await sightSearch(page).fill("khong co dia danh nao ca");
	await expect(page.getByText("Không tìm thấy địa danh")).toBeVisible();
	const clear = page
		.getByRole("button", { name: /Xóa|Xoá|Clear/i })
		.filter({ visible: true })
		.first();
	await expect(clear).toBeVisible();
	await clear.click();
	await expect(sightSearch(page)).toHaveValue("");
	await chooseSightFromSearch(page, "hai van quan", /Hải Vân Quan/);
	await expect(page).toHaveURL(/[?&]sight=hai-van-quan(?:&|$)/);
	await expect(page.getByRole("dialog")).toContainText("Hải Vân Quan");
	expect(companies.some((path) => path.endsWith("/pois.geojson"))).toBe(false);
	expect(companies.some((path) => path.endsWith("/companies.geojson"))).toBe(
		false,
	);
});

test("Huế heritage discovery menu groups all five clusters and reaches a far sight", async ({
	page,
	context,
}) => {
	test.setTimeout(180000);
	await context.addCookies([{ name: "ecom_locale", value: "vi", url }]);
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.route("**/api/site-visit/wemap/**", (route) => route.abort());
	await page.goto(`${url}/hue/heritage?sight=khong-ton-tai`);
	await waitForHeritageMap(page);
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await expect(
		page
			.getByRole("status")
			.or(page.getByRole("alert"))
			.filter({ hasText: /\S/ })
			.first(),
	).toBeVisible();
	await page
		.getByRole("button", { name: /Khám phá/ })
		.first()
		.click();
	for (const group of [
		"Kinh thành",
		"Sông Hương và phố Huế",
		"Chùa, đền và nhà thờ",
		"Lăng tẩm",
		"Cảnh quan",
	]) {
		await expect(
			page.getByText(group, { exact: false }).filter({ visible: true }).first(),
			group,
		).toBeVisible();
	}
	await expect(
		page
			.getByText("Hải Vân Quan", { exact: true })
			.filter({ visible: true })
			.first(),
	).toBeVisible();
	await chooseSightFromSearch(page, "hai van quan", /Hải Vân Quan/);
	await expect(page).toHaveURL(/[?&]sight=hai-van-quan(?:&|$)/);
	await expect(page.getByRole("dialog")).toContainText("Hải Vân Quan");
});

test("Huế heritage is usable before optional roads arrive and offers a cluster by name", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.route("**/hue/roads.geojson", (route) => route.abort());
	await page.goto(`${url}/hue/heritage`);
	await expect(
		page.locator('[data-map-engine="maplibre"][data-map-status="ready"]'),
	).toBeVisible({ timeout: 25000 });
	await page.locator("[data-cluster-count]").first().click();
	await page
		.getByRole("button", { name: "Ngọ Môn", exact: true })
		.first()
		.click();
	await expect(page.getByRole("dialog")).toContainText("Ngọ Môn");
});

test("Huế heritage arrow keys pick the highlighted match", async ({ page }) => {
	await page.goto(`${url}/hue/heritage`);
	await waitForHeritageMap(page);
	const box = sightSearch(page);
	await box.fill("lang");
	await box.press("ArrowDown");
	await box.press("ArrowDown");
	const option = page.getByRole("main").getByRole("option").nth(1);
	await expect(option).toHaveAttribute("aria-selected", "true");
	const id = await option.getAttribute("id");
	await box.press("Enter");
	await expect(page).toHaveURL(
		new RegExp(`sight=${id?.replace("sight-option-", "")}`),
	);
});

test("Huế heritage stays usable on a narrow phone without overlap or horizontal scroll", async ({
	page,
	context,
}) => {
	test.setTimeout(180000);
	await context.addCookies([{ name: "ecom_locale", value: "vi", url }]);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.route("**/api/site-visit/wemap/**", (route) => route.abort());
	await page.goto(`${url}/hue/heritage`);
	await waitForHeritageMap(page);
	const search = sightSearch(page);
	const source = page.getByRole("button", { name: /Cố đô/ }).first();
	await expect(search).toBeVisible();
	await expect(source).toBeVisible();
	const searchBox = await search.boundingBox();
	const sourceBox = await source.boundingBox();
	expect(searchBox && sourceBox).toBeTruthy();
	if (searchBox && sourceBox) {
		const overlap = !(
			searchBox.x + searchBox.width <= sourceBox.x ||
			sourceBox.x + sourceBox.width <= searchBox.x ||
			searchBox.y + searchBox.height <= sourceBox.y ||
			sourceBox.y + sourceBox.height <= searchBox.y
		);
		expect(overlap).toBe(false);
	}
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - innerWidth,
		),
	).toBeLessThanOrEqual(0);
	await chooseSightFromSearch(page, "ngo mon", /Ngọ Môn/);
	const dialog = page.getByRole("dialog");
	await expect(dialog).toBeVisible();
	const marker = page.locator('[data-sight-id="ngo-mon"][aria-pressed="true"]');
	await expect(marker).toBeVisible();
	await expect
		.poll(async () => {
			const pin = await marker.boundingBox();
			const card = await dialog.boundingBox();
			return Boolean(pin && card && pin.y + pin.height <= card.y);
		})
		.toBe(true);
	await source.click();
	await expect(dialog).toBeVisible();
	await source.click();
	await expect(dialog.getByRole("button", { name: /Đóng/ })).toBeVisible();
	await dialog.getByRole("button", { name: /Đóng/ }).click();
	await expect(dialog).toHaveCount(0);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - innerWidth,
		),
	).toBeLessThanOrEqual(0);
});

test("Huế heritage keeps both controls clickable under an open popup at both desktop sizes and sources", async ({
	page,
	context,
}) => {
	test.setTimeout(240000);
	await context.addCookies([{ name: "ecom_locale", value: "vi", url }]);
	await mockHeritageWemap(page);
	for (const viewport of [
		{ width: 1366, height: 768 },
		{ width: 1440, height: 900 },
	]) {
		await page.setViewportSize(viewport);
		await page.goto(`${url}/hue/heritage?sight=ngo-mon`);
		await waitForHeritageMap(page);
		await expect(
			page.locator('[data-map-source="codoco"][data-map-status="ready"]'),
		).toBeVisible({ timeout: 30000 });
		for (const source of ["codoco", "wemap"] as const) {
			if (source === "wemap") {
				await chooseSightFromSearch(page, "ngo mon", /Ngọ Môn/);
				const available = await chooseHeritageSource(page, /WeMap/);
				if (!available) {
					test.info().annotations.push({
						type: "skip",
						description: `WeMap disabled for ${viewport.width}×${viewport.height}`,
					});
					continue;
				}
				await expect(
					page.locator('[data-map-source="wemap"][data-map-status="ready"]'),
				).toBeVisible({ timeout: 30000 });
			}
			const dialog = page.getByRole("dialog");
			await expect(dialog).toBeVisible();
			await expect(page.locator('[data-sight-id="ngo-mon"]')).toBeVisible({
				timeout: 20000,
			});
			const centre = await hitControlCentre(page, "Về trung tâm");
			const dialogBox = await dialog.boundingBox();
			expect(dialogBox).toBeTruthy();
			if (dialogBox)
				expect(dialogBox.x + dialogBox.width).toBeLessThanOrEqual(centre.box.x);
			await page.mouse.click(centre.point.x, centre.point.y);
			await expect(dialog).toHaveCount(0);
			for (const name of SIX_CENTRAL_SIGHTS) {
				await expect(
					page
						.getByRole("button", { name: new RegExp(name) })
						.filter({ visible: true })
						.first(),
					name,
				).toBeVisible();
			}
			await chooseSightFromSearch(page, "ngo mon", /Ngọ Môn/);
			await expect(dialog).toBeVisible();
			const allHue = await hitControlCentre(page, "Toàn Huế");
			await page.mouse.click(allHue.point.x, allHue.point.y);
			await expect(dialog).toHaveCount(0);
			await expect(page.locator(`[data-map-source="${source}"]`)).toBeVisible();
		}
	}
});

test("Huế heritage keeps popup and controls separate on portrait and short viewports", async ({
	page,
	context,
}) => {
	test.setTimeout(180000);
	await context.addCookies([{ name: "ecom_locale", value: "vi", url }]);
	await page.route("**/api/site-visit/wemap/**", (route) => route.abort());
	for (const viewport of [
		{ width: 390, height: 844 },
		{ width: 1366, height: 560 },
	]) {
		await page.setViewportSize(viewport);
		await page.goto(`${url}/hue/heritage?sight=ngo-mon`);
		await waitForHeritageMap(page);
		await expect(
			page.locator('[data-map-source="codoco"][data-map-status="ready"]'),
		).toBeVisible({ timeout: 30000 });
		const dialog = page.getByRole("dialog");
		await expect(dialog).toBeVisible();
		const dialogBox = await dialog.boundingBox();
		expect(dialogBox).toBeTruthy();
		if (dialogBox) {
			expect(dialogBox.y).toBeGreaterThanOrEqual(0);
			expect(dialogBox.y + dialogBox.height).toBeLessThanOrEqual(
				viewport.height,
			);
		}
		const centre = await hitControlCentre(page, "Về trung tâm");
		await page.mouse.click(centre.point.x, centre.point.y);
		await expect(dialog).toHaveCount(0);
		await chooseSightFromSearch(page, "ngo mon", /Ngọ Môn/);
		await expect(dialog).toBeVisible();
		const allHue = await hitControlCentre(page, "Toàn Huế");
		await page.mouse.click(allHue.point.x, allHue.point.y);
		await expect(dialog).toHaveCount(0);
	}
});

test("Huế heritage shows anchored collision-aware labels for selected, hovered and focused markers", async ({
	page,
	context,
}) => {
	test.setTimeout(180000);
	await context.addCookies([{ name: "ecom_locale", value: "vi", url }]);
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.route("**/api/site-visit/wemap/**", (route) => route.abort());
	await page.goto(`${url}/hue/heritage?sight=ngo-mon`);
	await waitForHeritageMap(page);
	await expect(
		page.locator('[data-map-source="codoco"][data-map-status="ready"]'),
	).toBeVisible({ timeout: 30000 });
	const selectedMarker = page.locator('[data-sight-id="ngo-mon"]');
	const selectedLabel = page.locator('[data-sight-label="ngo-mon"]');
	await expect(selectedMarker).toBeVisible({ timeout: 20000 });
	await expect(selectedLabel).toBeVisible();
	await expect(selectedLabel).toContainText("Ngọ Môn");
	const markerBox = await selectedMarker.boundingBox();
	const labelBox = await selectedLabel.boundingBox();
	expect(markerBox && labelBox).toBeTruthy();
	if (markerBox && labelBox) {
		expect(
			Math.abs(
				labelBox.x + labelBox.width / 2 - (markerBox.x + markerBox.width / 2),
			),
		).toBeLessThanOrEqual(48);
		const overlaps =
			labelBox.x < markerBox.x + markerBox.width &&
			markerBox.x < labelBox.x + labelBox.width &&
			labelBox.y < markerBox.y + markerBox.height &&
			markerBox.y < labelBox.y + labelBox.height;
		expect(overlaps).toBe(false);
	}
	// The model close-up is intentionally tighter than the six-sight frame.
	await page.getByRole("button", { name: "Về trung tâm" }).click();
	await expect(selectedMarker).toHaveAttribute("aria-pressed", "false");
	await page.locator('[data-sight-id="ky-dai"]').focus();
	const kyLabel = page.locator('[data-sight-label="ky-dai"]');
	await expect(kyLabel).toBeVisible();
	await expect(selectedLabel).toBeVisible();
	const kyBox = await kyLabel.boundingBox();
	if (labelBox && kyBox) {
		const overlaps =
			labelBox.x < kyBox.x + kyBox.width &&
			kyBox.x < labelBox.x + labelBox.width &&
			labelBox.y < kyBox.y + kyBox.height &&
			kyBox.y < labelBox.y + labelBox.height;
		expect(overlaps).toBe(false);
	}
	await page.locator('[data-sight-id="ky-dai"]').blur();
	await page.locator('[data-sight-id="dien-thai-hoa"]').hover();
	const hoverLabel = page.locator('[data-sight-label="dien-thai-hoa"]');
	await expect(hoverLabel).toBeVisible();
	await expect(selectedLabel).toBeVisible();
	await expect(kyLabel).toBeVisible();
});
