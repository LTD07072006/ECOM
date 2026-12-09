import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import postgres from "postgres";

const baseUrl = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const databaseUrl = process.env.DATABASE_URL;
const steward = process.env.E2E_RELEASE_STEWARD_TOKEN;
const reviewer = process.env.E2E_RELEASE_REVIEWER_TOKEN;

const operatorTokenPattern = /^[A-Za-z0-9_-]{43,128}$/;

/** A bad harness must fail loudly; a skipped read-status test proves nothing. */
function requireOperatorTokens() {
	if (
		!steward ||
		!reviewer ||
		steward === reviewer ||
		!operatorTokenPattern.test(steward) ||
		!operatorTokenPattern.test(reviewer)
	) {
		throw new Error(
			"Set distinct disposable tokens in E2E_RELEASE_STEWARD_TOKEN and E2E_RELEASE_REVIEWER_TOKEN before running this test.",
		);
	}
	return { steward, reviewer };
}

/** The lock-based failure case may only touch a disposable loopback database. */
function requireDisposableDatabase() {
	if (!databaseUrl) {
		throw new Error(
			"Set DATABASE_URL to a disposable ecom_inquiry_it_* database on 127.0.0.1.",
		);
	}
	const parsed = new URL(databaseUrl);
	if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
		throw new Error("DATABASE_URL must use the postgres/postgresql protocol.");
	}
	if (parsed.hostname !== "127.0.0.1") {
		throw new Error("DATABASE_URL must point at loopback 127.0.0.1.");
	}
	if (!/^\/ecom_inquiry_it_[a-z0-9_]+$/.test(parsed.pathname)) {
		throw new Error(
			"DATABASE_URL must name a disposable ecom_inquiry_it_* database.",
		);
	}
	return databaseUrl;
}

/** Playwright's check() races React's controlled input update on the second click. */
async function selectProvince(
	places: import("@playwright/test").Locator,
	name: string,
) {
	const checkbox = places.getByLabel(name, { exact: true });
	await checkbox.click();
	await expect(checkbox).toBeChecked();
}

async function readDownload(download: { path: () => Promise<string | null> }) {
	const path = await download.path();
	if (!path) throw new Error("Expected a downloaded export file");
	return readFile(path, "utf8");
}

