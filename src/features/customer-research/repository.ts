import { isDeepStrictEqual } from "node:util";
import type { TransactionSql } from "postgres";
import { z } from "zod";
import {
	type DatabaseDeadline,
	databasePool,
	runBudgetedStatement,
} from "../../db/pool";
import type { SectorId } from "../decision/model";
import {
	loadPublishedSurveyStudiesResult,
	type PublishedSurveyStudy,
} from "../decision/survey-evidence-repository";
import {
	type SegmentProfile,
	segmentProfileSchema,
} from "../decision/survey-framework";
import { loadPublishedGeography } from "../geography/database-repository";
import {
	CUSTOMER_RESEARCH_STUDY_CODE_PREFIX,
	distinctChannels,
	SEED_CUSTOMER_RECORDS,
	toCustomerResearchStudyCode,
} from "./data";
import type {
	ChannelPreference,
	CustomerResearchRecord,
	CustomerType,
} from "./types";

export { CUSTOMER_RESEARCH_STUDY_CODE_PREFIX, toCustomerResearchStudyCode };

const STUDY_SECTOR_MAP: Record<string, SectorId> = {
	retail: "retail",
	fmcg: "retail",
	logistics: "logistics",
	technology: "enterprise",
	enterprise: "enterprise",
	manufacturing: "manufacturing",
};

const channelSchema = z.object({
	channel: z.string().trim().min(1).max(80),
	sharePercent: z.number().min(0).max(100),
});

export const customerResearchRecordSchema = z
	.object({
		id: z
			.string()
			.trim()
			.regex(/^(?!CR-)[A-Za-z0-9._-]{1,60}$/i),
		provinceCode: z
			.string()
			.trim()
			.regex(/^\d{2}$/, "Province admin code must be 2 digits"),
		provinceName: z.string().trim().min(1).max(120),
		wardOrCommune: z.string().trim().max(120),
		sector: z
			.string()
			.trim()
			.min(1)
			.max(40)
			.regex(/^[^|[\]]+$/),
		customerType: z.enum(["b2c", "b2b"]),
		segmentLabel: z.string().trim().max(160),
		demographicsOrOrg: z.string().trim().max(240),
		painPoint: z.string().trim().max(400),
		unmetNeedsRate: z.number().min(0).max(100),
		preferredChannels: z
			.array(channelSchema)
			.min(1)
			.max(6)
			.refine(distinctChannels, "Channel names must be distinct")
			.refine(
				(channels) =>
					Math.round(
						channels.reduce((sum, item) => sum + item.sharePercent, 0),
					) === 100,
				"Preferred channel shares must sum to 100",
			),
		wtpBand: z.string().trim().max(160),
		purchaseFrequency: z.string().trim().max(160),
		sampleSize: z.number().int().min(1).max(1_000_000),
		periodLabel: z.string().trim().min(2).max(40),
		sourceLabel: z.string().trim().min(2).max(180),
		origin: z.enum(["seed", "user"]),
		createdAt: z.string().trim().min(4).max(60),
	})
	.refine(
		(record) =>
			record.origin === "seed"
				? SEED_CUSTOMER_RECORDS.some((seed) => isDeepStrictEqual(seed, record))
				: !/^seed-/i.test(record.id),
		"Reserved demo record",
	);

export const customerResearchSyncPayloadSchema = z.union([
	z.object({ record: customerResearchRecordSchema }).strict(),
	z
		.object({
			records: z
				.array(customerResearchRecordSchema)
				.min(1)
				.max(25)
				.refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length),
		})
		.strict(),
]);

export function toStudySector(sector: string): SectorId {
	return STUDY_SECTOR_MAP[sector.trim().toLowerCase()] ?? "retail";
}

function clampText(text: string, fallback: string, maxLen: number): string {
	const trimmed = text.trim();
	const value = trimmed.length >= 2 ? trimmed : fallback;
	return value.slice(0, maxLen);
}

