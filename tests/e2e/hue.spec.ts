import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

test("Huế reconciles the industry heat layer, comparison, survey and coffee weights", async ({
	page,
}) => {
	test.setTimeout(90000);
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.goto(
		`${base}/hue?industry=cafe&poimode=heat&survey=107.5756567,16.4691946;107.5954703,16.4695871&radius=1`,
	);
	const stats = page.locator(".hue-scope-stats");
	await expect(stats).toContainText("30.444", { timeout: 30000 });
	await expect(page.locator("#hue-mode")).toHaveValue("heat");
	await page.locator("#hue-section-filter").selectOption("all");
	await expect(page.locator(".hue-market-ramp")).toBeVisible();
	await expect(page.locator(".hue-market")).toContainText("Đang vẽ 235 điểm");
	const add = page.locator("#hue-compare-add");
	for (const code of ["19753", "19789"]) await add.selectOption(code);
	const table = page.locator(".hue-compare-table").first();
	await expect(table).toContainText("80");
	await expect(table).toContainText("139");
	await expect(page).toHaveURL(
		(url) => url.searchParams.get("compare") === "19753,19789",
	);
	for (const [name, rows] of [
		["Xuất bảng so sánh (CSV)", 2],
		["Xuất bảng CSV", 40],
	] as const) {
		if (rows === 40) await page.locator(".hue-rail-fold").click();
		if (rows === 40)
			await page
				.locator("[aria-labelledby=hue-ward-fold-heading] summary")
				.click();
		const [download] = await Promise.all([
			page.waitForEvent("download"),
			page.getByRole("button", { name, exact: true }).click(),
		]);
		const csv = await readFile(await download.path(), "utf8");
		const records = csv.trim().split("\n").slice(1);
		expect(records).toHaveLength(rows);
		for (const [code, total] of [
			["19753", "80"],
			["19789", "139"],
		]) {
			const record = records.find((line) => line.startsWith(`"${code}"`));
			expect(record?.split(",")[6]).toBe(total);
			expect(record).toContain("industry=cafe");
			expect(record).toContain("2025");
			expect(record).toContain("03/12/2026");
			expect(record).not.toContain("107.5756567");
		}
	}
	const counts = page.locator(
		".hue-market-center dl:first-of-type > div:first-child dd",
	);
	await expect(counts).toHaveText(["56", "96"]);
	const centres = page.locator(".hue-market-center");
	for (const [i, metres, road, support] of [
		[0, "17 m", "Nguyễn Trãi", ["12", "7", "68"]],
		[1, "109 m", "Lê Lợi", ["13", "146", "24"]],
	] as const) {
		const group = centres.nth(i);
		await expect(group).toContainText("Đã tính cả điểm trùng tâm");
		await expect(group.locator("dl").first()).toContainText(metres);
		await expect(group).toContainText(road);
		await expect(group.locator("dl").nth(1).locator("dd")).toHaveText([
			...support,
		]);
	}
	await page.locator("#hue-ward-metric").selectOption("density");
	await expect(page).toHaveURL(
		(url) => url.searchParams.get("metric") === "density",
	);
	const custom = page.locator(".hue-survey-custom input");
	await custom.selectText();
	await custom.pressSequentially("0.75");
	await expect(custom).toHaveValue("0.75", { timeout: 1500 });
	await expect(page).toHaveURL(
		(url) => url.searchParams.get("radius") === "0.75",
	);
	await custom.fill("60");
	await custom.press("Tab");
	await expect(custom).toHaveValue("0.75");
	await page.locator(".hue-survey-chips button").first().click();
	await expect(counts).not.toHaveText(["56", "96"]);
	await page.locator(".hue-survey-chips button").nth(2).click();
	await expect(counts).toHaveText(["56", "96"]);
	await page
		.locator(".hue-market-chip")
		.filter({ hasText: "Tất cả POI" })
		.click();
	await expect(
		page.locator(".hue-survey-table tbody tr td:first-of-type"),
	).toHaveText(["310", "728"]);
	await expect(table).toContainText("488");
	await expect(table).toContainText("977");
	await expect(page.locator(".hue-market")).toContainText("Đang vẽ 1.754 điểm");
	const fold = page.locator("[aria-labelledby=hue-road-fold-heading]");
	await expect(fold.locator("input[type=search]")).toHaveCount(0);
	await fold.locator("summary").click();
	await expect(fold.locator("input[type=search]")).toBeVisible();
	await fold.locator("summary").click();
	const weight = page.locator("#hue-coffee-weight-density");
	await weight.fill("24");
	await expect(page.locator(".hue-score-gate")).toBeVisible();
	await page.locator(".hue-score-weight-foot button").click();
	await expect(weight).toHaveValue("25");
	await expect(page.locator(".hue-score-gate")).toHaveCount(0);
	await page.locator(".hue-compare-chips .hue-compare-locate").first().click();
	await expect(stats).toContainText("130.247");
	await expect(stats).toContainText("121");
	await expect(page.locator(".hue-focus")).toBeInViewport();
	await page.locator(".hue-stats-reset").click();
	await expect(stats).toContainText("1.432.986");
	await expect(stats).toContainText("Toàn bộ tệp công bố");
	await expect(page.locator(".hue-map canvas")).toHaveCount(1);
});

