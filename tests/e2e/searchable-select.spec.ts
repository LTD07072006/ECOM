import { expect, type Page, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

async function openWorkspace(page: Page, locale: "en" | "vi") {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: locale, url: base }]);
	await page.goto(base, { waitUntil: "domcontentloaded" });
	await page.locator(".layer-legend").first().waitFor();
}

/** The dropdown contract every long public select must satisfy. */
async function expectSearchable(
	page: Page,
	name: string | RegExp,
	{ minimumOptions = 12 }: { minimumOptions?: number } = {},
) {
	const control = page.getByRole("combobox", { name });
	await expect(control).toHaveCount(1);
	await control.click();
	const listbox = page.getByRole("listbox", { name });
	await expect(listbox).toBeVisible();
	expect(await listbox.getByRole("option").count()).toBeGreaterThanOrEqual(
		minimumOptions,
	);
	return { control, listbox };
}

test("the indicator select filters by typed text and keeps option values", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await openWorkspace(page, "en");

	const { control, listbox } = await expectSearchable(
		page,
		"Colour provinces by",
	);
	const total = await listbox.getByRole("option").count();

	await control.fill("2025");
	const filtered = listbox.getByRole("option");
	expect(await filtered.count()).toBeGreaterThan(0);
	expect(await filtered.count()).toBeLessThanOrEqual(total);
	for (const label of await filtered.allInnerTexts()) {
		expect(label).toContain("2025");
	}

	// Choosing commits the option value, not its label.
	const chosen = await filtered.first().getAttribute("data-value");
	expect(chosen).toBeTruthy();
	await control.press("Enter");
	await expect(page.getByRole("listbox")).toHaveCount(0);
	// Colour by, both comparison sources and the search indicator.
	expect(
		await page.locator(".searchable-select").count(),
	).toBeGreaterThanOrEqual(4);
	await expect(
		page.getByRole("combobox", { name: "Colour provinces by" }),
	).toHaveAttribute("data-value", chosen as string);
	// The URL keeps the same committed value the control holds.
	await expect
		.poll(() => new URL(page.url()).searchParams.get("layer"))
		.toBe(chosen);
});

test("Escape closes the list and restores the committed label", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await openWorkspace(page, "en");

	const control = page.getByRole("combobox", { name: "Colour provinces by" });
	const committed = await control.getAttribute("data-value");
	const committedLabel = await control.inputValue();
	expect(committedLabel.length).toBeGreaterThan(0);

	await control.click();
	await control.fill("boundaries");
	await page.keyboard.press("Escape");

	await expect(page.getByRole("listbox")).toHaveCount(0);
	await expect(control).toHaveAttribute("data-value", committed as string);
	await expect(control).toHaveValue(committedLabel);
	await expect(control).toBeFocused();
});

test("an unmatched query says so and the clear button returns to no selection", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await openWorkspace(page, "en");

	const control = page.getByRole("combobox", { name: "Colour provinces by" });
	await control.click();
	await control.fill("zzzz");
	await expect(page.getByRole("listbox").getByRole("status")).toContainText(
		"No matching options.",
	);

	await page.keyboard.press("Escape");
	await page
		.locator(".searchable-select", {
			has: page.getByRole("combobox", { name: "Colour provinces by" }),
		})
		.getByRole("button", { name: "Clear selection" })
		.click();
	await expect(control).toHaveAttribute("data-value", "boundaries");
	await expect(page).toHaveURL(/layer=boundaries/);
});

test("search ignores Vietnamese diacritics in long place lists", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "vi", url: base }]);
	await page.goto(`${base}/site-visit`, { waitUntil: "domcontentloaded" });
	await page.locator("#site-visit-destination").waitFor();

	const { control, listbox } = await expectSearchable(
		page,
		/Điểm đến|destination/i,
		{
			minimumOptions: 20,
		},
	);
	const ids = await listbox
		.getByRole("option")
		.evaluateAll((options) => options.map((option) => option.id));
	expect(ids).not.toContain("");
	expect(new Set(ids).size).toBe(ids.length);
	await control.press("ArrowDown");
	const active = await control.getAttribute("aria-activedescendant");
	expect(ids).toContain(active);
	await control.fill("hai phong");
	const match = listbox.getByRole("option").first();
	await expect(match).toContainText(/Hải Phòng/);
	const value = await match.getAttribute("data-value");
	expect(value).toBeTruthy();
	await match.click();
	await expect(control).toHaveAttribute("data-value", value as string);
});

test("short lists keep the native select", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await openWorkspace(page, "en");
	await expect(
		page.locator("label", { hasText: "Catchment rings" }).locator("select"),
	).toHaveCount(1);
	await expect(
		page.locator("label", { hasText: "Level" }).locator("select"),
	).toHaveCount(1);
});

test("the committed filter survives a reload through the URL", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await openWorkspace(page, "en");
	const control = page.getByRole("combobox", { name: "Colour provinces by" });
	await control.click();
	await control.fill("population");
	await control.press("ArrowDown");
	await control.press("Enter");
	const chosen = await control.getAttribute("data-value");
	expect(chosen).toBeTruthy();
	await page.reload({ waitUntil: "domcontentloaded" });
	await expect(
		page.getByRole("combobox", { name: "Colour provinces by" }),
	).toHaveAttribute("data-value", chosen as string, { timeout: 20_000 });
});
