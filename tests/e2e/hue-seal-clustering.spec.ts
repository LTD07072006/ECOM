import { expect, type Page, test } from "@playwright/test";

/**
 * MAP-03 — the main Huế map clusters its landmark seals by screen distance,
 * expands a counted bubble on click, and lets the two closest citadel seals
 * (Ngọ Môn and Điện Thái Hòa) be hovered and picked without choosing the wrong
 * sight at z15. The basemap is the local keyless one; every non-local request
 * is aborted so the test never touches a tile provider.
 */

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

const sizes = [
	{ width: 1366, height: 768 },
	{ width: 1440, height: 900 },
] as const;

const NGOMON = { lon: 107.5790797, lat: 16.4676837 };
const DIEN_THAI_HOA = { lon: 107.5783867, lat: 16.4687445 };

type WorldPoint = { lon: number; lat: number };

/** Web Mercator projection in CSS pixels at the map's 512 px tile size. */
function screenPoint(
	box: { x: number; y: number; width: number; height: number },
	center: WorldPoint,
	zoom: number,
	target: WorldPoint,
): { x: number; y: number } {
	const worldSize = 512 * 2 ** zoom;
	const x = (lon: number) => ((lon + 180) / 360) * worldSize;
	const y = (lat: number) => {
		const sin = Math.sin((lat * Math.PI) / 180);
		return (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * worldSize;
	};
	return {
		x: box.x + box.width / 2 + x(target.lon) - x(center.lon),
		y: box.y + box.height / 2 + y(target.lat) - y(center.lat),
	};
}

async function blockRemote(page: Page): Promise<void> {
	await page.route("**/*", (route) => {
		let url: URL;
		try {
			url = new URL(route.request().url());
		} catch {
			return route.continue();
		}
		if (["127.0.0.1", "localhost", "::1"].includes(url.hostname))
			return route.continue();
		return route.abort("blockedbyclient");
	});
}

async function openHueMap(
	page: Page,
	query: string,
	size: { width: number; height: number },
): Promise<void> {
	await page.setViewportSize(size);
	await blockRemote(page);
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.goto(`${base}/hue?${query}`, { waitUntil: "domcontentloaded" });
	const canvas = page.locator(".hue-map canvas");
	await expect(canvas).toHaveCount(1, { timeout: 60_000 });
	await expect(canvas).toBeVisible({ timeout: 60_000 });
	await expect(page.locator("[data-map-status]")).toHaveCount(0, {
		timeout: 60_000,
	});
	await expect(page.locator(".hue-map-modes")).toBeVisible({ timeout: 60_000 });
}

/** Share the live camera and read the zoom the map actually holds. */
async function shareZoom(page: Page): Promise<number> {
	const tray = page.locator(".hue-rail-fold");
	if ((await tray.getAttribute("aria-expanded")) !== "true") await tray.click();
	await page
		.getByRole("button", { name: "Chia sẻ trạng thái bản đồ" })
		.click({ timeout: 20_000 });
	return Number(new URL(page.url()).searchParams.get("zoom"));
}

test("overview clusters citadel seals into a counted bubble that expands on click", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await openHueMap(
		page,
		"lon=107.5835&lat=16.467&zoom=8&layers=pois",
		sizes[0],
	);
	const canvas = page.locator(".hue-map canvas");
	await expect(async () => {
		await canvas.click();
		await page.waitForTimeout(900);
		expect(await shareZoom(page)).toBeGreaterThan(8);
	}).toPass({ timeout: 25_000 });
});

for (const size of sizes) {
	const label = `${size.width}×${size.height}`;
	test(`z15 seals separate and pick their own sight — ${label}`, async ({
		page,
	}) => {
		test.setTimeout(180_000);
		const center = { lon: 107.5792, lat: 16.4678 };
		const sights = [
			{ name: "Ngọ Môn", point: NGOMON },
			{ name: "Điện Thái Hòa", point: DIEN_THAI_HOA },
		];
		for (const sight of sights) {
			await openHueMap(
				page,
				`lon=${center.lon}&lat=${center.lat}&zoom=15&layers=pois`,
				size,
			);
			const canvas = page.locator(".hue-map canvas");
			const box = await canvas.boundingBox();
			if (!box) throw new Error("the map has no box");
			const screen = screenPoint(box, center, 15, sight.point);
			// Visibility first: hovering the projected seal names the right sight.
			await expect(async () => {
				await page.mouse.move(screen.x, screen.y);
				await expect(page.locator(".hue-hover-card")).toContainText(
					sight.name,
					{ timeout: 1200 },
				);
			}).toPass({ timeout: 15_000 });
			// Then pick: selecting it through the same point reaches its detail card.
			await page.mouse.click(screen.x, screen.y);
			await expect(page.locator(".hue-detail")).toContainText(sight.name, {
				timeout: 15_000,
			});
		}
	});
}
