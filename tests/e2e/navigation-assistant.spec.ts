import {
	type Browser,
	type BrowserContext,
	expect,
	type Page,
	test,
} from "@playwright/test";

const baseUrl = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

async function englishContext(
	browser: Browser,
	viewport: { width: number; height: number },
): Promise<{ context: BrowserContext; page: Page }> {
	const context = await browser.newContext({ viewport });
	await context.addCookies([
		{
			name: "ecom_locale",
			value: "en",
			domain: new URL(baseUrl).hostname,
			path: "/",
		},
	]);
	return { context, page: await context.newPage() };
}

/** App Router prefetches carry Next-Router-Prefetch (or an `_rsc` param). */
function isPrefetch(request: {
	url(): string;
	headers(): Record<string, string>;
}) {
	const headers = request.headers();
	if (headers["next-router-prefetch"] === "1") return true;
	return new URL(request.url()).searchParams.has("_rsc");
}

function recordPrefetches(page: Page): string[] {
	const seen: string[] = [];
	page.on("request", (request) => {
		if (!isPrefetch(request)) return;
		seen.push(new URL(request.url()).pathname);
	});
	return seen;
}

/** Intent handlers exist only after hydration; do not race them in e2e. */
async function waitForHydration(page: Page) {
	await page.waitForFunction(() => {
		const launcher = document.querySelector(".chat-launcher");
		if (!launcher) return false;
		return Object.keys(launcher).some((key) => key.startsWith("__reactFiber$"));
	});
}

/** Observe a real partial RSC response before changing the locale cookie. */
async function observeShell(page: Page, pathname: string) {
	let status: number | undefined;
	await page.route(`**${pathname}?*`, async (route) => {
		if (route.request().headers()["next-router-prefetch"] !== "1")
			return route.continue();
		const response = await route.fetch({ timeout: 15_000 });
		await route.fulfill({ response });
		status = response.status();
	});
	return () => expect.poll(() => status, { timeout: 15_000 }).toBe(200);
}

const chatReply = {
	answer: "Published evidence is available for Ha Noi.",
	model: "grounded-rules",
	citations: [
		{
			id: "c1",
			label: "Population 2024",
			source: "Cục Thống kê",
			period: "2024",
		},
	],
	dataGaps: [],
	warnings: [],
	suggestedFollowUps: ["Compare Ha Noi and Hai Phong"],
	suggestInquiry: true,
	context: {
		provinceCodes: ["01"],
		sector: null,
		intents: ["province_stats"],
		geographyIds: ["geo-hn"],
		geographyLabels: ["Ha Noi"],
	},
};

