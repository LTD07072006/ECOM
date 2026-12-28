import { expect, type Page, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

/**
 * Every public national route now forwards to its Huế tab. `heading` is the
 * Huế screen's own h1, so a redirect that lands on the right screen but the
 * wrong tab fails here.
 */
const retired = [
	{
		from: "/customer-research",
		to: "/hue/customers",
		heading: "Khách hàng và cạnh tranh",
	},
	{ from: "/decision", to: "/hue/compare", heading: "So sánh mặt bằng" },
	{ from: "/investor-guide", to: "/hue/atlas", heading: "Chọn địa bàn" },
	{
		from: "/site-visit",
		to: "/hue/fieldwork",
		heading: "Đường tiếp cận và thực địa",
	},
] as const;

/** Queries the retired screens used to read; none may survive the hop. */
const retiredQueries = [
	{
		from: "/customer-research?sector=logistics&q=cold-chain",
		to: "/hue/customers",
	},
	{ from: "/decision?sector=retail&keep=1", to: "/hue/compare" },
	{ from: "/investor-guide?track=licensing&lang=vi", to: "/hue/atlas" },
	{
		from: "/site-visit?label=Test%20site&lng=105.8&lat=21&stops=Hoa%20Lac",
		to: "/hue/fieldwork",
	},
];

/** Dead-end targets: the four retired screens that are no longer destinations. */
const legacyHrefs = [
	"/customer-research",
	"/decision",
	"/site-visit",
	"/investor-guide",
];
/** The retired "Nationwide" group and its old home label. */
const legacyLabels = [
	"Provincial Map",
	"Customer research",
	"Site visit & logistics",
	"Investor Guide",
];

async function englishLocale(page: Page) {
	await page
		.context()
		.addCookies([{ name: "ecom_locale", value: "en", url: base }]);
}

test("both Huế home URLs render directly and preserve shared queries", async ({
	page,
}) => {
	for (const path of ["/", "/hue"]) {
		const url = new URL(path + "?lang=vi&compare=19789,19753", base);
		const response = await page.goto(url.href);
		expect(response?.status()).toBe(200);
		expect(response?.request().redirectedFrom()).toBeNull();
		await expect(page.locator("main h1")).toHaveText("Thị trường TP. Huế");
		await expect(page).toHaveURL(url.href);
	}
});

test("each retired national route answers with a redirect to its Huế tab", async ({
	request,
}) => {
	for (const { from, to } of retired) {
		const response = await request.get(`${base}${from}`, {
			maxRedirects: 0,
		});
		expect(response.status(), `${from} redirects`).toBeGreaterThanOrEqual(300);
		expect(response.status(), `${from} redirects`).toBeLessThan(400);
		const location = response.headers().location;
		expect(location, `${from} sends a Location`).toBeTruthy();
		const target = new URL(location ?? "", base);
		expect(target.pathname, `${from} lands on ${to}`).toBe(to);
		expect(target.search, `${from} drops its query`).toBe("");
	}
});

test("a retired query never reaches the Huế tab it forwards to", async ({
	request,
}) => {
	for (const { from, to } of retiredQueries) {
		const response = await request.get(`${base}${from}`, {
			maxRedirects: 0,
		});
		expect(response.status(), from).toBeGreaterThanOrEqual(300);
		const target = new URL(response.headers().location ?? "", base);
		expect(target.pathname, from).toBe(to);
		expect(target.search, `${from} keeps no query`).toBe("");

		// Following the hop must not resurrect the query either.
		const followed = await request.get(`${base}${from}`);
		expect(followed.status()).toBe(200);
		const landed = new URL(followed.url());
		expect(landed.pathname).toBe(to);
		expect(landed.search).toBe("");
	}
});

test("the browser lands on the named Huế screen with its own heading", async ({
	page,
}) => {
	test.setTimeout(120000);
	for (const { from, to, heading } of retired) {
		await page.goto(new URL(from, base).href);
		await expect(page).toHaveURL((url) => url.pathname === to);
		await expect(page).toHaveURL((url) => url.search === "");
		await expect(page.locator("main h1")).toHaveText(heading, {
			timeout: 30000,
		});
	}
});

test("the public header offers the six Huế tabs and no retired national link", async ({
	page,
}) => {
	await englishLocale(page);
	for (const width of [1366, 390]) {
		await page.setViewportSize({ width, height: 900 });
		await page.goto(`${base}/hue/atlas`);
		await expect(page.locator("main h1")).toHaveText("Choose an area", {
			timeout: 30000,
		});
		const scope = width < 1000 ? ".site-nav-disclosure" : ".site-nav--bar";
		if (width < 1000) await page.locator(`${scope} summary`).click();
		for (const href of [
			"/hue/atlas",
			"/hue",
			"/hue/customers",
			"/hue/compare",
			"/hue/fieldwork",
			"/hue/heritage",
		])
			await expect(
				page.locator(`header ${scope} a[href="${href}"]`),
				`${width}px keeps ${href}`,
			).toHaveCount(1);
		// The legacy "Nationwide" group is gone, not merely unlinked from one bar.
		for (const href of legacyHrefs)
			await expect(
				page.locator(`header a[href="${href}"]`),
				`${width}px drops ${href}`,
			).toHaveCount(0);
		for (const label of legacyLabels)
			await expect(
				page.locator("header").getByRole("link", { name: label, exact: true }),
				`${width}px drops the ${label} link`,
			).toHaveCount(0);
	}
});

test("preserved pages still answer 200 and keep their own query", async ({
	request,
}) => {
	for (const path of [
		"/credits",
		"/privacy/inquiries",
		"/inquiries/status",
		"/inquiries/status?ref=INQ-2026-1A2B3C4D",
	]) {
		const response = await request.get(`${base}${path}`, {
			maxRedirects: 0,
		});
		expect(response.status(), path).toBe(200);
		expect(response.headers().location, path).toBeUndefined();
	}
	const status = await request.get(
		`${base}/inquiries/status?ref=INQ-2026-1A2B3C4D`,
	);
	expect(new URL(status.url()).search).toBe("?ref=INQ-2026-1A2B3C4D");
});
