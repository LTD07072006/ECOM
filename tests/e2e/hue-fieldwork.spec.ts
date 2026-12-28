import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

test("Huế puts the map before statistics and locates company and café sources", async ({
	page,
}) => {
	test.setTimeout(90000);
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	for (const [width, height] of [
		[1366, 768],
		[390, 844],
	]) {
		await page.setViewportSize({ width, height });
		await page.goto(`${base}/hue`);
		await expect(page.locator(".hue-scope-stats")).toContainText("30.444", {
			timeout: 30000,
		});
		const map = page.locator(".hue-map canvas");
		await expect(map).toBeInViewport({ ratio: 0.55, timeout: 15000 });
		const search = page.locator("#hue-search");
		const detail = page.locator(".hue-detail");
		for (const [scope, query, name, address, ward, coords, id] of [
			[
				"Kinh doanh",
				"nguyen danh",
				"Nguyễn Danh",
				"Cụm công nghiệp An Hòa",
				"Hương An",
				"16.4904403, 107.5479797",
				"14305328583",
			],
			[
				"Địa điểm",
				"mot",
				"Mọt",
				"13 Kiệt 64 Nguyễn Công Trứ",
				"Thuận Hóa",
				"16.4695754, 107.5983449",
				"9852477504",
			],
		]) {
			await search.click();
			await page
				.locator(".hue-search-scope")
				.getByRole("button", { name: scope, exact: true })
				.click();
			if (scope === "Kinh doanh")
				await expect(page.locator(".hue-search-results button")).toHaveCount(
					30,
				);
			await search.fill(query);
			const option = page
				.locator(".hue-search-results button")
				.filter({ hasText: address })
				.first();
			await expect(option).toContainText(name);
			if (scope === "Kinh doanh") await expect(option).toContainText(coords);
			await option.click();
			await expect(page.locator(".hue-point-name")).toContainText(name);
			await expect(detail.locator(".hue-focus")).toBeInViewport({ ratio: 1 });
			for (const item of [address, ward, coords, "Chưa xác minh", "03/12/2026"])
				await expect(detail).toContainText(item);
			await expect(
				detail.locator(`a[href="https://www.openstreetmap.org/node/${id}"]`),
			).toHaveCount(1);
			await expect(detail.locator(".hue-detail-bar button")).toBeInViewport({
				ratio: 1,
			});
			await detail.locator(".hue-detail-bar button").click();
		}
		await search.click();
		await page.locator('.hue-search-scope [data-layer="companies"]').click();
		await search.fill("Mitsubishi Huế");
		const establishment = page
			.locator(".hue-search-results button")
			.filter({ hasText: "Mitsubishi Huế" })
			.first();
		await expect(establishment).toContainText("Cơ sở Overture");
		await establishment.click();
		await expect(detail.locator(".hue-art, .hue-place-cover")).toHaveCount(0);
		await detail.locator(".hue-place-more summary").first().click();
		await expect(detail.locator(".hue-facts")).toBeVisible();
		for (const label of ["Cơ sở Overture", "Mã GERS", "18/11/2026", "CDLA"])
			await expect(detail).toContainText(label);
		await detail.locator(".hue-detail-bar button").click();
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth - innerWidth,
			),
		).toBeLessThanOrEqual(0);
	}
});

