import { expect, type Page, test } from "@playwright/test";

const baseUrl = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3147";
const SURVEYS_API = /\/api\/customer-research\/surveys/;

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

function makeUserRecord(index: number, provinceCode = "01") {
	const provinceName = provinceCode === "79" ? "TP. Hồ Chí Minh" : "Hà Nội";
	return {
		id: `user-sync-${index}`,
		provinceCode,
		provinceName,
		wardOrCommune: `Phường ${index}`,
		sector: "retail",
		customerType: "b2c" as const,
		segmentLabel: `Segment ${index}`,
		demographicsOrOrg: "25-35",
		painPoint: `Pain point ${index}`,
		unmetNeedsRate: 65,
		preferredChannels: [
			{ channel: "Sàn TMĐT", sharePercent: 60 },
			{ channel: "Livestream", sharePercent: 40 },
		],
		wtpBand: "100–300 nghìn đồng/lần mua",
		purchaseFrequency: "Hàng tuần",
		sampleSize: 20,
		periodLabel: "2026-12",
		sourceLabel: "Direct survey",
		origin: "user" as const,
		createdAt: "2026-12-13T00:00:00.000Z",
	};
}

test.describe("FE-01, FE-12, FE-13: /decision desktop flows (VI & EN)", () => {
	for (const locale of ["vi", "en"] as const) {
		test(`FE-01: sticky step strip stays below header across viewports and navigates both directions by mouse and keyboard ${locale}`, async ({
			page,
		}) => {
			await setLocaleCookie(page, locale);
			await page.setViewportSize({ width: 1366, height: 768 });
			await page.goto(`${baseUrl}/decision`);
			await page.waitForLoadState("networkidle");

			// Wait until hydration enables sector selection (regression #12)
			const sectorSelect = page.getByRole("combobox", {
				name: locale === "vi" ? "Ngành" : "Sector",
				exact: true,
			});
			await expect(sectorSelect).toBeEnabled();

			await page
				.getByRole("button", { name: /Nạp kịch bản mẫu|Load demo scenario/ })
				.click();
			await page
				.getByRole("button", { name: /Tới Bảng so sánh|Jump to Comparison/ })
				.click();

			const stepsNav = page.locator("nav.decision-steps");
			const header = page.locator("header.site-header");
			await expect(stepsNav).toBeVisible();

			const verifyStepStripAndTargets = async () => {
				// The preset jump scrolls smoothly. Wait for the actual sticky position
				// before measuring hit targets instead of sampling an off-screen strip.
				await expect
					.poll(async () => {
						const headerBox = await header.boundingBox();
						const stepsBox = await stepsNav.boundingBox();
						if (!headerBox || !stepsBox) return false;
						const headerBottom = headerBox.y + headerBox.height;
						return (
							stepsBox.y >= headerBottom - 1 &&
							stepsBox.y <= headerBottom + 16 &&
							stepsBox.y + stepsBox.height <=
								(await page.evaluate(() => innerHeight))
						);
					})
					.toBe(true);
				const headerBox = await header.boundingBox();
				const stepsBox = await stepsNav.boundingBox();
				expect(headerBox).not.toBeNull();
				expect(stepsBox).not.toBeNull();
				if (!headerBox || !stepsBox) return;

				expect(stepsBox.y).toBeGreaterThanOrEqual(
					headerBox.y + headerBox.height - 1,
				);

				const links = stepsNav.locator("a");
				await expect(links).toHaveCount(5);

				const count = await links.count();
				for (let i = 0; i < count; i += 1) {
					const link = links.nth(i);
					await expect(link).toBeVisible();
					const box = await link.boundingBox();
					expect(box).not.toBeNull();
					if (!box) continue;
					const hitHref = await page.evaluate(
						({ x, y }) => {
							const el = document.elementFromPoint(x, y);
							return el?.closest("a")?.getAttribute("href") ?? null;
						},
						{ x: box.x + box.width / 2, y: box.y + box.height / 2 },
					);
					const expectedHref = await link.getAttribute("href");
					expect(hitHref).toBe(expectedHref);
				}
			};

			await verifyStepStripAndTargets();

			// Forward & backward mouse clicks across all 5 steps
			const links = stepsNav.locator("a");
			const order = [0, 1, 2, 3, 4, 3, 2, 1, 0];
			for (const idx of order) {
				const link = links.nth(idx);
				const href = await link.getAttribute("href");
				expect(href).toBeTruthy();
				if (!href) continue;
				await link.click();
				await verifyStepStripAndTargets();
				const heading = page.locator(href);
				await expect(heading).toBeVisible();
				const stepsBox = await stepsNav.boundingBox();
				const headingBox = await heading.boundingBox();
				expect(stepsBox).not.toBeNull();
				expect(headingBox).not.toBeNull();
				if (stepsBox && headingBox) {
					expect(headingBox.y).toBeGreaterThanOrEqual(
						stepsBox.y + stepsBox.height - 2,
					);
					const hitId = await page.evaluate(
						({ x, y }) =>
							document.elementFromPoint(x, y)?.closest("[id]")?.id ?? null,
						{
							x: headingBox.x + Math.min(headingBox.width / 2, 40),
							y: headingBox.y + headingBox.height / 2,
						},
					);
					expect(hitId).toBe(href.slice(1));
				}
			}

			// Keyboard bidirectional navigation (Tab / Shift+Tab + Enter)
			await links.nth(0).focus();
			await expect(links.nth(0)).toBeFocused();
			for (let i = 0; i < 4; i += 1) {
				await page.keyboard.press("Tab");
				await expect(links.nth(i + 1)).toBeFocused();
				await page.keyboard.press("Enter");
				const href = await links.nth(i + 1).getAttribute("href");
				expect(href).toBeTruthy();
				if (!href) continue;
				const heading = page.locator(href);
				const stepsBox = await stepsNav.boundingBox();
				const headingBox = await heading.boundingBox();
				if (stepsBox && headingBox) {
					expect(headingBox.y).toBeGreaterThanOrEqual(
						stepsBox.y + stepsBox.height - 2,
					);
				}
			}
			for (let i = 4; i > 0; i -= 1) {
				await page.keyboard.press("Shift+Tab");
				await expect(links.nth(i - 1)).toBeFocused();
				await page.keyboard.press("Enter");
			}

			// Check all 4 desktop viewports for FE-01 & zero horizontal overflow
			for (const vp of DESKTOP_VIEWPORTS) {
				await page.setViewportSize(vp);
				await links.nth(2).click();
				await verifyStepStripAndTargets();
				const scrollWidth = await page.evaluate(
					() => document.documentElement.scrollWidth,
				);
				expect(scrollWidth).toBeLessThanOrEqual(vp.width);
			}
		});
	}

	test("FE-12 & FE-13: preset syncs screening sector and chart labels/units match table in VI and EN", async ({
		page,
	}) => {
		await setLocaleCookie(page, "vi");
		await page.setViewportSize({ width: 1366, height: 768 });
		await page.goto(`${baseUrl}/decision`);
		await page.waitForLoadState("networkidle");

		const wizardSelect = page.getByRole("combobox", {
			name: "Ngành lọc địa điểm",
		});
		const sectorSelect = page.getByRole("combobox", {
			name: "Ngành",
			exact: true,
		});
		await expect(sectorSelect).toBeEnabled();

		await page.getByRole("button", { name: "Nạp kịch bản mẫu" }).click();
		await expect(sectorSelect).toHaveValue("retail");
		await expect(wizardSelect).toHaveValue("retail");

		// Manually change wizard sector, run screening, then reload preset
		await wizardSelect.selectOption("logistics");
		await page.getByRole("button", { name: "Sàng lọc địa điểm" }).click();
		await expect(page.getByTestId("screening-scope-note")).toContainText(
			/Logistics/i,
		);
		await page.getByRole("button", { name: "Nạp kịch bản mẫu" }).click();
		await expect(sectorSelect).toHaveValue("retail");
		await expect(wizardSelect).toHaveValue("retail");

		// FE-13 in VI: chart titles, units, SVG <title>, and 2-axis scatter match table
		const chartCard = page.locator(".decision-chart-card").first();
		await expect(chartCard).toContainText(
			"Doanh thu bán lẻ và dịch vụ tiêu dùng",
		);
		await expect(chartCard).toContainText("Lực lượng lao động");
		await expect(chartCard).toContainText("tỷ đồng");
		await expect(chartCard).toContainText("nghìn người");
		await expect(chartCard).not.toContainText("billion VND");
		await expect(chartCard).not.toContainText("thousand people");

		const barSvgLabels = await chartCard
			.locator("svg.decision-chart-svg")
			.evaluateAll((svgs) =>
				svgs.map((svg) => ({
					ariaLabel: svg.getAttribute("aria-label"),
					title: svg.querySelector("title")?.textContent ?? "",
				})),
			);
		expect(barSvgLabels[0]?.ariaLabel).toContain(
			"Doanh thu bán lẻ và dịch vụ tiêu dùng",
		);
		expect(barSvgLabels[0]?.ariaLabel).toContain("tỷ đồng");
		expect(barSvgLabels[0]?.title).toContain("tỷ đồng");

		await chartCard.getByRole("button", { name: "Định vị 2 trục" }).click();
		const scatterSvg = chartCard.locator("svg.decision-chart-svg--scatter");
		await expect(scatterSvg).toContainText(
			"Doanh thu bán lẻ và dịch vụ tiêu dùng (tỷ đồng)",
		);
		await expect(scatterSvg).toContainText("Lực lượng lao động (nghìn người)");

		// Switch to EN and verify chart labels/units match EN table
		await page
			.getByRole("combobox", { name: "Ngôn ngữ", exact: true })
			.selectOption("en");
		await expect(page.locator("html")).toHaveAttribute("lang", "en");
		await expect(chartCard).toContainText("Retail sales and consumer services");
		await expect(chartCard).toContainText("billion VND");
		await expect(chartCard).toContainText("thousand people");
	});
});

