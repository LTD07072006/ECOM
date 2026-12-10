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

/**
 * Cancels this transaction's statements server-side once `deadlineAt` passes, so a
 * queued or slow read cannot hold a shared pool connection past its budget.
 */
export async function applyStatementBudget(
	sql: postgres.TransactionSql,
	deadlineAt: number | undefined,
	signal?: AbortSignal,
): Promise<void> {
	signal?.throwIfAborted();
	if (!deadlineAt) return;
	const ms = Math.ceil(deadlineAt - Date.now());
	if (ms <= 0) throw new Error("PostGIS read deadline passed");
	await sql`select set_config('statement_timeout', ${String(ms)}, true)`.signal(
		signal,
	);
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
