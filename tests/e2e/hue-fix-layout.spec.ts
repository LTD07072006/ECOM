import { type Browser, expect, type Page, test } from "@playwright/test";

/**
 * Huế `/hue` — the six live-review fixes, measured on the real page.
 *
 * FIX-01 the comparison column and the ranking pane; FIX-02 the map height, the
 * one left dock, the chip row and the tools corner; FIX-05 the pinned place
 * card; FIX-06 the automatic route, the eager first screenful of photographs and
 * the 800 ms budget of `So sánh 3 quán mẫu`. FIX-03 and FIX-04 live in
 * `wemap-map.ts`/`hue-basemap.ts` and are measured by their own worker.
 *
 * Every number here is the one the review sheet names, so a regression fails on
 * the figure rather than on a screenshot. The only interception is the routing
 * endpoint, answered locally: an acceptance run never spends a provider call and
 * never leaves this machine.
 */

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

/** The reviewed deep link: Phường An Cựu (19815) at 1366×768. */
const reviewed = "/hue?sel=wards:19815";
/** A published café with no Wikimedia file: its cover is the sector sketch. */
const cafeLink = "/hue?sel=pois:node%2F12620728401";
/** Chùa Huyền Không Sơn Thượng: a published sight, so it has a real cover. */
const sightLink = "/hue?sel=pois:node%2F5614454822&radius=5";

const desktop = { width: 1366, height: 768 };
const large = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };

const routeFixture = {
	mode: "live",
	destinationId: "node/5614454822",
	originId: "truong-tien",
	origin: [107.5795, 16.4697],
	destination: [107.49381, 16.45083],
	distanceMeters: 10_400,
	durationSeconds: 1_320,
	geometry: {
		type: "LineString",
		coordinates: [
			[107.5795, 16.4697],
			[107.54, 16.46],
			[107.49381, 16.45083],
		],
	},
	estimate: false,
	provider: "wemap",
	externalUrl: "https://www.google.com/maps/dir/?api=1",
};

type Rect = { x: number; y: number; width: number; height: number };

/** A fresh context at one viewport with the Vietnamese locale cookie. */
async function contextAt(
	browser: Browser,
	size: { width: number; height: number },
) {
	const context = await browser.newContext({ viewport: size });
	await context.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	return context;
}

/** Wait until the board is drawable: a canvas exists and the chip row is live. */
async function openHue(page: Page, path: string) {
	await page.goto(`${base}${path}`, {
		waitUntil: "domcontentloaded",
		timeout: 120_000,
	});
	await expect(page.locator(".hue-map canvas")).toHaveCount(1, {
		timeout: 120_000,
	});
	await expect(
		page.locator('.hue-search-chips button[data-chip="cafe"]'),
	).toBeEnabled({ timeout: 120_000 });
}

const rectOf = (page: Page, selector: string) =>
	page.evaluate((value): Rect | null => {
		const element = document.querySelector(value);
		if (!element) return null;
		const box = element.getBoundingClientRect();
		return { x: box.x, y: box.y, width: box.width, height: box.height };
	}, selector);

const overlaps = (a: Rect, b: Rect) =>
	a.x < b.x + b.width &&
	b.x < a.x + a.width &&
	a.y < b.y + b.height &&
	b.y < a.y + a.height;

/* -------------------------------------------------------------- FIX-01 */

