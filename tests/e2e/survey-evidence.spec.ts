import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const baseUrl = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const steward = process.env.E2E_RELEASE_STEWARD_TOKEN;
const reviewer = process.env.E2E_RELEASE_REVIEWER_TOKEN;

test("survey drafts can be published, verified, and retired", async ({
	page,
	request,
}) => {
	test.skip(
		!steward || !reviewer,
		"Set disposable operator tokens for survey E2E.",
	);
	if (!steward || !reviewer) return;
	page.setDefaultTimeout(12_000);
	const internalUrl = `${baseUrl}/api/internal/surveys`;
	const evidenceUrl = `${baseUrl}/api/decision/evidence?sector=enterprise`;
	const code = `E2E-SURVEY-${randomUUID().slice(0, 8).toUpperCase()}`;
	const stewardHeaders = { Authorization: `Bearer ${steward}` };
	let studyId: string | undefined;
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "en", url: baseUrl }]);

	try {
		await page.goto(`${baseUrl}/internal/surveys`, {
			waitUntil: "networkidle",
		});
		await page.getByLabel("Steward token").fill(steward);
		await page.getByRole("button", { name: "Load survey studies" }).click();
		await expect(
			page.getByRole("status").filter({ hasText: /Loaded/ }),
		).toBeVisible();
		await page.getByLabel("Study code").fill(code);
		await page
			.getByRole("combobox", { name: "Sector", exact: true })
			.selectOption("enterprise");
		await page
			.getByLabel("Title (Vietnamese)")
			.fill("Kiem thu kha nang cong bo du lieu mau");
		await page.getByLabel("Title (English)").fill("E2E survey study");
		await page
			.getByLabel("Target customer segment", { exact: true })
			.fill("E2E microenterprises");
		await page.getByLabel("Research method").fill("E2E stratified survey");
		await page.getByLabel("Sample size", { exact: true }).fill("600");
		await page.getByLabel("Survey period", { exact: true }).fill("2025");
		await page.getByLabel("Start date").fill("2025-01-01");
		await page.getByLabel("End date").fill("2025-12-31");
		await page
			.getByLabel("Published source / citation")
			.fill("E2E fixture source");
		await page
			.getByLabel("Source URL (HTTPS, optional)")
			.fill("https://example.test/e2e-survey");
		await page.getByLabel("Mark as synthetic DEMO study").uncheck();
		await expect(
			page.getByRole("button", { name: "Save draft", exact: true }),
		).toBeDisabled();
		await page
			.getByLabel("Paste survey aggregates")
			.fill(
				"provinceCode,sampleSize,optionLabel,valuePercent\n01,300,Unmet need,0\n79,300,Unmet need,43.5",
			);
		const preview = page.getByRole("table", { name: "Preview rows to save" });
		await expect(preview.getByText("43.5%")).toBeVisible();

		const createdResponse = page.waitForResponse(
			(response) =>
				response.url() === internalUrl &&
				response.request().method() === "POST",
		);
		await page.getByRole("button", { name: "Save draft", exact: true }).click();
		const created = await createdResponse;
		expect(created.status()).toBe(201);
		studyId = (await created.json()).data.studyId as string;

		const row = page.getByRole("listitem").filter({ hasText: code }).first();
		await expect(row).toContainText("draft");
		const publicStudy = async () => {
			const response = await request.get(evidenceUrl);
			expect(response.ok()).toBe(true);
			const { data } = await response.json();
			return data.studies.find(
				(study: { code: string }) => study.code === code,
			);
		};
		await expect(await publicStudy()).toBeUndefined();

		const publishedResponse = page.waitForResponse(
			(response) =>
				response.url() === internalUrl &&
				response.request().method() === "PATCH",
		);
		await row.getByRole("button", { name: "Check data quality" }).click();
		await expect(
			row.getByRole("heading", { name: "Survey quality report" }),
		).toBeVisible();
		await row.getByRole("button", { name: "Publish", exact: true }).click();
		const publishResult = await publishedResponse;
		expect(publishResult.status()).toBe(200);
		await expect(row.locator(".legal-review-badge")).toContainText("published");
		await expect(await publicStudy()).toMatchObject({
			evidenceStatus: "self_reported",
			isDemo: false,
		});

		const forbiddenVerification = await request.patch(internalUrl, {
			headers: stewardHeaders,
			data: {
				studyId,
				publicationStatus: "published",
				verificationReference: "E2E reviewer record",
			},
		});
		await expect(forbiddenVerification.status()).toBe(403);

		await page.getByLabel("Steward token").fill(reviewer);
		await page.getByRole("button", { name: "Load survey studies" }).click();
		await row.getByRole("button", { name: "Check data quality" }).click();
		await row
			.getByLabel("Source review reference")
			.fill("E2E reviewer source verification");
		await row.getByRole("button", { name: "Verify published study" }).click();
		await expect(row.locator(".legal-review-badge")).toContainText("Verified");
		await expect(await publicStudy()).toMatchObject({
			evidenceStatus: "verified",
		});

		const retiredResponse = await request.patch(internalUrl, {
			headers: stewardHeaders,
			data: { studyId, publicationStatus: "retired" },
		});
		await expect(retiredResponse.status()).toBe(200);
		await page.getByLabel("Steward token").fill(steward);
		await page.getByRole("button", { name: "Load survey studies" }).click();
		await expect(row).toContainText("retired");
		await expect(await publicStudy()).toBeUndefined();
		const reviewerCreate = await request.post(internalUrl, {
			headers: { Authorization: `Bearer ${reviewer}` },
			data: {},
		});
		await expect(reviewerCreate.status()).toBe(401);
	} finally {
		if (studyId) {
			await request.patch(internalUrl, {
				headers: stewardHeaders,
				data: { studyId, publicationStatus: "retired" },
			});
		}
	}
});
