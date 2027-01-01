import { spawnSync } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { expect, type Locator, type Page, test } from "@playwright/test";

const url = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const proof = process.env.HUE_PROOF_DIR;
test.use({ viewport: { width: 1366, height: 768 }, serviceWorkers: "block" });
test("Survey rankings, PDF downloads and confirmed ordered handoff", async ({
	page,
	context,
}) => {
	test.setTimeout(180000);
	page.setDefaultTimeout(35000);
	page.setDefaultNavigationTimeout(60000);
	if (proof) await mkdir(proof, { recursive: true });
	await context.addCookies([{ name: "ecom_locale", value: "vi", url }]);
	await page.route("**/*", (r) =>
		new URL(r.request().url()).origin === new URL(url).origin
			? r.continue()
			: r.abort(),
	);
	page.on("pageerror", (e) => console.error(e.message));
	const id = (name: string) => page.getByTestId(name);
	const panel = id("top-panel");
	const download = async (root: Locator, name: string) => {
		const dialog = root.getByTestId("pdf-dialog");
		await root.getByTestId("pdf-open").click();
		await expect(dialog).toBeVisible();
		await expect(dialog.getByTestId("pdf-finance")).not.toBeChecked();
		if (name === "finance" || name === "overrides")
			await dialog.getByTestId("pdf-finance").check();
		if (name === "top") await dialog.getByTestId("pdf-comparison").uncheck();
		if (name === "combined")
			await expect(dialog.getByTestId("pdf-comparison")).toBeChecked();
		const event = page.waitForEvent("download", { timeout: 30000 });
		await dialog.getByTestId("pdf-download").click();
		const file = await event;
		expect(file.suggestedFilename()).toMatch(
			/^Hue-Market-Research_cafe_500m_\d{4}-\d{2}-\d{2}\.pdf$/,
		);
		expect((await readFile(await file.path())).subarray(0, 5).toString()).toBe(
			"%PDF-",
		);
		if (proof) await file.saveAs(`${proof}/${name}.pdf`);
		const extract = spawnSync(
			"pdftotext",
			["-enc", "UTF-8", await file.path(), "-"],
			{ encoding: "utf8" },
		);
		if (
			extract.error &&
			"code" in extract.error &&
			extract.error.code === "ENOENT"
		) {
			test.info().annotations.push({
				type: "PDF extraction skipped",
				description: "pdftotext unavailable",
			});
		} else {
			expect(extract.status, extract.stderr).toBe(0);
			const content = extract.stdout.normalize("NFC").replace(/\s+/g, " ");
			const compact = content.replace(/\s/g, "");
			for (const q of [
				"Khảo sát đâu trước?",
				"Phục vụ ai?",
				"Mức giá nào?",
				"Đối thủ nào?",
				"Rủi ro nào?",
				"Cần xác minh gì?",
			])
				expect(compact, name + " " + q).toContain(q.replace(/\s/g, ""));
			expect(content).not.toContain("PRIVATE-ONLY-D08");
			expect(compact.replace(/[.,]/g, "").includes("30123456")).toBe(
				name === "finance" || name === "overrides",
			);
			const numbers = compact.replace(/[.,]/g, "");
			if (name !== "finance" && name !== "overrides")
				expect(numbers).not.toMatch(
					/35000|37891|41234|Côngsuấttốiđa40|ngưỡnghòavốn51/i,
				);
			expect(content).not.toContain("ward-representative-center-circle");
			if (name === "top" || name === "combined") {
				expect(compact).toContain("NguồnPOIOSM:2026-12-03");
				expect(compact.match(/\d+POIthamchiếu/g)).toHaveLength(5);
				expect(
					compact.match(/Hạng\d+–\d+\(\d\/4cấuhìnhcóđiểm\)/g),
				).toHaveLength(5);
			}
			if (name === "overrides") {
				expect(numbers).toContain("37891");
				expect(numbers).toContain("41234");
			}
			if (name === "manual") {
				expect(compact).toContain("CàphêChânCầu");
				expect(compact).toContain("Mọt");
				expect(compact).toContain("2026-12-03");
				expect(compact).toContain("500m");
				expect(compact).toContain("Chưakhảosát");
				expect(compact).not.toContain("40/51đơn/ngày");
			} else if (name === "finance") {
				expect(compact).toContain("40/51đơn/ngày");
			} else if (name === "top") {
				expect(compact).toContain("Top5");
				expect(compact).toContain("500m");
				expect(compact).toMatch(/Xuấtlúc:.*20[0-9]{2}/);
				expect(compact).toContain("sànglọc");
				expect(compact).not.toContain("CàphêChânCầu");
				expect(compact).not.toContain("107.561601,16.453901");
				expect(compact).toContain(names[0].replace(/\s/g, ""));
			}
		}
		await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
		await expect(root.getByTestId("pdf-open")).toBeFocused();
	};
	await page.goto(`${url}/hue/compare`, { waitUntil: "domcontentloaded" });
	await page.getByRole("button", { name: "Nạp A/B mẫu", exact: true }).click();
	await page.locator(".research-brief-summary").click();
	await page
		.getByLabel("Điều kiện thay đổi quyết định")
		.fill("PRIVATE-ONLY-D08");
	await enterFinance(page, "30123456");
	await page.locator(".research-brief-summary").click();
	await id("top-open").click();
	await expect(panel).toContainText("500 m");
	await id("top-ward").selectOption("");
	await id("top-run").click();
	await id("top-cancel").click();
	await expect(id("top-results")).toHaveCount(0);
	await page.locator("#compare-tab-report").click();
	const trigger = id("pdf-report-mount").getByTestId("pdf-open");
	for (const method of ["Escape", "click"]) {
		await trigger.click();
		await page.keyboard.press("Tab");
		if (method === "Escape") await page.keyboard.press("Escape");
		else await id("pdf-report-mount").locator(".hue-pdf-close").click();
		await expect(trigger).toBeFocused();
	}
	await download(id("pdf-report-mount"), "manual");
	await download(id("pdf-report-mount"), "finance");
	for (const [label, price] of [
		["A", "37891"],
		["B", "41234"],
	]) {
		await page
			.locator(".rf-depth-summary")
			.filter({ hasText: label + " · TAM" })
			.click();
		await page.getByLabel(label + " · Giá áp dụng (đ/đơn)").fill(price);
	}
	await download(id("pdf-report-mount"), "overrides");
	await download(id("pdf-report-mount"), "private-off");
	const print = await page.pdf();
	const printed = spawnSync("pdftotext", ["-", "-"], {
		input: print,
		encoding: "utf8",
	});
	if (printed.error?.message.includes("ENOENT")) {
		test.info().annotations.push({
			type: "blocked",
			description: "pdftotext unavailable for browser print",
		});
	} else {
		expect(printed.status).toBe(0);
		const body = printed.stdout.replace(/[.,\s]/g, "");
		expect(body).not.toMatch(/37891|41234|35000|30123456|PRIVATE-ONLY/);
		expect(body).toContain("Mọt");
	}
	await page.locator("#compare-tab-overview").click();
	const rows = panel.locator('[data-testid^="top-row-"] strong');
	let names: string[] = [];
	for (let n = 0; n < 2; n++) {
		const start = Date.now();
		await id("top-run").click();
		await expect(id("top-run")).toHaveAttribute("aria-busy", "false", {
			timeout: 60000,
		});
		await expect(rows).toHaveCount(5, { timeout: 60000 });
		await expect(panel.locator(".study-top-map-pin")).toHaveCount(5);
		const elapsed = Date.now() - start;
		for (let position = 1; position <= 5; position++)
			await expect(id(`top-coverage-${position}`)).toContainText(
				/\d+ POI cùng ngành/,
			);
		const current = await rows.allTextContents();
		console.log(
			"City cafe 500m",
			n + 1,
			elapsed,
			await id("top-results").locator("p").first().innerText(),
			current,
		);
		if (n) expect(current).toEqual(names);
		names = current;
		await expect(panel.locator(".study-top-map-pin")).toHaveCount(5);
	}
	if (proof) await panel.screenshot({ path: `${proof}/panel.png` });
	await download(panel, "top");
	for (const n of [2, 1, 4]) await id(`top-select-${n}`).click();
	await id("top-apply").click();
	const confirm = panel.getByRole("alertdialog");
	await expect(confirm).toContainText("không chuyển sang phạm vi mới");
	await confirm.getByRole("button", { name: /Giữ nguyên/ }).click();
	await id("top-apply").click();
	await confirm.getByRole("button", { name: /Thay thế/ }).click();
	await download(panel, "combined");
	const header = page.locator('.study-heading a[href*="fieldwork"]');
	await expect(header).toHaveAttribute("href", /from=compare.*survey=/);
	await header.click();
	await page.waitForURL("**/hue/fieldwork?**", { timeout: 60000 });
	const gate = page.locator('[data-import-source="handoff"]');
	await expect(gate.locator("li")).toContainText([
		names[1],
		names[0],
		names[3],
	]);
	expect(
		await page.evaluate(() => localStorage.getItem("hue-fieldwork-plan-v1")),
	).toBeNull();
});
test("Ward scope and stale ranking on mobile", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(`${url}/hue/compare?lang=vi`);
	await page.getByTestId("top-open").click();
	const ward = page.getByTestId("top-ward");
	await ward.selectOption("19753");
	await page.getByTestId("top-run").click();
	const results = page.getByTestId("top-results");
	await expect(results).toContainText("Phú Xuân", { timeout: 35000 });
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - innerWidth,
		),
	).toBeLessThanOrEqual(1);
	if (proof) await results.screenshot({ path: `${proof}/ward-mobile.png` });
	await ward.selectOption("");
	await expect(results).toHaveCount(0);
});

