import { expect, type Page, test } from "@playwright/test";

/**
 * Huế workspace viewport contract (HUE-16).
 *
 * The map is the primary surface, so the rail has to earn its first screen: on
 * a 1366×768 laptop the six layer switches must be reachable without scrolling,
 * the search placeholder must fit in either language, and the floating map
 * tools must never sit on the credits or the basemap logo. Below 60rem the
 * bottom sheet keeps its drag gesture and the selection card keeps its facts.
 */

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

const desktop = { width: 1366, height: 768 };
const mobile = { width: 390, height: 844 };

/** The six map layers, in the order the rail lists them. */
const layerOrder = [
	"city",
	"wards",
	"roads",
	"pois",
	"population",
	"companies",
];

/** The layer switches only: the ward bin toggles reuse the same class. */
const layerRows = (page: Page) =>
	page
		.locator("details:has(#hue-layers-heading) .hue-toggles")
		.first()
		.locator(".hue-toggle");

async function openHue(page: Page, path = "/hue", locale = "vi") {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: locale, url: base }]);
	await page.goto(`${base}${path}`);
	await expect(layerRows(page)).toHaveCount(layerOrder.length);
}

type Rect = { x: number; y: number; width: number; height: number };

/** Boxes intersect by more than half a pixel on both axes. */
function overlaps(a: Rect | null, b: Rect | null) {
	if (!a || !b) return false;
	const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
	const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
	return across > 0.5 && down > 0.5;
}

/**
 * Drag the sheet handle by `dy` pixels (negative is up). The sheet animates its
 * block-size, so the pointer has to move in paced steps: a burst of synthetic
 * moves would outrun the transition and snap from a stale height.
 */
async function dragSheet(page: Page, dy: number) {
	const handle = page.locator(".hue-sheet-handle");
	await expect(handle).toBeVisible();
	const box = await handle.boundingBox();
	expect(box).not.toBeNull();
	const x = (box?.x ?? 0) + (box?.width ?? 0) / 2;
	const y = (box?.y ?? 0) + (box?.height ?? 0) / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	for (let step = 1; step <= 8; step++) {
		await page.mouse.move(x, y + (dy * step) / 8);
		await page.waitForTimeout(80);
	}
	await page.mouse.up();
	await page.waitForTimeout(400);
}

/** Vendor basemap logos inside the map box (inline credits moved to /credits). */
async function creditBoxes(page: Page) {
	await expect(page.locator(".hue-map .hue-map-credits")).toHaveCount(0);
	const logos = page.locator(
		".hue-map .mapboxgl-ctrl-logo, .hue-map .maplibregl-ctrl-logo, .hue-map [class*='ctrl-logo']",
	);
	const boxes: { label: string; box: Rect | null }[] = [];
	for (let i = 0; i < (await logos.count()); i++) {
		const logo = logos.nth(i);
		if (await logo.isVisible())
			boxes.push({ label: "logo", box: await logo.boundingBox() });
	}
	for (const selector of [".hue-readout", ".hue-route-tools"]) {
		const control = await page.locator(selector).boundingBox();
		for (const { label, box } of boxes)
			expect(overlaps(control, box), `${selector} covers ${label}`).toBe(false);
	}
	return boxes;
}

test("mobile filter disclosure hides and restores its panels", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await openHue(page);
	const toggle = page.locator(".hue-rail-fold");
	// Spec §2.2: the six switches start folded behind one button, on a phone too.
	await expect(toggle).toHaveAttribute("aria-expanded", "false");
	await expect(layerRows(page).first()).toBeHidden();
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-expanded", "true");
	await expect(layerRows(page).first()).toBeVisible();
	await toggle.click();
	await expect(layerRows(page).first()).toBeHidden();
});