test("FIX-01 · the comparison column and the ranking pane sit level", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	for (const [name, size] of [
		["1366×768", desktop],
		["1440×900", large],
	] as const) {
		const context = await contextAt(browser, size);
		const page = await context.newPage();
		await openHue(page, reviewed);

		await page.locator(".hue-compare").scrollIntoViewIfNeeded();
		const panes = page.locator(".hue-compare-pane");
		await expect(panes).toHaveCount(2);

		const left = await panes.nth(0).boundingBox();
		const right = await panes.nth(1).boundingBox();
		expect(left, `${name}: the comparison pane is drawn`).not.toBeNull();
		expect(right, `${name}: the ranking pane is drawn`).not.toBeNull();
		if (left && right)
			expect(
				Math.abs(right.height - left.height),
				`${name}: the two panes are within 320 px of each other`,
			).toBeLessThanOrEqual(320);

		// The ranking scrolls inside its own frame: nothing like the 1 412 px
		// un-scrolled table that produced the 631 × 1 156 px hole.
		const frame = await page
			.locator(".hue-compare-pane:last-child .hue-compare-scroll")
			.evaluate((element) => ({
				client: element.clientHeight,
				scroll: element.scrollHeight,
			}));
		expect(
			frame.client,
			`${name}: the ranking frame is capped`,
		).toBeLessThanOrEqual(520);
		expect(
			frame.scroll,
			`${name}: the 40-row ranking still scrolls inside the frame`,
		).toBeGreaterThan(frame.client);

		// FIX-01 second half: the 0/5 state is one press away from three wards.
		await expect(page.locator(".hue-compare-pane").first()).toContainText(
			"0/5 địa bàn đang so sánh",
		);
		await page
			.getByRole("button", {
				name: "So sánh nhanh 3 phường lõi (Thuận Hóa · Phú Xuân · An Cựu)",
			})
			.click();
		await expect(page.locator(".hue-compare-pane").first()).toContainText(
			"3/5 địa bàn đang so sánh",
		);
		for (const ward of ["Thuận Hóa", "Phú Xuân", "An Cựu"])
			await expect(page.locator(".hue-compare-chips")).toContainText(ward);

		await context.close();
	}
});

/* -------------------------------------------------------------- FIX-02 */

test("FIX-02 · a 500 px canvas, whole chips and no overlay stacking", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const context = await contextAt(browser, desktop);
	const page = await context.newPage();
	await openHue(page, reviewed);

	// The canvas, not the stage: 406.4 px before the fix.
	const map = await rectOf(page, ".hue-map");
	expect(map).not.toBeNull();
	expect(
		map?.height ?? 0,
		"the map canvas is at least 500 px tall",
	).toBeGreaterThanOrEqual(500);

	// No chip is cut and the strip never scrolls sideways: `Doanh nghiệp (968)`
	// used to be clipped by the row's own overflow.
	const chips = await page.locator(".hue-search-chips").evaluate((element) => ({
		clientWidth: element.clientWidth,
		scrollWidth: element.scrollWidth,
	}));
	expect(chips.scrollWidth).toBeLessThanOrEqual(chips.clientWidth);
	const chipBoxes = await page
		.locator(".hue-search-chips button")
		.evaluateAll((buttons) =>
			buttons.map((button) => {
				const box = button.getBoundingClientRect();
				return {
					label: button.textContent ?? "",
					cut: button.scrollWidth > button.clientWidth,
					box: { x: box.x, y: box.y, width: box.width, height: box.height },
				};
			}),
		);
	expect(chipBoxes.length).toBe(5);
	for (const chip of chipBoxes)
		expect(chip.cut, `chip "${chip.label}" is not clipped`).toBe(false);
	const row = await rectOf(page, ".hue-search-chips");
	if (row)
		for (const chip of chipBoxes) {
			expect(chip.box.x).toBeGreaterThanOrEqual(row.x - 1);
			expect(chip.box.x + chip.box.width).toBeLessThanOrEqual(
				row.x + row.width + 1,
			);
		}

	// The tools button clears the basemap logo corner and the mode strip.
	const toolsSummary = await rectOf(page, ".hue-toolbox > summary");
	const modes = await rectOf(page, ".hue-map-modes");
	expect(toolsSummary).not.toBeNull();
	if (toolsSummary) {
		expect(
			(map?.y ?? 0) +
				(map?.height ?? 0) -
				(toolsSummary.y + toolsSummary.height),
			"the tools button sits at least 44 px above the canvas bottom edge",
		).toBeGreaterThanOrEqual(44);
		const logo = await page.evaluate((): Rect | null => {
			const element = document.querySelector(
				'[class*="ctrl-logo"], a[href*="wemap"], a[href*="mapbox"]',
			);
			if (!element) return null;
			const box = element.getBoundingClientRect();
			return { x: box.x, y: box.y, width: box.width, height: box.height };
		});
		if (logo)
			expect(
				overlaps(toolsSummary, logo),
				"the tools button clears the logo",
			).toBe(false);
	}
	if (modes && toolsSummary)
		expect(
			overlaps(modes, toolsSummary),
			"the basemap strip stays above the tools button",
		).toBe(false);

	await context.close();
});

