import { expect, type Page, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

const siteA = "107.561601,16.453901";
const siteB = "107.598345,16.469575";
const observedDate = "2026-12-22";
function expectScopeWarning(page: Page, accept: boolean) {
	const dialog = page.waitForEvent("dialog", { timeout: 5000 });
	return dialog.then(async (d) => {
		const message = d.message();
		if (accept) await d.accept();
		else await d.dismiss();
		expect(message).toContain("không chuyển sang phạm vi mới");
	});
}

test("D12: clearing an observation date blocks all three forms without changing saved rows", async ({
	page,
}) => {
	test.setTimeout(180_000);
	await page.goto(`${base}/hue/customers?lang=vi`, {
		waitUntil: "domcontentloaded",
	});
	await page
		.getByRole("button", { name: "Tải hai tâm ví dụ công khai" })
		.click();
	await page.getByRole("tab", { name: "Khảo sát", exact: true }).click();
	await page.getByRole("button", { name: /^Khảo sát khách/ }).click();
	const drawer = page.getByRole("dialog", { name: "Thu thập sơ cấp" });
	const tabs = drawer.getByRole("tab");
	await expect(tabs).toHaveCount(3);
	for (const tab of await tabs.all()) {
		await tab.click();
		const date = drawer.locator('form input[type="date"]');
		await expect(date).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
		await date.fill("");
		const submit = drawer.locator('button[type="submit"]');
		await expect(submit).toHaveCount(1);
		expect(
			await submit.evaluate(
				(button) =>
					(button as HTMLButtonElement).form ===
					button.closest("dialog")?.querySelector("form"),
			),
		).toBe(true);
		await submit.click();
		await expect(drawer.getByRole("alert")).toContainText(
			"Ngày quan sát không hợp lệ",
		);
		await expect(drawer.locator(".rf-survey-item")).toHaveCount(0);
	}
});
async function customerAtA(page: Page) {
	await page.goto(`${base}/hue/customers?lang=vi`, {
		waitUntil: "domcontentloaded",
	});
	await page
		.getByRole("button", { name: "Tải hai tâm ví dụ công khai" })
		.click();
	await page.getByRole("button", { name: "500 m", exact: true }).click();
	await expect(
		page.locator(".hue-customers-summary-card .hue-customers-total strong"),
	).toHaveText(["4", "152"]);
	await page.getByRole("tab", { name: "Khảo sát", exact: true }).click();
	await page.getByRole("button", { name: /^Khảo sát khách/ }).click();
	const drawer = page.getByRole("dialog", { name: "Thu thập sơ cấp" });
	await expect(drawer).toContainText(siteA);
	await drawer
		.getByRole("checkbox", { name: "Đồng ý lưu trên thiết bị này" })
		.check();
	await drawer.getByRole("button", { name: "Học tập", exact: true }).click();
	for (const name of ["Ngày thường", "Sáng"]) {
		const chip = drawer.getByRole("button", { name, exact: true });
		if ((await chip.getAttribute("data-active")) !== "true") await chip.click();
		await expect(chip).toHaveAttribute("data-active", "true");
	}
	await drawer.getByLabel("Tần suất 7 ngày qua").fill("2");
	await drawer.getByLabel("Mức chi gần nhất").fill("35000");
	await drawer.getByLabel("Mức sẵn lòng trả WTP").fill("40000");
	await drawer.getByLabel("Số phiếu hợp lệ").fill("1");
	await drawer.getByLabel("Số người được hỏi").fill("1");
	await drawer.getByLabel("Phương pháp chọn mẫu").fill("fixture QA");
	await drawer.getByLabel("Ngày quan sát").fill(observedDate);
	await drawer.getByRole("button", { name: "Lưu phiếu khách" }).click();
	await expect(drawer.locator(".rf-survey-item")).toHaveCount(1);
	await expect(drawer).toContainText("1/5 phiếu hợp lệ");
	await drawer.getByRole("button", { name: "Sửa", exact: true }).click();
	await drawer.getByLabel("Ngày quan sát").fill("");
	await drawer.locator('form button[type="submit"]').click();
	await expect(drawer.getByRole("alert")).toContainText(
		"Ngày quan sát không hợp lệ",
	);
	await expect(drawer.locator(".rf-survey-item")).toContainText(observedDate);
	await drawer.getByRole("button", { name: "Đóng", exact: true }).click();
	await expect(page.locator(".rf-survey-progress")).toContainText("1/30");
	const summary = page.getByTestId("customer-survey-summary");
	await expect(summary).toContainText("1/5 phiếu hợp lệ");
	await expect(summary).not.toContainText("Đồng ý lưu");
	await page
		.getByRole("button", { name: "Ghi giá đối thủ", exact: true })
		.click();
	await expect(drawer.getByRole("tab", { selected: true })).toContainText(
		"Giá đối thủ",
	);
	await drawer.getByRole("button", { name: "Đóng", exact: true }).click();
	await expect(drawer).toBeHidden();
	await Promise.all([
		page.waitForURL(/\/hue\/compare(?:\?|$)/, { timeout: 90000 }),
		page.getByRole("link", { name: "Mặt bằng →", exact: true }).click(),
	]);
}

test("D19: empty customer map offers one explicit place-or-demo action", async ({
	page,
}) => {
	test.setTimeout(180_000);
	await page.goto(`${base}/hue/customers?lang=vi`, {
		waitUntil: "domcontentloaded",
	});
	const map = page.locator(".hue-customers-map-frame");
	await expect(
		map.getByRole("region", { name: "Hai tâm khảo sát" }),
	).toBeVisible();
	await expect(
		map.getByText("Chọn vị trí trên bản đồ hoặc dùng hai điểm mẫu A/B."),
	).toBeVisible();
	await expect(
		page.locator(".hue-customers-summary-card[data-center]"),
	).toHaveCount(0);
	await expect(
		map.getByRole("button", { name: "Đặt tâm A trên bản đồ" }),
	).toBeVisible();
	await expect(
		map.getByRole("button", { name: "Tải hai tâm ví dụ công khai" }),
	).toBeVisible();
	await expect(
		page.getByRole("link", { name: /Chuyển sang Mặt bằng/ }),
	).toHaveCount(0);
	await expect(page.getByRole("checkbox", { name: /Đồng ý lưu/ })).toHaveCount(
		0,
	);

	await expect(map.locator("canvas").first()).toBeVisible({ timeout: 60000 });
	await map.getByRole("button", { name: "Đặt tâm A trên bản đồ" }).click();
	await expect
		.poll(
			async () =>
				(await page.getByText(/Đang chờ bấm trên bản đồ để đặt tâm/).count()) >
					0 ||
				(await map
					.getByRole("region", { name: "Hai tâm khảo sát" })
					.count()) === 0,
			{ timeout: 30000 },
		)
		.toBe(true);

	await page.reload({ waitUntil: "domcontentloaded" });
	await map
		.getByRole("button", { name: "Tải hai tâm ví dụ công khai" })
		.click();
	await expect(
		page.locator('.hue-customers-summary-card[data-center="A"]'),
	).toBeVisible();
	await expect(
		page.locator('.hue-customers-summary-card[data-center="B"]'),
	).toBeVisible();
	await expect(
		page.getByRole("link", { name: /Chuyển sang Mặt bằng/ }),
	).toBeVisible();
	await expect(page.getByRole("checkbox", { name: /Đồng ý lưu/ })).toHaveCount(
		0,
	);
});

async function expectScoredPair(page: Page) {
	await expect(page.locator(".study-compare-pane")).toHaveCount(2, {
		timeout: 30000,
	});
	await expect(page.locator(".study-compare-verdict-meta")).toContainText(
		/cà phê.*500 m.*40\/35\/25/i,
	);
	await expect(
		page.getByRole("checkbox", { name: /Cho phép lưu khảo sát/ }),
	).toBeChecked();
	const scores = page
		.getByRole("row")
		.filter({
			has: page.getByRole("rowheader", {
				name: "Chỉ số sàng lọc",
				exact: true,
			}),
		})
		.getByRole("cell");
	await expect(scores).toHaveText([/^70[,.]1$/, /^59[,.]9$/], {
		timeout: 90000,
	});
}

async function trafficAtA(page: Page, count: 75 | 90) {
	const next = page.locator('.study-heading a[href*="fieldwork"]');
	await expect(next).toHaveAttribute("href", /from=compare/);
	await Promise.all([
		page.waitForURL(/\/hue\/fieldwork(?:\?|$)/, { timeout: 90000 }),
		next.click(),
	]);
	await page
		.locator("#hue-fieldwork-survey")
		.getByRole("button", { name: /^Đếm lưu lượng/ })
		.click();
	const drawer = page.getByRole("dialog", { name: "Thu thập sơ cấp" });
	await expect(drawer).toContainText(siteA);
	await expect(
		drawer.getByRole("checkbox", { name: "Đồng ý lưu trên thiết bị này" }),
	).toBeChecked();
	if (count === 90) {
		await drawer.getByLabel("Ngày đếm").fill(observedDate);
		await drawer.getByLabel("Khung giờ").fill("08:00-08:15");
		await drawer.getByLabel("Thời lượng").fill("15");
		await drawer.getByLabel("Hướng đếm").fill("Đông");
		await drawer.getByLabel("Mốc đứng").fill("Mốc thử A");
		await drawer.getByLabel("Thời tiết").fill("Nắng");
	} else {
		await drawer.getByRole("button", { name: "Sửa", exact: true }).click();
		await expect(drawer.getByLabel("Số người qua")).toHaveValue("90");
	}
	await drawer.getByLabel("Số người qua").fill(String(count));
	await drawer
		.getByRole("button", {
			name: count === 90 ? "Lưu lượt đếm" : "Cập nhật lượt đếm",
		})
		.click();
	const records = drawer.locator(".rf-survey-item");
	await expect(records).toHaveCount(1);
	await expect(records).toContainText(`${count * 4} người qua/giờ`);
	await drawer.getByRole("button", { name: "Đóng", exact: true }).click();
	await page.getByRole("link", { name: /Quay lại Mặt bằng/ }).click();
	await expect(page).toHaveURL(/\/hue\/compare\?returned=fieldwork/, {
		timeout: 30000,
	});
	await expectScoredPair(page);
}

test("D01–D03: customer, score and compare S1/S2/S3 through real fieldwork edits", async ({
	page,
}) => {
	test.setTimeout(300_000);
	await page.setViewportSize({ width: 1366, height: 768 });
	const snapshots = page.locator(".rf-history-row");
	const save = async (note: string, n: number) => {
		await page.getByLabel("Ghi chú bằng chứng mới").fill(note);
		await page
			.getByRole("button", { name: "Lưu kết quả", exact: true })
			.click();
		await expect(snapshots).toHaveCount(n);
		await expect(snapshots.nth(n - 1)).toContainText(note);
	};
	const compare = async (first: number, second: number) => {
		for (const n of [first, second])
			await snapshots
				.nth(n - 1)
				.getByRole("checkbox")
				.check();
		const table = page.locator(".rf-history-diff");
		const a = table.locator(`tr[data-site-id="${siteA}"]`);
		const b = table.locator(`tr[data-site-id="${siteB}"]`);
		await expect(a).toContainText("Phiếu hợp lệ: 1 → 1");
		await expect(a).toContainText("Đã cập nhật");
		await expect(b).toContainText("Giữ nguyên");
		await expect(b).not.toContainText(/90 lượt|75 lượt|Đã cập nhật/);
		await expect(table).not.toContainText("Không có thay đổi");
		return a;
	};
	await test.step("D01: restore S1 and A's survey at 500 m", async () => {
		await customerAtA(page);
		await page
			.locator(".study-compare-verdict")
			.getByRole("button", { name: /Tải lớp đường/ })
			.click();
		await expectScoredPair(page);
		await save("S1", 1);
		const radius = (m: number) =>
			page
				.locator(".study-actions")
				.getByRole("button", { name: `${m} m`, exact: true });
		await Promise.all([expectScopeWarning(page, true), radius(750).click()]);
		await expect(snapshots).toHaveCount(0);
		await radius(500).click();
		await expect(snapshots).toHaveText([/2 địa điểm.*S1/]);
		await page.reload({ waitUntil: "domcontentloaded" });
		await expectScoredPair(page);
		await expect(snapshots).toHaveText([/2 địa điểm.*S1/]);
	});
	await test.step("D02: measure 90 passersby in 15 minutes at A", async () => {
		await trafficAtA(page, 90);
		await save("S2", 2);
		await page.reload({ waitUntil: "domcontentloaded" });
		await expectScoredPair(page);
		await expect(snapshots).toHaveCount(2);
	});
	const change = "Chưa đo → 90 lượt/15 phút (360 lượt/giờ)";
	await test.step("D03: correct the same count, preserve the original snapshots", async () => {
		await expect(await compare(1, 2)).toContainText(change);
		await trafficAtA(page, 75);
		await save("S3", 3);
		await page.reload({ waitUntil: "domcontentloaded" });
		await expectScoredPair(page);
		await expect(await compare(2, 3)).toContainText(
			"90 lượt/15 phút (360 lượt/giờ) → 75 lượt/15 phút (300 lượt/giờ)",
		);
		await page.reload({ waitUntil: "domcontentloaded" });
		await expect(await compare(1, 2)).toContainText(change);
	});
});

for (const timezoneId of ["UTC", "Asia/Ho_Chi_Minh"]) {
	test.describe(`D11–D12 ${timezoneId}`, () => {
		test.use({
			timezoneId,
			locale: "vi-VN",
			viewport: { width: 1366, height: 768 },
		});
		test("latest observation survives reverse entry, reload and history", async ({
			page,
		}) => {
			test.setTimeout(180_000);
			await customerAtA(page);
			const loadRoads = page
				.locator(".study-compare-verdict")
				.getByRole("button", { name: /Tải lớp đường/ });
			await loadRoads.click();
			await expectScoredPair(page);
			const save = () =>
				page.getByRole("button", { name: "Lưu kết quả", exact: true }).click();
			await save();
			await Promise.all([
				page.waitForURL(/\/hue\/fieldwork(?:\?|$)/, { timeout: 90000 }),
				page.locator('.study-heading a[href*="fieldwork"]').click(),
			]);
			await page
				.locator("#hue-fieldwork-survey")
				.getByRole("button", { name: /^Đếm lưu lượng/ })
				.click();
			const drawer = page.getByRole("dialog", { name: "Thu thập sơ cấp" });
			for (const [window, people] of [
				["18:00-18:15", "90"],
				["08:00-08:15", "30"],
			] as const) {
				for (const [label, value] of Object.entries({
					"Ngày đếm": observedDate,
					"Khung giờ": window,
					"Thời lượng": "15",
					"Hướng đếm": "Đông",
					"Mốc đứng": "Mốc thử A",
					"Thời tiết": "Nắng",
					"Số người qua": people,
				}))
					await drawer.getByLabel(label).fill(value);
				await drawer.getByRole("button", { name: "Lưu lượt đếm" }).click();
				await expect(drawer.locator(".rf-survey-item")).toHaveCount(
					people === "90" ? 1 : 2,
				);
			}
			await drawer.getByRole("button", { name: "Đóng", exact: true }).click();
			await page.getByRole("link", { name: /Quay lại Mặt bằng/ }).click();
			await expectScoredPair(page);
			await save();
			await expect(page.locator(".rf-history-row")).toHaveCount(2);
			await page.reload({ waitUntil: "domcontentloaded" });
			await expectScoredPair(page);
			for (const n of [0, 1])
				await page
					.locator(".rf-history-row")
					.nth(n)
					.getByRole("checkbox")
					.check();
			const table = page.locator(".rf-history-diff");
			const a = table.locator(`tr[data-site-id="${siteA}"]`);
			await expect(a).toContainText("Chưa đo → 90 lượt/15 phút (360 lượt/giờ)");
			await expect(a).toContainText("Lần đếm: 0 → 2");
			await expect(a).toContainText(/2026-12-22.*18:00[-–]18:15/);
			await expect(table.locator(`tr[data-site-id="${siteB}"]`)).toContainText(
				"Giữ nguyên",
			);
		});
	});
}

test("Huế keeps A/B decisions across radius changes and the fieldwork return", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.goto(`${base}/hue/compare?lang=vi`);
	await page.getByRole("button", { name: "Nạp A/B mẫu" }).click();
	const radius = (m: number) =>
		page
			.locator(".study-actions button")
			.filter({ hasText: new RegExp(`^${m}\\s*m$`) });
	await radius(500).click();
	await expect(page.locator(".study-compare-pane")).toHaveCount(2);
	const consent = page.getByRole("checkbox", { name: /Cho phép lưu khảo sát/ });
	await expect(consent).not.toBeChecked();
	await consent.press("Space");
	await expect(consent).toBeChecked();
	await page.getByLabel("Ghi chú bằng chứng mới").fill("A/B 500");
	await page.getByRole("button", { name: "Lưu kết quả", exact: true }).click();
	const rows = page.locator(".rf-history-row");
	await expect(rows).toHaveText([/2 địa điểm.*A\/B 500/]);
	await Promise.all([expectScopeWarning(page, false), radius(750).click()]);
	await expect(rows).toHaveText([/A\/B 500/]);
	await expect(radius(500)).toHaveAttribute("aria-pressed", "true");
	await Promise.all([expectScopeWarning(page, true), radius(750).click()]);
	await expect(rows).toHaveCount(0);
	await radius(500).click();
	await expect(rows).toHaveText([/A\/B 500/]);
	await page.goto(`${base}/hue/fieldwork`);
	await page.locator(".rf-fieldwork-return-link").click();
	await expect(page.locator(".study-compare-pane")).toHaveCount(2);
	await expect(rows).toHaveText([/2 địa điểm.*A\/B 500/]);
	await page.reload({ waitUntil: "domcontentloaded" });
	await expect(rows).toHaveText([/A\/B 500/]);
});

