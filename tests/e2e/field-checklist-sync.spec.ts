import { type Page, expect, test } from "@playwright/test";

const baseUrl = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const projectId = "11111111-1111-4111-8111-111111111111";
const surveyA = "22222222-2222-4222-8222-222222222222";
const surveyB = "33333333-3333-4333-8333-333333333333";
const surveyC = "55555555-5555-4555-8555-555555555555";
const containerLabel = "Đường vào cho xe container 40 feet";
const roadWidthLabel = "Bề rộng mặt đường tiếp cận (m)";
const ackJson = { data: { saved: true } };
const rejection = { status: 400, json: { error: "Invalid checklist." } };
const rejectedCopy = "Chưa đồng bộ: Invalid checklist.";

type Status = "Đạt" | "Có vấn đề" | "Không áp dụng";
type Items = Record<string, { status?: string | null }>;
type ChecklistResponse = { status: number; json: unknown };

type Sink = {
	gets: string[];
	puts: { surveyId: string; items: Items }[];
	payloads: Map<string, Items>;
	/** Holds the checklist GET for one survey until the returned function runs. */
	hold: (surveyId: string) => () => void;
	/** Answers the index-th checklist PUT that is waiting on the wire. */
	respond: (index: number, response: ChecklistResponse) => void;
	firstUnanswered: () => number;
	releaseAll: () => void;
};

function checklistSink(): Sink {
	const gets: string[] = [];
	const puts: { surveyId: string; items: Items }[] = [];
	const responses: ((response: ChecklistResponse) => void)[] = [];
	const answered = new Set<number>();
	const gates = new Map<string, Promise<void>>();
	const payloads = new Map<string, Items>();

	const sink: Sink = {
		gets,
		puts,
		payloads,
		hold: (surveyId) => {
			let open = () => {};
			gates.set(
				surveyId,
				new Promise<void>((resolve) => {
					open = resolve;
				}),
			);
			return () => open();
		},
		respond: (index, response) => {
			if (answered.has(index)) return;
			const resolve = responses[index];
			if (!resolve) throw new Error(`No checklist PUT pending at ${index}.`);
			answered.add(index);
			resolve(response);
		},
		firstUnanswered: () =>
			responses.findIndex((_, index) => !answered.has(index)),
		releaseAll: () => {
			responses.forEach((resolve, index) => {
				if (answered.has(index)) return;
				answered.add(index);
				resolve({ status: 500, json: { error: "test teardown" } });
			});
		},
	};
	sinkState.set(sink, { responses, gates });
	return sink;
}

type Harness = Sink & { install: () => Promise<void> };

/** Routes for one page; pass an existing sink to share controls across tabs. */
function harness(page: Page, sink: Sink = checklistSink()): Harness {
	return {
		...sink,
		install: async () => {
			await page.route(`**/api/projects/${projectId}/surveys`, (route) =>
				route.fulfill({
					json: {
						data: [
							{
								id: surveyA,
								projectId,
								scheduledFor: "2026-01-05T01:00:00.000Z",
								candidateName: "Ứng viên A",
							},
							{
								id: surveyB,
								projectId,
								scheduledFor: "2026-01-06T01:00:00.000Z",
								candidateName: "Ứng viên B",
							},
						],
					},
				}),
			);
			await page.route(
				`**/api/projects/${projectId}/surveys/*/checklist`,
				async (route) => {
					const path = new URL(route.request().url()).pathname;
					const surveyId = path.split("/").at(-2) ?? "";
					if (route.request().method() === "PUT") {
						const body = route.request().postDataJSON() as { items: Items };
						sink.puts.push({ surveyId, items: body.items });
						const index = sink.puts.length - 1;
						const response = await new Promise<ChecklistResponse>((resolve) => {
							sinkResponses(sink)[index] = resolve;
						});
						await route
							.fulfill({ status: response.status, json: response.json })
							.catch(() => {});
						return;
					}
					sink.gets.push(surveyId);
					await sinkGates(sink).get(surveyId);
					await route
						.fulfill({
							json: {
								data: {
									items: sink.payloads.get(surveyId) ?? {},
									updatedBy: null,
									updatedAt: null,
								},
							},
						})
						.catch(() => {});
				},
			);
		},
	};
}

// The sink closes over its own route bookkeeping; keep it reachable per sink.
const sinkState = new WeakMap<
	Sink,
	{
		responses: ((response: ChecklistResponse) => void)[];
		gates: Map<string, Promise<void>>;
	}