test("Huế keeps legend counts, hidden categories and selected POIs in sync", async ({
	page,
}) => {
	await page.goto(`${base}/hue?lang=vi&review=1&sel=pois:node/9852477504`);
	const legend = page.locator(".hue-market-categories");
	const cafe = legend.locator('[data-category="cafe"]');
	await expect(legend).toContainText("Điểm công ty OSM (19)", {
		timeout: 30000,
	});
	await expect(legend).toContainText("Cơ sở Overture (932)");
	await expect(cafe).toContainText("(235)");
	await expect(page.locator(".hue-focus")).toContainText("Mọt");
	await cafe.locator("input").uncheck();
	await expect(cafe).toContainText("(0)");
	await expect(page.locator(".hue-focus")).toHaveCount(0);
	await expect(page).toHaveURL(
		(url) =>
			url.searchParams.get("hidepoi") === "cafe" &&
			!url.searchParams.has("sel"),
	);
	await page.reload();
	await expect(cafe.locator("input")).not.toBeChecked();
	await cafe.locator("input").check();
	await expect(cafe).toContainText("(235)");
	await page.goto(`${base}/hue?sel=pois:node/13105367685`);
	await expect(cafe).toContainText("(235)");
	await expect(page.locator(".hue-focus")).toHaveCount(0);
	await page.locator("#hue-search").click();
	await page.locator('.hue-search-scope [data-layer="pois"]').click();
	await expect(page.locator("#hue-search-status")).toContainText("1.754");
});

test("Huế does not mount or call the chat assistant", async ({ page }) => {
	const requests: string[] = [];
	page.on("request", (request) => {
		if (new URL(request.url()).pathname.startsWith("/api/ai/"))
			requests.push(request.url());
	});
	await page.goto(`${base}/hue`);
	await expect(page.locator(".hue-scope-stats")).toContainText(/30[.,]444/, {
		timeout: 30000,
	});
	await page.evaluate(() =>
		window.dispatchEvent(new CustomEvent("ecom:open-chat")),
	);
	await expect(
		page.locator(".chat-launcher, #investor-chat-drawer"),
	).toHaveCount(0);
	expect(requests).toEqual([]);
});

test("Huế AI drawer opens from launcher or hue:open-ai and answers via grounded rules", async ({
	page,
}) => {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.goto(`${base}/hue`);
	await expect(page.locator(".hue-scope-stats")).toContainText(/30[.,]444/, {
		timeout: 30000,
	});
	await expect(page.getByTestId("hue-ai-launcher")).toBeHidden();
	const launcher = page.locator(".site-header .site-ai-trigger");
	await expect(launcher).toBeVisible();
	await launcher.click();
	const drawer = page.locator("#hue-ai-drawer");
	await expect(drawer).toBeVisible();
	await expect(drawer.locator("#study-ai-question")).toBeFocused();
	await drawer
		.locator("#study-ai-question")
		.fill("Phạm vi đang chọn có bao nhiêu POI?");
	const pending = page.waitForResponse((r) =>
		r.url().endsWith("/api/hue/study-ai"),
	);
	await drawer.locator(".study-ai-form button").click();
	const result = await pending;
	expect(result.status()).toBe(200);
	const payload = result.request().postDataJSON();
	expect(payload.page).toBe("map");
	expect(payload.consent).toBe(false);
	expect(result.headers()["content-type"]).toContain("application/x-ndjson");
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
		drawer.locator('.study-ai-live[aria-live="polite"] .study-ai-text'),
	).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(drawer).toBeHidden();
	await expect(launcher).toBeVisible();
	await page.evaluate(() =>
		window.dispatchEvent(new CustomEvent("hue:open-ai")),
	);
	await expect(drawer).toBeVisible();
});

