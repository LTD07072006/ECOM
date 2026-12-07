import { expect, spyOn, test } from "bun:test";
import { randomBytes, randomUUID } from "node:crypto";
import { GET as compareGeographies } from "../../../src/app/api/geographies/compare/route";
import { databasePool } from "../../../src/db/pool";
import * as databaseRepository from "../../../src/features/geography/database-repository";
import {
	loadComparableDatabaseCatalog,
	loadDatabaseCatalog,
	searchDatabaseGeographies,
} from "../../../src/features/geography/database-repository";
import { loadMapLayers } from "../../../src/features/map/layer-repository";

const databaseTest = process.env.RUN_DB_TESTS === "1" ? test : test.skip;

type Province = { id: string; code: string; name: string };

type ObservationSeed = {
	geoId: string;
	indicatorId: string;
	datasetVersionId: string;
	period: string;
	value: number | null;
	quality: "supported" | "unavailable";
	unit: string;
	valueType: "integer";
};

type CohortFixture = {
	sourceId: string;
	provinces: Province[];
	tieCode: string;
	cmpCode: string;
	pop: { d2090: string; d2091: string; d2092: string };
	tie: { d2090: string; d2091: string };
	cmp: { d2090: string; d2091: string };
};

const suffix = () => randomBytes(4).toString("hex");

async function insertPublishedDataset(
	datasetId: string,
	sourceId: string,
	datasetCode: string,
	versionLabel: string,
	dataAsOf: string,
	publishedAt: string,
) {
	const sql = databasePool();
	await sql`
    insert into market_entry.dataset_versions
      (dataset_version_id, source_id, dataset_code, version_label, checksum, published_at,
       owner_name, data_as_of, reviewed_at, review_due_at, publication_status)
    values (
      ${datasetId}, ${sourceId}, ${datasetCode}, ${versionLabel}, ${randomBytes(32).toString("hex")},
      ${publishedAt}, 'Cohort Fixture Steward', ${dataAsOf}, now(), now() + interval '365 days', 'published'
    )
  `;
}

function observationRows(seeds: ObservationSeed[]) {
	return seeds.map((seed) => ({
		geo_id: seed.geoId,
		indicator_id: seed.indicatorId,
		period_start: `${seed.period}-01-01`,
		period_end: `${seed.period}-12-31`,
		period_label: seed.period,
		value_numeric: seed.value,
		value_type: seed.valueType,
		unit: seed.unit,
		scope: "provincial",
		quality_status: seed.quality,
		missing_reason: seed.quality === "unavailable" ? "no_data" : null,
		dataset_version_id: seed.datasetVersionId,
		method_note: "Cohort selection fixture.",
		limitations: "Test-only fixture data.",
	}));
}

