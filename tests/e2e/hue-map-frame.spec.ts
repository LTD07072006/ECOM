import { expect, type Page, test } from "@playwright/test";

/**
 * #37 — the frame under the canvas is final before the canvas exists.
 *
 * The map-first page sizes its frame from the chrome above it. That figure used
 * to arrive in a passive effect, so the browser painted the stylesheet guess,
 * drew the canvas into it, and then resized both: 702 → 715 px of frame at
 * 1366×768 and 654 → 667 px at 1280×720, with the canvas 24 px shorter than the
 * frame. The measurement now runs in a layout effect and the desktop guess is
 * the chrome the breakpoint actually holds, so the first paint is the last one.
 *
 * The frame now ends at the measured 93 px top plus the viewport: the old
 * +1.375rem (22 px) credits allowance is gone, so the readout no longer hangs
 * 11 px below the fold. Frame height = viewport − 93, canvas = frame − 2 px
 * border: 1366×768 → 675/673 px; 1280×720 → 627/625 px.
 */

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

const desktops = [
	{ width: 1366, height: 768, frame: 675, canvas: 673 },
	{ width: 1440, height: 900, frame: 807, canvas: 805 },
	{ width: 1280, height: 720, frame: 627, canvas: 625 },
];

/** The frame and the canvas, read from the live page. */
type Box = { frame: number; canvas: number | null; stage: string };

const readBox = (page: Page): Promise<Box> =>
	page.evaluate(() => {
		const frame = document.querySelector(".hue-map");
		const canvas = document.querySelector(".hue-map canvas");
		const stage = document.querySelector<HTMLElement>(".hue-stage");
		return {
			frame: Math.round(frame?.getBoundingClientRect().height ?? 0),
			canvas: canvas ? Math.round(canvas.getBoundingClientRect().height) : null,
			stage: stage?.style.getPropertyValue("--hue-stage-top") ?? "",
		};
	});

/**
 * Every size the canvas takes after the caller starts watching. A ResizeObserver
 * sees the SDK's own resize handling, so a late `map.resize()` fails here even
 * when the final pixels look right in a screenshot.
 */
async function watchCanvas(page: Page, ms: number): Promise<string[]> {
	await page.evaluate(() => {
		const canvas = document.querySelector(".hue-map canvas");
		const probe = window as unknown as { __canvasSizes?: string[] };
		probe.__canvasSizes = [];
		if (!canvas) return;
		const seen = new Set<string>();
		const record = () => {
			const box = canvas.getBoundingClientRect();
			const size = `${Math.round(box.width)}x${Math.round(box.height)}`;
			if (seen.has(size)) return;
			seen.add(size);
			probe.__canvasSizes?.push(size);
		};
		record();
		new ResizeObserver(record).observe(canvas);
	});
	await page.waitForTimeout(ms);
	return page.evaluate(
		() =>
			(window as unknown as { __canvasSizes?: string[] }).__canvasSizes ?? [],
	);
}