test("Huế compares three centres, sectors, gaps and a map pin offline", async ({
	page,
}) => {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	await page.goto(`${base}/hue`);
	const click = (name: string) =>
		page.getByRole("button", { name, exact: true }).click();
	await expect(page.locator(".hue-scope-stats")).toContainText("30.444", {
		timeout: 30000,
	});
	await page.setViewportSize({ width: 1366, height: 768 });
	await click("Chấm vị trí");
	await click("So sánh 3 quán mẫu");
	const table = page.locator(".hue-site-table");
	for (const score of await page.locator(".hue-site-pin output").all())
		await expect(score).toBeInViewport({ ratio: 1 });
	await expect(page.locator(".hue-site-pin output")).toHaveText([
		"64,21",
		"64,61",
		"63,95",
	]);
	await expect(table.locator(".hue-site-total td")).toHaveText([
		"64,21",
		"64,61",
		"63,95",
	]);
	await expect(table.locator("tbody tr").first().locator("td")).toHaveText([
		/Thuận Hóa/,
		/An Cựu/,
		/Vỹ Dạ/,
	]);
	await expect(table.locator("tbody tr").nth(3).locator(".is-best")).toHaveText(
		"26",
	);
	await expect(
		table
			.locator("tr")
			.filter({ hasText: "Trong đó: điểm công ty OSM" })
			.locator("td"),
	).toHaveText(["1", "0", "0"]);
	await expect(
		table
			.locator("tr")
			.filter({ hasText: "Trong đó: cơ sở Overture" })
			.locator("td"),
	).toHaveText(["110", "119", "35"]);
	await expect(page.locator(".hue-site-conclusion")).toContainText(
		"Highlands Coffee",
	);
	await expect(page.locator(".hue-site-disclosure")).toHaveText(
		"Chỉ số sàng lọc; OSM 03/12/2026, Overture 18/11/2026; dân số theo hồ sơ sắp xếp đơn vị hành chính",
	);
	const weights = page.locator(".hue-site-controls details");
	await weights.locator("summary").click();
	await weights.locator("input").first().fill("65");
	await expect(weights).toContainText("0%");
	// Mọt has equal demand and access percentiles. Moving weight between
	// those pillars only changes the Highlands score.
	await expect(table.locator(".hue-site-total td")).toHaveText([
		"64,21",
		"62,63",
		"62,63",
	]);
	await click("Khôi phục trọng số");
	await expect(table.locator(".hue-site-total td")).toHaveText([
		"64,21",
		"64,61",
		"63,95",
	]);
	await click("Hiện lớp khoảng trống");
	for (const [i, weight] of ["40%", "45%", "35%"].entries()) {
		const sectors = page.locator(".hue-site-controls fieldset").last();
		await sectors.getByRole("button").nth(i).click();
		await expect(sectors).toContainText(`Nhu cầu ${weight}`);
		await expect(page.locator(".hue-site-picks li")).toHaveCount(10);
		for (const radius of ["500 m", "2 km", "1 km"]) {
			await click(radius);
			await expect(table.locator(".hue-site-total td")).toHaveCount(3);
		}
	}
	await click("Bỏ Mọt");
	await click("Đặt ghim trên bản đồ");
	await page.locator(".hue-map canvas").click();
	await expect(page.locator(".hue-site-pin")).toHaveCount(3);
	await click("Bản đồ");
	await expect(page.locator(".hue-map canvas")).toHaveCount(1);
	expect(errors).toEqual([]);
});