test("Huế replays a two-centre coffee survey in a fresh mobile context", async ({
	browser,
	page,
}) => {
	test.setTimeout(120000);
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	const requests: URL[] = [];
	page.on("request", (request) => {
		const url = new URL(request.url());
		if (/^\/hue\/local\/(water|buildings)\.geojson$/.test(url.pathname)) {
			expect(url.origin).toBe(new URL(base).origin);
			return;
		}
		if (url.pathname.endsWith(".geojson")) requests.push(url);
	});
	await page.goto(`${base}/hue`);
	await expect(page.locator(".hue-scope-stats")).toContainText("30.444", {
		timeout: 30000,
	});
	const search = page.locator("#hue-search");
	await search.fill("kiet 2 le thanh ton");
	await page.getByRole("listbox").getByRole("option").first().click();
	await expect(page.locator(".hue-focus")).toContainText("Kiệt 2 Lê Thánh Tôn");
	await page.locator(".hue-detail-bar button").click();
	await page.locator(".hue-rail-fold").click();
	await page.locator("#hue-mode").selectOption("heat");
	await page.locator("#hue-section-filter").selectOption("all");
	for (const [key, total] of [
		["school", "83"],
		["hotel", "127"],
		["cafe", "235"],
	]) {
		await page.locator("#hue-industry").selectOption(key);
		await expect(page.locator(".hue-market")).toContainText(
			`Đang vẽ ${total} điểm`,
		);
	}
	await page.locator(".hue-rail-fold").click();
	const tools = page.locator(".hue-toolbox");
	await tools.locator("summary").click();
	await tools.getByRole("button", { name: "Bán kính" }).click();
	for (const [lon, lat] of [
		["107.5756567", "16.4691946"],
		["107.5954703", "16.4695871"],
	]) {
		await tools.getByLabel("Kinh độ", { exact: true }).fill(lon);
		await tools.getByLabel("Vĩ độ", { exact: true }).fill(lat);
		await tools.getByRole("button", { name: "Thêm điểm" }).click();
	}
	await tools.locator("summary").click();
	await page.locator(".hue-survey-chips button").nth(2).click();
	await expect(page).not.toHaveURL(/survey=/);
	const counts = ".hue-market-center dl:first-of-type > div:first-child dd";
	await expect(page.locator(counts)).toHaveText(["56", "96"]);
	await page.locator(".hue-rail-fold").click();
	await page.getByRole("button", { name: "Chia sẻ trạng thái bản đồ" }).click();
	await expect(page).toHaveURL(/survey=/);
	const link = page.url();
	expect(requests).toHaveLength(5);
	const versions = new Set(requests.map((url) => url.searchParams.get("v")));
	expect(versions.size).toBe(1);
	expect([...versions][0]).toMatch(/^[a-f0-9]{16}$/);
	expect(requests.at(-1)?.pathname).toBe("/hue/roads.geojson");
	const mobile = await browser.newPage({
		viewport: { width: 390, height: 844 },
	});
	try {
		await mobile.goto(link);
		await mobile.locator("#hue-section-filter").selectOption("all");
		await expect(mobile.locator(counts)).toHaveText(["56", "96"], {
			timeout: 30000,
		});
		await expect(mobile.locator("#hue-industry")).toHaveValue("cafe");
		await expect(mobile.locator(".hue-map canvas")).toHaveCount(1);
		expect(
			await mobile.evaluate(
				() => document.documentElement.scrollWidth - innerWidth,
			),
		).toBeLessThanOrEqual(0);
	} finally {
		await mobile.close();
	}
});

