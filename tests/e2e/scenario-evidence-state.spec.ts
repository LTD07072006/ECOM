import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import postgres from "postgres";

const baseUrl = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const databaseUrl = process.env.DATABASE_URL;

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
		await expect(places.locator("input:checked")).toHaveCount(0);
		await selectProvince(places, "Hà Nội City");
		await selectProvince(places, "Hồ Chí Minh City");
		await expect(places.locator("input:checked")).toHaveCount(2);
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

	// Start the unavailable case without the selection saved by the empty case.
	await page.evaluate(() =>
		localStorage.removeItem("ecom:decision-scenario:v1"),
	);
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
			page.getByRole("button", { name: "Export dossier (.json)" }).click(),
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
