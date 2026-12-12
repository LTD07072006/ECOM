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
	await main.getByRole("button", { name: "Thêm mô hình dự phòng" }).click();
	await main
		.getByLabel("Mô hình dự phòng 1")
		.selectOption("xkiro/demo-fallback");
	await expect(
		main.getByRole("button", { name: "Thêm mô hình dự phòng" }),
	).toBeDisabled();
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

test("a second Codex login can be linked and removed without disturbing the active account", async ({
	page,
}) => {
	const accounts = [{ provider: "codex", models: ["same"] }];
	const actions: string[] = [];
	await page.route("**/api/admin/ai", async (route) => {
		const request = route.request();
		if (request.method() === "GET")
			return route.fulfill({
				json: {
					accounts,
					selected: ["codex/same"],
					available: accounts.map((a) => `${a.provider}/same`),
				},
			});
		const { action, provider } = request.postDataJSON();
		actions.push(`${action}:${provider ?? ""}`);
		if (action === "codex-start")
			return route.fulfill({
				json: { url: "https://auth.openai.com/oauth/authorize?state=mock" },
			});
		if (action === "codex-finish")
			accounts.push({ provider: "codex-team", models: ["same"] });
		if (action === "disconnect" && provider === "codex-team") accounts.pop();
		return route.fulfill({ json: { ok: true } });
	});
	await page.goto(
		`${process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000"}/admin/ai`,
	);
	const main = page.getByRole("main");
	const selector = main.getByRole("combobox", { name: "Nhà cung cấp" });
	await selector.selectOption("new-codex");
	await main.getByLabel("Tên định danh").fill("team");
	await main.getByRole("button", { name: "Liên kết OpenAI (Codex)" }).click();
	await main
		.getByLabel("Liên kết chuyển hướng")
		.fill("http://localhost:1455/auth/callback?code=fixture");
	await main.getByRole("button", { name: "Hoàn tất liên kết" }).click();
	await expect(selector).toHaveValue("codex-team");
	await expect(
		main
			.getByLabel("Mô hình chính")
			.getByRole("option", { name: "codex-team/same" }),
	).toHaveCount(1);
	await main.getByRole("button", { name: "Gỡ tài khoản" }).click();
	await main.getByRole("button", { name: "Xác nhận gỡ" }).click();
	await expect(selector).toHaveValue("codex");
	await expect(main.getByLabel("Mô hình chính")).toHaveValue("codex/same");
	expect(actions).toEqual([
		"codex-start:codex-team",
		"codex-finish:",
		"disconnect:codex-team",
	]);
});

test("steward adds an approved provider, appends a key and chooses the custom model", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 740 });
	const baseUrl = "https://gateway.example/v1";
	const provider = "custom-lab";
	let keyCount = 0;
	let selected: string[] = [];
	await page.route("**/api/admin/ai", async (route) => {
		const request = route.request();
		if (request.method() === "GET")
			return route.fulfill({
				json: {
					selected,
					approvedBaseUrls: [baseUrl],
					available: keyCount ? ["custom-lab/demo"] : [],
					accounts: keyCount
						? [{ provider, baseUrl, keyCount, models: ["demo"] }]
						: [],
				},
			});
		const body = request.postDataJSON();
		if (
			body.action === "connect" &&
			body.provider === provider &&
			body.baseUrl === baseUrl &&
			body.key === "fictional-test-a" &&
			body.models[0] === "demo"
		)
			keyCount = 1;
		if (
			body.action === "add-key" &&
			body.provider === provider &&
			body.key === "fictional-test-b"
		)
			keyCount++;
		if (body.action === "save") selected = body.models;
		return route.fulfill({ json: { ok: true } });
	});
	await page.goto(
		`${process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000"}/admin/ai`,
	);
	const main = page.getByRole("main");
	await main
		.getByRole("combobox", { name: "Nhà cung cấp" })
		.selectOption("new-custom");
	await main.getByLabel("Tên định danh").fill("lab");
	await main.getByLabel("Địa chỉ API").selectOption(baseUrl);
	await main.getByLabel("Khóa API", { exact: true }).fill("fictional-test-a");
	await main.getByLabel("Tên mô hình").fill("demo");
	await main.getByRole("button", { name: "Thêm nhà cung cấp" }).click();
	await expect(
		main.getByRole("combobox", { name: "Nhà cung cấp" }),
	).toHaveValue(provider);
	await main.getByLabel("Mô hình chính").selectOption("custom-lab/demo");
	await main.getByRole("button", { name: "Lưu cấu hình" }).click();
	await expect(main.locator("strong")).toHaveText("custom-lab/demo");
	await main.getByLabel("Mô hình chính").selectOption("");
	const key = main.getByLabel("Khóa API bổ sung");
	await key.fill("fictional-test-b");
	await main.getByRole("button", { name: "Thêm khóa", exact: true }).click();
	await expect(main).toContainText("2 khóa API");
	await expect(main.getByLabel("Mô hình chính")).toHaveValue("");
	expect(selected).toEqual(["custom-lab/demo"]);
	await expect(key).toHaveValue("");
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - innerWidth,
		),
	).toBeLessThanOrEqual(0);
});

