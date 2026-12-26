import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { POST as askChat } from "../../src/app/api/ai/chat/route";
import { POST as saveSnapshot } from "../../src/app/api/decision/snapshots/route";
import { GET as freightTimes } from "../../src/app/api/map/freight-times/route";
import { GET as isochrone } from "../../src/app/api/map/isochrone/route";
import "../../src/db/pool";

/** Points the shared pool at a closed port, so this also holds where CI has a live database. */
async function withDatabaseDown(run: () => Promise<void>) {
	const state = (
		globalThis as unknown as Record<
			symbol,
			{ pool?: ReturnType<typeof postgres> }
		>
	)[Symbol.for("ecom.db.poolState")];
	const live = state.pool;
	const down = postgres("postgres://none@127.0.0.1:1/none", {
		max: 1,
		connect_timeout: 1,
	});
	state.pool = down;
	try {
		await run();
	} finally {
		state.pool = live;
		await down.end({ timeout: 0 });
	}
}

const post = (path: string, body: unknown) =>
	new Request(`http://localhost${path}`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	});

const snapshot = {
	snapshotId: randomUUID(),
	createdAt: new Date().toISOString(),
	formulaVersion: "v1",
	datasetRelease: "d1",
	geographyRelease: "g1",
	surveyRelease: "s1",
	sector: "retail",
	filters: {},
	weights: { RETAIL_TOTAL: 60, LABOR_FORCE: 40 },
	result: { status: "macro_screening", scores: [{ id: "a", score: 50 }] },
};

test("infrastructure reads report an outage instead of zero facilities", () =>
	withDatabaseDown(async () => {
		for (const [route, path] of [
			[freightTimes, "freight-times"],
			[isochrone, "isochrone"],
		] as const) {
			const response = await route(
				new Request(`http://localhost/api/map/${path}?lat=10.95&lng=106.8`),
			);
			expect(response.status).toBe(503);
		}
	}));

test("saving a decision snapshot separates bad input from an outage", () =>
	withDatabaseDown(async () => {
		const save = (value: unknown) =>
			saveSnapshot(
				post("/api/decision/snapshots", { snapshot: value, createdBy: "qa" }),
			);
		expect((await save(snapshot)).status).toBe(503);
		expect((await save({ ...snapshot, sector: "unknown" })).status).toBe(400);
		expect((await save({ ...snapshot, snapshotId: "not-uuid" })).status).toBe(
			400,
		);
	}));

test("chat reports unreadable parcel data as an outage, not as no parcels", () =>
	withDatabaseDown(async () => {
		const response = await askChat(
			post("/api/ai/chat", {
				locale: "vi",
				messages: [
					{ role: "user", content: "Có lô đất công nghiệp nào ở Bắc Ninh?" },
				],
			}),
		);
		expect(response.status).toBe(200);
		const { data } = await response.json();
		expect(data.answer).toContain("tạm thời không đọc được");
		expect(data.answer).not.toContain("Chưa có lô KCN phù hợp");
	}));