test("verified provenance survives an exploratory draft and stays out of official scores", async ({
	page,
	request,
}) => {
	const { steward: stewardToken, reviewer: reviewerToken } =
		requireOperatorTokens();
	page.setDefaultTimeout(20_000);
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "en", url: baseUrl }]);
	const internalUrl = `${baseUrl}/api/internal/surveys`;
	const code = `E2E-SCENARIO-${randomUUID().slice(0, 8).toUpperCase()}`;
	const verifiedSource = "E2E verified field study";
	const draftSource = "Self-reported desk estimate";
	const stewardHeaders = { Authorization: `Bearer ${stewardToken}` };
	let studyId: string | undefined;

	try {
		await page.goto(`${baseUrl}/internal/surveys`, {
			waitUntil: "networkidle",
		});
		await page.getByLabel("Steward token").fill(stewardToken);
		await page.getByRole("button", { name: "Load survey studies" }).click();
		await expect(
			page.getByRole("status").filter({ hasText: /Loaded/ }),
		).toBeVisible();
		await page.getByLabel("Study code").fill(code);
		await page
			.getByRole("combobox", { name: "Sector", exact: true })
			.selectOption("retail");
		await page
			.getByLabel("Title (Vietnamese)")
			.fill("Kiem thu bang chung kich ban");
		await page.getByLabel("Title (English)").fill("E2E scenario study");
		await page
			.getByLabel("Target customer segment", { exact: true })
			.fill("Urban households");
		await page.getByLabel("Research method").fill("E2E stratified survey");
		await page.getByLabel("Sample size", { exact: true }).fill("600");
		await page.getByLabel("Survey period", { exact: true }).fill("2025");
		await page.getByLabel("Start date").fill("2025-01-01");
		await page.getByLabel("End date").fill("2025-12-31");
		await page.getByLabel("Published source / citation").fill(verifiedSource);
		await page
			.getByLabel("Source URL (HTTPS, optional)")
			.fill("https://example.test/e2e-scenario-study");
		await page.getByLabel("Mark as synthetic DEMO study").uncheck();
		await page
			.getByLabel("Paste survey aggregates")
			.fill(
				"provinceCode,sampleSize,optionLabel,valuePercent\n01,300,Unmet need,0\n79,300,Unmet need,43.5",
			);
		await expect(
			page
				.getByRole("table", { name: "Preview rows to save" })
				.getByText("43.5%"),
		).toBeVisible();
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
		const publishResponse = page.waitForResponse(
			(response) =>
				response.url() === internalUrl &&
				response.request().method() === "PATCH",
		);
		await row.getByRole("button", { name: "Check data quality" }).click();
		await expect(
			row.getByRole("heading", { name: "Survey quality report" }),
		).toBeVisible();
		await row.getByRole("button", { name: "Publish", exact: true }).click();
		expect((await publishResponse).status()).toBe(200);
		await expect(row.locator(".legal-review-badge")).toContainText("published");

		await page.getByLabel("Steward token").fill(reviewerToken);
		await page.getByRole("button", { name: "Load survey studies" }).click();
		await row.getByRole("button", { name: "Check data quality" }).click();
		await row
			.getByLabel("Source review reference")
			.fill("E2E reviewer source verification");
		await row.getByRole("button", { name: "Verify published study" }).click();
		await expect(row.locator(".legal-review-badge")).toContainText("Verified");

		const publicStudy = await request.get(
			`${baseUrl}/api/decision/evidence?sector=retail`,
		);
		expect(publicStudy.ok()).toBe(true);
		expect((await publicStudy.json()).data.status).toBe("verified");

		// Now the decision page: verified evidence must survive the exploratory draft.
		await page.goto(`${baseUrl}/decision`);
		const sector = page.getByRole("combobox", { name: "Sector", exact: true });
		await expect(async () => {
			await sector.selectOption("retail");
			await expect(page.getByText("34 provinces match.")).toBeVisible({
				timeout: 1_000,
			});
		}).toPass({ timeout: 20_000 });
		const places = page.getByRole("group", { name: "Provinces" });
		await selectProvince(places, "Hà Nội City");
		await selectProvince(places, "Hồ Chí Minh City");

		const evidenceSection = page.getByRole("region", {
			name: "Customer needs evidence",
		});
		await expect(evidenceSection).toContainText(verifiedSource);

		await page
			.getByText("Record self-reported study details", { exact: true })
			.click();
		const draftFields = page
			.getByRole("group")
			.filter({ has: page.getByLabel("Sample size", { exact: true }) });
		await draftFields
			.getByLabel("Target customer segment", { exact: true })
			.fill("Urban households");
		await page.getByLabel("Sample size", { exact: true }).fill("250");
		await page.getByLabel("Research method").fill("Desk estimate");
		await page.getByLabel("Survey period", { exact: true }).fill("2025");
		await page.getByLabel("Published source / citation").fill(draftSource);
		await page
			.getByLabel("Source URL (HTTPS, optional)")
			.fill("https://example.test/self-reported");
		await page
			.getByLabel("Study covers all currently selected provinces", {
				exact: true,
			})
			.check();

		// The verified study keeps the assessment provenance; the draft stays self-reported.
		await expect(evidenceSection).toContainText(verifiedSource);
		await expect(evidenceSection).not.toContainText(draftSource);

		// Seeded macro inputs are not officially score-eligible, so refusal must hold.
		await expect(page.getByText("Assessment unavailable")).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Assess evidence and calculate" }),
		).toBeDisabled();

		const [jsonDownload] = await Promise.all([
			page.waitForEvent("download"),
			page.getByRole("button", { name: "Export scenario (JSON)" }).click(),
		]);
		const scenario = JSON.parse(await readDownload(jsonDownload));
		expect(scenario.customerEvidence).toMatchObject({
			status: "verified",
			readStatus: "ok",
			source: verifiedSource,
		});
		expect(scenario.assessment.officialStatus).toBe("refused");
		expect(scenario.assessment.officialScores).toEqual([]);
		expect(scenario.assessment.officialRefusalCodes).toContain(
			"retail.reasonNotEligible",
		);
		expect(scenario.assessment.exploratoryWhatIfScores).toEqual([]);

		const [csvDownload] = await Promise.all([
			page.waitForEvent("download"),
			page.getByRole("button", { name: "Export scenario (CSV)" }).click(),
		]);
		const csvLines = (await readDownload(csvDownload)).split("\r\n");
		const header = csvLines[0].replace(/^\uFEFF/, "").split(",");
		expect(header.at(-1)).toBe("evidence_read_status");
		expect(csvLines[1].split(",").at(-1)).toBe("ok");
		expect(csvLines[1]).not.toContain(draftSource);
		expect(csvLines[1].split(",")).toContain(verifiedSource);

		const [briefDownload] = await Promise.all([
			page.waitForEvent("download"),
			page
				.getByRole("button", { name: "Export Executive Brief (.md)" })
				.click(),
		]);
		const brief = await readDownload(briefDownload);
		expect(brief).toContain(verifiedSource);
		expect(brief).not.toContain(draftSource);

		const [dossierDownload] = await Promise.all([
			page.waitForEvent("download"),
			page
				.getByRole("button", { name: "Export Market Entry Dossier (.json)" })
				.click(),
		]);
		const dossier = JSON.parse(await readDownload(dossierDownload));
		expect(dossier.layer2_needsWantsAndSegments.decisionScoring).toMatchObject({
			officialStatus: "refused",
			officialScores: [],
			evidenceReadStatus: "ok",
			customerEvidenceStatus: "verified",
		});
		expect(
			dossier.remainingDataGaps.some(
				(gap: { code: string }) => gap.code === "GAP_SURVEY_READ_UNAVAILABLE",
			),
		).toBe(false);
		// The dossier reads the full published set, not the scenario's strict subset.
		expect(
			dossier.layer2_needsWantsAndSegments.studies.map(
				(item: { code: string }) => item.code,
			),
		).toContain(code);

		// The advisory What-if path still renders and stays non-official.
		await page
			.getByRole("button", {
				name: "Exploratory weighted comparison (What-if)",
			})
			.click();
		const whatIf = page.getByRole("region", {
			name: "Exploratory contextual comparison — NOT an official score",
		});
		await expect(whatIf).toBeVisible();
		await expect(whatIf).toContainText("NOT an official score");
	} finally {
		if (studyId) {
			await request.patch(internalUrl, {
				headers: stewardHeaders,
				data: { studyId, publicationStatus: "retired" },
			});
		}
	}
});

