import { mkdir, readFile } from "node:fs/promises";
import { expect, type Locator, test } from "@playwright/test";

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
		await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
	};
	await page.goto(`${url}/hue/compare`, { waitUntil: "domcontentloaded" });
	await page.getByRole("button", { name: "Nạp A/B mẫu", exact: true }).click();
	await id("top-open").click();
	await expect(panel).toContainText("500 m");
	await id("top-ward").selectOption("");
	await id("top-run").click();
	await id("top-cancel").click();
	await expect(id("top-results")).toHaveCount(0);
	await page.getByText("Báo cáo", { exact: true }).first().click();
	await download(id("pdf-report-mount"), "manual");
	const rows = panel.locator(".top-row strong");
	let names: string[] = [];
	for (let n = 0; n < 2; n++) {
		const start = Date.now();
		await id("top-run").click();
		await expect(rows).toHaveCount(5, { timeout: 60000 });
		const current = await rows.allTextContents();
		console.log(
			"City cafe 500m",
			n + 1,
			Date.now() - start,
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