>();

function sinkResponses(sink: Sink) {
	return sinkState.get(sink)?.responses ?? [];
}

function sinkGates(sink: Sink) {
	return sinkState.get(sink)?.gates ?? new Map<string, Promise<void>>();
}

const fieldset = (page: Page, label: string) =>
	page.locator("fieldset.field-item").filter({ hasText: label });

async function choose(page: Page, label: string, status: Status) {
	await fieldset(page, label)
		.getByRole("radio", { name: status, exact: true })
		.click();
}

async function seed(
	page: Page,
	records: Record<string, unknown>[],
	locals: { key: string; value: unknown }[] = [],
) {
	await page.goto(`${baseUrl}/api/health`);
	await page.evaluate(
		async ({ records, locals }) => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open("ecom-field", 1);
				request.onupgradeneeded = () => {
					if (!request.result.objectStoreNames.contains("outbox"))
						request.result.createObjectStore("outbox", { keyPath: "id" });
				};
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			await new Promise<void>((resolve, reject) => {
				const tx = db.transaction("outbox", "readwrite");
				const store = tx.objectStore("outbox");
				for (const raw of records) {
					const record: Record<string, unknown> = { ...raw };
					if (Array.isArray(record.bytes)) {
						record.blob = new Blob([new Uint8Array(record.bytes as number[])], {
							type: "image/jpeg",
						});
						delete record.bytes;
					}
					store.put(record);
				}
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
			});
			db.close();
			for (const local of locals)
				localStorage.setItem(local.key, JSON.stringify(local.value));
		},
		{ records, locals },
	);
}

/** Raw IndexedDB outbox rows (photo blobs are summarized, never transferred). */
async function records(page: Page) {
	return page.evaluate<Record<string, unknown>[]>(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open("ecom-field", 1);
			request.onupgradeneeded = () => {
				if (!request.result.objectStoreNames.contains("outbox"))
					request.result.createObjectStore("outbox", { keyPath: "id" });
			};
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		const all = await new Promise<Record<string, unknown>[]>(
			(resolve, reject) => {
				const request = db
					.transaction("outbox", "readonly")
					.objectStore("outbox")
					.getAll();
				request.onsuccess = () =>
					resolve(request.result as Record<string, unknown>[]);
				request.onerror = () => reject(request.error);
			},
		);
		db.close();
		return all.map((row) => ({
			...row,
			blob: row.blob ? "blob" : undefined,
		}));
	});
}

async function checklistRows(page: Page, surveyId: string) {
	return (await records(page)).filter(
		(row) => row.surveyId === surveyId && row.kind !== "photo",
	);
}

/** Acknowledge queued saves until the controlled harness has nothing pending. */
async function drainAcks(sink: Sink, page: Page, attempts = 4) {
	for (let guard = 0; guard < attempts; guard += 1) {
		const index = sink.firstUnanswered();
		if (index < 0) return;
		sink.respond(index, { status: 200, json: ackJson });
		await page.waitForTimeout(60);
	}
}