test("AI admin edits cross-provider chain up to 4 models, prevents duplicates, reloads and fits 320px", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 740 });
	const longAlias =
		"xkiro/organization-very-long-namespace/super-long-model-name-v4.1-preview-20261212:free";
	const catalog = [
		"codex/gpt-5-codex",
		"codex/gpt-5-mini",
		"xkiro/deepseek/deepseek-v4.1-flash",
		longAlias,
		"xkiro/qwen/qwen3.8-omni-flash:free",
	];
	let selected: string[] = [];
	const savedPayloads: string[][] = [];

	await page.route("**/api/admin/ai", async (route) => {
		const r = route.request();
		if (r.method() === "GET") {
			return route.fulfill({
				status: 200,
				json: {
					available: catalog,
					selected,
					accounts: [
						{ provider: "codex", models: ["gpt-5-codex", "gpt-5-mini"] },
						{
							provider: "xkiro",
							models: [
								"deepseek/deepseek-v4.1-flash",
								longAlias.slice("xkiro/".length),
								"qwen/qwen3.8-omni-flash:free",
							],
						},
					],
				},
			});
		}
		const input = r.postDataJSON() as { action: string; models?: string[] };
		if (input.action === "save" && Array.isArray(input.models)) {
			selected = input.models;
			savedPayloads.push(input.models);
			return route.fulfill({ json: { ok: true } });
		}
		return route.fulfill({ status: 400, json: { ok: false } });
	});

	const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
	await page.goto(`${base}/admin/ai`);
	const main = page.getByRole("main");

	// Clear explanation of fallback order, 44s total budget, and ECOM rules
	await expect(main).toContainText("44 giây");
	await expect(main).toContainText("quy tắc dữ liệu ECOM");
	await expect(
		main.locator("strong", { hasText: "Quy tắc dữ liệu ECOM" }),
	).toBeVisible();

	const addFallback = main.getByRole("button", {
		name: "Thêm mô hình dự phòng",
	});
	await expect(addFallback).toHaveCount(0);

	// Build a 4-model cross-provider chain
	await main.getByLabel("Mô hình chính").selectOption("codex/gpt-5-codex");
	await expect(addFallback).toBeEnabled();

	await addFallback.click();
	await main
		.getByLabel("Mô hình dự phòng 1")
		.selectOption("xkiro/deepseek/deepseek-v4.1-flash");

	await addFallback.click();
	await main.getByLabel("Mô hình dự phòng 2").selectOption(longAlias);

	await addFallback.click();
	await main.getByLabel("Mô hình dự phòng 3").selectOption("codex/gpt-5-mini");

	// Cap at MAX_CHAT_MODELS (4) even though a 5th catalog model remains unused
	await expect(addFallback).toBeDisabled();

	// No duplicates selectable in any slot
	const fallback1Options = await main
		.getByLabel("Mô hình dự phòng 1")
		.locator("option")
		.evaluateAll((opts) => opts.map((opt) => (opt as HTMLOptionElement).value));
	expect(fallback1Options).toContain("xkiro/deepseek/deepseek-v4.1-flash");
	expect(fallback1Options).toContain("xkiro/qwen/qwen3.8-omni-flash:free");
	expect(fallback1Options).not.toContain("codex/gpt-5-codex");
	expect(fallback1Options).not.toContain(longAlias);
	expect(fallback1Options).not.toContain("codex/gpt-5-mini");

	const primaryOptions = await main
		.getByLabel("Mô hình chính")
		.locator("option")
		.evaluateAll((opts) => opts.map((opt) => (opt as HTMLOptionElement).value));
	expect(primaryOptions).toContain("");
	expect(primaryOptions).toContain("codex/gpt-5-codex");
	expect(primaryOptions).not.toContain("xkiro/deepseek/deepseek-v4.1-flash");
	expect(primaryOptions).not.toContain(longAlias);
	expect(primaryOptions).not.toContain("codex/gpt-5-mini");

	// Compact and no horizontal overflow at 320px even with a very long alias
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - innerWidth,
		),
	).toBeLessThanOrEqual(0);

	// Save and verify exact payload + rendered saved chain
	await main.getByRole("button", { name: "Lưu cấu hình" }).click();
	const expectedChain = [
		"codex/gpt-5-codex",
		"xkiro/deepseek/deepseek-v4.1-flash",
		longAlias,
		"codex/gpt-5-mini",
	];
	await expect.poll(() => savedPayloads).toEqual([expectedChain]);
	await expect(main.locator("strong")).toHaveText(expectedChain.join(" → "));
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - innerWidth,
		),
	).toBeLessThanOrEqual(0);

	// Reload and confirm saved order persists in both summary and selects
	await page.reload();
	await expect(main.locator("strong")).toHaveText(expectedChain.join(" → "));
	await expect(main.getByLabel("Mô hình chính")).toHaveValue(expectedChain[0]);
	await expect(main.getByLabel("Mô hình dự phòng 1")).toHaveValue(
		expectedChain[1],
	);
	await expect(main.getByLabel("Mô hình dự phòng 2")).toHaveValue(
		expectedChain[2],
	);
	await expect(main.getByLabel("Mô hình dự phòng 3")).toHaveValue(
		expectedChain[3],
	);
});

