import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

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
	await click("Chấm vị trí");
	await click("So sánh 3 quán mẫu");
	const table = page.locator(".hue-site-table");
	await expect(table.locator(".hue-site-total td")).toHaveText([
		"65,26",
		"63,55",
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
	await expect(page.locator(".hue-site-conclusion")).toContainText("Mọt");
	await expect(page.locator(".hue-site-disclosure")).toHaveText(
		"Chỉ số sàng lọc; OSM ảnh chụp 03/12/2026; dân số theo hồ sơ sắp xếp 2025",
	);
	const weights = page.locator(".hue-site-controls details");
	await weights.locator("summary").click();
	await weights.locator("input").first().fill("65");
	await expect(weights).toContainText("0%");
	await expect(table.locator(".hue-site-total td").first()).not.toHaveText(
		"65,26",
	);
	await click("Khôi phục trọng số");
	await expect(table.locator(".hue-site-total td").first()).toHaveText("65,26");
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
	await expect(page.locator(".hue-site-conclusion")).toContainText("65.26");
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - innerWidth,
		),
	).toBeLessThanOrEqual(0);
	expect(errors).toEqual([]);
});