for (const tab of ["customers", "fieldwork"]) {
	test(`Huế ${tab} starts with at least 300 px of visible map`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1366, height: 768 });
		await page.goto(`${base}/hue/${tab}`);
		const map = page.locator(".study-map").first();
		await expect(map).toBeVisible({ timeout: 60000 });
		if (tab === "customers") {
			await page
				.getByRole("button", { name: "Tải hai tâm ví dụ công khai" })
				.click();
			await expect(page.locator(".rf-survey-launch")).toHaveCount(3);
		}
		for (const [width, height] of [
			[1366, 768],
			[1440, 900],
		]) {
			await page.setViewportSize({ width, height });
			await expect
				.poll(() =>
					map.evaluate((node) => {
						const rect = node.getBoundingClientRect();
						return scrollY === 0
							? Math.min(innerHeight, rect.bottom) - Math.max(0, rect.top)
							: 0;
					}),
				)
				.toBeGreaterThanOrEqual(300);
		}
		const drawer = page.locator(".rf-survey-drawer");
		await expect(drawer).toBeHidden();
		if (tab === "customers")
			await page.getByRole("tab", { name: "Khảo sát", exact: true }).click();
		const actions = page.locator(".rf-survey-launch");
		await expect(actions).toHaveCount(3);
		await actions.first().click();
		const draft = drawer.locator(".rf-survey-form input").first();
		await draft.fill("Khảo sát sáng");
		await page.keyboard.press("Escape");
		await expect(drawer).toBeHidden();
		await actions.first().click();
		await expect(draft).toHaveValue("Khảo sát sáng");
	});
}

