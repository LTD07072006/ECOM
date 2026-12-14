import { expect, test } from "bun:test";

test("offline demo preserves lazy SQL builders and lets readiness probe the database", () => {
	// Keep the process-wide pool and the simulated outage out of other tests.
	const result = Bun.spawnSync(
		[
			process.execPath,
			"--no-env-file",
			"-e",
			`
			import { databasePool, closeDatabasePool } from "./src/db/pool";
			const server = Bun.listen({
				hostname: "127.0.0.1", port: 0, socket: { data() {} },
			});
			process.env.DATABASE_URL = "postgres://demo:demo@127.0.0.1:" + server.port + "/demo";
			server.stop(true);
			const sql = databasePool();
			const column = sql("id");
			const values = sql([1, 2]);
			const fragment = sql\`where true\`;
			const query = sql\`select 1 as \${column} \${fragment}\`;
			const lazy = !query.executed && !fragment.executed;
			const outcome = async work => {
				try { await work(); return "unexpected success" }
				catch (error) { return error.message.includes("cooldown") ? "cooldown" : error.code }
			};
			const offline = await outcome(() => query);
			const retry = await outcome(() => sql.begin(async tx => tx\`select 1\`));
			const probe = await outcome(() => databasePool({readinessProbe: true}).begin(async tx => tx\`select 1\`));
			await closeDatabasePool();
			console.log(JSON.stringify({ lazy, offline, retry, probe }));
			`,
		],
		{
			env: {
				...process.env,
				NODE_ENV: "development",
				ECOM_LOCAL_DEMO_CATALOG: "1",
			},
		},
	);
	expect(result.exitCode).toBe(0);
	expect(JSON.parse(result.stdout.toString())).toEqual({
		lazy: true,
		offline: "ECONNREFUSED",
		retry: "cooldown",
		probe: "ECONNREFUSED",
	});
});
