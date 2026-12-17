import { Buffer } from "node:buffer";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
	evaluateJourneyBudget,
	formatJourneyReportMarkdown,
	type JourneyRoundSample,
	type JourneyStageSample,
} from "../src/features/observability/journey-budget";

type ProvinceFeature = {
	id: string;
	properties?: {
		code?: string;
		adminCode?: string;
		admin_code?: string;
	};
};

function parseArgs(argv: string[]) {
	let origin = "http://127.0.0.1:3000";
	let rounds = 5;
	let strict = false;
	let out = "";

	for (const arg of argv) {
		if (arg.startsWith("--origin=")) origin = arg.slice(9);
		else if (arg.startsWith("--rounds=")) {
			rounds = Number(arg.slice(9));
		} else if (arg === "--strict") {
			strict = true;
		} else if (arg.startsWith("--out=")) {
			out = arg.slice(6);
		} else {
			throw new Error(
				"Usage: bun run bench:journey [--origin=http://127.0.0.1:3000] [--rounds=5] [--strict] [--out=report.json]",
			);
		}
	}

	if (!Number.isInteger(rounds) || rounds < 1 || rounds > 15) {
		throw new Error(
			"--rounds must be an integer between 1 and 15 to respect export rate-limit quotas.",
		);
	}

	const originUrl = new URL(origin);
	return { origin: originUrl.origin, rounds, strict, out };
}

async function fetchTimed(origin: string, path: string) {
	const started = performance.now();
	const response = await fetch(new URL(path, origin), {
		signal: AbortSignal.timeout(20_000),
	});
	if (!response.ok) {
		throw new Error(
			`Journey route '${path.split("?")[0]}' returned HTTP ${response.status}.`,
		);
	}
	const body = await response.text();
	return {
		durationMs: performance.now() - started,
		bytes: Buffer.byteLength(body),
		body,
	};
}

async function combineRequests(
	origin: string,
	paths: readonly string[],
): Promise<JourneyStageSample> {
	let durationMs = 0;
	let bytes = 0;
	for (const path of paths) {
		const res = await fetchTimed(origin, path);
		durationMs += res.durationMs;
		bytes += res.bytes;
	}
	return { durationMs, bytes };
}

async function discoverProvinceIds(origin: string): Promise<string[]> {
	const boundaries = await fetchTimed(origin, "/api/map/provinces");
	const payload = JSON.parse(boundaries.body) as {
		data?: { features?: ProvinceFeature[] };
	};
	const features = payload.data?.features ?? [];
	if (features.length < 3) {
		throw new Error(
			`Expected at least 3 published province boundaries, found ${features.length}.`,
		);
	}

	const preferredCodes = ["01", "79", "48"];
	const byCode = new Map<string, string>();
	for (const feature of features) {
		const code =
			feature.properties?.code ??
			feature.properties?.adminCode ??
			feature.properties?.admin_code;
		if (code) byCode.set(code, feature.id);
	}

	const picked: string[] = [];
	for (const code of preferredCodes) {
		const id = byCode.get(code);
		if (id && !picked.includes(id)) picked.push(id);
	}
	for (const feature of features) {
		if (picked.length >= 3) break;
		if (!picked.includes(feature.id)) picked.push(feature.id);
	}
	return picked.slice(0, 3);
}

async function runSingleRound(
	origin: string,
	provinceIds: readonly string[],
): Promise<JourneyRoundSample> {
	const compareQuery = provinceIds.join(",");
	// The retired national map and decision screens are now the Huế map and its
	// comparison tab; the API stages below are unchanged.
	const map = await combineRequests(origin, [
		"/hue",
		"/api/map/provinces",
		"/api/map/layers",
	]);
	const profile = await combineRequests(origin, [
		`/api/geographies/${provinceIds[0]}`,
	]);
	const compare = await combineRequests(origin, [
		`/api/geographies/compare?ids=${compareQuery}`,
	]);
	const decision = await combineRequests(origin, [
		"/hue/compare",
		"/api/decision/evidence?sector=retail",
		"/api/decision/incentives?sector=retail",
	]);
	const exportStage = await combineRequests(origin, [
		`/api/geographies/export?format=json&ids=${compareQuery}`,
	]);

	return {
		map,
		profile,
		compare,
		decision,
		export: exportStage,
	};
}

async function main() {
	const args = parseArgs(process.argv.slice(2));
	const provinceIds = await discoverProvinceIds(args.origin);

	// One warmup round to avoid cold JIT / first-compile noise skewing p50/p95.
	await runSingleRound(args.origin, provinceIds);

	const samples: JourneyRoundSample[] = [];
	for (let i = 0; i < args.rounds; i += 1) {
		samples.push(await runSingleRound(args.origin, provinceIds));
	}

	const recordedAt = new Date().toISOString();
	const report = evaluateJourneyBudget(samples);
	const markdown = formatJourneyReportMarkdown(report, {
		origin: args.origin,
		environment: args.origin.includes("127.0.0.1")
			? "local-production"
			: "staging",
		recordedAt,
	});

	const output = {
		origin: args.origin,
		recordedAt,
		provinceIds,
		report,
		markdown,
	};

	if (args.out) {
		await writeFile(
			resolve(args.out),
			`${JSON.stringify(output, null, 2)}\n`,
			"utf8",
		);
	}
	console.log(JSON.stringify(output, null, 2));

	if (args.strict && !report.passed) {
		process.exitCode = 2;
	}
}

main().catch((error: unknown) => {
	console.error(
		error instanceof Error ? error.message : "Journey benchmark failed.",
	);
	process.exitCode = 1;
});