test.describe("FE-06 & FE-15: /investor-guide print parity and track separation", () => {
	test("FE-15: separates retail ENT step and updates progress label in VI and EN", async ({
		page,
	}) => {
		await setLocaleCookie(page, "vi");
		await page.setViewportSize({ width: 1366, height: 768 });
		await page.goto(`${baseUrl}/investor-guide`);
		await page.waitForLoadState("networkidle");

		const roadmap = page.getByTestId("fdi-licensing-roadmap");
		await expect(roadmap).toContainText("Bước đã hoàn thành");
		await expect(roadmap).not.toContainText("Số bước áp dụng");

		await roadmap
			.getByRole("button", { name: /Phân phối, Bán lẻ & Thương mại điện tử/i })
			.click();
		await expect(roadmap).toContainText(
			"Giấy phép kinh doanh & lập cơ sở bán lẻ (ENT)",
		);
		await expect(roadmap).toContainText("Sở Công Thương");
		await expect(roadmap).not.toContainText("Thuê nhà xưởng xây sẵn (RBF)");

		await roadmap.getByRole("button", { name: /Sản xuất trong KCN/i }).click();
		await expect(roadmap).toContainText("Giấy phép xây dựng");
		await expect(roadmap).not.toContainText(
			"Giấy phép kinh doanh & lập cơ sở bán lẻ (ENT)",
		);

		await page
			.getByRole("combobox", { name: "Ngôn ngữ", exact: true })
			.selectOption("en");
		await expect(roadmap).toContainText("Completed steps");
		await expect(roadmap).not.toContainText("Applicable steps");
	});

	test("FE-06: print media opens closed dossiers, hides navigation, shows track name, and restores state for all 4 tracks", async ({
		page,
	}) => {
		await setLocaleCookie(page, "vi");
		await page.setViewportSize({ width: 1366, height: 768 });
		await page.goto(`${baseUrl}/investor-guide`);
		await page.waitForLoadState("networkidle");

		const roadmap = page.getByTestId("fdi-licensing-roadmap");
		const tracks = [
			"Sản xuất trong KCN / KCNC / KKT",
			"Sản xuất ngoài KCN",
			"Kho vận, Trung tâm Logistics & Cold-Chain",
			"Phân phối, Bán lẻ & Thương mại điện tử",
		];

		for (const trackName of tracks) {
			await roadmap
				.getByRole("button", { name: new RegExp(trackName, "i") })
				.click();
			const details = roadmap.locator("details[data-guide-docs]");
			const count = await details.count();
			expect(count).toBeGreaterThanOrEqual(3);

			// Ensure all details start closed
			await details.evaluateAll((els) => {
				for (const el of els) (el as HTMLDetailsElement).open = false;
			});

			await page.emulateMedia({ media: "print" });
			await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));

			await expect(page.locator(".skip-link")).toBeHidden();
			await expect(page.locator(".site-header")).toBeHidden();
			const printBanner = page.getByTestId("guide-print-track");
			await expect(printBanner).toBeVisible();
			await expect(printBanner).toContainText(trackName);

			const openStatesDuringPrint = await details.evaluateAll((els) =>
				els.map((el) => (el as HTMLDetailsElement).open),
			);
			expect(openStatesDuringPrint.every(Boolean)).toBe(true);

			// All list items inside dossiers are visible in print
			const docs = await details.locator("li").evaluateAll((items) =>
				items.map((li) => ({
					text: li.textContent?.trim() ?? "",
					visible: getComputedStyle(li).display !== "none",
				})),
			);
			expect(docs.length).toBeGreaterThanOrEqual(3);
			expect(docs.every((d) => d.visible && d.text.length > 0)).toBe(true);

			// Restore screen media -> closed details stay closed
			await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
			await page.emulateMedia({ media: "screen" });
			const restoredStates = await details.evaluateAll((els) =>
				els.map((el) => (el as HTMLDetailsElement).open),
			);
			expect(restoredStates.every((isOpen) => !isOpen)).toBe(true);
		}
	});
});

