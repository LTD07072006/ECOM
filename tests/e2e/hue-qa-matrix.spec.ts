import {
	type Browser,
	type BrowserContext,
	expect,
	type Page,
	test,
} from "@playwright/test";

/**
 * QA-01 … QA-09 of the six-tab Huế review, measured on the real pages at
 * 1366×768 in Vietnamese, plus one 390×844 English smoke pass over all six tabs.
 *
 * Every assertion is one the review's acceptance sheet names, read from the DOM,
 * the composited map canvas or a decode, so a regression fails on a figure and
 * not on a screenshot. Latency budgets are deliberately absent: they belong to
 * the integrated run that owns the WebGL timing, and a load-dependent
 * millisecond figure here would only flake.
 *
 * Nothing leaves this machine and no provider is ever asked: every non-local
 * request is aborted, and the two paid seams (`/api/hue/route`,
 * `/api/hue/study-ai`) are answered locally or asserted to stay at zero.
 *
 * Coverage map
 * - QA-01 the place-card cover is a real media band (≥ 108 px photograph,
 *   ≥ 96 px sector sketch), its caption is visible, and all six actions stay
 *   inside the card as real hit targets.
 * - QA-02 switching company clears the `Quét 5 km` pressed state, and opening
 *   `Chỉ đường` from a scrolled card puts the dock back at its top with both
 *   `← Quay lại thẻ` and `×` below the chip row.
 * - QA-03 the dark city-wide basemap keeps the 40 ward boundaries readable
 *   (canvas pixels), and a straight-line answer is still labelled as one.
 * - QA-04 (function only; timing is the integrated run's) `1 km → 500 m` shrinks
 *   the in-circle counts and redraws the radar, and the first eight sight
 *   photographs decode without being scrolled into view.
 * - QA-05 `/hue/fieldwork` stacks `Đầu bắc · A` over `Đầu nam · B`, each at
 *   least 280 px wide inside the 395 px panel, under 900 px of table.
 * - QA-06 `/hue/compare` explains or reconciles the competitor figures and
 *   offers the roads call to action where the radar would draw, and
 *   `/hue/customers` counts `Trường học` the same way twice while its map fills
 *   its frame before any centre is chosen.
 * - QA-07 clicking a ward name in `Bảng đơn vị` puts it into `Địa bàn đang chọn`.
 * - QA-08 typing without consent never leaves `Hỏi` unlocked and unlabelled.
 * - QA-09 no `Làng Hué` in the DOM, the planned-date input clears its label, and
 *   the basemap strip keeps its distance from the vendor watermark corner.
 */

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

const desktop = { width: 1366, height: 768 };
const phone = { width: 390, height: 844 };

/** The reviewed company of §2.1 and its two neighbours. */
const huongGiang = "overture/2332cccb-ae4c-41c8-9333-da0057e96c20";
const companyLink = (id: string, radiusKm = 5) =>
	`/hue?sel=companies:${encodeURIComponent(id)}&radius=${radiusKm}`;
/** Chùa Huyền Không Sơn Thượng: a published sight, so it has a real cover. */
const sightLink = "/hue?sel=pois:node%2F5614454822&radius=5";

/** Published A/B demo centres, longitude first as required by share-state. */
const survey = "107.5616013,16.4539007;107.5983449,16.4695754";
const compareLink = `/hue/compare?survey=${survey}&radius=1&industry=restaurant`;
const customersLink = `/hue/customers?survey=${survey}&radius=1&industry=restaurant`;

