import { expect, test } from "@playwright/test";

test("AI admin supports keyboard setup, ordered fallback and logout on a phone", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 740 });
	let signedIn = false;
	let available: string[] = [];
	let selected: string[] = [];
	let connected = false;
	await page.route("**/api/admin/ai", async (route) => {
		const r = route.request();
		if (r.method() === "GET")
			return route.fulfill({
				status: signedIn ? 200 : 401,
				json: {
					available,
					selected,
					accounts: connected
						? [{ provider: "xkiro", models: ["demo-primary", "demo-fallback"] }]
						: [],
				},
			});
		if (r.method() === "DELETE") signedIn = false;
		else {
			const input = r.postDataJSON();
			if (input.action === "login") {
				if (input.token !== "fixture-only")
					return route.fulfill({ status: 403, json: { ok: false } });
				signedIn = true;
			}
			if (input.action === "connect") {
				connected = true;
				available = input.models.map((id: string) => `${input.provider}/${id}`);
			}
			if (input.action === "disconnect") connected = false;
			if (input.action === "save") selected = input.models;
		}
		await route.fulfill({ json: { ok: true } });
	});
	const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
	const response = await page.goto(`${base}/admin/ai`);
	expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
	await expect(page.locator("html")).toHaveAttribute("lang", "vi");
	await expect(page.locator(".chat-launcher")).toHaveCount(0);
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
		"content",
		/noindex/,
	);
	const main = page.getByRole("main");
	const login = main.getByLabel("Mã quản trị");
	await expect(main.getByRole("button", { name: "Đăng nhập" })).toBeEnabled();
	await login.fill("wrong-token");
	await login.press("Enter");
	await expect(main.getByRole("status")).toContainText("Không có quyền");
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
	await expect(main.getByRole("button", { name: "Gỡ tài khoản" })).toHaveCount(
		0,
	);
	available = [];
	await main.getByRole("button", { name: "Kiểm tra kết nối" }).click();
	await expect(main.getByRole("alert")).toBeVisible();
	await main.getByRole("button", { name: "Lưu cấu hình" }).click();
	await expect(main.getByRole("alert")).toHaveCount(0);
	expect(selected).toEqual([]);
	await main.getByRole("button", { name: "Gỡ tài khoản" }).click();
	expect(connected).toBe(true);
	await main.getByRole("button", { name: "Xác nhận gỡ" }).click();
	await expect(
		main.getByRole("button", { name: "Thêm tài khoản" }),
	).toBeVisible();
	expect(connected).toBe(false);
	await main.getByRole("button", { name: "Đăng xuất" }).click();
	await expect(login).toHaveValue("");
});

