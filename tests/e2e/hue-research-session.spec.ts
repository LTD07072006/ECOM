import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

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
	await page.locator(".research-flow-consent input").check();
	await page.getByLabel("Ghi chú bằng chứng mới").fill("A/B 500");
	await page.getByRole("button", { name: "Lưu kết quả", exact: true }).click();
	const rows = page.locator(".rf-history-row");
	await expect(rows).toHaveText([/2 địa điểm.*A\/B 500/]);
	await radius(750).click();
	await expect(rows).toHaveCount(0);
	await radius(500).click();
	await expect(rows).toHaveText([/A\/B 500/]);
	await page.goto(`${base}/hue/fieldwork`);
	await page.locator(".rf-fieldwork-return-link").click();
	await expect(page.locator(".study-compare-pane")).toHaveCount(2);
	await expect(rows).toHaveText([/2 địa điểm.*A\/B 500/]);
	await page.reload();
	await expect(rows).toHaveText([/A\/B 500/]);
});

for (const tab of ["customers", "fieldwork"]) {
	test(`Huế ${tab} starts with at least 300 px of visible map`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1366, height: 768 });
		await page.goto(`${base}/hue/${tab}`);
		const map = page.locator(".study-map").first();
		await expect(map).toBeVisible();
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
