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
 * These figures are from the built page, not from the stylesheet:
 * 1366×768 → 715 px frame, 691 px canvas (90 % of the viewport);
 * 1280×720 → 667 px frame, 643 px canvas (89 %).
 */

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

const desktops = [
	{ width: 1366, height: 768, frame: 715, canvas: 691 },
	{ width: 1280, height: 720, frame: 667, canvas: 643 },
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
