import { expect, type Page, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const stewardToken = process.env.E2E_RELEASE_STEWARD_TOKEN;
const reviewerToken = process.env.E2E_RELEASE_REVIEWER_TOKEN;

test("CSV previews valid positions and row errors, then appends only unique candidates", async ({
	page,
}) => {
	await createProject(page, "CSV candidate screening");
	const section = page.getByRole("region", {
		name: "Project candidates",
		exact: true,
	});
	await page.getByRole("button", { name: "Candidates", exact: true }).click();
	const importer = section.getByRole("region", {
		name: "Import candidates from CSV",
	});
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
	await importer.getByLabel("Choose CSV file").setInputFiles(file);
	await importer.getByRole("button", { name: "Preview", exact: true }).click();
	await expect(
		importer.getByRole("img", { name: "Preview map of valid candidates" }),
	).toBeVisible();
	const summary = importer.getByRole("group", { name: "Status" });
	await expect(summary).toContainText("Valid: 2");
	await expect(summary).toContainText("Errors: 2");
	await expect(summary).toContainText("Duplicates: 1");
	const rows = importer.getByRole("table").getByRole("row");
	await expect(rows.nth(3)).toContainText("ngoài Việt Nam");
	await expect(rows.filter({ hasText: /gateway warehouse/ })).toContainText(
		"Duplicate in file, line 2",
	);
	await expect(rows.nth(5)).toContainText(
		"Thiếu tọa độ (chưa hỗ trợ geocode địa chỉ)",
	);
	await importer
		.getByRole("button", { name: "Import 2 valid rows", exact: true })
		.click();
	const savedCandidates = section.getByRole("table").first();
	await expect(savedCandidates.getByRole("row")).toHaveCount(3);
	await expect(savedCandidates).toContainText("Gateway Warehouse");
	await expect(savedCandidates).toContainText("Retail unit");
	await page.reload();
	await page.getByRole("button", { name: "Candidates", exact: true }).click();
	const reloadedSection = page.getByRole("region", {
		name: "Project candidates",
		exact: true,
	});
	await expect(
		reloadedSection.getByRole("table").first().getByRole("row"),
	).toHaveCount(3);
	const reloadedImporter = reloadedSection.getByRole("region", {
		name: "Import candidates from CSV",
	});
	await reloadedImporter.getByLabel("Choose CSV file").setInputFiles(file);
	await reloadedImporter
		.getByRole("button", { name: "Preview", exact: true })
		.click();
	await expect(
		reloadedImporter.getByRole("button", {
			name: "Import 0 valid rows",
		}),
	).toBeDisabled();
	await page.setViewportSize({ width: 390, height: 844 });
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth),
	).toBeLessThanOrEqual(390);
});

