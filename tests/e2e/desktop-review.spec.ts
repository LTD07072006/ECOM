import { expect, test } from "@playwright/test";
import { SEED_CUSTOMER_RECORDS } from "../../src/features/customer-research/data";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3147";
test.use({ viewport: { width: 1366, height: 768 } });
test.beforeEach(async ({ context, page }) => {
	await context.addCookies([{ name: "ecom_locale", value: "en", url: base }]);
	await page.route("**/api/ai/chat", (r) => r.abort());
	await page.route("**/api/site-visit/wemap/style.json", (r) =>
		r.fulfill({
			json: {
				version: 8,
				sources: {},
				layers: [{ id: "water", type: "background" }],
			},
		}),
	);
});

test("research: empty and partial receipts and stale GET keep only unconfirmed IDs pending", async ({
	page,
}) => {
	const records = [1, 2].map((i) => ({
		...SEED_CUSTOMER_RECORDS[0],
		origin: "user",
		id: `user-lag-${i}`,
	}));
	await page.addInitScript(
		(rows) =>
			localStorage.setItem(
				"ecom-customer-research-user-v1",
				JSON.stringify(rows),
			),
		records,
	);
	const sent: string[][] = [];
	await page.route("**/api/customer-research/surveys**", async (r) => {
		if (r.request().method() === "GET")
			return r.fulfill({ json: { data: { mode: "database", records: [] } } });
		const batch = r.request().postDataJSON().records;
		sent.push(batch.map((row: { id: string }) => row.id));
		const results = sent.length === 1 ? [] : [{ code: `CR-${batch[0].id}` }];
		return r.fulfill({
			status: 201,
			json: { data: { syncedCount: batch.length, results } },
		});
	});
	await page.goto(`${base}/customer-research`, {
		waitUntil: "domcontentloaded",
	});
	const pending = page.getByTestId("research-pending-count");
	const button = page.getByTestId("research-sync-user");
	await expect(pending).toContainText("2 pending");
	await button.click();
	await expect(page.getByText(/Sync is unconfirmed/)).toBeVisible();
	await expect(pending).toContainText("2 pending");
	await button.click();
	await expect(page.getByText(/1 remain unconfirmed/)).toBeVisible();
	await expect(pending).toContainText("1 pending");
	await button.click();
	await expect(page.getByText(/Records synced — 1/)).toBeVisible();
	await expect(pending).toContainText("0 pending");
	await expect(button).toBeDisabled();
	expect(sent).toEqual([
		records.map((r) => r.id),
		records.map((r) => r.id),
		[records[1].id],
	]);
});

test("decision: demo replaces stale sector, shortcuts track their step and A4 restores details", async ({
	page,
}, info) => {
	await page.goto(`${base}/decision?sector=manufacturing&keep=1`, {
		waitUntil: "domcontentloaded",
	});
	const sector = page.getByRole("combobox", { name: "Sector", exact: true });
	await expect(sector).toHaveValue("manufacturing");
	await page.getByRole("button", { name: "Load demo scenario" }).click();
	await expect(page).toHaveURL(/sector=retail/);
	await expect(page).toHaveURL(/keep=1/);
	const current = page.locator(".decision-steps [aria-current=step]");
	await page.getByRole("button", { name: "Jump to Comparison" }).click();
	await expect(current).toHaveAttribute("href", "#compare-title");
	await page.getByRole("button", { name: "Show What-If Ranking" }).click();
	await expect(current).toHaveAttribute("href", "#evidence-title");
	await page
		.getByRole("button", { name: "Ask assistant about STP", exact: true })
		.click();
	await expect(page.locator(".chat-composer textarea")).toHaveValue(
		/^Analyze segmentation, targeting and positioning/,
	);
	await page.keyboard.press("Escape");
	await page.reload({ waitUntil: "domcontentloaded" });
	await expect(sector).toHaveValue("retail");
	const print = page.getByRole("button", { name: /Print .+ Executive Brief/ });
	await expect(print).toBeVisible();
	const details = page.locator(".decision-flow details");
	await expect(details.first()).toBeAttached();
	await details.first().evaluate((el) => {
		(el as HTMLDetailsElement).open = false;
	});
	const states = () =>
		details.evaluateAll((nodes) => nodes.map((n) => n.hasAttribute("open")));
	const original = await states();
	expect(original).toContain(false);
	await page.evaluate(() => {
		window.print = () => {
			document.body.dataset.printClosed = String(
				document.querySelectorAll(".decision-flow details:not([open])").length,
			);
			window.dispatchEvent(new Event("afterprint"));
		};
	});
	await print.click();
	await expect(page.locator("body")).toHaveAttribute("data-print-closed", "0");
	expect(await states()).toEqual(original);
	await details.first().evaluate((el) => {
		(el as HTMLDetailsElement).open = true;
	});
	const expanded = await states();
	expect(expanded).toContain(true);
	await print.click();
	expect(await states()).toEqual(expanded);
	await page.pdf({ path: info.outputPath("decision.pdf"), format: "A4" });
	expect(await states()).toEqual(expanded);
	await page.locator(".decision-steps a").last().click();
	await sector.selectOption("manufacturing");
	await expect(current).toHaveAttribute("href", "#sector-title");
});