test("MAP-01: place links do not inherit the analysis and clean tabs replay 915 then 805", async ({
	page,
	browser,
}) => {
	test.setTimeout(120000);
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.goto(`${base}/hue?sel=pois:way%2F239566031`);
	await page.getByRole("button", { name: "Quét 1 km", exact: true }).click();
	await page.locator("#hue-search").fill("Chợ Đông Ba");
	await page
		.getByRole("option")
		.filter({ hasText: "Chợ Đông Ba" })
		.first()
		.click();
	await expect(page.getByText(/Đang phân tích Hotel Saigon Morin/)).toHaveCount(
		0,
	);
	await expect(page.locator(".hue-place-scan [aria-pressed=true]")).toHaveCount(
		0,
	);
	await expect(page).toHaveURL(`${base}/hue?sel=pois:way%2F161714451`);
	const replay = async (link: string, count?: number) => {
		const fresh = await browser.newPage();
		try {
			await fresh
				.context()
				.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
			await fresh.goto(link);
			await expect(fresh.locator(".hue-detail")).toContainText(
				count === 889 ? "Hotel Saigon Morin" : "Chợ Đông Ba",
			);
			if (count)
				await expect(
					fresh.getByText(`Trong bán kính 1 km · ${count}`, { exact: true }),
				).toHaveCount(1, { timeout: 20000 });
			else
				await expect(
					fresh.getByText(/Đang phân tích Hotel|Đang phân tích Chợ/),
				).toHaveCount(0);
		} finally {
			await fresh.close();
		}
	};
	await replay(page.url());
	for (const count of [889, 783]) {
		if (count === 889) {
			await page.goto(base + "/hue?sel=pois:way%2F239566031");
		} else {
			await page.goto(base + "/hue?sel=pois:way%2F161714451");
		}
		await page.getByRole("button", { name: "Quét 1 km", exact: true }).click();
		const share = page.getByRole("button", {
			name: "Chia sẻ trạng thái bản đồ",
		});
		if (!(await share.isVisible()))
			await page.locator(".hue-rail-fold").click();
		await share.click();
		await expect(page).toHaveURL(/scanKm=1/);
		await expect(page.locator(".hue-share-input")).toHaveValue(/scanKm=1/);
		await expect(page.locator(".hue-share-input")).not.toHaveValue(
			/survey=|lon=|lat=/,
		);
		await replay(await page.locator(".hue-share-input").inputValue(), count);
		await page.locator(".hue-rail-fold").click();
	}
});

async function mockVectorStyle(page: import("@playwright/test").Page) {
	const proxy = "/api/site-visit/wemap";
	let tileRequests = 0;
	await page.route("**/api/site-visit/wemap/**", (route) => {
		const path = new URL(route.request().url()).pathname;
		if (path.endsWith("/style.json"))
			return route.fulfill({
				json: {
					version: 8,
					sources: {
						openmaptiles: { type: "vector", url: `${proxy}/data/vietnam.json` },
					},
					layers: [
						{
							id: "water",
							type: "fill",
							source: "openmaptiles",
							"source-layer": "water",
						},
					],
				},
			});
		if (path.endsWith("/vietnam.json"))
			return route.fulfill({
				json: {
					tiles: [`${proxy}/data/vietnam/{z}/{x}/{y}.pbf`],
					minzoom: 0,
					maxzoom: 16,
				},
			});
		if (path.endsWith(".pbf")) tileRequests++;
		return route.fulfill({
			status: 200,
			contentType: "application/x-protobuf",
			body: Buffer.alloc(0),
		});
	});
	return () => tileRequests;
}

