import { expect, test } from "bun:test";

function command(args: string[], token?: string) {
	const env = {
		...process.env,
		NODE_ENV: "production",
		DATABASE_URL: "",
		ECOM_OPERATORS: JSON.stringify([
			{ id: "reviewer-a", role: "reviewer", token: "a".repeat(43) },
		]),
	};
	return Bun.spawnSync(
		[process.execPath, "--no-env-file", "scripts/release-operator.ts", ...args],
		{
			env,
			stdin: new TextEncoder().encode(token ?? ""),
		},
	);
}

const batch = "00000000-0000-4000-8000-000000000000";

test("release operation requires a configured operator token on stdin", () => {
	const result = command(["list"], "b".repeat(43));
	expect(result.exitCode).toBe(1);
	expect(result.stderr.toString()).toContain("Invalid operator token");
});

test("a reviewer cannot publish a release from the CLI", () => {
	const result = command(["publish", batch, "ticket-1"], "a".repeat(43));
	expect(result.exitCode).toBe(1);
	expect(result.stderr.toString()).toContain("Steward role required");
});

test("release mutations require a valid batch ID and an audit note", () => {
	const result = command(["approve", batch], "a".repeat(43));
	expect(result.exitCode).toBe(1);
	expect(result.stderr.toString()).toContain("Usage: bun run db:release");
});