/** A live route, answered locally so an acceptance run never spends a call. */
const liveRoute = {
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

type Guard = {
	errors: string[];
	remote: Set<string>;
	/** Calls to a paid seam: a route provider or a model. */
	paid: string[];
};

const KEY_FREE_BASEMAP_ORIGINS = new Set([
	"https://tiles.openfreemap.org",
	"https://server.arcgisonline.com",
	"https://services.arcgisonline.com",
	"https://tile.openstreetmap.org",
	"https://a.tile.openstreetmap.org",
	"https://b.tile.openstreetmap.org",
	"https://c.tile.openstreetmap.org",
]);

/** Offline by construction, VI or EN, and watching for anything that costs. */
async function freshContext(
	browser: Browser,
	size: { width: number; height: number },
	locale: "vi" | "en" = "vi",
): Promise<{ context: BrowserContext; page: Page; guard: Guard }> {
	const context = await browser.newContext({ viewport: size });
	await context.addCookies([{ name: "ecom_locale", value: locale, url: base }]);
	await context.route("**/*", (route) => {
		const url = new URL(route.request().url());
		if (["127.0.0.1", "localhost", "::1"].includes(url.hostname))
			return route.continue();
		return route.abort("blockedbyclient");
	});
	const page = await context.newPage();
	const guard: Guard = { errors: [], remote: new Set(), paid: [] };
	page.on("console", (message) => {
		if (message.type() === "error") {
			const text = message.text();
			if (text.includes("ERR_BLOCKED_BY_CLIENT")) return;
			guard.errors.push(text);
		}
	});
	page.on("pageerror", (error) => guard.errors.push(error.message));
	page.on("request", (request) => {
		let url: URL;
		try {
			url = new URL(request.url());
		} catch {
			return;
		}
		if (
			!["127.0.0.1", "localhost", "::1"].includes(url.hostname) &&
			!KEY_FREE_BASEMAP_ORIGINS.has(url.origin)
		)
			guard.remote.add(url.origin);
		if (/^\/api\/hue\/(route|study-ai)$/.test(url.pathname))
			guard.paid.push(url.pathname);
	});
	return { context, page, guard };
}

async function expectClean(guard: Guard, paid: readonly string[] = []) {
	expect(guard.errors, "console errors and uncaught exceptions").toEqual([]);
	expect([...guard.remote], "requests that left this machine").toEqual([]);
	expect(guard.paid, "paid seams that were called").toEqual(paid);
}

/** Waits until the discovery board is drawable and its chips are live. */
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

/** Waits until a study page has its own board and its panel. */
async function openStudy(page: Page, path: string) {
	await page.goto(`${base}${path}`, {
		waitUntil: "domcontentloaded",
		timeout: 120_000,
	});
	const expectedFrames = path.startsWith("/hue/compare") ? 2 : 1;
	await expect(page.locator(".study-map")).toHaveCount(expectedFrames, {
		timeout: 120_000,
	});
	await expect
		.poll(() => page.locator(".study-map canvas").count(), {
			timeout: 120_000,
		})
		.toBeGreaterThanOrEqual(expectedFrames);
	await expect(page.locator(".study-panel").first()).toBeVisible({
		timeout: 120_000,
	});
}

const rectOf = (page: Page, selector: string) =>
	page.evaluate((value): Rect | null => {
		const element = document.querySelector(value);
		if (!element) return null;
		const box = element.getBoundingClientRect();
		return { x: box.x, y: box.y, width: box.width, height: box.height };
	}, selector);

/** Locale numbers (`1.234`, `12,5`) back to a figure; an em dash is null. */
function parseFigure(text: string): number | null {
	const digits = text.replace(/[^\d-]/g, "");
	if (!digits || digits === "-") return null;
	return Number(digits);
}

/**
 * The scrollable ancestors of one element, with their offsets. A `scrollTop`
 * above zero on any of them is what pushed the dock's own buttons out of reach.
 */
async function scrolledAncestors(page: Page, selector: string) {
	return page.evaluate((value) => {
		const found: { node: string; scrollTop: number; scrollHeight: number }[] =
			[];
		const target = document.querySelector(value);
		if (!target) return found;
		for (let node = target.parentElement; node; node = node.parentElement) {
			if (!/(auto|scroll)/.test(getComputedStyle(node).overflowY)) continue;
			if (node.scrollHeight <= node.clientHeight + 4) continue;
			found.push({
				node: `${node.tagName.toLowerCase()}.${node.className || "-"}`,
				scrollTop: Math.round(node.scrollTop),
				scrollHeight: node.scrollHeight,
			});
		}
		return found;
	}, selector);
}

/**
 * Reads the place card to its end the way the review did: the card's own body
 * scroller first, then every scrollable ancestor, so a fix that moves the cover
 * into the body still finds something to scroll. Returns how many boxes moved.
 */
async function scrollCardToEnd(page: Page) {
	return page.evaluate(() => {
		const card = document.querySelector(".hue-detail");
		if (!card) return 0;
		const scrollable = (node: Element | null): node is HTMLElement => {
			if (!node) return false;
			if (!/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return false;
			return node.scrollHeight > node.clientHeight + 4;
		};
		let moved = 0;
		for (const node of [
			card.querySelector("#hue-detail-body"),
			...(function* ancestors() {
				for (let node = card.parentElement; node; node = node.parentElement)
					yield node;
			})(),
		])
			if (scrollable(node)) {
				node.scrollTop = node.scrollHeight;
				moved += 1;
			}
		return moved;
	});
}

/** A real `elementFromPoint` hit test on one element, at its own centre. */
async function hits(page: Page, selector: string) {
	return page.evaluate((value) => {
		const element = document.querySelector<HTMLElement>(value);
		if (!element) return null;
		const box = element.getBoundingClientRect();
		const hit = document.elementFromPoint(
			box.x + box.width / 2,
			box.y + box.height / 2,
		);
		return {
			top: box.y,
			bottom: box.bottom,
			inFrame:
				box.bottom > 0 &&
				box.top < innerHeight &&
				box.right > 0 &&
				box.left < innerWidth,
			hit: Boolean(hit && (element === hit || element.contains(hit))),
		};
	}, selector);
}

/* -------------------------------------------------------------- QA-01 */

/**
 * The two-tier media band of §2.3: a credited photograph at 108 px, or the
 * sector card at 96 px, always with the caption that says which it is. The
 * legacy `block-size: 3.25rem` + `figcaption { display: none }` pair measured
 * 54 px on the review, so the height gate alone reproduces it.
 */
test("QA-01 · the place card shows a real media band and keeps all six actions", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const { context, page, guard } = await freshContext(browser, desktop);
	try {
		const card = page.locator(".hue-detail");

		for (const [label, link] of [
			["Huong Giang Tourist JSC", companyLink(huongGiang)],
			["a company picked in the running page", null],
		] as const) {
			if (link) {
				await openHue(page, link);
				await expect(card).toHaveAttribute("data-filled", "true", {
					timeout: 60_000,
				});
			} else {
				// §5.2: one more company, chosen without a link, so the fetch of a
				// second card cannot inherit the first one's media.
				await page.locator("#hue-search").click();
				await page
					.locator('.hue-search-scope [data-layer="companies"]')
					.click();
				await page.locator("#hue-search").fill("SYSME");
				const option = page
					.locator(".hue-search-results button")
					.filter({ hasText: "SYSME" })
					.first();
				await expect(option).toBeVisible({ timeout: 60_000 });
				await option.click();
				await expect(card).toContainText("SYSME", { timeout: 60_000 });
			}

			const cover = await page.evaluate(() => {
				const figure = document.querySelector(".hue-place-cover");
				if (!figure) return null;
				const box = figure.getBoundingClientRect();
				const images = [...figure.querySelectorAll("img")];
				const caption = figure.querySelector("figcaption");
				const captionText = (caption?.textContent ?? "").trim();
				return {
					height: box.height,
					width: box.width,
					images: images.length,
					broken: images.filter(
						(image) => !image.complete || image.naturalWidth === 0,
					).length,
					caption: captionText,
					captionShown: Boolean(caption?.checkVisibility()),
					captionHeight: caption?.getBoundingClientRect().height ?? 0,
				};
			});
			expect(cover, `${label}: the cover is drawn`).not.toBeNull();
			if (!cover) continue;

			// A photograph fills 108 px, the sector sketch 96 px; the review's
			// shipped figure is 54 px.
			const floor = cover.images > 0 ? 108 : 96;
			expect(
				cover.height,
				`${label}: the cover is ${cover.height.toFixed(1)} px tall with ${cover.images} image(s), floor ${floor} px`,
			).toBeGreaterThanOrEqual(floor);
			expect(cover.broken, `${label}: broken <img> in the cover`).toBe(0);
			expect(
				cover.captionShown,
				`${label}: the caption is painted, not \`display: none\``,
			).toBe(true);
			expect(
				cover.caption,
				`${label}: the caption names what the cover is`,
			).not.toBe("");
			expect(
				cover.captionHeight,
				`${label}: the caption line has a box`,
			).toBeGreaterThan(0);
			// A photograph has to carry its own credit line (§2.3 tier 1).
			if (cover.images > 0)
				expect(
					cover.caption,
					`${label}: a photograph credits its source`,
				).toMatch(/Wikimedia|Commons|Ảnh/i);

			// The six quick actions stay inside the card and stay clickable: the
			// pinned head is what makes that true after the cover grows.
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
						clickable: Boolean(hit && (action === hit || action.contains(hit))),
					};
				});
			});
			expect(
				actions.length,
				`${label}: the six quick actions are all rendered`,
			).toBeGreaterThanOrEqual(6);
			for (const action of actions) {
				expect(
					action.inside,
					`${label}: "${action.label}" sits inside the card`,
				).toBe(true);
				expect(
					action.clickable,
					`${label}: "${action.label}" is not covered`,
				).toBe(true);
			}
		}

		// A sight keeps its own credited photograph instead of a sketch.
		await openHue(page, sightLink);
		await expect(page.locator(".hue-place-cover img")).toHaveCount(1, {
			timeout: 60_000,
		});
		const sightCover = await rectOf(page, ".hue-place-cover");
		expect(
			sightCover?.height ?? 0,
			"a published sight keeps a photograph band",
		).toBeGreaterThanOrEqual(108);
		await expectClean(guard);
	} finally {
		await context.close();
	}
});

