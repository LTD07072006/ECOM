import { expect, test } from "bun:test";
import { parseSurveyAggregateImport } from "../../src/features/decision/survey-import";

test("parses quoted CSV fields and preserves commas in option labels", () => {
	const result = parseSurveyAggregateImport(
		'geoId,sampleSize,optionLabel,valuePercent\ngeo-a,120,"In-store, online",42.5',
	);

	expect(result).toEqual([
		{
			geoId: "geo-a",
			sampleSize: 120,
			optionLabel: "In-store, online",
			valuePercent: 42.5,
		},
	]);
});

test("parses TSV and rejects missing required columns", () => {
	const result = parseSurveyAggregateImport(
		"geoId\tsampleSize\toptionLabel\tvaluePercent\ngeo-a\t10\tPreference\t25",
	);
	expect(result[0]?.sampleSize).toBe(10);

	expect(() =>
		parseSurveyAggregateImport("geoId,sampleSize\ngeo-a,10"),
	).toThrow(/requires columns/i);
});

test("rejects malformed aggregate rows with actionable row numbers", () => {
	expect(() =>
		parseSurveyAggregateImport(
			"geoId,sampleSize,optionLabel,valuePercent\ngeo-a,0,Preference,20\ngeo-b,10,Preference,120",
		),
	).toThrow(/row 2/i);
});

test("rejects missing percentages and preserves an explicit zero", () => {
	const header = "geoId,sampleSize,optionLabel,valuePercent\n";
	expect(() =>
		parseSurveyAggregateImport(`${header}geo-a,10,Preference,`),
	).toThrow(/valuePercent/);
	expect(
		parseSurveyAggregateImport(`${header}geo-a,10,Preference,0`)[0]
			.valuePercent,
	).toBe(0);
});
