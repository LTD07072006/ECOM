import { expect, test } from "bun:test";
import { aggregatePilotSurveyCsv } from "../../src/features/decision/pilot-survey-aggregator";
import { parseSurveyAggregateImport } from "../../src/features/decision/survey-import";
import { inspectSurveyData } from "../../src/features/decision/survey-quality";

const PILOT_PROVINCE_CODES = new Set(["01", "79", "48"]);
const PROVINCE_CATALOG = [
	{ id: "geo-01", code: "01" },
	{ id: "geo-79", code: "79" },
	{ id: "geo-48", code: "48" },
];

test("rejects PII column headers and embedded email or phone values under Law 91/2025/QH15", () => {
	expect(() =>
		aggregatePilotSurveyCsv(
			"respondent_id,province_code,customer_type,indicator_code,response_value,email\nr1,01,b2c,UNMET_NEEDS_RATE,yes,a@b.com",
			{
				indicatorCode: "UNMET_NEEDS_RATE",
				validProvinceCodes: PILOT_PROVINCE_CODES,
			},
		),
	).toThrow(/PII guard/i);

	expect(() =>
		aggregatePilotSurveyCsv(
			"respondent_id,province_code,customer_type,indicator_code,response_value,sdt\nr1,01,b2c,UNMET_NEEDS_RATE,yes,0912345678",
			{
				indicatorCode: "UNMET_NEEDS_RATE",
				validProvinceCodes: PILOT_PROVINCE_CODES,
			},
		),
	).toThrow(/PII guard/i);

	expect(() =>
		aggregatePilotSurveyCsv(
			"respondent_id,province_code,customer_type,indicator_code,response_value,cccd\nr1,01,b2c,UNMET_NEEDS_RATE,yes,001099001234",
			{
				indicatorCode: "UNMET_NEEDS_RATE",
				validProvinceCodes: PILOT_PROVINCE_CODES,
			},
		),
	).toThrow(/PII guard/i);

	expect(() =>
		aggregatePilotSurveyCsv(
			"respondent_id,province_code,customer_type,indicator_code,response_value,ho_ten\nr1,01,b2c,UNMET_NEEDS_RATE,yes,Nguyen Van A",
			{
				indicatorCode: "UNMET_NEEDS_RATE",
				validProvinceCodes: PILOT_PROVINCE_CODES,
			},
		),
	).toThrow(/PII guard/i);

	expect(() =>
		aggregatePilotSurveyCsv(
			"respondent_id,province_code,customer_type,indicator_code,response_value\nr1,01,b2c,UNMET_NEEDS_RATE,contact user@company.vn",
			{
				indicatorCode: "UNMET_NEEDS_RATE",
				validProvinceCodes: PILOT_PROVINCE_CODES,
			},
		),
	).toThrow(/PII guard.*email/i);

	expect(() =>
		aggregatePilotSurveyCsv(
			"respondent_id,province_code,customer_type,indicator_code,response_value\nr1,01,b2c,UNMET_NEEDS_RATE,call 0912345678",
			{
				indicatorCode: "UNMET_NEEDS_RATE",
				validProvinceCodes: PILOT_PROVINCE_CODES,
			},
		),
	).toThrow(/PII guard.*phone/i);
});

test("aggregates UNMET_NEEDS_RATE across pilot provinces, tracks exclusions, and round-trips through survey-import", () => {
	const raw = [
		"respondent_id,province_code,customer_type,indicator_code,response_value,is_valid,exclusion_reason",
		"HN-01,01,b2c,UNMET_NEEDS_RATE,yes,true,",
		"HN-02,1,b2c,UNMET_NEEDS_RATE,no,true,",
		"HN-03,01,b2c,UNMET_NEEDS_RATE,có,true,",
		"HN-04,01,b2c,UNMET_NEEDS_RATE,yes,false,speeder",
		"HCM-01,79,b2c,UNMET_NEEDS_RATE,yes,true,",
		"HCM-02,79,b2c,UNMET_NEEDS_RATE,,true,",
		"DN-01,48,b2c,UNMET_NEEDS_RATE,không,true,",
		"DN-02,48,b2c,PURCHASE_CHANNEL_PREFERENCE,Shopee,true,",
	].join("\n");

	const result = aggregatePilotSurveyCsv(raw, {
		indicatorCode: "UNMET_NEEDS_RATE",
		validProvinceCodes: PILOT_PROVINCE_CODES,
		minSamplePerProvince: 2,
	});

	expect(result.summary.totalMatchingRows).toBe(7);
	expect(result.summary.validRespondents).toBe(5);
	expect(result.summary.excludedRespondents).toBe(2);
	expect(result.summary.exclusionReasons).toEqual({
		speeder: 1,
		blank_response: 1,
	});
	expect(result.summary.warnings).toEqual([
		"Province 48 has sampleSize=1, below minSamplePerProvince=2.",
		"Province 79 has sampleSize=1, below minSamplePerProvince=2.",
	]);

	expect(result.rows).toEqual([
		{
			provinceCode: "01",
			sampleSize: 3,
			optionLabel: "Unmet need reported",
			valuePercent: 66.67,
		},
		{
			provinceCode: "48",
			sampleSize: 1,
			optionLabel: "Unmet need reported",
			valuePercent: 0,
		},
		{
			provinceCode: "79",
			sampleSize: 1,
			optionLabel: "Unmet need reported",
			valuePercent: 100,
		},
	]);

	const imported = parseSurveyAggregateImport(result.csv, PROVINCE_CATALOG);
	expect(imported).toHaveLength(3);
	expect(imported[1]?.valuePercent).toBe(0);
});