test("checklist reload preserves a newer draft after delayed acknowledgement", async ({
	page,
}) => {
	const legacy = { container_access: { status: "ok" } };
	await seed(
		page,
		[
			{
				kind: "checklist",
				id: `checklist-${surveyA}`,
				projectId,
				surveyId: surveyA,
				items: legacy,
			},
		],
		[
			{ key: `ecom-field-checklist-${surveyA}`, value: legacy },
			{
				key: `ecom-field-surveys-${projectId}`,
				value: [
					{
						id: surveyA,
						projectId,
						scheduledFor: "2026-01-05T01:00:00.000Z",
						candidateName: "Ứng viên A",
					},
					{
						id: surveyB,
						projectId,
						scheduledFor: "2026-01-06T01:00:00.000Z",
						candidateName: "Ứng viên B",
					},
				],
			},
		],
	);
	const sync = harness(page);
	await sync.install();
	await page.goto(`${baseUrl}/field/${projectId}`);
	// The real service worker must register and control the field shell.
	await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
	await expect
		.poll(() =>
			page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
		)
		.toBe(true);

	await page.getByLabel("Lịch khảo sát").selectOption(surveyA);
	await expect(
		fieldset(page, containerLabel).getByRole("radio", {
			name: "Đạt",
			exact: true,
		}),
	).toBeChecked();
	// The legacy pending draft moved into the new record instead of being dropped.
	await expect
		.poll(async () => JSON.stringify(await checklistRows(page, surveyA)))
		.toContain('"container_access"');
	expect((await checklistRows(page, surveyA)).length).toBeGreaterThan(0);

	// Deterministic trigger: the migrated pending draft is what goes on the wire.
	await page.evaluate(() => {
		window.dispatchEvent(new Event("online"));
	});
	await expect.poll(() => sync.puts.length).toBe(1);
	expect(sync.puts[0].surveyId).toBe(surveyA);
	expect(sync.puts[0].items.container_access?.status).toBe("ok");

	// A newer revision is persisted while the older send is still in flight.
	await choose(page, containerLabel, "Có vấn đề");
	await expect
		.poll(async () => JSON.stringify(await checklistRows(page, surveyA)))
		.toContain('"issue"');
	await choose(page, roadWidthLabel, "Đạt");
	await expect
		.poll(async () => JSON.stringify(await checklistRows(page, surveyA)))
		.toContain('"road_width"');
	expect(sync.puts.length).toBe(1);

	sync.respond(0, { status: 200, json: ackJson });
	await expect.poll(() => sync.puts.length).toBe(2);
	expect(sync.puts[1].items.road_width?.status).toBe("ok");
	expect(sync.puts[1].items.container_access?.status).toBe("issue");
	// The acknowledgement keeps the confirmed copy and must not delete the draft.
	expect(JSON.stringify(await checklistRows(page, surveyA))).toContain(
		'"road_width"',
	);

	// Cold reload with every server read failing: the draft must come from IDB.
	// (The unchanged service-worker shell cache is verified separately; see the
	// lane receipt for the offline-shell finding.)
	await page.route("**/api/**", (route) => route.abort());
	await page.reload();
	await expect(page.getByLabel("Lịch khảo sát")).toBeVisible();
	await page.getByLabel("Lịch khảo sát").selectOption(surveyA);
	await expect(
		fieldset(page, roadWidthLabel).getByRole("radio", {
			name: "Đạt",
			exact: true,
		}),
	).toBeChecked();
	await expect(
		fieldset(page, containerLabel).getByRole("radio", {
			name: "Có vấn đề",
			exact: true,
		}),
	).toBeChecked();
	expect(JSON.stringify(await checklistRows(page, surveyA))).toContain(
		'"road_width"',
	);
	sync.releaseAll();
});

test("switching surveys fences delayed loads and saves", async ({ page }) => {
	const sync = harness(page);
	sync.payloads.set(surveyA, { container_access: { status: "issue" } });
	sync.payloads.set(surveyB, { container_access: { status: "ok" } });
	await sync.install();

	// A's read is held while the user starts a save, then leaves for B.
	const releaseA = sync.hold(surveyA);
	await page.goto(`${baseUrl}/field/${projectId}`);
	await page.getByLabel("Lịch khảo sát").selectOption(surveyA);
	await expect.poll(() => sync.gets.length).toBe(1);
	await choose(page, containerLabel, "Có vấn đề");
	await expect.poll(() => sync.puts.length).toBe(1);
	await page.getByLabel("Lịch khảo sát").selectOption(surveyB);
	releaseA();
	await expect(
		fieldset(page, containerLabel).getByRole("radio", {
			name: "Đạt",
			exact: true,
		}),
	).toBeChecked();
	await expect(
		fieldset(page, containerLabel).getByRole("radio", {
			name: "Có vấn đề",
			exact: true,
		}),
	).not.toBeChecked();
	expect(sync.puts.every((put) => put.surveyId === surveyA)).toBe(true);

	// A's late permanent rejection must never label B or reach B's key.
	sync.respond(0, rejection);
	await page.waitForTimeout(250);
	await expect(page.getByText(rejectedCopy)).toHaveCount(0);
	expect(sync.puts.every((put) => put.surveyId === surveyA)).toBe(true);

	// Rapid edits on B keep both patches and never derive from A's answers.
	await choose(page, containerLabel, "Không áp dụng");
	await choose(page, roadWidthLabel, "Đạt");
	await expect
		.poll(async () => JSON.stringify(await checklistRows(page, surveyB)))
		.toContain('"road_width"');
	const draftB = JSON.stringify(await checklistRows(page, surveyB));
	expect(draftB).toContain('"na"');
	expect(draftB).not.toContain('"issue"');
	await drainAcks(sync, page);
	const bPuts = sync.puts.filter((put) => put.surveyId === surveyB);
	expect(bPuts.length).toBeGreaterThan(0);
	const lastB = JSON.stringify(bPuts.at(-1)?.items ?? {});
	expect(lastB).toContain('"na"');
	expect(lastB).toContain('"road_width"');
	expect(
		bPuts.every((put) => !JSON.stringify(put.items).includes('"issue"')),
	).toBe(true);

	// A keeps its own rejection locally; B never shows A's banner.
	await page.getByLabel("Lịch khảo sát").selectOption(surveyA);
	await expect(page.getByText(rejectedCopy)).toBeVisible();
	await page.getByLabel("Lịch khảo sát").selectOption(surveyB);
	await expect(page.getByText(rejectedCopy)).toHaveCount(0);
	sync.releaseAll();
});