test("commit replaces advisory rows with the final duplicate result", async ({
	page,
}) => {
	const path = await createProject(page, "CSV commit reclassification");
	const section = page.getByRole("region", {
		name: "Project candidates",
		exact: true,
	});
	await page.getByRole("button", { name: "Candidates", exact: true }).click();
	const importer = section.getByRole("region", {
		name: "Import candidates from CSV",
	});
	await importer.getByLabel("Choose CSV file").setInputFiles({
		name: "commit.csv",
		mimeType: "text/csv",
		buffer: Buffer.from(
			[
				"name,address,latitude,longitude",
				"Commit A,,10.86,106.76",
				"Commit B,,10.87,106.77",
			].join("\r\n"),
		),
	});
	await importer.getByRole("button", { name: "Preview", exact: true }).click();
	await expect(
		importer.getByRole("button", { name: "Import 2 valid rows", exact: true }),
	).toBeVisible();

	// The shortlist changes between preview and commit, so commit must re-check it.
	if (!stewardToken)
		throw new Error("Set E2E_RELEASE_STEWARD_TOKEN for project E2E.");
	const added = await page.request.post(`${base}/api${path}/candidates`, {
		headers: { Authorization: `Bearer ${stewardToken}` },
		data: { name: "Commit A", lat: 10.86, lng: 106.76 },
	});
	expect(added.status()).toBe(201);

	const committed = page.waitForResponse(
		(response) =>
			new URL(response.url()).pathname.endsWith("/candidates/import") &&
			response.request().method() === "POST",
	);
	await importer
		.getByRole("button", { name: "Import 2 valid rows", exact: true })
		.click();
	const commitResponse = await committed;
	expect(commitResponse.status()).toBe(201);
	expect((await commitResponse.json()).data.inserted).toBe(1);

	const summary = importer.getByRole("group", { name: "Status" });
	await expect(summary).toContainText("Valid: 1");
	await expect(summary).toContainText("Duplicates: 1");
	await expect(
		importer
			.getByRole("table")
			.getByRole("row")
			.filter({ hasText: "Commit A" }),
	).toContainText("Duplicate in project");

	const savedCandidates = section.getByRole("table").first();
	await expect(savedCandidates.getByRole("row")).toHaveCount(3);
	await expect(savedCandidates).toContainText("Commit A");
	await expect(savedCandidates).toContainText("Commit B");
	await page.reload();
	await page.getByRole("button", { name: "Candidates", exact: true }).click();
	const reloadedSection = page.getByRole("region", {
		name: "Project candidates",
		exact: true,
	});
	await expect(
		reloadedSection.getByRole("table").first().getByRole("row"),
	).toHaveCount(3);
});

test("address-only candidates stay out of import until coordinates are supplied", async ({
	page,
}) => {
	await createProject(page, "Address candidate screening");
	const section = page.getByRole("region", {
		name: "Project candidates",
		exact: true,
	});
	await page.getByRole("button", { name: "Candidates", exact: true }).click();
	const importer = section.getByRole("region", {
		name: "Import candidates from CSV",
	});
	await importer.getByLabel("Choose CSV file").setInputFiles({
		name: "addresses.csv",
		mimeType: "text/csv",
		buffer: Buffer.from(
			"name,address,latitude,longitude\nWarehouse by address,Example Investment Street,,\n",
		),
	});
	await importer.getByRole("button", { name: "Preview", exact: true }).click();
	const row = importer.getByRole("table").getByRole("row").nth(1);
	await expect(row).toContainText("Thiếu tọa độ (chưa hỗ trợ geocode địa chỉ)");
	await expect(
		importer.getByRole("button", { name: "Import 0 valid rows" }),
	).toBeDisabled();
});

async function createProject(page: Page, name: string) {
	const projectsLoaded = page.waitForResponse(
		(response) =>
			new URL(response.url()).pathname === "/api/projects" &&
			response.request().method() === "GET",
	);
	await page.goto(`${base}/projects`);
	const projectsResponse = await projectsLoaded;
	if (projectsResponse.status() === 401) {
		if (!stewardToken)
			throw new Error("Set E2E_RELEASE_STEWARD_TOKEN for project E2E.");
		await page.getByLabel("Operator token").fill(stewardToken);
		const reloadedProjects = page.waitForResponse(
			(response) =>
				new URL(response.url()).pathname === "/api/projects" &&
				response.request().method() === "GET",
		);
		await page.getByRole("button", { name: "Sign in", exact: true }).click();
		expect((await reloadedProjects).status()).toBe(200);
	}
	await expect(page.getByLabel("Project name")).toBeVisible();
	await page.getByLabel("Project name").fill(name);
	await page.getByLabel("Target provinces (comma separated)").fill("Hải Phòng");
	const created = page.waitForResponse(
		(response) =>
			response.url().endsWith("/api/projects") &&
			response.request().method() === "POST",
	);
	await page
		.getByRole("button", { name: "Create project", exact: true })
		.click();
	expect((await created).status()).toBe(201);
	await page.waitForURL(/\/projects\/[^/]+$/);
	await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
	return new URL(page.url()).pathname;
}