test("AI admin links OpenAI (Codex) via OAuth only without API key or model inputs", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 740 });
	let signedIn = false;
	let codexLinked = false;
	let available: string[] = [];
	let selected: string[] = [];
	const actions: Record<string, unknown>[] = [];
	const authorizeUrl =
		"https://auth.openai.com/oauth/authorize?response_type=code&client_id=fixture&state=fixture-state";
	const callbackUrl =
		"http://localhost:1455/auth/callback?code=fixture-code&state=fixture-state";

	await page.route("**/api/admin/ai", async (route) => {
		const r = route.request();
		if (r.method() === "GET") {
			return route.fulfill({
				status: signedIn ? 200 : 401,
				json: {
					available,
					selected,
					accounts: codexLinked
						? [{ provider: "codex", models: ["gpt-5-codex"] }]
						: [],
				},
			});
		}
		if (r.method() === "DELETE") {
			signedIn = false;
			return route.fulfill({ json: { ok: true } });
		}
		const input = r.postDataJSON() as Record<string, unknown>;
		actions.push(input);
		if (input.action === "login") {
			if (input.token !== "fixture-only") {
				return route.fulfill({ status: 403, json: { ok: false } });
			}
			signedIn = true;
			return route.fulfill({ json: { ok: true } });
		}
		if (input.action === "codex-start") {
			return route.fulfill({ json: { url: authorizeUrl } });
		}
		if (input.action === "codex-cancel") {
			return route.fulfill({ json: { ok: true } });
		}
		if (input.action === "codex-finish") {
			if (input.redirectUrl === callbackUrl.replace("fixture-code", "expired"))
				return route.fulfill({ status: 410, json: { ok: false } });
			if (input.redirectUrl !== callbackUrl) {
				return route.fulfill({ status: 400, json: { ok: false } });
			}
			codexLinked = true;
			available = ["codex/gpt-5-codex"];
			return route.fulfill({ json: { ok: true } });
		}
		if (input.action === "save") {
			selected = input.models as string[];
			return route.fulfill({ json: { ok: true } });
		}
		if (input.action === "disconnect" && input.provider === "codex") {
			codexLinked = false;
			available = [];
			return route.fulfill({ json: { ok: true } });
		}
		return route.fulfill({ status: 400, json: { ok: false } });
	});

	const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
	await page.goto(`${base}/admin/ai`);
	const main = page.getByRole("main");
	const login = main.getByLabel("Mã quản trị");
	await login.fill("fixture-only");
	await login.press("Enter");

	await expect(main.getByLabel("Nhà cung cấp")).toHaveValue("codex");
	await expect(main.getByLabel(/Khóa API/i)).toHaveCount(0);
	await expect(main.getByLabel(/Tên mô hình/i)).toHaveCount(0);
	await expect(main.locator('input[name="key"]')).toHaveCount(0);
	await expect(main.locator('textarea[name="models"]')).toHaveCount(0);

	// Start and cancel Codex OAuth
	await main.getByRole("button", { name: "Liên kết OpenAI (Codex)" }).click();
	const authLink = main.getByRole("link", {
		name: "Mở trang đăng nhập OpenAI",
	});
	await expect(authLink).toBeVisible();
	await expect(authLink).toHaveAttribute("href", authorizeUrl);
	await expect(authLink).toHaveAttribute("target", "_blank");
	await expect(authLink).toHaveAttribute("rel", "noopener noreferrer");
	await expect(main).toContainText("http://localhost:1455/auth/callback");

	const redirectInput = main.getByLabel("Liên kết chuyển hướng");
	await expect(redirectInput).toHaveAttribute("type", "password");
	await expect(redirectInput).toHaveAttribute("autocomplete", "off");
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - innerWidth,
		),
	).toBeLessThanOrEqual(0);

	await main.getByRole("button", { name: "Hủy liên kết" }).click();
	await expect(authLink).toHaveCount(0);
	expect(actions.some((a) => a.action === "codex-cancel")).toBe(true);

	// Start again, reject bad redirect URL (clears input), then finish with valid callback
	await main.getByRole("button", { name: "Liên kết OpenAI (Codex)" }).click();
	await expect(authLink).toBeVisible();

	await redirectInput.fill("http://localhost:1455/auth/callback?code=bad");
	await main.getByRole("button", { name: "Hoàn tất liên kết" }).click();
	await expect(redirectInput).toHaveValue("");
	await expect(main.getByRole("status")).toContainText("không hợp lệ");

	await redirectInput.fill(callbackUrl.replace("fixture-code", "expired"));
	await redirectInput.press("Enter");
	await expect(authLink).toHaveCount(0);
	await expect(main.getByRole("status")).toContainText("bắt đầu lại");
	await main.getByRole("button", { name: "Liên kết OpenAI (Codex)" }).click();
	await redirectInput.fill(callbackUrl);
	await redirectInput.press("Enter");
	await expect(authLink).toHaveCount(0);
	expect(
		actions.some(
			(a) => a.action === "codex-finish" && a.redirectUrl === callbackUrl,
		),
	).toBe(true);
	expect(
		await page.evaluate(
			() => localStorage.length === 0 && sessionStorage.length === 0,
		),
	).toBe(true);

	// Linked state: still no API key or model-entry inputs; gateway model selectable
	await expect(main.getByLabel(/Khóa API/i)).toHaveCount(0);
	await expect(main.getByLabel(/Tên mô hình/i)).toHaveCount(0);
	await main.getByLabel("Mô hình chính").selectOption("codex/gpt-5-codex");
	await main.getByRole("button", { name: "Lưu cấu hình" }).click();
	await expect(
		main.locator("strong", { hasText: "codex/gpt-5-codex" }),
	).toBeVisible();
	await expect(main.getByRole("button", { name: "Gỡ tài khoản" })).toHaveCount(
		0,
	);

	// Deactivate model, then two-step disconnect Codex
	await main.getByLabel("Mô hình chính").selectOption("");
	await main.getByRole("button", { name: "Lưu cấu hình" }).click();
	await main.getByRole("button", { name: "Gỡ tài khoản" }).click();
	expect(codexLinked).toBe(true);
	await main.getByRole("button", { name: "Xác nhận gỡ" }).click();
	await expect(
		main.getByRole("button", { name: "Liên kết OpenAI (Codex)" }),
	).toBeVisible();
	expect(codexLinked).toBe(false);
	expect(
		actions.some((a) => a.action === "disconnect" && a.provider === "codex"),
	).toBe(true);
});

test("AI admin rejects unsafe Codex OAuth authorize URLs", async ({ page }) => {
	let signedIn = false;
	await page.route("**/api/admin/ai", async (route) => {
		const r = route.request();
		if (r.method() === "GET") {
			return route.fulfill({
				status: signedIn ? 200 : 401,
				json: { available: [], selected: [], accounts: [] },
			});
		}
		const input = r.postDataJSON() as Record<string, unknown>;
		if (input.action === "login") {
			signedIn = true;
			return route.fulfill({ json: { ok: true } });
		}
		if (input.action === "codex-start") {
			return route.fulfill({ json: { url: "javascript:alert(1)" } });
		}
		return route.fulfill({ json: { ok: true } });
	});

	const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
	await page.goto(`${base}/admin/ai`);
	const main = page.getByRole("main");
	const login = main.getByLabel("Mã quản trị");
	await login.fill("fixture-only");
	await login.press("Enter");

	await main.getByRole("button", { name: "Liên kết OpenAI (Codex)" }).click();
	await expect(
		main.getByRole("link", { name: "Mở trang đăng nhập OpenAI" }),
	).toHaveCount(0);
	await expect(main.getByRole("status")).toContainText(
		"Không nhận được liên kết đăng nhập OpenAI hợp lệ",
	);
});