test("permanent rejection is visible and recoverable", async ({ page }) => {
	const sync = harness(page);
	await sync.install();
	await page.goto(`${baseUrl}/field/${projectId}`);
	await page.getByLabel("Lịch khảo sát").selectOption(surveyA);

	await choose(page, containerLabel, "Có vấn đề");
	await expect.poll(() => sync.puts.length).toBe(1);
	sync.respond(0, rejection);
	await expect(page.getByText(rejectedCopy)).toBeVisible();

	// The rejection is local and survives a cold load without a retry.
	await page.reload();
	await page.getByLabel("Lịch khảo sát").selectOption(surveyA);
	await expect(page.getByText(rejectedCopy)).toBeVisible();
	await page.evaluate(() => {
		window.dispatchEvent(new Event("online"));
	});
	// Negative assertion: a rejected revision is never resent automatically.
	await page.waitForTimeout(400);
	expect(sync.puts.length).toBe(1);

	// Correcting the rejected fields sends a new revision; the rejection clears.
	await choose(page, roadWidthLabel, "Đạt");
	await expect.poll(() => sync.puts.length).toBe(2);
	expect(sync.puts[1].items.container_access?.status).toBe("issue");
	expect(sync.puts[1].items.road_width?.status).toBe("ok");
	sync.respond(1, { status: 200, json: ackJson });
	await expect(page.getByText(rejectedCopy)).toHaveCount(0);

	// A second rejection can be discarded, revealing the last confirmed checklist.
	await choose(page, containerLabel, "Đạt");
	await expect.poll(() => sync.puts.length).toBe(3);
	sync.respond(2, rejection);
	await expect(page.getByText(rejectedCopy)).toBeVisible();
	await page.getByRole("button", { name: "Bỏ bản chỉnh sửa" }).click();
	await expect(page.getByText(rejectedCopy)).toHaveCount(0);
	await expect(
		fieldset(page, containerLabel).getByRole("radio", {
			name: "Có vấn đề",
			exact: true,
		}),
	).toBeChecked();
	await page.waitForTimeout(300);
	expect(sync.puts.length).toBe(3);
	sync.releaseAll();
});

test("queued photo upload keeps its POST envelope, independent of checklist state", async ({
	page,
}) => {
	const photoId = "44444444-4444-4444-8444-444444444444";
	const checklist = { container_access: { status: "issue" } };
	await seed(page, [
		{
			kind: "photo",
			id: photoId,
			projectId,
			surveyId: surveyA,
			takenAt: "2026-01-05T02:00:00.000Z",
			lat: null,
			lng: null,
			accuracyM: null,
			caption: null,
			bytes: [0xff, 0xd8, 0xff, 0xe0, 0, 1, 2, 3],
		},
		{
			kind: "checklist",
			id: `checklist-${surveyB}`,
			projectId,
			surveyId: surveyB,
			items: checklist,
		},
	]);
	const sync = harness(page);
	await sync.install();
	const posts: string[] = [];
	await page.route(
		`**/api/projects/${projectId}/surveys/*/photos`,
		async (route) => {
			posts.push(route.request().postData() ?? "");
			await route.fulfill({ status: 200, json: { data: { photoId } } });
		},
	);

	await page.goto(`${baseUrl}/field/${projectId}`);
	await expect.poll(() => posts.length).toBe(1);
	expect(posts[0]).toContain('name="photoId"');
	expect(posts[0]).toContain(photoId);
	await expect
		.poll(
			async () =>
				(await records(page)).filter((row) => row.kind === "photo").length,
		)
		.toBe(0);
	// The queued checklist draft was drained on its own key while the photo sent.
	await expect.poll(() => sync.puts.length).toBe(1);
	expect(sync.puts[0].surveyId).toBe(surveyB);
	await drainAcks(sync, page);
	sync.releaseAll();
});