test("a successful empty read is not reported as a failed read", async ({
	page,
	request,
}) => {
	const disposableUrl = requireDisposableDatabase();
	page.setDefaultTimeout(30_000);
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "en", url: baseUrl }]);

	const empty = await request.get(
		`${baseUrl}/api/decision/evidence?sector=retail`,
	);
	expect(empty.status()).toBe(200);
	const emptyBody = await empty.json();
	expect(emptyBody.data.reason).toBe("no_published_survey");
	expect(emptyBody.data.studies).toEqual([]);

	async function openDecisionWithSelection() {
		await page.goto(`${baseUrl}/decision`);
		const sector = page.getByRole("combobox", { name: "Sector", exact: true });
		await expect(async () => {
			await sector.selectOption("retail");
			await expect(page.getByText("34 provinces match.")).toBeVisible({
				timeout: 1_000,
			});
		}).toPass({ timeout: 20_000 });
		const places = page.getByRole("group", { name: "Provinces" });
		await selectProvince(places, "Hà Nội City");
		await selectProvince(places, "Hồ Chí Minh City");
	}

	const evidenceRegion = page.getByRole("region", {
		name: "Customer needs evidence",
	});
	const unavailable = evidenceRegion.getByText(
		"Customer needs evidence is temporarily unavailable.",
		{ exact: true },
	);
	const noStudy = evidenceRegion.getByText(
		"No customer needs study is available",
		{ exact: false },
	);

	await openDecisionWithSelection();
	await expect(noStudy).toBeVisible();
	await expect(unavailable).toHaveCount(0);
	await expect(
		page.getByRole("button", { name: "Assess evidence and calculate" }),
	).toBeDisabled();

	const sql = postgres(disposableUrl, { max: 1 });
	try {
		await sql.unsafe("begin");
		await sql.unsafe(
			"lock table market_entry.survey_studies in access exclusive mode",
		);
		const blocked = await request.get(
			`${baseUrl}/api/decision/evidence?sector=retail`,
		);
		expect(blocked.status()).toBe(503);
		expect(await blocked.json()).toEqual({
			error: "Customer needs evidence is temporarily unavailable.",
		});

		await openDecisionWithSelection();
		// One failure warning, not stacked banners.
		await expect(unavailable).toHaveCount(1);
		await expect(unavailable).toBeVisible();
		await expect(noStudy).toHaveCount(0);
		// The refusal list carries the explicit evidence-read reason too.
		await expect(
			page.getByRole("listitem").filter({
				hasText: "Customer needs evidence is temporarily unavailable.",
			}),
		).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Assess evidence and calculate" }),
		).toBeDisabled();
		await expect(page.getByText("Assessment unavailable")).toBeVisible();

		const [failedDownload] = await Promise.all([
			page.waitForEvent("download"),
			page.getByRole("button", { name: "Export scenario (JSON)" }).click(),
		]);
		const failedScenario = JSON.parse(await readDownload(failedDownload));
		expect(failedScenario.customerEvidence).toMatchObject({
			status: "unavailable",
			readStatus: "unavailable",
			source: null,
		});
		expect(failedScenario.assessment.officialStatus).toBe("refused");
		expect(failedScenario.assessment.officialScores).toEqual([]);

		const [failedDossierDownload] = await Promise.all([
			page.waitForEvent("download"),
			page
				.getByRole("button", { name: "Export Market Entry Dossier (.json)" })
				.click(),
		]);
		const failedDossier = JSON.parse(await readDownload(failedDossierDownload));
		expect(
			failedDossier.layer2_needsWantsAndSegments.decisionScoring,
		).toMatchObject({
			officialStatus: "refused",
			officialScores: [],
			evidenceReadStatus: "unavailable",
			customerEvidenceStatus: "unavailable",
		});
		expect(
			failedDossier.remainingDataGaps.map((gap: { code: string }) => gap.code),
		).toContain("GAP_SURVEY_READ_UNAVAILABLE");
		expect(
			failedDossier.remainingDataGaps.map((gap: { code: string }) => gap.code),
		).not.toContain("GAP_SURVEY_MISSING");
	} finally {
		try {
			await sql.unsafe("rollback");
		} catch {
			// The transaction may already be closed.
		}
		await sql.end({ timeout: 5 });
	}
});
