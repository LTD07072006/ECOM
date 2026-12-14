import { existsSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { env } from "../lib/env";

const DEMO_OFFLINE_COOLDOWN_MS = 300_000;
const CONNECTION_ERROR_CODES = new Set([
	"ECONNREFUSED",
	"ENOTFOUND",
	"EHOSTUNREACH",
	"ETIMEDOUT",
	"CONNECT_TIMEOUT",
	"ECONNRESET",
]);

// Share pool & offline cooldown across Next.js App Router route bundles so
// every page/API route reuses the same fast-fail state in local demo mode.
type PoolGlobalState = {
	pool?: ReturnType<typeof postgres>;
	demoProxyPool?: ReturnType<typeof postgres>;
	demoOfflineCooldownUntil: number;
};

const globalPoolKey = Symbol.for("ecom.db.poolState");
const poolState = (() => {
	const g = globalThis as Record<symbol, PoolGlobalState | undefined>;
	if (!g[globalPoolKey]) {
		g[globalPoolKey] = { demoOfflineCooldownUntil: 0 };
	}
	return g[globalPoolKey];
})();

function isDemoCooldownMode(): boolean {
	return (
		process.env.ECOM_LOCAL_DEMO_CATALOG === "1" &&
		process.env.NODE_ENV !== "test" &&
		process.env.NODE_ENV !== "production"
	);
}

function isConnectionError(error: unknown): boolean {
	if (!error || typeof error !== "object") return false;
	const err = error as {
		code?: unknown;
		cause?: unknown;
		message?: unknown;
		errors?: unknown;
	};
	if (typeof err.code === "string" && CONNECTION_ERROR_CODES.has(err.code)) {
		return true;
	}
	if (typeof err.message === "string") {
		for (const code of CONNECTION_ERROR_CODES) {
			if (err.message.includes(code)) return true;
		}
	}
	if (Array.isArray(err.errors) && err.errors.some(isConnectionError)) {
		return true;
	}
	return err.cause ? isConnectionError(err.cause) : false;
}

function wrapDemoFastFail(
	rawPool: ReturnType<typeof postgres>,
	probe = false,
): ReturnType<typeof postgres> {
	const guardPromise = <T>(work: () => Promise<T>): Promise<T> => {
		if (!probe && Date.now() < poolState.demoOfflineCooldownUntil) {
			return Promise.reject(
				new Error("Local PostgreSQL unreachable (demo fallback cooldown)"),
			);
		}
		return work().then(
			(value) => {
				poolState.demoOfflineCooldownUntil = 0;
				return value;
			},
			(error) => {
				if (isConnectionError(error)) {
					poolState.demoOfflineCooldownUntil =
						Date.now() + DEMO_OFFLINE_COOLDOWN_MS;
				}
				throw error;
			},
		);
	};

	return new Proxy(rawPool, {
		apply(target, thisArg, argArray) {
			const pending = Reflect.apply(target, thisArg, argArray);
			// Identifiers and value builders deliberately throw on .then().
			if (!(pending instanceof Promise)) return pending;
			if (Date.now() < poolState.demoOfflineCooldownUntil) {
				const rejected = Promise.reject(
					new Error("Local PostgreSQL unreachable (demo fallback cooldown)"),
				);
				// Avoid unhandled rejection warnings when callers attach .signal() before awaiting.
				rejected.catch(() => {});
				return Object.assign(rejected, {
					signal: () => rejected,
					cancel: () => {},
				});
			}
			// Observe settlement without calling Query.then(), which would execute
			// a lazy SQL fragment before the enclosing query is assembled.
			Promise.prototype.then.call(
				pending,
				() => {
					poolState.demoOfflineCooldownUntil = 0;
				},
				(error: unknown) => {
					if (isConnectionError(error)) {
						poolState.demoOfflineCooldownUntil =
							Date.now() + DEMO_OFFLINE_COOLDOWN_MS;
					}
				},
			);
			return pending;
		},
		get(target, prop, receiver) {
			if (prop === "begin") {
				return (...args: unknown[]) =>
					guardPromise(() =>
						(
							target.begin as unknown as (
								...beginArgs: unknown[]
							) => Promise<unknown>
						)(...args),
					);
			}
			const value = Reflect.get(target, prop, receiver);
			return typeof value === "function" ? value.bind(target) : value;
		},
	});
}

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

export function databasePool({ readinessProbe = false } = {}) {
	const demoMode = isDemoCooldownMode();
	const ssl = resolvePoolSsl();
	poolState.pool ??= postgres(env.DATABASE_URL, {
		max: 5,
		prepare: false,
		connect_timeout: demoMode ? 1 : 4,
		idle_timeout: 30,
		onnotice: () => {},
		...(ssl ? { ssl } : {}),
		connection: {
			statement_timeout: 8_000,
			lock_timeout: 3_000,
			idle_in_transaction_session_timeout: 10_000,
		},
	});
	if (demoMode) {
		// A successful health check clears the cooldown for all route bundles.
		if (readinessProbe && Date.now() < poolState.demoOfflineCooldownUntil)
			return wrapDemoFastFail(poolState.pool, true);
		poolState.demoProxyPool ??= wrapDemoFastFail(poolState.pool);
		return poolState.demoProxyPool;
	}
	return poolState.pool;
}

export async function closeDatabasePool() {
	const current = poolState.pool;
	poolState.pool = undefined;
	poolState.demoProxyPool = undefined;
	poolState.demoOfflineCooldownUntil = 0;
	await current?.end({ timeout: 2 });
}