async function createFixture(): Promise<CohortFixture> {
	const sql = databasePool();
	const tag = suffix();
	const fixture: CohortFixture = {
		sourceId: randomUUID(),
		provinces: [],
		tieCode: `COHORT_TIE_${tag.toUpperCase()}`,
		cmpCode: `COHORT_CMP_${tag.toUpperCase()}`,
		pop: { d2090: randomUUID(), d2091: randomUUID(), d2092: randomUUID() },
		tie: { d2090: randomUUID(), d2091: randomUUID() },
		cmp: { d2090: randomUUID(), d2091: randomUUID() },
	};
	const provinces = await loadDatabaseCatalog(undefined, false, "province");
	fixture.provinces = provinces.geographies.map((geo) => ({
		id: geo.id,
		code: geo.code,
		name: geo.name,
	}));
	if (fixture.provinces.length !== 34)
		throw new Error("Expected 34 current provinces for the cohort fixture.");
	const [popAverage] = await sql<{ indicator_id: string }[]>`
    select indicator_id from market_entry.indicator_definitions where code = 'POP_AVG'
  `;
	if (!popAverage) throw new Error("Expected the POP_AVG indicator.");

	await sql`
    insert into market_entry.source_registry
      (source_id, publisher, title, url, source_type, license, access_right, citation_text, status, verified_at)
    values (
      ${fixture.sourceId}, 'Cohort Selection Test Authority',
      ${`Cohort Selection Fixture ${tag}`}, 'https://example.test/cohort',
      'official', 'CC-BY-4.0', 'public',
      ${`Cohort Selection Test Authority (2026), fixture ${tag}.`}, 'active', now()
    )
  `;
	await sql`
    insert into market_entry.indicator_definitions
      (indicator_id, code, label, description, domain, value_type, unit, period_type,
       polarity, is_proxy, score_eligible, status)
    values
      (${randomUUID()}, ${fixture.tieCode}, 'Cohort Tie Indicator',
       'Equal usable coverage recency tie-break fixture.', 'population', 'integer', 'index',
       'year', 'context_only', false, false, 'active'),
      (${randomUUID()}, ${fixture.cmpCode}, 'Cohort Comparison Indicator',
       'Comparison-specific coverage fixture.', 'population', 'integer', 'index',
       'year', 'context_only', false, false, 'active')
  `;
	const [tie] = await sql<{ indicator_id: string }[]>`
    select indicator_id from market_entry.indicator_definitions where code = ${fixture.tieCode}
  `;
	const [cmp] = await sql<{ indicator_id: string }[]>`
    select indicator_id from market_entry.indicator_definitions where code = ${fixture.cmpCode}
  `;
	if (!tie || !cmp) throw new Error("Expected fixture indicator definitions.");

	for (const [datasetId, period] of [
		[fixture.pop.d2090, "2090"],
		[fixture.pop.d2091, "2091"],
		[fixture.pop.d2092, "2092"],
	] as const) {
		await insertPublishedDataset(
			datasetId,
			fixture.sourceId,
			`COHORT_POP_${tag.toUpperCase()}`,
			`cohort-pop-${period}`,
			`${period}-12-31`,
			`${period}-02-01T00:00:00.000Z`,
		);
	}
	for (const [datasetId, period] of [
		[fixture.tie.d2090, "2090"],
		[fixture.tie.d2091, "2091"],
		[fixture.cmp.d2090, "2090"],
		[fixture.cmp.d2091, "2091"],
	] as const) {
		await insertPublishedDataset(
			datasetId,
			fixture.sourceId,
			`COHORT_TEST_${tag.toUpperCase()}`,
			`cohort-test-${datasetId.slice(0, 8)}`,
			`${period}-12-31`,
			`${period}-02-01T00:00:00.000Z`,
		);
	}

	const [first, second, third] = fixture.provinces;
	const seeds: ObservationSeed[] = [
		// 2090: older full release, usable everywhere and explicitly zero for the first place.
		...fixture.provinces.map((province, index) => ({
			geoId: province.id,
			indicatorId: popAverage.indicator_id,
			datasetVersionId: fixture.pop.d2090,
			period: "2090",
			value: index === 0 ? 0 : 1000 + index,
			quality: "supported" as const,
			unit: "people",
			valueType: "integer" as const,
		})),
		// 2091: newer release usable for the first place and padded with unavailable rows.
		{
			geoId: first.id,
			indicatorId: popAverage.indicator_id,
			datasetVersionId: fixture.pop.d2091,
			period: "2091",
			value: 42,
			quality: "supported",
			unit: "people",
			valueType: "integer",
		},
		...fixture.provinces.slice(1).map((province) => ({
			geoId: province.id,
			indicatorId: popAverage.indicator_id,
			datasetVersionId: fixture.pop.d2091,
			period: "2091",
			value: null,
			quality: "unavailable" as const,
			unit: "people",
			valueType: "integer" as const,
		})),
		// 2092: placeholders only.
		...fixture.provinces.map((province) => ({
			geoId: province.id,
			indicatorId: popAverage.indicator_id,
			datasetVersionId: fixture.pop.d2092,
			period: "2092",
			value: null,
			quality: "unavailable" as const,
			unit: "people",
			valueType: "integer" as const,
		})),
		// Tie indicator: equal usable coverage, the newer release is padded with placeholders.
		...[first, second, third].map((province, index) => ({
			geoId: province.id,
			indicatorId: tie.indicator_id,
			datasetVersionId: fixture.tie.d2090,
			period: "2090",
			value: 10 + index,
			quality: "supported" as const,
			unit: "index",
			valueType: "integer" as const,
		})),
		...[first, second, third].map((province, index) => ({
			geoId: province.id,
			indicatorId: tie.indicator_id,
			datasetVersionId: fixture.tie.d2091,
			period: "2091",
			value: 20 + index,
			quality: "supported" as const,
			unit: "index",
			valueType: "integer" as const,
		})),
		...fixture.provinces.slice(3).map((province) => ({
			geoId: province.id,
			indicatorId: tie.indicator_id,
			datasetVersionId: fixture.tie.d2091,
			period: "2091",
			value: null,
			quality: "unavailable" as const,
			unit: "index",
			valueType: "integer" as const,
		})),
		// Comparison indicator: same usable count, the older release fills both selected places.
		{
			geoId: first.id,
			indicatorId: cmp.indicator_id,
			datasetVersionId: fixture.cmp.d2090,
			period: "2090",
			value: 7,
			quality: "supported",
			unit: "index",
			valueType: "integer",
		},
		{
			geoId: second.id,
			indicatorId: cmp.indicator_id,
			datasetVersionId: fixture.cmp.d2090,
			period: "2090",
			value: null,
			quality: "unavailable",
			unit: "index",
			valueType: "integer",
		},
		{
			geoId: first.id,
			indicatorId: cmp.indicator_id,
			datasetVersionId: fixture.cmp.d2091,
			period: "2091",
			value: 9,
			quality: "supported",
			unit: "index",
			valueType: "integer",
		},
	];

	await sql`
    insert into market_entry.observations
      (geo_id, indicator_id, period_start, period_end, period_label, value_numeric,
       value_type, unit, scope, source_id, dataset_version_id, quality_status,
       missing_reason, method_note, limitations)
    values ${sql(
			seeds.map((seed) => ({
				...observationRows([seed])[0],
				source_id: fixture.sourceId,
			})),
			"geo_id",
			"indicator_id",
			"period_start",
			"period_end",
			"period_label",
			"value_numeric",
			"value_type",
			"unit",
			"scope",
			"source_id",
			"dataset_version_id",
			"quality_status",
			"missing_reason",
			"method_note",
			"limitations",
		)}
  `;
	console.log(
		`cohort fixture ${tag}`,
		JSON.stringify({
			sourceId: fixture.sourceId,
			datasets: { pop: fixture.pop, tie: fixture.tie, cmp: fixture.cmp },
			places: fixture.provinces
				.slice(0, 3)
				.map((province) => `${province.code}:${province.id}`),
		}),
	);
	return fixture;
}

