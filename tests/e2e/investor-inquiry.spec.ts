import { expect, test } from "@playwright/test";

const baseUrl = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const referencePattern = /^INQ-\d{4}-[A-F0-9]{8}$/;

test("visitor can open Hanoi inquiry form and receive a reference code", async ({
	page,
}) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	await page.goto(baseUrl);
	await page.getByRole("textbox", { name: "Find a place" }).fill("Hà Nội");
	const [profileResponse] = await Promise.all([
		page.waitForResponse((response) =>
			/^\/api\/geographies\/[^/]+$/.test(new URL(response.url()).pathname),
		),
		page
			.getByRole("button", {
				name: "Hà Nội City centrally-governed city · Việt Nam",
				exact: true,
			})
			.click(),
	]);
	expect(profileResponse.ok()).toBe(true);

	const profile = page.getByTestId("geo-profile");
	await expect(
		profile.getByRole("heading", { name: "Hà Nội City" }),
	).toBeVisible();
	await profile
		.getByText("Request investment support", { exact: true })
		.click();
	await profile
		.getByRole("textbox", { name: "Email *" })
		.fill("pilot-e2e@example.test");
	await profile
		.getByRole("textbox", { name: "Message *" })
		.fill("E2E inquiry for logistics context in Hanoi.");
	const [notice] = await Promise.all([
		page.waitForEvent("popup"),
		profile.getByRole("link", { name: /inquiry privacy notice/ }).click(),
	]);
	await expect(
		notice.getByRole("heading", { name: "Inquiry privacy notice" }),
	).toBeVisible();
	await expect(notice.getByText(/12 months/)).toBeVisible();
	await notice.close();
	const consentBox = profile.getByRole("checkbox", { name: /I consent/ });
	await expect(consentBox).not.toBeChecked();
	await profile.getByRole("button", { name: "Send inquiry" }).click();
	await expect(consentBox).toBeFocused();
	await consentBox.check();
	const [response] = await Promise.all([
		page.waitForResponse(
			(result) =>
				new URL(result.url()).pathname === "/api/inquiries" &&
				result.request().method() === "POST",
		),
		profile.getByRole("button", { name: "Send inquiry" }).click(),
	]);

	expect(response.status()).toBe(201);
	const { referenceCode } = await response.json();
	expect(referenceCode).toMatch(referencePattern);
	await expect(profile.getByRole("status")).toContainText(referenceCode);
	await expect(
		profile.getByRole("button", { name: "Send inquiry" }),
	).toHaveCount(0);
	expect(errors).toEqual([]);
});