/* -------------------------------------------------------------- QA-02 */

test("QA-02 · a new company drops the old scan, and the directions dock opens at its top", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const { context, page, guard } = await freshContext(browser, desktop);
	try {
		// The route seam answers locally: a live line, no provider call.
		await page.route("**/api/hue/route", (route) =>
			route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({ data: liveRoute }),
			}),
		);
		await openHue(page, companyLink(huongGiang));
		const card = page.locator(".hue-detail");
		await expect(card).toHaveAttribute("data-filled", "true", {
			timeout: 60_000,
		});

		const scans = page.locator('.hue-place-actions button:has-text("Quét")');
		await expect(scans).toHaveCount(3);
		// A radius parameter alone does not place a scan centre.
		await scans.filter({ hasText: "5 km" }).click();
		await expect(
			page.locator('.hue-place-actions button:has-text("Quét 5 km")'),
		).toHaveAttribute("aria-pressed", "true");

		await page.locator("#hue-search").click();
		await page.locator('.hue-search-scope [data-layer="companies"]').click();
		await page.locator("#hue-search").fill("SYSME");
		const option = page
			.locator(".hue-search-results button")
			.filter({ hasText: "SYSME" })
			.first();
		await expect(option).toBeVisible({ timeout: 60_000 });
		await option.click();
		await expect(card).toContainText("SYSME", { timeout: 60_000 });

		const pressed = await page
			.locator(".hue-place-actions button[aria-pressed]")
			.evaluateAll((buttons) =>
				buttons
					.filter((button) => /^Quét /.test((button.textContent ?? "").trim()))
					.map((button) => button.getAttribute("aria-pressed")),
			);
		expect(
			pressed,
			"the new company's scan presets all start unpressed",
		).toEqual(["false", "false", "false"]);

		// Pressing on the new company is what turns it on, and it stays on.
		await page
			.locator('.hue-place-actions button:has-text("Quét 5 km")')
			.click();
		await expect(
			page.locator('.hue-place-actions button:has-text("Quét 5 km")'),
		).toHaveAttribute("aria-pressed", "true");

		// Reproduce the review's scroll: the card is read to its end before the
		// directions action is pressed from the pinned action row.
		const moved = await scrollCardToEnd(page);
		expect(
			moved,
			"the card has a scroller to reproduce the review's state",
		).toBeGreaterThan(0);

		// A native click, so Playwright's own scroll-into-view cannot reset the
		// ancestors we just scrolled.
		const opened = await page.evaluate(() => {
			const buttons = [
				...document.querySelectorAll<HTMLButtonElement>(
					".hue-place-actions button",
				),
			];
			const target = buttons.find(
				(button) => (button.textContent ?? "").trim() === "Chỉ đường",
			);
			target?.click();
			return Boolean(target);
		});
		expect(opened, "the directions action was pressed").toBe(true);

		const dock = page.locator(".hue-dock");
		await expect(dock).toBeVisible({ timeout: 60_000 });
		await expect(page.locator(".hue-directions-result")).toHaveClass(
			/is-live/,
			{ timeout: 60_000 },
		);

		const left = await scrolledAncestors(page, ".hue-directions-close");
		expect(
			left.filter((node) => node.scrollTop !== 0),
			`no ancestor of the dock is left scrolled: ${JSON.stringify(left)}`,
		).toEqual([]);

		// The two escape hatches sit below the chip row and take the pointer.
		const chips = await rectOf(page, ".hue-search-chips");
		expect(chips).not.toBeNull();
		const back = await hits(page, ".hue-dock-back");
		const close = await hits(page, ".hue-directions-close");
		for (const [label, hit] of [
			["← Quay lại thẻ", back],
			["×", close],
		] as const) {
			expect(hit, `${label}: drawn`).not.toBeNull();
			if (!hit || !chips) continue;
			expect(
				hit.top,
				`${label}: top ${hit.top.toFixed(1)} px against the chip row's ${(chips.y + chips.height).toFixed(1)} px`,
			).toBeGreaterThanOrEqual(chips.y + chips.height - 1);
			expect(hit.hit, `${label}: is the top hit target`).toBe(true);
			expect(hit.inFrame, `${label}: is inside the viewport`).toBe(true);
		}

		await expectClean(guard, ["/api/hue/route"]);
	} finally {
		await context.close();
	}
});

/* -------------------------------------------------------------- QA-03 */

/**
 * The composited canvas, read back as pixels. `canvas` is the median luminance
 * of the band — the vast majority of a ward-only band is the dark basemap plus
 * the 0.14 population wash — and `ink` is the median luminance of everything
 * that rises above it, i.e. the ward boundaries themselves.
 */
