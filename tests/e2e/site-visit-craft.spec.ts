import { expect, type Locator, type Page, test } from "@playwright/test";

import { serveOsmTiles } from "./osm-tiles";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

async function targetBox(target: Locator) {
	await expect(target).toBeVisible();
	const box = await target.boundingBox();
	expect(box).not.toBeNull();
	return box as { x: number; y: number; width: number; height: number };
}

function expectAtLeastMinimum(
	box: { width: number; height: number },
	label: string,
) {
	// WCAG 2.5.8 target minimum, with the sub-pixel tolerance the repo's own sweep uses.
	expect(box.width, `${label} width`).toBeGreaterThanOrEqual(23.5);
	expect(box.height, `${label} height`).toBeGreaterThanOrEqual(23.5);
}

async function stubWeMapStyle(page: Page, status: 200 | 503) {
	if (status === 503) {
		await page.route("https://tiles.openfreemap.org/styles/bright", (r) =>
			r.fulfill({ status: 503 }),
		);
		await serveOsmTiles(page);
	}
	await page.route("**/api/site-visit/wemap/style.json", (route) =>
		status === 200
			? route.fulfill({
					json: {
						version: 8,
						sources: {},
						layers: [{ id: "water", type: "background" }],
					},
				})
			: route.fulfill({ status }),
	);
}

test("site-visit map runs on the shared MapLibre renderer, prefers WeMap, and falls back", async ({
	page,
}) => {
	const map = page.locator(".site-visit-map");
	for (const provider of ["wemap", "openstreetmap"] as const) {
		await stubWeMapStyle(page, provider === "wemap" ? 200 : 503);
		await page.goto(`${base}/site-visit?label=Test%20site&lng=105.8&lat=21`, {
			waitUntil: "domcontentloaded",
		});
		await expect(map).toHaveAttribute("data-map-status", "ready", {
			timeout: 25_000,
		});
		await expect(map).toHaveAttribute("data-map-provider", provider);
		await expect(map).toHaveClass(/maplibregl-map/);
		await expect(map).not.toHaveClass(/mapboxgl-map/);
		await expect(map.locator("canvas")).toBeVisible();
		await expect(page.locator(".site-visit-candidate-marker")).toBeVisible();
		await page.unroute("**/api/site-visit/wemap/style.json");
	}
});

test("first load of the site-visit map never downloads the WeMap renderer SDK", async ({
	page,
}) => {
	await stubWeMapStyle(page, 200);
	await page.goto(`${base}/site-visit?label=Test%20site&lng=105.8&lat=21`, {
		waitUntil: "domcontentloaded",
	});
	await expect(page.locator(".site-visit-map")).toHaveAttribute(
		"data-map-status",
		"ready",
		{ timeout: 25_000 },
	);
	// The MapLibre chunk is ~1.09 MB decoded, the WeMap GL SDK ~1.86 MB.
	const largest = await page.evaluate(() =>
		Math.max(
			0,
			...performance
				.getEntriesByType("resource")
				.map((entry) => entry as PerformanceResourceTiming)
				.filter((entry) => entry.name.endsWith(".js"))
				.map((entry) => entry.decodedBodySize),
		),
	);
	expect(largest).toBeLessThan(1_400_000);
});

