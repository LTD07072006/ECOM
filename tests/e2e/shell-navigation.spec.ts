import { type BrowserContext, expect, type Page, test } from "@playwright/test";

const baseUrl = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const inkFrame = "rgb(255, 255, 255)";

const publicDestinations: Record<
	"en" | "vi",
	Array<{ label: string; href: string }>
> = {
	en: [
		{ label: "Areas", href: "/hue/atlas" },
		{ label: "Huế map", href: "/hue" },
		{ label: "Customers", href: "/hue/customers" },
		{ label: "Sites", href: "/hue/compare" },
		{ label: "Fieldwork", href: "/hue/fieldwork" },
		{ label: "Huế heritage", href: "/hue/heritage" },
	],
	vi: [
		{ label: "Địa bàn", href: "/hue/atlas" },
		{ label: "Bản đồ Huế", href: "/hue" },
		{ label: "Khách hàng", href: "/hue/customers" },
		{ label: "Mặt bằng", href: "/hue/compare" },
		{ label: "Thực địa", href: "/hue/fieldwork" },
		{ label: "Bản sắc Huế", href: "/hue/heritage" },
	],
};

async function context(
	browser: import("@playwright/test").Browser,
	locale: "en" | "vi",
	width: number,
	height: number,
): Promise<{ context: BrowserContext; page: Page }> {
	const context = await browser.newContext({ viewport: { width, height } });
	await context.addCookies([
		{
			name: "ecom_locale",
			value: locale,
			domain: new URL(baseUrl).hostname,
			path: "/",
		},
	]);
	return { context, page: await context.newPage() };
}

function parseRgb(input: string): [number, number, number] {
	const match = input.match(/\d+(\.\d+)?/g);
	if (!match || match.length < 3) return [0, 0, 0];
	return [Number(match[0]), Number(match[1]), Number(match[2])];
}