const hueRoutes = [
	"/hue",
	"/hue/atlas",
	"/hue/customers",
	"/hue/compare",
	"/hue/fieldwork",
	"/hue/heritage",
] as const;

for (const [width, height] of [
	[1366, 768],
	[1440, 900],
] as const) {
	test(`D09: all 6 /hue routes fit ${width}x${height} with closed drawers and >=300px map on customers/fieldwork`, async ({
		page,
	}) => {
		test.setTimeout(240_000);
		await page.setViewportSize({ width, height });
		const readings: {
			route: string;
			overflow: number;
			visibleMap: number | null;
		}[] = [];
		for (const route of hueRoutes) {
			await page.goto(`${base}${route}?lang=vi`, {
				waitUntil: "domcontentloaded",
			});
			await expect(page.locator("main").first()).toBeVisible();
			const canvas = page
				.locator(
					route === "/hue"
						? ".hue-map canvas"
						: route === "/hue/heritage"
							? "canvas.maplibregl-canvas"
							: ".study-map canvas",
				)
				.first();
			await expect(canvas).toBeVisible({ timeout: 90000 });

			const overflow = await page.evaluate(
				() =>
					document.documentElement.scrollWidth -
					document.documentElement.clientWidth,
			);
			expect(overflow, route).toBeLessThanOrEqual(0);

			const openDrawers = page.locator(
				".rf-survey-drawer:visible, .rf-evidence-drawer[open]:visible",
			);
			await expect(openDrawers).toHaveCount(0);

			let visibleMap: number | null = null;
			if (route === "/hue/customers" || route === "/hue/fieldwork") {
				const map = page.locator(".study-map").first();
				await expect(map).toBeVisible();
				const measure = () =>
					map.evaluate((node) => {
						const rect = node.getBoundingClientRect();
						return scrollY === 0
							? Math.min(innerHeight, rect.bottom) - Math.max(0, rect.top)
							: 0;
					});
				await expect.poll(measure).toBeGreaterThanOrEqual(300);
				visibleMap = await measure();
			}
			readings.push({ route, overflow, visibleMap });
		}
		console.log("D09", width, height, JSON.stringify(readings));
	});
}