type Band = { canvas: number; ink: number; inkShare: number };

async function sampleBand(page: Page): Promise<Band> {
	await page.locator(".hue-map canvas").scrollIntoViewIfNeeded();
	await page.mouse.move(1, 1);
	const box = await page.locator(".hue-map canvas").boundingBox();
	if (!box) throw new Error("the map has no box");
	const clip = {
		x: Math.round(box.x + box.width * 0.3),
		y: Math.round(box.y + box.height * 0.3),
		width: Math.round(box.width * 0.44),
		height: Math.round(box.height * 0.34),
	};
	const shot = await page.screenshot({ clip });
	return page.evaluate(async (png: string): Promise<Band> => {
		const image = new Image();
		image.src = `data:image/png;base64,${png}`;
		await image.decode();
		const surface = document.createElement("canvas");
		surface.width = image.width;
		surface.height = image.height;
		const context = surface.getContext("2d");
		if (!context) throw new Error("no 2d context to read the map band");
		context.drawImage(image, 0, 0);
		const { data } = context.getImageData(0, 0, image.width, image.height);
		const luminance = new Float64Array(data.length / 4);
		for (let index = 0, pixel = 0; index < data.length; index += 4, pixel += 1)
			luminance[pixel] =
				((data[index] ?? 0) + (data[index + 1] ?? 0) + (data[index + 2] ?? 0)) /
				3;
		const sorted = Float64Array.from(luminance).sort();
		const canvas = sorted[Math.floor(sorted.length / 2)] ?? 0;
		const limit = canvas + 12;
		const inkValues: number[] = [];
		for (const value of luminance) if (value > limit) inkValues.push(value);
		inkValues.sort((a, b) => a - b);
		return {
			canvas,
			// The median ink pixel, not the mean: ward-name glyphs are a bright
			// minority and a mean would let them stand in for the boundary itself.
			ink: inkValues[Math.floor(inkValues.length / 2)] ?? 0,
			inkShare: inkValues.length / luminance.length,
		};
	}, shot.toString("base64"));
}

/** The camera the link asked for, echoed back by the page's own share button. */
async function cameraZoom(page: Page, wanted: number) {
	const tray = page.locator(".hue-rail-fold");
	if ((await tray.getAttribute("aria-expanded")) === "false")
		await tray.click();
	await page
		.getByRole("button", { name: "Chia sẻ trạng thái bản đồ" })
		.click({ timeout: 30_000 });
	await expect
		.poll(() => Number(new URL(page.url()).searchParams.get("zoom")), {
			timeout: 30_000,
		})
		.toBeCloseTo(wanted, 1);
	await tray.click();
}

test("QA-03 · the dark city basemap keeps the ward boundaries readable", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const { context, page, guard } = await freshContext(browser, desktop);
	try {
		// CIRO city-wide: §QA-03 names z8–z11.5, and only wards + the wash are
		// drawn, so every ink pixel is a boundary or its label.
		const lon = 107.5907;
		const lat = 16.4637;
		await page.goto(
			`${base}/hue?lon=${lon}&lat=${lat}&zoom=10&layers=city,wards,population`,
			{ waitUntil: "domcontentloaded", timeout: 120_000 },
		);
		await expect(page.locator(".hue-map canvas")).toHaveCount(1, {
			timeout: 120_000,
		});
		await expect(page.locator(".hue-map-modes")).toBeVisible({
			timeout: 120_000,
		});
		await cameraZoom(page, 10);

		await page
			.locator('input[name="hue-map-mode"][value="dark"]')
			.check({ timeout: 30_000 });
		await expect(page.locator(".hue-map-modes")).toHaveAttribute(
			"data-mode",
			"dark",
		);
		await expect(page.locator(".hue-stage")).toHaveAttribute(
			"data-map-mode",
			"dark",
		);

		// The review's figure is the chrome grey `#475569` at 0.8 over `#0f172a`,
		// which composites to ~72; the sheet asks for `#64748b` at 1.25, ~96. The
		// gate sits between the two, and the contrast ratio is the same test put
		// the other way round for a fix that reaches the same legibility by
		// another colour.
		// The mode attribute changes before WebGL finishes repainting the tiles.
		// Require two readable frames so a transient flash cannot pass the gate.
		await expect(async () => {
			for (let frame = 0; frame < 2; frame++) {
				const band = await sampleBand(page);
				const ratio = band.canvas > 0 ? band.ink / band.canvas : 0;
				expect(
					band.ink >= 85 || ratio >= 3.4,
					`dark z10 ward ink ${band.ink.toFixed(1)} over canvas ${band.canvas.toFixed(1)} (ratio ${ratio.toFixed(2)}); the sheet's #64748b reads ~96`,
				).toBe(true);
				expect(
					band.inkShare,
					`ink covers ${(band.inkShare * 100).toFixed(2)}% of the band`,
				).toBeGreaterThan(0.004);
			}
		}).toPass({ timeout: 10_000 });

		// The straight-line fallback stays labelled as one, so the QA-03 route
		// work cannot quietly turn an estimate into a claimed street route.
		await page.route("**/api/hue/route", (route) =>
			route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					data: {
						...liveRoute,
						mode: "estimate",
						provider: "straight-line",
						estimate: true,
					},
				}),
			}),
		);
		await openHue(page, sightLink);
		await page
			.locator(".hue-place-actions")
			.getByRole("button", { name: "Chỉ đường", exact: true })
			.click();
		const result = page.locator(".hue-directions-result");
		await expect(result).toHaveClass(/is-estimate/, { timeout: 60_000 });
		await expect(result).not.toHaveClass(/is-live/);
		await expect(result).toContainText(/chim bay|nét đứt|straight/i);

		await expectClean(guard, ["/api/hue/route"]);
	} finally {
		await context.close();
	}
});

/* -------------------------------------------------------------- QA-04 */

/**
 * Function, not latency: the `1 km → 500 m` press has to shrink the in-circle
 * counts and stand the radar back up, and the first screenful of `Di tích`
 * photographs has to be decoded before it is scrolled to.
 */
