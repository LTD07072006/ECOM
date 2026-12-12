import { expect, test, type Page } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

async function openWorkspace(page: Page, locale: "en" | "vi") {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: locale, url: base }]);
	await page.goto(base, { waitUntil: "domcontentloaded" });
	await page.locator(".layer-legend").first().waitFor();
	await page.locator(".map-toolbar").waitFor();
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

	// Compact advanced controls replace the always-open year band on phones only.
	await expect(page.locator(".map-advanced-toggle")).toBeHidden();
	await expect(page.locator(".timeseries-bar")).toBeVisible();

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

	// Advanced year and overlay controls stay behind one named disclosure.
	await expect(page.locator(".timeseries-bar")).toBeHidden();
	await expect(page.locator(".overlay-toggle-btn")).toBeHidden();
	await expect(page.locator(".family-switch-btn")).toHaveCount(5);
	const toggle = page.locator(".map-advanced-toggle");
	await expect(toggle).toBeVisible();
	await expect(toggle).toHaveAccessibleName(/Năm và lớp|Year and layers/);
	await toggle.focus();
	await page.keyboard.press("Enter");
	await expect(toggle).toHaveAttribute("aria-expanded", "true");
	await expect(page.locator(".timeseries-tick.is-active")).toHaveText("2025");
	await expect(page.locator(".overlay-toggle-btn")).toBeVisible();
	await expectNoHorizontalOverflow(page);

	// Opening is reversible and does not disturb the map itself.
	await toggle.press("Enter");
	await expect(toggle).toHaveAttribute("aria-expanded", "false");
	await expect(page.locator(".timeseries-bar")).toBeHidden();
	await expect(page.locator(".province-map")).toHaveAttribute(
		"data-map-status",
		"ready",
	);
});

test("tablet: map precedes the legend with no horizontal overflow", async ({
	page,
}) => {
	await page.setViewportSize({ width: 768, height: 1024 });
	await openWorkspace(page, "en");

	const map = await box(page, ".map-stage");
	const legend = await box(page, ".stage-legend-column");
	const search = await box(page, ".workspace-search");
	const controls = await box(page, ".stage-controls-slot");
	const provinceList = await box(page, ".province-list-section");
	expect(map && legend && search && controls && provinceList).toBeTruthy();
	if (!map || !legend || !search || !controls || !provinceList) return;

	expect(search.y).toBeLessThan(map.y);
	expect(map.width).toBeGreaterThanOrEqual(700);
	expect(legend.y).toBeGreaterThanOrEqual(map.y + map.height - 1);
	// Layer tools answer "what am I looking at" before the long place list.
	expect(controls.y).toBeLessThan(provinceList.y);
	await expectNoHorizontalOverflow(page);

	// Every family stays reachable once the toolbar wraps on a narrow viewport.
	for (const label of ["Population", "Economy", "E-commerce", "Investment"]) {
		await expect(
			page.locator(".family-switch-btn", { hasText: label }).first(),
		).toBeVisible();
	}
});

test("320 phone: map in the first viewport, layer tools before the province list", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 844 });
	await openWorkspace(page, "vi");

	const search = await box(page, ".workspace-search");
	const map = await box(page, ".map-stage");
	const legend = await box(page, ".stage-legend-column");
	const controls = await box(page, ".stage-controls-slot");
	const provinceList = await box(page, ".province-list-section");
	expect(search && map && legend && controls && provinceList).toBeTruthy();
	if (!search || !map || !legend || !controls || !provinceList) return;

	// A usable part of the map is visible without scrolling.
	expect(map.y).toBeLessThanOrEqual(520);
	expect(map.y + 300).toBeLessThanOrEqual(844);
	expect(map.width).toBeGreaterThanOrEqual(280);
	expect(search.y).toBeLessThan(map.y);
	expect(legend.y).toBeGreaterThanOrEqual(map.y + map.height - 1);

	// Indicator and proximity tools come before the 34-place list, in reading order.
	expect(controls.y).toBeLessThan(provinceList.y);
	const order = await page.evaluate(() => {
		const tools = document.querySelector(".stage-controls-slot");
		const rail = document.querySelector(".workspace-panel-main");
		const list = document.querySelector(".province-list-section");
		if (!tools || !rail || !list) return false;
		return [rail, list].every((section) =>
			Boolean(
				tools.compareDocumentPosition(section) &
					Node.DOCUMENT_POSITION_FOLLOWING,
			),
		);
	});
	expect(order).toBe(true);

	// Advanced year/layer options open by keyboard and expose a working year set.
	const toggle = page.locator(".map-advanced-toggle");
	await expect(toggle).toHaveAttribute("aria-expanded", "false");
	await toggle.focus();
	await page.keyboard.press("Enter");
	await page.locator(".timeseries-tick", { hasText: "2023" }).press("Enter");
	await expect(page.locator(".timeseries-tick.is-active")).toHaveText("2023");
	await expect(page.locator(".stage-indicator-title")).toContainText("2023");
	await expectNoHorizontalOverflow(page);

	// Opening the search filters inline keeps the first-screen order.
	await page.locator(".geo-search-filters > summary").focus();
	await page.keyboard.press("Enter");
	await expect(page.locator(".geo-search-filters > .form-stack")).toBeVisible();
	await expectNoHorizontalOverflow(page);

	// With a selection, tools, profile and list still follow keyboard order.
	await page.locator(".province-row").first().focus();
	await page.keyboard.press("Enter");
	await expect(
		page.locator(".workspace-panel-main .form-stack").first(),
	).toBeVisible({ timeout: 20_000 });
	const rail = await box(page, ".workspace-panel-main");
	const tools = await box(page, ".stage-controls-slot");
	expect(rail && tools).toBeTruthy();
	if (rail && tools) expect(tools.y).toBeLessThan(rail.y);
	await expectNoHorizontalOverflow(page);
});

test("desktop search, filter and compare controls never overlap in either locale", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });

	for (const locale of ["vi", "en"] as const) {
		await openWorkspace(page, locale);
		const summary = page.locator(".geo-search-filters > summary");
		const compare = page.locator(".workspace-compare");
		const filterBox = await summary.boundingBox();
		const compareBox = await compare.boundingBox();
		expect(filterBox && compareBox, `locale=${locale}`).toBeTruthy();
		if (!filterBox || !compareBox) continue;

		expect(filterBox.x + filterBox.width).toBeLessThanOrEqual(compareBox.x + 1);
		expect(
			Math.abs(
				compareBox.y +
					compareBox.height / 2 -
					filterBox.y -
					filterBox.height / 2,
			),
		).toBeLessThanOrEqual(2);

		// Opening the filter panel by keyboard keeps the compare button reachable.
		await summary.focus();
		await page.keyboard.press("Enter");
		await expect(
			page.locator(".geo-search-filters > .form-stack"),
		).toBeVisible();
		const panel = await box(page, ".geo-search-filters > .form-stack");
		expect(panel, `locale=${locale} filter panel`).toBeTruthy();
		if (!panel) continue;
		expect(compareBox.y + compareBox.height).toBeLessThanOrEqual(panel.y + 1);
		const hit = await page.evaluate(() => {
			const button = document.querySelector(".workspace-compare");
			if (!button) return "missing";
			const rect = button.getBoundingClientRect();
			const top = document.elementFromPoint(
				rect.x + rect.width / 2,
				rect.y + rect.height / 2,
			);
			return button.contains(top) ? "reachable" : "covered";
		});
		expect(hit, `locale=${locale}`).toBe("reachable");
		await expectNoHorizontalOverflow(page);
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
