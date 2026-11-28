import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const baseUrl = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const steward = process.env.E2E_RELEASE_STEWARD_TOKEN;
const reviewer = process.env.E2E_RELEASE_REVIEWER_TOKEN;

test("survey import distinguishes drafts, self-reported data, verified data and retirement", async ({
	page,
	request,
}) => {
	test.skip(
		!steward || !reviewer,
		"Set disposable operator tokens for survey E2E.",
	);
	if (!steward || !reviewer) return;
	const headers = { Authorization: `Bearer ${steward}` };
	page.setDefaultTimeout(12_000);
	const evidenceUrl = `${baseUrl}/api/decision/evidence?sector=enterprise`;
	const internalUrl = `${baseUrl}/api/internal/surveys`;
	const code = `E2E-SURVEY-${randomUUID().slice(0, 8).toUpperCase()}`;
	const provinceIds = await Promise.all(
		[
			["ha noi", "01"],
			["da nang", "48"],
			["ho chi minh", "79"],
		].map(async ([q, code]) => {
			const response = await request.get(`${baseUrl}/api/geographies`, {
				params: { q, level: "province" },
			});
			expect(response.ok()).toBe(true);
			const { data } = (await response.json()) as {
				data: { code: string; id: string }[];
			};
			const province = data.find((item) => item.code === code);
			if (!province) throw new Error(`Missing test province ${code}`);
			return province.id;
		}),
	);
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "en", url: baseUrl }]);
	await page.goto(`${baseUrl}/internal/surveys`, { waitUntil: "networkidle" });
	const tokenField = page.getByLabel("Operator token");
	const load = page.getByRole("button", { name: "Load survey studies" });
	const internalList = page.getByRole("region", {
		name: "Registered survey studies",
	});
	await tokenField.fill(steward);
	await load.click();
	await expect(
		page.getByRole("status").filter({ hasText: /Loaded/ }),
	).toBeVisible();
	await page.getByLabel("Study code").fill(code);
	await page
		.getByRole("combobox", { name: "Sector", exact: true })
		.selectOption("enterprise");
	await page
		.getByLabel("Title (Vietnamese)")
		.fill("Kiem thu kha nang nhap du lieu");
	await page
		.getByLabel("Title (English)")
		.fill("E2E survey fixture for the disposable database");
	await page
		.getByLabel("Target customer segment", { exact: true })
		.fill("E2E microenterprises");
	await page.getByLabel("Research method").fill("E2E stratified survey");
	await page.getByLabel("Sample size", { exact: true }).fill("600");
	await page.getByLabel("Start date").fill("2025-01-01");
	await page.getByLabel("End date").fill("2025-12-31");
	await page.getByLabel("Survey period", { exact: true }).fill("2025");
	await page
		.getByLabel("Published source / citation")
		.fill("E2E fixture source");
	await page
		.getByLabel("Source URL (HTTPS, optional)")
		.fill("https://example.test/e2e-survey");
	await page
		.getByLabel("Survey question (Vietnamese)")
		.fill("Nhu cau chua duoc dap ung?");
	await page
		.getByLabel("Survey question (English)")
		.fill("What needs are unmet?");
	const save = page.getByRole("button", { name: "Save draft", exact: true });
	const formAlert = page
		.getByRole("region", { name: "Register or update a customer needs study" })
		.getByRole("alert");
	await save.click();
	await expect(formAlert).toContainText("Enter or upload survey aggregates");
	const csvHeader = "geoId,sampleSize,optionLabel,valuePercent";
	await page
		.getByLabel(/Aggregate CSV or TSV/)
		.fill(`${csvHeader}\n${provinceIds[0]},150,Unmet,`);
	await save.click();
	await expect(formAlert).toContainText("valuePercent");
	const csv = [
		csvHeader,
		...provinceIds.map((id, index) => `${id},150,Unmet,${index * 30}`),
	].join("\n");
	await page.getByLabel("Upload aggregate CSV or TSV").setInputFiles({
		name: "survey-fixture.csv",
		mimeType: "text/csv",
		buffer: Buffer.from(csv),
	});
	await expect(page.getByLabel(/Aggregate CSV or TSV/)).toHaveValue(csv);
	const draftResponse = page.waitForResponse(
		(res) => res.url() === internalUrl && res.request().method() === "POST",
	);
	await save.click();
	const saved = await draftResponse;
	expect(saved.status()).toBe(201);
	const {
		data: { studyId },
	} = await saved.json();
	const row = internalList
		.getByRole("listitem")
		.filter({ hasText: code })
		.first();
	const publicStudy = async (geoId?: string) => {
		const response = await request.get(
			geoId ? `${evidenceUrl}&geoIds=${geoId}` : evidenceUrl,
		);
		expect(response.ok()).toBe(true);
		const { data } = await response.json();
		return data.studies.find((study: { code: string }) => study.code === code);
	};

	try {
		await expect(row).toContainText("draft");
		expect(await publicStudy()).toBeUndefined();
		const previewUrl = `${internalUrl}?studyId=${studyId}`;
		expect((await request.get(previewUrl)).status()).toBe(401);
		const openQuality = row.getByRole("button", { name: "Check data quality" });
		const quality = row.getByRole("region", { name: "Survey quality report" });
		const publish = quality.getByRole("button", {
			name: "Publish",
			exact: true,
		});
		await expect(
			row.getByRole("button", { name: "Publish", exact: true }),
		).toHaveCount(0);
		await openQuality.click();
		await expect(quality).toContainText("3 of 34 provinces have survey rows");
		await expect(quality).toContainText("31 provinces without survey rows");
		await expect(quality).toContainText("600 respondents");
		await expect(quality).toContainText("E2E fixture source");
		await expect(
			quality.getByRole("table", { name: "Province survey rows" }),
		).toContainText("0%");
		await expect(
			quality.getByRole("table", { name: "Macro scoring criteria" }),
		).toContainText("Scoring approval pending");
		await expect(quality).toContainText(
			"The data do not yet qualify for official scoring.",
		);
		await expect(quality).toContainText("Ready to publish.");

		// A second save of this draft invalidates the currently displayed report.
		const draft = saved.request().postDataJSON();
		draft.aggregates[1].valuePercent = 31;
		expect(
			(await request.post(internalUrl, { headers, data: draft })).status(),
		).toBe(201);
		await publish.click();
		await expect(
			page
				.getByRole("status")
				.filter({ hasText: /changed after the quality check/ }),
		).toBeVisible();
		expect(await publicStudy()).toBeUndefined();
		await openQuality.click();
		await expect(
			quality.getByRole("table", { name: "Province survey rows" }),
		).toContainText("31%");
		await publish.click();
		await expect(row).toContainText("published");
		expect(await publicStudy()).toMatchObject({
			evidenceStatus: "self_reported",
			verifiedAt: null,
		});
		const attempt = await request.patch(internalUrl, {
			headers,
			data: {
				studyId,
				publicationStatus: "published",
				verificationReference: "E2E reference",
			},
		});
		expect(attempt.status()).toBe(403);
		await tokenField.fill(reviewer);
		await load.click();
		await row
			.getByLabel("Source review reference")
			.fill("E2E source verification record");
		await row.getByRole("button", { name: "Verify published study" }).click();
		await expect(row).toContainText("Verified by");
		const verified = await publicStudy(provinceIds[0]);
		expect(verified.evidenceStatus).toBe("verified");
		expect(verified.review).toBeUndefined();
		expect(verified.aggregates).toHaveLength(3);
		expect(verified.aggregates).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ valuePercent: 0, qualityStatus: "verified" }),
			]),
		);
		await tokenField.fill(steward);
		await load.click();
		await row.getByRole("button", { name: "Retire", exact: true }).click();
		await expect(row).toContainText("retired");
		expect(await publicStudy()).toBeUndefined();
	} finally {
		await request.patch(internalUrl, {
			headers,
			data: { studyId, publicationStatus: "retired" },
		});
	}
});