test.describe("intent prefetch (production router)", () => {
	test("nav routes stay cold until pointer or keyboard intent", async ({
		browser,
	}) => {
		const { context, page } = await englishContext(browser, {
			width: 1280,
			height: 900,
		});
		const prefetches = recordPrefetches(page);
		// A public page without page-level map links, so any request is the header's.
		await page.goto(`${baseUrl}/site-visit`);
		await waitForHydration(page);
		await page.locator(".site-secondary summary").click();

		// No eager all-route prefetch on load.
		await page.waitForTimeout(1500);
		expect(prefetches).toEqual([]);

		const pointerPrefetch = page.waitForResponse(
			(response) =>
				isPrefetch(response.request()) &&
				new URL(response.url()).pathname === "/decision",
			{ timeout: 10_000 },
		);
		const decisionLink = page.locator('.site-legacy a[href="/decision"]');
		await decisionLink.hover();
		const prefetched = await pointerPrefetch;
		// A full prefetch would reuse an outdated copy of published evidence.
		expect(prefetched.request().headers()["next-router-prefetch"]).toBe("1");

		// Capture the real Next response at the interception boundary: Chromium
		// can discard prefetched bodies before response.text() observes them.
		const shells = new Map<string, string>();
		await page.route(
			/\/(investor-guide|customer-research)\?/,
			async (route) => {
				if (route.request().headers()["next-router-prefetch"] !== "1")
					return route.continue();
				const response = await route.fetch();
				const body = await response.text();
				shells.set(new URL(route.request().url()).pathname, body);
				await route.fulfill({ response, body });
			},
		);
		const guideLink = page.locator('.site-legacy a[href="/investor-guide"]');
		await guideLink.focus();
		await expect(guideLink).toBeFocused();
		await expect.poll(() => shells.get("/investor-guide")).toBeDefined();
		expect(shells.get("/investor-guide")).not.toContain("guide-glossary");

		// Research preloads its loading screen, not the published survey payload.
		await page.locator('.site-legacy a[href="/customer-research"]').hover();
		await expect
			.poll(() => shells.get("/customer-research"))
			.toContain("Reading published research");
		expect(shells.get("/customer-research")).not.toContain("initialRecords");
		expect(prefetches).not.toContain("/");

		let releaseDecision = () => {};
		const waitForRelease = new Promise<void>((resolve) => {
			releaseDecision = resolve;
		});
		const liveDecision = (request: import("@playwright/test").Request) =>
			new URL(request.url()).pathname === "/decision" &&
			request.headers().rsc === "1" &&
			!request.headers()["next-router-prefetch"];
		await page.route("**/decision?*", async (route) => {
			if (liveDecision(route.request())) await waitForRelease;
			await route.continue();
		});
		const live = page.waitForRequest(liveDecision);
		await decisionLink.click();
		try {
			await live;
			await expect(
				page.getByText("Loading published data…", { exact: true }),
			).toBeVisible();
		} finally {
			releaseDecision();
		}
		await expect(
			page.getByRole("heading", {
				name: "Investment scenarios",
				exact: true,
			}),
		).toBeVisible();
		await context.close();
	});

	test("a warmed guide uses the language selected before navigation", async ({
		page,
		context,
	}) => {
		await context.addCookies([
			{ name: "ecom_locale", value: "en", url: baseUrl },
		]);
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto(`${baseUrl}/customer-research`);
		await waitForHydration(page);
		await page.locator(".site-secondary summary").click();
		const guideLink = page.locator('.site-legacy a[href="/investor-guide"]');
		const waitForShell = await observeShell(page, "/investor-guide");
		await guideLink.hover();
		await waitForShell();
		await page
			.getByRole("combobox", { name: "Language", exact: true })
			.selectOption("vi");
		await expect(page.locator("html")).toHaveAttribute("lang", "vi");
		if (
			!(await page
				.locator(".site-secondary")
				.evaluate((el) => el.hasAttribute("open")))
		)
			await page.locator(".site-secondary summary").click();
		await guideLink.click();
		await expect(
			page.getByRole("heading", {
				name: "Chuẩn bị đầu tư tại Việt Nam",
				exact: true,
			}),
		).toBeVisible();
	});

	test("a warmed site visit uses the newly selected language for its tab title", async ({
		page,
		context,
	}) => {
		await context.addCookies([
			{ name: "ecom_locale", value: "en", url: baseUrl },
		]);
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto(`${baseUrl}/customer-research`);
		await waitForHydration(page);
		await page.locator(".site-secondary summary").click();
		const link = page.locator('.site-legacy a[href="/site-visit"]');
		const waitForShell = await observeShell(page, "/site-visit");
		await link.focus();
		await expect(link).toBeFocused();
		await waitForShell();
		await page
			.getByRole("combobox", { name: "Language", exact: true })
			.selectOption("ja");
		if (
			!(await page
				.locator(".site-secondary")
				.evaluate((el) => el.hasAttribute("open")))
		)
			await page.locator(".site-secondary summary").click();
		await link.click();
		await expect(page).toHaveURL((url) => url.pathname === "/site-visit");
		await expect(page).toHaveTitle("ベトナム市場情報");
	});

	test("data saver suppresses intent prefetch", async ({ browser }) => {
		const { context, page } = await englishContext(browser, {
			width: 1280,
			height: 900,
		});
		await context.addInitScript(() => {
			Object.defineProperty(navigator, "connection", {
				configurable: true,
				get: () => ({ saveData: true, effectiveType: "4g" }),
			});
		});
		const prefetches = recordPrefetches(page);
		await page.goto(`${baseUrl}/site-visit`);
		await waitForHydration(page);
		await page.locator(".site-secondary summary").click();
		await page.locator('.site-legacy a[href="/investor-guide"]').hover();
		await page.waitForTimeout(2000);
		expect(prefetches).toEqual([]);
		await context.close();
	});
});