async function enterFinance(page: Page, fixed: string) {
	const brief = page.locator(".research-brief");
	for (const [name, value] of [
		["Giá dự kiến (₫)", "35000"],
		["Tổng chi phí cố định", fixed],
		["Chi phí biến đổi mỗi đơn", "15000"],
		["Số ngày mở cửa mỗi tháng", "30"],
		["Số đơn tối đa mỗi ngày", "40"],
	])
		await brief.getByLabel(name).fill(value);
}

test("Removing A preserves B when coordinates round to the same ID", async ({
	page,
}) => {
	await page.goto(
		url +
			"/hue/compare?lang=vi&survey=107.5616011,16.4539007;107.5616013,16.4539007",
	);
	await page.locator("#compare-tab-finance").click();
	const a = page.getByLabel("A Giá bình quân mỗi đơn").first();
	await a.fill("35000");
	await page.getByLabel("B Giá bình quân mỗi đơn").first().fill("41000");
	await page.locator("#compare-tab-overview").click();
	await page.getByRole("button", { name: "Bỏ điểm A", exact: true }).click();
	await page.locator("#compare-tab-finance").click();
	await expect(a).toHaveValue("41000");
});

test("Finance drafts follow coordinates after removal, sample reload and C replacement", async ({
	page,
}) => {
	await page.goto(url + "/hue/compare?lang=vi");
	const sample = page.getByRole("button", { name: "Nạp A/B mẫu" });
	await sample.click();
	await page.locator("#compare-tab-finance").click();
	const fields = [
		["Giá bình quân mỗi đơn", "41000"],
		["Tiền cọc thuê", "3000000"],
		["Đơn mỗi ngày — kịch bản thấp", "20"],
		["Đơn mỗi ngày — kịch bản cao", "80"],
	];
	const input = (letter: string, name: string) =>
		page.getByLabel(letter + " " + name).first();
	for (const [name, value] of fields) await input("B", name).fill(value);
	await page.locator("#compare-tab-overview").click();
	await page.getByRole("button", { name: "Bỏ điểm A", exact: true }).click();
	await page.locator("#compare-tab-finance").click();
	for (const [name, value] of fields)
		await expect(input("A", name)).toHaveValue(value);
	await page.locator("#compare-tab-overview").click();
	await sample.click();
	await page.locator("#compare-tab-finance").click();
	for (const [name, value] of fields) {
		await expect(input("A", name)).toHaveValue("");
		await expect(input("B", name)).toHaveValue(value);
	}
	await page.locator("#compare-tab-overview").click();
	await page.getByRole("button", { name: /Bấm bản đồ để thêm điểm/ }).click();
	const canvas = page.locator(".ol-compare-canvas").first();
	await canvas.click({ position: { x: 130, y: 160 } });
	await expect(
		page.getByRole("button", { name: "Bỏ điểm C", exact: true }),
	).toBeVisible();
	await page.locator("#compare-tab-finance").click();
	for (const [name, value] of fields) await input("C", name).fill(value);
	await page.locator("#compare-tab-overview").click();
	await canvas.click({ position: { x: 210, y: 190 } });
	await expect(
		page.getByRole("button", { name: "Hoàn tác thay điểm C", exact: true }),
	).toBeVisible();
	await page.locator("#compare-tab-finance").click();
	for (const [name] of fields) await expect(input("C", name)).toHaveValue("");
	await page.locator("#compare-tab-overview").click();
	await page.getByRole("button", { name: "Hoàn tác thay điểm C" }).click();
	await page.locator("#compare-tab-finance").click();
	for (const [name, value] of fields)
		await expect(input("C", name)).toHaveValue(value);
	await page.locator("#compare-tab-overview").click();
	await canvas.click({ position: { x: 240, y: 115 } });
	await expect(
		page.getByRole("button", { name: "Hoàn tác thay điểm C", exact: true }),
	).toBeVisible();
	await page.locator("#compare-tab-finance").click();
	for (const [name] of fields) await expect(input("C", name)).toHaveValue("");
});