test("Both comparison maps switch engines independently with the keyboard", async ({
	page,
}) => {
	test.setTimeout(90000);
	const tileCount = await mockVectorStyle(page);
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.goto(`${base}/hue/compare`);
	await page.getByRole("button", { name: "Nạp A/B mẫu" }).click();
	const panes = page.locator(".study-map");
	await expect(panes).toHaveCount(2);
	// Both panes open on OpenLayers satellite by default and can switch
	// independently to MapLibre / WeMap.
	await expect(panes.nth(0)).toHaveAttribute("data-map-engine", "openlayers", {
		timeout: 20000,
	});
	await expect(panes.nth(1)).toHaveAttribute("data-map-engine", "openlayers", {
		timeout: 20000,
	});
	const slots = page.locator(".study-compare-pane");
	const frames = page.locator(".study-compare-map");
	for (const width of [1366, 1440]) {
		await page.setViewportSize({ width, height: width === 1366 ? 768 : 900 });
		await expect(frames).toHaveCount(2);
		await expect
			.poll(() =>
				frames.evaluateAll((nodes) => {
					const [left, right] = nodes.map((node) =>
						node.getBoundingClientRect(),
					);
					return (
						left.top === right.top &&
						left.height === right.height &&
						left.height >= 270 &&
						left.right <= right.left &&
						left.bottom <= innerHeight &&
						scrollY === 0
					);
				}),
			)
			.toBe(true);
	}
	const engines = slots.locator(".study-compare-engine-toggle");
	await expect(engines).toHaveCount(2);
	const first = slots.first();
	const drawing = first.locator(".ol-compare-canvas");
	await expect(drawing.locator("canvas").first()).toBeVisible();
	await first.getByRole("button", { name: "Thêm", exact: true }).click();
	await first.getByRole("button", { name: "Đo khoảng cách" }).click();
	await drawing.click({ position: { x: 100, y: 150 } });
	await drawing.dblclick({ position: { x: 180, y: 165 } });
	const reading = first.locator(".ol-compare-measure-badge span").first();
	await expect(reading).toBeVisible();
	const distance = await reading.innerText();
	for (const i of [0, 1]) {
		const pane = slots.nth(i);
		const other = slots.nth(1 - i);
		const local = engines
			.nth(i)
			.getByRole("button", { name: "MapLibre", exact: true });
		const wemap = engines.nth(i).getByRole("button", { name: /^WeMap/ });
		await local.press("Enter");
		await expect(pane.locator("canvas.maplibregl-canvas")).toBeVisible({
			timeout: 20000,
		});
		await expect(pane.locator(".maplibregl-marker").first()).toBeVisible({
			timeout: 20000,
		});
		await expect(other.locator('[data-map-engine="openlayers"]')).toBeVisible();
		if (i === 0) expect(tileCount()).toBe(0);
		if (await wemap.isEnabled()) {
			await wemap.press("Enter");
			await expect(pane.locator("canvas.mapboxgl-canvas")).toBeVisible({
				timeout: 20000,
			});
			await expect(pane.locator(".mapboxgl-marker").first()).toBeVisible({
				timeout: 20000,
			});
			await expect.poll(tileCount).toBeGreaterThan(0);
			await expect(
				other.locator('[data-map-engine="openlayers"]'),
			).toBeVisible();
		} else
			await expect(
				pane
					.locator(".study-compare-engine-reason")
					.filter({ hasText: /WeMap/ }),
			).toBeVisible();
		if (i === 0)
			await expect(
				first.getByText(/Về OpenLayers để sửa phép đo/),
			).toContainText(distance);
		await engines
			.nth(i)
			.getByRole("button", { name: /OpenLayers/ })
			.press("Enter");
		await expect(pane.locator('[data-map-engine="openlayers"]')).toBeVisible();
		await expect(reading).toHaveText(distance);
	}
});

for (const route of ["customers", "heritage", "fieldwork"] as const) {
	test(`${route} keeps its native renderer until explicit WeMap opt-in and resets on reload`, async ({
		page,
	}) => {
		test.setTimeout(90000);
		const tiles = await mockVectorStyle(page);
		const requests: string[] = [];
		page.on("request", (request) => {
			if (request.url().includes("/api/site-visit/wemap/"))
				requests.push(request.url());
		});
		await page
			.context()
			.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
		await page.goto(
			`${base}/hue/${route}${route === "heritage" ? "?sight=ngo-mon" : ""}`,
		);
		const native = page
			.locator(
				route === "fieldwork"
					? '[data-map-engine="leaflet"] canvas'
					: '[data-map-engine="maplibre"] canvas',
			)
			.first();
		await expect(native).toBeVisible({ timeout: 20000 });
		const open = async () => {
			if (route === "heritage")
				await page.getByRole("button", { name: /Nguồn bản đồ:/ }).click();
			if (route === "customers")
				await page.locator(".hue-basemap-menu-trigger").click();
		};
		await open();
		const option = page
			.getByRole(route === "fieldwork" ? "button" : "menuitemradio", {
				name: /WeMap/,
			})
			.first();
		await expect(option).toBeVisible();
		expect(requests).toEqual([]);
		if (await option.isDisabled()) {
			await expect(
				page.getByText(/chưa cấu hình|chưa được cấu hình/i).first(),
			).toBeVisible();
			return;
		}
		await option.click();
		await expect.poll(tiles, { timeout: 20000 }).toBeGreaterThan(0);
		await expect(
			page.locator('[data-map-engine="wemap"] canvas.mapboxgl-canvas'),
		).toBeVisible();
		await open();
		if (route === "customers")
			await page.locator('[role="menuitemradio"][data-source="local"]').click();
		else if (route === "heritage")
			await page.getByRole("menuitemradio", { name: /Cố đô/ }).click();
		else
			await page
				.locator(".fieldwork-leaflet-toolbar")
				.getByRole("button", { name: /OSM|OpenStreetMap/ })
				.first()
				.click();
		await expect(native).toBeVisible({ timeout: 20000 });
		await expect(page.locator("canvas.mapboxgl-canvas")).toHaveCount(0);
		if (route === "heritage") await expect(page).toHaveURL(/sight=ngo-mon/);
		const count = requests.length;
		await page.reload();
		await expect(native).toBeVisible({ timeout: 20000 });
		expect(requests).toHaveLength(count);
	});
}

