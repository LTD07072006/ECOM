import { expect, test } from "@playwright/test";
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
	await expect(destination).toHaveValue("DAD");
	const nextDestination = await destination.evaluate(
		(select) => (select as HTMLSelectElement).options[0]?.value ?? "",
	);
	expect(nextDestination).not.toBe("");
	expect(nextDestination).not.toBe("DAD");

	// Changing an owned key rewrites only that key.
	await destination.selectOption(nextDestination);
	await expect(destination).toHaveValue(nextDestination);
	const written = new URL(page.url());
	expect(written.searchParams.get("destination")).toBe(nextDestination);
	expect(written.searchParams.get("lang")).toBe("vi");
	expect(written.searchParams.get("campaign")).toBe("pilot");
	expect(written.searchParams.get("label")).toBe("Saved site");

	// The same link still restores the shared visit after a reload.
	await page.reload();
	await expect(page.locator("#site-visit-destination")).toHaveValue(
		nextDestination,
	);
	expect(new URL(page.url()).searchParams.get("campaign")).toBe("pilot");
	await expect(page.locator(".site-visit-stops li")).toHaveCount(2);
	await expect(page.locator(".site-visit-candidate-list")).toContainText(
		"Saved comparison",
	);
});

// Mocked saved-project READ: only the project endpoint is stubbed, so the stored-visit
// rendering and the no-public-URL-rewrite guard can be characterised. The write path is
// whatever the app does; nothing here claims a save/write/read round trip works.
const projectId = "6a8e1c3c-1111-4a2b-8c3d-0000000000f1";
const storedVisit = {
	candidate: { label: "Saved site", longitude: 105.8, latitude: 21 },
	destination: "DAD",
	compareCandidates: [
		{ label: "Saved comparison", longitude: 106, latitude: 22 },
	],
	itineraryStops: [
		{ label: "HAN", longitude: 105.806999, latitude: 21.221201 },
		{ label: "HPH", longitude: 106.724315, latitude: 20.817428 },
	],
};

test("mocked saved-project READ renders the stored visit without rewriting the URL", async ({
	page,
}) => {
	await page.route("**/api/projects/**", async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		if (
			request.method() !== "GET" ||
			url.pathname !== `/api/projects/${projectId}`
		)
			return route.continue();
		await route.fulfill({
			json: {
				project: {
					id: projectId,
					name: "Stored visit project",
					sector: "logistics",
					role: "owner",
					revision: 4,
					updatedAt: "2026-01-02T03:04:05.000Z",
					criteria: "",
					shortlist: [],
					candidates: [],
					inventoryIds: [],
					snapshot: null,
					visitDate: null,
					visitRoute: storedVisit,
					access: [],
				},
			},
		});
	});

	const projectUrl = `${baseUrl}/site-visit?projectId=${projectId}&lang=vi`;
	await page.goto(projectUrl);
	await expect(page.locator(".site-visit-status strong")).toHaveText(
		"Saved site",
	);
	await expect(page.locator("#site-visit-destination")).toHaveValue("DAD");
	await expect(page.locator(".site-visit-candidate-list")).toContainText(
		"Saved comparison",
	);
	const stops = page.locator(".site-visit-stops li");
	await expect(stops).toHaveCount(2);
	await expect(stops.nth(0).locator("span").first()).toHaveText("HAN");
	await expect(stops.nth(1).locator("span").first()).toHaveText("HPH");
	await expect(page.locator(".site-visit-route-result")).toHaveCount(0);

	// The project page owns its URL: no public share keys are written.
	const loaded = page.url();
	expect(loaded).toBe(projectUrl);
	const keys = [...new URL(loaded).searchParams.keys()].sort();
	expect(keys).toEqual(["lang", "projectId"]);

	await page.reload();
	await expect(page.locator(".site-visit-status strong")).toHaveText(
		"Saved site",
	);
	await expect(page.locator(".site-visit-stops li")).toHaveCount(2);
	expect(page.url()).toBe(loaded);

	await page
		.locator(".site-visit-stops li")
		.nth(0)
		.getByRole("button")
		.nth(1)
		.click();
	await expect(
		page.locator(".site-visit-stops li").nth(0).locator("span").first(),
	).toHaveText("HPH");
	await page
		.getByRole("button", { name: /Share itinerary|Chia sẻ lộ trình/i })
		.click();
	// Reordering and sharing leave the location query byte-identical.
	expect(page.url()).toBe(loaded);
	expect([...new URL(page.url()).searchParams.keys()].sort()).toEqual(keys);
});