function contrast(fg: string, bg: string): number {
	const luminance = (input: string) => {
		const [r, g, b] = parseRgb(input).map((value) => {
			const channel = value / 255;
			return channel <= 0.03928
				? channel / 12.92
				: ((channel + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	const a = luminance(fg);
	const b = luminance(bg);
	return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test("a. desktop bar exposes every public destination on the ink frame without clipping (EN and VI)", async ({
	browser,
}) => {
	for (const locale of ["en", "vi"] as const) {
		const { context: ctx, page } = await context(browser, locale, 1280, 900);
		await page.goto(`${baseUrl}/hue/atlas`);

		await expect(page.locator("header.site-header")).toHaveCSS(
			"background-color",
			inkFrame,
		);
		// One accessible navigation pattern: the bar is rendered, the sheet is not.
		const bar = page.locator(".site-nav--bar");
		const toggle = page.locator(".site-nav-toggle");
		await expect(bar).toBeVisible();
		expect(await toggle.boundingBox()).toBeNull();

		const expected = publicDestinations[locale];
		await expect(page.locator(".site-nav--bar .site-nav-link")).toHaveCount(
			expected.length,
		);
		for (const destination of expected) {
			const link = page.locator("header.site-header nav").getByRole("link", {
				name: destination.label,
				exact: true,
			});
			// Exactly one accessible copy in the header, and it is the real target.
			await expect(link).toHaveCount(1);
			await expect(link).toHaveAttribute("href", destination.href);
			await expect(link).toBeVisible();
			const clipped = await link.evaluate(
				(el) => el.scrollWidth > el.clientWidth + 1,
			);
			expect(clipped, `${destination.label} overflows its link`).toBe(false);
		}

		const geometry = await page.evaluate(() => {
			const rect = (el: Element) => el.getBoundingClientRect();
			const actions = document.querySelector(".site-header-actions");
			const links = Array.from(
				document.querySelectorAll<HTMLElement>(".site-nav--bar .site-nav-link"),
			);
			const actionRect = actions ? rect(actions) : null;
			const overlaps = actionRect
				? links
						.filter((link) => {
							const r = rect(link);
							return (
								r.left < actionRect.right &&
								r.right > actionRect.left &&
								r.top < actionRect.bottom &&
								r.bottom > actionRect.top
							);
						})
						.map((link) => link.textContent?.trim() ?? "")
				: [];
			return {
				overlaps,
				overflowX: document.documentElement.scrollWidth > window.innerWidth,
				offscreen: links.filter((link) => rect(link).right > window.innerWidth)
					.length,
			};
		});
		expect(geometry.overlaps).toEqual([]);
		expect(geometry.offscreen).toBe(0);
		expect(geometry.overflowX).toBe(false);

		// The active route is marked once and carries a visible on-ink rule.
		const current = page.locator(
			'.site-nav--bar .site-nav-link[aria-current="page"]',
		);
		await expect(current).toHaveCount(1);
		await expect(current).toHaveAttribute("href", "/hue/atlas");
		const activeState = await current.evaluate((el) => {
			const style = getComputedStyle(el);
			return {
				borderBottomWidth: Number.parseFloat(style.borderBottomWidth) || 0,
				borderBottomColor: style.borderBottomColor,
				color: style.color,
				background: style.backgroundColor,
			};
		});
		expect(activeState.borderBottomWidth).toBeGreaterThanOrEqual(2);
		expect(
			contrast(activeState.borderBottomColor, inkFrame),
		).toBeGreaterThanOrEqual(3);
		expect(
			contrast(activeState.color, activeState.background),
		).toBeGreaterThanOrEqual(4.5);

		// Language and inquiry actions stay reachable and unnamed on ink.
		await expect(
			page
				.locator("header")
				.getByRole("combobox", { name: /Language|Ngôn ngữ/ }),
		).toBeVisible();
		const cta = page.locator("header .btn-cta");
		await expect(cta).toBeVisible();
		const ctaHeight = await cta.evaluate(
			(el) => el.getBoundingClientRect().height,
		);
		expect(ctaHeight).toBeGreaterThanOrEqual(44);

		await ctx.close();
	}
});

// One test per breakpoint: each page load carries the software-GL map, so a
// single multi-viewport test would eat the whole per-test timeout.
for (const [locale, width, height] of [
	["vi", 820, 900],
	["en", 390, 844],
	["vi", 390, 844],
] as const) {
	test(`b. ${width}px (${locale}) replaces the clipped strip with a labelled disclosure holding every destination`, async ({
		browser,
	}) => {
		const { context: ctx, page } = await context(
			browser,
			locale,
			width,
			height,
		);
		await page.goto(`${baseUrl}/hue/atlas`);

		// The bar is gone at this breakpoint: nothing is silently scrolled away.
		expect(await page.locator(".site-nav--bar").boundingBox()).toBeNull();
		const toggle = page.locator(".site-nav-toggle");
		await expect(toggle).toBeVisible();
		const toggleBox = await toggle.boundingBox();
		expect(toggleBox?.height ?? 0).toBeGreaterThanOrEqual(44);
		// Native disclosure: a summary inside details, so the browser owns the
		// expanded/collapsed state instead of a hand-rolled menu button.
		await expect(toggle).toHaveJSProperty("tagName", "SUMMARY");
		await expect(page.locator("details.site-nav-disclosure")).toHaveCount(1);

		const expected = publicDestinations[locale];
		for (const destination of expected) {
			await expect(
				page
					.locator(".site-nav-disclosure")
					.getByRole("link", { name: new RegExp(`^${destination.label}`) }),
			).toHaveCount(0);
		}

		await toggle.focus();
		await page.keyboard.press("Enter");
		await expect(page.locator("details.site-nav-disclosure")).toHaveAttribute(
			"open",
			"",
		);
		for (const destination of expected) {
			const link = page.locator("header.site-header nav").getByRole("link", {
				name: new RegExp(`^${destination.label}`),
			});
			await expect(
				link,
				`${destination.label} missing from the sheet`,
			).toHaveCount(1);
			await expect(link).toBeVisible();
			await expect(link).toHaveAttribute("href", destination.href);
			const box = await link.boundingBox();
			expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
			expect(box?.width ?? 0).toBeLessThanOrEqual(width);
			const clipped = await link.evaluate(
				(el) => el.scrollWidth > el.clientWidth + 1,
			);
			expect(clipped, `${destination.label} is clipped in the sheet`).toBe(
				false,
			);
		}

		// The current route is spelled out, not left to colour alone.
		const current = page.locator(
			'details.site-nav-disclosure .site-nav-link[aria-current="page"]',
		);
		await expect(current).toHaveCount(1);
		await expect(
			page.locator("details.site-nav-disclosure .site-nav-link-state").first(),
		).toBeVisible();
		await expect(
			page.locator("details.site-nav-disclosure .site-nav-link-state").first(),
		).toHaveText(locale === "vi" ? "Hiện tại" : "Current");

		const actions = page.locator(".site-header-actions");
		await expect(actions.getByRole("combobox")).toBeVisible();
		await expect(page.locator("header .btn-cta")).toBeVisible();
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth > window.innerWidth,
			),
		).toBe(false);

		await ctx.close();
	});
}

test("c. the disclosure closes on Escape, returns focus, and closes when a destination is followed", async ({
	browser,
}) => {
	const { context: ctx, page } = await context(browser, "en", 390, 844);
	await page.goto(`${baseUrl}/hue/atlas`);

	const details = page.locator("details.site-nav-disclosure");
	const toggle = page.locator(".site-nav-toggle");
	await toggle.click();
	await expect(details).toHaveAttribute("open", "");

	await page.keyboard.press("Escape");
	await expect(details).not.toHaveAttribute("open", "");
	await expect(toggle).toBeFocused();

	await toggle.click();
	await page
		.locator("header")
		.getByRole("link", { name: /Huế heritage/ })
		.click();
	await expect(page).toHaveURL(/\/hue\/heritage$/);
	await expect(details).not.toHaveAttribute("open", "");

	await ctx.close();
});

test("d. switching locale keeps the header destinations reachable and translated", async ({
	browser,
}) => {
	const { context: ctx, page } = await context(browser, "vi", 390, 844);
	await page.goto(`${baseUrl}/hue/atlas`);
	await expect(page.locator("html")).toHaveAttribute("lang", "vi");

	await page.locator("header .locale-switcher select").selectOption("en");
	await expect(page.locator("html")).toHaveAttribute("lang", "en");
	await page.locator(".site-nav-toggle").click();
	for (const destination of publicDestinations.en) {
		await expect(
			page
				.locator(".site-nav-disclosure")
				.getByRole("link", { name: new RegExp(`^${destination.label}`) }),
		).toBeVisible();
	}
	await ctx.close();
});

test("e. ink-frame text and focus rings stay legible", async ({ browser }) => {
	const { context: ctx, page } = await context(browser, "en", 1280, 900);
	await page.goto(`${baseUrl}/hue/atlas`);

	const ink = await page.evaluate(() => {
		const header = document.querySelector("header.site-header");
		if (!header) return null;
		const bg = getComputedStyle(header).backgroundColor;
		const read = (selector: string) => {
			const el = header.querySelector(selector);
			return el ? getComputedStyle(el).color : null;
		};
		return {
			bg,
			brand: read(".site-brand"),
			link: read('.site-nav--bar .site-nav-link:not([aria-current="page"])'),
			active: read('.site-nav--bar .site-nav-link[aria-current="page"]'),
		};
	});
	expect(ink).not.toBeNull();
	if (!ink) return;
	expect(ink.bg).toBe(inkFrame);
	for (const [name, color] of Object.entries({
		brand: ink.brand,
		link: ink.link,
		active: ink.active,
	})) {
		expect(color, `${name} has no colour`).not.toBeNull();
		expect(
			contrast(color as string, ink.bg),
			`${name} on ink`,
		).toBeGreaterThanOrEqual(4.5);
	}

	await page.keyboard.press("Tab");
	await page.keyboard.press("Tab");
	await page.keyboard.press("Tab");
	const focus = await page.evaluate(() => {
		const el = document.activeElement as HTMLElement | null;
		if (!el) return null;
		const style = getComputedStyle(el);
		const inkBg = getComputedStyle(
			document.querySelector("header.site-header") as Element,
		).backgroundColor;
		return {
			outlineStyle: style.outlineStyle,
			outlineWidth: Number.parseFloat(style.outlineWidth) || 0,
			outlineColor: style.outlineColor,
			inkBg,
			inHeader: el.closest("header") !== null,
		};
	});
	expect(focus?.inHeader).toBe(true);
	expect(focus?.outlineStyle).toBe("solid");
	expect(focus?.outlineWidth ?? 0).toBeGreaterThanOrEqual(2);
	expect(
		contrast(focus?.outlineColor ?? inkFrame, focus?.inkBg ?? inkFrame),
	).toBeGreaterThanOrEqual(3);

	await ctx.close();
});

test("f. an on-demand catalogue keeps server rendering and switching back without a reload", async ({
	browser,
}) => {
	// ja is not part of the shell catalogue: the server sends its dictionary and
	// the client must hydrate that language instead of the English fallback.
	const ctx = await browser.newContext({
		viewport: { width: 1280, height: 900 },
	});
	await ctx.addCookies([
		{
			name: "ecom_locale",
			value: "ja",
			domain: new URL(baseUrl).hostname,
			path: "/",
		},
	]);
	const page = await ctx.newPage();
	const errors: string[] = [];
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	// A retained page, so the shell metadata and not a Huế tab title is compared.
	await page.goto(`${baseUrl}/credits`);

	await expect(page.locator("html")).toHaveAttribute("lang", "ja");
	await expect(page.locator(".site-brand")).toHaveText("フエ地図");
	await expect(page).toHaveTitle("フエ地図");

	await page.evaluate(() => {
		(window as Window & { stayedLoaded?: boolean }).stayedLoaded = true;
	});
	await page.locator("header .locale-switcher select").selectOption("vi");
	await expect(page.locator("html")).toHaveAttribute("lang", "vi");
	await expect(page).toHaveTitle("Bản đồ Huế");
	await expect(
		page.locator(".site-nav--bar .site-nav-link").first(),
	).toHaveText("Địa bàn");
	// vi ships with the shell, so the switch is local: no document reload.
	expect(
		await page.evaluate(
			() =>
				(window as Window & { stayedLoaded?: boolean }).stayedLoaded === true,
		),
	).toBe(true);

	// The on-demand catalogue also loads into a page that started in another
	// language, so the switcher never needs a reload either way.
	await page.locator("header .locale-switcher select").selectOption("ja");
	await expect(page.locator(".site-brand")).toHaveText("フエ地図");
	expect(errors).toEqual([]);

	await ctx.close();
});

test("g. desktop Back clears the pending tab and VI/EN refreshes cached page headings", async ({
	browser,
}) => {
	const { context: ctx, page } = await context(browser, "vi", 1366, 768);
	try {
		await page.goto(`${baseUrl}/hue/atlas`);
		const bar = page.locator(".site-nav--bar");
		await expect(page.locator("main h1")).toHaveText("Chọn địa bàn", {
			timeout: 30000,
		});
		await bar.locator('a[href="/hue/compare"]').click();
		await expect(page.locator("main h1")).toHaveText("So sánh mặt bằng", {
			timeout: 30000,
		});
		await page.goBack();
		await expect(page.locator("main h1")).toHaveText("Chọn địa bàn", {
			timeout: 30000,
		});
		await expect(page.locator(".site-nav-loading-bar")).toHaveCount(0);
		await expect(bar.locator("[data-optimistic]")).toHaveCount(0);
		for (const [locale, atlasTitle, compareTitle] of [
			["en", "Choose an area", "Compare sites"],
			["vi", "Chọn địa bàn", "So sánh mặt bằng"],
		] as const) {
			await page.locator("header .locale-switcher select").selectOption(locale);
			await expect(page.locator("html")).toHaveAttribute("lang", locale);
			await expect(page.locator("main h1")).toHaveText(atlasTitle, {
				timeout: 30000,
			});
			await bar.locator('a[href="/hue/compare"]').click();
			await expect(page.locator("main h1")).toHaveText(compareTitle, {
				timeout: 30000,
			});
			await bar.locator('a[href="/hue/atlas"]').click();
			await expect(page.locator("main h1")).toHaveText(atlasTitle, {
				timeout: 30000,
			});
		}
	} finally {
		await ctx.close();
	}
});

test("h. header height stays unified across routes and the shared footer carries provenance links", async ({
	browser,
}) => {
	const { context: desktopCtx, page: desktopPage } = await context(
		browser,
		"vi",
		1280,
		900,
	);
	try {
		const heights: number[] = [];
		for (const route of ["/hue", "/hue/atlas", "/credits"] as const) {
			await desktopPage.goto(`${baseUrl}${route}`);
			const header = desktopPage.locator("header.site-header");
			await expect(header).toBeVisible();
			const height = await header.evaluate(
				(el) => el.getBoundingClientRect().height,
			);
			expect(height, `${route} desktop header height`).toBeGreaterThanOrEqual(
				52,
			);
			expect(height, `${route} desktop header height`).toBeLessThanOrEqual(56);
			heights.push(height);

			const aiTrigger = desktopPage.locator(".site-ai-trigger");
			if (route === "/credits") {
				await expect(aiTrigger).toHaveCount(0);
			} else {
				await expect(aiTrigger).toBeVisible();
			}

			const footer = desktopPage.locator("footer.site-footer");
			await expect(footer).toBeVisible();
			await expect(footer.locator('a[href="/credits"]')).toBeVisible();
			await expect(footer.locator('a[href="/inquiries/status"]')).toBeVisible();
			await expect(
				footer.locator('a[href="/privacy/inquiries"]'),
			).toBeVisible();
		}
		expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
	} finally {
		await desktopCtx.close();
	}

	const { context: mobileCtx, page: mobilePage } = await context(
		browser,
		"vi",
		390,
		844,
	);
	try {
		const mobileHeights: number[] = [];
		for (const route of ["/hue", "/hue/atlas", "/credits"] as const) {
			await mobilePage.goto(`${baseUrl}${route}`);
			const header = mobilePage.locator("header.site-header");
			await expect(header).toBeVisible();
			const height = await header.evaluate(
				(el) => el.getBoundingClientRect().height,
			);
			mobileHeights.push(height);
			expect(
				await mobilePage.evaluate(
					() => document.documentElement.scrollWidth - window.innerWidth,
				),
				`${route} mobile overflow`,
			).toBeLessThanOrEqual(0);
		}
		expect(
			Math.max(...mobileHeights) - Math.min(...mobileHeights),
		).toBeLessThanOrEqual(1);
	} finally {
		await mobileCtx.close();
	}
});