test.describe("market assistant modal", () => {
	test("opens centred as a native modal and Escape restores focus", async ({
		browser,
	}) => {
		const { context, page } = await englishContext(browser, {
			width: 1280,
			height: 900,
		});
		await page.goto(`${baseUrl}/investor-guide`);

		const launcher = page.locator(".chat-launcher");
		await launcher.click();
		const dialog = page.locator("dialog#investor-chat-drawer");
		await expect(dialog).toBeVisible();
		await expect(dialog).toHaveJSProperty("tagName", "DIALOG");
		await expect(
			page.getByRole("dialog", { name: "Market Entry Assistant" }),
		).toBeVisible();
		await page.waitForTimeout(350);

		const box = await dialog.boundingBox();
		expect(box).not.toBeNull();
		if (box) {
			expect(Math.abs(box.x + box.width / 2 - 640)).toBeLessThanOrEqual(2);
			expect(Math.abs(box.y + box.height / 2 - 450)).toBeLessThanOrEqual(2);
		}

		// Starter queries remain the empty-state entry point.
		await expect(dialog.locator(".chat-starters .chat-chip")).toHaveCount(4);
		await expect(dialog.locator(".chat-composer textarea")).toBeFocused();

		await page.keyboard.press("Escape");
		await expect(dialog).toBeHidden();
		await expect(launcher).toBeFocused();
		await context.close();
	});

	test("dragging a selection beyond the assistant does not dismiss it", async ({
		browser,
	}) => {
		const { context, page } = await englishContext(browser, {
			width: 1280,
			height: 900,
		});
		await page.emulateMedia({ reducedMotion: "reduce" });
		try {
			await page.goto(`${baseUrl}/investor-guide`);
			await page.locator(".chat-launcher").click();
			const dialog = page.getByRole("dialog", {
				name: "Market Entry Assistant",
			});
			const subtitle = dialog.locator(".chat-drawer-subtitle");
			await expect(subtitle).toBeVisible();
			const bounds = await subtitle.boundingBox();
			if (!bounds) throw new Error("Assistant subtitle has no bounds");
			await page.mouse.move(bounds.x + 5, bounds.y + 9);
			await page.mouse.down();
			await page.mouse.move(20, bounds.y + 18, { steps: 12 });
			await page.mouse.up();
			await expect(dialog).toBeVisible();
		} finally {
			await context.close();
		}
	});

	test("decision demo event opens the modal with its prompt", async ({
		browser,
	}) => {
		const { context, page } = await englishContext(browser, {
			width: 1280,
			height: 900,
		});
		await page.goto(`${baseUrl}/investor-guide`);

		const dialog = page.locator("dialog#investor-chat-drawer");
		await expect(async () => {
			await page.evaluate(() => {
				window.dispatchEvent(
					new CustomEvent("ecom:open-chat", {
						detail: { prompt: "Compare Ha Noi and Hai Phong" },
					}),
				);
			});
			await expect(dialog).toBeVisible({ timeout: 500 });
		}).toPass({ timeout: 10_000 });
		await expect(dialog.locator(".chat-composer textarea")).toHaveValue(
			"Compare Ha Noi and Hai Phong",
		);
		await context.close();
	});

	test("fills the small viewport without a magic top offset", async ({
		browser,
	}) => {
		const { context, page } = await englishContext(browser, {
			width: 390,
			height: 844,
		});
		await page.goto(`${baseUrl}/investor-guide`);
		await page.locator(".chat-launcher").click();
		const dialog = page.locator("dialog#investor-chat-drawer");
		await expect(dialog).toBeVisible();
		await page.waitForTimeout(350);

		const box = await dialog.boundingBox();
		expect(box).not.toBeNull();
		if (box) {
			expect(Math.abs(box.y)).toBeLessThanOrEqual(1);
			expect(Math.abs(box.height - 844)).toBeLessThanOrEqual(1);
			expect(Math.abs(box.width - 390)).toBeLessThanOrEqual(1);
		}
		await context.close();
	});

	test("nested inquiry keeps the modal open and Escape closes it first", async ({
		browser,
	}) => {
		const { context, page } = await englishContext(browser, {
			width: 1280,
			height: 900,
		});
		await page.route("**/api/ai/chat", async (route) => {
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({ data: chatReply }),
			});
		});
		await page.goto(`${baseUrl}/investor-guide`);

		await page.locator(".chat-launcher").click();
		const dialog = page.locator("dialog#investor-chat-drawer");
		await dialog.locator(".chat-composer textarea").fill("Ha Noi population?");
		await dialog.locator('.chat-composer button[type="submit"]').click();
		await expect(dialog.locator(".chat-bubble--assistant")).toBeVisible();

		await dialog
			.getByRole("button", { name: "Request specialist support" })
			.click();
		const inquiry = page.locator(".dialog-backdrop .dialog-surface");
		await expect(inquiry).toBeVisible();

		await page.keyboard.press("Escape");
		await expect(inquiry).toBeHidden();
		await expect(dialog).toBeVisible();

		await page.keyboard.press("Escape");
		await expect(dialog).toBeHidden();
		await expect(page.locator(".chat-launcher")).toBeFocused();
		await context.close();
	});
});