test("D10: industry, ward, third site and reversed A/B restore only the original site data", async ({
	page,
}) => {
	test.setTimeout(180000);
	await customerAtA(page);
	const a = "107.5616013,16.4539007",
		b = "107.5983449,16.4695754";
	const rows = page.locator(".rf-history-row");
	const historyNote = page.getByLabel("Ghi chú bằng chứng mới");
	await expect(page.locator(".study-compare-pane")).toHaveCount(2);
	await expect(
		page.getByRole("checkbox", { name: /Cho phép lưu khảo sát/ }),
	).toBeChecked();
	await expect(historyNote).toBeVisible();
	await historyNote.fill("D10-original");
	await expect(historyNote).toHaveValue("D10-original");
	await page.getByRole("button", { name: "Lưu kết quả", exact: true }).click();
	await expect(rows).toHaveText([/D10-original/]);
	const openScope = async (centers: string[], query: string) => {
		await page.goto(
			base +
				"/hue/compare?lang=vi&radius=0.5&survey=" +
				centers.join(";") +
				"&" +
				query,
			{ waitUntil: "domcontentloaded" },
		);
		await expect(page.locator(".study-compare-pane")).toHaveCount(
			centers.length,
			{ timeout: 30000 },
		);
		await expect(
			page.getByRole("checkbox", { name: /Cho phép lưu khảo sát/ }),
		).toBeChecked();
		await expect(page.getByLabel("Ghi chú bằng chứng mới")).toBeAttached();
	};
	for (const [points, query] of [
		[[a, b], "industry=restaurant"],
		[[a, b], "industry=cafe&ward=19753"],
	] as const) {
		await openScope([...points], query);
		await expect(rows).toHaveCount(0);
	}
	await openScope([a, b], "industry=cafe");
	await expect(rows).toHaveText([/D10-original/]);
	await page.getByRole("button", { name: "Bấm bản đồ để thêm điểm" }).click();
	await Promise.all([
		expectScopeWarning(page, true),
		page
			.locator(".ol-compare-canvas")
			.first()
			.click({ position: { x: 130, y: 160 } }),
	]);
	await expect(page.locator(".study-compare-sites > li")).toHaveCount(3);
	await expect(rows).toHaveCount(0);
	await openScope([b, a], "industry=cafe");
	await expect(rows).toHaveText([/D10-original/]);
	await page.reload({ waitUntil: "domcontentloaded" });
	await expect(rows).toHaveText([/D10-original/]);
	await openScope([a, b], "industry=cafe");
	await expect(rows).toHaveText([/D10-original/]);
});
