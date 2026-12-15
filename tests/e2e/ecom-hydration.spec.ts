import { expect, type Page, test } from "@playwright/test";

const baseUrl = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3147";

const DESKTOP_VIEWPORTS = [
	{ width: 1366, height: 768 },
	{ width: 1280, height: 720 },
	{ width: 1440, height: 900 },
	{ width: 1920, height: 1080 },
] as const;

async function setLocaleCookie(page: Page, locale: "vi" | "en") {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: locale, url: baseUrl }]);
}

test.describe("P2-02 & P2-03: delayed-chunk Suspense isolation and pre-hydration filter sync", () => {
	for (const locale of ["vi", "en"] as const) {
		test(`P2-02 (${locale}): cold/delayed next/dynamic chunks on preset load stay inside local Suspense without unmounting to route loading`, async ({
			page,
		}) => {
			await setLocaleCookie(page, locale);
			await page.setViewportSize(
				locale === "vi"
					? { width: 1366, height: 768 }
					: { width: 1280, height: 720 },
			);

			let gateActive = false;
			let interceptedChunkCount = 0;
			let releaseChunks!: () => void;
			const chunkGate = new Promise<void>((resolve) => {
				releaseChunks = resolve;
			});
			let notifyChunkIntercepted!: () => void;
			const waitForChunkIntercept = new Promise<void>((resolve) => {
				notifyChunkIntercepted = resolve;
			});

			await page.route("**/_next/static/chunks/**", async (route) => {
				if (gateActive) {
					interceptedChunkCount += 1;
					if (interceptedChunkCount === 1) notifyChunkIntercepted();
					await chunkGate;
				}
				await route.continue();
			});

			await page.goto(`${baseUrl}/decision`);
			const sectorSelect = page.getByRole("combobox", {
				name: locale === "vi" ? "Ngành" : "Sector",
				exact: true,
			});
			await expect(sectorSelect).toBeEnabled();

			// Gate subsequent lazy chunks (VerticalPackPanel, ProvinceComparisonCharts, CapexOpexSimulator, etc.)
			gateActive = true;
			const loadPresetBtn = page.getByRole("button", {
				name: locale === "vi" ? "Nạp kịch bản mẫu" : "Load demo scenario",
			});
			await loadPresetBtn.click();

			// Wait until at least one cold dynamic chunk request is paused in flight
			await waitForChunkIntercept;
			expect(interceptedChunkCount).toBeGreaterThan(0);

			// RetailScenario, preset bar, sticky steps, and sector select must NOT unmount to src/app/decision/loading.tsx
			await expect(page.locator(".route-loading")).toHaveCount(0);
			await expect(loadPresetBtn).toBeVisible();
			await expect(sectorSelect).toBeVisible();
			await expect(sectorSelect).toHaveValue("retail");
			await expect(page.locator("nav.decision-steps")).toBeVisible();
			await expect(
				page.getByTestId("decision-dynamic-fallback").first(),
			).toBeVisible();

			// Release delayed chunks and verify local dynamic panels resolve cleanly
			gateActive = false;
			releaseChunks();

			await expect(page.getByTestId("decision-dynamic-fallback")).toHaveCount(
				0,
			);
			await expect(page.locator(".decision-chart-card").first()).toBeVisible();
			await expect(page.locator("#compare-title")).toBeVisible();
			await expect(page.locator("#score-title")).toBeVisible();

			for (const vp of DESKTOP_VIEWPORTS) {
				await page.setViewportSize(vp);
				const scrollWidth = await page.evaluate(
					() => document.documentElement.scrollWidth,
				);
				expect(scrollWidth).toBeLessThanOrEqual(vp.width);
			}
		});

		test(`P2-03 (${locale}): filters stay locked before hydration and sync DOM selection with KPIs once hydrated`, async ({
			page,
		}) => {
			await setLocaleCookie(page, locale);
			await page.setViewportSize(
				locale === "vi"
					? { width: 1366, height: 768 }
					: { width: 1440, height: 900 },
			);

			let holdHydrationChunks = true;
			let heldChunkCount = 0;
			let releaseHydration!: () => void;
			const hydrationGate = new Promise<void>((resolve) => {
				releaseHydration = resolve;
			});
			let notifyHydrationChunk!: () => void;
			const waitForHydrationChunk = new Promise<void>((resolve) => {
				notifyHydrationChunk = resolve;
			});

			await page.route("**/_next/static/chunks/**", async (route) => {
				const url = route.request().url();
				const isBootstrapChunk =
					url.includes("webpack") || url.includes("polyfills");
				if (holdHydrationChunks && !isBootstrapChunk) {
					heldChunkCount += 1;
					if (heldChunkCount === 1) notifyHydrationChunk();
					await hydrationGate;
				}
				await route.continue();
			});

			await page.goto(`${baseUrl}/customer-research`, {
				waitUntil: "domcontentloaded",
			});
			await waitForHydrationChunk;
			expect(heldChunkCount).toBeGreaterThan(0);

			const filterBar = page.getByLabel(locale === "vi" ? "Bộ lọc" : "Filters");
			const provinceSelect = filterBar.getByRole("combobox", {
				name: locale === "vi" ? "Tỉnh / Thành phố" : "Province / City",
			});
			const wardInput = filterBar.getByLabel(
				locale === "vi" ? "Phường / Xã" : "Ward / Commune",
			);
			const customerTypeSelect = filterBar.getByRole("combobox", {
				name: locale === "vi" ? "Loại khách hàng" : "Customer type",
			});
			const sectorSelect = filterBar.getByRole("combobox", {
				name: locale === "vi" ? "Ngành nghề" : "Sector",
			});
			const keywordInput = filterBar.getByLabel(
				locale === "vi"
					? "Từ khóa (điểm đau, phân khúc…)"
					: "Keyword (pain point, segment…)",
			);
			const resetBtn = filterBar.getByRole("button", {
				name: locale === "vi" ? "Đặt lại bộ lọc" : "Reset filters",
			});

			// Pre-hydration: filter bar is busy and controls are disabled so DOM cannot diverge from KPIs
			await expect(filterBar).toHaveAttribute("aria-busy", "true");
			await expect(provinceSelect).toBeDisabled();
			await expect(wardInput).toBeDisabled();
			await expect(customerTypeSelect).toBeDisabled();
			await expect(sectorSelect).toBeDisabled();
			await expect(keywordInput).toBeDisabled();
			await expect(resetBtn).toBeDisabled();
			await expect(provinceSelect).toHaveValue("");
			await expect(page.getByTestId("research-total-respondents")).toHaveText(
				"715",
			);

			// Attempt selection BEFORE hydration finishes (do NOT wait for enabled first)
			const selectBeforeHydration = provinceSelect.selectOption("01");
			await expect(provinceSelect).toHaveValue("");

			// Complete hydration while selection attempt is pending
			holdHydrationChunks = false;
			releaseHydration();
			await selectBeforeHydration;

			// Post-hydration: DOM selection and KPI/chart figures stay strictly synchronized
			await expect(filterBar).toHaveAttribute("aria-busy", "false");
			await expect(provinceSelect).toBeEnabled();
			await expect(provinceSelect).toHaveValue("01");
			await expect(page.getByTestId("research-total-respondents")).toHaveText(
				"201",
			);
			const expectedRate = locale === "vi" ? "70,3%" : "70.3%";
			await expect(page.getByTestId("research-avg-unmet")).toHaveText(
				expectedRate,
			);
			await expect(page.locator('[class*="barList"]').first()).toContainText(
				expectedRate,
			);

			for (const vp of DESKTOP_VIEWPORTS) {
				await page.setViewportSize(vp);
				const scrollWidth = await page.evaluate(
					() => document.documentElement.scrollWidth,
				);
				expect(scrollWidth).toBeLessThanOrEqual(vp.width);
			}
		});
	}
});

test("Customer Research EN hydrates cleanly at 1366x768 on first visit and reload", async ({
	page,
}) => {
	await setLocaleCookie(page, "en");
	await page.setViewportSize({ width: 1366, height: 768 });
	const issues: string[] = [];
	page.on("pageerror", (error) => issues.push(error.message));
	page.on("console", (msg) => {
		if (/hydrat|didn't match|server rendered HTML/i.test(msg.text()))
			issues.push(msg.text());
	});
	for (const action of ["cold", "warm"]) {
		if (action === "cold") await page.goto(`${baseUrl}/customer-research`);
		else await page.reload();
		await expect(page.getByLabel("Filters", { exact: true })).toHaveAttribute(
			"aria-busy",
			"false",
		);
		await expect(page.getByTestId("research-total-respondents")).toBeVisible();
		expect(issues).toEqual([]);
	}
});
