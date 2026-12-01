import "dotenv/config";
import { databasePool } from "../src/db/pool";
import { runProjectMonitors } from "../src/features/monitoring/repository";

try {
	const result = await runProjectMonitors();
	console.log(JSON.stringify(result));
} finally {
	await databasePool().end();
}