test("QA-04 · the radius press redraws the table and the radar, and sights decode", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const { context, page, guard } = await freshContext(browser, desktop);
	try {
		await openHue(page, "/hue?sel=wards:19815");
		await page
			.getByRole("button", { name: "Chấm vị trí", exact: true })
			.first()
			.click();
		await expect(page.locator("#hue-fieldwork")).toBeVisible();
		await page.getByRole("button", { name: "So sánh 3 quán mẫu" }).click();
		await expect(page.locator(".hue-site-total td")).toHaveCount(3, {
			timeout: 60_000,
		});

		const inCircle = () =>
			page.evaluate(() => {
				const row = [
					...document.querySelectorAll(".hue-site-table tbody tr"),
				].find((candidate) =>
					/Tất cả POI trong vòng|All POIs within radius/.test(
						candidate.textContent ?? "",
					),
				);
				return row
					? [...row.querySelectorAll("td")].map(
							(cell) => cell.textContent ?? "",
						)
					: [];
			});

		await page.getByRole("button", { name: "1 km", exact: true }).click();
		await expect(page.locator(".hue-chart-radar svg")).toBeVisible({
			timeout: 60_000,
		});
		const wide = (await inCircle()).map(parseFigure);
		expect(wide.length, "the in-circle row is drawn at 1 km").toBe(3);
		expect(wide.every((value) => value !== null)).toBe(true);

		await page.getByRole("button", { name: "500 m", exact: true }).click();
		await expect(page.locator(".hue-site-total td")).toHaveCount(3);
		await expect(page.locator(".hue-chart-radar svg")).toBeVisible();
		const narrow = (await inCircle()).map(parseFigure);
		expect(narrow.length, "the in-circle row is redrawn at 500 m").toBe(3);
		expect(narrow.every((value) => value !== null)).toBe(true);
		const shrank = narrow.some(
			(value, index) => (value ?? 0) < (wide[index] ?? 0),
		);
		expect(
			shrank,
			`a smaller radius cannot hold more points: ${JSON.stringify(wide)} → ${JSON.stringify(narrow)}`,
		).toBe(true);

		// §QA-04 second half: the first eight `Di tích` photographs.
		await page
			.getByRole("button", { name: "Khám phá Huế", exact: true })
			.click();
		await expect(page.locator("#hue-fieldwork")).toBeVisible();
		const photos = page.locator(".hue-sight img");
		await expect(photos).toHaveCount(20, { timeout: 60_000 });
		const loaded = await photos.evaluateAll((images) =>
			images.slice(0, 8).map((element) => {
				const image = element as HTMLImageElement;
				return {
					complete: image.complete,
					width: image.naturalWidth,
					src: image.getAttribute("src") ?? "",
				};
			}),
		);
		for (const photo of loaded)
			expect(
				photo.complete && photo.width > 0,
				`${photo.src} decodes without being scrolled to`,
			).toBe(true);

		await expectClean(guard);
	} finally {
		await context.close();
	}
});

/* -------------------------------------------------------------- QA-05 */

test("QA-05 · the fieldwork ends stack, each at least 280 px inside the panel", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const { context, page, guard } = await freshContext(browser, desktop);
	try {
		await openStudy(page, "/hue/fieldwork");
		await page.getByRole("button", { name: "Tải lớp đường" }).click({
			timeout: 120_000,
		});
		const bridge = page
			.locator(".fieldwork .study-actions")
			.getByRole("button", { name: "Cầu Trường Tiền", exact: true });
		await expect(bridge).toBeVisible({ timeout: 180_000 });
		await bridge.click();
		await expect(page.locator(".fieldwork-end")).toHaveCount(2, {
			timeout: 60_000,
		});

		const layout = await page.evaluate(() => {
			const panel = document.querySelector(".fieldwork-panel");
			const ends = [...document.querySelectorAll(".fieldwork-end")];
			const box = (element: Element) => {
				const rect = element.getBoundingClientRect();
				return {
					x: rect.x,
					y: rect.y,
					width: rect.width,
					height: rect.height,
				};
			};
			const endsBox = document.querySelector(".fieldwork-ends");
			return {
				panel: panel ? box(panel) : null,
				ends: ends.map(box),
				endsHeight: endsBox ? endsBox.getBoundingClientRect().height : 0,
				tableHeights: ends.map(
					(element) => element.querySelector(".study-table")?.clientHeight ?? 0,
				),
				columnCount: endsBox
					? getComputedStyle(endsBox).gridTemplateColumns
					: "",
			};
		});
		expect(layout.panel, "the fieldwork panel is drawn").not.toBeNull();
		expect(layout.ends.length).toBe(2);

		// The right panel is ~395 px at 1366: two side-by-side tables were 140.9.
		expect(
			layout.panel?.width ?? 0,
			"the panel is the narrow column the review measured",
		).toBeLessThan(480);
		for (const [index, end] of layout.ends.entries()) {
			expect(
				end.width,
				`end ${index}: ${end.width.toFixed(1)} px wide (review: 140.9, sheet: ≥ 280)`,
			).toBeGreaterThanOrEqual(280);
			expect(
				end.width,
				`end ${index}: never wider than its panel`,
			).toBeLessThanOrEqual((layout.panel?.width ?? 0) + 1);
		}
		// Stacked, not squeezed: the second end starts below the first.
		expect(
			layout.ends[1]?.y ?? 0,
			"the south end starts below the north end",
		).toBeGreaterThanOrEqual(
			(layout.ends[0]?.y ?? 0) + (layout.ends[0]?.height ?? 0) - 1,
		);
		expect(
			layout.endsHeight,
			"both end tables together stay under 900 px",
		).toBeLessThan(900);

		await expectClean(guard);
	} finally {
		await context.close();
	}
});

/* -------------------------------------------------------------- QA-06 */

/**
 * The prose of one `<section class="study-section">` that owns a heading — its
 * hint paragraphs only, so a table's own cells can never stand in for the
 * explanation a reader is owed.
 */
