import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const locales = {
	vi: {
		viewport: { width: 1366, height: 768 },
		sample: "Nạp A/B mẫu",
		roads: "Tải lớp đường",
		score: "Chỉ số sàng lọc",
		consent: /Cho phép lưu khảo sát/,
		fields: [
			"Thuê mặt bằng mỗi tháng",
			"Fit-out một lần",
			"Lương mỗi tháng",
			"Điện nước mỗi tháng",
			"Vận hành khác mỗi tháng",
			"Giá bình quân mỗi đơn",
			"Chi phí biến đổi mỗi đơn",
			"Ngày mở mỗi tháng",
			"Đơn mỗi ngày",
		],
		panel: "Kịch bản bán đa kênh",
		share: "Tỷ lệ đơn online (%)",
		fee: "Phí nền tảng (%)",
		packaging: "Đóng gói/đơn giao (đ)",
		capacity: "Công suất tối đa (đơn/ngày)",
		site: "Địa điểm",
		ordersWarning: "Sản lượng giả định vượt công suất tối đa.",
		breakEvenWarning: "Ngưỡng hòa vốn vượt công suất tối đa.",
		channel: "Mô hình phục vụ",
		delivery: "Giao hàng",
		onsite: "Tại chỗ",
		hybrid: "Kết hợp",
		name: "Tên kịch bản",
		save: "Lưu kịch bản",
		target: "Mục tiêu lãi tháng (đ)",
	},
	en: {
		viewport: { width: 1440, height: 900 },
		sample: "Load sample A/B",
		roads: "Load road layer",
		score: "Screening score",
		consent: /Allow survey observations/,
		fields: [
			"Rent a month",
			"One-time fit-out",
			"Payroll a month",
			"Utilities a month",
			"Other operations a month",
			"Average price an order",
			"Variable cost an order",
			"Open days a month",
			"Orders a day",
		],
		panel: "Multi-channel sales scenarios",
		share: "Online order share (%)",
		fee: "Platform fee (%)",
		packaging: "Packaging/order (VND)",
		capacity: "Maximum capacity (orders/day)",
		site: "Site",
		ordersWarning: "Projected orders exceed maximum capacity.",
		breakEvenWarning: "Break-even exceeds maximum capacity.",
		channel: "Service model",
		delivery: "Delivery",
		onsite: "Dine-in",
		hybrid: "Hybrid",
		name: "Scenario name",
		save: "Save scenario",
		target: "Monthly profit target (VND)",
	},
} as const;