test("FIX-02 · directions take the place card's dock, not a second panel", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const context = await contextAt(browser, desktop);
	const page = await context.newPage();
	await page.route("**/api/hue/route", (route) =>
		route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({ data: routeFixture }),
		}),
	);
	await openHue(page, sightLink);

	const card = await rectOf(page, ".hue-detail");
	expect(card, "the place card is drawn for the deep link").not.toBeNull();

	await page
		.locator(".hue-place-actions")
		.getByRole("button", { name: "Chỉ đường", exact: true })
		.click();
	const panel = page.locator(".hue-directions");
	await expect(panel).toBeVisible();
	await expect(page.locator(".hue-directions-result")).toHaveClass(/is-live/, {
		timeout: 30_000,
	});

	// One dock, not two: the card made way for the panel.
	await expect(page.locator(".hue-detail")).toHaveCount(0);
	const dock = await rectOf(page, ".hue-dock");
	expect(dock).not.toBeNull();
	expect(
		(dock?.width ?? 0) /
			(await page
				.locator(".hue-map")
				.evaluate((element) => element.clientWidth)),
		"the dock takes at most 40 % of the canvas width",
	).toBeLessThanOrEqual(0.4);

	// The close button is the top hit target, never something painted over it.
	const closeHits = await page.evaluate(() => {
		const close = document.querySelector<HTMLElement>(".hue-directions-close");
		if (!close) return false;
		const box = close.getBoundingClientRect();
		const hit = document.elementFromPoint(
			box.x + box.width / 2,
			box.y + box.height / 2,
		);
		return Boolean(hit && close.contains(hit));
	});
	expect(closeHits, "the × is clickable through elementFromPoint").toBe(true);

	// Leaving the map for another mode closes the panel instead of leaving it
	// stuck over the new view.
	await page
		.getByRole("button", { name: "Chấm vị trí", exact: true })
		.first()
		.click();
	await expect(page.locator(".hue-directions")).toHaveCount(0);
	await expect(page.locator("#hue-fieldwork")).toBeVisible();

	await context.close();
});

test("FIX-02 · the phone's search pill, tools panel and chips keep their corners", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const context = await contextAt(browser, phone);
	const page = await context.newPage();
	await openHue(page, reviewed);

	// Restoring the selected ward scrolls the stage. Compare both boxes in one frame.
	const [pill, summary] = await page.evaluate(() =>
		[".hue-search-pill", ".hue-toolbox > summary"].map(
			(selector) =>
				document.querySelector(selector)?.getBoundingClientRect().toJSON() ??
				null,
		),
	);
	expect(pill).not.toBeNull();
	expect(summary).not.toBeNull();
	if (pill && summary)
		expect(
			overlaps(pill, summary),
			"the search pill and the closed tools button never overlap",
		).toBe(false);

	const chips = await page.locator(".hue-search-chips").evaluate((element) => ({
		clientWidth: element.clientWidth,
		scrollWidth: element.scrollWidth,
	}));
	expect(chips.scrollWidth).toBeLessThanOrEqual(chips.clientWidth);

	// An open tools panel stops under the search instead of eating the ~24 px
	// the review measured on the phone.
	await page.locator(".hue-toolbox > summary").click();
	const opened = await rectOf(page, ".hue-tools-panel");
	const search = await rectOf(page, ".hue-search");
	expect(opened).not.toBeNull();
	if (opened && search)
		expect(
			overlaps(opened, search),
			"the open tools panel stays clear of the search box",
		).toBe(false);

	await context.close();
});