async function sectionHints(page: Page, heading: string) {
	return page.evaluate((value) => {
		const sections = [...document.querySelectorAll("section")];
		const match = sections.find((section) =>
			[...section.querySelectorAll("h2")].some(
				(tag) => (tag.textContent ?? "").trim() === value,
			),
		);
		if (!match) return "";
		return [...match.querySelectorAll("p")]
			.map((tag) => (tag.textContent ?? "").replace(/\s+/g, " ").trim())
			.filter(Boolean)
			.join(" · ");
	}, heading);
}

test("QA-06 · the compare page reconciles its competitor figures and offers the roads step", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const { context, page, guard } = await freshContext(browser, desktop);
	try {
		await openStudy(page, compareLink);
		const table = page.locator(
			'section[aria-labelledby="study-compare-table"]',
		);
		const radar = page.locator('[aria-labelledby="study-compare-radar"]');
		await expect(table).toBeVisible({ timeout: 60_000 });

		const figures = await table.evaluate((section) => {
			const row = [...section.querySelectorAll("tbody tr")].find((candidate) =>
				/Đối thủ cùng ngành trong vòng|Same-industry competitors/.test(
					candidate.textContent ?? "",
				),
			);
			return row
				? [...row.querySelectorAll("td")].map((cell) =>
						Number((cell.textContent ?? "").replace(/[^\d]/g, "")),
					)
				: [];
		});
		expect(figures.length, "the competitor row is drawn per site").toBe(2);
		expect(figures.every((value) => Number.isFinite(value))).toBe(true);

		// §5.2 & P0.1: the table and radar are unified on the exact selected
		// industry, with the broad reference group noted separately, and a reader
		// reaches the radar through one press of the roads step.
		const tableHints = await sectionHints(page, "Bảng so sánh song song");
		expect(tableHints).toMatch(/đếm đúng ngành Nhà hàng trong vòng 1 km/i);
		expect(tableHints).toMatch(
			/điểm tổng hợp và radar dùng riêng ngành Nhà hàng/i,
		);

		await page.locator("#compare-tab-market").click();
		await expect(radar).toBeVisible({ timeout: 30_000 });
		const radarHints = await sectionHints(page, "Trọng số và radar ba trục");
		expect(radarHints).toMatch(/theo đúng ngành đang chọn/i);

		const cta = radar.getByRole("button", { name: /đường/i });
		await expect(
			cta,
			"the radar offers the one-time roads step instead of an empty frame",
		).toHaveCount(1);
		await cta.click();
		await expect(radar.locator("svg").first()).toBeVisible();

		await page.locator("#compare-tab-finance").click();
		const rentA = page.getByLabel("A Thuê mặt bằng mỗi tháng", { exact: true });
		await expect(rentA).toBeVisible({ timeout: 30_000 });
		await rentA.fill("1200000");
		await page
			.getByLabel("B Thuê mặt bằng mỗi tháng", { exact: true })
			.fill("3400000");
		await page.getByRole("button", { name: "Bỏ điểm A", exact: true }).click();
		await expect(rentA).toHaveValue("3400000");

		await expectClean(guard);
	} finally {
		await context.close();
	}
});

test("QA-06 · customers count schools the same way twice, and the map fills its frame", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const { context, page, guard } = await freshContext(browser, desktop);
	try {
		// Before any centre: the frame must already be painted, with no strip.
		await openStudy(page, "/hue/customers");
		await expect(page.locator(".study-map canvas")).toHaveCount(1);
		const frame = await page.evaluate(() => {
			const map = document.querySelector(".study-map");
			const canvas = map?.querySelector("canvas");
			if (!map || !canvas) return null;
			const outer = map.getBoundingClientRect();
			const inner = canvas.getBoundingClientRect();
			const style = getComputedStyle(map);
			const left = outer.left + Number.parseFloat(style.borderLeftWidth);
			const top = outer.top + Number.parseFloat(style.borderTopWidth);
			const right = outer.right - Number.parseFloat(style.borderRightWidth);
			// Inline credits moved to /credits via the shared footer, so the canvas
			// fills right down to the frame's inner bottom border.
			if (map.querySelector(".hue-map-credits"))
				throw new Error("Unexpected inline .hue-map-credits inside map frame");
			const bottom = outer.bottom - Number.parseFloat(style.borderBottomWidth);
			return {
				left: inner.left - left,
				top: inner.top - top,
				right: right - inner.right,
				bottom: bottom - inner.bottom,
			};
		});
		expect(frame, "the map frame and its canvas are drawn").not.toBeNull();
		if (frame)
			for (const [edge, gap] of Object.entries(frame))
				expect(
					Math.abs(gap),
					`the canvas leaves a ${gap.toFixed(1)} px strip on the ${edge} edge`,
				).toBeLessThanOrEqual(2);

		// With Tâm A / Tâm B at 1 km, `Trường học` must read the same in the
		// count table and in the gap table, or say why it does not.
		await openStudy(page, customersLink);
		const countsHeading = "Đếm điểm trong vòng bán kính theo từng tâm";
		const gapsHeading = "Khoảng trống dịch vụ trong vòng";
		await expect(
			page.getByRole("heading", { name: countsHeading }),
		).toBeVisible({ timeout: 60_000 });
		const schools = await page.evaluate(
			(headings: string[]) => {
				const find = (heading: string) =>
					[...document.querySelectorAll("section")].find((node) =>
						[...node.querySelectorAll("h2")].some(
							(tag) => (tag.textContent ?? "").trim() === heading,
						),
					);
				const cellText = (cell: Element | null | undefined) =>
					(cell?.textContent ?? "").replace(/\s+/g, " ").trim();
				const counts = find(headings[0]);
				const gaps = find(headings[1]);
				if (!counts || !gaps) return null;
				const countTable = counts.querySelector("table");
				const countHeads = [
					...(countTable?.querySelectorAll("thead th") ?? []),
				];
				const schoolColumn = countHeads.findIndex((head) =>
					/Trường học|Schools/.test(cellText(head)),
				);
				const countRow = [
					...(countTable?.querySelectorAll("tbody tr") ?? []),
				].find((row) =>
					/Tâm B|Centre B/.test(cellText(row.querySelector("th"))),
				);
				const gapTable = gaps.querySelector("table");
				const gapHeads = [...(gapTable?.querySelectorAll("thead th") ?? [])];
				const gapColumn = gapHeads.findIndex((head) =>
					/Tâm B|Centre B/.test(cellText(head)),
				);
				const gapRow = [...(gapTable?.querySelectorAll("tbody tr") ?? [])].find(
					(row) => /Trường học|Schools/.test(cellText(row.querySelector("th"))),
				);
				return {
					counted: cellText(
						schoolColumn >= 0
							? countRow?.querySelectorAll("td")[schoolColumn]
							: null,
					),
					gapped: cellText(
						gapColumn >= 0 ? gapRow?.querySelectorAll("td")[gapColumn] : null,
					),
					// The prose of the gaps section only: an industry label inside the
					// table can never stand in for a criterion a reader is owed.
					gapsHints: [...gaps.querySelectorAll("p")]
						.map((tag) => (tag.textContent ?? "").replace(/\s+/g, " ").trim())
						.filter(Boolean)
						.join(" · "),
				};
			},
			[countsHeading, gapsHeading],
		);
		expect(schools, "both tables are drawn for Tâm A / Tâm B").not.toBeNull();
		if (schools) {
			const figure = (text: string) => {
				if (/Thiếu lớp|Missing layer/.test(text)) return null;
				const digits = text.replace(/[^\d]/g, "");
				return digits ? Number(digits) : 0;
			};
			const countedValue = figure(schools.counted);
			const gappedValue = figure(schools.gapped);
			expect(
				countedValue,
				`the count table prints a school figure ("${schools.counted}")`,
			).not.toBeNull();
			expect(
				gappedValue,
				`the gap table prints a school figure ("${schools.gapped}")`,
			).not.toBeNull();
			const explains =
				/(tên|named|nhóm|group)/i.test(schools.gapsHints) &&
				/(bảng|table|khác|different|đếm|count)/i.test(schools.gapsHints);
			expect(
				countedValue === gappedValue || explains,
				`Trường học reads ${JSON.stringify(schools.counted)} in the count table and ${JSON.stringify(schools.gapped)} in the gaps table, with no criterion saying why ("${schools.gapsHints}")`,
			).toBe(true);
		}

		await expectClean(guard);
	} finally {
		await context.close();
	}
});

