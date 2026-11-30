import { expect, type Page, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

test("CSV previews valid positions and row errors, then appends only unique candidates", async ({
	page,
}) => {
	await createProject(page, "CSV candidate screening");
	const section = page.getByRole("region", {
		name: "Project candidates",
		exact: true,
	});
	await section.getByRole("button", { name: "Import candidate CSV" }).click();
	const file = {
		name: "candidates.csv",
		mimeType: "text/csv",
		buffer: Buffer.from(
			[
				"name,address,latitude,longitude",
				"Gateway Warehouse,Hai Phong,20.855,106.661",
				"gateway warehouse,Hai Phong,20.855,106.661",
				"Broken coordinate,,92,106.331",
				"Retail unit,,21.02,105.83",
				"Address only,Hanoi,,",
			].join("\r\n"),
		),
	};
	await section.getByLabel("Candidate CSV file").setInputFiles(file);
	await expect(
		section.getByRole("region", { name: "Candidate preview map" }),
	).toBeVisible();
	await expect(
		section.getByRole("button", { name: "2 · Gateway Warehouse", exact: true }),
	).toBeVisible();
	const rows = section.getByRole("table").getByRole("row");
	await expect(rows.filter({ hasText: "Broken coordinate" })).toContainText(
		"Provide both valid coordinates",
	);
	await expect(rows.filter({ hasText: /gateway warehouse/ })).toContainText(
		"Duplicate",
	);
	await expect(rows.filter({ hasText: "Address only" })).toContainText(
		"Address needs lookup",
	);
	await section
		.getByRole("button", { name: "Import valid candidates" })
		.click();
	await expect(
		section.getByText("Added 2 candidates. Skipped 3 rows."),
	).toBeVisible();
	await page.reload();
	await section.getByText("Saved candidates (2)").click();
	await expect(section.getByRole("listitem")).toHaveCount(2);
	await expect(section.getByRole("listitem").first()).toContainText(
		"Gateway Warehouse",
	);
	await section.getByRole("button", { name: "Import candidate CSV" }).click();
	await section.getByLabel("Candidate CSV file").setInputFiles(file);
	await expect(
		section.getByRole("button", { name: "Import valid candidates" }),
	).toBeDisabled();
	await page.setViewportSize({ width: 390, height: 844 });
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth),
	).toBeLessThanOrEqual(390);
});

test("address-only candidates require a location choice before import when WeMap is available", async ({
	page,
}) => {
	await createProject(page, "Address candidate screening");
	const section = page.getByRole("region", {
		name: "Project candidates",
		exact: true,
	});
	await section.getByRole("button", { name: "Import candidate CSV" }).click();
	await section.getByLabel("Candidate CSV file").setInputFiles({
		name: "addresses.csv",
		mimeType: "text/csv",
		buffer: Buffer.from(
			"name,address\nWarehouse by address,Example Investment Street\n",
		),
	});
	await expect(section.getByText("Address needs lookup")).toBeVisible();
	await expect(
		section.getByRole("button", { name: "Import valid candidates" }),
	).toBeDisabled();
	const search = section.getByRole("button", {
		name: "Find address coordinates",
	});
	if (!(await search.isVisible())) {
		await expect(
			section.getByText(/needs a configured WeMap browser key/),
		).toBeVisible();
		return;
	}
	await page.route(
		(url) => url.hostname === "apis.wemap.asia",
		(route) =>
			route.fulfill({
				json: {
					features: [
						{
							properties: {
								id: "north",
								label: "Example Investment Street, Hà Nội",
							},
							geometry: { coordinates: [105.83, 21.02] },
						},
						{
							properties: {
								id: "port",
								label: "Example Investment Street, Hải Phòng",
							},
							geometry: { coordinates: [106.67, 20.85] },
						},
					],
				},
				headers: { "Access-Control-Allow-Origin": "*" },
			}),
	);
	await search.click();
	await expect(section.getByText("Choose the matching address")).toBeVisible();
	await expect(
		section.getByRole("button", { name: "Import valid candidates" }),
	).toBeDisabled();
	await section.getByLabel("Choose a location").selectOption("1");
	await expect(section.getByRole("table")).toContainText(
		"20.850000, 106.670000",
	);
	await section
		.getByRole("button", { name: "Import valid candidates" })
		.click();
	await expect(
		section.getByText("Added 1 candidates. Skipped 0 rows."),
	).toBeVisible();
});

