import { expect, test, type Page } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

async function openWorkspace(page: Page, locale: "en" | "vi") {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: locale, url: base }]);
	await page.goto(base, { waitUntil: "domcontentloaded" });
	await page.locator(".layer-legend").first().waitFor();
	await page.locator(".timeseries-bar").waitFor();
}

function box(page: Page, selector: string) {
	return page.locator(selector).first().boundingBox();
}

async function expectNoHorizontalOverflow(page: Page) {
	const overflow = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth,
		clientWidth: document.documentElement.clientWidth,
	}));
	expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
}

test("wide desktop: one toolbar, broad map, legend beside the map top edge", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await openWorkspace(page, "en");

	const toolbar = await box(page, ".map-toolbar");
	const map = await box(page, ".map-stage");
	const legend = await box(page, ".stage-legend-column");
	const rail = await box(page, ".workspace-panel");
	const search = await box(page, ".workspace-search");
	expect(toolbar && map && legend && rail && search).toBeTruthy();
	if (!toolbar || !map || !legend || !rail || !search) return;

	// The family, overlay and timeline controls share one compact band.
	await expect(page.locator(".map-toolbar")).toHaveCount(1);
	const toolbarGroup = page.locator(".map-toolbar");
	await expect(toolbarGroup.locator(".family-switch")).toBeVisible();
	await expect(toolbarGroup.locator(".overlay-toggle-btn")).toBeVisible();
	await expect(toolbarGroup.locator(".timeseries-bar")).toBeVisible();
	expect(toolbar.height).toBeLessThan(140);
	expect(toolbar.y + toolbar.height).toBeLessThanOrEqual(map.y);

	// The map is the main surface: most of the viewport width, tall, first screen.
	expect(map.width).toBeGreaterThanOrEqual(1440 * 0.55);
	expect(map.height).toBeGreaterThanOrEqual(560);
	expect(map.y + map.height).toBeLessThanOrEqual(920);
	expect(map.width).toBeGreaterThan(rail.width * 2);

	// The legend sits beside the canvas, aligned with its top edge, not below it.
	expect(legend.x).toBeGreaterThan(map.x + map.width - 1);
	expect(legend.x + legend.width).toBeLessThanOrEqual(rail.x);
	expect(Math.abs(legend.y - map.y)).toBeLessThanOrEqual(32);
	expect(legend.width).toBeLessThanOrEqual(260);

	// The place rail follows the search controls without a reserved empty row.
	expect(search.y).toBeLessThan(map.y);
	expect(search.x).toBeGreaterThanOrEqual(rail.x);
	const compare = await box(page, ".workspace-compare");
	const filters = await box(page, ".geo-search-filters > summary");
	if (!compare || !filters) throw new Error("Place rail controls are missing");
	expect(compare.x).toBeGreaterThanOrEqual(filters.x + filters.width);
	const filterLabel = await box(page, ".geo-search-filters summary span");
	if (!filterLabel) throw new Error("Filter label is missing");
	expect(filterLabel.x + filterLabel.width).toBeLessThanOrEqual(compare.x);
	expect(
		Math.abs(compare.y + compare.height / 2 - filters.y - filters.height / 2),
	).toBeLessThanOrEqual(2);

	// Attribution and the working strip below the map survive the recomposition.
	await expect(page.locator(".province-map-credit")).toContainText(
		"OpenStreetMap",
	);
	await expect(
		page.locator(".stage-controls-slot .layer-controls"),
	).toBeVisible();
	await expectNoHorizontalOverflow(page);
});

test("laptop: legend bins stay beside the map in the first viewport", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1152, height: 768 });
	await openWorkspace(page, "en");
	const map = await box(page, ".map-stage");
	const legend = await box(page, ".stage-legend-column");
	if (!map || !legend) throw new Error("Map or legend has no bounds");
	expect(legend.x).toBeGreaterThanOrEqual(map.x + map.width);
	expect(Math.abs(legend.y - map.y)).toBeLessThanOrEqual(4);
	await expect(page.locator(".layer-legend-list li").first()).toBeInViewport();
	await expectNoHorizontalOverflow(page);
});

test("phone: search above a full-width map, legend under it, no overflow", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await openWorkspace(page, "vi");

	const search = await box(page, ".workspace-search");
	const toolbar = await box(page, ".map-toolbar");
	const map = await box(page, ".map-stage");
	const legend = await box(page, ".stage-legend-column");
	expect(search && toolbar && map && legend).toBeTruthy();
	if (!search || !toolbar || !map || !legend) return;

	expect(search.y).toBeLessThan(toolbar.y);
	expect(toolbar.y + toolbar.height).toBeLessThanOrEqual(map.y);
	expect(map.x).toBeLessThanOrEqual(16);
	expect(map.width).toBeGreaterThanOrEqual(350);
	expect(map.y).toBeLessThan(575);
	expect(legend.y).toBeGreaterThanOrEqual(map.y + map.height - 1);

	await expect(page.locator(".timeseries-tick.is-active")).toHaveText("2025");
	await expect(page.locator(".overlay-toggle-btn")).toBeVisible();
	await expect(page.locator(".family-switch-btn")).toHaveCount(5);
	await expectNoHorizontalOverflow(page);
});

test("tablet: map precedes the legend with no horizontal overflow", async ({
	page,
}) => {
	await page.setViewportSize({ width: 820, height: 1180 });
	await openWorkspace(page, "en");

	const map = await box(page, ".map-stage");
	const legend = await box(page, ".stage-legend-column");
	const search = await box(page, ".workspace-search");
	expect(map && legend && search).toBeTruthy();
	if (!map || !legend || !search) return;

	expect(search.y).toBeLessThan(map.y);
	expect(map.width).toBeGreaterThanOrEqual(760);
	expect(legend.y).toBeGreaterThanOrEqual(map.y + map.height - 1);
	await expectNoHorizontalOverflow(page);

	// Every family stays reachable once the toolbar wraps on a narrow viewport.
	for (const label of ["Population", "Economy", "E-commerce", "Investment"]) {
		await expect(
			page.locator(".family-switch-btn", { hasText: label }).first(),
		).toBeVisible();
	}
});

test("toolbar controls keep family, year, overlay and URL behaviour", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await openWorkspace(page, "en");

	const title = page.locator(".stage-indicator-title");
	await expect(title).toContainText("Average population");

	await page.locator(".family-switch-btn", { hasText: "Economy" }).click();
	await expect(title).not.toContainText("Average population");
	await expect(page).toHaveURL(/layer=/);

	await page.locator(".timeseries-tick", { hasText: "2023" }).click();
	await expect(title).toContainText("2023");
	await expect(page.locator(".timeseries-tick.is-active")).toHaveText("2023");

	const overlay = page.locator(".overlay-toggle-btn");
	await expect(overlay).toHaveAttribute("aria-pressed", "false");
	await overlay.click();
	await expect(overlay).toHaveAttribute("aria-pressed", "true");
});

test.describe("reduced motion", () => {
	test.use({ reducedMotion: "reduce" });

	test("timeline does not self-advance when motion is reduced", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await openWorkspace(page, "en");

		await page.locator(".timeseries-play-btn").click();
		await page.waitForTimeout(1600);
		await expect(page.locator(".timeseries-tick.is-active")).toHaveText("2025");
	});
});
