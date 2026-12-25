import { expect, type Page, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

const layerLabels = [
	"Đường bao thành phố",
	"Phường, xã",
	"Đường và kiệt",
	"Địa điểm, dịch vụ",
	"Tô màu theo dân số hồ sơ",
	"Công ty và cơ sở",
] as const;

function layers(page: Page) {
	return page.locator("[aria-labelledby=hue-layers-heading]");
}

function toggle(page: Page, name: string) {
	return layers(page).getByRole("checkbox", { name, exact: true });
}

function roadsScope(page: Page) {
	return layers(page).locator("[role=status]");
}

async function openHue(page: Page, options: { width: number; height: number }) {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.setViewportSize({ width: options.width, height: options.height });
	await page.goto(`${base}/hue`);
	const canvas = page.locator(".hue-map canvas");
	await expect(canvas).toHaveCount(1, { timeout: 30000 });
	await expect(canvas).toBeVisible({ timeout: 30000 });
	await expect(page.locator("[data-map-status]")).toHaveCount(0, {
		timeout: 30000,
	});
	return canvas;
}

async function choose(page: Page, query: string) {
	const search = page.locator("#hue-search");
	await search.fill(query);
	await search.press("ArrowDown");
	await search.press("Enter");
}

test("Huế keeps map tools and a restore control when every layer is off, and clears only coherent selections", async ({
	page,
}) => {
	test.setTimeout(150_000);
	const canvas = await openHue(page, { width: 1366, height: 768 });
	const focus = page.locator(".hue-focus");
	await expect(layers(page).locator("fieldset input")).toHaveCount(6);
	await expect(roadsScope(page)).toHaveText(["30.444 / 30.444 đoạn đường"]);

	await page.locator(".hue-rail-fold").click();
	// EC-03: population fill starts off by default; toggling it on shows the legend.
	await page.locator("[aria-labelledby=hue-ward-fold-heading] summary").click();
	const legend = page.locator("#hue-ward-legend-heading");
	await expect(legend).toBeHidden();
	await choose(page, "19753");
	await expect(focus).toHaveText("Phường Phú Xuân");
	await toggle(page, "Tô màu theo dân số hồ sơ").check();
	await expect(legend).toBeVisible();
	await toggle(page, "Tô màu theo dân số hồ sơ").uncheck();
	await expect(legend).toBeHidden();
	await expect(toggle(page, "Phường, xã")).toBeChecked();
	await expect(focus).toHaveText("Phường Phú Xuân");
	await toggle(page, "Tô màu theo dân số hồ sơ").check();
	await expect(legend).toBeVisible();

	// EC-02: the second toggle takes the selection with the last visible owner.
	await toggle(page, "Phường, xã").uncheck();
	await expect(focus).toHaveText("Phường Phú Xuân");
	await toggle(page, "Tô màu theo dân số hồ sơ").uncheck();
	await expect(focus).toHaveCount(0);
	await expect(page).not.toHaveURL(/sel=/);
	await toggle(page, "Phường, xã").check();
	await toggle(page, "Tô màu theo dân số hồ sơ").check();
	await choose(page, "cho dong ba");
	await expect(focus).toContainText(/Chợ Đông Ba/i);
	await toggle(page, "Địa điểm, dịch vụ").uncheck();
	await expect(focus).toHaveCount(0);
	await toggle(page, "Địa điểm, dịch vụ").check();
	await choose(page, "cong ty tnhh my hoang");
	await expect(focus).toContainText(/Mỹ Hoàng/i);
	await toggle(page, "Công ty và cơ sở").uncheck();
	await expect(focus).toHaveCount(0);
	await toggle(page, "Công ty và cơ sở").check();
	await choose(page, "cau phu xuan");
	await expect(focus).toContainText(/Cầu Phú Xuân/i);
	await toggle(page, "Đường và kiệt").uncheck();
	await expect(focus).toHaveCount(0);
	await toggle(page, "Đường và kiệt").check();

	// EC-04: the alley filter cannot survive the layer it filters.
	const alley = toggle(page, "Chỉ giữ kiệt, ngõ, ngách có tên");
	await alley.check();
	await expect(roadsScope(page)).toHaveText(["259 / 30.444 đoạn đường"]);
	// The filter hides the bridge that was selected, so its selection goes.
	await expect(focus).toHaveCount(0);
	await toggle(page, "Đường và kiệt").uncheck();
	await expect(alley).toBeDisabled();
	await expect(alley).not.toBeChecked();
	await expect(roadsScope(page)).toHaveCount(0);
	await toggle(page, "Đường và kiệt").check();
	await expect(alley).toBeEnabled();
	await expect(alley).not.toBeChecked();
	await expect(roadsScope(page)).toHaveText(["30.444 / 30.444 đoạn đường"]);

	// EC-01: no layer is not a dead map.
	for (const label of layerLabels) await toggle(page, label).uncheck();
	for (const label of layerLabels)
		await expect(toggle(page, label)).not.toBeChecked();
	await expect(canvas).toHaveCount(1);
	const map = page.getByRole("group", { name: "Bản đồ toàn thành phố Huế" });
	await expect(map).toBeVisible();
	for (const name of ["Phóng to", "Thu nhỏ"]) {
		await expect(page.getByRole("button", { name })).toBeVisible();
		await expect(page.getByRole("button", { name })).toBeEnabled();
	}
	await expect(page.locator(".hue-toolbox summary")).toBeVisible();
	const restore = layers(page).getByRole("button", {
		name: "Bật lại tất cả lớp",
	});
	await expect(restore).toBeVisible();
	await expect(page.locator("[data-map-status]")).toHaveCount(0);
	await page.getByRole("button", { name: "Phóng to" }).click();
	await expect(canvas).toHaveCount(1);
	await restore.click();
	for (const label of layerLabels)
		await expect(toggle(page, label)).toBeChecked();
	await expect(roadsScope(page)).toHaveText(["30.444 / 30.444 đoạn đường"]);
	await expect(page.locator("[data-map-status]")).toHaveCount(0);
});

test("Huế survives a long query, rapid choices, fast zoom, resizing and a background tab on one canvas", async ({
	page,
	context,
}) => {
	test.setTimeout(180_000);
	const canvas = await openHue(page, { width: 1366, height: 768 });
	const search = page.locator("#hue-search");
	const options = page.getByRole("listbox").getByRole("option");
	const focus = page.locator(".hue-focus");

	// EC-15: a long query is rejected without stretching the page.
	await search.fill(`${"a".repeat(64)} ${"x".repeat(448)}`);
	await expect(
		page.locator("[aria-labelledby=hue-search-heading] [role=status]"),
	).toContainText("Không tìm thấy kết quả");
	await expect(options).toHaveCount(0);
	const widths = () =>
		page.evaluate(() => {
			const rail = document.querySelector(".hue-rail");
			return {
				document: document.documentElement.scrollWidth - innerWidth,
				rail: rail ? rail.scrollWidth - rail.clientWidth : 0,
			};
		});
	expect(await widths()).toEqual({ document: 0, rail: 0 });
	await search.press("Escape");
	await expect(search).toHaveValue("");
	await search.fill("19753");
	await expect(options.first()).toContainText("Phú Xuân");
	await search.press("Escape");

	// EC-16: six picks fired back to back keep exactly the last one.
	for (const query of [
		"19753",
		"19789",
		"cho dong ba",
		"cong ty tnhh my hoang",
		"19753",
		"19789",
	])
		await choose(page, query);
	await expect(focus).toHaveCount(1);
	await expect(focus).toHaveText("Phường Thuận Hóa");
	await expect(page).toHaveURL((url) =>
		Boolean(url.searchParams.get("sel") === "wards:19789"),
	);

	// EC-17: a burst of zoom steps keeps one canvas, its layers and hit testing.
	for (let step = 0; step < 12; step++)
		await page.getByRole("button", { name: "Phóng to" }).click();
	for (let step = 0; step < 3; step++)
		await page.getByRole("button", { name: "Thu nhỏ" }).click();
	await expect(canvas).toHaveCount(1);
	await expect(page.locator("[data-map-status]")).toHaveCount(0);
	await expect(focus).toHaveText("Phường Thuận Hóa");
	await page.getByRole("button", { name: "Bỏ lựa chọn" }).click();
	await expect(focus).toHaveCount(0);
	await expect(async () => {
		await canvas.click();
		await expect(focus).toBeVisible({ timeout: 1500 });
	}).toPass({ timeout: 20000 });

	// EC-18: the canvas follows its own box and keeps drawing after each resize.
	const surface = page.locator(".hue-map");
	for (const [width, height] of [
		[1024, 700],
		[1440, 820],
		[1366, 768],
	]) {
		await page.setViewportSize({ width, height });
		await expect
			.poll(
				async () => {
					const box = await canvas.boundingBox();
					const frame = await surface.boundingBox();
					return box && frame ? Math.abs(frame.width - box.width) : null;
				},
				{ timeout: 10000 },
			)
			.toBeLessThanOrEqual(3);
		const box = await canvas.boundingBox();
		expect(box?.height, `${width}×${height} canvas height`).toBeGreaterThan(
			200,
		);
		await expect(page.locator("[data-map-status]")).toHaveCount(0);
	}
	await expect(focus).toHaveCount(1);
	await expect(async () => {
		await canvas.click();
		await expect(focus).toBeVisible({ timeout: 1500 });
	}).toPass({ timeout: 20000 });

	// EC-19: leaving the tab and coming back reuses the same map instance.
	const kept = await canvas.evaluate((element) => {
		element.setAttribute("data-original", "yes");
		return element.getBoundingClientRect().width;
	});
	const other = await context.newPage();
	await other.goto("about:blank");
	await other.bringToFront();
	await page.bringToFront();
	await expect(canvas).toHaveCount(1);
	await expect(page.locator(".hue-map canvas[data-original=yes]")).toHaveCount(
		1,
	);
	await expect(page.locator("[data-map-status]")).toHaveCount(0);
	await expect
		.poll(async () => (await canvas.boundingBox())?.width ?? 0)
		.toBeGreaterThanOrEqual(kept - 1);
	await page.getByRole("button", { name: "Bỏ lựa chọn" }).click();
	await expect(async () => {
		await canvas.click();
		await expect(focus).toBeVisible({ timeout: 1500 });
	}).toPass({ timeout: 20000 });
	await other.close();
});

test("Huế isolates a failed GeoJSON, offers one retry, and holds a slow one without blocking the rest", async ({
	browser,
}) => {
	test.setTimeout(180_000);
	const poisFile = "/hue/pois.geojson";
	const isPois = (url: string) => new URL(url).pathname === poisFile;

	const failing = await browser.newContext();
	const failed = await failing.newPage();
	let poisRequests = 0;
	let poisFails = true;
	await failed.route("**/hue/**", async (route) => {
		if (isPois(route.request().url())) {
			poisRequests += 1;
			if (poisFails) return route.abort("failed");
		}
		return route.continue();
	});
	await openHue(failed, { width: 1280, height: 900 });
	await failed.locator(".hue-rail-fold").click();
	await failed.locator("[aria-labelledby=hue-load-heading] summary").click();
	const rows = failed.locator(".hue-statuses li");
	const poisRow = rows.filter({ hasText: "Địa điểm, dịch vụ" });
	await expect(poisRow).toContainText("Lỗi:");
	await expect(poisRow.getByRole("button", { name: "Thử lại" })).toHaveCount(1);
	for (const [name, count] of [
		["Đường bao thành phố", "1 đối tượng"],
		["Phường, xã", "40 đối tượng"],
		["Đường và kiệt", "30.444 đối tượng"],
		["Công ty và cơ sở", "951 đối tượng"],
	])
		await expect(rows.filter({ hasText: name })).toContainText(count);
	await expect(failed.locator(".hue-scope-stats")).toContainText(
		"Chưa tải dữ liệu",
	);
	await expect(failed.locator(".hue-scope-stats")).toContainText("30.444");
	await expect(failed.locator(".hue-map canvas")).toHaveCount(1);
	await failed.locator("#hue-search").fill("19753");
	await expect(
		failed.getByRole("listbox").getByRole("option").first(),
	).toContainText("Phú Xuân");
	await expect(rows.locator("button.hue-retry")).toHaveCount(1);

	// The retry refetches only the file that failed.
	poisFails = false;
	await poisRow.getByRole("button", { name: "Thử lại" }).click();
	await expect(poisRow).toContainText("2.935 đối tượng", { timeout: 20000 });
	await expect.poll(() => poisRequests).toBe(2);
	await expect(rows.locator("button.hue-retry")).toHaveCount(0);
	await expect(failed.locator(".hue-scope-stats")).toContainText("2.935 điểm");
	await expect(rows.filter({ hasText: "Đường và kiệt" })).toContainText(
		"30.444 đối tượng",
	);
	await expect(failed.locator("[data-map-status]")).toHaveCount(0);
	await failing.close();

	// A slow file shows its own pending state while the other layers work.
	const slow = await browser.newContext();
	const pending = await slow.newPage();
	let release = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	let held = 0;
	await pending.route("**/hue/**", async (route) => {
		if (isPois(route.request().url())) {
			held += 1;
			if (held === 1) await gate;
		}
		return route.continue();
	});
	await openHue(pending, { width: 1280, height: 900 });
	await pending.locator(".hue-rail-fold").click();
	await pending.locator("[aria-labelledby=hue-load-heading] summary").click();
	await expect.poll(() => held, { timeout: 20000 }).toBeGreaterThan(0);
	const pendingRow = pending.locator(".hue-statuses li").filter({
		hasText: "Địa điểm, dịch vụ",
	});
	await expect(pendingRow).toContainText("Đang tải…");
	await expect(
		pending.locator(".hue-statuses li").filter({ hasText: "Đường và kiệt" }),
	).toContainText("30.444 đối tượng");
	await pending.locator("#hue-search").fill("19753");
	await expect(
		pending.getByRole("listbox").getByRole("option").first(),
	).toContainText("Phú Xuân");
	try {
		await pendingRow
			.getByRole("button", { name: "Thử lại" })
			.click({ timeout: 6000 });
		await expect(pendingRow).toContainText("2.935 đối tượng", {
			timeout: 20000,
		});
		expect(held).toBe(2);
	} finally {
		release();
	}
	await expect(pending.locator(".hue-scope-stats")).toContainText("2.935 điểm");
	await slow.close();
});

test("Huế offers the map fallback and keeps keyboard search and lists usable without WebGL", async ({
	page,
}) => {
	test.setTimeout(150_000);
	// No GPU here: every WebGL context request fails, as on a blocked browser.
	await page.addInitScript(() => {
		const original = HTMLCanvasElement.prototype.getContext;
		const patched = function (
			this: HTMLCanvasElement,
			type: string,
			...rest: unknown[]
		) {
			if (type.toLowerCase().includes("webgl")) return null;
			return (original as unknown as (...args: unknown[]) => unknown).call(
				this,
				type,
				...rest,
			);
		};
		HTMLCanvasElement.prototype.getContext =
			patched as unknown as typeof HTMLCanvasElement.prototype.getContext;
	});
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.goto(`${base}/hue`);
	const fallback = page.locator("[data-map-status=unsupported]");
	await expect(fallback).toBeVisible({ timeout: 30000 });
	await expect(fallback.locator("h2")).toHaveText(
		"Phiên trình duyệt này hiện không khởi tạo được bản đồ WebGL",
	);
	await expect(fallback).toContainText("772");
	await expect(fallback.getByRole("button", { name: "Thử lại" })).toBeVisible();

	const search = page.locator("#hue-search");
	const options = page.getByRole("listbox").getByRole("option");
	const focus = page.locator(".hue-focus");
	await search.fill("19753");
	await expect(options.first()).toContainText("Phú Xuân");
	await search.fill("coffee");
	await expect(options).toHaveCount(30, { timeout: 15000 });
	await search.fill("19753");
	await search.press("ArrowDown");
	await expect(search).toHaveAttribute("aria-activedescendant", "hue-result-0");
	await search.press("Enter");
	await expect(focus).toHaveText("Phường Phú Xuân");
	await expect(page.locator(".hue-detail-glance")).toContainText("130.247");
	await expect(page.locator(".hue-detail-bar button")).toBeFocused({
		timeout: 2500,
	});
	await page.keyboard.press("Escape");
	await expect(search).toBeFocused();
	await expect(focus).toHaveCount(0);

	await page.locator(".hue-rail-fold").click();
	// The tabular alternatives keep reporting the same source counts.
	await expect(page.locator(".hue-scope-stats")).toContainText("1.432.986");
	await expect(page.locator(".hue-scope-stats")).toContainText("30.444");
	await page.locator("[aria-labelledby=hue-ward-fold-heading] summary").click();
	await expect(page.locator("#hue-ward-legend-heading")).toBeHidden();
	await toggle(page, "Tô màu theo dân số hồ sơ").check();
	await expect(page.locator("#hue-ward-legend-heading")).toBeVisible();
	await choose(page, "19789");
	await expect(focus).toHaveText("Phường Thuận Hóa");
	await expect(fallback).toBeVisible();
});

test("Huế keeps the detail card readable when the selected marker sits on the map edge", async ({
	page,
}) => {
	test.setTimeout(150_000);
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.setViewportSize({ width: 1366, height: 768 });
	// The map is full-bleed and the place card floats over its left edge, so the
	// canvas is as wide as the stage, not the 576 px a side column left. Measure
	// the layout instead of remembering a figure: the marker belongs 14 px inside
	// the right edge of the map that is actually drawn.
	await page.goto(`${base}/hue`);
	const mapCanvas = page.locator(".hue-map canvas");
	await expect(mapCanvas).toBeVisible({ timeout: 30000 });
	const layout = await mapCanvas.boundingBox();
	if (!layout) throw new Error("Missing map canvas");
	expect(layout.width).toBeGreaterThan(240);
	// Restore the actual Mỹ Hoàng marker 14 px inside the selected layout's
	// right edge. A drag has inertia and the popup centre is not its anchor.
	const markerLon = 107.5955293;
	const zoom = 16;
	const pixelsPerDegree = (512 * 2 ** zoom) / 360;
	const lon = markerLon - (layout.width / 2 - 14) / pixelsPerDegree;
	await page.goto(
		`${base}/hue?sel=companies:node/14305328588&lat=16.4779662&zoom=${zoom}&lon=${lon}`,
	);
	const canvas = page.locator(".hue-map canvas");
	const focus = page.locator(".hue-focus");
	await expect(focus).toContainText(/Mỹ Hoàng/i);
	const label = page.locator(".hue-point-name");
	await expect(label).toHaveText(/Mỹ Hoàng/i, { timeout: 20000 });
	await label.scrollIntoViewIfNeeded();
	await expect(async () => {
		const frame = await canvas.boundingBox();
		const box = await label.boundingBox();
		if (!frame || !box) throw new Error("Missing map or popup");
		const right = frame.x + frame.width;
		await expect(label).toHaveClass(/popup-anchor-right/);
		// The SDK puts the right tip 14 px left of the point, before fitLabel shifts it.
		const shift = await label.evaluate(
			(el) => Number.parseFloat(getComputedStyle(el).translate) || 0,
		);
		const inset = right - (box.x + box.width - shift + 14);
		expect(inset).toBeGreaterThanOrEqual(0);
		expect(inset).toBeLessThanOrEqual(24);
		expect(box.x).toBeGreaterThanOrEqual(frame.x);
		expect(box.x + box.width).toBeLessThanOrEqual(right);
		expect(box.y).toBeGreaterThanOrEqual(frame.y);
		expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height);
		// The floating place card owns the map's left edge, so the label has to
		// stay clear of it rather than sliding under it.
		const place = await page.locator(".hue-detail").boundingBox();
		if (!place) throw new Error("Missing place card");
		expect(box.x).toBeGreaterThanOrEqual(place.x + place.width);
	}).toPass({ timeout: 10000 });
	// EC-25: the detail card keeps its heading, facts and close control.
	const card = page.locator(".hue-detail");
	await expect(card).toBeVisible();
	for (const part of [
		card.locator(".hue-detail-head .hue-focus"),
		card.locator(".hue-detail-glance"),
		card.locator(".hue-detail-bar button"),
	]) {
		await expect(part).toBeInViewport({ ratio: 1 });
	}
	await expect(card.locator(".hue-detail-head .hue-focus")).toContainText(
		/Mỹ Hoàng/i,
	);
	const box = await card.boundingBox();
	expect(box).not.toBeNull();
	expect(box ? box.x + box.width : null).toBeLessThanOrEqual(1366);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - innerWidth,
		),
	).toBeLessThanOrEqual(0);
	await expect(label).toBeInViewport();
	await card.locator(".hue-detail-bar button").click();
	await expect(focus).toHaveCount(0);
	await expect(page.locator("#hue-search")).toBeFocused();
});
