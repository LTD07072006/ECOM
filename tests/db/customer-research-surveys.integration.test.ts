import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import {
	DELETE,
	POST,
} from "../../src/app/api/customer-research/surveys/route";
import { SEED_CUSTOMER_RECORDS } from "../../src/features/customer-research/data";
import { toCustomerResearchStudyCode } from "../../src/features/customer-research/repository";

const databaseTest =
	process.env.RUN_INQUIRY_DB_TESTS === "1" ? test : test.skip;
const testProxyToken = randomBytes(32).toString("base64url");
let previousProxyToken: string | undefined;
let requestCounter = 0;

beforeAll(() => {
	previousProxyToken = process.env.ECOM_TRUSTED_PROXY_TOKEN;
	process.env.ECOM_TRUSTED_PROXY_TOKEN = testProxyToken;
});

afterAll(() => {
	if (previousProxyToken === undefined) {
		delete process.env.ECOM_TRUSTED_PROXY_TOKEN;
	} else {
		process.env.ECOM_TRUSTED_PROXY_TOKEN = previousProxyToken;
	}
});

function proxyHeaders() {
	requestCounter += 1;
	return {
		"x-ecom-ingress-token": testProxyToken,
		"x-ecom-client-ip": `203.0.113.${requestCounter}`,
	};
}

async function withFixture(
	run: (sql: ReturnType<typeof postgres>, suffix: string) => Promise<void>,
) {
	const url = new URL(process.env.DATABASE_URL ?? "");
	if (
		url.hostname !== "127.0.0.1" ||
		!/^\/ecom_inquiry_it_[a-z0-9_]+$/.test(url.pathname)
	) {
		throw new Error("Use a disposable local inquiry database.");
	}
	const sql = postgres(url.toString(), { max: 1 });
	const suffix = randomBytes(4).toString("hex");
	try {
		await run(sql, suffix);
	} finally {
		await sql`delete from market_entry.survey_studies where code like ${`CR-atomic-${suffix}%`}`;
		await sql.end({ timeout: 5 });
	}
}

function submit(payload: unknown) {
	return POST(
		new Request("http://127.0.0.1/api/customer-research/surveys", {
			method: "POST",
			headers: { "content-type": "application/json", ...proxyHeaders() },
			body: JSON.stringify(payload),
		}),
	);
}

databaseTest(
	"rejects a batch with an unknown later province without publishing the earlier record",
	async () => {
		await withFixture(async (sql, suffix) => {
			const valid = {
				...SEED_CUSTOMER_RECORDS[0],
				origin: "user",
				id: `atomic-${suffix}-valid`,
				provinceCode: "01",
			};
			const unknownProvince = {
				...SEED_CUSTOMER_RECORDS[1],
				origin: "user",
				id: `atomic-${suffix}-unknown`,
				provinceCode: "99",
			};

			const response = await submit({ records: [valid, unknownProvince] });

			expect(response.status).toBe(404);
			const [leftOver] = await sql<{ count: number }[]>`
        select count(*)::int as count from market_entry.survey_studies
        where code = ${toCustomerResearchStudyCode(valid.id)}
      `;
			expect(leftOver.count).toBe(0);
		});
	},
	15_000,
);

databaseTest(
	"publishes a single record and a fully valid batch unchanged",
	async () => {
		await withFixture(async (sql, suffix) => {
			const first = {
				...SEED_CUSTOMER_RECORDS[0],
				origin: "user",
				id: `atomic-${suffix}-one`,
				provinceCode: "01",
			};
			const second = {
				...SEED_CUSTOMER_RECORDS[2],
				origin: "user",
				id: `atomic-${suffix}-two`,
				provinceCode: "79",
			};

			const single = await submit({ record: first });
			expect(single.status).toBe(201);
			expect(await single.json()).toMatchObject({
				data: { syncedCount: 1 },
			});

			const batch = await submit({ records: [first, second] });
			expect(batch.status).toBe(201);
			const body = await batch.json();
			expect(body.data.syncedCount).toBe(2);
			expect(body.data.results).toHaveLength(2);

			const published = await sql<{ code: string }[]>`
        select code from market_entry.survey_studies
        where code in (
          ${toCustomerResearchStudyCode(first.id)},
          ${toCustomerResearchStudyCode(second.id)}
        ) and publication_status = 'published'
      `;
			expect(published).toHaveLength(2);
		});
	},
	15_000,
);

databaseTest(
	"DELETE only retires user MIS studies, even when a protected demo code has CR prefix",
	async () => {
		await withFixture(async (sql, suffix) => {
			const user = {
				...SEED_CUSTOMER_RECORDS[0],
				id: `atomic-${suffix}-user`,
				origin: "user",
			};
			const code = toCustomerResearchStudyCode(user.id);
			const retire = async () =>
				DELETE(
					new Request(
						`http://127.0.0.1/api/customer-research/surveys?code=${code}`,
						{ method: "DELETE", headers: proxyHeaders() },
					),
				);
			expect((await submit({ record: user })).status).toBe(201);
			await sql`update market_entry.survey_studies set method='MIS Customer Research [ui_sector=retail|origin=seed]' where code=${code}`;
			expect(await (await retire()).json()).toMatchObject({
				data: { retired: false },
			});
			expect((await submit({ record: user })).status).toBe(403);
			await sql`update market_entry.survey_studies set method='MIS Customer Research [ui_sector=retail|origin=user]' where code=${code}`;
			expect(await (await retire()).json()).toMatchObject({
				data: { retired: true },
			});
			expect(await (await retire()).json()).toMatchObject({
				data: { retired: false },
			});
		});
	},
	15000,
);
