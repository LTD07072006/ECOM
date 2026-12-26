import { expect, type Page, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

/** A press before hydration is dropped, so press until the rail answers. */
async function openRail(page: Page) {
	const rail = page.locator(".hue-rail-fold");
	await expect(async () => {
		await rail.click();
		await expect(rail).toHaveAttribute("aria-expanded", "true", {
			timeout: 1000,
		});
	}).toPass({ timeout: 30000 });
}

/**
 * The dropdown contract every long public select must satisfy, exercised on the
 * Huế road filters: the surviving consumer of the shared SearchableSelect.
 */
async function openRoadFilters(page: Page) {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "en", url: base }]);
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto(`${base}/hue`, { waitUntil: "domcontentloaded" });
	await openRail(page);
	const fold = page.locator("details.hue-fold").filter({
		has: page.getByRole("heading", { name: "Roads and alleys" }),
	});
	await fold.locator("summary").click();
	await expect(
		page.getByRole("combobox", { name: "Road class", exact: true }),
	).toBeEnabled({ timeout: 30000 });
}

async function expectSearchable(
	page: Page,
	name: string,
	{ minimumOptions = 2 }: { minimumOptions?: number } = {},
) {
	const control = page.getByRole("combobox", { name, exact: true });
	await expect(control).toHaveCount(1);
	await control.click();
	const listbox = page.getByRole("listbox", { name, exact: true });
	await expect(listbox).toBeVisible();
	// Options follow the layer payload, so the count is polled, not sampled.
	await expect
		.poll(() => listbox.getByRole("option").count(), { timeout: 30000 })
		.toBeGreaterThanOrEqual(minimumOptions);
	return { control, listbox };
}

const roadParam = (page: Page, key: string) =>
	new URL(page.url()).searchParams.get(key);

/** Commits one road class so the field has a value to restore or clear. */
async function commitClass(page: Page) {
	const control = page.getByRole("combobox", {
		name: "Road class",
		exact: true,
	});
	await control.click();
	await expect(page.getByRole("listbox", { name: "Road class" })).toBeVisible();
	await control.fill("resident");
	const option = page
		.getByRole("listbox", { name: "Road class" })
		.getByRole("option")
		.first();
	const value = await option.getAttribute("data-value");
	expect(value).toBeTruthy();
	await option.click();
	await expect(control).toHaveAttribute("data-value", value as string);
	await expect.poll(() => roadParam(page, "road")).toBe(value);
	return control;
}

test("the road class select filters by typed text and keeps option values", async ({
	page,
}) => {
	await openRoadFilters(page);
	const { control, listbox } = await expectSearchable(page, "Road class");
	const total = await listbox.getByRole("option").count();

	await control.fill("resident");
	const filtered = listbox.getByRole("option");
	expect(await filtered.count()).toBeGreaterThan(0);
	expect(await filtered.count()).toBeLessThanOrEqual(total);
	for (const label of await filtered.allInnerTexts())
		expect(label.toLowerCase()).toContain("resident");

	// Choosing commits the option value, not its label.
	const chosen = await filtered.first().getAttribute("data-value");
	expect(chosen).toBeTruthy();
	await control.press("Enter");
	await expect(page.getByRole("listbox")).toHaveCount(0);
	await expect(
		page.getByRole("combobox", { name: "Road class", exact: true }),
	).toHaveAttribute("data-value", chosen as string);
	// The URL keeps the same committed value the control holds.
	await expect.poll(() => roadParam(page, "road")).toBe(chosen);
});

test("Escape closes the list and restores the committed label", async ({
	page,
}) => {
	await openRoadFilters(page);
	const control = await commitClass(page);
	const committed = await control.getAttribute("data-value");
	const committedLabel = await control.inputValue();
	expect(committedLabel.length).toBeGreaterThan(0);

	await control.click();
	await control.fill("residential");
	await page.keyboard.press("Escape");

	await expect(page.getByRole("listbox")).toHaveCount(0);
	await expect(control).toHaveAttribute("data-value", committed as string);
	await expect(control).toHaveValue(committedLabel);
	await expect(control).toBeFocused();
});

test("an unmatched query says so and the clear button returns to no selection", async ({
	page,
}) => {
	await openRoadFilters(page);
	const control = await commitClass(page);
	await control.click();
	await control.fill("zzzz");
	await expect(page.getByRole("listbox").getByRole("status")).toContainText(
		"No matching options.",
	);

	await page.keyboard.press("Escape");
	await page
		.locator(".searchable-select", {
			has: page.getByRole("combobox", { name: "Road class", exact: true }),
		})
		.getByRole("button", { name: "Clear selection" })
		.click();
	await expect(control).toHaveAttribute("data-value", "");
	await expect.poll(() => roadParam(page, "road")).toBeFalsy();
});

test("search ignores Vietnamese diacritics in long place lists", async ({
	page,
}) => {
	await openRoadFilters(page);
	const { control, listbox } = await expectSearchable(page, "Ward", {
		minimumOptions: 20,
	});
	const ids = await listbox
		.getByRole("option")
		.evaluateAll((options) => options.map((option) => option.id));
	expect(ids).not.toContain("");
	expect(new Set(ids).size).toBe(ids.length);
	await control.press("ArrowDown");
	const active = await control.getAttribute("aria-activedescendant");
	expect(ids).toContain(active);
	await control.fill("thuan hoa");
	const match = listbox.getByRole("option").first();
	await expect(match).toContainText(/Thuận Hóa/);
	const value = await match.getAttribute("data-value");
	expect(value).toBeTruthy();
	await match.click();
	await expect(control).toHaveAttribute("data-value", value as string);
	await expect.poll(() => roadParam(page, "roadward")).toBe(value);
});

test("short lists keep the native select", async ({ page }) => {
	await openRoadFilters(page);
	await expect(page.locator(".hue-rail-body select#hue-mode")).toHaveCount(1);
	await expect(page.locator(".hue-rail-body select#hue-industry")).toHaveCount(
		1,
	);
});

test("the committed filter survives a reload through the URL", async ({
	page,
}) => {
	await openRoadFilters(page);
	const { control } = await expectSearchable(page, "Ward", {
		minimumOptions: 20,
	});
	await control.fill("huong");
	await control.press("ArrowDown");
	await control.press("Enter");
	await expect(control).not.toHaveAttribute("data-value", "");
	const chosen = await control.getAttribute("data-value");
	await page.reload({ waitUntil: "domcontentloaded" });
	await openRail(page);
	const fold = page.locator("details.hue-fold").filter({
		has: page.getByRole("heading", { name: "Roads and alleys" }),
	});
	await fold.locator("summary").click();
	await expect(
		page.getByRole("combobox", { name: "Ward", exact: true }),
	).toHaveAttribute("data-value", chosen as string, { timeout: 30000 });
});
