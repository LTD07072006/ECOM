import "dotenv/config";
import { evaluateStagingPreflight } from "../src/lib/staging-preflight";

const args = process.argv.slice(2);
const strict = args.includes("--strict");
if (args.length > Number(strict)) {
	console.error("Usage: bun run ops:staging:preflight [--strict]");
	process.exit(1);
}

const report = evaluateStagingPreflight(process.env);
console.log(JSON.stringify(report, null, 2));

if (strict && !report.ready) {
	process.exitCode = 2;
}
