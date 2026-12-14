import { describe, expect, test } from "bun:test";
import { SEED_CUSTOMER_RECORDS } from "../../src/features/customer-research/data";
import {
	buildStrictSegmentProfile,
	customerResearchSyncPayloadSchema,
	mapStudyToCustomerResearchRecords,
	toCustomerResearchStudyCode,
	toStudySector,
} from "../../src/features/customer-research/repository";
import type { PublishedSurveyStudy } from "../../src/features/decision/survey-evidence-repository";
import { segmentProfileSchema } from "../../src/features/decision/survey-framework";

describe("customer-research PostGIS repository helpers", () => {
	test("maps UI sectors cleanly into valid decision sectors", () => {
		expect(toStudySector("retail")).toBe("retail");
		expect(toStudySector("fmcg")).toBe("retail");
		expect(toStudySector("logistics")).toBe("logistics");
		expect(toStudySector("technology")).toBe("enterprise");
	});

	test("builds strict §2.3 SegmentProfile objects passing Zod validation", () => {
		for (const sample of SEED_CUSTOMER_RECORDS) {
			const profile = buildStrictSegmentProfile(sample);
			const parsed = segmentProfileSchema.safeParse(profile);
			expect(parsed.success).toBe(true);
		}
	});

	test("round-trips a persisted PublishedSurveyStudy back into CustomerResearchRecord", () => {
		const sample = SEED_CUSTOMER_RECORDS[0];
		const study: PublishedSurveyStudy = {
			studyId: "11111111-1111-4111-8111-111111111111",
			code: toCustomerResearchStudyCode(sample.id),
			sector: "retail",
			title: { vi: "Test", en: "Test" },
			segment: sample.segmentLabel,
			segmentProfile: buildStrictSegmentProfile(sample),
			method: `MIS Customer Research [ui_sector=${sample.sector}|origin=${sample.origin}|ward=${sample.wardOrCommune}]`,
			sampleSize: sample.sampleSize,
			periodStart: "2026-01-01",
			periodEnd: "2026-12-31",
			periodLabel: sample.periodLabel,
			sourceName: sample.sourceLabel,
			sourceUrl: null,
			isDemo: true,
			publicationStatus: "published",
			verifiedAt: null,
			coveredGeoIds: ["geo-01"],
			questions: [],
			aggregates: [
				{
					aggregateId: "a1",
					questionId: "q1",
					questionCode: "UNMET_NEEDS_RATE",
					geoId: "geo-01",
					sampleSize: sample.sampleSize,
					optionLabel: sample.painPoint,
					valuePercent: sample.unmetNeedsRate,
					valueNumeric: null,
					unit: "%",
					qualityStatus: "supported",
				},
				...sample.preferredChannels.map((ch, idx) => ({
					aggregateId: `ch-${idx}`,
					questionId: "q2",
					questionCode: "PURCHASE_CHANNEL_PREFERENCE",
					geoId: "geo-01",
					sampleSize: sample.sampleSize,
					optionLabel: ch.channel,
					valuePercent: ch.sharePercent,
					valueNumeric: null,
					unit: "%",
					qualityStatus: "supported" as const,
				})),
				{
					aggregateId: "wtp",
					questionId: "q3",
					questionCode: "WILLINGNESS_TO_PAY_BAND",
					geoId: "geo-01",
					sampleSize: sample.sampleSize,
					optionLabel: sample.wtpBand,
					valuePercent: 100,
					valueNumeric: null,
					unit: "%",
					qualityStatus: "supported",
				},
			],
		};

		const mapped = mapStudyToCustomerResearchRecords(
			study,
			new Map([["geo-01", { code: "01", name: "Hà Nội" }]]),
		);
		expect(mapped).toHaveLength(1);
		expect(mapped[0]).toMatchObject({
			id: sample.id,
			provinceCode: "01",
			wardOrCommune: sample.wardOrCommune,
			sector: sample.sector,
			unmetNeedsRate: sample.unmetNeedsRate,
			wtpBand: sample.wtpBand,
		});
	});

	test("validates sync payloads and rejects invalid channel sums or oversized batches", () => {
		const valid = customerResearchSyncPayloadSchema.safeParse({
			record: SEED_CUSTOMER_RECORDS[0],
		});
		expect(valid.success).toBe(true);

		const badSum = customerResearchSyncPayloadSchema.safeParse({
			record: {
				...SEED_CUSTOMER_RECORDS[0],
				preferredChannels: [{ channel: "Shopee", sharePercent: 50 }],
			},
		});
		expect(badSum.success).toBe(false);

		const tooMany = customerResearchSyncPayloadSchema.safeParse({
			records: Array.from({ length: 26 }, (_, i) => ({
				...SEED_CUSTOMER_RECORDS[0],
				id: `u-${i}`,
			})),
		});
		expect(tooMany.success).toBe(false);
	});

	test("classifies external non-CR DB studies as seed origin while CR- user studies map to user origin", () => {
		const sample = SEED_CUSTOMER_RECORDS[0];
		const baseStudy: PublishedSurveyStudy = {
			studyId: "22222222-2222-4222-8222-222222222222",
			code: "LOCAL-PILOT-RETAIL",
			sector: "retail",
			title: { vi: "Pilot", en: "Pilot" },
			segment: sample.segmentLabel,
			segmentProfile: buildStrictSegmentProfile(sample),
			method: "Structured CAPI interview",
			sampleSize: sample.sampleSize,
			periodStart: "2026-01-01",
			periodEnd: "2026-12-31",
			periodLabel: "H1 2026",
			sourceName: "Pilot",
			sourceUrl: null,
			isDemo: true,
			publicationStatus: "published",
			verifiedAt: null,
			coveredGeoIds: ["geo-01"],
			questions: [],
			aggregates: [
				{
					aggregateId: "a1",
					questionId: "q1",
					questionCode: "UNMET_NEEDS_RATE",
					geoId: "geo-01",
					sampleSize: sample.sampleSize,
					optionLabel: sample.painPoint,
					valuePercent: 72,
					valueNumeric: null,
					unit: "%",
					qualityStatus: "supported",
				},
			],
		};

		const externalMapped = mapStudyToCustomerResearchRecords(
			baseStudy,
			new Map([["geo-01", { code: "01", name: "Hà Nội" }]]),
		);
		expect(externalMapped[0]?.origin).toBe("seed");
		expect(externalMapped[0]).toMatchObject({
			wardOrCommune: "",
			preferredChannels: [],
			wtpBand: "",
			purchaseFrequency: "",
		});
		const mapWithRate = (valuePercent: number | null) =>
			mapStudyToCustomerResearchRecords(
				{
					...baseStudy,
					aggregates: [{ ...baseStudy.aggregates[0], valuePercent }],
				},
				new Map([["geo-01", { code: "01", name: "Hà Nội" }]]),
			);
		expect(mapWithRate(null)).toEqual([]);
		expect(mapWithRate(0)[0]?.unmetNeedsRate).toBe(0);
		expect(mapWithRate(72.45)[0]?.unmetNeedsRate).toBe(72.45);

		const crUserMapped = mapStudyToCustomerResearchRecords(
			{
				...baseStudy,
				code: "CR-USER-1",
				method: "MIS Customer Research [ui_sector=retail|origin=user]",
			},
			new Map([["geo-01", { code: "01", name: "Hà Nội" }]]),
		);
		expect(crUserMapped[0]?.origin).toBe("user");
	});
});

test("rejects duplicate channel names even with different case and accent marks", () => {
	const record = {
		...SEED_CUSTOMER_RECORDS[0],
		id: "user-sample",
		origin: "user",
		preferredChannels: [
			{ channel: "Cửa hàng", sharePercent: 70 },
			{ channel: "cua HANG", sharePercent: 30 },
		],
	};
	expect(customerResearchSyncPayloadSchema.safeParse({ record }).success).toBe(
		false,
	);
});
