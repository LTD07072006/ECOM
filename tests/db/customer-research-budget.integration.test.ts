import { randomBytes } from "node:crypto";
import { expect, test } from "bun:test";
import postgres from "postgres";
import { runBudgetedStatement } from "../../src/db/pool";
import { readInitialCustomerResearch } from "../../src/features/customer-research/initial-read";

const databaseTest =
	process.env.RUN_INQUIRY_DB_TESTS === "1" ? test : test.skip;

databaseTest(
	"Postgres itself cancels a statement using the remaining deadline",
	async () => {
		const url = new URL(process.env.DATABASE_URL ?? "");
		if (
			url.hostname !== "127.0.0.1" ||
			!/^\/ecom_inquiry_it_[a-z0-9_]+$/.test(url.pathname)
		) {
			throw new Error("Use a disposable local inquiry database.");
		}
		const sql = postgres(url.toString(), { max: 1 });
		try {
			await expect(
				sql.begin(async (tx) => {
					const budget = { deadlineAt: Date.now() + 500 };
					await runBudgetedStatement(tx, tx`select pg_sleep(0.3)`, budget);
					await runBudgetedStatement(tx, tx`select pg_sleep(0.3)`, budget);
				}),
			).rejects.toMatchObject({
				code: "57014",
				message: "canceling statement due to statement timeout",
			});
			const [probe] = await sql<{ ready: number }[]>`select 1 as ready`;
			expect(probe.ready).toBe(1);
		} finally {
			await sql.end({ timeout: 5 });
		}
	},
);

databaseTest(
	"SSR research shares the profile quota and releases a blocked query",
	async () => {
		const url = new URL(process.env.DATABASE_URL ?? "");
		if (
			url.hostname !== "127.0.0.1" ||
			!/^\/ecom_inquiry_it_[a-z0-9_]+$/.test(url.pathname)
		) {
			throw new Error("Use a disposable local inquiry database.");
		}
		const env: Record<string, string | undefined> = process.env;
		const oldMode = env.NODE_ENV;
		const oldToken = env.ECOM_TRUSTED_PROXY_TOKEN;
		const token = randomBytes(32).toString("base64url");
		const sql = postgres(url.toString(), { max: 1 });
		const headers = new Headers({
			"x-ecom-ingress-token": token,
			"x-ecom-client-ip": "192.0.2.71",
		});
		try {
			env.NODE_ENV = "production";
			env.ECOM_TRUSTED_PROXY_TOKEN = token;
			await sql`insert into market_entry.api_quotas (route, window_start, requests)
		 values ('profile', date_trunc('minute', now()), 1800)
		 on conflict (route) do update set window_start = excluded.window_start, requests = excluded.requests`;
			expect((await readInitialCustomerResearch(headers)).mode).toBe(
				"unavailable",
			);
			await sql`delete from market_entry.api_quotas where route = 'profile'`;
			await sql.begin(async (tx) => {
				await tx`lock table market_entry.survey_studies in access exclusive mode`;
				const first = readInitialCustomerResearch(headers);
				const second = readInitialCustomerResearch(headers);
				expect((await readInitialCustomerResearch(headers)).mode).toBe(
					"unavailable",
				);
				expect((await first).mode).toBe("unavailable");
				expect((await second).mode).toBe("unavailable");
				const [waiting] = await tx<
					{ count: number }[]
				>`select count(*)::int as count
			 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'
			 and query like '%from market_entry.survey_studies s%'`;
				expect(waiting.count).toBe(0);
			});
			expect((await readInitialCustomerResearch(headers)).mode).toBe(
				"database",
			);
		} finally {
			if (oldMode === undefined) delete env.NODE_ENV;
			else env.NODE_ENV = oldMode;
			if (oldToken === undefined) delete env.ECOM_TRUSTED_PROXY_TOKEN;
			else env.ECOM_TRUSTED_PROXY_TOKEN = oldToken;
			await sql`delete from market_entry.api_quotas where route = 'profile'`;
			await sql.end({ timeout: 5 });
		}
	},
	15_000,
);