/** The bottom-right readout at scrollY 0: inside the viewport, hit-testable, clear of attribution. */
async function assertReadoutUsable(
	page: Page,
	size: { width: number; height: number },
	label: string,
) {
	await page.evaluate(() => window.scrollTo(0, 0));
	const readout = page.locator(".hue-readout").first();
	await expect(readout, `${label}: readout visible`).toBeVisible();
	await expect(readout.locator(".hue-readout-value")).toContainText(/\d/, {
		timeout: 30_000,
	});
	const geometry = await page.evaluate(() => {
		const root = document.querySelector<HTMLElement>(".hue-readout");
		if (!root) return null;
		const rect = root.getBoundingClientRect();
		const buttons = [...root.querySelectorAll("button")].map((button) => {
			const box = button.getBoundingClientRect();
			const x = box.left + box.width / 2;
			const y = box.top + box.height / 2;
			const hit = document.elementFromPoint(x, y);
			return {
				label: button.getAttribute("aria-label") ?? button.textContent ?? "",
				width: box.width,
				height: box.height,
				bottom: box.bottom,
				hit: Boolean(hit && (hit === button || button.contains(hit))),
				center: { x, y },
			};
		});
		const attribution = document
			.querySelector('.hue-map [data-testid="hue-map-attribution"]')
			?.getBoundingClientRect();
		return {
			top: rect.top,
			left: rect.left,
			right: rect.right,
			bottom: rect.bottom,
			buttons,
			attribution: attribution
				? {
						top: attribution.top,
						left: attribution.left,
						right: attribution.right,
						bottom: attribution.bottom,
					}
				: null,
		};
	});
	expect(geometry, `${label}: readout geometry`).not.toBeNull();
	if (!geometry) return;
	expect(geometry.left, `${label}: readout left`).toBeGreaterThanOrEqual(0);
	expect(geometry.top, `${label}: readout top`).toBeGreaterThanOrEqual(0);
	expect(geometry.right, `${label}: readout right`).toBeLessThanOrEqual(
		size.width,
	);
	expect(
		geometry.bottom,
		`${label}: readout sits at least 8 px above the fold`,
	).toBeLessThanOrEqual(size.height - 8 + 0.5);
	expect(geometry.buttons, `${label}: three readout buttons`).toHaveLength(3);
	for (const button of geometry.buttons) {
		expect(button.width, `${label}: ${button.label} width`).toBeGreaterThan(0);
		expect(button.height, `${label}: ${button.label} height`).toBeGreaterThan(
			0,
		);
		expect(
			button.bottom,
			`${label}: ${button.label} sits at least 8 px above the fold`,
		).toBeLessThanOrEqual(size.height - 8 + 0.5);
		expect(button.hit, `${label}: ${button.label} center is clickable`).toBe(
			true,
		);
	}
	if (geometry.attribution) {
		const a = geometry.attribution;
		const overlaps =
			a.left < geometry.right - 0.5 &&
			a.right > geometry.left + 0.5 &&
			a.top < geometry.bottom - 0.5 &&
			a.bottom > geometry.top + 0.5;
		expect(overlaps, `${label}: attribution never covers the readout`).toBe(
			false,
		);
	}
	return geometry;
}