async function invite(page: Page, actor: string, role: "viewer" | "editor") {
	await page.getByLabel("Email or operator account").fill(actor);
	await page.getByLabel("Role").selectOption(role);
	const created = page.waitForResponse(
		(response) =>
			response.url().endsWith("/members") &&
			response.request().method() === "POST",
	);
	await page.getByRole("button", { name: "Invite member" }).click();
	expect((await created).status()).toBe(201);
	await expect(page.getByRole("table")).toContainText(actor);
}

async function signInOperator(page: Page, token: string | undefined) {
	if (!token)
		throw new Error("Set E2E_RELEASE_REVIEWER_TOKEN for project E2E.");
	await page.getByLabel("Operator token").fill(token);
	await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("owners manage viewer and editor access, and revocation removes access", async ({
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
		await expect(
			viewer.getByRole("heading", {
				name: "Sign in to view this project",
			}),
		).toBeVisible();
		await page.getByRole("button", { name: "Members", exact: true }).click();
		await invite(page, "ci-reviewer", "viewer");
		await signInOperator(viewer, reviewerToken);
		await expect(viewer.getByText("Retail · Viewer")).toBeVisible();
		await expect(viewer.getByLabel("Target provinces")).toHaveCount(0);
		expect(
			await viewer.evaluate(() => document.documentElement.scrollWidth),
		).toBeLessThanOrEqual(390);
		const blocked = await viewer.request.patch(api, {
			data: { revision: 1, change: { kind: "date", date: "2027-01-15" } },
		});
		expect(blocked.status()).toBe(403);

		await invite(page, "ci-reviewer", "editor");
		await editor.goto(base + path);
		await signInOperator(editor, reviewerToken);
		await expect(editor.getByText("Retail · Editor")).toBeVisible();
		const blockedInvite = await editor.request.post(`${api}/members`, {
			data: { actor: "ci-steward", role: "viewer" },
		});
		expect(blockedInvite.status()).toBe(403);
		await editor.getByLabel("Target provinces").fill("Hải Phòng");
		await editor.getByRole("button", { name: "Save changes" }).click();
		await expect(editor.getByLabel("Target provinces")).toHaveValue(
			"Hải Phòng",
		);
		await editor.reload();
		await expect(editor.getByLabel("Target provinces")).toHaveValue(
			"Hải Phòng",
		);
		await page.reload();
		await page.getByRole("button", { name: "Members", exact: true }).click();
		const reviewerRow = page
			.getByRole("row")
			.filter({ hasText: "ci-reviewer" });
		await reviewerRow.getByRole("button", { name: "Remove" }).click();
		await expect(reviewerRow).toHaveCount(0);
		const revoked = await editor.request.get(api);
		expect(revoked.status()).toBe(404);
	} finally {
		await viewer.close();
		await editor.close();
	}
});

test("shortlist project picker loads editable projects", async ({ page }) => {
	const name = "Attachment workspace";
	await createProject(page, name);
	const hanoi = await page.request.get(
		`${base}/api/geographies?q=Ha%20Noi&level=province`,
	);
	expect(hanoi.ok()).toBe(true);
	const ids = [(await hanoi.json()).data[0].id] as string[];

	await page.goto(base);
	await page.evaluate(
		(ids) => localStorage.setItem("investor-shortlist", JSON.stringify(ids)),
		ids,
	);
	await page.reload();
	const projectsLoaded = page.waitForResponse(
		(response) =>
			new URL(response.url()).pathname === "/api/projects" &&
			response.request().method() === "GET",
	);
	await page.getByRole("button", { name: "Save shortlist to project" }).click();
	expect((await projectsLoaded).status()).toBe(200);
	const projectPicker = page.getByLabel("Choose a project");
	await expect(projectPicker).toContainText(name);
	await expect(
		page.getByRole("button", { name: "Save to project", exact: true }),
	).toBeVisible();
});
