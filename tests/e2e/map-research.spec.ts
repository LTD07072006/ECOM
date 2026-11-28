import { expect, test } from "@playwright/test";

const baseUrl = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

test("combines province filters, inspects an actual retail trend and locates pilot sites before comparing saved provinces", async ({
	page,
	context,
}) => {
	await context.addCookies([
		{ name: "ecom_locale", value: "en", url: baseUrl },
	]);
	await page.goto(baseUrl);
	const layer = page.getByLabel("Colour provinces by");
	await expect(
		layer.getByRole("option", {
			name: /Retail sales and consumer services.*PL.V08.01-2025/,
		}),
	).toHaveCount(1);
	await layer.selectOption({
		label:
			"Retail sales and consumer services · 2025 (preliminary) · PL.V08.01-2025",
	});
	const primary = page.getByRole("group", {
		name: "Filter provinces by value",
	});
	await primary.getByLabel("At least").fill("100000");
	await page.getByRole("button", { name: "Add a filter criterion" }).click();
	const extra = page.getByRole("group", { name: "Criterion 2" });
	const population = await extra
		.getByLabel("Indicator and period")
		.getByRole("option", { name: /Average population/ })
		.first()
		.getAttribute("value");
	expect(population).toBeTruthy();
	await extra
		.getByLabel("Indicator and period")
		.selectOption(population as string);
	await extra.getByLabel("Minimum for criterion 2").fill("1000000");
	const filtered = page.getByRole("region", {
		name: "Provinces matching active filters",
	});
	await expect(filtered.getByRole("button", { name: /^Hà Nội/ })).toBeVisible();
	await expect(
		filtered.getByRole("button", { name: /^Hải Phòng/ }),
	).toBeVisible();
	await expect(filtered.getByRole("button", { name: /^Cao Bằng/ })).toHaveCount(
		0,
	);
	await expect(page).toHaveURL(/filters=/);
	await page.reload();
	await expect(extra.getByLabel("Minimum for criterion 2")).toHaveValue(
		"1000000",
	);
	await filtered.getByRole("button", { name: /^Hà Nội/ }).click();
	await expect(page.getByTestId("geo-profile")).toContainText("Hà Nội");
	await page.getByText("Historical trend", { exact: true }).click();
	const trend = page.getByRole("table", {
		name: "Comparable annual observations",
	});
	await expect(trend).toContainText("710,388.98");
	await expect(trend).toContainText("780,610.23");
	await expect(trend).toContainText("PL.V08.01-2024");
	await expect(trend).toContainText("PL.V08.01-2025");
	await page
		.getByRole("checkbox", { name: "Show pilot retail locations" })
		.check();
	await page
		.getByRole("button", { name: "Locate LOTTE Mall West Lake Hanoi on map" })
		.click();
	await expect(page.locator(".maplibregl-popup-content")).toContainText(
		"LOTTE Mall West Lake Hanoi",
	);
	await page
		.getByRole("button", { name: "Save to shortlist", exact: true })
		.click();
	await filtered.getByRole("button", { name: /^Hải Phòng/ }).click();
	await expect(
		page.getByRole("region", { name: "Retail location pilot" }),
	).toContainText("AEON MALL Hải Phòng Lê Chân");
	await page
		.getByRole("button", { name: "Save to shortlist", exact: true })
		.click();
	await page
		.getByRole("region", { name: "Saved places" })
		.getByRole("button", { name: "Compare 2", exact: true })
		.click();
	const comparison = page.getByRole("region", { name: "Place comparison" });
	await expect(comparison).toContainText("Hà Nội");
	await expect(comparison).toContainText("Hải Phòng");
});