/* -------------------------------------------------------------- QA-07 */

test("QA-07 · a ward name in Bảng đơn vị joins the selected scope", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const { context, page, guard } = await freshContext(browser, desktop);
	try {
		await openStudy(page, "/hue/atlas");
		const scope = page.locator('section[aria-labelledby="hue-atlas-scope"]');
		await expect(scope).toContainText("(0/3 địa bàn)", { timeout: 60_000 });
		await expect(
			scope.getByRole("button", { name: "Bỏ chọn cả phạm vi" }),
		).toBeDisabled();

		const wards = page.locator('section[aria-labelledby="hue-atlas-wards"]');
		await expect(wards).toBeVisible({ timeout: 60_000 });
		// The name cell of the row, i.e. the button the hint tells a reader to press.
		await wards
			.locator("tbody tr")
			.filter({ hasText: "Phường Thuận Hóa" })
			.locator("th button")
			.first()
			.click();

		await expect(scope).toContainText("(1/3 địa bàn)", { timeout: 30_000 });
		await expect(
			scope.getByRole("button", { name: "Bỏ chọn cả phạm vi" }),
			"clearing the scope becomes possible once a ward is in it",
		).toBeEnabled();
		await expect(scope.locator(".hue-atlas-chips")).toContainText(
			"Phường Thuận Hóa",
		);

		await expectClean(guard);
	} finally {
		await context.close();
	}
});

/* -------------------------------------------------------------- QA-08 */

test("QA-08 · typing without consent never leaves Hỏi unlocked and unlabelled", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const { context, page, guard } = await freshContext(browser, desktop);
	try {
		await openStudy(page, compareLink);
		const assistant = page.locator(".study-ai");
		await assistant.locator(".study-ai-toggle").click({ timeout: 120_000 });
		await expect(page.locator("#study-ai-body")).toBeVisible();
		await expect(assistant.locator(".study-ai-consent input")).not.toBeChecked({
			timeout: 30_000,
		});

		await page
			.locator("#study-ai-question")
			.fill("B có bao nhiêu quán cà phê trong 500 m?");
		const submit = assistant.locator('.study-ai-form button[type="submit"]');
		await expect(submit).toBeVisible();
		const state = await submit.evaluate((button) => ({
			disabled: (button as HTMLButtonElement).disabled,
			label: (button.textContent ?? "").replace(/\s+/g, " ").trim(),
		}));
		expect(
			state.disabled || /quy tắc|rule/i.test(state.label),
			`without consent the button reads "${state.label}" and is ${state.disabled ? "" : "not "}disabled: §QA-08 wants one of the two`,
		).toBe(true);
		// An unprompted consent must never send anything.
		expect(guard.paid).toEqual([]);

		// With consent, the same button is the real ask.
		await assistant.locator(".study-ai-consent input").check();
		await expect(submit).toBeEnabled();
		await expect(submit).toHaveText("Hỏi Trợ lý AI");

		await expectClean(guard);
	} finally {
		await context.close();
	}
});

/* -------------------------------------------------------------- QA-09 */

/** Every basemap strip of one study page, measured against its own map frame. */
async function stripGeometry(page: Page) {
	return page.evaluate(() => {
		const strips = [...document.querySelectorAll(".study-map .hue-map-modes")];
		return strips.map((strip) => {
			// The strip is positioned against `.hue-map`, so that is the frame its
			// distance is read from; `.study-map` is only the outer card.
			const frame = strip.closest(".hue-map") ?? strip.closest(".study-map");
			if (!frame) return null;
			const box = frame.getBoundingClientRect();
			const stripBox = strip.getBoundingClientRect();
			const watermark = frame.querySelector(
				'a[href*="wemap"], a[href*="mapbox"], [class*="ctrl-logo"], [class*="mapboxgl-ctrl-logo"]',
			);
			const markBox = watermark?.getBoundingClientRect();
			return {
				inset: box.bottom - stripBox.bottom,
				gap: markBox ? markBox.top - stripBox.bottom : null,
				overlap: markBox
					? stripBox.left < markBox.right &&
						markBox.left < stripBox.right &&
						stripBox.top < markBox.bottom &&
						markBox.top < stripBox.bottom
					: null,
			};
		});
	});
}

