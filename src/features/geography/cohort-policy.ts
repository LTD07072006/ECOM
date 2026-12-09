import type postgres from "postgres";

export type CohortSortCandidate = {
	periodEnd: string;
	coverage: number;
	publishedAt: string | null;
	datasetId: string;
	periodStart: string;
	scope: string;
	unit: string;
};

/**
 * Count the places with a usable observation. Unavailable placeholders are
 * retained for presentation but never count towards published coverage.
 */
export function usableCoverage(
	values: Readonly<Record<string, number | null>>,
): number {
	return Object.values(values).filter((value) => value !== null).length;
}

/**
 * Distinct places with a usable observation for a grouped cohort. Requires the
 * `geo_id`, `value_numeric` and `quality_status` columns in scope.
 */
export function usableCoverageSql(
	sql: postgres.TransactionSql,
): postgres.Fragment {
	return sql`count(distinct geo_id) filter (where value_numeric is not null and quality_status <> 'unavailable')`;
}

/**
 * Default published cohort order: usable coverage first, then recency with
 * deterministic tie-breakers. Requires a grouped cohort row exposing
 * `usable_coverage`, `period_end`, `published_at`, `dataset_id`,
 * `period_start`, `scope` and `unit`.
 */
export function defaultCohortOrderSql(
	sql: postgres.TransactionSql,
): postgres.Fragment {
	return sql`usable_coverage desc, period_end desc, coalesce(published_at, 'epoch'::timestamptz) desc, dataset_id, period_start desc, scope, unit`;
}

/**
 * Canonical cohort selection order shared across map layers, profile catalog,
 * and search filters:
 * 1. usable coverage DESC
 * 2. periodEnd DESC
 * 3. publishedAt DESC
 * 4. datasetId ASC
 * 5. periodStart DESC
 * 6. scope ASC
 * 7. unit ASC
 */
export function compareCohortPriority(
	left: CohortSortCandidate,
	right: CohortSortCandidate,
): number {
	return (
		right.coverage - left.coverage ||
		right.periodEnd.localeCompare(left.periodEnd) ||
		(right.publishedAt ?? "").localeCompare(left.publishedAt ?? "") ||
		left.datasetId.localeCompare(right.datasetId) ||
		right.periodStart.localeCompare(left.periodStart) ||
		left.scope.localeCompare(right.scope) ||
		left.unit.localeCompare(right.unit)
	);
}