async function clickCenter(page: Page, locator: ReturnType<Page["locator"]>) {
	const box = await locator.boundingBox();
	if (!box) throw new Error("missing element to click");
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

for (const size of desktops) {
	test(`#37 · ${size.width}×${size.height} draws the canvas at its final size`, async ({
		page,
	}) => {
		test.slow();
		await page.setViewportSize({ width: size.width, height: size.height });
		// The frame is read at DOMContentLoaded, before the SDK has a canvas: this
		// is the paint the reader sees first.
		await page.addInitScript(() => {
			document.addEventListener("DOMContentLoaded", () => {
				const frame = document.querySelector(".hue-map");
				(window as unknown as { __firstFrame: number }).__firstFrame =
					Math.round(frame?.getBoundingClientRect().height ?? 0);
			});
		});
		await page.goto(`${base}/hue`);
		await expect(page.locator(".hue-map canvas")).toHaveCount(1, {
			timeout: 60_000,
		});
		const first = await page.evaluate(
			() => (window as unknown as { __firstFrame: number }).__firstFrame,
		);
		const settled = await readBox(page);
		expect(first, "the first paint is already the final frame").toBe(
			size.frame,
		);
		expect(settled.frame).toBe(size.frame);
		expect(settled.canvas).toBe(size.canvas);
		expect(settled.stage, "the measured chrome reached the frame").not.toBe("");
		// 90 % of a 768 px viewport, 89 % of a 720 px one: the canvas is the page,
		// not a 512 px thumbnail.
		expect((settled.canvas ?? 0) / size.height).toBeGreaterThan(0.85);
		const sizes = await watchCanvas(page, 1200);
		expect(sizes).toHaveLength(1);
		expect(sizes[0]?.endsWith(`x${size.canvas}`)).toBe(true);
	});
}

for (const size of desktops) {
	test(`#37 · ${size.width}×${size.height} readout clicks, hit-tests, live source and fullscreen`, async ({
		page,
		context,
	}) => {
		test.slow();
		await context.grantPermissions(["clipboard-read", "clipboard-write"]);
		await page.setViewportSize({ width: size.width, height: size.height });
		await page.goto(`${base}/hue`);
		await expect(page.locator(".hue-map canvas")).toHaveCount(1, {
			timeout: 60_000,
		});
		await expect(page.locator(".hue-readout")).toBeVisible();
		await expect(page.locator(".hue-readout-value")).toContainText(/\d/, {
			timeout: 30_000,
		});
		const label = `${size.width}×${size.height}`;
		const readout = page.locator(".hue-readout").first();

		await assertReadoutUsable(page, size, `${label} initial`);

		// Real clicks at each button centre, not just visible/property checks.
		const beforeFormat = await readout.getAttribute("data-format");
		await clickCenter(page, readout.locator(".hue-readout-mode"));
		await expect(readout).not.toHaveAttribute(
			"data-format",
			beforeFormat ?? "",
		);
		await clickCenter(
			page,
			readout.locator(".hue-readout-copy:not(.hue-readout-copy-geojson)"),
		);
		await expect
			.poll(() => page.evaluate(() => navigator.clipboard.readText()), {
				timeout: 10_000,
			})
			.toMatch(/^-?\d+\.\d{5}, -?\d+\.\d{5}$/);
		await clickCenter(page, readout.locator(".hue-readout-copy-geojson"));
		await expect
			.poll(() => page.evaluate(() => navigator.clipboard.readText()), {
				timeout: 10_000,
			})
			.toMatch(/^\[-?\d+\.\d{5}, -?\d+\.\d{5}\]$/);

		// The live source flips cursor → centre and stays readable.
		const canvas = await page.locator(".hue-map canvas").boundingBox();
		if (!canvas) throw new Error("map canvas not mounted");
		await page.mouse.move(
			canvas.x + canvas.width / 2,
			canvas.y + canvas.height / 2,
		);
		await expect(readout).toHaveAttribute("data-source", "cursor");
		await page.mouse.move(1, 1);
		await expect(readout).toHaveAttribute("data-source", "center");

		// Switching basemap source keeps the readout inside the fold.
		const trigger = page.locator(".hue-basemap-menu-trigger").first();
		await expect(trigger).toBeVisible();
		await expect(trigger).toBeEnabled();
		await trigger.click();
		await page
			.locator(
				'.hue-basemap-menu-popover [role="menuitemradio"][data-source="local"]',
			)
			.first()
			.click();
		await expect(page.locator(".hue-map canvas")).toHaveCount(1, {
			timeout: 60_000,
		});
		await expect(
			page.locator('.hue-map [data-map-basemap="local"]'),
		).toBeVisible();
		await expect(page.locator(".hue-map [data-map-status]")).toHaveCount(0, {
			timeout: 60_000,
		});
		await assertReadoutUsable(page, size, `${label} after source switch`);

		// Fullscreen and back: the corner buttons still sit above the fold.
		const fullscreen = page.getByRole("button", {
			name: /toàn màn hình|fullscreen/i,
		});
		await expect(fullscreen).toBeVisible();
		await fullscreen.click();
		await expect
			.poll(() =>
				page.evaluate(
					() =>
						Boolean(document.fullscreenElement) ||
						Boolean(document.querySelector(".hue-map.is-hue-tools-fullscreen")),
				),
			)
			.toBe(true);
		await assertReadoutUsable(page, size, `${label} fullscreen`);
		await fullscreen.click();
		await expect
			.poll(() =>
				page.evaluate(
					() =>
						Boolean(document.fullscreenElement) ||
						Boolean(document.querySelector(".hue-map.is-hue-tools-fullscreen")),
				),
			)
			.toBe(false);
		await assertReadoutUsable(page, size, `${label} after fullscreen exit`);
	});
}

test("#37 · a phone keeps the frame it settles on", async ({ page }) => {
	test.slow();
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(`${base}/hue`);
	await expect(page.locator(".hue-map canvas")).toHaveCount(1, {
		timeout: 60_000,
	});
	const settled = await readBox(page);
	// The header wraps to two rows and the hero to three on a phone, so the
	// stylesheet figure there stays a guess: the measurement corrects it before
	// the paint, and nothing moves afterwards.
	expect(settled.stage).not.toBe("");
	expect((settled.canvas ?? 0) / 844).toBeGreaterThan(0.6);
	expect(await watchCanvas(page, 1200)).toHaveLength(1);
});