async function inspectHueBasemapMenu(page: Page) {
	const trigger = page.locator(".hue-basemap-menu-trigger");
	await expect(trigger).toBeVisible({ timeout: 15_000 });
	await expect(trigger).toBeEnabled({ timeout: 15_000 });
	if ((await trigger.getAttribute("aria-expanded")) !== "true") {
		await trigger.click();
	}
	const menu = page.locator(".hue-basemap-menu-popover");
	await expect(menu).toBeVisible({ timeout: 5_000 });
	const wemapAvailable =
		(await menu
			.locator('[role="menuitemradio"][data-source="wemap"]:enabled')
			.count()) > 0;
	await trigger.click();
	await expect(menu).toBeHidden();
	return { trigger, wemapAvailable };
}

async function selectHueBasemap(page: Page, source: "wemap" | "local") {
	const trigger = page.locator(".hue-basemap-menu-trigger");
	await expect(trigger).toBeVisible({ timeout: 15_000 });
	await expect(trigger).toBeEnabled({ timeout: 15_000 });
	if ((await trigger.getAttribute("aria-expanded")) !== "true") {
		await trigger.click();
	}
	const menu = page.locator(".hue-basemap-menu-popover");
	await expect(menu).toBeVisible({ timeout: 5_000 });
	await menu.locator(`[role="menuitemradio"][data-source="${source}"]`).click();
}

test("Huế keeps one canvas and selection while switching a proxied vector style", async ({
	page,
}) => {
	const tileCount = await mockVectorStyle(page);
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.goto(`${base}/hue`);
	const canvas = page.locator(".hue-map canvas");
	await expect(canvas).toBeVisible({ timeout: 30000 });
	await expect(page.locator("[data-map-status]")).toHaveCount(0, {
		timeout: 30000,
	});
	// §4.3: /hue exposes only configured basemap sources through the unified menu.
	const { wemapAvailable } = await inspectHueBasemapMenu(page);
	if (wemapAvailable) {
		await expect(canvas).toHaveClass(/mapboxgl-canvas/);
		await expect.poll(tileCount).toBeGreaterThan(0);
		await selectHueBasemap(page, "local");
	} else {
		expect(tileCount()).toBe(0);
	}
	await expect(canvas).toHaveClass(/maplibregl-canvas/);
	const beforeSwitch = tileCount();
	const search = page.locator("#hue-search");
	await search.fill("19753");
	await page
		.getByRole("option")
		.filter({ hasText: "Phú Xuân" })
		.first()
		.click();
	await canvas.focus();
	await page.keyboard.press("ArrowRight");
	const readout = page.locator(".hue-readout-value");
	// The camera eases after the key press; compare only once it has stopped.
	let center = "";
	await expect
		.poll(
			async () => {
				const previous = center;
				center = await readout.innerText();
				return center === previous;
			},
			{ intervals: [600] },
		)
		.toBe(true);
	if (wemapAvailable) {
		await selectHueBasemap(page, "wemap");
		await expect.poll(tileCount).toBeGreaterThan(beforeSwitch);
		await expect(page.locator(".hue-map-credits")).toHaveCount(0);
		await expect(
			page.locator('[data-map-basemap="wemap"][data-map-provider="wemap"]'),
		).toBeVisible();
		await expect(canvas).toHaveCount(1);
		await expect(canvas).toHaveClass(/mapboxgl-canvas/);
		await expect(readout).toHaveText(center);
		await selectHueBasemap(page, "local");
		await expect(
			page.locator('[data-map-basemap="local"][data-map-provider="local"]'),
		).toBeVisible();
	}
	await expect(canvas).toHaveCount(1);
	await expect(canvas).toHaveClass(/maplibregl-canvas/);
	await expect(page.locator("[data-map-status]")).toHaveCount(0);
	await expect(readout).toHaveText(center);
	await expect(page.locator(".hue-detail")).toContainText("Phú Xuân");
});

