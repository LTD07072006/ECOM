import type {
	ApiTelemetryEvent,
	TelemetrySummary,
} from "../../lib/observability";
import { databasePool } from "../../db/pool";

export type ObservabilityBucket = {
	bucketStart: string;
	route: string;
	provider: string;
	status: number;
	requests: number;
	errors: number;
	quota: number;
	fallbacks: number;
	cacheHits: number;
	cacheMisses: number;
	latencies: number[];
};

const MAX_LATENCY_SAMPLES = 256;

export function mergeLatencySamples(
	existing: readonly number[],
	added: readonly number[],
): number[] {
	return [...existing, ...added].slice(-MAX_LATENCY_SAMPLES);
}

export function toMinuteBucket(date: Date): Date {
	const bucket = new Date(date);
	bucket.setUTCSeconds(0, 0);
	return bucket;
}

export function toObservabilityBucket(
	event: ApiTelemetryEvent,
	date: Date,
): ObservabilityBucket {
	return {
		bucketStart: toMinuteBucket(date).toISOString(),
		route: event.route,
		provider: event.provider ?? "none",
		status: event.status,
		requests: 1,
		errors: event.status >= 500 || event.outcome === "error" ? 1 : 0,
		quota: event.status === 429 || event.outcome === "quota" ? 1 : 0,
		fallbacks: event.fallback || event.outcome === "fallback" ? 1 : 0,
		cacheHits: event.cache === "hit" ? 1 : 0,
		cacheMisses: event.cache === "miss" ? 1 : 0,
		latencies: [Math.max(0, Math.round(event.durationMs))],
	};
}

export async function persistObservabilityEvent(
	event: ApiTelemetryEvent,
	date = new Date(),
): Promise<void> {
	const bucket = toObservabilityBucket(event, date);
	const sql = databasePool();
	await sql`
		insert into market_entry.api_observability_buckets
			(bucket_start, route, provider, status, requests, errors, quota, fallbacks, cache_hits, cache_misses, latencies)
		values (
			${bucket.bucketStart}, ${bucket.route}, ${bucket.provider}, ${bucket.status},
			${bucket.requests}, ${bucket.errors}, ${bucket.quota}, ${bucket.fallbacks},
			${bucket.cacheHits}, ${bucket.cacheMisses}, ${sql.json(bucket.latencies)}
		)
		on conflict (bucket_start, route, provider, status) do update set
			requests = api_observability_buckets.requests + excluded.requests,
			errors = api_observability_buckets.errors + excluded.errors,
			quota = api_observability_buckets.quota + excluded.quota,
			fallbacks = api_observability_buckets.fallbacks + excluded.fallbacks,
			cache_hits = api_observability_buckets.cache_hits + excluded.cache_hits,
			cache_misses = api_observability_buckets.cache_misses + excluded.cache_misses,
			latencies = (
				select coalesce(jsonb_agg(sample.value order by sample.ordinal), '[]'::jsonb)
				from (
					select value, ordinal
					from jsonb_array_elements(api_observability_buckets.latencies) with ordinality as existing(value, ordinal)
					union all
					select value, ordinal + 1000000
					from jsonb_array_elements(excluded.latencies) with ordinality as added(value, ordinal)
					order by ordinal desc
					limit 256
				) as sample
			),
			updated_at = now()
	`;
}

export async function pruneObservabilityBuckets(days = 30): Promise<number> {
	const sql = databasePool();
	const batch = 10_000;
	let total = 0;
	let deleted: number;
	// Batches keep a first run over a long backlog inside the pool's statement timeout.
	do {
		({ count: deleted } = await sql`
			delete from market_entry.api_observability_buckets
			where ctid in (
				select ctid from market_entry.api_observability_buckets
				where bucket_start < now() - (${days} * interval '1 day')
				limit ${batch}
			)
		`);
		total += deleted;
	} while (deleted === batch);
	return total;
}

function percentile(values: number[], fraction: number): number {
	if (values.length === 0) return 0;
	const sorted = [...values].sort((left, right) => left - right);
	return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? 0;
}

export async function queryPersistedObservability({
	hours,
	route,
}: {
	hours: number;
	route?: string;
}): Promise<TelemetrySummary> {
	const sql = databasePool();
	const rows = await sql<
		{
			route: string;
			requests: number;
			errors: number;
			quota: number;
			fallbacks: number;
			latencies: unknown;
		}[]
	>`
		select b.route, sum(b.requests)::int as requests, sum(b.errors)::int as errors,
			sum(b.quota)::int as quota, sum(b.fallbacks)::int as fallbacks,
			coalesce(
				(
					select jsonb_agg(val)
					from market_entry.api_observability_buckets as b2,
						jsonb_array_elements(b2.latencies) as val
					where b2.route = b.route
						and b2.bucket_start >= now() - (${hours} * interval '1 hour')
				),
				'[]'::jsonb
			) as latencies
		from market_entry.api_observability_buckets as b
		where b.bucket_start >= now() - (${hours} * interval '1 hour')
			${route ? sql`and b.route = ${route}` : sql``}
		group by b.route
	`;
	const allLatencies: number[] = [];
	let totalRequests = 0;
	let totalErrors = 0;
	let totalQuota = 0;
	let totalFallbacks = 0;
	const routes = rows.map((row) => {
		const rawLatencies = Array.isArray(row.latencies) ? row.latencies : [];
		const routeLatencies = rawLatencies
			.map((value) => Number(value))
			.filter((value) => Number.isFinite(value));
		allLatencies.push(...routeLatencies);
		const requests = Number(row.requests ?? 0);
		totalRequests += requests;
		totalErrors += Number(row.errors ?? 0);
		totalQuota += Number(row.quota ?? 0);
		totalFallbacks += Number(row.fallbacks ?? 0);
		return {
			route: row.route,
			requests,
			p50: percentile(routeLatencies, 0.5),
			p95: percentile(routeLatencies, 0.95),
		};
	});
	return {
		requests: totalRequests,
		errors: totalErrors,
		quota: totalQuota,
		fallbacks: totalFallbacks,
		p50: percentile(allLatencies, 0.5),
		p95: percentile(allLatencies, 0.95),
		routes,
	};
}