test("AI admin supports keyboard reordering including primary swap, remove, and empty primary clear", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 740 });
	const catalog = [
		"codex/gpt-5-codex",
		"xkiro/deepseek/deepseek-v4.1-flash",
		"codex/gpt-5-mini",
	];
	let selected = [...catalog];
	const savedPayloads: string[][] = [];

	await page.route("**/api/admin/ai", async (route) => {
		const r = route.request();
		if (r.method() === "GET") {
			return route.fulfill({
				status: 200,
				json: {
					available: catalog,
					selected,
					accounts: [
						{ provider: "codex", models: ["gpt-5-codex", "gpt-5-mini"] },
						{ provider: "xkiro", models: ["deepseek/deepseek-v4.1-flash"] },
					],
				},
			});
		}
		const input = r.postDataJSON() as { action: string; models?: string[] };
		if (input.action === "save" && Array.isArray(input.models)) {
			selected = input.models;
			savedPayloads.push(input.models);
			return route.fulfill({ json: { ok: true } });
		}
		return route.fulfill({ status: 400, json: { ok: false } });
	});

	const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
	await page.goto(`${base}/admin/ai`);
	const main = page.getByRole("main");

	await expect(main.getByLabel("Mô hình chính")).toHaveValue(
		"codex/gpt-5-codex",
	);
	await expect(main.getByLabel("Mô hình dự phòng 1")).toHaveValue(
		"xkiro/deepseek/deepseek-v4.1-flash",
	);
	await expect(main.getByLabel("Mô hình dự phòng 2")).toHaveValue(
		"codex/gpt-5-mini",
	);

	// Primary up is disabled; last fallback down is disabled
	await expect(
		main.getByRole("button", { name: "Chuyển vị trí 1 lên" }),
	).toBeDisabled();
	await expect(
		main.getByRole("button", { name: "Chuyển vị trí 3 xuống" }),
	).toBeDisabled();

	// Keyboard move fallback 1 (position 2) UP -> swaps with primary
	const moveFallback1Up = main.getByRole("button", {
		name: "Chuyển vị trí 2 lên",
	});
	await moveFallback1Up.focus();
	await page.keyboard.press("Enter");
	await expect(main.getByLabel("Mô hình chính")).toHaveValue(
		"xkiro/deepseek/deepseek-v4.1-flash",
	);
	await expect(main.getByLabel("Mô hình dự phòng 1")).toHaveValue(
		"codex/gpt-5-codex",
	);
	// Focus must remain inside the editor (never dropped to body)
	expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe(
		"BODY",
	);

	// Keyboard move primary (position 1) DOWN -> swaps back with fallback 1
	const movePrimaryDown = main.getByRole("button", {
		name: "Chuyển vị trí 1 xuống",
	});
	await movePrimaryDown.focus();
	await page.keyboard.press("Space");
	await expect(main.getByLabel("Mô hình chính")).toHaveValue(
		"codex/gpt-5-codex",
	);
	await expect(main.getByLabel("Mô hình dự phòng 1")).toHaveValue(
		"xkiro/deepseek/deepseek-v4.1-flash",
	);

	// Keyboard move fallback 2 (position 3) UP -> swaps with fallback 1
	const moveFallback2Up = main.getByRole("button", {
		name: "Chuyển vị trí 3 lên",
	});
	await moveFallback2Up.focus();
	await page.keyboard.press("Enter");
	await expect(main.getByLabel("Mô hình dự phòng 1")).toHaveValue(
		"codex/gpt-5-mini",
	);
	await expect(main.getByLabel("Mô hình dự phòng 2")).toHaveValue(
		"xkiro/deepseek/deepseek-v4.1-flash",
	);

	// Keyboard remove fallback 1 (position 2) -> fallback 2 shifts up into fallback 1
	const removeFallback1 = main.getByRole("button", {
		name: "Xóa vị trí 2",
	});
	await removeFallback1.focus();
	await page.keyboard.press("Enter");
	await expect(main.getByLabel("Mô hình dự phòng 1")).toHaveValue(
		"xkiro/deepseek/deepseek-v4.1-flash",
	);
	await expect(main.getByLabel("Mô hình dự phòng 2")).toHaveCount(0);
	expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe(
		"BODY",
	);

	await main.getByRole("button", { name: "Lưu cấu hình" }).click();
	await expect
		.poll(() => savedPayloads.at(-1))
		.toEqual(["codex/gpt-5-codex", "xkiro/deepseek/deepseek-v4.1-flash"]);

	// Clearing primary clears the entire list to rules only
	await main.getByLabel("Mô hình chính").selectOption("");
	await expect(main.getByLabel("Mô hình dự phòng 1")).toHaveCount(0);
	await expect(
		main.getByRole("button", { name: "Thêm mô hình dự phòng" }),
	).toHaveCount(0);
	await main.getByRole("button", { name: "Lưu cấu hình" }).click();
	await expect.poll(() => savedPayloads.at(-1)).toEqual([]);
	await expect(
		main.locator("strong", { hasText: "Quy tắc dữ liệu ECOM" }),
	).toBeVisible();
});

