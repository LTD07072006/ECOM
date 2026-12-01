import { afterAll, describe, expect, test } from "bun:test";
import { databasePool } from "../../src/db/pool";
import {
	applyParkSpecsDraft,
	confirmDraft,
	createDraft,
} from "../../src/features/ai/extraction";

const run = process.env.RUN_DB_TESTS === "1";
const ids: string[] = [];

describe.skipIf(!run)("AI drafts", () => {
	afterAll(async () => {
		const sql = databasePool();
		await sql`delete from market_entry.ai_drafts where draft_id = any(${ids}::uuid[])`;
		await sql`update market_entry.industrial_parks set power_capacity_mva = null, water_supply_m3_day = null, wastewater_capacity_m3_day = null, specs_confirmed_at = null where code = 'PILOT_B'`;
	});

	test("a park-specs draft reaches the catalog only after confirm + apply by two people", async () => {
		const id = await createDraft({
			kind: "park_specs",
			subject: "PILOT_B",
			sourceName: "brochure.pdf",
			payload: {
				parkName: "KCN B",
				powerCapacityMva: 90,
				waterSupplyM3Day: null,
				wastewaterCapacityM3Day: 4000,
				availableLandHa: null,
				documentDate: "2026-10-01",
				evidence: [],
			},
			model: "test",
			actor: "op-a",
		});
		ids.push(id);
		expect(await applyParkSpecsDraft(id, "op-b")).toBe("wrong_state");
		expect(await confirmDraft(id, "op-a")).toBe(true);
		expect(await applyParkSpecsDraft(id, "op-a")).toBe("same_person");
		expect(await applyParkSpecsDraft(id, "op-b")).toBe("ok");
		const [park] = await databasePool()<
			{ power_capacity_mva: string; wastewater_capacity_m3_day: string }[]
		>`
			select power_capacity_mva, wastewater_capacity_m3_day from market_entry.industrial_parks where code = 'PILOT_B'`;
		expect(Number(park.power_capacity_mva)).toBe(90);
		expect(Number(park.wastewater_capacity_m3_day)).toBe(4000);
	});
});