test.describe("FE-10, FE-11, SYNC-01: /customer-research", () => {
	test("FE-10 & FE-11: full-width 4-card KPI grid, locale number formatting, and regression #01/#07/#08/#09", async ({
		page,
	}) => {
		await setLocaleCookie(page, "vi");
		await page.setViewportSize({ width: 1366, height: 768 });
		await page.goto(`${baseUrl}/customer-research`);
		await page.waitForLoadState("networkidle");

		// FE-10 across 4 viewports: 4 KPI cells fill entire grid width
		for (const vp of DESKTOP_VIEWPORTS) {
			await page.setViewportSize(vp);
			const metrics = await page
				.getByTestId("research-kpi-grid")
				.evaluate((grid) => {
					const gridRect = grid.getBoundingClientRect();
					const cells = Array.from(grid.children).map((el) =>
						el.getBoundingClientRect(),
					);
					return {
						gridWidth: gridRect.width,
						cellCount: cells.length,
						sumCellWidths: cells.reduce((acc, c) => acc + c.width, 0),
						lastCellRight: cells.at(-1)?.right ?? 0,
						gridRight: gridRect.right,
					};
				});
			expect(metrics.cellCount).toBe(4);
			expect(
				Math.abs(metrics.lastCellRight - metrics.gridRight),
			).toBeLessThanOrEqual(2);
			expect(metrics.gridWidth - metrics.sumCellWidths).toBeLessThanOrEqual(6);
		}

		await page.setViewportSize({ width: 1366, height: 768 });

		// FE-11 VI formatting
		const avgUnmet = page.getByTestId("research-avg-unmet");
		await expect(avgUnmet).toContainText(/^\d+,\d%$/);
		const coverage = page.getByTestId("research-coverage");
		await expect(coverage).toContainText(/tỉnh · .*phường\/xã/);

		// Regression #01 & #07: Hà Nội + "ba dinh" -> 86 respondents, KPI & chart match
		await page
			.getByRole("combobox", { name: "Tỉnh / Thành phố" })
			.selectOption("01");
		await expect(page.getByTestId("research-total-respondents")).not.toHaveText(
			"0",
		);
		const kpiText = (await avgUnmet.innerText()).trim();
		await expect(page.locator('[class*="barList"]').first()).toContainText(
			kpiText,
		);

		await page.getByLabel("Bộ lọc").getByLabel("Phường / Xã").fill("ba dinh");
		await expect(page.getByTestId("research-total-respondents")).toHaveText(
			"86",
		);

		// Regression #09: Arrow keys move tabs, filterBar hidden on survey tab, draft kept
		const tabDashboard = page.getByRole("tab", { name: "Tổng quan" });
		await tabDashboard.focus();
		await page.keyboard.press("ArrowRight");
		const tabSurvey = page.getByRole("tab", { name: "Nhập khảo sát" });
		await expect(tabSurvey).toHaveAttribute("aria-selected", "true");
		await expect(page.getByLabel("Bộ lọc")).toBeHidden();

		await page.getByLabel("Tên phân khúc").fill("Nháp khảo sát");
		await tabSurvey.focus();
		await page.keyboard.press("ArrowRight");
		const tabMis = page.getByRole("tab", { name: "Dữ liệu MIS" });
		await expect(tabMis).toHaveAttribute("aria-selected", "true");
		await expect(page.getByLabel("Bộ lọc")).toBeVisible();
		await tabMis.focus();
		await page.keyboard.press("ArrowLeft");
		await expect(page.getByLabel("Tên phân khúc")).toHaveValue("Nháp khảo sát");

		// Regression #08: channel sum != 100 and sample size > 1,000,000 blocked
		await page
			.getByRole("combobox", { name: /Tỉnh \/ Thành phố/ })
			.selectOption("01");
		await page
			.getByRole("combobox", { name: /Ngành nghề/ })
			.selectOption("retail");
		await page
			.getByRole("combobox", { name: /Loại khách hàng/ })
			.selectOption("b2c");
		await page.getByLabel("Kênh 1", { exact: true }).fill("Sàn TMĐT");
		await page.getByLabel("Tỷ lệ kênh 1 (%)").fill("60");
		await page.getByRole("button", { name: "Lưu bản ghi" }).click();
		await expect(
			page.locator("#cr-panel-survey").getByRole("alert"),
		).toContainText("100%");

		const sampleInput = page.getByLabel("Cỡ mẫu n *");
		await page.getByLabel("Tỷ lệ kênh 1 (%)").fill("100");
		await sampleInput.fill("1000001");
		const sampleOverflow = await sampleInput.evaluate(
			(el) => (el as HTMLInputElement).validity.rangeOverflow,
		);
		expect(sampleOverflow).toBe(true);
		await page.getByRole("button", { name: "Lưu bản ghi" }).click();
		await expect(tabSurvey).toHaveAttribute("aria-selected", "true");

		// Switch to EN and verify EN formatting
		await page
			.getByRole("combobox", { name: "Ngôn ngữ", exact: true })
			.selectOption("en");
		await page.getByRole("tab", { name: "Dashboard" }).click();
		await page.getByRole("button", { name: "Reset filters" }).click();
		await expect(page.getByTestId("research-avg-unmet")).toContainText(
			/^\d+\.\d%$/,
		);
		await expect(page.getByTestId("research-coverage")).toContainText(
			/provinces? · .*wards?/,
		);
	});

	test("FE-11 / #06: keeps persistent error banner when POST returns 503 and localStorage is full", async ({
		page,
	}) => {
		await setLocaleCookie(page, "vi");
		await page.setViewportSize({ width: 1366, height: 768 });
		await page.route(SURVEYS_API, async (route) => {
			if (route.request().method() === "POST") {
				await route.fulfill({ status: 503, json: { error: "unavailable" } });
				return;
			}
			await route.continue();
		});
		await page.goto(`${baseUrl}/customer-research`);
		await page.waitForLoadState("networkidle");

		// Simulate QuotaExceededError on localStorage.setItem after load
		await page.evaluate(() => {
			const original = Storage.prototype.setItem;
			Storage.prototype.setItem = () => {
				throw new DOMException("QuotaExceededError", "QuotaExceededError");
			};
			(
				window as unknown as { __restoreSetItem?: () => void }
			).__restoreSetItem = () => {
				Storage.prototype.setItem = original;
			};
		});

		await page.getByRole("tab", { name: "Nhập khảo sát" }).click();
		await page
			.getByRole("combobox", { name: /Tỉnh \/ Thành phố/ })
			.selectOption("01");
		await page
			.getByRole("combobox", { name: /Ngành nghề/ })
			.selectOption("retail");
		await page
			.getByRole("combobox", { name: /Loại khách hàng/ })
			.selectOption("b2c");
		await page.getByLabel("Kênh 1", { exact: true }).fill("Sàn TMĐT");
		await page.getByLabel("Tỷ lệ kênh 1 (%)").fill("100");
		await page.getByRole("button", { name: "Lưu bản ghi" }).click();

		const flash = page.getByTestId("research-flash-status");
		await expect(flash).toContainText("Chưa xác nhận lưu");
		await page.waitForTimeout(5_400);
		await expect(flash).toBeVisible();
	});

	test("SYNC-01: auto-save holds sync and deletion until the first write is acknowledged", async ({
		page,
	}) => {
		await setLocaleCookie(page, "vi");
		await page.setViewportSize({ width: 1366, height: 768 });
		const writes: string[] = [];
		let release!: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		await page.route(SURVEYS_API, async (route) => {
			const request = route.request();
			if (request.method() === "GET")
				return route.fulfill({
					json: { data: { mode: "database", records: [] } },
				});
			writes.push(request.method());
			if (request.method() !== "POST") return route.fulfill({ status: 400 });
			const { record } = request.postDataJSON();
			if (!record) return route.fulfill({ status: 409 });
			await gate;
			return route.fulfill({
				status: 201,
				json: { data: { results: [{ code: `CR-${record.id}` }] } },
			});
		});
		await page.goto(`${baseUrl}/customer-research`);
		await expect(page.getByLabel("Bộ lọc", { exact: true })).toHaveAttribute(
			"aria-busy",
			"false",
		);
		await page.getByRole("tab", { name: "Nhập khảo sát" }).click();
		await page
			.getByRole("combobox", { name: /Tỉnh \/ Thành phố/ })
			.selectOption("01");
		await page
			.getByRole("combobox", { name: /Ngành nghề/ })
			.selectOption("retail");
		await page
			.getByRole("combobox", { name: /Loại khách hàng/ })
			.selectOption("b2c");
		await page.getByLabel("Kênh 1", { exact: true }).fill("Sàn TMĐT");
		await page.getByLabel("Tỷ lệ kênh 1 (%)").fill("100");
		const started = page.waitForRequest(
			(r) => SURVEYS_API.test(r.url()) && r.method() === "POST",
		);
		await page.getByRole("button", { name: "Lưu bản ghi" }).click();
		await started;
		const sync = page.getByTestId("research-sync-user");
		const remove = page.getByRole("button", {
			name: /^Xóa bản ghi · Hà Nội · user-/,
		});
		try {
			await page.getByRole("tab", { name: "Dữ liệu MIS" }).click();
			await expect(remove).toBeVisible();
			expect(await sync.isDisabled()).toBe(true);
			expect(await remove.isDisabled()).toBe(true);
			await expect(
				page.getByRole("button", { name: "Xóa bản ghi trên thiết bị" }),
			).toBeDisabled();
		} finally {
			release();
		}
		await expect(remove).toBeEnabled();
		await expect(sync).toBeDisabled();
		expect(writes).toEqual(["POST"]);
	});

	test("SYNC-01: mocks 0, 1, 25, 26 pending user records, blocks double-click, recovers partial batch failure without re-sending confirmed records", async ({
		page,
	}) => {
		await setLocaleCookie(page, "vi");
		await page.setViewportSize({ width: 1366, height: 768 });

		// Scenario A: 0 pending -> Sync user button disabled, 0 POSTs
		let postBatches: string[][] = [];
		await page.route(SURVEYS_API, async (route) => {
			if (route.request().method() === "POST") {
				const body = route.request().postDataJSON() as {
					records: Array<{ id: string }>;
				};
				postBatches.push(body.records.map((r) => r.id));
				await route.fulfill({
					status: 201,
					json: {
						data: {
							syncedCount: body.records.length,
							results: body.records.map((r) => ({ code: `CR-${r.id}` })),
						},
					},
				});
				return;
			}
			await route.fulfill({
				json: { data: { mode: "database", records: [] } },
			});
		});

		await page.goto(`${baseUrl}/customer-research`);
		await page.waitForLoadState("networkidle");
		await expect(page.getByTestId("research-pending-count")).toContainText("0");
		await expect(page.getByTestId("research-sync-user")).toBeDisabled();
		expect(postBatches).toHaveLength(0);

		// Scenario B: 1 pending, double-click -> 1 POST with 1 ID, then disabled
		const oneUser = [makeUserRecord(1)];
		let dbStore: ReturnType<typeof makeUserRecord>[] = [];
		await page.unroute(SURVEYS_API);
		postBatches = [];
		await page.route(SURVEYS_API, async (route) => {
			if (route.request().method() === "POST") {
				const body = route.request().postDataJSON() as {
					records: ReturnType<typeof makeUserRecord>[];
				};
				postBatches.push(body.records.map((r) => r.id));
				await page.waitForTimeout(150);
				dbStore = [...dbStore, ...body.records];
				await route.fulfill({
					status: 201,
					json: {
						data: {
							syncedCount: body.records.length,
							results: body.records.map((r) => ({ code: `CR-${r.id}` })),
						},
					},
				});
				return;
			}
			await route.fulfill({
				json: { data: { mode: "database", records: dbStore } },
			});
		});

		await page.addInitScript((records) => {
			localStorage.setItem(
				"ecom-customer-research-user-v1",
				JSON.stringify(records),
			);
		}, oneUser);
		await page.reload();
		await page.getByTestId("research-retry").click();
		await expect(page.getByTestId("research-pending-count")).toContainText("1");
		const syncUserBtn = page.getByTestId("research-sync-user");
		await syncUserBtn.dblclick();
		await expect(page.getByTestId("research-pending-count")).toContainText("0");
		await expect(syncUserBtn).toBeDisabled();
		expect(postBatches).toEqual([["user-sync-1"]]);

		// Scenario C: 25 pending -> 1 POST with 25 records
		const users25 = Array.from({ length: 25 }, (_, i) => makeUserRecord(i + 1));
		dbStore = [];
		postBatches = [];
		await page.addInitScript((records) => {
			localStorage.setItem(
				"ecom-customer-research-user-v1",
				JSON.stringify(records),
			);
		}, users25);
		await page.reload();
		await page.getByTestId("research-retry").click();
		await expect(page.getByTestId("research-pending-count")).toContainText(
			"25",
		);
		await syncUserBtn.click();
		await expect(page.getByTestId("research-pending-count")).toContainText("0");
		await expect(syncUserBtn).toBeDisabled();
		expect(postBatches).toHaveLength(1);
		expect(postBatches[0]).toHaveLength(25);

		// Scenario D: 26 pending + batch 2 fails 503 -> retry sends ONLY user-sync-26
		const users26 = Array.from({ length: 26 }, (_, i) => makeUserRecord(i + 1));
		dbStore = [];
		postBatches = [];
		let failBatch2Once = true;
		await page.unroute(SURVEYS_API);
		await page.route(SURVEYS_API, async (route) => {
			if (route.request().method() === "POST") {
				const body = route.request().postDataJSON() as {
					records: ReturnType<typeof makeUserRecord>[];
				};
				postBatches.push(body.records.map((r) => r.id));
				if (body.records.length === 1 && failBatch2Once) {
					failBatch2Once = false;
					await route.fulfill({ status: 503, json: { error: "unavailable" } });
					return;
				}
				dbStore = [...dbStore, ...body.records];
				await route.fulfill({
					status: 201,
					json: {
						data: {
							syncedCount: body.records.length,
							results: body.records.map((r) => ({ code: `CR-${r.id}` })),
						},
					},
				});
				return;
			}
			await route.fulfill({
				json: { data: { mode: "database", records: dbStore } },
			});
		});

		await page.addInitScript((records) => {
			localStorage.setItem(
				"ecom-customer-research-user-v1",
				JSON.stringify(records),
			);
		}, users26);
		await page.reload();
		await page.getByTestId("research-retry").click();
		await expect(page.getByTestId("research-pending-count")).toContainText(
			"26",
		);
		await syncUserBtn.click();

		await expect(page.getByTestId("research-flash-status")).toContainText("25");
		await expect(page.getByTestId("research-pending-count")).toContainText("1");
		await expect(syncUserBtn).toBeEnabled();

		// Retry sends only user-sync-26, never re-sending batch 1
		await syncUserBtn.click();
		await expect(page.getByTestId("research-pending-count")).toContainText("0");
		await expect(syncUserBtn).toBeDisabled();
		expect(postBatches).toHaveLength(3);
		expect(postBatches[0]).toHaveLength(25);
		expect(postBatches[1]).toEqual(["user-sync-26"]);
		expect(postBatches[2]).toEqual(["user-sync-26"]);
		// Ensure seed IDs were never mixed into user sync
		for (const batch of postBatches) {
			expect(batch.some((id) => id.startsWith("seed-"))).toBe(false);
		}
	});
});

