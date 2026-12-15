import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3147";

for (const locale of ["vi", "en"] as const) {
	test(`report isolates chat, waits for hydration and keeps focus ${locale}`, async ({
		page,
	}, info) => {
		await page
			.context()
			.addCookies([{ name: "ecom_locale", value: locale, url: base }]);
		const vi = locale === "vi";
		const stale = "UNRELATED-CHAT-REPLY";
		const memo = "STP-FOR-CURRENT-REPORT";
		await page.addInitScript(() => {
			window.print = () => {};
		});
		await page.route("**/api/ai/chat", (route) =>
			route.fulfill({
				json: {
					data: {
						answer: stale,
						model: "glm-5.3",
						warnings: [],
						dataGaps: [],
						citations: [],
						suggestedFollowUps: [],
						context: { geographyLabels: [] },
					},
				},
			}),
		);
		await page.route("**/api/ai/chat", (route) =>
			route.request().method() === "GET" ? route.continue() : route.fallback(),
		);
		const access = await page.request.get(`${base}/api/ai/chat`);
		expect(access.ok()).toBe(true);
		const mode = (await access.json()).access;
		expect(["glm", "unavailable"]).toContain(mode);
		await page.goto(`${base}/credits`);
		await page.locator(".chat-launcher").click();
		await expect(page.getByTestId("chat-access")).toContainText(
			mode === "glm"
				? "GLM-5.3"
				: vi
					? "Hiện chỉ có thể tra cứu"
					: "Only published data",
			{ timeout: 20000 },
		);
		await page.keyboard.press("Escape");
		await page.route("**/api/ai/chat", (route) =>
			route.request().method() === "GET"
				? route.fulfill({ json: { access: "glm" } })
				: route.fallback(),
		);
		await page.locator(".chat-launcher").click();
		await expect(page.getByTestId("chat-access")).toContainText("GLM-5.3");
		const input = page.locator(".chat-composer textarea");
		await input.fill("Which cake packaging works best?");
		await input.press("Enter");
		await expect(page.locator(".chat-bubble--assistant")).toContainText(stale);
		await page.locator(".chat-drawer-actions button").first().click();
		await expect(page.locator(".chat-bubble")).toHaveCount(0);
		await page.keyboard.press("Escape");
		await page.evaluate((content) => {
			sessionStorage.setItem(
				"ecom:last-ai-stp-reply",
				JSON.stringify({ content }),
			);
		}, stale);
		let release!: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		let held = false;
		await page.route("**/_next/static/chunks/**", async (route) => {
			if (!route.request().url().includes("webpack-")) {
				held = true;
				await gate;
			}
			await route.continue();
		});
		await page.goto(`${base}/decision`, { waitUntil: "commit" });
		const open = page
			.locator(".btl-demo-bar")
			.getByRole("button", {
				name: vi ? "Xuất báo cáo PDF" : "Export PDF report",
				exact: true,
			})
			.first();
		try {
			await expect(open).toBeVisible({ timeout: 45000 });
			await expect.poll(() => held).toBe(true);
			await expect(open).toBeDisabled();
		} finally {
			release();
		}
		await expect(open).toBeEnabled({ timeout: 30000 });
		await open.click();
		const dialog = page.locator("dialog.pdf-report-backdrop");
		await expect(dialog).toBeVisible();
		const actions = dialog.locator(".pdf-report-actions button");
		await expect(actions.first()).toBeFocused();
		await page.keyboard.press("Shift+Tab");
		await expect(actions.last()).toBeFocused();
		await page.keyboard.press("Tab");
		await expect(actions.first()).toBeFocused();
		await expect(dialog).not.toContainText(stale);
		await page.unroute("**/api/ai/chat");
		await page.route("**/api/ai/chat", (route) =>
			route.fulfill({
				json: {
					data: {
						answer: stale,
						model: "grounded-rules",
						requiresLogin: true,
					},
				},
			}),
		);
		await actions.first().click();
		await expect(dialog.getByRole("status")).toContainText(
			vi ? "Đăng nhập" : "Sign in",
		);
		await expect(dialog.locator(".pdf-ai-pre")).toHaveCount(0);
		await page.unroute("**/api/ai/chat");
		await page.route("**/api/ai/chat", (route) =>
			route.fulfill({ json: { data: { answer: memo, model: "glm-5.3" } } }),
		);
		await actions.first().click();
		await expect(dialog.locator(".pdf-ai-pre")).toHaveText(memo);
		await actions.nth(1).click();
		await page.emulateMedia({ media: "print" });
		await expect(page.locator(".site-header")).toBeHidden();
		await expect(page.locator(".chat-launcher")).toBeHidden();
		await expect(dialog.locator(".pdf-ai-pre")).toBeVisible();
		await page.pdf({
			format: "A4",
			path: info.outputPath(`report-${locale}.pdf`),
		});
		await page.emulateMedia({ media: "screen" });
		await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
		await page.keyboard.press("Escape");
		await expect(open).toBeFocused();
		await open.click();
		await expect(dialog).toBeVisible();
		await expect(dialog.locator(".pdf-ai-pre")).toHaveCount(0);
		await actions.last().click();
		await expect(open).toBeFocused();
	});
}
