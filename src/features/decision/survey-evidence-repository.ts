import { createHash } from "node:crypto";
import type { TransactionSql } from "postgres";
import { databasePool, runBudgetedStatement } from "../../db/pool";
import { safeSourceUrl } from "../../lib/source-url";
import type { SectorId } from "./model";
import {
	type CustomerType,
	canonicalSurveyResponseType,
	parseSegmentProfile,
	type SegmentProfile,
} from "./survey-framework";
import { surveyIndicatorCode } from "./survey-policy";
import { inspectSurveyData, type SurveyQualityInput } from "./survey-quality";

export type PublishedSurveyAggregate = {
	aggregateId: string;
	questionId: string;
	questionCode: string;
	geoId: string;
	sampleSize: number;
	optionLabel: string;
	valuePercent: number | null;
	valueNumeric: number | null;
	unit: string;
	qualityStatus: "verified" | "supported" | "unavailable";
	indicatorCode?: string;
	definition?: string;
};

export type PublishedSurveyQuestion = {
	questionId: string;
	questionCode: string;
	prompt: { vi: string; en: string };
	responseType: string;
};

type PublicationStatus = "draft" | "published" | "retired";

export type PublishedSurveyStudy = {
	studyId: string;
	code: string;
	sector: SectorId;
	title: { vi: string; en: string };
	segment: string;
	segmentProfile?: SegmentProfile | null;
	method: string;
	sampleSize: number;
	periodStart: string;
	periodEnd: string;
	periodLabel: string;
	sourceName: string;
	sourceUrl: string | null;
	isDemo: boolean;
	publicationStatus?: PublicationStatus;
	verifiedAt?: string | null;
	review?: { actor: string; reference: string };
	coveredGeoIds: string[];
	questions: PublishedSurveyQuestion[];
	aggregates: PublishedSurveyAggregate[];
};

type StudyRow = {
	study_id: string;
	code: string;
	sector: SectorId;
	title_vi: string;
	title_en: string;
	segment: string;
	segment_profile: unknown;
	method: string;
	sample_size: number;
	period_start: string;
	period_end: string;
	period_label: string;
	source_name: string;
	source_url: string | null;
	is_demo: boolean;
	publication_status: PublicationStatus;
	verified_at: string | null;
	verified_by: string | null;
	verification_reference: string | null;
};

type QuestionRow = {
	question_id: string;
	study_id: string;
	question_code: string;
	prompt_vi: string;
	prompt_en: string;
	response_type: string;
};

type AggregateRow = {
	aggregate_id: string;
	study_id: string;
	question_id: string;
	question_code: string;
	geo_id: string;
	sample_size: number;
	option_label: string;
	value_percent: string | null;
	value_numeric: string | null;
	unit: string;
	quality_status: "verified" | "supported" | "unavailable";
};