for (const locale of ["vi", "en"] as const) {
	const copy = locales[locale];

	test(`Huế compares channel assumptions and rent without changing GIS scores (${locale})`, async ({
		page,
		context,
	}) => {
		test.setTimeout(180000);
		await page.setViewportSize(copy.viewport);
		await context.addCookies([
			{ name: "ecom_locale", value: locale, url: base },
		]);
		await page.goto(`${base}/hue/compare?lang=${locale}`, {
			waitUntil: "domcontentloaded",
		});
		await page.getByRole("button", { name: copy.sample, exact: true }).click();
		await page
			.locator(".study-compare-verdict")
			.getByRole("button", { name: copy.roads, exact: true })
			.click();
		const scores = page
			.getByRole("row")
			.filter({
				has: page.getByRole("rowheader", { name: copy.score, exact: true }),
			})
			.getByRole("cell");
		await expect(scores).toHaveText([/\d+[,.]\d+/, /\d+[,.]\d+/], {
			timeout: 30000,
		});
		const gis = await scores.allTextContents();
		await page.locator("#compare-tab-finance").click();

		const panel = page.getByRole("region", { name: copy.panel, exact: true });
		const money = (value: number) =>
			new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US").format(value);
		const nonRentAmounts = [
			500000000, 25000000, 2000000, 3000000, 35000, 12000, 30, 100,
		];
		const finance = page.locator("#compare-panel-finance");
		for (const [siteLetter, rent] of [
			["A", 15000000],
			["B", 16000000],
		] as const) {
			const amounts = [rent, ...nonRentAmounts];
			for (const [index, label] of copy.fields.entries()) {
				await finance
					.getByLabel(`${siteLetter} ${label}`, { exact: true })
					.fill(String(amounts[index]));
			}
		}

		const channel = panel.getByRole("combobox", {
			name: copy.channel,
			exact: true,
		});
		const share = panel.getByLabel(copy.share, { exact: true });
		await expect(share).toBeDisabled();
		await expect(share).toHaveValue("0");
		await channel.selectOption({ label: copy.delivery });
		await expect(share).toBeDisabled();
		await expect(share).toHaveValue("100");
		await channel.selectOption({ label: copy.onsite });
		await expect(share).toHaveValue("0");

		await panel.getByLabel(copy.fee, { exact: true }).fill("25");
		await panel.getByLabel(copy.packaging, { exact: true }).fill("0");
		const capacity = panel.getByLabel(copy.capacity, { exact: true });
		await capacity.fill("110");
		const readout = panel.locator(".channel-finance-readout");
		const breakEven = readout
			.locator("dt")
			.filter({ hasText: /^(Hòa vốn\/ngày|Break-even\/day)$/ })
			.locator("+ dd");
		await expect(readout).toContainText(money(24000000));
		await expect(breakEven).toHaveText("66");

		const save = panel.getByRole("button", { name: copy.save, exact: true });
		await page.getByRole("checkbox", { name: copy.consent }).check();
		await panel.getByLabel(copy.name, { exact: true }).fill("Demo onsite");
		await save.click();

		await channel.selectOption({ label: copy.hybrid });
		await expect(share).toBeEnabled();
		await share.fill("30");
		await expect(readout).toContainText(money(105000000));
		await expect(readout).toContainText(money(7875000));
		await expect(readout).toContainText(money(16125000));
		await expect(breakEven).toHaveText("74");
		await panel.getByLabel(copy.name, { exact: true }).fill("Demo hybrid");
		await save.click();
		const comparison = panel.locator(".channel-finance-compare");
		await expect(comparison).toContainText("Demo onsite");
		await expect(comparison).toContainText("Demo hybrid");
		await expect(comparison).toContainText(money(24000000));
		await expect(comparison).toContainText(money(16125000));

		const sensitivity = panel.locator(".channel-finance-sensitivity");
		await expect(sensitivity).toContainText(money(19125000));
		await expect(sensitivity).toContainText(money(13125000));
		await expect(sensitivity).toContainText(money(31125000));
		await panel.getByLabel(copy.target, { exact: true }).fill("10000000");
		await expect(sensitivity).toContainText(money(21125000));

		const site = panel.getByRole("combobox", { name: copy.site, exact: true });
		const priority = panel.locator(".channel-finance-priority");
		await capacity.fill("70");
		await expect(
			panel.getByRole("alert").filter({ hasText: copy.ordersWarning }),
		).toBeVisible();
		await expect(
			panel.getByRole("alert").filter({ hasText: copy.breakEvenWarning }),
		).toBeVisible();

		const a = await site
			.getByRole("option", { name: /^A · / })
			.getAttribute("value");
		const b = await site
			.getByRole("option", { name: /^B · / })
			.getAttribute("value");
		if (!a || !b) throw new Error("Expected both comparison sites");
		await site.selectOption(b);
		await capacity.fill("110");
		await expect(readout).toContainText(money(15125000));
		await expect(priority).toContainText("B · ");
		await expect(priority).not.toContainText("A · ");
		await expect(comparison).toHaveCount(0);

		await site.selectOption(a);
		await expect(capacity).toHaveValue("70");
		await expect(comparison).toContainText("Demo onsite");
		await expect(comparison).toContainText("Demo hybrid");
		await capacity.fill("110");
		await expect(priority).toContainText("A · ");
		await expect(priority).not.toContainText("B · ");
		await expect
			.poll(() =>
				page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
			)
			.toBeLessThanOrEqual(1);

		await page.locator("#compare-tab-overview").click();
		await expect(scores).toHaveText(gis);
	});
}