test.describe("Huế desktop 1366x768", () => {
	test.use({ viewport: desktop });

	test("one 32 px switch opens the six layers above the fold", async ({
		page,
	}) => {
		await openHue(page);
		// Folded by default: the canvas owns the first screen.
		const toggle = page.locator(".hue-rail-fold");
		await expect(toggle).toHaveAttribute("aria-expanded", "false");
		await toggle.click();
		for (const layer of layerOrder) {
			const row = layerRows(page).nth(layerOrder.indexOf(layer));
			await expect(row).toBeInViewport({ ratio: 1 });
			await expect(row.locator('input[type="checkbox"]')).toBeVisible();
		}
		// The popover is the scroll container: the switches must be in view even
		// at scrollTop 0, which is what "above the fold" means here.
		const body = page.locator(".hue-rail-body");
		expect(await body.evaluate((el) => el.scrollTop)).toBe(0);
		const lastRow = await layerRows(page)
			.nth(layerOrder.length - 1)
			.boundingBox();
		expect(lastRow).not.toBeNull();
		expect((lastRow?.y ?? 0) + (lastRow?.height ?? 0)).toBeLessThanOrEqual(
			desktop.height,
		);
	});

	for (const locale of ["vi", "en"] as const) {
		test(`the ${locale} search placeholder fits the field`, async ({
			page,
		}) => {
			await openHue(page, "/hue", locale);
			const field = page.locator("#hue-search").first();
			await expect(field).toBeVisible();
			const measured = await field.evaluate((el) => {
				const input = el as HTMLInputElement;
				const style = getComputedStyle(input);
				const canvas = document.createElement("canvas").getContext("2d");
				if (!canvas) throw new Error("No 2D canvas context");
				canvas.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
				const inner =
					input.clientWidth -
					Number.parseFloat(style.paddingInlineStart) -
					Number.parseFloat(style.paddingInlineEnd);
				return {
					placeholder: input.placeholder,
					textWidth: canvas.measureText(input.placeholder).width,
					space: inner,
				};
			});
			expect(measured.placeholder.length).toBeGreaterThan(10);
			expect(measured.textWidth).toBeLessThanOrEqual(measured.space);
		});
	}

	test("the map tools never cover the credits or the basemap logo", async ({
		page,
	}) => {
		await openHue(page);
		await expect(
			page.locator(".hue-map .maplibregl-ctrl-logo").first(),
		).toBeVisible({
			timeout: 20_000,
		});
		const credits = await creditBoxes(page);
		expect(
			credits.filter((item) => item.label === "logo").length,
		).toBeGreaterThan(0);
		await expect(
			page.locator('footer.site-footer a[href="/credits"]'),
		).toBeAttached();
		const summary = page.locator(".hue-toolbox > summary");
		for (const { label, box } of credits)
			expect(
				overlaps(await summary.boundingBox(), box),
				`closed tools summary covers ${label}`,
			).toBe(false);

		await summary.click();
		const panel = page.locator(".hue-tools-panel");
		await expect(panel).toBeVisible();
		for (const { label, box } of credits)
			expect(
				overlaps(await panel.boundingBox(), box),
				`open tools panel covers ${label}`,
			).toBe(false);
		// The panel still has to hold its own readout: no silent collapse to nothing.
		const panelBox = await panel.boundingBox();
		expect(panelBox?.height ?? 0).toBeGreaterThan(120);

		/* BUG-05: the open panel owns the corner above the basemap strip, and
		   stops short of the search box. */
		for (const selector of [
			".hue-map-modes",
			".hue-search",
			".maplibregl-ctrl-scale",
			".mapboxgl-ctrl-scale",
		]) {
			for (const control of await page.locator(selector).all()) {
				expect(
					overlaps(panelBox, await control.boundingBox()),
					`open tools panel covers ${selector}`,
				).toBe(false);
			}
		}
	});

	/* BUG-04: the floating AI launcher never covers the tour's stop button. */
	test("the AI launcher steps aside while the tour runs", async ({ page }) => {
		await openHue(page);
		const start = page.locator(".hue-story-tour-start");
		await expect(start).toBeEnabled();
		const launcher = page.locator(".site-header .site-ai-trigger");
		await expect(page.getByTestId("hue-ai-launcher")).toBeHidden();
		await expect(launcher).toBeVisible();
		expect(
			overlaps(await launcher.boundingBox(), await start.boundingBox()),
			"the launcher covers the tour start button",
		).toBe(false);

		await start.click();
		const stop = page.locator(".hue-story-tour-stop");
		await expect(stop).toBeVisible();
		await expect(page.getByTestId("hue-ai-launcher")).toBeHidden();
		await expect(
			page.locator(".hue-page .site-ai-trigger, .site-header .site-ai-trigger"),
		).toBeVisible();

		expect(
			await stop.evaluate((button) => {
				const rect = button.getBoundingClientRect();
				return button.contains(
					document.elementFromPoint(
						rect.x + rect.width / 2,
						rect.y + rect.height / 2,
					),
				);
			}),
		).toBe(true);
		await stop.click();
		await expect(launcher).toBeVisible();
	});

	/* BUG-04: the coordinate bar's copy buttons stay clear of the launcher. */
	test("the AI launcher clears the coordinate readout", async ({ page }) => {
		await openHue(page);
		const launcher = page.locator(".site-header .site-ai-trigger");
		const geojson = page.locator(".hue-readout-copy-geojson");
		await expect(geojson).toBeVisible();
		await expect(launcher).toBeVisible();
		for (const y of [0, 50, 110, 145]) {
			await page.evaluate(
				(top) => window.scrollTo({ top, behavior: "instant" }),
				y,
			);
			for (const control of [geojson, page.locator(".hue-story-tour-start")]) {
				await expect
					.poll(
						async () =>
							overlaps(
								await launcher.boundingBox(),
								await control.boundingBox(),
							),
						{ message: `AI covers a map action at scrollY=${y}` },
					)
					.toBe(false);
			}
		}
	});
});

