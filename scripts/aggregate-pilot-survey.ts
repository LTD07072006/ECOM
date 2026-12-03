import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { aggregatePilotSurveyCsv } from "../src/features/decision/pilot-survey-aggregator";
import {
	CANONICAL_NEEDS_WANTS_CODES,
	type CanonicalNeedsWantsCode,
} from "../src/features/decision/survey-framework";

type AdminUnit = { code: string; name: string; parent: string | null };

function parseArgs(argv: string[]) {
	let file = "";
	let indicator = "";
	let out = "";
	let minSample: number | undefined;
	let positiveLabel: string | undefined;

	for (const arg of argv) {
		if (arg.startsWith("--file=")) file = arg.slice(7);
		else if (arg.startsWith("--indicator=")) indicator = arg.slice(12);
		else if (arg.startsWith("--out=")) out = arg.slice(6);
		else if (arg.startsWith("--min-sample=")) {
			const parsed = Number(arg.slice(13));
			if (!Number.isInteger(parsed) || parsed < 1) {
				throw new Error("--min-sample must be a positive integer.");
			}
			minSample = parsed;
		} else if (arg.startsWith("--positive-label=")) {
			positiveLabel = arg.slice(17);
		} else {
			throw new Error(
				'Usage: bun run survey:aggregate --file=raw-responses.csv --indicator=UNMET_NEEDS_RATE [--out=aggregates.csv] [--min-sample=30] [--positive-label="Unmet need reported"]',
			);
		}
	}

	if (
		!file ||
		!CANONICAL_NEEDS_WANTS_CODES.includes(indicator as CanonicalNeedsWantsCode)
	) {
		throw new Error(
			`--file and --indicator (${CANONICAL_NEEDS_WANTS_CODES.join("|")}) are required.`,
		);
	}

	return {
		file,
		indicator: indicator as CanonicalNeedsWantsCode,
		out,
		minSample,
		positiveLabel,
	};
}

async function main() {
	const args = parseArgs(process.argv.slice(2));
	const adminPath = new URL(
		"../data/sprint1/administration.json",
		import.meta.url,
	);
	const adminUnits = JSON.parse(
		await readFile(adminPath, "utf8"),
	) as AdminUnit[];
	const validProvinceCodes = new Set(
		adminUnits
			.filter((unit) => unit.code.length === 2 && unit.code !== "VN")
			.map((unit) => unit.code),
	);

	const rawCsv = await readFile(resolve(args.file), "utf8");
	const result = aggregatePilotSurveyCsv(rawCsv, {
		indicatorCode: args.indicator,
		validProvinceCodes,
		minSamplePerProvince: args.minSample,
		positiveOptionLabel: args.positiveLabel,
	});

	if (args.out) {
		const outPath = resolve(args.out);
		await writeFile(outPath, result.csv, "utf8");
		console.log(
			JSON.stringify(
				{ out: outPath, summary: result.summary, rows: result.rows.length },
				null,
				2,
			),
		);
	} else {
		console.log(
			JSON.stringify({ summary: result.summary, csv: result.csv }, null, 2),
		);
	}
}

main().catch((error: unknown) => {
	console.error(
		error instanceof Error ? error.message : "Survey aggregation failed.",
	);
	process.exitCode = 1;
});