test("AI admin preserves still-valid models on refresh when one model is stale without autosaving", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 740 });
	let available = [
		"codex/removed-primary",
		"xkiro/still-valid-1",
		"codex/still-valid-2",
		"xkiro/extra",
	];
	let selected = [
		"codex/removed-primary",
		"xkiro/still-valid-1",
		"codex/still-valid-2",
	];
	let saveCount = 0;

	await page.route("**/api/admin/ai", async (route) => {
		const r = route.request();
		if (r.method() === "GET") {
			return route.fulfill({
				status: 200,
				json: {
					available,
					selected,
					accounts: [
						{ provider: "codex", models: ["still-valid-2"] },
						{ provider: "xkiro", models: ["still-valid-1", "extra"] },
					],
				},
			});
		}
		const input = r.postDataJSON() as { action: string; models?: string[] };
		if (input.action === "save" && Array.isArray(input.models)) {
			saveCount += 1;
			selected = input.models;
			return route.fulfill({ json: { ok: true } });
		}
		return route.fulfill({ status: 400, json: { ok: false } });
	});

	const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
	await page.goto(`${base}/admin/ai`);
	const main = page.getByRole("main");

	await expect(main.getByRole("alert")).toHaveCount(0);
	await expect(main.getByLabel("Mô hình chính")).toHaveValue(
		"codex/removed-primary",
	);

	// Gateway drops the primary model; refresh via Kiểm tra kết nối
	available = ["xkiro/still-valid-1", "codex/still-valid-2", "xkiro/extra"];
	await main.getByRole("button", { name: "Kiểm tra kết nối" }).click();

	// Must flag missing model, preserve remaining valid models in order, and NOT autosave
	expect(saveCount).toBe(0);
	const alert = main.getByRole("alert");
	await expect(alert).toBeVisible();
	await expect(alert).toContainText("codex/removed-primary");
	await expect(main.getByLabel("Mô hình chính")).toHaveValue(
		"xkiro/still-valid-1",
	);
	await expect(main.getByLabel("Mô hình dự phòng 1")).toHaveValue(
		"codex/still-valid-2",
	);
	await expect(main.getByLabel("Mô hình dự phòng 2")).toHaveCount(0);

	// Server still has stale saved order until explicit Save
	await expect(main.locator("strong")).toHaveText(
		"codex/removed-primary → xkiro/still-valid-1 → codex/still-valid-2",
	);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - innerWidth,
		),
	).toBeLessThanOrEqual(0);

	// Explicit save persists the preserved valid chain and clears the alert
	await main.getByRole("button", { name: "Lưu cấu hình" }).click();
	await expect.poll(() => saveCount).toBe(1);
	expect(selected).toEqual(["xkiro/still-valid-1", "codex/still-valid-2"]);
	await expect(main.getByRole("alert")).toHaveCount(0);
	await expect(main.locator("strong")).toHaveText(
		"xkiro/still-valid-1 → codex/still-valid-2",
	);
});
