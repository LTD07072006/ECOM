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

export type DatabaseDeadline = { deadlineAt?: number; signal?: AbortSignal };

/** Set the remaining server-side budget immediately before executing this statement. */
export async function runBudgetedStatement<
	T extends readonly (object | undefined)[],
>(
	sql: postgres.TransactionSql,
	query: postgres.PendingQuery<T>,
	{ deadlineAt, signal }: DatabaseDeadline,
) {
	signal?.throwIfAborted();
	if (deadlineAt !== undefined) {
		const ms = Math.ceil(deadlineAt - Date.now());
		if (ms <= 0) throw new Error("PostGIS read deadline passed");
		await sql`select set_config('statement_timeout', ${String(ms)}, true)`.signal(
			signal,
		);
	}
	signal?.throwIfAborted();
	return query.signal(signal);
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

export async function closeDatabasePool() {
	const current = pool;
	pool = undefined;
	await current?.end({ timeout: 2 });
}
