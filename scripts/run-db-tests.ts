const proc = Bun.spawnSync(
	[
		process.execPath,
		"test",
		"tests/db/database.integration.test.ts",
		"tests/features/geography/database-repository.test.ts",
		"tests/features/geography/database-integrity.test.ts",
		"tests/db/site-projects.integration.test.ts",
		"tests/db/parcels.integration.test.ts",
		"tests/db/monitoring.integration.test.ts",
		"tests/db/flood.integration.test.ts",
		"tests/db/overlap.integration.test.ts",
		"tests/db/fx.integration.test.ts",
		"tests/db/ai-screening.integration.test.ts",
		"tests/db/ai-drafts.integration.test.ts",
		"tests/db/ai-chat.integration.test.ts",
		"tests/db/ai-inquiry-reply.integration.test.ts",
		"tests/db/market-actors.integration.test.ts",
		// Skips itself unless DATABASE_URL is a loopback `hue_spatial_test` database.
		"tests/db/hue-spatial.integration.test.ts",
	],
	{
		env: { ...process.env, RUN_DB_TESTS: "1" },
		stdout: "inherit",
		stderr: "inherit",
	},
);

process.exit(proc.exitCode);