/* -------------------------------------------------------------- FIX-05 */

test("FIX-05 · a café without a photograph shows the sketch, actions included", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const context = await contextAt(browser, desktop);
	const page = await context.newPage();
	await openHue(page, cafeLink);
	await expect(page.locator(".hue-detail")).toContainText("Ca Phe Che Nong");

	const card = page.locator(".hue-detail");
	await expect(card).toHaveAttribute("data-filled", "true");

	// No local WebP: the sector sketch is drawn at once, so no cover ever waits on
	// an image that will not come.
	await expect(card.locator(".hue-place-cover svg")).toHaveCount(1);
	await expect(card.locator(".hue-place-cover img")).toHaveCount(0);

	// The head is pinned: the body has not scrolled and every quick action is a
	// real hit target inside the card.
	const bodyScroll = await page
		.locator("#hue-detail-body")
		.evaluate((element) => element.scrollTop);
	expect(bodyScroll, "the card opens at the top of its body").toBe(0);
	const actions = await page.evaluate(() => {
		const card = document.querySelector(".hue-detail");
		if (!card) return [];
		const box = card.getBoundingClientRect();
		return [
			...card.querySelectorAll(
				".hue-place-actions button, .hue-place-actions a",
			),
		].map((action) => {
			const rect = action.getBoundingClientRect();
			const hit = document.elementFromPoint(
				rect.x + rect.width / 2,
				rect.y + rect.height / 2,
			);
			return {
				label: (action.textContent ?? "").trim(),
				inside: rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1,
				clickable: Boolean(hit && action.contains(hit)),
			};
		});
	});
	expect(actions.length).toBeGreaterThanOrEqual(4);
	for (const action of actions) {
		expect(action.inside, `"${action.label}" sits inside the card`).toBe(true);
		expect(action.clickable, `"${action.label}" is not covered`).toBe(true);
	}

	const cover = await rectOf(page, ".hue-place-cover");
	// QA-01: the cover is readable — 108 px for a sector card with its caption on
	// screen — instead of the 54 px the review measured.
	expect(cover?.height ?? 0, "the cover is readable").toBeGreaterThanOrEqual(
		108,
	);
	expect(cover?.height).toBeLessThanOrEqual(121);
	await expect(card.locator(".hue-place-cover figcaption")).toBeVisible();

	await context.close();
});

/* -------------------------------------------------------------- FIX-06 */

test("FIX-06 · a route estimate offers a retry without losing the destination", async ({
	browser,
}) => {
	const context = await contextAt(browser, desktop);
	const page = await context.newPage();
	const requests: string[] = [];
	await page.route("**/api/hue/route", async (route) => {
		requests.push(route.request().postData() ?? "");
		await route.fulfill({
			json: {
				data:
					requests.length === 1
						? {
								...routeFixture,
								estimate: true,
								mode: "estimate",
								provider: "local",
							}
						: routeFixture,
			},
		});
	});
	await openHue(page, sightLink);
	await page
		.locator(".hue-place-actions")
		.getByRole("button", { name: "Chỉ đường", exact: true })
		.click();
	await expect(page.locator(".hue-directions-result")).toHaveClass(
		/is-estimate/,
	);
	await page
		.locator(".hue-directions")
		.getByRole("button", { name: "Thử lại" })
		.click();
	await expect(page.locator(".hue-directions-result")).toHaveClass(/is-live/);
	expect(requests).toHaveLength(2);
	expect(requests[1]).toBe(requests[0]);
	await context.close();
});

