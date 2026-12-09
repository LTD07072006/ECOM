import "dotenv/config";

import { buildLocalSurveyStudies } from "../src/features/geography/local-surveys";
import { databasePool } from "../src/db/pool";

const provinceCodes = ["01", "79", "48", "31", "92"] as const;

async function main(): Promise<void> {
	const sql = databasePool();

	try {
		const provinces = await sql<
			{
				geo_id: string;
				admin_code: string;
			}[]
		>`
			select geo_id, admin_code
			from market_entry.geo_units
			where level = 'province'
				and admin_code in ${sql(provinceCodes)}
		`;

		if (provinces.length === 0) {
			throw new Error(
				"No province geography rows found for admin codes 01, 79, 48, 31, 92; aborting.",
			);
		}

		const provinceIds = Object.fromEntries(
			provinces.map((row) => [row.admin_code, row.geo_id]),
		);
		const studies = buildLocalSurveyStudies(provinceIds);

		let questionCount = 0;
		let aggregateCount = 0;

		for (const study of studies) {
			await sql.begin(async (transaction) => {
				await transaction`
					delete from market_entry.survey_studies
					where code = ${study.code}
				`;

				const [insertedStudy] = await transaction<
					{
						study_id: string;
					}[]
				>`
					insert into market_entry.survey_studies (
						code,
						sector,
						title_vi,
						title_en,
						segment,
						segment_profile,
						method,
						sample_size,
						period_start,
						period_end,
						period_label,
						source_name,
						source_url,
						is_demo,
						publication_status
					)
					values (
						${study.code},
						${study.sector},
						${study.title.vi},
						${study.title.en},
						${study.segment},
						${transaction.json(study.segmentProfile ?? null)},
						${study.method},
						${study.sampleSize},
						${study.periodStart},
						${study.periodEnd},
						${study.periodLabel},
						${study.sourceName},
						${study.sourceUrl},
						${study.isDemo},
						${study.publicationStatus ?? "published"}
					)
					returning study_id
				`;

				const questionIds = new Map<string, string>();

				for (const question of study.questions) {
					const [insertedQuestion] = await transaction<
						{
							question_id: string;
						}[]
					>`
						insert into market_entry.survey_questions (
							study_id,
							question_code,
							prompt_vi,
							prompt_en,
							response_type
						)
						values (
							${insertedStudy.study_id},
							${question.questionCode},
							${question.prompt.vi},
							${question.prompt.en},
							${question.responseType}
						)
						returning question_id
					`;

					questionIds.set(question.questionId, insertedQuestion.question_id);
					questionCount += 1;
				}

				for (const aggregate of study.aggregates) {
					const questionId = questionIds.get(aggregate.questionId);
					if (!questionId) {
						throw new Error(
							`Question ${aggregate.questionId} not found for ${study.code}`,
						);
					}

					await transaction`
						insert into market_entry.survey_aggregates (
							study_id,
							question_id,
							geo_id,
							sample_size,
							option_label,
							value_percent,
							unit,
							quality_status
						)
						values (
							${insertedStudy.study_id},
							${questionId},
							${aggregate.geoId},
							${aggregate.sampleSize},
							${aggregate.optionLabel},
							${aggregate.valuePercent},
							${aggregate.unit},
							${aggregate.qualityStatus}
						)
					`;

					aggregateCount += 1;
				}
			});

			console.log(
				`Seeded ${study.code}: ${study.questions.length} questions, ` +
					`${study.aggregates.length} aggregates`,
			);
		}

		console.log(
			`Completed: ${studies.length} studies, ${questionCount} questions, ` +
				`${aggregateCount} aggregates.`,
		);
	} finally {
		await sql.end();
	}
}

main().catch((error: unknown) => {
	console.error("Customer survey seed failed:", error);
	process.exitCode = 1;
});