/** Builds a strict §2.3 SegmentProfile that always passes segmentProfileSchema. */
export function buildStrictSegmentProfile(
	record: CustomerResearchRecord,
): SegmentProfile {
	const channelText = record.preferredChannels
		.map((item) => `${item.channel} (${item.sharePercent}%)`)
		.join(", ");
	const geography = clampText(
		record.wardOrCommune
			? `${record.wardOrCommune}, ${record.provinceName}`
			: record.provinceName,
		"Vietnam provincial market",
		240,
	);
	const demographicsOrOrg = clampText(
		record.demographicsOrOrg || record.segmentLabel,
		record.customerType === "b2b"
			? "Enterprise / SME buyers"
			: "Urban & suburban consumers",
		240,
	);
	const behavior = clampText(
		[
			channelText ? `Channels: ${channelText}` : "",
			record.purchaseFrequency ? `Freq: ${record.purchaseFrequency}` : "",
		]
			.filter(Boolean)
			.join(" · "),
		"Multi-channel purchasing behavior",
		240,
	);
	const needsWants = clampText(
		[
			record.painPoint,
			record.wtpBand ? `WTP: ${record.wtpBand}` : "",
			`Unmet rate: ${Math.round(record.unmetNeedsRate)}%`,
		]
			.filter(Boolean)
			.join(" · "),
		`Unmet needs ${Math.round(record.unmetNeedsRate)}%`,
		240,
	);

	return segmentProfileSchema.parse({
		customerType: record.customerType,
		geography,
		demographicsOrOrg,
		behavior,
		needsWants,
	});
}

function parseMetaTag(method: string, key: string): string | null {
	const match = new RegExp(`\\b${key}=([^|\\]]+)`, "i").exec(method);
	return match?.[1]?.trim() || null;
}

function resolvePeriodDates(periodLabel: string): {
	periodStart: string;
	periodEnd: string;
} {
	const ym = /^(\d{4})-(\d{2})$/.exec(periodLabel.trim());
	if (ym) {
		const year = Number(ym[1]);
		const month = Number(ym[2]);
		if (month >= 1 && month <= 12) {
			const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
			return {
				periodStart: `${ym[1]}-${ym[2]}-01`,
				periodEnd: `${ym[1]}-${ym[2]}-${String(lastDay).padStart(2, "0")}`,
			};
		}
	}
	const yearMatch = /(20\d{2})/.exec(periodLabel);
	const year = yearMatch ? yearMatch[1] : "2026";
	return {
		periodStart: `${year}-01-01`,
		periodEnd: `${year}-12-31`,
	};
}

/** Converts published DB survey studies into CustomerResearchRecord rows for MIS & overlays. */
export function mapStudyToCustomerResearchRecords(
	study: PublishedSurveyStudy,
	provinceMetaByGeoId: ReadonlyMap<string, { code: string; name: string }>,
): CustomerResearchRecord[] {
	const unmetAggregates = study.aggregates.filter(
		(agg) => agg.questionCode.toUpperCase() === "UNMET_NEEDS_RATE",
	);
	if (unmetAggregates.length === 0) return [];

	const uiSector = parseMetaTag(study.method, "ui_sector") ?? study.sector;
	const wardTag = parseMetaTag(study.method, "ward") ?? "";
	const isCustomerResearchStudy = study.code.startsWith(
		CUSTOMER_RESEARCH_STUDY_CODE_PREFIX,
	);
	const originTag = parseMetaTag(study.method, "origin");
	const recordOrigin: "seed" | "user" =
		originTag === "user"
			? "user"
			: originTag === "seed" || !isCustomerResearchStudy
				? "seed"
				: "user";
	const rawRecordId = isCustomerResearchStudy
		? study.code.slice(CUSTOMER_RESEARCH_STUDY_CODE_PREFIX.length)
		: study.studyId;

	return unmetAggregates
		.map((unmet): CustomerResearchRecord | null => {
			const meta = provinceMetaByGeoId.get(unmet.geoId);
			if (!meta || unmet.valuePercent === null) return null;

			const channelAggs = study.aggregates.filter(
				(agg) =>
					agg.geoId === unmet.geoId &&
					agg.questionCode.toUpperCase() === "PURCHASE_CHANNEL_PREFERENCE" &&
					agg.valuePercent !== null,
			);
			const preferredChannels: ChannelPreference[] = channelAggs.map((ch) => ({
				channel: ch.optionLabel,
				sharePercent: ch.valuePercent ?? 0,
			}));

			const wtpAgg = study.aggregates.find(
				(agg) =>
					agg.geoId === unmet.geoId &&
					agg.questionCode.toUpperCase() === "WILLINGNESS_TO_PAY_BAND",
			);
			const freqAgg = study.aggregates.find(
				(agg) =>
					agg.geoId === unmet.geoId &&
					agg.questionCode.toUpperCase() === "PURCHASE_FREQUENCY",
			);

			const customerType: CustomerType =
				study.segmentProfile?.customerType ?? "b2c";

			return {
				id:
					unmetAggregates.length === 1
						? rawRecordId
						: `${rawRecordId}-${meta.code}`,
				provinceCode: meta.code,
				provinceName: meta.name,
				wardOrCommune: wardTag,
				sector: uiSector,
				customerType,
				segmentLabel: study.segment,
				demographicsOrOrg:
					study.segmentProfile?.demographicsOrOrg ?? study.title.vi,
				painPoint:
					unmet.optionLabel ||
					study.segmentProfile?.needsWants ||
					study.title.vi,
				unmetNeedsRate: unmet.valuePercent,
				preferredChannels,
				wtpBand: wtpAgg?.optionLabel ?? "",
				purchaseFrequency: freqAgg?.optionLabel ?? "",
				sampleSize: unmet.sampleSize,
				periodLabel: study.periodLabel,
				sourceLabel: study.sourceName,
				origin: recordOrigin,
				createdAt: study.periodEnd,
			};
		})
		.filter((item): item is CustomerResearchRecord => item !== null);
}