for (const viewport of [
	{ width: 320, height: 844 },
	{ width: 390, height: 844 },
	{ width: 1440, height: 900 },
]) {
	test(`basemap notice, pin control and legend sit below the canvas, never over it at ${viewport.width}px`, async ({
		page,
	}) => {
		await stubWeMapStyle(page, 503);
		await page.setViewportSize(viewport);
		await page.goto(`${base}/site-visit?label=Test%20site&lng=105.8&lat=21`, {
			waitUntil: "domcontentloaded",
		});
		await expect(page.locator(".site-visit-map")).toHaveAttribute(
			"data-map-status",
			"ready",
			{ timeout: 25_000 },
		);
		const canvas = await targetBox(page.locator(".site-visit-map canvas"));
		const bar = await targetBox(page.locator(".site-visit-map-bar"));
		const legend = await targetBox(page.locator(".site-visit-legend"));
		expect(bar.y).toBeGreaterThanOrEqual(canvas.y + canvas.height - 1);
		expect(legend.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
		// The basemap state line stays readable, and the pin action keeps its name.
		await expect(page.locator(".site-visit-map-status")).toContainText(
			/OpenStreetMap/,
		);
		await expect(
			page.getByRole("button", { name: "Set point at map center" }),
		).toBeVisible();
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBeLessThanOrEqual(viewport.width);
	});
}

async function stubLogisticsRoute(page: Page) {
	await page.route("**/api/site-visit/route**", async (route) => {
		const requestUrl = new URL(route.request().url());
		const longitude = Number(requestUrl.searchParams.get("lng"));
		const latitude = Number(requestUrl.searchParams.get("lat"));
		await route.fulfill({
			json: {
				data: {
					mode: "live",
					distanceMeters: 18_000,
					durationSeconds: 1_800,
					provider: "test-router",
					fallback: false,
					geometry: {
						type: "LineString",
						coordinates: [
							[longitude, latitude],
							[longitude + 0.1, latitude + 0.1],
						],
					},
				},
			},
		});
	});
}

test("site-visit filter, matrix and detail targets meet the 24px minimum", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await stubLogisticsRoute(page);
	await page.goto(`${base}/site-visit?label=Test%20site&lng=105.8&lat=21`, {
		waitUntil: "domcontentloaded",
	});
	await expect(page.locator(".site-visit-map")).toHaveAttribute(
		"data-map-status",
		"ready",
		{ timeout: 25_000 },
	);

	expectAtLeastMinimum(
		await targetBox(page.getByRole("button", { name: "Select all" })),
		"Select all",
	);
	expectAtLeastMinimum(
		await targetBox(page.getByRole("button", { name: "Clear all" })),
		"Clear all",
	);
	expectAtLeastMinimum(
		await targetBox(
			page.getByRole("button", { name: "Set point at map center" }),
		),
		"Set point at map center",
	);
	expectAtLeastMinimum(
		await targetBox(page.getByRole("button", { name: "Add to compare" })),
		"Add to compare",
	);

	const network = page.getByRole("region", {
		name: "Connections from this site",
	});
	await network.getByRole("checkbox").first().check();
	await network
		.getByRole("button", { name: "Calculate logistics network" })
		.click();
	const rowLink = page.locator(".site-visit-matrix-link").first();
	expectAtLeastMinimum(await targetBox(rowLink), "matrix row link");
	await rowLink.click();
	expectAtLeastMinimum(
		await targetBox(page.getByRole("button", { name: "Close route detail" })),
		"Close route detail",
	);

	await page.getByRole("button", { name: "Add to compare" }).click();
	expectAtLeastMinimum(
		await targetBox(page.getByRole("button", { name: /^Remove / })),
		"remove candidate",
	);
});

test("site-visit network copy is translated in Vietnamese", async ({
	page,
}) => {
	await stubLogisticsRoute(page);
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	const response = await page.goto(
		`${base}/site-visit?label=Test%20site&lng=105.8&lat=21`,
		{
			waitUntil: "domcontentloaded",
		},
	);
	const initial = await page.evaluate(
		(html) => {
			const doc = new DOMParser().parseFromString(html, "text/html");
			const boxes = Array.from(
				doc.querySelectorAll<HTMLInputElement>(
					'.site-visit-network input[type="checkbox"]',
				),
			);
			return {
				count: boxes.length,
				locked: boxes.every((box) => box.disabled),
			};
		},
		(await response?.text()) ?? "",
	);
	expect(initial.count).toBeGreaterThan(0);
	expect(initial.locked).toBe(true);
	await expect(
		page.getByRole("heading", { level: 2, name: "Kết nối từ địa điểm này" }),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Tính mạng lưới logistics" }),
	).toBeVisible();
	const network = page.getByRole("region", { name: "Kết nối từ địa điểm này" });
	const target = network.getByRole("checkbox").first();
	await target.check();
	await expect(target).toBeChecked();
	await expect(network).toContainText("1/20");
	await page.getByRole("button", { name: "Tính mạng lưới logistics" }).click();
	await expect(
		page.getByRole("heading", { level: 2, name: "Kết nối địa điểm" }),
	).toBeVisible();
	await expect(page.locator(".site-visit-matrix caption")).toHaveText(
		"Ma trận tuyến địa điểm",
	);
});

test("guide headings step without skips and the document summary is a real target", async ({
	page,
}) => {
	for (const [locale, heading] of [
		["en", /FDI Licensing Roadmap/],
		["vi", /Lộ trình cấp phép FDI/],
	] as const) {
		await page
			.context()
			.addCookies([{ name: "ecom_locale", value: locale, url: base }]);
		await page.goto(`${base}/investor-guide`, {
			waitUntil: "domcontentloaded",
		});
		await expect(
			page.getByRole("heading", { level: 2, name: heading }),
		).toBeVisible();
		const levels = await page.evaluate(() =>
			[
				...document.querySelectorAll(
					"main h1, main h2, main h3, main h4, main h5, main h6",
				),
			].map((element) => Number(element.tagName.slice(1))),
		);
		expect(levels[0]).toBe(1);
		for (let index = 1; index < levels.length; index += 1) {
			expect(
				levels[index],
				`heading after ${levels[index - 1]} in ${locale}`,
			).toBeLessThanOrEqual(levels[index - 1] + 1);
		}
		const summary = page
			.locator('[data-testid="fdi-licensing-roadmap"] details summary')
			.first();
		expectAtLeastMinimum(await targetBox(summary), "document summary");
		await expect(summary).toHaveCSS("display", "list-item");
		await summary.focus();
		await summary.press("Enter");
		await expect(summary.locator("..")).toHaveJSProperty("open", true);
	}
});
