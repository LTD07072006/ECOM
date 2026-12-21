import type { Browser, BrowserContext, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

/**
 * FIX-03 and FIX-04 of the `/hue` repair round, measured on the real page at the
 * two desktop sizes the acceptance sheet names.
 *
 * FIX-03 — at z13.5 the Huế core used to draw 968 purple company rings on top of
 * the POI pins, and the names stacked. The sample sites now fold into counted
 * bubbles, so the core carries a handful of purple discs instead of a blanket.
 * The measurement reads the composited canvas: a screenshot of one map band is
 * decoded in the page and every pixel is classified. A second sample at z16 is
 * the positive control — if the badges stop painting there, the detector is
 * wrong and the test says so instead of passing on an empty canvas.
 *
 * FIX-04 — `Tối (Heatmap)` used to stay bright at mid zoom: proxied layers with
 * no role kept the vendor's fill and the ward choropleth painted its population
 * bands at 0.82 over the dark canvas. The mode is now dark at z11 and at z14, so
 * the same band is sampled in both modes at both zooms: the dark mean luminance
 * has to be a fraction of the bright one and most pixels have to be the canvas
 * colour `#102632` (plus the faint 0.14 ward wash).
 *
 * Nothing leaves this machine: the basemap is the local one (the page only asks
 * the WeMap proxy when a token is configured, and the run has none), and every
 * non-local request is aborted and reported.
 */

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

/** Desktop sizes of the acceptance sheet. */
const sizes = [
	{ width: 1366, height: 768 },
	{ width: 1440, height: 900 },
] as const;

/** The Huế core: Thuận Hóa / Phú Xuân, where the 968 sample sites sit. */
// Published company point in a dense cluster, for a positive badge control.
const core = { lon: 107.603044, lat: 16.4601795 };

/** The canvas colour a dark basemap paints. */
const darkCanvas = { r: 16, g: 38, b: 50 };

/** V5 company rings and the existing zoomed-out cluster colours. */
const companyFills = [
	{ r: 0x17, g: 0x4b, b: 0x68 },
	{ r: 0x86, g: 0x2b, b: 0xab },
	{ r: 0x55, g: 0x46, b: 0xac },
];

type Guard = {
	errors: string[];
	remote: Set<string>;
	proxy: string[];
};

function watch(page: Page): Guard {
	const guard: Guard = { errors: [], remote: new Set(), proxy: [] };
	page.on("console", (message) => {
		if (message.type() === "error") guard.errors.push(message.text());
	});
	page.on("pageerror", (error) => guard.errors.push(error.message));
	page.on("request", (request) => {
		let url: URL;
		try {
			url = new URL(request.url());
		} catch {
			return;
		}
		if (!["127.0.0.1", "localhost", "::1"].includes(url.hostname))
			guard.remote.add(url.origin);
		if (url.pathname.startsWith("/api/site-visit/wemap"))
			guard.proxy.push(url.pathname);
	});
	return guard;
}

/** One fresh context per size: no cache from the previous run, VI locale. */
async function freshContext(
	browser: Browser,
	size: { width: number; height: number },
): Promise<{ context: BrowserContext; page: Page; guard: Guard }> {
	const context = await browser.newContext({
		viewport: { width: size.width, height: size.height },
	});
	await context.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	// Offline by construction: only this origin is reachable by any route.
	await context.route("**/*", (route) => {
		const url = new URL(route.request().url());
		if (["127.0.0.1", "localhost", "::1"].includes(url.hostname))
			return route.continue();
		return route.abort("blockedbyclient");
	});
	const page = await context.newPage();
	return { context, page, guard: watch(page) };
}

async function expectClean(guard: Guard) {
	expect(guard.errors, "console errors and uncaught exceptions").toEqual([]);
	expect([...guard.remote], "requests that left this machine").toEqual([]);
	expect(guard.proxy, "WeMap proxy calls with no token configured").toEqual([]);
}

/** Opens the map at a camera and waits until the SDK board is drawable. */
async function openMap(page: Page, zoom: number, background = false) {
	// Isolate the ward wash and base from intentionally bright POI sprites and road labels.
	const layers = background ? "&layers=city,wards,population" : "";
	await page.goto(
		`${base}/hue?lon=${core.lon}&lat=${core.lat}&zoom=${zoom}${layers}`,
		{
			waitUntil: "domcontentloaded",
			timeout: 120_000,
		},
	);
	await expect(page.locator(".hue-map canvas")).toHaveCount(1, {
		timeout: 120_000,
	});
	// The mode strip is React's own sign that the SDK map reported ready.
	await expect(page.locator(".hue-map-modes")).toBeVisible({
		timeout: 120_000,
	});
	await expect(page.locator("[data-map-status]")).toHaveCount(0);
}

/**
 * Confirms the camera the link asked for by sharing the state back and reading
 * the URL. A camera that never applied would otherwise be sampled silently.
 */
async function cameraZoom(page: Page, wanted: number) {
	const tray = page.locator(".hue-rail-fold");
	if ((await tray.getAttribute("aria-expanded")) === "false")
		await tray.click();
	await page
		.getByRole("button", { name: "Chia sẻ trạng thái bản đồ" })
		.click({ timeout: 20_000 });
	await expect
		.poll(() => Number(new URL(page.url()).searchParams.get("zoom")), {
			timeout: 20_000,
		})
		.toBeCloseTo(wanted, 1);
	await tray.click();
}

test("Huế waits for the linked camera before allowing a share", async ({
	browser,
}) => {
	const { context, page, guard } = await freshContext(browser, {
		width: 1366,
		height: 768,
	});
	let release!: () => void;
	const boundaries = new Promise<void>((resolve) => {
		release = resolve;
	});
	const held = new Set<string>();
	// Boundary preloads carry a content version (?v=…), so match the path only.
	await page.route(
		(url) => /^\/hue\/(city|wards)\.geojson$/.test(url.pathname),
		async (route) => {
			held.add(new URL(route.request().url()).pathname);
			await boundaries;
			await route.continue();
		},
	);
	try {
		await openMap(page, 16);
		await expect.poll(() => held.size).toBe(2);
		await page.locator(".hue-rail-fold").click();
		const share = page.getByRole("button", {
			name: "Chia sẻ trạng thái bản đồ",
		});
		await expect(share).toBeDisabled({ timeout: 1500 });
		release();
		await cameraZoom(page, 16);
		await expectClean(guard);
	} finally {
		release();
		await context.close();
	}
});

type Sample = {
	width: number;
	height: number;
	/** Mean of (r + g + b) / 3 over the band, 0–255. */
	mean: number;
	/** Share of pixels painted in a company sprite colour. */
	companies: number;
	/** Share of pixels within reach of the dark canvas colour. */
	darkCanvas: number;
};

/**
 * One band of the map, decoded in the page. The band avoids the floating search
 * box at the top and the toolbox at the bottom right, so it measures data only.
 */
async function sampleMap(page: Page): Promise<Sample> {
	await page.locator(".hue-map canvas").scrollIntoViewIfNeeded();
	await page.mouse.move(1, 1);
	const box = await page.locator(".hue-map canvas").boundingBox();
	if (!box) throw new Error("the map has no box");
	const clip = {
		x: Math.round(box.x + box.width * 0.33),
		y: Math.round(box.y + box.height * 0.33),
		width: Math.round(box.width * 0.42),
		height: Math.round(box.height * 0.32),
	};
	const shot = await page.screenshot({ clip });
	return page.evaluate(
		async (args: {
			png: string;
			companies: { r: number; g: number; b: number }[];
			canvas: { r: number; g: number; b: number };
		}): Promise<Sample> => {
			const image = new Image();
			image.src = `data:image/png;base64,${args.png}`;
			await image.decode();
			const surface = document.createElement("canvas");
			surface.width = image.width;
			surface.height = image.height;
			const context = surface.getContext("2d");
			if (!context) throw new Error("no 2d context to read the map band");
			context.drawImage(image, 0, 0);
			const { data } = context.getImageData(0, 0, image.width, image.height);
			const near = (
				r: number,
				g: number,
				b: number,
				to: { r: number; g: number; b: number },
				tolerance: number,
			) =>
				Math.abs(r - to.r) <= tolerance &&
				Math.abs(g - to.g) <= tolerance &&
				Math.abs(b - to.b) <= tolerance;
			let sum = 0;
			let companies = 0;
			let canvas = 0;
			const pixels = data.length / 4;
			for (let index = 0; index < data.length; index += 4) {
				const r = data[index] ?? 0;
				const g = data[index + 1] ?? 0;
				const b = data[index + 2] ?? 0;
				sum += (r + g + b) / 3;
				if (args.companies.some((fill) => near(r, g, b, fill, 26)))
					companies += 1;
				if (near(r, g, b, args.canvas, 18)) canvas += 1;
			}
			return {
				width: image.width,
				height: image.height,
				mean: sum / pixels,
				companies: companies / pixels,
				darkCanvas: canvas / pixels,
			};
		},
		{
			png: shot.toString("base64"),
			companies: companyFills,
			canvas: darkCanvas,
		},
	);
}

/** Switches the basemap mode through its own radio, as a reader would. */
async function setMode(page: Page, mode: "light" | "dark") {
	await page
		.locator(`input[name="hue-map-mode"][value="${mode}"]`)
		.check({ timeout: 20_000 });
	await expect(page.locator(".hue-map-modes")).toHaveAttribute(
		"data-mode",
		mode,
	);
	await expect(page.locator(".hue-stage")).toHaveAttribute(
		"data-map-mode",
		mode,
	);
}

for (const size of sizes) {
	const label = `${size.width}×${size.height}`;

	test(`FIX-04 the dark basemap is dark at z11 and z14 — ${label}`, async ({
		browser,
	}) => {
		test.setTimeout(300_000);
		const { context, page, guard } = await freshContext(browser, size);
		try {
			for (const zoom of [11, 14]) {
				await openMap(page, zoom, true);
				await cameraZoom(page, zoom);
				await setMode(page, "light");
				const bright = await sampleMap(page);
				await setMode(page, "dark");
				await expect
					.poll(async () => (await sampleMap(page)).mean)
					.toBeLessThan(60);
				await expect
					.poll(async () => (await sampleMap(page)).darkCanvas)
					.toBeGreaterThan(0.5);
				const dark = await sampleMap(page);
				// A shipped page cannot fail these without a real regression.
				expect(
					bright.mean,
					`z${zoom}: the bright basemap has to be readable (${bright.mean.toFixed(1)})`,
				).toBeGreaterThan(60);
				expect(
					dark.mean,
					`z${zoom}: dark mean luminance ${dark.mean.toFixed(1)} vs bright ${bright.mean.toFixed(1)}`,
				).toBeLessThan(60);
				expect(
					dark.mean / bright.mean,
					`z${zoom}: dark ${dark.mean.toFixed(1)} must be well under bright ${bright.mean.toFixed(1)}`,
				).toBeLessThan(0.4);
				// #102632 itself, plus the 0.14 ward wash over it.
				expect(
					dark.darkCanvas,
					`z${zoom}: share of #102632 pixels ${(dark.darkCanvas * 100).toFixed(1)}%`,
				).toBeGreaterThan(0.5);
			}
			await expectClean(guard);
		} finally {
			await context.close();
		}
	});

	test(`FIX-03 the core is counted bubbles, not 968 rings — ${label}`, async ({
		browser,
	}) => {
		test.setTimeout(300_000);
		const { context, page, guard } = await freshContext(browser, size);
		try {
			await openMap(page, 13.5);
			await cameraZoom(page, 13.5);
			const core13 = await sampleMap(page);
			// Positive control: the same detector must see the badges when close.
			await openMap(page, 16);
			await cameraZoom(page, 16);
			// The SDK can fade badges out and back in while it places labels.
			// Require two consecutive passing samples, not a single transient peak.
			await expect(async () => {
				for (let frame = 0; frame < 2; frame++) {
					const near16 = await sampleMap(page);
					expect(
						near16.companies,
						`z16: the company badges paint ${(near16.companies * 100).toFixed(3)}% of the band`,
					).toBeGreaterThan(0.002);
				}
			}).toPass({ timeout: 10_000 });
			expect(
				core13.companies,
				`z13.5: ${(core13.companies * 100).toFixed(1)}% of the core is company ink, so the 968 rings still blanket it`,
			).toBeLessThan(0.25);
			await expectClean(guard);
		} finally {
			await context.close();
		}
	});
}