test("Changing the set warns first and restores assumptions by site, not slot", async ({
	page,
}) => {
	await page.goto(url + "/hue/compare?lang=vi");
	const sample = page.getByRole("button", { name: "Nạp A/B mẫu" });
	await sample.click();
	await page.locator(".research-flow-consent input").check();
	const open = async (label: string) => {
		const summary = page
			.locator(".rf-depth-summary")
			.filter({ hasText: label + " · TAM" });
		if (!(await summary.evaluate((el) => el.closest("details")?.open)))
			await summary.click();
	};
	const price = (label: string) =>
		page.getByLabel(label + " · Giá áp dụng (đ/đơn)");
	for (const [label, value] of [
		["A", "37891"],
		["B", "41234"],
	]) {
		await open(label);
		await price(label).fill(value);
	}
	await page.getByLabel("Ghi chú bằng chứng mới").fill("stored-pair");
	await page.locator("#rf-save-snapshot").click();
	const rows = page.locator(".rf-history-row");
	await expect(rows).toHaveText([/stored-pair/]);
	const remove = page.getByRole("button", { name: "Bỏ điểm A", exact: true });
	let warning = "";
	page.once("dialog", async (dialog) => {
		warning = dialog.message();
		await dialog.dismiss();
	});
	await remove.click();
	expect(warning).toContain("không chuyển sang phạm vi mới");
	await expect(price("A")).toHaveValue("37891");
	page.once("dialog", (dialog) => dialog.accept());
	await remove.click();
	await expect(rows).toHaveCount(0);
	await open("A");
	await expect(price("A")).toHaveValue("");
	await sample.click();
	await page.reload();
	await expect(rows).toHaveText([/stored-pair/]);
	await open("A");
	await open("B");
	await expect(price("A")).toHaveValue("37891");
	await expect(price("B")).toHaveValue("41234");
	let resetMessage = "";
	page.once("dialog", async (dialog) => {
		resetMessage = dialog.message();
		await dialog.dismiss();
	});
	await page
		.getByRole("button", { name: "Đặt lại phạm vi trong thẻ này" })
		.click();
	expect(resetMessage).toContain("không chuyển sang phạm vi mới");
	await expect(price("B")).toHaveValue("41234");
});