async function loadStudies(options: {
	internal?: boolean;
	sector?: SectorId;
	geoIds?: string[];
	customerType?: CustomerType;
	signal?: AbortSignal;
	deadlineAt?: number;
}): Promise<PublishedSurveyStudy[]> {
	return await databasePool().begin(
		"isolation level repeatable read read only",
		async (tx) => {
			const studies = await runBudgetedStatement(
				tx,
				tx<StudyRow[]>`
      select study_id, code, sector, title_vi, title_en, segment, segment_profile, method, sample_size,
        period_start::text, period_end::text, period_label, source_name, source_url, is_demo,
        publication_status, verified_at::text, verified_by, verification_reference
      from market_entry.survey_studies s
      where (${Boolean(options.internal)} or publication_status = 'published')
        and (${options.sector ?? null}::text is null or sector = ${options.sector ?? null})
        and (${options.customerType ?? null}::text is null or s.segment_profile->>'customerType' = ${options.customerType ?? null})
        and (${!options.geoIds?.length} or not exists (
          select 1 from unnest(${options.geoIds ?? []}::uuid[]) as requested(geo_id)
          where not exists (
            select 1 from market_entry.survey_aggregates a
            where a.study_id = s.study_id and a.geo_id = requested.geo_id
          )
        ))
      order by period_end desc, code asc
    `,
				options,
			);
			if (!studies.length) return [];
			const studyIds = studies.map((study) => study.study_id);
			const questionsQuery = tx<QuestionRow[]>`
        select question_id, study_id, question_code, prompt_vi, prompt_en, response_type
        from market_entry.survey_questions
        where study_id = any(${studyIds}::uuid[])
        order by question_code asc
      `;
			const aggregatesQuery = tx<AggregateRow[]>`
        select a.aggregate_id, a.study_id, a.question_id, q.question_code, a.geo_id,
          a.sample_size, a.option_label, a.value_percent, a.value_numeric, a.unit, a.quality_status
        from market_entry.survey_aggregates a
        join market_entry.survey_questions q on q.question_id = a.question_id and q.study_id = a.study_id
        where a.study_id = any(${studyIds}::uuid[])
        order by q.question_code asc, a.geo_id asc, a.option_label asc
      `;
			const [questions, aggregates] =
				options.deadlineAt === undefined
					? await Promise.all([
							questionsQuery.signal(options.signal),
							aggregatesQuery.signal(options.signal),
						])
					: [
							await runBudgetedStatement(tx, questionsQuery, options),
							await runBudgetedStatement(tx, aggregatesQuery, options),
						];

			const questionsByStudy = Map.groupBy(questions, (row) => row.study_id);
			const aggregatesByStudy = Map.groupBy(aggregates, (row) => row.study_id);
			return studies
				.map((study) => {
					const verifiedAt = study.is_demo ? null : study.verified_at;
					const segmentProfile = parseSegmentProfile(study.segment_profile);
					const studyAggregates = (
						aggregatesByStudy.get(study.study_id) ?? []
					).map(
						(row): PublishedSurveyAggregate => ({
							aggregateId: row.aggregate_id,
							questionId: row.question_id,
							questionCode: row.question_code,
							geoId: row.geo_id,
							sampleSize: row.sample_size,
							optionLabel: row.option_label,
							valuePercent:
								row.value_percent === null ? null : Number(row.value_percent),
							valueNumeric:
								row.value_numeric === null ? null : Number(row.value_numeric),
							unit: row.unit,
							qualityStatus:
								!verifiedAt && row.quality_status === "verified"
									? "supported"
									: row.quality_status,
							indicatorCode: surveyIndicatorCode(row.question_code),
							definition: row.option_label,
						}),
					);
					return {
						studyId: study.study_id,
						code: study.code,
						sector: study.sector,
						title: { vi: study.title_vi, en: study.title_en },
						segment: study.segment,
						...(segmentProfile ? { segmentProfile } : {}),
						method: study.method,
						sampleSize: study.sample_size,
						periodStart: study.period_start,
						periodEnd: study.period_end,
						periodLabel: study.period_label,
						sourceName: study.source_name,
						sourceUrl: safeSourceUrl(study.source_url),
						isDemo: study.is_demo,
						publicationStatus: study.publication_status,
						verifiedAt,
						review:
							options.internal &&
							study.verified_by &&
							study.verification_reference
								? {
										actor: study.verified_by,
										reference: study.verification_reference,
									}
								: undefined,
						coveredGeoIds: [
							...new Set(studyAggregates.map((row) => row.geoId)),
						],
						questions: (questionsByStudy.get(study.study_id) ?? []).map(
							(row) => ({
								questionId: row.question_id,
								questionCode: row.question_code,
								prompt: { vi: row.prompt_vi, en: row.prompt_en },
								responseType: row.response_type,
							}),
						),
						aggregates: studyAggregates,
					};
				})
				.filter((study) => options.internal || study.aggregates.length > 0);
		},
	);
}

/**
 * The published study read is tagged so a failed query never looks like an empty
 * published set. The legacy array function keeps unrelated callers unchanged.
 */
export type PublishedSurveyRead =
	| { status: "ok"; studies: PublishedSurveyStudy[] }
	| { status: "unavailable" };

export async function loadPublishedSurveyStudiesResult(
	sector?: SectorId,
	geoIds?: string[],
	customerType?: CustomerType,
	budget: { signal?: AbortSignal; deadlineAt?: number } = {},
): Promise<PublishedSurveyRead> {
	if (budget.signal?.aborted) return { status: "unavailable" };
	try {
		return {
			status: "ok",
			studies: await loadStudies({ sector, geoIds, customerType, ...budget }),
		};
	} catch {
		return { status: "unavailable" };
	}
}

export async function loadPublishedSurveyStudies(
	sector?: SectorId,
	geoIds?: string[],
	customerType?: CustomerType,
) {
	const read = await loadPublishedSurveyStudiesResult(
		sector,
		geoIds,
		customerType,
	);
	return read.status === "ok" ? read.studies : [];
}

export function listAllSurveyStudies() {
	return loadStudies({ internal: true });
}

