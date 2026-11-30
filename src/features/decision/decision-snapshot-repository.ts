import { databasePool } from "../../db/pool";
import {
	buildDecisionScenarioSnapshot,
	type DecisionScenarioSnapshot,
	parseDecisionScenarioSnapshot,
} from "./decision-snapshot";

type SnapshotRow = {
	snapshot_id: string;
	formula_version: string;
	dataset_release: string;
	geography_release: string;
	survey_release: string;
	sector: DecisionScenarioSnapshot["sector"];
	filters: unknown;
	weights: unknown;
	result: DecisionScenarioSnapshot["result"];
	created_by: string;
	created_at: string;
};

function toSnapshot(row: SnapshotRow): DecisionScenarioSnapshot {
	return buildDecisionScenarioSnapshot({
		snapshotId: row.snapshot_id,
		createdAt: new Date(row.created_at),
		formulaVersion: row.formula_version,
		datasetRelease: row.dataset_release,
		geographyRelease: row.geography_release,
		surveyRelease: row.survey_release,
		sector: row.sector,
		filters: row.filters as Record<string, unknown>,
		weights: row.weights as Record<string, number>,
		result: row.result,
	});
}

export async function createDecisionScenarioSnapshot(input: {
	snapshot: DecisionScenarioSnapshot;
	createdBy: string;
}) {
	const snapshot = parseDecisionScenarioSnapshot(
		JSON.stringify(input.snapshot),
	);
	if (!snapshot) throw new Error("Invalid decision scenario snapshot.");
	const [row] = await databasePool().begin(
		async (tx) => tx<SnapshotRow[]>`
		insert into market_entry.decision_scenario_snapshots
		(snapshot_id, formula_version, dataset_release, geography_release, survey_release,
		 sector, filters, weights, result, created_by, created_at)
		values (${snapshot.snapshotId}::uuid, ${snapshot.formulaVersion}, ${snapshot.datasetRelease},
		${snapshot.geographyRelease}, ${snapshot.surveyRelease}, ${snapshot.sector},
		${tx.json(snapshot.filters)}, ${tx.json(snapshot.weights)},
		${tx.json(snapshot.result)}, ${input.createdBy}, ${snapshot.createdAt})
		returning snapshot_id, formula_version, dataset_release, geography_release, survey_release,
		sector, filters, weights, result, created_by, created_at::text
	`,
	);
	return toSnapshot(row);
}

export async function getDecisionScenarioSnapshot(snapshotId: string) {
	const [row] = await databasePool()<SnapshotRow[]>`
		select snapshot_id, formula_version, dataset_release, geography_release, survey_release,
		sector, filters, weights, result, created_by, created_at::text
		from market_entry.decision_scenario_snapshots
		where snapshot_id = ${snapshotId}::uuid
	`;
	return row ? toSnapshot(row) : null;
}