test("startup drains unselected legacy drafts without duplicating newer ones", async ({
	page,
}) => {
	const legacyB = { container_access: { status: "issue" } };
	const legacyC = { container_access: { status: "ok" } };
	const newerC = {
		container_access: { status: "na" },
		road_width: { status: "ok" },
	};
	await seed(page, [
		{
			kind: "checklist",
			id: `checklist-${surveyB}`,
			projectId,
			surveyId: surveyB,
			items: legacyB,
		},
		{
			kind: "checklist",
			id: `checklist-${surveyC}`,
			projectId,
			surveyId: surveyC,
			items: legacyC,
		},
		{
			id: `checklist-draft-${projectId}-${surveyC}`,
			kind: "checklist-draft",
			projectId,
			surveyId: surveyC,
			revision: "seed-newer",
			items: newerC,
			state: "pending",
		},
	]);
	const sync = harness(page);
	await sync.install();
	await page.goto(`${baseUrl}/field/${projectId}`);

	// Startup sends both keys without reopening any survey.
	await expect.poll(() => sync.puts.length).toBe(2);
	expect(sync.gets).toEqual([]);
	const sentB = sync.puts.filter((put) => put.surveyId === surveyB);
	const sentC = sync.puts.filter((put) => put.surveyId === surveyC);
	expect(sentB.length).toBe(1);
	expect(sentC.length).toBe(1);
	expect(JSON.stringify(sentB[0]?.items)).toContain('"issue"');
	// The newer draft wins; the legacy row never overwrites it.
	expect(JSON.stringify(sentC[0]?.items)).toContain('"na"');
	expect(JSON.stringify(sentC[0]?.items)).toContain('"road_width"');

	await drainAcks(sync, page);
	await page.waitForTimeout(250);
	expect(sync.puts.length).toBe(2);
	const rows = await records(page);
	expect(rows.some((row) => row.id === `checklist-${surveyB}`)).toBe(false);
	expect(rows.some((row) => row.id === `checklist-${surveyC}`)).toBe(false);
	sync.releaseAll();
});

test("second tab serializes the same key and keeps the latest draft", async ({
	context,
}) => {
	const tab1 = await context.newPage();
	const tab2 = await context.newPage();
	const sync = harness(tab1);
	await sync.install();
	await harness(tab2, sync).install();

	await tab1.goto(`${baseUrl}/field/${projectId}`);
	await tab1.getByLabel("Lịch khảo sát").selectOption(surveyA);
	await choose(tab1, containerLabel, "Có vấn đề");
	await expect.poll(() => sync.puts.length).toBe(1);

	// The second tab sees the pending draft and queues its edit behind the lock.
	await tab2.goto(`${baseUrl}/field/${projectId}`);
	await tab2.getByLabel("Lịch khảo sát").selectOption(surveyA);
	await expect
		.poll(() =>
			fieldset(tab2, containerLabel)
				.getByRole("radio", { name: "Có vấn đề", exact: true })
				.isChecked(),
		)
		.toBe(true);
	await choose(tab2, roadWidthLabel, "Đạt");
	await tab2.waitForTimeout(400);
	expect(sync.puts.length).toBe(1);

	// Releasing the held save lets the latest draft through exactly once.
	sync.respond(0, { status: 200, json: ackJson });
	await expect.poll(() => sync.puts.length).toBe(2);
	const latest = JSON.stringify(sync.puts[1]?.items ?? {});
	expect(latest).toContain('"issue"');
	expect(latest).toContain('"road_width"');
	sync.respond(1, { status: 200, json: ackJson });
	await tab2.waitForTimeout(400);
	expect(sync.puts.length).toBe(2);

	// Both tabs re-read storage under the lock; nothing is left to send.
	const rows = await records(tab2);
	expect(
		rows.filter(
			(row) => row.kind === "checklist-draft" && row.surveyId === surveyA,
		).length,
	).toBe(0);
	expect(JSON.stringify(rows)).toContain('"road_width"');
	sync.releaseAll();
});
