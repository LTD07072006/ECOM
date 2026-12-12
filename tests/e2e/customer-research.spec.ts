import { expect, type Page, test } from "@playwright/test";
import { SEED_CUSTOMER_RECORDS } from "../../src/features/customer-research/data";

const baseUrl = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const SURVEYS_API = /\/api\/customer-research\/surveys/;

type Rgb = [number, number, number];

const parseRgb = (value: string): Rgb => {
	const [r, g, b] =
		value
			.match(/\d+(\.\d+)?/g)
			?.slice(0, 3)
			.map(Number) ?? [];
	if (r === undefined || g === undefined || b === undefined) {
		throw new Error(`Unparseable colour: ${value}`);
	}
	return [r, g, b];
};

const luminance = ([r, g, b]: Rgb): number => {
	const channel = (value: number) => {
		const scaled = value / 255;
		return scaled <= 0.03928
			? scaled / 12.92
			: ((scaled + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};

const contrast = (foreground: string, background: string): number => {
	const [a, b] = [
		luminance(parseRgb(foreground)),
		luminance(parseRgb(background)),
	];
	return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

/** Composed colours of an element, walking up for a transparent background. */
async function composedColors(page: Page, selector: string) {
	const handle = page.locator(selector);
	await handle.waitFor();
	return handle.evaluate((node) => {
		const foreground = getComputedStyle(node).color;
		let current: HTMLElement | null = node as HTMLElement;
		let background = "rgba(0, 0, 0, 0)";
		while (current) {
			const candidate = getComputedStyle(current).backgroundColor;
			if (candidate && !/rgba\(0, 0, 0, 0\)|transparent/.test(candidate)) {
				background = candidate;
				break;
			}
			current = current.parentElement;
		}
		return { foreground, background };
	});
}

test("renders research data server-side without a post-hydration surveys fetch", async ({
	page,
	context,
	request,
}) => {
	await context.addCookies([
		{ name: "ecom_locale", value: "en", url: baseUrl },
	]);
	const published = await request.get(
		`${baseUrl}/api/customer-research/surveys`,
	);
	expect(published.ok()).toBe(true);
	const { data } = await published.json();
	expect(data.mode).toBe("database");

	// The browser cannot use the API for its first render.
	const surveyReads: string[] = [];
	await page.route(SURVEYS_API, async (route) => {
		if (route.request().method() === "GET") {
			surveyReads.push(route.request().url());
		}
		await route.fulfill({
			status: 503,
			contentType: "application/json",
			body: JSON.stringify({ error: "unavailable" }),
		});
	});

	await page.goto(`${baseUrl}/customer-research`);
	await page.waitForLoadState("networkidle");

	await expect(
		page.getByRole("heading", { name: "Customer Research & MIS", level: 1 }),
	).toBeVisible();
	const respondents = page.getByTestId("research-total-respondents");
	await expect(respondents).toBeVisible();
	await expect(respondents).not.toHaveText("0");
	await expect(page.getByTestId("research-status")).toContainText(
		`PostGIS · ${data.records.length} published records`,
	);
	await expect(page.getByTestId("research-retry")).toBeVisible();

	expect(surveyReads, "no surveys GET after hydration").toHaveLength(0);

	await page.getByTestId("research-retry").click();
	await expect.poll(() => surveyReads.length).toBe(1);
	await expect(page.getByTestId("research-retry")).toBeEnabled();
	await expect(page.getByTestId("research-status")).toContainText(
		"PostGIS read failed",
	);
	await expect(respondents).not.toHaveText("0");
	await expect(page.getByTestId("research-source-line")).toContainText(
		"PostGIS publication could not be verified",
	);
});

test("refreshes a restored research snapshot after a successful sync", async ({
	page,
	context,
	request,
}) => {
	await context.addCookies([
		{ name: "ecom_locale", value: "en", url: baseUrl },
	]);
	const initial = await request.get(`${baseUrl}/api/customer-research/surveys`);
	const { data } = await initial.json();
	const snapshot = (count: number) => `PostGIS · ${count} published records`;
	let reads = 0;
	let synced = false;
	await page.route(SURVEYS_API, async (route) => {
		if (route.request().method() === "POST") {
			synced = true;
			await route.fulfill({ status: 201, json: { data: { syncedCount: 1 } } });
		} else {
			reads += 1;
			await route.fulfill({
				json: {
					data: {
						mode: "database",
						records: synced
							? [
									...data.records,
									{ ...SEED_CUSTOMER_RECORDS[0], id: "sync-probe" },
								]
							: data.records,
					},
				},
			});
		}
	});
	await page.goto(`${baseUrl}/customer-research`);
	const status = page.getByTestId("research-status");
	await expect(status).toContainText(snapshot(data.records.length));
	await page
		.getByRole("button", { name: "Sync to PostGIS & /decision" })
		.click();
	await expect(status).toContainText(snapshot(data.records.length + 1));
	await page
		.getByRole("link", { name: "Inspect evidence on /decision →" })
		.click();
	await expect(
		page.getByRole("heading", { name: "Explore a retail market" }),
	).toBeVisible();
	await page.goBack();
	await expect(status).toContainText(snapshot(data.records.length + 1));
	await page.goForward();
	await expect(
		page.getByRole("heading", { name: "Explore a retail market" }),
	).toBeVisible();
	await page.goBack();
	await expect(status).toContainText(snapshot(data.records.length + 1));
	expect(reads).toBe(3);
});

test("keeps the assistant call to action legible in every state", async ({
	page,
	context,
}) => {
	await context.addCookies([
		{ name: "ecom_locale", value: "en", url: baseUrl },
	]);
	await page.goto(`${baseUrl}/customer-research`);
	const cta = page.getByTestId("research-ai");
	await expect(cta).toBeVisible();

	const enabled = await composedColors(page, '[data-testid="research-ai"]');
	expect(
		contrast(enabled.foreground, enabled.background),
		"enabled CTA contrast",
	).toBeGreaterThanOrEqual(4.5);

	// Filters that match nothing disable the control; it must still be readable.
	await page.getByLabel("Keyword (pain point, segment…)").fill("zzz-no-match");
	await expect(cta).toBeDisabled();
	await expect(page.getByTestId("research-empty")).toBeVisible();
	const disabled = await composedColors(page, '[data-testid="research-ai"]');
	expect(
		contrast(disabled.foreground, disabled.background),
		"disabled CTA contrast",
	).toBeGreaterThanOrEqual(4.5);
});