export async function loadPersistedCustomerResearchRecords(
	filters?: {
		provinceCode?: string;
		sector?: string;
		customerType?: CustomerType;
	},
	budget: DatabaseDeadline = {},
): Promise<{
	mode: "database" | "unavailable";
	records: CustomerResearchRecord[];
}> {
	if (budget.signal?.aborted) return { mode: "unavailable", records: [] };
	try {
		const mappedSector = filters?.sector
			? toStudySector(filters.sector)
			: undefined;
		const read = await loadPublishedSurveyStudiesResult(
			mappedSector,
			undefined,
			filters?.customerType,
			budget,
		);
		if (read.status === "unavailable" || budget.signal?.aborted) {
			return { mode: "unavailable", records: [] };
		}
		// No published study needs a geography lookup on an empty release.
		if (!read.studies.length) return { mode: "database", records: [] };

		const releaseProvinces = await databasePool().begin(
			"isolation level repeatable read read only",
			async (sql) => {
				const release = await loadPublishedGeography(sql, budget);
				if (release) {
					return runBudgetedStatement(
						sql,
						sql<{ geo_id: string; admin_code: string; display_name: string }[]>`
      select geo.geo_id, geo.admin_code, geo.display_name
      from market_entry.geo_units geo
      where geo.level = 'province' and geo.geography_version_id = ${release.geography_version_id}
    `,
						budget,
					);
				}
				return runBudgetedStatement(
					sql,
					sql<{ geo_id: string; admin_code: string; display_name: string }[]>`
      select geo.geo_id, geo.admin_code, geo.display_name
      from market_entry.geo_units geo
      join market_entry.geography_versions gv on gv.geography_version_id = geo.geography_version_id
      where geo.level = 'province' and gv.status = 'active'
    `,
					budget,
				);
			},
		);
		const provinceMeta = new Map(
			releaseProvinces.map((row) => [
				String(row.geo_id),
				{
					code: String(row.admin_code),
					name: String(row.display_name),
				},
			]),
		);

		let records = read.studies.flatMap((study) =>
			mapStudyToCustomerResearchRecords(study, provinceMeta),
		);
		if (filters?.provinceCode) {
			records = records.filter(
				(record) => record.provinceCode === filters.provinceCode,
			);
		}
		if (filters?.sector) {
			const needle = filters.sector.trim().toLowerCase();
			records = records.filter(
				(record) =>
					record.sector.toLowerCase() === needle ||
					toStudySector(record.sector) === mappedSector,
			);
		}
		return { mode: "database", records };
	} catch {
		return { mode: "unavailable", records: [] };
	}
}

export class ProtectedSurveyError extends Error {}

