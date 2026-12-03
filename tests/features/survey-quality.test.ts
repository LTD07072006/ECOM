import { expect, test } from "bun:test";
import { demoCatalog } from "../../src/db/seed-data";
import { sectorScenarios } from "../../src/features/decision/model";
import {
	buildSurveyQualityReport,
	inspectSurveyData,
	type SurveyQualityInput,
} from "../../src/features/decision/survey-quality";
import type { Catalog } from "../../src/features/geography/types";

const provinces = demoCatalog.geographies.filter(
	(geo) => geo.level === "province",
);
const selected = provinces.slice(0, 2);
const study: SurveyQualityInput = {
	studyId: "test-study",
	code: "NEXT15",
	sector: "retail",
	periodStart: "2025-01-01",
	periodEnd: "2025-12-31",
	periodLabel: "2025",
	segment: "Urban households",
	method: "Stratified survey",
	sourceName: "Test report",
	sourceUrl: "https://example.test/report",
	sampleSize: 120,
	isDemo: false,
	verifiedAt: null,
	publicationStatus: "draft",
	rows: selected.map((province, index) => ({
		id: `row-${index}`,
		geoId: province.id,
		provinceCode: province.code,
		provinceName: province.displayName,
		questionId: "needs",
		questionCode: "UNMET_NEEDS_RATE",
		optionLabel: "Unmet",
		sampleSize: 60,
		valuePercent: index * 40,
		unit: "%",
		qualityStatus: "supported",
	})),
};

const catalog: Catalog = {
	...demoCatalog,
	mode: "database",
	publicationStatus: "published",
	observations: selected.flatMap((province) =>
		sectorScenarios.retail.criteria.map((criterion) => ({
			...demoCatalog.observations[0],
			id: `${province.id}-${criterion.code}`,
			geoId: province.id,
			indicator: criterion.code,
			unit: criterion.unit,
			value: 10,
			period: "2025",
			quality: "verified" as const,
			scoreEligible: false,
		})),
	),
};

test("previews coverage and unapproved criteria without blocking publication of a valid draft", () => {
	const report = buildSurveyQualityReport(study, catalog, "revision");
	expect(report.publicationIssues).toEqual([]);
	expect(report.evidenceStatus).toBe("self_reported");
	expect(report.coverage).toMatchObject({
		total: provinces.length,
		covered: 2,
		referenceCovered: 2,
	});
	expect(report.rows[0]).toMatchObject({ valuePercent: 0, issues: [] });
	expect(report.scoringIssues).toEqual(["notVerified", "noMacroPair"]);
	expect(
		report.criteria.every((criterion) => criterion.unapproved.length === 2),
	).toBe(true);
});

test("identifies missing data, missing report source and duplicate rows independently", () => {
	const first = study.rows[0];
	const invalid = inspectSurveyData({
		...study,
		sourceUrl: null,
		rows: [
			{ ...first, valuePercent: null },
			{ ...first, id: "duplicate" },
		],
	});
	expect(invalid.publicationIssues).toEqual(["invalidRows"]);
	expect(invalid.reviewIssues).toContain("missingSource");
	expect(invalid.rowIssues.get(first.id)).toEqual([
		"duplicateAggregate",
		"missingValue",
	]);
	expect(invalid.rowIssues.get("duplicate")).toEqual(["duplicateAggregate"]);
});

test("identifies both provinces with an incompatible indicator and accepts a verified compatible pair", () => {
	const [first, second] = selected;
	const verified: SurveyQualityInput = {
		...study,
		publicationStatus: "published",
		verifiedAt: "2026-01-01",
		rows: study.rows.map((row) => ({ ...row, qualityStatus: "verified" })),
	};
	const approved: Catalog = {
		...catalog,
		observations: catalog.observations.map((observation) => ({
			...observation,
			scoreEligible: true,
		})),
	};
	expect(
		buildSurveyQualityReport(verified, approved, "").scoringIssues,
	).toEqual([]);
	const broken: Catalog = {
		...approved,
		observations: approved.observations.map((observation, index) =>
			index === 0 ? { ...observation, periodStart: "2020-01-01" } : observation,
		),
	};
	const report = buildSurveyQualityReport(verified, broken, "");
	expect(report.scoringIssues).toEqual(["noMacroPair"]);
	expect(report.criteria[0].incompatible).toEqual([first.id, second.id]);
	const earlier: Catalog = {
		...approved,
		observations: approved.observations.map((observation) => ({
			...observation,
			period: "2024",
		})),
	};
	const earlierReport = buildSurveyQualityReport(verified, earlier, "");
	expect(earlierReport.scoringIssues).toContain("noMacroPair");
	expect(earlierReport.criteria[0].periodMismatch).toEqual([
		first.id,
		second.id,
	]);
});

test("flags B2B_SUPPLIER_CRITERIA on B2C segment and surfaces §2.5 disclosures", () => {
	const mismatched = buildSurveyQualityReport(
		{
			...study,
			segmentProfile: {
				customerType: "b2c",
				geography: "Hanoi",
				demographicsOrOrg: "Retail consumers",
				behavior: "Online buyers",
				needsWants: "Fast delivery",
			},
			rows: study.rows.map((row) => ({
				...row,
				questionCode: "B2B_SUPPLIER_CRITERIA",
				optionLabel: "Quality certification",
			})),
		},
		catalog,
		"rev-b2b",
	);
	expect(mismatched.reviewIssues).toContain("b2bMetricOnB2cSegment");
	expect(
		mismatched.disclosures.some(
			(item) => item.missingField === "b2bSegmentMismatch",
		),
	).toBe(true);

	const wtpReport = buildSurveyQualityReport(
		{
			...study,
			rows: study.rows.map((row) => ({
				...row,
				questionCode: "WILLINGNESS_TO_PAY_BAND",
				optionLabel: "1M-2M VND",
			})),
		},
		catalog,
		"rev-wtp",
	);
	expect(wtpReport.disclosures[0]).toMatchObject({
		indicatorCode: "WILLINGNESS_TO_PAY_BAND",
		severity: "warning",
	});
});
