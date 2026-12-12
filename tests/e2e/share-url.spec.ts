import { expect, test } from "@playwright/test";
import {
	searchableOptions,
	selectSearchable,
} from "./searchable-select-helpers";
import { parseScenarioParams } from "../../src/features/decision/scenario-url";

const baseUrl = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

test("copy scenario keeps unrelated keys and the current scenario", async ({
	page,
	context,
}) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	const scenario = {
		geos: ["24", "31"],
		sector: "logistics",
		region: "II",
		rent: 1_500_000,
		elec: 2300,
		area: 500,
		rentShock: -10,
		elecShock: 15,
	};
	const query = new URLSearchParams({
		geos: scenario.geos.join(","),
		sector: scenario.sector,
		region: scenario.region,
		rent: String(scenario.rent),
		elec: String(scenario.elec),
		area: String(scenario.area),
		rentShock: String(scenario.rentShock),
		elecShock: String(scenario.elecShock),
		campaign: "pilot",
		lang: "vi",
	});
	await page.goto(`${baseUrl}/decision?${query}`);

	const simulator = page.locator("section.cost-simulator");
	await expect(simulator).toBeVisible();
	// Current control state, not the incoming link, is what gets copied.
	await simulator.getByLabel(/Leased area|Diện tích thuê/i).fill("800");

	const before = page.url();
	await simulator
		.getByRole("button", {
			name: /Copy scenario link|Sao chép liên kết kịch bản/i,
		})
		.click();
	await expect(
		simulator.getByText(/Link copied\.|Đã sao chép liên kết\./),
	).toBeVisible();

	const copied = new URL(
		await page.evaluate(() => navigator.clipboard.readText()),
	);
	expect(copied.searchParams.get("campaign")).toBe("pilot");
	expect(copied.searchParams.get("lang")).toBe("vi");
	const parsed = parseScenarioParams(copied.searchParams);
	expect(parsed).toMatchObject({
		sector: scenario.sector,
		region: scenario.region,
		rent: scenario.rent,
		elec: scenario.elec,
		area: 800,
		rentShock: scenario.rentShock,
		elecShock: scenario.elecShock,
	});
	expect([...(parsed.geos ?? [])].sort()).toEqual(["24", "31"]);
	expect(page.url()).toBe(before);
});

test("site-visit writer keeps unrelated keys and existing links", async ({
	page,
}) => {
	const stops = JSON.stringify([
		["HAN", 105.806999, 21.221201],
		["HPH", 106.724315, 20.817428],
	]);
	const compare = JSON.stringify([["Saved comparison", 106, 22]]);
	const link = `${baseUrl}/site-visit?label=Saved%20site&lng=105.8&lat=21&destination=DAD&compare=${encodeURIComponent(compare)}&stops=${encodeURIComponent(stops)}&lang=vi&campaign=pilot`;
	await page.goto(link);
	const destination = page.locator("#site-visit-destination");
	await expect(destination).toHaveAttribute("data-value", "DAD");
	const nextDestination =
		(await searchableOptions(page, /Điểm đến|Route destination/))[0]?.value ??
		"";
	expect(nextDestination).not.toBe("");
	expect(nextDestination).not.toBe("DAD");

	// Changing an owned key rewrites only that key.
	await selectSearchable(page, /Điểm đến|Route destination/, {
		value: nextDestination,
	});
	await expect(destination).toHaveAttribute("data-value", nextDestination);
	const written = new URL(page.url());
	expect(written.searchParams.get("destination")).toBe(nextDestination);
	expect(written.searchParams.get("lang")).toBe("vi");
	expect(written.searchParams.get("campaign")).toBe("pilot");
	expect(written.searchParams.get("label")).toBe("Saved site");

	// The same link still restores the shared visit after a reload.
	await page.reload();
	await expect(page.locator("#site-visit-destination")).toHaveAttribute(
		"data-value",
		nextDestination,
	);
	expect(new URL(page.url()).searchParams.get("campaign")).toBe("pilot");
	await expect(page.locator(".site-visit-stops li")).toHaveCount(2);
	await expect(page.locator(".site-visit-candidate-list")).toContainText(
		"Saved comparison",
	);
});