export class CustomerResearchProvinceNotFoundError extends Error {
	constructor(provinceCode: string) {
		super(`Province admin code '${provinceCode}' not found.`);
	}
}

export type PersistedCustomerResearchRecord = {
	studyId: string;
	code: string;
	sector: SectorId;
};

async function writeCustomerResearchRecord(
	tx: TransactionSql,
	record: CustomerResearchRecord,
): Promise<PersistedCustomerResearchRecord> {
	const code = toCustomerResearchStudyCode(record.id);
	const sector = toStudySector(record.sector);
	const segmentProfile = buildStrictSegmentProfile(record);
	const { periodStart, periodEnd } = resolvePeriodDates(record.periodLabel);
	const segment = clampText(
		record.segmentLabel,
		record.customerType === "b2b" ? "Khách hàng B2B" : "Khách hàng B2C",
		160,
	);
	const wardTag = record.wardOrCommune.replace(/[|\]]/g, " ").trim();
	const method = `MIS Customer Research [ui_sector=${record.sector}|origin=${record.origin}${wardTag ? `|ward=${wardTag}` : ""}]`;
	const titleVi = `${segment} — ${record.provinceName}${wardTag ? ` (${wardTag})` : ""}`;
	const titleEn = `${segment} — ${record.provinceName}${wardTag ? ` (${wardTag})` : ""}`;

	const release = await loadPublishedGeography(tx);
	const [provinceRow] = release
		? await tx<{ geo_id: string }[]>`
          select geo_id from market_entry.geo_units
          where geography_version_id = ${release.geography_version_id}
            and level = 'province' and admin_code = ${record.provinceCode}
          limit 1
        `
		: await tx<{ geo_id: string }[]>`
          select geo_id from market_entry.geo_units
          where level = 'province' and admin_code = ${record.provinceCode}
          order by valid_from desc limit 1
        `;
	if (!provinceRow) {
		throw new CustomerResearchProvinceNotFoundError(record.provinceCode);
	}

	const [existing] = await tx<
		{ study_id: string; is_demo: boolean; method: string }[]
	>`
      select study_id, is_demo, method from market_entry.survey_studies
      where code = ${code} for update
    `;

	let studyId: string;
	if (existing) {
		studyId = existing.study_id;
		if (
			!existing.is_demo ||
			!existing.method.startsWith("MIS Customer Research [") ||
			parseMetaTag(existing.method, "origin") !== record.origin
		)
			throw new ProtectedSurveyError();
		// A repeated demo import must never rewrite seeded questions or aggregates.
		if (record.origin === "seed") return { studyId, code, sector };
		await tx`
        update market_entry.survey_studies
        set sector = ${sector},
          title_vi = ${titleVi},
          title_en = ${titleEn},
          segment = ${segment},
          segment_profile = ${tx.json(segmentProfile)},
          method = ${method},
          sample_size = ${record.sampleSize},
          period_start = ${periodStart},
          period_end = ${periodEnd},
          period_label = ${record.periodLabel},
          source_name = ${record.sourceLabel},
          source_url = null,
          is_demo = true,
          publication_status = 'published',
          verified_at = null,
          verified_by = null,
          verification_reference = null
        where study_id = ${studyId}
      `;
		await tx`
        delete from market_entry.survey_questions
        where study_id = ${studyId}
      `;
	} else {
		const [inserted] = await tx<{ study_id: string }[]>`
        insert into market_entry.survey_studies (
          code, sector, title_vi, title_en, segment, segment_profile,
          method, sample_size, period_start, period_end, period_label,
          source_name, source_url, is_demo, publication_status
        ) values (
          ${code}, ${sector}, ${titleVi}, ${titleEn}, ${segment}, ${tx.json(segmentProfile)},
          ${method}, ${record.sampleSize}, ${periodStart}, ${periodEnd}, ${record.periodLabel},
          ${record.sourceLabel}, null, true, 'published'
        )
        returning study_id
      `;
		studyId = inserted.study_id;
	}

	const questions = [
		{
			questionCode: "UNMET_NEEDS_RATE",
			promptVi: "Nhu cầu chưa được đáp ứng tại địa bàn khảo sát (%)",
			promptEn: "Share of respondents reporting an unmet need (%)",
			responseType: "single_choice",
		},
		{
			questionCode: "PURCHASE_CHANNEL_PREFERENCE",
			promptVi: "Kênh mua sắm ưa thích (%)",
			promptEn: "Preferred purchase channel share (%)",
			responseType: "multi_choice",
		},
		{
			questionCode: "WILLINGNESS_TO_PAY_BAND",
			promptVi: "Khoảng giá sẵn sàng chi trả (WTP)",
			promptEn: "Stated willingness-to-pay band",
			responseType: "scale",
		},
		{
			questionCode: "PURCHASE_FREQUENCY",
			promptVi: "Tần suất mua sắm",
			promptEn: "Purchase frequency",
			responseType: "scale",
		},
	] as const;

	const questionIds = new Map<string, string>();
	for (const q of questions) {
		const [row] = await tx<{ question_id: string }[]>`
        insert into market_entry.survey_questions (
          study_id, question_code, prompt_vi, prompt_en, response_type
        ) values (
          ${studyId}, ${q.questionCode}, ${q.promptVi}, ${q.promptEn}, ${q.responseType}
        )
        returning question_id
      `;
		questionIds.set(q.questionCode, row.question_id);
	}

	const insertAggregate = async (
		questionCode: string,
		optionLabel: string,
		valuePercent: number,
	) => {
		const questionId = questionIds.get(questionCode);
		if (!questionId) return;
		await tx`
        insert into market_entry.survey_aggregates (
          study_id, question_id, geo_id, sample_size, option_label, value_percent, unit, quality_status
        ) values (
          ${studyId}, ${questionId}, ${provinceRow.geo_id}, ${record.sampleSize},
          ${optionLabel}, ${Math.min(100, Math.max(0, valuePercent))}, '%', 'supported'
        )
      `;
	};

	await insertAggregate(
		"UNMET_NEEDS_RATE",
		clampText(record.painPoint, "Nhu cầu chưa được đáp ứng", 240),
		record.unmetNeedsRate,
	);
	for (const ch of record.preferredChannels) {
		await insertAggregate(
			"PURCHASE_CHANNEL_PREFERENCE",
			ch.channel.trim(),
			ch.sharePercent,
		);
	}
	if (record.wtpBand.trim()) {
		await insertAggregate(
			"WILLINGNESS_TO_PAY_BAND",
			record.wtpBand.trim(),
			100,
		);
	}
	if (record.purchaseFrequency.trim()) {
		await insertAggregate(
			"PURCHASE_FREQUENCY",
			record.purchaseFrequency.trim(),
			100,
		);
	}

	return { studyId, code, sector };
}

