import { expect, test } from "@playwright/test";
import { selectSearchable } from "./searchable-select-helpers";

const baseUrl = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const gapCopy = "No usable data for 2093.";

const numericSummary = (
	period: string,
	status: "usable" | "no_usable_data",
) => ({
	indicator: "POP_AVG",
	label: "Average population",
	definition: "Average population of the province.",
	unit: "people",
	period,
	quality: null,
	matchedCount: 0,
	excludedMissingCount: status === "no_usable_data" ? 34 : 0,
	excludedOutOfRangeCount: status === "usable" ? 34 : 0,
	periodDataStatus: status,
});

const searchEnvelope = (
	period: string,
	status: "usable" | "no_usable_data",
) => ({
	data: [],
	meta: {
		query: "",
		level: null,
		indicator: "POP_AVG",
		period,
		quality: null,
		min: null,
		max: null,
		numericFilter: numericSummary(period, status),
		dataStatus: "database",
		dataset: null,
	},
});

const profile = (id: string, displayName: string) => ({
	id,
	code: id.slice(0, 2),
	name: displayName,
	displayName,
	normalizedName: displayName.toLowerCase(),
	level: "province",
	parentId: null,
	parentName: null,
	geographyVersion: "fixture",
	longitude: 105,
	latitude: 21,
	geometryStatus: "not_available",
	observations: [],
});

test("explicit no-data period stays selected without missing-place copy", async ({
	page,
	request,
}) => {
	const places = await request.get(
		`${baseUrl}/api/geographies?level=province&indicator=POP_AVG&min=0`,
	);
	expect(places.ok()).toBe(true);
	const ids: string[] = (await places.json()).data
		.slice(0, 2)
		.map((place: { id: string }) => place.id);
	expect(ids).toHaveLength(2);

	await page.route("**/api/geographies**", async (route) => {
		const url = new URL(route.request().url());
		if (url.pathname === "/api/geographies") {
			const period = url.searchParams.get("period");
			if (period === "2093") {
				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify(searchEnvelope("2093", "no_usable_data")),
				});
				return;
			}
			if (period === "2090") {
				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify(searchEnvelope("2090", "usable")),
				});
				return;
			}
		}
		if (url.pathname === "/api/geographies/compare") {
			if (url.searchParams.get("period") === "2093") {
				await route.fulfill({
					status: 200,
					contentType: "application/json",
					body: JSON.stringify({
						data: {
							profiles: [
								profile(ids[0], "Fixture One"),
								profile(ids[1], "Fixture Two"),
							],
							comparison: {
								compatible: false,
								reason:
									"Some indicators have different dataset snapshots, periods, scopes, units or definitions, or are missing. See each row for details.",
								reasonCode: "compare.incompatibleSummary",
								rows: [],
							},
						},
						meta: {
							dataStatus: "database",
							availablePeriods: ["2093"],
							selectedPeriod: "2093",
						},
					}),
				});
				return;
			}
			// Offer the explicit no-data period in the existing period control.
			const response = await route.fetch();
			const body = await response.json();
			body.meta = {
				...(body.meta ?? {}),
				availablePeriods: [...(body.meta?.availablePeriods ?? []), "2093"],
			};
			await route.fulfill({ response, json: body });
			return;
		}
		await route.continue();
	});

	await page.addInitScript((shortlist: string[]) => {
		localStorage.setItem("investor-shortlist", JSON.stringify(shortlist));
	}, ids);
	await page.goto(baseUrl);

	const search = page.locator(".geo-search");
	await search.getByText("Filters", { exact: true }).click();
	await search.getByLabel("Find a place").fill("ha");
	await selectSearchable(search, "Indicator", { value: "POP_AVG" });
	await search.getByLabel("Period").fill("2093");

	const status = search.locator(".search-status");
	await expect(status).toContainText(gapCopy);
	await expect(search.getByLabel("Period")).toHaveValue("2093");
	await expect(
		search.getByRole("combobox", { name: "Indicator", exact: true }),
	).toHaveAttribute("data-value", "POP_AVG");
	await expect(page.getByText("No matching places.")).toHaveCount(0);
	await expect(
		search.getByText("Search is temporarily unavailable."),
	).toHaveCount(0);
	await expect(search.getByText(/Try a province name/)).toHaveCount(0);

	await search.getByLabel("Period").fill("2090");
	await expect(status).toContainText("No matching places.");
	await expect(status).toContainText("Try a province name");
	await expect(search.getByText(gapCopy)).toHaveCount(0);

	const panel = page.getByRole("region", { name: "Place comparison" });
	await page.goto(`${baseUrl}/?compare=${ids.join(",")}`);
	await expect(panel.getByRole("table")).toBeVisible({ timeout: 15_000 });
	const periodSelect = panel.getByLabel("Reference period");
	await expect(periodSelect).toBeVisible();
	await expect(periodSelect).toContainText("2093");
	await periodSelect.selectOption("2093");
	await expect(periodSelect).toHaveValue("2093");
	await expect(panel.getByText(gapCopy)).toBeVisible();
	await expect(page.getByText("Comparison is unavailable.")).toHaveCount(0);
	await expect(
		panel.getByText("Some indicators have different dataset snapshots"),
	).toHaveCount(0);
	await expect(panel.getByRole("table")).toBeVisible();
});
