import { expect, test } from "@playwright/test";

const baseUrl = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

// Real catalogue stops: the route endpoint validates destination coordinates.
const catalogueStops = {
	HAN: [105.806999, 21.221201],
	HPH: [106.724315, 20.817428],
	DAD: [108.198997, 16.0439],
} as const;

function itineraryUrl(codes: Array<keyof typeof catalogueStops>): string {
	const stops = codes.map((code) => [code, ...catalogueStops[code]]);
	return `${baseUrl}/site-visit?stops=${encodeURIComponent(JSON.stringify(stops))}`;
}

function liveRouteBody(origin: number[], destination: number[]) {
	return {
		data: {
			mode: "live",
			distanceMeters: 18_000,
			durationSeconds: 1800,
			provider: "test-router",
			fallback: false,
			calculatedOn: "2026-01-02T03:04:05.000Z",
			disclaimer: "advisory",
			geometry: { type: "LineString", coordinates: [origin, destination] },
		},
	};
}

test.describe("site visit logistics workspace", () => {
	test("loads as an isolated tab with accessible controls and attribution", async ({
		page,
	}) => {
		const response = await page.goto(`${baseUrl}/site-visit`);
		expect(response?.status()).toBe(200);
		await expect(page.locator("#site-visit-main")).toBeVisible();
		await expect(
			page.getByLabel(/route destination|điểm đến tính tuyến/i),
		).toBeVisible();
		// The credit names the basemap actually drawing and links to the licences.
		const credit = page.locator(
			".site-visit-map-bar [data-map-attribution]:not([data-map-attribution='none'])",
		);
		await expect(credit).toContainText("OpenStreetMap");
		await expect(credit).not.toContainText("Powered by WeMap");
		await expect(credit.getByRole("link", { name: "Credits" })).toHaveAttribute(
			"href",
			"/credits",
		);
		await expect(page.locator(".province-map")).toHaveCount(0);
		const canvas = page.locator(".site-visit-map canvas");
		await expect(canvas).toBeVisible();
		expect((await canvas.boundingBox())?.height).toBeGreaterThanOrEqual(300);
	});

	test("validates context endpoint and accepts itinerary sharing state", async ({
		page,
		request,
	}) => {
		const context = await request.get(
			`${baseUrl}/api/site-visit/context?lng=105.5294&lat=21.0042`,
		);
		expect(context.status()).toBe(200);
		const body = await context.json();
		expect(body.data.features.length).toBeGreaterThan(0);

		await page.goto(
			`${baseUrl}/site-visit?stops=Hoa%20Lac%7C105.5294%7C21.0042`,
		);
		await expect(
			page.getByRole("heading", { name: /itinerary|lộ trình/i }),
		).toBeVisible();
	});

	test("shows logistics network controls after selecting a candidate", async ({
		page,
	}) => {
		await page.goto(`${baseUrl}/site-visit?label=Test%20site&lng=105.8&lat=21`);
		await expect(
			page.getByRole("heading", { name: /connections from this site/i }),
		).toBeVisible();
		await expect(page.getByText(/0\/20/)).toBeVisible();
		await expect(
			page.getByRole("button", { name: /calculate logistics network/i }),
		).toBeDisabled();
	});

	test("restores and updates a shared pinned location from the map", async ({
		page,
	}) => {
		await page.goto(
			`${baseUrl}/site-visit?label=Shared%20site&lng=105.8&lat=21`,
		);
		await expect(page.locator(".site-visit-candidate-marker")).toBeVisible();
		await expect(page.locator(".site-visit-map-hint")).toContainText(/click/i);

		const marker = page.locator(".site-visit-candidate-marker");
		const markerBox = await marker.boundingBox();
		expect(markerBox).not.toBeNull();
		if (!markerBox) return;
		await page.mouse.move(
			markerBox.x + markerBox.width / 2,
			markerBox.y + markerBox.height / 2,
		);
		await page.mouse.down();
		await page.mouse.move(markerBox.x + 36, markerBox.y + 24);
		await page.mouse.up();
		const movedUrl = new URL(page.url());
		expect(movedUrl.searchParams.get("label")).toBe("Shared site");
		expect(Number(movedUrl.searchParams.get("lng"))).toBeCloseTo(105.8, 1);
		expect(Number(movedUrl.searchParams.get("lat"))).toBeCloseTo(21, 1);

		const canvas = page.locator(".site-visit-map canvas");
		const canvasBox = await canvas.boundingBox();
		expect(canvasBox).not.toBeNull();
		if (!canvasBox) return;
		await page.getByRole("button", { name: "Clear all" }).click();
		await expect(
			page.getByRole("checkbox", { name: /Airports/ }),
		).not.toBeChecked();
		await page.evaluate(
			() =>
				new Promise<void>((resolve) =>
					requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
				),
		);
		await canvas.click({
			position: {
				x: canvasBox.width * 0.8,
				y: canvasBox.height * 0.5,
			},
		});
		await expect(
			page.getByText("Pinned location", { exact: true }),
		).toBeVisible();
		expect(new URL(page.url()).searchParams.get("label")).toBe(
			"Pinned location",
		);
	});

	test("selecting a calculated logistics row updates the map selection state", async ({
		page,
	}) => {
		await page.route("**/api/site-visit/route**", async (route) => {
			const requestUrl = new URL(route.request().url());
			const longitude = Number(requestUrl.searchParams.get("lng"));
			const latitude = Number(requestUrl.searchParams.get("lat"));
			await route.fulfill({
				json: {
					data: {
						mode: "live",
						distanceMeters: 18_000,
						durationSeconds: 1_800,
						provider: "test-router",
						fallback: false,
						geometry: {
							type: "LineString",
							coordinates: [
								[longitude, latitude],
								[longitude + 0.1, latitude + 0.1],
							],
						},
					},
				},
			});
		});
		await page.goto(`${baseUrl}/site-visit?label=Test%20site&lng=105.8&lat=21`);
		const network = page.getByRole("region", {
			name: "Connections from this site",
		});
		await network.getByRole("checkbox").first().check();
		await network
			.getByRole("button", { name: "Calculate logistics network" })
			.click();
		const rowLink = page.locator(".site-visit-matrix-link").first();
		await expect(rowLink).toBeVisible();
		const destinationCode = await rowLink.getAttribute("data-destination-code");
		expect(destinationCode).toBeTruthy();
		await rowLink.click();
		await expect(rowLink).toHaveAttribute("aria-current", "true");
		await expect(page.locator(".site-visit-map")).toHaveAttribute(
			"data-selected-destination",
			destinationCode ?? "",
		);
	});

	test("changing network destinations cancels an outdated calculation", async ({
		page,
	}) => {
		let releaseResponse = () => {};
		const held = new Promise<void>((resolve) => {
			releaseResponse = resolve;
		});
		await page.route("**/api/site-visit/route?*", async (route) => {
			await held;
			await route.fulfill({
				json: {
					data: {
						mode: "baseline",
						distanceMeters: 1000,
						durationSeconds: 60,
						provider: "dated-baseline",
						fallback: true,
					},
				},
			});
		});
		try {
			await page.goto(
				`${baseUrl}/site-visit?label=Test%20site&lng=105.8&lat=21`,
			);
			const network = page.getByRole("region", {
				name: "Connections from this site",
			});
			const destination = network.getByRole("checkbox").first();
			await destination.check();
			await Promise.all([
				page.waitForRequest(
					(request) =>
						new URL(request.url()).pathname === "/api/site-visit/route",
				),
				network
					.getByRole("button", { name: "Calculate logistics network" })
					.click(),
			]);
			await destination.uncheck();
			await expect(
				network.getByRole("button", { name: "Calculate logistics network" }),
			).toBeDisabled();
			await expect(
				network.getByText("0 baseline", { exact: true }),
			).toBeVisible();
		} finally {
			releaseResponse();
		}
	});

	test("delayed route cannot appear after reorder", async ({ page }) => {
		let releaseResponse = () => {};
		const held = new Promise<void>((resolve) => {
			releaseResponse = resolve;
		});
		const posts: Array<{ origin: number[]; destinationId: string }> = [];
		await page.route("**/api/site-visit/route**", async (route) => {
			const request = route.request();
			if (request.method() !== "POST") return route.continue();
			const body = request.postDataJSON() as {
				origin: number[];
				destination: number[];
				destinationId: string;
			};
			posts.push(body);
			await held;
			await route.fulfill({
				json: liveRouteBody(body.origin, body.destination),
			});
		});
		try {
			await page.goto(itineraryUrl(["HAN", "HPH"]));
			const rows = page.locator(".site-visit-stops li");
			const calculate = page.getByRole("button", {
				name: "Calculate itinerary legs",
			});
			await calculate.click();
			await expect.poll(() => posts.length).toBe(1);
			expect(posts[0]?.destinationId).toBe("HPH");
			await rows.nth(0).getByRole("button", { name: "Move stop down" }).click();
			releaseResponse();
			await expect(calculate).toBeEnabled();
			// The reversed pair was never requested: no stale provider, distance or duration.
			await expect(rows.nth(1)).toContainText("Route not yet calculated");
			await expect(rows.nth(1)).not.toContainText("test-router");
			await expect(page.locator("#site-visit-main")).not.toContainText(
				"test-router",
			);
			await expect(page.locator(".site-visit-itinerary-summary")).toContainText(
				"0 km · 0 min",
			);
		} finally {
			releaseResponse();
		}
	});

	test("growing itinerary reuses a measured leg", async ({ page }) => {
		const posts: Array<{
			origin: number[];
			destination: number[];
			destinationId: string;
		}> = [];
		await page.route("**/api/site-visit/route**", async (route) => {
			const request = route.request();
			if (request.method() !== "POST") return route.continue();
			const body = request.postDataJSON() as {
				origin: number[];
				destination: number[];
				destinationId: string;
			};
			posts.push(body);
			await route.fulfill({
				json: liveRouteBody(body.origin, body.destination),
			});
		});
		await page.goto(
			`${itineraryUrl(["HAN", "HPH"])}&label=Test%20site&lng=105.5&lat=21&destination=DAD`,
		);
		const rows = page.locator(".site-visit-stops li");
		const calculate = page.getByRole("button", {
			name: "Calculate itinerary legs",
		});
		await calculate.click();
		await expect(rows.nth(1)).toContainText("test-router");
		const measuredDetail = rows.nth(1).locator("small");
		const measuredLeg = await measuredDetail.innerText();
		expect(posts.length).toBe(1);

		await page.getByRole("button", { name: "Add visit stop" }).click();
		await expect(rows).toHaveCount(3);
		await calculate.click();
		await expect(rows.nth(2)).toContainText("test-router");
		// Only the new B→C leg is requested; the measured A→B leg is reused as-is.
		expect(posts.length).toBe(2);
		expect(posts.at(-1)?.destinationId).toBe("DAD");
		expect(posts.at(-1)?.origin).toEqual([106.724315, 20.817428]);
		// Status and measurement time of the reused leg are untouched.
		await expect(measuredDetail).toHaveText(measuredLeg);
		await expect(measuredDetail).toHaveAttribute("data-leg-status", "live");
	});

	test("baseline and unavailable legs stay distinct", async ({ page }) => {
		await page.route("**/api/site-visit/route**", async (route) => {
			const request = route.request();
			if (request.method() !== "POST") return route.continue();
			const body = request.postDataJSON() as {
				origin: number[];
				destination: number[];
				destinationId: string;
			};
			if (body.destinationId === "HPH") {
				await route.fulfill({
					json: {
						data: {
							mode: "baseline",
							distanceMeters: 12_000,
							durationSeconds: 900,
							provider: "dated-baseline",
							fallback: true,
							observedOn: "2026-01-01",
							sourceUrl: "https://example.test/baseline",
							calculatedOn: "2026-02-02T00:00:00.000Z",
							disclaimer: "advisory",
							geometry: {
								type: "LineString",
								coordinates: [body.origin, body.destination],
							},
						},
					},
				});
				return;
			}
			await route.fulfill({
				json: {
					data: {
						mode: "unavailable",
						distanceMeters: 0,
						durationSeconds: 0,
						provider: "none",
						fallback: false,
						calculatedOn: "2026-02-02T00:00:00.000Z",
						disclaimer: "advisory",
						geometry: {
							type: "LineString",
							coordinates: [body.origin, body.destination],
						},
					},
				},
			});
		});
		await page.goto(itineraryUrl(["HAN", "HPH", "DAD"]));
		await page
			.getByRole("button", { name: "Calculate itinerary legs" })
			.click();
		const rows = page.locator(".site-visit-stops li");
		await expect(rows.nth(1)).toContainText("Fallback baseline");
		await expect(rows.nth(1)).toContainText("2026-01-01");
		await expect(
			rows.nth(1).getByRole("link", { name: "View source" }),
		).toHaveAttribute("href", "https://example.test/baseline");
		await expect(rows.nth(2)).toContainText("Unavailable");
		// Totals count the baseline only; the unavailable leg contributes nothing.
		await expect(page.locator(".site-visit-itinerary-summary")).toContainText(
			"12 km · 15 min",
		);
		await expect(page.locator(".site-visit-itinerary-summary")).toContainText(
			"1 unavailable legs",
		);
		// Structural guard: itinerary legs never reach the single-route/map geometry path.
		await expect(page.locator(".site-visit-route-result")).toHaveCount(0);
		await expect(page.locator("#site-visit-main")).not.toContainText(
			"dated-baseline",
		);
	});
});