async function readSurveyQualityInput(
	tx: TransactionSql,
	study: StudyRow,
): Promise<SurveyQualityInput> {
	const rows = await tx<
		(Omit<AggregateRow, "question_code"> & {
			question_code: string | null;
			province_code: string | null;
			province_name: string | null;
		})[]
	>`
		select a.*, q.question_code, g.admin_code as province_code, g.display_name as province_name
		from market_entry.survey_aggregates a
		left join market_entry.survey_questions q on q.question_id = a.question_id and q.study_id = a.study_id
		left join market_entry.geo_units g on g.geo_id = a.geo_id and g.level = 'province'
		where a.study_id = ${study.study_id}::uuid
		order by a.aggregate_id
	`;
	return {
		studyId: study.study_id,
		sector: study.sector,
		code: study.code,
		periodStart: study.period_start,
		periodEnd: study.period_end,
		periodLabel: study.period_label,
		segment: study.segment,
		segmentProfile: parseSegmentProfile(study.segment_profile),
		method: study.method,
		sourceName: study.source_name,
		sourceUrl: study.source_url,
		sampleSize: study.sample_size,
		isDemo: study.is_demo,
		verifiedAt: study.verified_at,
		publicationStatus: study.publication_status,
		rows: rows.map((row) => ({
			id: row.aggregate_id,
			geoId: row.geo_id,
			provinceCode: row.province_code,
			provinceName: row.province_name,
			questionId: row.question_id,
			questionCode: row.question_code,
			optionLabel: row.option_label,
			sampleSize: row.sample_size,
			valuePercent:
				row.value_percent === null ? null : Number(row.value_percent),
			unit: row.unit,
			qualityStatus: row.quality_status,
		})),
	};
}

function surveyRevision(input: SurveyQualityInput) {
	return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}

export function loadSurveyQualityEvidence(studyId: string) {
	return databasePool().begin(
		"isolation level repeatable read read only",
		async (tx) => {
			const [study] = await tx<StudyRow[]>`
			select study_id, code, sector, title_vi, title_en, segment, segment_profile, method, sample_size,
				period_start::text, period_end::text, period_label, source_name, source_url,
				is_demo, publication_status, verified_at::text, verified_by, verification_reference
			from market_entry.survey_studies where study_id = ${studyId}::uuid
		`;
			if (!study) return null;
			const input = await readSurveyQualityInput(tx, study);
			return { input, revision: surveyRevision(input) };
		},
	);
}

type SurveyDraft = {
	code: string;
	sector: SectorId;
	titleVi: string;
	titleEn: string;
	segment: string;
	segmentProfile?: SegmentProfile | null;
	method: string;
	sampleSize: number;
	periodStart: string;
	periodEnd: string;
	periodLabel: string;
	sourceName: string;
	sourceUrl?: string;
	isDemo: boolean;
	questionCode: string;
	promptVi: string;
	promptEn: string;
	aggregates: Array<{
		geoId: string;
		sampleSize: number;
		optionLabel: string;
		valuePercent: number;
	}>;
};

type SurveyWriteResult =
	| {
			ok: true;
			data: {
				studyId: string;
				code: string;
				publicationStatus: PublicationStatus;
			};
	  }
	| { ok: false; message: string; status: 400 | 404 | 409 };

export function createSurveyStudyRecord(
	input: SurveyDraft,
): Promise<SurveyWriteResult> {
	return databasePool().begin(async (tx): Promise<SurveyWriteResult> => {
		const geoIds = [
			...new Set(input.aggregates.map((row) => row.geoId.toLowerCase())),
		];
		const provinces = await tx`
      select geo_id from market_entry.geo_units
      where level = 'province' and geo_id = any(${geoIds}::uuid[])
    `;
		if (provinces.length !== geoIds.length) {
			return {
				ok: false,
				status: 400,
				message: "Every aggregate must reference a known province.",
			};
		}
		const segmentProfileJson = input.segmentProfile
			? JSON.stringify(input.segmentProfile)
			: null;
		const [study] = await tx<{ study_id: string; code: string }[]>`
      insert into market_entry.survey_studies (
        code, sector, title_vi, title_en, segment, segment_profile, method, sample_size,
        period_start, period_end, period_label, source_name, source_url, is_demo
      )
      values (
        ${input.code}, ${input.sector}, ${input.titleVi}, ${input.titleEn},
        ${input.segment}, ${segmentProfileJson}::jsonb, ${input.method}, ${input.sampleSize},
        ${input.periodStart}::date, ${input.periodEnd}::date, ${input.periodLabel},
        ${input.sourceName}, ${input.sourceUrl ?? null}, ${input.isDemo}
      )
      on conflict (code) do update set
        sector = excluded.sector, title_vi = excluded.title_vi,
        title_en = excluded.title_en, segment = excluded.segment,
        segment_profile = excluded.segment_profile,
        method = excluded.method, sample_size = excluded.sample_size,
        period_start = excluded.period_start, period_end = excluded.period_end,
        period_label = excluded.period_label, source_name = excluded.source_name,
        source_url = excluded.source_url, is_demo = excluded.is_demo,
        verified_at = null, verified_by = null, verification_reference = null
      where survey_studies.publication_status = 'draft'
      returning study_id, code
    `;
		if (!study) {
			return {
				ok: false,
				status: 409,
				message: "Return this study to draft before replacing its data.",
			};
		}
		await tx`delete from market_entry.survey_aggregates where study_id = ${study.study_id}`;
		await tx`delete from market_entry.survey_questions where study_id = ${study.study_id}`;
		const responseType = canonicalSurveyResponseType(input.questionCode);
		const [question] = await tx<{ question_id: string }[]>`
      insert into market_entry.survey_questions (
        study_id, question_code, prompt_vi, prompt_en, response_type
      )
      values (
        ${study.study_id}, ${input.questionCode}, ${input.promptVi}, ${input.promptEn}, ${responseType}
      )
      returning question_id
    `;
		const aggregates = input.aggregates.map((row) => ({
			study_id: study.study_id,
			question_id: question.question_id,
			geo_id: row.geoId,
			sample_size: row.sampleSize,
			option_label: row.optionLabel,
			value_percent: row.valuePercent,
		}));
		await tx`insert into market_entry.survey_aggregates ${tx(aggregates)}`;
		return {
			ok: true,
			data: {
				studyId: study.study_id,
				code: study.code,
				publicationStatus: "draft",
			},
		};
	});
}

