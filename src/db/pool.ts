import { existsSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { env } from "../lib/env";

let pool: ReturnType<typeof postgres> | undefined;

function resolvePoolSsl():
	| { ca: string; rejectUnauthorized: boolean }
	| undefined {
	const caPath = process.env.PGSSLROOTCERT?.trim();
	if (!caPath || !existsSync(caPath)) {
		return undefined;
	}
	return {
		ca: readFileSync(caPath, "utf8"),
		rejectUnauthorized: true,
	};
}

export function databasePool() {
	const ssl = resolvePoolSsl();
	pool ??= postgres(env.DATABASE_URL, {
		max: 5,
		prepare: false,
		connect_timeout: 4,
		idle_timeout: 30,
		onnotice: () => {},
		...(ssl ? { ssl } : {}),
		connection: {
			statement_timeout: 8_000,
			lock_timeout: 3_000,
			idle_in_transaction_session_timeout: 10_000,
		},
	});
	return pool;
}