test.describe("Huế mobile 390x844", () => {
	test.use({ viewport: mobile });

	test("the selection sheet keeps its drag gesture and the company facts", async ({
		page,
	}) => {
		test.slow();
		await openHue(page, "/hue?sel=companies:node/14305328588");
		const sheet = page.locator(".hue-detail");
		await expect(sheet).toHaveAttribute("data-filled", "true");
		// A deep-linked selection opens its card immediately rather than collapsed.
		await expect(sheet).toHaveAttribute("data-sheet", "half");
		await expect(sheet.locator(".hue-detail-glance")).toBeVisible();
		await expect(sheet.locator(".hue-focus")).toContainText(/Mỹ Hoàng/i);

		const before = await sheet.boundingBox();
		await dragSheet(page, -280);
		await expect(sheet).toHaveAttribute("data-sheet", "full");
		const after = await sheet.boundingBox();
		expect(after?.height ?? 0).toBeGreaterThan((before?.height ?? 0) + 40);
		await expect(sheet.locator(".hue-detail-body")).toBeVisible();
		await expect(sheet.locator(".hue-detail-body")).not.toBeEmpty();

		// Dragging back down collapses it again, so the gesture is two-way.
		await dragSheet(page, 480);
		await expect(sheet).toHaveAttribute("data-sheet", "collapsed");
	});

	test("a POI keeps its detail card", async ({ page }) => {
		test.slow();
		await openHue(page, "/hue?sel=pois:node/13105367686");
		const sheet = page.locator(".hue-detail");
		await expect(sheet).toHaveAttribute("data-filled", "true");
		await expect(sheet.locator(".hue-focus")).toBeVisible();
		await expect(sheet.locator(".hue-detail-bar")).toContainText(/\S/);
	});

	test("the map tools stay clear of the credits and the basemap logo", async ({
		page,
	}) => {
		await openHue(page);
		await expect(page.locator(".hue-map .maplibregl-ctrl-logo")).toBeVisible({
			timeout: 20000,
		});
		const summary = page.locator(".hue-toolbox > summary");
		await expect(summary).toBeVisible();
		await summary.click();
		const panel = page.locator(".hue-tools-panel");
		await expect(panel).toBeVisible();
		const boxes = await creditBoxes(page);
		expect(boxes.length).toBeGreaterThan(0);
		for (const { label, box } of boxes)
			expect(
				overlaps(await panel.boundingBox(), box),
				`open tools panel covers ${label}`,
			).toBe(false);
	});
});

test.describe("Huế language default", () => {
	test("a first visit opens in Vietnamese", async ({ page }) => {
		await page.setViewportSize(desktop);
		await page.goto(`${base}/hue`);
		await expect(page.locator(".hue-page")).toHaveAttribute("lang", "vi");
		await expect(page.locator("#hue-search").first()).toHaveAttribute(
			"placeholder",
			/Phú Xuân/,
		);
	});

	test("an explicit English preference still wins", async ({ page }) => {
		await page.setViewportSize(desktop);
		await page
			.context()
			.addCookies([{ name: "ecom_locale", value: "en", url: base }]);
		await page.goto(`${base}/hue`);
		await expect(page.locator(".hue-page")).toHaveAttribute("lang", "en");
		await expect(page.locator("#hue-search").first()).toHaveAttribute(
			"placeholder",
			/coffee/,
		);
	});

	test("the lang query parameter still overrides the route default", async ({
		page,
	}) => {
		await page.goto(`${base}/hue?lang=en`);
		await expect(page.locator(".hue-page")).toHaveAttribute("lang", "en");
	});

	test("other routes keep their own default", async ({ page }) => {
		await page.goto(`${base}/credits`);
		await expect(page.locator("html")).toHaveAttribute("lang", "en");
	});
});