test("Huế falls back to MapLibre when the WeMap basemap fails, and retries it in place", async ({
	page,
}) => {
	let requests = 0;
	await page.route("**/api/site-visit/wemap/style.json", (route) => {
		requests++;
		return route.fulfill({ status: 204 });
	});
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.goto(`${base}/hue`);
	const canvas = page.locator(".hue-map canvas");
	await expect(canvas).toBeVisible({ timeout: 30000 });
	await expect(page.locator("[data-map-status]")).toHaveCount(0, {
		timeout: 30000,
	});
	const failed = page.locator('p[data-basemap-status="fallback"]');
	const { wemapAvailable } = await inspectHueBasemapMenu(page);
	if (wemapAvailable) {
		if ((await failed.count()) === 0) {
			await selectHueBasemap(page, "wemap");
		}
		await expect(failed).toBeVisible();
		// §5.1: a failed SDK keeps the canvas by handing it to local MapLibre.
		await expect(canvas).toHaveClass(/maplibregl-canvas/);
		await expect(page.locator(".hue-map canvas")).toHaveCount(1);
		const before = requests;
		await failed.getByRole("button").click();
		await expect.poll(() => requests, { timeout: 5000 }).toBe(before + 1);
		await expect(failed).toBeVisible();
	} else {
		// Keyless server disables WeMap from the unified menu and never triggers a failing fetch.
		expect(requests).toBe(0);
		await expect(failed).toHaveCount(0);
		await expect(canvas).toHaveClass(/maplibregl-canvas/);
	}
	await expect(page.locator(".hue-map canvas")).toHaveCount(1);
	await page.locator("#hue-search").fill("19753");
	await expect(
		page.getByRole("option").filter({ hasText: "Phú Xuân" }).first(),
	).toBeVisible();
});

test("Huế restores selection on reload, browser back and language switch", async ({
	page,
}) => {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.goto(`${base}/hue`);
	const canvas = page.locator(".hue-map canvas");
	await expect(canvas).toBeVisible({ timeout: 30000 });
	const search = page.locator("#hue-search");
	const heading = page.locator(".hue-detail-head .hue-focus");
	const choose = async (code: string, name: string) => {
		await search.fill(code);
		await expect(
			page.getByRole("listbox").getByRole("option").first(),
		).toContainText(name);
		await search.press("ArrowDown");
		await search.press("Enter");
		await expect(heading).toContainText(name);
		await expect(page).toHaveURL(
			(url) => url.searchParams.get("sel") === `wards:${code}`,
		);
	};
	await choose("19753", "Phú Xuân");
	await expect(page).toHaveURL(/sel=wards/);
	await canvas.evaluate((el) => el.setAttribute("data-original", "yes"));
	const language = page.locator(".locale-switcher select").first();
	for (const [locale, count] of [
		["en", "130,247"],
		["vi", "130.247"],
	]) {
		await language.selectOption(locale);
		await expect(page.locator(".hue-detail-glance")).toContainText(count);
		await expect(heading).toContainText("Phú Xuân");
		await expect(canvas).toHaveAttribute("data-original", "yes");
	}
	await choose("19789", "Thuận Hóa");
	await page.goBack();
	await expect(page).toHaveURL(
		(url) => url.searchParams.get("sel") === "wards:19753",
	);
	await expect(heading).toContainText("Phú Xuân");
	await page.reload();
	await expect(heading).toContainText("Phú Xuân");
	await page.locator(".hue-detail .hue-clear").first().click();
	await expect(search).toBeFocused();
	await search.fill("coffee");
	await expect(page.getByRole("listbox").getByRole("option")).toHaveCount(30);
	await search.press("PageDown");
	await expect(
		page.locator("[aria-labelledby=hue-search-heading] [role=status]"),
	).toContainText("2/");
	await search.press("Escape");
	await expect(search).toHaveValue("");
});

test("Huế displays facts and close controls without scrolling", async ({
	page,
}) => {
	test.setTimeout(150000);
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.goto(`${base}/hue`);
	const canvas = page.locator(".hue-map canvas");
	await expect(canvas).toBeVisible({ timeout: 30000 });
	const search = page.locator("#hue-search");
	for (const [width, height] of [
		[1366, 768],
		[1440, 900],
		[390, 844],
	]) {
		await page.setViewportSize({ width, height });
		for (const query of [
			"19753",
			"cau phu xuan",
			"cho dong ba",
			"cong ty tnhh my hoang",
		]) {
			await search.fill(query);
			await expect(
				page.getByRole("listbox").getByRole("option").first(),
			).toBeVisible();
			await search.press("ArrowDown");
			await search.press("Enter");
			const close = page.locator(".hue-detail-bar button");
			for (const item of [
				close,
				page.locator(".hue-detail-head .hue-focus"),
				page.locator(".hue-detail-glance"),
			])
				await expect(item, `${query} at ${width}`).toBeInViewport({
					ratio: 1,
					timeout: 4000,
				});
			if (
				width === 390 &&
				(query === "cho dong ba" || query.includes("my hoang"))
			) {
				await expect
					.poll(
						() =>
							page.evaluate(() => {
								const rect = document
									.querySelector(".hue-point-name")
									?.getBoundingClientRect();
								const sheet = document
									.querySelector(".hue-detail")
									?.getBoundingClientRect();
								return rect && sheet
									? [rect.top >= 0, rect.bottom < sheet.top]
									: null;
							}),
						{ timeout: 3500 },
					)
					.toEqual([true, true]);
			}
			await close.click({ timeout: 4000 });
			await expect(search).toBeFocused();
		}
	}
});