test("aggregates multi-option semicolon indicators, deduplicates respondent choices, and passes survey quality checks", () => {
	for (const [indicatorCode, sampleType, values] of [
		[
			"PURCHASE_CHANNEL_PREFERENCE",
			"b2c",
			["Shopee; Direct store; shopee", "Direct store"],
		],
		[
			"WILLINGNESS_TO_PAY_BAND",
			"b2c",
			["200k-500k VND", "200k-500k VND; 500k-1M VND"],
		],
		["PURCHASE_FREQUENCY", "b2c", ["Monthly", "Weekly; Monthly"]],
		[
			"B2B_SUPPLIER_CRITERIA",
			"b2b",
			["Cold-chain SLA; ISO compliance", "Cold-chain SLA"],
		],
	] as const) {
		const raw = [
			"respondent_id,province_code,customer_type,indicator_code,response_value",
			`P1,01,${sampleType},${indicatorCode},${values[0]}`,
			`P2,01,${sampleType},${indicatorCode},${values[1]}`,
			`P3,79,${sampleType},${indicatorCode},${values[0]}`,
			`P4,79,${sampleType},${indicatorCode},${values[1]}`,
		].join("\n");

		const result = aggregatePilotSurveyCsv(raw, {
			indicatorCode,
			validProvinceCodes: PILOT_PROVINCE_CODES,
			minSamplePerProvince: 1,
		});

		const imported = parseSurveyAggregateImport(result.csv, PROVINCE_CATALOG);
		const inspected = inspectSurveyData({
			studyId: `study-${indicatorCode}`,
			sector: "retail",
			code: `PILOT-${indicatorCode}`,
			periodStart: "2026-10-01",
			periodEnd: "2026-12-01",
			periodLabel: "Q4 2026",
			segment: sampleType === "b2b" ? "B2B buyers" : "B2C urban",
			segmentProfile: {
				customerType: sampleType,
				geography: "Ha Noi & HCMC urban clusters",
				demographicsOrOrg:
					sampleType === "b2b" ? "Mid-market distributors" : "Ages 22-40",
				behavior: "Omnichannel purchasing",
				needsWants: "Verified quality & fulfillment speed",
			},
			method: "Pilot structured questionnaire",
			sourceName: "ECOM Pilot Survey",
			sourceUrl: "https://research.ecom-pilot.vn/study-2026",
			sampleSize: 4,
			isDemo: false,
			verifiedAt: null,
			publicationStatus: "draft",
			rows: imported.map((item, idx) => ({
				id: `row-${idx + 1}`,
				geoId: item.geoId,
				provinceCode: item.geoId.replace("geo-", ""),
				provinceName: item.geoId,
				questionId: `q-${indicatorCode}`,
				questionCode: indicatorCode,
				optionLabel: item.optionLabel,
				sampleSize: item.sampleSize,
				valuePercent: item.valuePercent,
				unit: "%",
				qualityStatus: "supported",
			})),
		});

		expect(inspected.publicationIssues).toEqual([]);
		expect(
			[...inspected.rowIssues.values()].every((issues) => issues.length === 0),
		).toBe(true);
		expect(inspected.reviewIssues).not.toContain("b2bMetricOnB2cSegment");
		expect(result.rows.find((r) => r.provinceCode === "01")?.valuePercent).toBe(
			100,
		);
	}
});

test("rejects B2B_SUPPLIER_CRITERIA on b2c rows, duplicate respondent IDs, and unknown provinces", () => {
	expect(() =>
		aggregatePilotSurveyCsv(
			"respondent_id,province_code,customer_type,indicator_code,response_value\nr1,01,b2c,B2B_SUPPLIER_CRITERIA,ISO",
			{
				indicatorCode: "B2B_SUPPLIER_CRITERIA",
				validProvinceCodes: PILOT_PROVINCE_CODES,
			},
		),
	).toThrow(/cannot include customer_type 'b2c'/i);

	expect(() =>
		aggregatePilotSurveyCsv(
			"respondent_id,province_code,customer_type,indicator_code,response_value\nr1,01,b2c,UNMET_NEEDS_RATE,yes\nr1,79,b2c,UNMET_NEEDS_RATE,no",
			{
				indicatorCode: "UNMET_NEEDS_RATE",
				validProvinceCodes: PILOT_PROVINCE_CODES,
			},
		),
	).toThrow(/Duplicate respondent_id 'r1'.*row 3/i);

	expect(() =>
		aggregatePilotSurveyCsv(
			"respondent_id,province_code,customer_type,indicator_code,response_value\nr1,99,b2c,UNMET_NEEDS_RATE,yes",
			{
				indicatorCode: "UNMET_NEEDS_RATE",
				validProvinceCodes: PILOT_PROVINCE_CODES,
			},
		),
	).toThrow(/row 2: unknown province_code '99'/i);
});
