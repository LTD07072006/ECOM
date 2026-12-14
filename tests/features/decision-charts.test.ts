import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { demoCatalog } from "../../src/db/seed-data";
import {
	buildProvinceComparisonChartData,
	buildRadarChartData,
	buildSurveyDistributionCharts,
	buildTwoAxisScatterData,
} from "../../src/features/decision/decision-charts";
import { criteria, sectorScenarios } from "../../src/features/decision/model";
import { SurveyDistributionChart } from "../../src/features/decision/SurveyDistributionChart";
import type { PublishedSurveyStudy } from "../../src/features/decision/survey-evidence-repository";
import { getProfile } from "../../src/features/geography/domain";
import { LocaleProvider } from "../../src/lib/i18n/provider";

test("buildProvinceComparisonChartData normalizes positive values and preserves nulls", () => {
	const baseProfiles = demoCatalog.geographies
		.filter((geo) => geo.level === "province")
		.slice(0, 2)
		.map((geo) => getProfile(demoCatalog, geo.id))
		.filter((item): item is NonNullable<typeof item> => item !== null);
	expect(baseProfiles.length).toBe(2);

	const obsTemplate = baseProfiles[0].observations[0];
	expect(obsTemplate).toBeDefined();

	const profilesWithObs = [
		{
			...baseProfiles[0],
			observations: [
				{
					...obsTemplate,
					indicator: "RETAIL_TOTAL",
					label: "Retail sales",
					value: 1000,
					quality: "verified" as const,
					unit: "billion VND",
					period: "2025",
				},
				{
					...obsTemplate,
					indicator: "LABOR_FORCE",
					label: "Labour force",
					value: 5000,
					quality: "verified" as const,
					unit: "thousand people",
					period: "2025",
				},
			],
		},
		{
			...baseProfiles[1],
			observations: [
				{
					...obsTemplate,
					indicator: "LABOR_FORCE",
					label: "Labour force",
					value: 2500,
					quality: "verified" as const,
					unit: "thousand people",
					period: "2025",
				},
			],
		},
	];

	const data = buildProvinceComparisonChartData(
		profilesWithObs,
		criteria,
		[60, 40],
	);
	expect(data.series.length).toBe(2);
	expect(data.groups[0].code).toBe("RETAIL_TOTAL");
	expect(data.groups[0].weightPercent).toBe(60);
	expect(data.groups[0].bars[0].normalizedPercent).toBe(100);
	expect(data.groups[0].bars[1].value).toBeNull();
	expect(data.groups[0].bars[1].normalizedPercent).toBeNull();
	expect(data.groups[1].bars[1].normalizedPercent).toBe(50);

	const scatter = buildTwoAxisScatterData(profilesWithObs, criteria);
	expect(scatter).not.toBeNull();
	expect(scatter?.points.length).toBe(1);
	expect(scatter?.incompleteProvinces.length).toBe(1);
	expect(buildRadarChartData(profilesWithObs, criteria)).toBeNull();
});

test("buildRadarChartData builds polygons when sector has 3+ criteria", () => {
	const profiles = demoCatalog.geographies
		.slice(1, 3)
		.map((geo) => getProfile(demoCatalog, geo.id))
		.filter((item): item is NonNullable<typeof item> => item !== null);
	const mfgCriteria = sectorScenarios.manufacturing.criteria;
	const radar = buildRadarChartData(profiles, mfgCriteria);

	expect(radar).not.toBeNull();
	expect(radar?.axes.length).toBe(4);
	expect(radar?.polygons.length).toBe(2);
	expect(buildTwoAxisScatterData(profiles, mfgCriteria)).toBeNull();
});