test.describe("FE-14 & FE-16: /site-visit and /privacy/inquiries", () => {
	test("FE-14: localizes default pin label on pin, drag, and locale switch while preserving real names", async ({
		page,
	}) => {
		await setLocaleCookie(page, "vi");
		await page.setViewportSize({ width: 1366, height: 768 });
		await page.goto(`${baseUrl}/site-visit`);
		await expect(page.locator(".site-visit-map")).toHaveAttribute(
			"data-map-status",
			"ready",
			{ timeout: 15_000 },
		);

		// Regression #11: skip link points to #site-visit-main
		await expect(page.locator("a.skip-link")).toHaveAttribute(
			"href",
			"#site-visit-main",
		);

		await page.getByRole("button", { name: "Đặt điểm tại tâm bản đồ" }).click();
		const statusBox = page.locator(".site-visit-status");
		await expect(statusBox).toContainText("Vị trí đã ghim");
		await expect(statusBox).not.toContainText("Pinned location");

		// Drag marker in VI -> keeps localized default label
		const marker = page.locator(".site-visit-candidate-marker");
		await expect(marker).toBeVisible();
		const box = await marker.boundingBox();
		if (box) {
			await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
			await page.mouse.down();
			await page.mouse.move(box.x + 28, box.y + 18);
			await page.mouse.up();
		}
		await expect(statusBox).toContainText("Vị trí đã ghim");

		// Switch to EN -> updates default label to Pinned location
		await page
			.getByRole("combobox", { name: "Ngôn ngữ", exact: true })
			.selectOption("en");
		await expect(statusBox).toContainText("Pinned location");
	});

	test("FE-14b: real named site preserves its name across drag and locale switch", async ({
		page,
	}) => {
		await setLocaleCookie(page, "en");
		await page.setViewportSize({ width: 1366, height: 768 });
		await page.goto(
			`${baseUrl}/site-visit?label=${encodeURIComponent("Khu công nghiệp Hòa Lạc")}&lng=105.5294&lat=21.0042`,
		);
		await expect(page.locator(".site-visit-map")).toHaveAttribute(
			"data-map-status",
			"ready",
			{ timeout: 25_000 },
		);
		const statusBox = page.locator(".site-visit-status");
		await expect(statusBox).toContainText("Khu công nghiệp Hòa Lạc");
		const namedMarker = page.locator(".site-visit-candidate-marker");
		await expect(namedMarker).toBeVisible();
		const namedBox = await namedMarker.boundingBox();
		if (namedBox) {
			await page.mouse.move(
				namedBox.x + namedBox.width / 2,
				namedBox.y + namedBox.height / 2,
			);
			await page.mouse.down();
			await page.mouse.move(namedBox.x + 24, namedBox.y + 16);
			await page.mouse.up();
		}
		await expect(statusBox).toContainText("Khu công nghiệp Hòa Lạc");
		await page
			.getByRole("combobox", { name: "Language", exact: true })
			.selectOption("vi");
		await expect(statusBox).toContainText("Khu công nghiệp Hòa Lạc");
	});

	test("FE-16: privacy page does not tell visitors to write above when no contact is published", async ({
		page,
	}) => {
		for (const locale of ["vi", "en"] as const) {
			await setLocaleCookie(page, locale);
			for (const vp of DESKTOP_VIEWPORTS) {
				await page.setViewportSize(vp);
				await page.goto(`${baseUrl}/privacy/inquiries`);
				await page.waitForLoadState("networkidle");

				const main = page.locator("main#main-content");
				await expect(main).not.toContainText("example.test");
				if (locale === "vi") {
					await expect(main).toContainText("chưa công bố đầu mối liên hệ");
					await expect(main).not.toContainText(
						"Viết cho đầu mối quyền riêng tư ở trên",
					);
				} else {
					await expect(main).toContainText(
						"No privacy contact has been published",
					);
					await expect(main).not.toContainText(
						"Write to the privacy contact above",
					);
				}
				const scrollWidth = await page.evaluate(
					() => document.documentElement.scrollWidth,
				);
				expect(scrollWidth).toBeLessThanOrEqual(vp.width);
			}
		}
	});
});
