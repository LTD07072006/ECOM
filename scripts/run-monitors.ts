import "dotenv/config";
import { databasePool } from "../src/db/pool";
import { runProjectMonitors } from "../src/features/monitoring/repository";

try {
	const args = process.argv.slice(2);
	const watch = args.length === 1 && args[0] === "--watch";
	if (args.length && !watch)
		throw new Error("Usage: bun run monitors:run [--watch]");
	const configuredInterval = Number(
		process.env.ECOM_PROJECT_MONITOR_INTERVAL_MS,
	);
	const interval =
		Number.isSafeInteger(configuredInterval) && configuredInterval >= 10_000
			? configuredInterval
			: 300_000;
	do {
		try {
			console.log(JSON.stringify(await runProjectMonitors()));
		} catch (cause) {
			if (!watch) throw cause;
			console.error(JSON.stringify({ event: "project_monitor_failed" }));
		}
		if (watch) await Bun.sleep(interval);
	} while (watch);
} finally {
	await databasePool().end();
}