test("QA-09 · no stray diacritics, a readable date field and the strip clear of the corner", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const { context, page, guard } = await freshContext(browser, desktop);
	try {
		// The typo lives in the craft atlas, which every discovery tab keeps
		// mounted, so one open of `Khám phá Huế` covers it.
		await openHue(page, "/hue");
		await page
			.getByRole("button", { name: "Khám phá Huế", exact: true })
			.click();
		await expect(page.locator("#hue-fieldwork")).toBeVisible();
		const craft = await page.evaluate(() =>
			(document.body.textContent ?? "").includes("Làng Hué"),
		);
		expect(craft, "the DOM still spells `Làng Hué`").toBe(false);

		for (const [path, label] of [
			[compareLink, "compare"],
			["/hue/heritage", "heritage"],
		] as const) {
			await openStudy(page, path);
			if (label === "compare") {
				const switches = page.getByRole("button", {
					name: "MapLibre / WeMap",
				});
				const switchCount = await switches.count();
				for (let idx = 0; idx < switchCount; idx += 1) {
					await switches.nth(idx).click();
				}
				await expect(page.locator(".study-map .hue-map-modes")).toHaveCount(2, {
					timeout: 30_000,
				});
			}
			const strips = await stripGeometry(page);
			expect(
				strips.length,
				`${label}: the map frames are drawn`,
			).toBeGreaterThan(0);
			for (const [index, strip] of strips.entries()) {
				if (!strip) continue;
				// The sheet's 2.75rem: the strip sits at least 36 px above the
				// frame's own edge, clear of the 24 px logo corner.
				expect(
					strip.inset,
					`${label} frame ${index}: the strip keeps ${strip.inset.toFixed(1)} px from the frame's bottom`,
				).toBeGreaterThanOrEqual(36);
				// The vendor watermark only exists on an online basemap; offline
				// the gap is unmeasurable and the inset above is the guard.
				if (strip.gap !== null) {
					expect(
						strip.overlap,
						`${label} frame ${index}: the strip covers the watermark`,
					).toBe(false);
					expect(
						strip.gap,
						`${label} frame ${index}: ${strip.gap.toFixed(1)} px between the strip and the watermark`,
					).toBeGreaterThanOrEqual(8);
				}
			}
		}

		// `Ngày khảo sát dự kiến`: the input must not sit on its own label.
		const dateLabel = page
			.locator("label")
			.filter({ hasText: "Ngày khảo sát dự kiến" })
			.first();
		await expect(dateLabel).toBeVisible({ timeout: 60_000 });
		const spacing = await dateLabel.evaluate((label) => {
			const input = label.querySelector("input[type=date]");
			if (!input) return null;
			const range = document.createRange();
			for (const node of label.childNodes) {
				if (node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim())
					range.selectNodeContents(node);
			}
			const text = range.getBoundingClientRect();
			const box = input.getBoundingClientRect();
			return {
				vertical: box.top - text.bottom,
				horizontal: box.left - text.right,
			};
		});
		expect(spacing, "the planned-date field is present").not.toBeNull();
		if (spacing)
			expect(
				Math.max(spacing.horizontal, spacing.vertical),
				`the date input is ${spacing.horizontal.toFixed(1)} px beside and ${spacing.vertical.toFixed(1)} px below its label`,
			).toBeGreaterThanOrEqual(6);

		const heritage = await page.evaluate(() =>
			(document.body.textContent ?? "").includes("Làng Hué"),
		);
		expect(heritage, "the heritage page spells `Làng Hué`").toBe(false);

		await expectClean(guard);
	} finally {
		await context.close();
	}
});

/* ------------------------------------------------------- QA smoke, phone */

test("QA-smoke · all six tabs open on a 390×844 English phone", async ({
	browser,
}) => {
	test.setTimeout(300_000);
	const { context, page, guard } = await freshContext(browser, phone, "en");
	try {
		const routes = [
			"/hue",
			"/hue/atlas",
			"/hue/customers",
			"/hue/compare",
			"/hue/fieldwork",
			"/hue/heritage",
		] as const;
		for (const route of routes) {
			const response = await page.goto(`${base}${route}`, {
				waitUntil: "domcontentloaded",
				timeout: 120_000,
			});
			expect(response?.status(), `${route} answers 200`).toBe(200);
			await expect(page.locator("h1")).toHaveCount(1, {
				timeout: 120_000,
			});
			await expect(page.locator("h1")).not.toBeEmpty();

			// Wait for the hydrated controls, including the heritage event picker.
			await expect(page.locator("canvas").first()).toBeVisible();
			// No layer may push the phone's page sideways.
			expect(
				await page.evaluate(
					() => document.documentElement.scrollWidth - innerWidth,
				),
				`${route} does not scroll sideways`,
			).toBeLessThanOrEqual(0);

			// Exercise below-fold lazy images as well as those already painted.
			await page.locator("img").evaluateAll(async (images) =>
				Promise.all(
					images.map(async (image) => {
						if (!(image instanceof HTMLImageElement))
							throw new Error("Expected an image");
						image.loading = "eager";
						await image.decode();
					}),
				),
			);
			const broken = await page.evaluate(() =>
				[...document.querySelectorAll("img")]
					.filter((image) => !image.complete || image.naturalWidth === 0)
					.map((image) => image.getAttribute("src") ?? ""),
			);
			expect(broken, `${route}: images that never decoded`).toEqual([]);
		}

		// English copy, not the Vietnamese default.
		await page.goto(`${base}/hue`, {
			waitUntil: "domcontentloaded",
			timeout: 120_000,
		});
		await expect(page.locator(".hue-scope-stats")).toContainText("30,444", {
			timeout: 120_000,
		});
		await expect(page.locator("html")).toHaveAttribute("lang", "en");

		await expectClean(guard);
	} finally {
		await context.close();
	}
});
