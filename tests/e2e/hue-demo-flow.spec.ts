import { expect, test } from "@playwright/test";

const url = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

for (const [width, height] of [
	[1366, 768],
	[1440, 900],
]) {
	test(`Huế demo · retain the coffee sample and counting scopes at ${width}×${height}`, async ({
		page,
		context,
	}) => {
		await context.addCookies([{ name: "ecom_locale", value: "vi", url }]);
		await page.setViewportSize({ width, height });
		await page.goto(`${url}/hue/customers`);
		await page.getByRole("button", { name: /Tải hai tâm ví dụ/ }).click();
		await page.getByRole("button", { name: "500 m", exact: true }).click();
		const cards = page.locator(".hue-customers-summary-card");
		await expect(cards.locator(".hue-customers-total strong")).toHaveText([
			"4",
			"152",
		]);
		await expect(cards).toContainText([
			"POI thuộc 4 nhóm theo dõi",
			"POI thuộc 4 nhóm theo dõi",
		]);
		await page.getByRole("tab", { name: "Đối thủ", exact: true }).click();
		const rows = page.locator(
			"#hue-customers-counts .hue-customers-table tbody tr",
		);
		await expect(rows.first()).toBeVisible();
		for (const [i, n] of ["1", "41"].entries())
			await expect(rows.nth(i).locator("td").nth(2)).toHaveText(n);
		for (const radius of ["1 km", "500 m"]) {
			await page.getByRole("button", { name: radius, exact: true }).click();
			await expect
				.poll(() =>
					page.locator(".study-pin").evaluateAll(
						(pins) =>
							pins.filter((pin) => {
								const map = pin.closest(".study-map");
								const box = map?.getBoundingClientRect();
								const top = map
									?.querySelector(".hue-tools")
									?.getBoundingClientRect().bottom;
								const bottom = map
									?.querySelector(".hue-map-modes")
									?.getBoundingClientRect().top;
								const rect = pin.getBoundingClientRect();
								return (
									box &&
									rect.width > 0 &&
									rect.left >= box.left &&
									rect.right <= box.right &&
									rect.top >= (top ?? box.top) &&
									rect.bottom <= (bottom || box.bottom)
								);
							}).length,
					),
				)
				.toBe(2);
		}
		await page.locator('.study-heading a[href^="/hue/compare"]').click();
		const row = (title: string) =>
			page
				.getByRole("row")
				.filter({ has: page.getByText(title, { exact: true }) })
				.locator("td");
		await expect(row("POI mọi nhóm")).toHaveText(["8", "377"]);
		await expect(row("Đối thủ cùng ngành trong vòng")).toHaveText(["1", "41"]);
		const verdict = page.locator(".study-compare-verdict");
		const cta = verdict.locator('a[href*="fieldwork"]');
		const header = page.locator('.study-heading a[href*="fieldwork"]');
		const sameDestination = async () => {
			const href = await cta.getAttribute("href");
			if (!href) throw new Error("Missing fieldwork destination");
			await expect(header).toHaveAttribute("href", href);
		};
		await expect(cta).toHaveAttribute("href", /from=compare/);
		await sameDestination();
		await verdict.getByRole("button", { name: /Tải lớp đường/ }).click();
		await expect(cta).toHaveAttribute("href", /prefer=A/, { timeout: 20000 });
		await expect(verdict).toContainText(/mẫu mỏng/i);
		await sameDestination();
		await header.click();
		const gate = page.locator('[data-import-source="handoff"]');
		await expect(gate).toContainText("Quán cà phê");
		await expect(gate).toContainText("500 m");
		await expect(gate.locator("li")).toContainText(["Cà phê Chân Cầu", "Mọt"]);
		await expect(gate.locator("code")).toHaveText([
			/16\.4539007.*107\.5616013/,
			/16\.4695754.*107\.5983449/,
		]);
		expect(
			await page.evaluate(() => localStorage.getItem("hue-fieldwork-plan-v1")),
		).toBeNull();
	});
}
