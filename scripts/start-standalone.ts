import "dotenv/config";
import { cpSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * Parses CLI flags (`--hostname`, `-H`, `--port`, `-p`) with env defaults.
 */
export function parseStartArgs(
	argv: readonly string[],
	env: Record<string, string | undefined> = process.env,
): { hostname: string; port: string } {
	let hostname = env.HOSTNAME?.trim() || "0.0.0.0";
	let port = env.PORT?.trim() || "3000";

	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === "--hostname" || arg === "-H") {
			const next = argv[i + 1]?.trim();
			if (!next) throw new Error(`Missing value for ${arg}`);
			hostname = next;
			i += 1;
		} else if (arg.startsWith("--hostname=")) {
			const value = arg.slice("--hostname=".length).trim();
			if (!value) throw new Error("Missing value for --hostname");
			hostname = value;
		} else if (arg === "--port" || arg === "-p") {
			const next = argv[i + 1]?.trim();
			if (!next) throw new Error(`Missing value for ${arg}`);
			port = next;
			i += 1;
		} else if (arg.startsWith("--port=")) {
			const value = arg.slice("--port=".length).trim();
			if (!value) throw new Error("Missing value for --port");
			port = value;
		}
	}

	return { hostname, port };
}

function syncStandaloneAssets(rootDir: string, standaloneDir: string) {
	const staticSrc = join(rootDir, ".next", "static");
	const staticDest = join(standaloneDir, ".next", "static");
	if (existsSync(staticSrc)) {
		cpSync(staticSrc, staticDest, { recursive: true, force: true });
	}
	const publicSrc = join(rootDir, "public");
	const publicDest = join(standaloneDir, "public");
	if (existsSync(publicSrc)) {
		cpSync(publicSrc, publicDest, { recursive: true, force: true });
	}
}

if (import.meta.main) {
	const rootDir = resolve(import.meta.dir, "..");
	const standaloneDir = join(rootDir, ".next", "standalone");
	const serverJs = join(standaloneDir, "server.js");
	if (!existsSync(serverJs)) {
		console.error(
			"Standalone server bundle not found at .next/standalone/server.js. Run `bun run build` first.",
		);
		process.exit(1);
	}

	const { hostname, port } = parseStartArgs(process.argv.slice(2), process.env);
	syncStandaloneAssets(rootDir, standaloneDir);

	const child = Bun.spawn([process.execPath, serverJs], {
		cwd: standaloneDir,
		env: {
			...process.env,
			NODE_ENV: "production",
			HOSTNAME: hostname,
			PORT: port,
		},
		stdout: "inherit",
		stderr: "inherit",
	});

	const forwardSignal = (signal: NodeJS.Signals) => {
		child.kill(signal);
	};
	process.on("SIGINT", forwardSignal);
	process.on("SIGTERM", forwardSignal);

	const code = await child.exited;
	process.exit(code);
}