async function createProject(page: Page, name: string) {
	await page.goto(`${base}/projects`);
	await expect(page.getByText("Loading projects…")).toHaveCount(0);
	await page.getByLabel("Project name").fill(name);
	await page.getByLabel("Selection criteria").fill("Port within 30 minutes");
	const created = page.waitForResponse(
		(response) =>
			response.url().endsWith("/api/projects") &&
			response.request().method() === "POST",
	);
	await page
		.getByRole("button", { name: "Create project", exact: true })
		.click();
	expect((await created).status()).toBe(201);
	await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
	return new URL(page.url()).pathname;
}

async function invite(page: Page, label: string, role: "viewer" | "editor") {
	await page.getByLabel("Invitee label").fill(label);
	await page.getByLabel("Access level").selectOption(role);
	const created = page.waitForResponse(
		(response) =>
			response.url().endsWith("/access") &&
			response.request().method() === "POST",
	);
	await page.getByRole("button", { name: "Create invite link" }).click();
	expect((await created).status()).toBe(201);
	const link = page.getByLabel("Invitation link");
	await expect(link).toHaveValue(/\/projects\/join#[\w-]{43}$/);
	return link.inputValue();
}

test("owners invite viewers and editors, stale edits fail, and revocation removes access", async ({
	page,
	browser,
}) => {
	const path = await createProject(page, "Retail pilot workspace");
	const api = `${base}/api${path}`;
	const viewer = await browser.newPage({
		viewport: { width: 390, height: 844 },
	});
	const editor = await browser.newPage();
	try {
		await viewer.goto(base + path);
		await expect(viewer.getByRole("main").getByRole("alert")).toContainText(
			"unavailable in this browser",
		);
		const viewLink = await invite(page, "Pilot viewer", "viewer");
		await viewer.goto(viewLink);
		await viewer.getByRole("button", { name: "Accept invitation" }).click();
		await expect(viewer.getByText("Retail · Can view")).toBeVisible();
		await expect(
			viewer.getByRole("button", { name: "Edit project details" }),
		).toHaveCount(0);
		await expect(
			viewer.getByRole("heading", { name: "Project access" }),
		).toHaveCount(0);
		expect(
			await viewer.evaluate(() => document.documentElement.scrollWidth),
		).toBeLessThanOrEqual(390);
		const blocked = await viewer.request.patch(api, {
			data: { revision: 1, change: { kind: "date", date: "2027-01-15" } },
		});
		expect(blocked.status()).toBe(403);

		await editor.goto(viewLink);
		await editor.getByRole("button", { name: "Accept invitation" }).click();
		await expect(editor.getByRole("main").getByRole("alert")).toContainText(
			"already used",
		);

		const editLink = await invite(page, "Pilot editor", "editor");
		await editor.goto(editLink);
		await editor.getByRole("button", { name: "Accept invitation" }).click();
		await expect(editor.getByText("Retail · Can edit")).toBeVisible();
		await expect(
			editor.getByRole("heading", { name: "Project access" }),
		).toHaveCount(0);
		const blockedInvite = await editor.request.post(`${api}/access`, {
			data: { label: "Extra user", role: "viewer" },
		});
		expect(blockedInvite.status()).toBe(403);
		await editor.getByRole("button", { name: "Edit project details" }).click();
		await editor
			.getByLabel("Selection criteria")
			.fill("Port within 20 minutes");
		await editor.getByRole("button", { name: "Save changes" }).click();
		await expect(editor.getByText("Port within 20 minutes")).toBeVisible();
		const stale = await page.request.patch(api, {
			data: { revision: 1, change: { kind: "date", date: "2027-01-15" } },
		});
		expect(stale.status()).toBe(409);
		const ownerCookie = (await page.context().cookies(api)).find(
			(cookie) => cookie.name === "ecom_project_browser",
		);
		expect(ownerCookie).toMatchObject({
			httpOnly: true,
			sameSite: "Strict",
			path: "/api/projects",
		});
		await viewer.reload();
		await expect(viewer.getByText("Port within 20 minutes")).toBeVisible();
		await page.reload();
		await page
			.getByRole("listitem")
			.filter({ hasText: "Pilot viewer" })
			.getByRole("button", { name: "Revoke access" })
			.click();
		await expect(page.getByText("Pilot viewer")).toHaveCount(0);
		await viewer.reload();
		await expect(viewer.getByRole("main").getByRole("alert")).toContainText(
			"unavailable in this browser",
		);
		await expect(viewer.getByText("Port within 20 minutes")).toHaveCount(0);
	} finally {
		await viewer.close();
		await editor.close();
	}
});

async function attach(page: Page, action: string, name: string) {
	await page.getByRole("button", { name: action, exact: true }).click();
	await page.getByLabel("Choose a project").selectOption({ label: name });
	await page
		.getByRole("button", { name: "Save to project", exact: true })
		.click();
	await expect(
		page.getByRole("link", { name: `Saved to ${name}.` }),
	).toBeVisible();
}

test("shortlist, snapshot, and ordered visit plan attach from their existing screens", async ({
	page,
	browser,
}) => {
	test.setTimeout(120_000);
	const name = "Attachment workspace";
	const path = await createProject(page, name);
	const hanoi = await page.request.get(
		`${base}/api/geographies?q=Ha%20Noi&level=province`,
	);
	const hcm = await page.request.get(
		`${base}/api/geographies?q=Ho%20Chi%20Minh&level=province`,
	);
	expect(hanoi.ok()).toBe(true);
	expect(hcm.ok()).toBe(true);
	const ids = [
		(await hanoi.json()).data[0].id,
		(await hcm.json()).data[0].id,
	] as string[];

	await page.goto(base);
	await page.evaluate(
		(ids) => localStorage.setItem("investor-shortlist", JSON.stringify(ids)),
		ids,
	);
	await page.reload();
	await attach(page, "Save shortlist to project", name);

	await page.goto(`${base}/decision?sector=retail&geos=${ids.join(",")}`);
	await attach(page, "Save snapshot to project", name);

	const stops = new URLSearchParams({
		label: "Pilot warehouse",
		lng: "106.62",
		lat: "20.87",
		stops: JSON.stringify([
			["Pilot warehouse", 106.62, 20.87],
			["Service gate", 106.65, 20.84],
		]),
	});
	await page.goto(`${base}/site-visit?${stops}`);
	await attach(page, "Save plan to project", name);
	await page.getByRole("link", { name: `Saved to ${name}.` }).click();
	await expect(
		page
			.getByRole("region", { name: "Project shortlist" })
			.getByRole("listitem"),
	).toHaveCount(2);
	await expect(
		page.getByRole("link", { name: "Open snapshot" }),
	).toHaveAttribute("href", /\/decision\?snapshotId=[\w-]+/);
	await page.getByLabel("Visit date").fill("2027-01-15");
	await page.getByRole("button", { name: "Save visit date" }).click();
	await expect(page.getByText("Project updated.")).toBeVisible();
	await page.reload();
	await expect(page.getByLabel("Visit date")).toHaveValue("2027-01-15");
	await expect(
		page.getByRole("region", { name: "Site visit plan" }).getByRole("listitem"),
	).toHaveText(["Pilot warehouse", "Service gate"]);
	await page.getByRole("link", { name: "Open site visit plan" }).click();
	await expect(
		page.getByRole("heading", { name: "Site-visit itinerary" }),
	).toBeVisible();
	expect(new URL(page.url()).searchParams.has("stops")).toBe(false);
	const stranger = await browser.newPage();
	try {
		await stranger.goto(page.url());
		await expect(stranger.getByRole("main").getByRole("alert")).toContainText(
			"unavailable in this browser",
		);
		await expect(stranger.getByText("Pilot warehouse")).toHaveCount(0);
	} finally {
		await stranger.close();
	}
	expect(path).toContain("/projects/");
});