test("FIX-06 · opening directions asks once, and a picked origin needs consent", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const context = await contextAt(browser, desktop);
	const page = await context.newPage();
	const bodies: string[] = [];
	await page.route("**/api/hue/route", async (route) => {
		bodies.push(route.request().postData() ?? "");
		await route.fulfill({
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({ data: routeFixture }),
		});
	});
	await openHue(page, sightLink);
	await page
		.locator(".hue-place-actions")
		.getByRole("button", { name: "Chỉ đường", exact: true })
		.click();
	await expect(page.locator(".hue-directions-result")).toHaveClass(/is-live/, {
		timeout: 30_000,
	});

	// Opening the panel is the only thing that asked: one request, a published
	// destination id and the public default preset, never a coordinate.
	expect(bodies).toHaveLength(1);
	const first = JSON.parse(bodies[0]) as Record<string, unknown>;
	expect(Object.keys(first).sort()).toEqual(["destinationId", "originId"]);
	expect(first.originId).toBe("truong-tien");

	// Picking a point on the map adds no request at all: a custom origin only
	// leaves after the consent box is ticked and the button pressed.
	await page.getByRole("button", { name: "Chấm một điểm trên bản đồ" }).click();
	const canvas = await rectOf(page, ".hue-map canvas");
	expect(canvas).not.toBeNull();
	if (canvas)
		await page.mouse.click(
			canvas.x + canvas.width / 2,
			canvas.y + canvas.height / 2,
		);
	await expect(
		page.getByRole("radio", { name: "Điểm bạn đã chọn trên bản đồ" }),
	).toBeDisabled();
	expect(
		bodies,
		"a picked point never leaves the browser unprompted",
	).toHaveLength(1);

	await context.close();
});

test("FIX-06 · the first screenful of sight photographs is already fetched", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const context = await contextAt(browser, desktop);
	const page = await context.newPage();
	await openHue(page, reviewed);
	await page.getByRole("button", { name: "Khám phá Huế", exact: true }).click();
	await expect(page.locator("#hue-fieldwork")).toBeVisible();

	const photos = page.locator(".hue-sight img");
	await expect(photos).toHaveCount(20);
	const loading = await photos.evaluateAll((images) =>
		images.map((image) => image.getAttribute("loading")),
	);
	expect(loading.slice(0, 8).every((value) => value === "eager")).toBe(true);
	expect(loading.slice(8).every((value) => value === "lazy")).toBe(true);

	// The first screenful is decoded without scrolling it into view: no grey box
	// on the way down.
	await expect
		.poll(
			() =>
				photos.first().evaluate((element) => {
					const photo = element as HTMLImageElement;
					return photo.complete ? photo.naturalWidth : 0;
				}),
			{ message: "the first sight photograph decodes unasked" },
		)
		.toBeGreaterThan(0);

	await context.close();
});

test("FIX-06 · `So sánh 3 quán mẫu` scores three sites inside 800 ms", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const context = await contextAt(browser, desktop);
	const page = await context.newPage();
	await openHue(page, reviewed);
	await page
		.getByRole("button", { name: "Chấm vị trí", exact: true })
		.first()
		.click();
	await expect(page.locator("#hue-fieldwork")).toBeVisible();

	const preset = page.getByRole("button", { name: "So sánh 3 quán mẫu" });
	await expect(preset).toBeVisible();
	await preset.scrollIntoViewIfNeeded();

	const started = await page.evaluate(() => performance.now());
	await preset.click();
	// The board is complete when the score row holds three real figures.
	await expect(page.locator(".hue-site-total td")).toHaveCount(3, {
		timeout: 30_000,
	});
	const drawn = await page
		.locator(".hue-site-total td")
		.evaluateAll((cells) =>
			cells.map((cell) => (cell.textContent ?? "").trim()),
		);
	for (const value of drawn) expect(value).not.toBe("—");
	await expect(
		page.locator(".hue-chart-radar svg").first(),
		"the radar is redrawn with the new columns",
	).toBeVisible({ timeout: 30_000 });
	const elapsed = await page.evaluate(
		(since) => performance.now() - since,
		started,
	);
	// The map source rebuild the review also measured is the SDK source split's
	// own slice; this budget is the whole press, so a slow rebuild still fails
	// here and points at that work rather than being hidden.
	expect(
		elapsed,
		"the press repaints the table and radar in under 800 ms",
	).toBeLessThan(800);

	await context.close();
});