test("Huế discovery works on a narrow English viewport; passport is local and reversible", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "en", url: base }]);
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	await page.goto(`${base}/hue`);
	await expect(page.locator(".hue-scope-stats")).toContainText("30,444", {
		timeout: 30000,
	});
	const click = (name: string | RegExp) =>
		page.getByRole("button", { name, exact: true }).click();
	await click("Discover Huế");
	await expect(page.locator(".hue-sight")).toHaveCount(21);
	for (const slug of ["ngo-mon", "ky-dai"]) {
		const article = page.locator(`[data-sight="${slug}"]`);
		await article.getByRole("button", { name: "Show on the map" }).click();
		await expect(
			page.locator(".hue-detail .hue-sight-photo img"),
		).toHaveAttribute("src", `/hue/sights/${slug}.webp`);
		await expect(
			article.getByRole("button", { name: "Directions on the map" }),
		).toBeEnabled();
		await page.locator(".hue-detail-bar button").click();
	}
	for (const [topic, heading] of [
		["Food and prices", "Huế food · dish and price survey"],
		["Crafts and OCOP", "Craft villages, artisans and value chains"],
		["Festivals and heritage", "Huế heritage and festival calendar"],
		["Perfume River banks", "Economy on the two banks of the Hương"],
		["Experience passport (0)", "Experience passport and feedback"],
	]) {
		await click(topic);
		if (topic === "Festivals and heritage") {
			await page.getByLabel(/Simulate rescheduling/).fill("2027-01-08");
			await expect(page.locator(".hue-heritage")).toContainText("SIMULATION");
			await click("Restore 25 Apr 2026");
			const media = page.locator(".hue-local-media");
			await media.locator("summary").click();
			await expect(media.locator("input[type=file]")).toHaveCount(0);
			await media.locator("input[type=checkbox]").check();
			await media.locator("input[type=text]").fill("Synthetic · test · 2026");
			await media.locator("textarea").fill("Test tone");
			const wav = Buffer.alloc(48044);
			wav.write("RIFF");
			wav.writeUInt32LE(48036, 4);
			wav.write("WAVEfmt ", 8);
			wav.writeUInt32LE(16, 16);
			wav.writeUInt16LE(1, 20);
			wav.writeUInt16LE(1, 22);
			wav.writeUInt32LE(8000, 24);
			wav.writeUInt32LE(16000, 28);
			wav.writeUInt16LE(2, 32);
			wav.writeUInt16LE(16, 34);
			wav.write("data", 36);
			wav.writeUInt32LE(48000, 40);
			await media.locator('input[accept="audio/*"]').setInputFiles({
				name: "test.wav",
				mimeType: "audio/wav",
				buffer: wav,
			});
			await click("Play recording");
			await expect(
				media.getByRole("button", { name: "Stop playback" }),
			).toBeVisible();
			await media.locator("input[type=checkbox]").uncheck();
			await expect(media.locator("input[type=file]")).toHaveCount(0);
			await expect(page.locator(".hue-heritage")).not.toContainText(
				"SIMULATION",
			);
		}
		await expect(
			page.getByRole("heading", { name: heading, exact: true }),
		).toBeVisible();
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth - innerWidth,
			),
		).toBeLessThanOrEqual(0);
	}
	await click("Load the suggested itinerary");
	await expect(page.locator(".hue-passport-list>li")).toHaveCount(7);
	const answer = page.locator(".hue-passport-answer").first();
	await answer.locator("input").fill("Test");
	await answer.locator("button").first().click();
	const aggregate = page.locator(".hue-passport-aggregate");
	await expect(aggregate).toHaveCount(0);
	await page.locator(".hue-passport-consent input").check();
	await expect(aggregate).toContainText("Test");
	await click("Erase all feedback");
	await expect(aggregate).toHaveCount(0);
	await page.reload();
	await expect(page.locator(".hue-scope-stats")).toContainText("30,444", {
		timeout: 30000,
	});
	await click("Discover Huế");
	await click("Experience passport (7)");
	await click("Clear the whole itinerary");
	await expect(page.locator(".hue-passport-list>li")).toHaveCount(0);
	await click("Site screening");
	await click("Compare 3 sample cafés");
	await expect(page.locator(".hue-site-conclusion")).toContainText("64.61");
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - innerWidth,
		),
	).toBeLessThanOrEqual(0);
	expect(errors).toEqual([]);
});

test("Huế fieldwork keeps Leaflet OSM and gates WeMap behind a manual option", async ({
	page,
}) => {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	await page.goto(`${base}/hue/fieldwork`);
	const frame = page.locator(".fieldwork-leaflet-frame");
	await expect(frame).toBeVisible({ timeout: 30000 });
	await expect(frame.locator("canvas").first()).toBeVisible({
		timeout: 20000,
	});
	await expect(frame).toHaveAttribute("data-map-engine", "leaflet");
	await expect(frame).toHaveAttribute("data-map-basemap", "osm");
	const weMap = frame.getByRole("button", { name: "WeMap", exact: true });
	await expect(weMap).toBeVisible();
	if (await weMap.isDisabled()) {
		await expect(frame.locator('[data-wemap-disabled="true"]')).toContainText(
			"WeMap",
		);
	} else {
		await expect(weMap).toBeEnabled();
	}
	expect(errors).toEqual([]);
});