test("buildSurveyDistributionCharts groups PURCHASE_CHANNEL_PREFERENCE and WILLINGNESS_TO_PAY_BAND", () => {
	const profiles = demoCatalog.geographies
		.slice(1, 3)
		.map((geo) => getProfile(demoCatalog, geo.id))
		.filter((item): item is NonNullable<typeof item> => item !== null);
	const p1 = profiles[0];
	const p2 = profiles[1];
	const namesById = new Map([
		[p1.id, p1.displayName],
		[p2.id, p2.displayName],
	]);

	const study: PublishedSurveyStudy = {
		studyId: "00000000-0000-4000-8000-000000000401",
		code: "SURV-CHART-01",
		sector: "retail",
		title: { vi: "Khảo sát kênh & WTP", en: "Channel & WTP Survey" },
		segment: "B2C Urban",
		method: "CAPI",
		sampleSize: 120,
		periodStart: "2026-10-01",
		periodEnd: "2026-11-01",
		periodLabel: "Q4 2026",
		sourceName: "Pilot Survey",
		sourceUrl: "https://example.org/survey-chart",
		isDemo: true,
		coveredGeoIds: [p1.id, p2.id],
		questions: [
			{
				questionId: "q-wtp",
				questionCode: "WILLINGNESS_TO_PAY_BAND",
				prompt: { vi: "Mức giá chi trả", en: "WTP band" },
				responseType: "scale",
			},
			{
				questionId: "q-ch",
				questionCode: "PURCHASE_CHANNEL_PREFERENCE",
				prompt: { vi: "Kênh mua ưu tiên", en: "Preferred channel" },
				responseType: "multi_choice",
			},
		],
		aggregates: [
			{
				aggregateId: "a1",
				questionId: "q-wtp",
				questionCode: "WILLINGNESS_TO_PAY_BAND",
				geoId: p1.id,
				sampleSize: 60,
				optionLabel: "200k-500k VND",
				valuePercent: 52,
				valueNumeric: null,
				unit: "%",
				qualityStatus: "supported",
			},
			{
				aggregateId: "a2",
				questionId: "q-ch",
				questionCode: "PURCHASE_CHANNEL_PREFERENCE",
				geoId: p1.id,
				sampleSize: 60,
				optionLabel: "TMĐT + Cửa hàng",
				valuePercent: 68,
				valueNumeric: null,
				unit: "%",
				qualityStatus: "supported",
			},
			{
				aggregateId: "a3",
				questionId: "q-ch",
				questionCode: "PURCHASE_CHANNEL_PREFERENCE",
				geoId: p2.id,
				sampleSize: 60,
				optionLabel: "Siêu thị hiện đại",
				valuePercent: 45,
				valueNumeric: null,
				unit: "%",
				qualityStatus: "supported",
			},
		],
	};

	const numeric = {
		...study,
		aggregates: [
			{
				...study.aggregates[0],
				valuePercent: null,
				valueNumeric: 42,
				unit: "people",
			},
		],
	};
	for (const [locale, label] of [
		["vi", "42 người"],
		["en", "42 people"],
	] as const) {
		const children = createElement(SurveyDistributionChart, {
			studies: [numeric],
			selectedProvinces: [
				{ id: p1.id, code: "01", displayName: p1.displayName },
			],
		});
		expect(
			renderToStaticMarkup(createElement(LocaleProvider, { locale, children })),
		).toContain(label);
	}

	const chartsAll = buildSurveyDistributionCharts(
		[study],
		[p1.id, p2.id],
		namesById,
	);
	expect(chartsAll.length).toBe(2);
	// PURCHASE_CHANNEL_PREFERENCE has priority 1 before WILLINGNESS_TO_PAY_BAND (priority 2)
	expect(chartsAll[0].canonicalCode).toBe("PURCHASE_CHANNEL_PREFERENCE");
	expect(chartsAll[0].isDemo).toBe(true);
	expect(chartsAll[1].canonicalCode).toBe("WILLINGNESS_TO_PAY_BAND");
	expect(chartsAll[1].caveat.vi).toContain("tự khai");

	const chartsFiltered = buildSurveyDistributionCharts(
		[study],
		[p2.id],
		namesById,
	);
	expect(chartsFiltered.length).toBe(1);
	expect(chartsFiltered[0].provinces.length).toBe(1);
	expect(chartsFiltered[0].provinces[0].geoId).toBe(p2.id);

	expect(buildSurveyDistributionCharts([], [p1.id], namesById)).toEqual([]);
});