test("Huế measures without selecting a ward and hides private survey coordinates", async ({
	page,
}) => {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.goto(`${base}/hue`);
	const canvas = page.locator(".hue-map canvas");
	await expect(canvas).toBeVisible({ timeout: 30000 });
	const tools = page.locator(".hue-toolbox");
	await tools.locator("summary").click();
	await tools.getByRole("button", { name: "Đo khoảng cách" }).click();
	// Use the exposed map to the right of the floating search and drawing panel.
	for (const x of [480, 570])
		await canvas.click({ position: { x, y: 156 }, timeout: 4000 });
	await expect(tools).toContainText("2 điểm");
	await expect(page.locator(".hue-focus")).toHaveCount(0);
	await tools.getByRole("button", { name: "Hủy công cụ" }).click();
	await tools.getByRole("button", { name: "Bán kính" }).click();
	await canvas.click({ position: { x: 480, y: 156 }, timeout: 4000 });
	await expect(tools).toContainText("Tâm:");
	await page.locator(".hue-rail-fold").click();
	await expect(page).not.toHaveURL(/survey=/);
	await page.getByRole("button", { name: "Chia sẻ trạng thái bản đồ" }).click();
	await expect(page).toHaveURL(/survey=/);
});

test("Huế expands a real cluster to its source points", async ({ page }) => {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.goto(
		`${base}/hue?poimode=clusters&lon=107.518412&lat=16.481214&zoom=13&kinds=trade&layers=pois`,
	);
	const canvas = page.locator(".hue-map canvas");
	await expect(canvas).toBeVisible({ timeout: 30000 });
	await expect(page.locator("[data-map-status]")).toHaveCount(0, {
		timeout: 30000,
	});
	await expect(page.locator("#hue-mode")).toHaveValue("clusters");
	const share = page.getByRole("button", { name: "Chia sẻ trạng thái bản đồ" });
	await expect(async () => {
		await canvas.click();
		await expect(page.locator("[data-map-overlap]")).toBeVisible({
			timeout: 1600,
		});
	}).toPass({ timeout: 16000 });
	await page.locator(".hue-rail-fold").click();
	await share.click();
	await expect
		.poll(() => Number(new URL(page.url()).searchParams.get("zoom")))
		.toBeGreaterThan(13);
	await expect(page.locator("[data-map-overlap]")).toContainText(
		"node/14305328595",
	);
});

test("Huế exposes individual IDs for overlapping points in cluster mode", async ({
	page,
}) => {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.goto(
		`${base}/hue?poimode=clusters&lon=107.518412&lat=16.481214&zoom=17`,
	);
	const canvas = page.locator(".hue-map canvas");
	await expect(canvas).toBeVisible({ timeout: 30000 });
	const picker = page.locator('[data-map-overlap="2"]');
	await expect(async () => {
		// The SDK paints the city before restoring the z17 camera. Clicking the
		// overview can select a different landmark and move the camera again.
		await canvas.hover({ position: { x: 8, y: 150 } });
		await canvas.hover();
		await expect(page.locator(".hue-hover-card")).toContainText("Hương Toàn", {
			timeout: 1000,
		});
	}).toPass({ timeout: 15000 });
	await canvas.click();
	await expect(picker).toBeVisible();
	await expect(picker).toContainText("node/14305328595");
	await picker.getByRole("button", { name: /14305374229/ }).click();
	await page.locator(".hue-place-more summary").first().click();
	await expect(
		page.locator('.hue-detail a[href*="node/14305374229"]').first(),
	).toBeVisible();
});