export function updateSurveyStudyStatus(
	studyId: string,
	publicationStatus: PublicationStatus,
	verification?: { actor: string; reference: string },
	expectedRevision?: string,
): Promise<SurveyWriteResult> {
	return databasePool().begin(async (tx): Promise<SurveyWriteResult> => {
		const [study] = await tx<StudyRow[]>`
      select study_id, code, sector, title_vi, title_en, segment, segment_profile, method, sample_size,
        period_start::text, period_end::text, period_label, source_name, source_url,
        is_demo, publication_status, verified_at::text, verified_by, verification_reference
      from market_entry.survey_studies
      where study_id = ${studyId}::uuid for update
    `;
		if (!study)
			return { ok: false, status: 404, message: "Survey study not found." };
		const result = {
			ok: true as const,
			data: { studyId: study.study_id, code: study.code, publicationStatus },
		};
		if (
			publicationStatus === "published" &&
			study.publication_status === "retired"
		) {
			return {
				ok: false,
				status: 409,
				message: "Return this retired study to draft before publishing.",
			};
		}
		if (verification || publicationStatus === "published") {
			const input = await readSurveyQualityInput(tx, study);
			if (expectedRevision && expectedRevision !== surveyRevision(input))
				return {
					ok: false,
					status: 409,
					message:
						"The survey changed after the quality check. Reopen the report.",
				};
			const quality = inspectSurveyData(input);
			if (verification && quality.reviewIssues.length)
				return {
					ok: false,
					status: 409,
					message:
						"Survey aggregates or sample sizes do not meet the verification rules.",
				};
			if (!verification && quality.publicationIssues.length)
				return {
					ok: false,
					status: 409,
					message:
						"The survey has publication blockers. Open its quality report for details.",
				};
		}
		if (verification) {
			if (study.verified_at && study.publication_status === "published")
				return result;
			if (
				study.publication_status !== "published" ||
				study.is_demo ||
				!safeSourceUrl(study.source_url)
			) {
				return {
					ok: false,
					status: 409,
					message:
						"Verification requires a published non-DEMO study with an HTTPS source.",
				};
			}
			await tx`
        update market_entry.survey_studies
        set verified_at = now(), verified_by = ${verification.actor},
          verification_reference = ${verification.reference}
        where study_id = ${studyId}::uuid
      `;
			await tx`update market_entry.survey_aggregates set quality_status = 'verified' where study_id = ${studyId}::uuid`;
		} else if (publicationStatus === "draft") {
			await tx`
        update market_entry.survey_studies
        set publication_status = 'draft', verified_at = null, verified_by = null, verification_reference = null
        where study_id = ${studyId}::uuid
      `;
			await tx`
        update market_entry.survey_aggregates set quality_status = 'supported'
        where study_id = ${studyId}::uuid and quality_status = 'verified'
      `;
		} else {
			await tx`
        update market_entry.survey_studies set publication_status = ${publicationStatus}
        where study_id = ${studyId}::uuid
      `;
		}
		return result;
	});
}