async function removeFixture(fixture: CohortFixture) {
	const sql = databasePool();
	const datasetIds = [
		fixture.pop.d2090,
		fixture.pop.d2091,
		fixture.pop.d2092,
		fixture.tie.d2090,
		fixture.tie.d2091,
		fixture.cmp.d2090,
		fixture.cmp.d2091,
	];
	await sql`delete from market_entry.observations where dataset_version_id in ${sql(datasetIds)}`;
	await sql`delete from market_entry.indicator_definitions where code in ${sql([fixture.tieCode, fixture.cmpCode])}`;
	await sql`delete from market_entry.dataset_versions where dataset_version_id in ${sql(datasetIds)}`;
	await sql`delete from market_entry.source_registry where source_id = ${fixture.sourceId}`;
}

databaseTest(
	"default cohort uses usable coverage across map, profile and search",
	async () => {
		const fixture = await createFixture();
		try {
			const [first, padded] = fixture.provinces;

			const layers = await loadMapLayers();
			const popLayers = layers.indicators.filter(
				(layer) => layer.indicator === "POP_AVG",
			);
			expect(popLayers[0].dataset.id).toBe(fixture.pop.d2090);
			expect(
				Object.values(popLayers[0].values).filter((value) => value !== null),
			).toHaveLength(34);
			expect(popLayers[0].values[first.id]).toBe(0);
			const paddedLayer = popLayers.find(
				(layer) => layer.dataset.id === fixture.pop.d2091,
			);
			expect(
				Object.values(paddedLayer?.values ?? {}).filter(
					(value) => value === null,
				),
			).toHaveLength(33);

			const targeted = await loadDatabaseCatalog([padded.id]);
			expect(
				targeted.observations.filter(
					(observation) => observation.indicator === "POP_AVG",
				),
			).toHaveLength(1);
			expect(
				targeted.observations.find(
					(observation) => observation.indicator === "POP_AVG",
				),
			).toMatchObject({
				dataset: { id: fixture.pop.d2090 },
				quality: "supported",
			});

			const all = await searchDatabaseGeographies({
				level: "province",
				indicator: "POP_AVG",
				min: 0,
			});
			expect(all.geographies).toHaveLength(34);
			expect(all.geographies.map((geo) => geo.id)).toContain(first.id);
			expect(all.numericFilter).toMatchObject({
				period: "2090",
				matchedCount: 34,
				excludedMissingCount: 0,
				excludedOutOfRangeCount: 0,
			});

			const single = await searchDatabaseGeographies({
				query: padded.code,
				level: "province",
				indicator: "POP_AVG",
				min: 0,
			});
			expect(single.geographies.map((geo) => geo.id)).toEqual([padded.id]);
			expect(single.numericFilter).toMatchObject({
				period: "2090",
				matchedCount: 1,
				excludedMissingCount: 0,
			});

			const newer = await searchDatabaseGeographies({
				level: "province",
				indicator: "POP_AVG",
				min: 0,
				period: "2091",
			});
			expect(newer.geographies.map((geo) => geo.id)).toEqual([first.id]);
			expect(newer.numericFilter).toMatchObject({
				period: "2091",
				periodDataStatus: "usable",
				matchedCount: 1,
				excludedMissingCount: 33,
			});

			for (const period of ["2092", "2093"]) {
				const gap = await searchDatabaseGeographies({
					level: "province",
					indicator: "POP_AVG",
					min: 0,
					period,
				});
				expect(gap.geographies).toHaveLength(0);
				expect(gap.mode).toBe("database");
				expect(gap.publicationStatus).toBe("published");
				expect(gap.numericFilter).toMatchObject({
					period,
					periodDataStatus: "no_usable_data",
					matchedCount: 0,
				});
			}

			const zeroMatch = await searchDatabaseGeographies({
				level: "province",
				indicator: "POP_AVG",
				min: 1_000_000,
				period: "2090",
			});
			expect(zeroMatch.geographies).toHaveLength(0);
			expect(zeroMatch.numericFilter).toMatchObject({
				period: "2090",
				periodDataStatus: "usable",
				matchedCount: 0,
				excludedOutOfRangeCount: 34,
			});

			const provinceUsable = await searchDatabaseGeographies({
				level: "province",
				indicator: "POP_AVG",
				min: 0,
				period: "2090",
			});
			expect(provinceUsable.geographies).toHaveLength(34);
			expect(provinceUsable.numericFilter).toMatchObject({
				period: "2090",
				periodDataStatus: "usable",
			});

			// The fixture only publishes province rows: a commune request for the same
			// period is a data gap for the requested level, not a usable cohort.
			const communeGap = await searchDatabaseGeographies({
				level: "commune",
				indicator: "POP_AVG",
				min: 0,
				period: "2090",
			});
			expect(communeGap.geographies).toHaveLength(0);
			expect(communeGap.numericFilter).toMatchObject({
				period: "2090",
				periodDataStatus: "no_usable_data",
				matchedCount: 0,
			});

			const tieSearch = await searchDatabaseGeographies({
				level: "province",
				indicator: fixture.tieCode,
				min: 0,
			});
			expect(tieSearch.geographies).toHaveLength(3);
			expect(tieSearch.numericFilter?.period).toBe("2091");
			const tieProfile = await loadDatabaseCatalog([first.id]);
			expect(
				tieProfile.observations.find(
					(observation) => observation.indicator === fixture.tieCode,
				)?.dataset?.id,
			).toBe(fixture.tie.d2091);
		} finally {
			await removeFixture(fixture);
		}
	},
	30_000,
);

