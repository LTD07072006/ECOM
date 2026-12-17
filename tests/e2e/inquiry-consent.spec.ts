import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

/** The header's support dialog is the surviving public inquiry entry point. */
test("consent gates the support inquiry and returns a reference code", async ({
	page,
	context,
}) => {
	await context.addCookies([{ name: "ecom_locale", value: "en", url: base }]);
	const errors: string[] = [];
	const posts: Array<Record<string, unknown>> = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("request", (request) => {
		if (
			new URL(request.url()).pathname === "/api/inquiries" &&
			request.method() === "POST"
		)
			posts.push(request.postDataJSON());
	});

	await page.goto(`${base}/hue/atlas`);
	await page
		.locator("header .site-header-actions")
		.getByRole("button", { name: "Request Support", exact: true })
		.click();
	const dialog = page.getByRole("dialog", {
		name: "Request investment support",
	});
	await expect(dialog).toBeVisible();

	const [notice] = await Promise.all([
		page.waitForEvent("popup"),
		dialog.getByRole("link", { name: /inquiry privacy notice/ }).click(),
	]);
	await expect(
		notice.getByRole("heading", { name: "Inquiry privacy notice" }),
	).toBeVisible();
	await expect(notice.getByText(/12 months/)).toBeVisible();
	await notice.close();

	const consent = dialog.getByRole("checkbox", {
		name: /I consent to the handling/,
	});
	await expect(consent).not.toBeChecked();
	await dialog
		.getByRole("textbox", { name: "Email *" })
		.fill("pilot-e2e@example.test");
	await dialog
		.getByRole("textbox", { name: "Message *" })
		.fill("Please review the Huế fieldwork corridor for a café site.");

	// Without consent the form refuses to submit and points at the checkbox.
	await dialog.getByRole("button", { name: "Send inquiry" }).click();
	await expect(consent).toBeFocused();
	expect(posts).toEqual([]);

	await consent.check();
	const result = page.waitForResponse(
		(r) =>
			new URL(r.url()).pathname === "/api/inquiries" &&
			r.request().method() === "POST",
	);
	await dialog.getByRole("button", { name: "Send inquiry" }).click();
	const response = await result;
	expect(response.status()).toBe(201);
	const { referenceCode } = await response.json();
	expect(referenceCode).toMatch(/^INQ-\d{4}-[A-F0-9]{8}$/);
	const receipt = dialog.getByRole("status");
	await expect(receipt).toContainText(referenceCode);
	await expect(
		dialog.getByRole("button", { name: "Send inquiry" }),
	).toHaveCount(0);

	expect(posts).toHaveLength(1);
	expect(posts[0]).toMatchObject({
		email: "pilot-e2e@example.test",
		consent: true,
		noticeVersion: "inquiry-privacy-v3",
		geographyIds: [],
	});
	await expect(
		dialog.getByRole("link", { name: "Check your inquiry progress" }),
	).toHaveAttribute("href", `/inquiries/status?ref=${referenceCode}`);
	expect(errors).toEqual([]);
});

test("status lookup prefills the reference and never exposes an internal label", async ({
	page,
	context,
}) => {
	await context.addCookies([{ name: "ecom_locale", value: "en", url: base }]);
	const lookups: Array<Record<string, unknown>> = [];
	await page.route("**/api/inquiries/status", async (route) => {
		if (route.request().method() !== "POST") return route.continue();
		lookups.push(route.request().postDataJSON() as Record<string, unknown>);
		await route.fulfill({
			status: 200,
			json: {
				data: {
					referenceCode: "INQ-2026-0000DEAD",
					status: "closed",
					closeReason: "spam",
					submittedAt: "2026-11-23T09:00:00.000Z",
					updatedAt: "2026-11-23T10:00:00.000Z",
					geographyCount: 1,
					timeline: [
						{
							action: "submitted",
							fromStatus: null,
							toStatus: "new",
							happenedAt: "2026-11-23T09:00:00.000Z",
						},
						{
							action: "status_changed",
							fromStatus: "new",
							toStatus: "closed",
							happenedAt: "2026-11-23T10:00:00.000Z",
						},
					],
				},
			},
		});
	});

	await page.goto(`${base}/inquiries/status?ref=INQ-2026-0000DEAD`);
	await expect(page.getByLabel("Reference code")).toHaveValue(
		"INQ-2026-0000DEAD",
	);
	await page.getByLabel("Submission email").fill("test@example.com");
	await page.getByRole("button", { name: "Check status" }).click();
	await expect(
		page.getByRole("heading", { name: "INQ-2026-0000DEAD" }),
	).toBeVisible();
	await expect(page.getByRole("main")).not.toContainText(/\bSpam\b/i);
	expect(lookups).toHaveLength(1);
	expect(lookups[0]).toMatchObject({
		referenceCode: "INQ-2026-0000DEAD",
		email: "test@example.com",
	});
});
