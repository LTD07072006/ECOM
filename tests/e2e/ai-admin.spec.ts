import { expect, test } from "@playwright/test";

test("AI admin supports keyboard setup, ordered fallback and logout on a phone", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 740 });
	let signedIn = false;
	let available: string[] = [];
	let selected: string[] = [];
	await page.route("**/api/admin/ai", async (route) => {
		const r = route.request();
		if (r.method() === "GET")
			return route.fulfill({
				status: signedIn ? 200 : 401,
				json: {
					available,
					selected,
					accounts: available.length
						? [{ provider: "xkiro", models: ["demo-primary", "demo-fallback"] }]
						: [],
				},
			});
		if (r.method() === "DELETE") signedIn = false;
		else {
			const input = r.postDataJSON();
			if (input.action === "login") signedIn = true;
			if (input.action === "connect")
				available = input.models.map((id: string) => `${input.provider}/${id}`);
			if (input.action === "save") selected = input.models;
		}
		await route.fulfill({ json: { ok: true } });
	});
	const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
	await page.goto(`${base}/admin/ai?lang=vi`);
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
		"content",
		/noindex/,
	);
	const main = page.getByRole("main");
	const login = main.getByLabel("Mã quản trị");
	await expect(main.getByRole("button", { name: "Đăng nhập" })).toBeEnabled();
	await login.fill("fixture-only");
	await login.press("Enter");
	await main.getByLabel("Nhà cung cấp").selectOption("xkiro");
	await main.getByLabel("Khóa API").fill("fake-only-for-test");
	await main.getByLabel("Tên mô hình").fill("demo-primary\ndemo-fallback");
	await main.getByRole("button", { name: "Thêm tài khoản" }).click();
	await main.getByLabel("Mô hình chính").selectOption("xkiro/demo-primary");
	await main.getByLabel("Mô hình dự phòng").selectOption("xkiro/demo-fallback");
	await main.getByRole("button", { name: "Lưu cấu hình" }).click();
	await expect(
		main.getByText("xkiro/demo-primary → xkiro/demo-fallback"),
	).toBeVisible();
	expect(selected).toEqual(["xkiro/demo-primary", "xkiro/demo-fallback"]);
	await main.getByRole("button", { name: "Kiểm tra kết nối" }).click();
	await expect(main.getByRole("status")).toContainText("Đã kết nối");
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - innerWidth,
		),
	).toBeLessThanOrEqual(0);
	await main.getByRole("button", { name: "Đăng xuất" }).click();
	await expect(login).toHaveValue("");
});