test("chat: timeout drops just the failed turn and keeps the new draft", async ({
	page,
}) => {
	await page.addInitScript(() => {
		const timeout = AbortSignal.timeout.bind(AbortSignal);
		AbortSignal.timeout = (ms) => timeout(ms === 60000 ? 500 : ms);
	});
	let calls = 0;
	await page.route("**/api/ai/chat", async (r) => {
		if (r.request().method() === "GET")
			return r.fulfill({ json: { access: "glm" } });
		calls++;
		if (calls === 2) return;
		await r.fulfill({
			json: {
				data: {
					answer: "First answer",
					context: { geographyLabels: [] },
					warnings: [],
					dataGaps: [],
					citations: [],
					suggestedFollowUps: [],
				},
			},
		});
	});
	await page.goto(`${base}/credits`, { waitUntil: "domcontentloaded" });
	await page.locator(".chat-launcher").click();
	const input = page.locator(".chat-composer textarea");
	await input.fill("First question");
	await input.press("Enter");
	await expect(page.locator(".chat-bubble--assistant")).toContainText(
		"First answer",
	);
	await input.fill("Second question");
	await input.press("Enter");
	await input.fill("New draft");
	await expect(page.locator(".chat-drawer [role=alert]")).toBeVisible();
	await expect(input).toHaveValue("New draft");
	await expect(page.locator(".chat-bubble--user")).toHaveText([
		"First question",
	]);
	await expect(page.locator(".chat-composer button")).toBeEnabled();
	expect(calls).toBe(2);
});

test("profile: arrows, Home and End move focus and select the matching panel", async ({
	page,
}) => {
	const result = await page.request.get(
		`${base}/api/geographies?q=ha%20noi&level=province`,
	);
	const { data } = await result.json();
	await page.route(`**/api/geographies/${data[0].id}`, async (route) => {
		const response = await route.fetch();
		const body = await response.json();
		const observations = body.data.observations;
		for (const [index, url] of [
			"javascript:void(0)",
			"https://sample.test/report",
			"http://sample.test/report",
		].entries()) {
			observations[index].source = {
				...observations[index].source,
				url,
				citation: `Probe source ${index}`,
			};
		}
		await route.fulfill({ response, json: body });
	});
	await page.goto(`${base}/?province=${data[0].id}`, {
		waitUntil: "domcontentloaded",
	});
	const tabs = page.locator(".profile-view-tabs [role=tab]");
	await tabs.first().waitFor();
	await expect(
		page.getByText("Probe source 0", { exact: true }),
	).toBeAttached();
	await expect(
		page.locator("a").filter({ hasText: "Probe source 0" }),
	).toHaveCount(0);
	for (const [index, scheme] of ["https", "http"].entries()) {
		await expect(
			page.getByText(`Probe source ${index + 1}`, { exact: true }),
		).toHaveAttribute("href", `${scheme}://sample.test/report`);
	}
	await tabs.first().focus();
	for (const [key, index] of [
		["ArrowLeft", 2],
		["ArrowRight", 0],
		["End", 2],
		["Home", 0],
		["ArrowRight", 1],
	] as const) {
		await page.keyboard.press(key);
		await expect(tabs.nth(index)).toBeFocused();
		await expect(tabs.nth(index)).toHaveAttribute("aria-selected", "true");
		await expect(page.locator(".profile-view-tabs [tabindex='0']")).toHaveCount(
			1,
		);
	}
});

test("site: removing a candidate aborts the old comparison before recalculation", async ({
	page,
}) => {
	await page.addInitScript(() => {
		const original = window.fetch;
		document.addEventListener("DOMContentLoaded", () => {
			document.body.dataset.aborted = "0";
		});
		const browser: Window = window;
		browser.fetch = (input, init) => {
			if (
				typeof input === "string" &&
				input.startsWith("/api/site-visit/route?")
			) {
				init?.signal?.addEventListener("abort", () => {
					document.body.dataset.aborted = "1";
				});
			}
			return original(input, init);
		};
	});
	let stalled = true;
	await page.route("**/api/site-visit/route?**", (r) =>
		stalled
			? undefined
			: r.fulfill({
					json: {
						data: {
							mode: "live",
							distanceMeters: 12500,
							durationSeconds: 600,
							provider: "test",
						},
					},
				}),
	);
	await page.goto(`${base}/site-visit?compare=A|105|21,B|106|20`, {
		waitUntil: "domcontentloaded",
	});
	await expect(page.locator(".site-visit-map")).toHaveAttribute(
		"data-map-status",
		"ready",
	);
	const button = page.getByRole("button", {
		name: "Calculate comparison routes",
	});
	const started = page.waitForRequest("**/api/site-visit/route?**");
	await button.click();
	await started;
	await page.getByRole("button", { name: "Remove A", exact: true }).click();
	await expect(page.locator("body")).toHaveAttribute("data-aborted", "1");
	stalled = false;
	await button.click();
	await expect(page.locator(".site-visit-compare-table")).toContainText(
		"B: 12.5 km",
	);
	await expect(page.locator(".site-visit-compare-table")).not.toContainText(
		"A:",
	);
});