export function persistCustomerResearchRecord(
	record: CustomerResearchRecord,
): Promise<PersistedCustomerResearchRecord> {
	return databasePool().begin((tx) => writeCustomerResearchRecord(tx, record));
}

/** Writes a whole request batch in one transaction: a rejected record publishes no sibling. */
export function persistCustomerResearchRecords(
	records: CustomerResearchRecord[],
): Promise<PersistedCustomerResearchRecord[]> {
	return databasePool().begin(async (tx) => {
		const results: PersistedCustomerResearchRecord[] = [];
		for (const record of records) {
			results.push(await writeCustomerResearchRecord(tx, record));
		}
		return results;
	});
}

export function isRetirableSurveyCode(code: string) {
	return (
		/^CR-(?!seed-|CR-)[A-Za-z0-9._-]{1,60}$/i.test(code) &&
		code.startsWith(CUSTOMER_RESEARCH_STUDY_CODE_PREFIX)
	);
}

/** Retire only user studies written by the MIS research form. */
export async function retireCustomerResearchRecord(
	code: string,
): Promise<boolean> {
	if (!isRetirableSurveyCode(code)) return false;
	const rows = await databasePool()<{ study_id: string }[]>`
    update market_entry.survey_studies
    set publication_status = 'retired'
    where code = ${code} and is_demo = true and publication_status <> 'retired'
    and method like 'MIS Customer Research [ui_sector=%'
    and (method like '%|origin=user]' or method like '%|origin=user|ward=%]')
    returning study_id
  `;
	return rows.length > 0;
}