test("D07: A/B capacities remain independent and only an explicit switch changes price", async ({
	page,
}) => {
	await page.goto(url + "/hue/compare?lang=vi", {
		waitUntil: "domcontentloaded",
	});
	await page.getByRole("button", { name: "Nạp A/B mẫu", exact: true }).click();
	await page
		.locator(".study-compare-verdict")
		.getByRole("button", { name: /Tải lớp đường/ })
		.click();
	await expect(
		page.getByRole("cell", { name: /^70[,.]1$/ }).first(),
	).toBeVisible({ timeout: 30000 });
	await page.locator(".research-brief-summary").click();
	await enterFinance(page, "30000000");
	const panels = page.locator(".rf-verify-panel");
	await expect(panels).toHaveCount(2);
	for (const label of ["A", "B"])
		await page
			.locator(".rf-depth-summary")
			.filter({ hasText: label + " · TAM" })
			.click();
	for (const [a, b] of [
		["40", "60"],
		["60", "40"],
	]) {
		await page.getByLabel("A · Công suất (đơn/ngày)").fill(a);
		await page.getByLabel("B · Công suất (đơn/ngày)").fill(b);
		for (const [index, cap] of [a, b].entries()) {
			const panel = panels.nth(index);
			await expect(panel).toContainText(
				"Công suất (giả định): " + cap + " đơn/ngày",
			);
			await expect(panel).toContainText("Hòa vốn (tính toán): 50 đơn/ngày");
			await expect(
				panel.locator(".rf-verify-status--deferred_capacity"),
			).toHaveCount(cap === "40" ? 1 : 0);
		}
	}
	await page.getByLabel("Giá đã quan sát (₫)").fill("25000");
	await expect(panels).toHaveText([/50 đơn\/ngày/, /50 đơn\/ngày/]);
	await page.getByLabel("Giá áp dụng để tính hòa vốn").selectOption("observed");
	for (const item of await panels.all())
		await expect(item).toContainText("Hòa vốn (tính toán): 100 đơn/ngày");
});