databaseTest(
	"comparison coverage remains scoped to the selected places",
	async () => {
		const fixture = await createFixture();
		const [first, second] = fixture.provinces;
		const url = (Ids: string[], period?: string) => {
			const params = new URLSearchParams({ ids: Ids.join(",") });
			if (period) params.set("period", period);
			return new Request(`http://localhost/api/geographies/compare?${params}`);
		};
		try {
			const defaultSearch = await searchDatabaseGeographies({
				level: "province",
				indicator: fixture.cmpCode,
				min: 0,
			});
			expect(defaultSearch.numericFilter?.period).toBe("2091");

			const comparable = await loadComparableDatabaseCatalog([
				first.id,
				second.id,
			]);
			const cmpRows = comparable.observations.filter(
				(observation) => observation.indicator === fixture.cmpCode,
			);
			expect(
				cmpRows.find((observation) => observation.geoId === first.id)?.dataset
					?.id,
			).toBe(fixture.cmp.d2090);
			expect(
				cmpRows.find((observation) => observation.geoId === second.id),
			).toMatchObject({ value: null, quality: "unavailable" });

			const missing = await loadComparableDatabaseCatalog(
				[first.id, second.id],
				"2099",
			);
			expect(missing.selectedPeriod).toBe("2099");
			expect(missing.geographies.map((geo) => geo.id)).toEqual([
				first.id,
				second.id,
			]);
			expect(missing.observations).toHaveLength(0);

			const gapResponse = await compareGeographies(
				url([first.id, second.id], "2099"),
			);
			expect(gapResponse.status).toBe(200);
			const gapBody = await gapResponse.json();
			expect(gapBody.meta.selectedPeriod).toBe("2099");
			expect(
				gapBody.data.profiles.map((profile: Province) => profile.id),
			).toEqual([first.id, second.id]);
			for (const profile of gapBody.data.profiles) {
				expect(profile.observations).toHaveLength(0);
			}

			const olderUsable = await compareGeographies(
				url([first.id, second.id], "2090"),
			);
			expect(olderUsable.status).toBe(200);
			const olderBody = await olderUsable.json();
			expect(olderBody.meta.selectedPeriod).toBe("2090");
			expect(
				olderBody.data.profiles
					.flatMap(
						(profile: { observations: { indicator: string }[] }) =>
							profile.observations,
					)
					.some(
						(observation: { indicator: string }) =>
							observation.indicator === fixture.cmpCode,
					),
			).toBe(true);

			const notFound = await compareGeographies(url([first.id, randomUUID()]));
			expect(notFound.status).toBe(404);

			const failure = spyOn(
				databaseRepository,
				"loadComparableDatabaseCatalog",
			).mockRejectedValue(new Error("database unavailable"));
			try {
				const unavailable = await compareGeographies(
					url([first.id, second.id]),
				);
				expect(unavailable.status).toBe(503);
			} finally {
				failure.mockRestore();
			}
		} finally {
			await removeFixture(fixture);
		}
	},
	30_000,
);