test("Huế draws data received during SDK startup and supports keyboard drill-down", async ({
	page,
}) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("request", (request) => {
		if (request.url().includes("/hue/fonts/"))
			errors.push("Unexpected remote glyph request");
	});
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.goto(`${base}/hue`, { waitUntil: "domcontentloaded" });
	const canvas = page.locator(".hue-map canvas");
	await expect(canvas).toBeVisible({ timeout: 30000 });
	await expect(page.locator("[data-map-status]")).toHaveCount(0, {
		timeout: 30000,
	});
	await expect(
		page.locator("[aria-labelledby=hue-layers-heading] fieldset input"),
	).toHaveCount(6);
	await page.locator(".hue-rail-fold").click();
	await expect(
		page.getByRole("checkbox", { name: /Chỉ giữ kiệt/ }),
	).toBeEnabled();
	await expect(page.getByText("Thử lại", { exact: true })).toHaveCount(0);
	await page.locator(".hue-rail-fold").click();
	// A canvas can exist even if the SDK missed the first setData call.
	await expect(async () => {
		await canvas.click();
		await expect(page.locator(".hue-focus")).toBeVisible({ timeout: 1500 });
	}).toPass({ timeout: 20000 });
	const search = page.locator("#hue-search");
	const options = page.getByRole("listbox").getByRole("option");
	await search.fill("19753");
	await expect(options.first()).toContainText("Phú Xuân");
	await search.fill("phuong phu xuan");
	await expect(options.first()).toContainText("Phú Xuân");
	await search.press("ArrowDown");
	await search.press("Enter");
	await expect(page.locator(".hue-detail")).toContainText("người");
	await expect(page.locator(".hue-detail")).toContainText("121");
	await expect(page.locator(".hue-detail-bar button")).toBeFocused({
		timeout: 2500,
	});
	await page.keyboard.press("Escape");
	await expect(search).toBeFocused();
	await expect(page.locator(".hue-focus")).toHaveCount(0);
	await search.fill("cong ty");
	await expect(options).toHaveCount(30);
	for (let i = 0; i < 30; i++) {
		await page.keyboard.press("ArrowDown");
		await expect(search).toHaveAttribute(
			"aria-activedescendant",
			`hue-result-${i}`,
		);
	}
	await page.keyboard.press("Enter");
	await expect(page.locator(".hue-detail-bar button")).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(search).toBeFocused();
	await page.setViewportSize({ width: 390, height: 844 });
	await search.fill("cong ty");
	await expect(options).toHaveCount(30);
	await search.fill("cong ty tnhh my hoang");
	await page
		.getByRole("option")
		.filter({ hasText: /công ty/i })
		.first()
		.click();
	await expect(page.locator(".hue-map .hue-point-name")).toHaveText(
		"Công Ty TNHH Mỹ Hoàng · 16.4779662, 107.5955293",
	);
	await expect(page.locator(".hue-detail")).toContainText("WGS84");
	await page
		.context()
		.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
	await page
		.locator(".hue-detail")
		.getByRole("button", { name: "Sao chép tọa độ" })
		.click();
	await expect
		.poll(() => page.evaluate(() => navigator.clipboard.readText()))
		.toBe("16.4779662, 107.5955293");
	await expect(
		page.locator('.hue-detail a[href*="openstreetmap.org/node/"]').first(),
	).toHaveAttribute("href", /openstreetmap.org\/node\/\d+/);
	const handle = page.locator(".hue-sheet-handle");
	await handle.press("Home");
	await expect(page.locator(".hue-detail")).toHaveAttribute(
		"data-sheet",
		"collapsed",
	);
	await page.locator(".hue-rail-fold").click();
	await page
		.getByRole("checkbox", { name: /Công ty và cơ sở/ })
		.uncheck({ timeout: 4500 });
	await expect(page.locator(".hue-point-name")).toHaveCount(0);
	await search.fill("cho dong ba");
	await options
		.filter({ hasText: /Chợ Đông Ba/i })
		.first()
		.click();
	await expect(page.locator(".hue-point-name")).toContainText(/Chợ Đông Ba/i);
	await expect(
		page.locator('.hue-detail a[href*="openstreetmap.org/way/"]').first(),
	).toHaveAttribute("href", /openstreetmap.org\/way\/161714451$/);
	await page.getByRole("button", { name: "Bỏ lựa chọn" }).click();
	await page.locator("[aria-labelledby=hue-ward-fold-heading] summary").click();
	await expect(page.locator("#hue-ward-legend-heading")).toBeHidden();
	await page.getByRole("checkbox", { name: /Tô màu/ }).check();
	await expect(page.locator("#hue-ward-legend-heading")).toBeVisible();
	await page.getByRole("checkbox", { name: /Tô màu/ }).uncheck();
	await expect(page.locator("#hue-ward-legend-heading")).toBeHidden();
	await page.getByRole("checkbox", { name: /Chỉ giữ kiệt/ }).check();
	await expect(
		page.locator("[aria-labelledby=hue-layers-heading]"),
	).toContainText("259 / 30.444");
	await search.fill("kiet");
	await expect(options.first()).toContainText(/ki[ệe]t/i);
	await expect(options.filter({ hasText: /kiệt/i }).first()).toBeVisible();
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - innerWidth,
		),
	).toBeLessThanOrEqual(0);
	expect(errors).toEqual([]);
});
