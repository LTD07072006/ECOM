import type { Profile } from "../geography/types";
import type { CriterionDefinition } from "./model";
import type { PublishedSurveyStudy } from "./survey-evidence-repository";
import {
	type CanonicalNeedsWantsCode,
	resolveNeedsWantsIndicator,
} from "./survey-framework";

export const CHART_SERIES_COLORS = [
	"#0f766e",
	"#1d4ed8",
	"#b45309",
	"#7c3aed",
	"#be123c",
	"#374151",
] as const;

export type ChartSeries = {
	geoId: string;
	code: string;
	name: string;
	color: string;
};

export type ComparisonBarItem = {
	geoId: string;
	code: string;
	name: string;
	color: string;
	value: number | null;
	normalizedPercent: number | null;
	period: string | null;
};

export type ComparisonCriterionGroup = {
	code: string;
	label: string;
	unit: string;
	weightPercent: number;
	maxValue: number | null;
	bars: ComparisonBarItem[];
};

export type ProvinceComparisonChartData = {
	series: ChartSeries[];
	groups: ComparisonCriterionGroup[];
};

export function seriesColorForIndex(index: number): string {
	return CHART_SERIES_COLORS[index % CHART_SERIES_COLORS.length];
}

export type ChartLabelFormatters = {
	label?: (criterion: CriterionDefinition) => string;
	unit?: (unit: string) => string;
};

export function buildProvinceComparisonChartData(
	profiles: readonly Profile[],
	criteria: readonly CriterionDefinition[],
	weights: readonly number[],
	formatters?: ChartLabelFormatters,
): ProvinceComparisonChartData {
	const series: ChartSeries[] = profiles.map((profile, idx) => ({
		geoId: profile.id,
		code: profile.code,
		name: profile.displayName,
		color: seriesColorForIndex(idx),
	}));

	const groups: ComparisonCriterionGroup[] = criteria.map((criterion, cIdx) => {
		const rawEntries = profiles.map((profile, pIdx) => {
			const obs = profile.observations.find(
				(item) => item.indicator === criterion.code,
			);
			const value =
				obs &&
				obs.quality !== "unavailable" &&
				typeof obs.value === "number" &&
				Number.isFinite(obs.value)
					? obs.value
					: null;
			return {
				series: series[pIdx],
				value,
				period: obs?.period ?? null,
			};
		});

		const finiteValues = rawEntries
			.map((entry) => entry.value)
			.filter((value): value is number => value !== null);
		const maxValue = finiteValues.length > 0 ? Math.max(...finiteValues) : null;
		const minValue = finiteValues.length > 0 ? Math.min(...finiteValues) : null;

		const bars: ComparisonBarItem[] = rawEntries.map((entry) => {
			let normalizedPercent: number | null = null;
			if (entry.value !== null && maxValue !== null && minValue !== null) {
				if (minValue < 0) {
					const span = maxValue - minValue;
					normalizedPercent =
						span > 0
							? Math.min(
									100,
									Math.max(0, ((entry.value - minValue) / span) * 100),
								)
							: 50;
				} else if (maxValue > 0) {
					normalizedPercent = Math.min(
						100,
						Math.max(0, (entry.value / maxValue) * 100),
					);
				} else {
					normalizedPercent = 0;
				}
			}
			return {
				geoId: entry.series.geoId,
				code: entry.series.code,
				name: entry.series.name,
				color: entry.series.color,
				value: entry.value,
				normalizedPercent,
				period: entry.period,
			};
		});

		return {
			code: criterion.code,
			label: formatters?.label ? formatters.label(criterion) : criterion.label,
			unit: formatters?.unit ? formatters.unit(criterion.unit) : criterion.unit,
			weightPercent: Number.isFinite(weights[cIdx]) ? weights[cIdx] : 0,
			maxValue,
			bars,
		};
	});

	return { series, groups };
}

export type RadarAxis = {
	code: string;
	label: string;
	unit: string;
	angleRad: number;
	labelX: number;
	labelY: number;
	endX: number;
	endY: number;
};

export type RadarVertex = {
	code: string;
	x: number;
	y: number;
	value: number | null;
	normalizedPercent: number | null;
};

export type RadarSeriesPolygon = ChartSeries & {
	points: string;
	hasMissingValues: boolean;
	vertices: RadarVertex[];
};

export type RadarChartData = {
	cx: number;
	cy: number;
	radius: number;
	axes: RadarAxis[];
	polygons: RadarSeriesPolygon[];
};

export function buildRadarChartData(
	profiles: readonly Profile[],
	criteria: readonly CriterionDefinition[],
	options: {
		cx?: number;
		cy?: number;
		radius?: number;
	} & ChartLabelFormatters = {},
): RadarChartData | null {
	if (criteria.length < 3 || profiles.length === 0) return null;

	const cx = options.cx ?? 210;
	const cy = options.cy ?? 165;
	const radius = options.radius ?? 108;
	const comparison = buildProvinceComparisonChartData(
		profiles,
		criteria,
		criteria.map(() => 0),
		{ label: options.label, unit: options.unit },
	);

	const axes: RadarAxis[] = criteria.map((criterion, idx) => {
		const angleRad = -Math.PI / 2 + (idx * 2 * Math.PI) / criteria.length;
		const cos = Math.cos(angleRad);
		const sin = Math.sin(angleRad);
		return {
			code: criterion.code,
			label: options.label ? options.label(criterion) : criterion.label,
			unit: options.unit ? options.unit(criterion.unit) : criterion.unit,
			angleRad,
			endX: Number((cx + radius * cos).toFixed(2)),
			endY: Number((cy + radius * sin).toFixed(2)),
			labelX: Number((cx + (radius + 22) * cos).toFixed(2)),
			labelY: Number((cy + (radius + 22) * sin).toFixed(2)),
		};
	});

	const polygons: RadarSeriesPolygon[] = comparison.series.map((serie) => {
		const vertices: RadarVertex[] = comparison.groups.map((group, gIdx) => {
			const bar = group.bars.find((b) => b.geoId === serie.geoId);
			const normalized = bar?.normalizedPercent ?? null;
			const ratio = normalized !== null ? normalized / 100 : 0;
			const angleRad = axes[gIdx].angleRad;
			return {
				code: group.code,
				x: Number((cx + radius * ratio * Math.cos(angleRad)).toFixed(2)),
				y: Number((cy + radius * ratio * Math.sin(angleRad)).toFixed(2)),
				value: bar?.value ?? null,
				normalizedPercent: normalized,
			};
		});

		const hasMissingValues = vertices.some(
			(vertex) => vertex.normalizedPercent === null,
		);
		const points = hasMissingValues
			? ""
			: vertices.map((vertex) => `${vertex.x},${vertex.y}`).join(" ");

		return {
			...serie,
			points,
			hasMissingValues,
			vertices,
		};
	});

	return { cx, cy, radius, axes, polygons };
}

export type TwoAxisScatterPoint = ChartSeries & {
	xValue: number;
	yValue: number;
	xPercent: number;
	yPercent: number;
};

export type TwoAxisScatterData = {
	xAxis: { code: string; label: string; unit: string; maxValue: number | null };
	yAxis: { code: string; label: string; unit: string; maxValue: number | null };
	points: TwoAxisScatterPoint[];
	incompleteProvinces: ChartSeries[];
};

export function buildTwoAxisScatterData(
	profiles: readonly Profile[],
	criteria: readonly CriterionDefinition[],
	formatters?: ChartLabelFormatters,
): TwoAxisScatterData | null {
	if (criteria.length !== 2 || profiles.length === 0) return null;

	const comparison = buildProvinceComparisonChartData(
		profiles,
		criteria,
		[50, 50],
		formatters,
	);
	const xGroup = comparison.groups[0];
	const yGroup = comparison.groups[1];
	const points: TwoAxisScatterPoint[] = [];
	const incompleteProvinces: ChartSeries[] = [];

	for (const serie of comparison.series) {
		const xBar = xGroup.bars.find((b) => b.geoId === serie.geoId);
		const yBar = yGroup.bars.find((b) => b.geoId === serie.geoId);
		if (
			xBar &&
			yBar &&
			xBar.value !== null &&
			yBar.value !== null &&
			xBar.normalizedPercent !== null &&
			yBar.normalizedPercent !== null
		) {
			points.push({
				...serie,
				xValue: xBar.value,
				yValue: yBar.value,
				xPercent: Number(xBar.normalizedPercent.toFixed(2)),
				yPercent: Number(yBar.normalizedPercent.toFixed(2)),
			});
		} else {
			incompleteProvinces.push(serie);
		}
	}

	return {
		xAxis: {
			code: xGroup.code,
			label: xGroup.label,
			unit: xGroup.unit,
			maxValue: xGroup.maxValue,
		},
		yAxis: {
			code: yGroup.code,
			label: yGroup.label,
			unit: yGroup.unit,
			maxValue: yGroup.maxValue,
		},
		points,
		incompleteProvinces,
	};
}

export type SurveyDistributionBar = {
	geoId: string;
	provinceName: string;
	color: string;
	valuePercent: number | null;
	valueNumeric: number | null;
	sampleSize: number;
	unit: string;
};

export type SurveyDistributionOption = {
	optionLabel: string;
	bars: SurveyDistributionBar[];
};

export type SurveyDistributionChart = {
	studyId: string;
	studyCode: string;
	studyTitle: { vi: string; en: string };
	questionCode: string;
	canonicalCode: CanonicalNeedsWantsCode | null;
	prompt: { vi: string; en: string };
	sampleSize: number;
	periodLabel: string;
	isDemo: boolean;
	caveat: { vi: string; en: string };
	options: SurveyDistributionOption[];
	provinces: Array<{ geoId: string; name: string; color: string }>;
};

const INDICATOR_CHART_PRIORITY: Record<CanonicalNeedsWantsCode, number> = {
	PURCHASE_CHANNEL_PREFERENCE: 1,
	WILLINGNESS_TO_PAY_BAND: 2,
	UNMET_NEEDS_RATE: 3,
	PURCHASE_FREQUENCY: 4,
	B2B_SUPPLIER_CRITERIA: 5,
};

function chartCaveatForIndicator(code: CanonicalNeedsWantsCode | null): {
	vi: string;
	en: string;
} {
	if (code === "WILLINGNESS_TO_PAY_BAND") {
		return {
			vi: "Khoảng giá sẵn sàng chi trả mang tính tự khai theo câu hỏi khảo sát, không phải giá giao dịch thực tế.",
			en: "Willingness-to-pay bands reflect self-reported survey brackets, not actual transaction prices.",
		};
	}
	if (code === "PURCHASE_CHANNEL_PREFERENCE") {
		return {
			vi: "Câu hỏi đa lựa chọn: tổng tỷ lệ các kênh có thể vượt 100%; không cộng dồn làm tỷ trọng doanh thu.",
			en: "Multi-choice question: channel shares may sum above 100%; do not treat as revenue shares.",
		};
	}
	if (code === "PURCHASE_FREQUENCY") {
		return {
			vi: "Tần suất mua tự khai phụ thuộc khoảng hồi tưởng (recall window) của nghiên cứu.",
			en: "Self-reported purchase frequency depends on the study's recall period.",
		};
	}
	if (code === "B2B_SUPPLIER_CRITERIA") {
		return {
			vi: "Chỉ tiêu ưu tiên nhà cung cấp B2B, cần đối chiếu theo vai trò người quyết định mua hàng.",
			en: "B2B supplier prioritization criteria; interpret alongside the surveyed buyer role.",
		};
	}
	return {
		vi: "Số liệu tổng hợp ẩn danh từ khảo sát đã công bố; gắn cờ DEMO không dùng cho quyết định chính thức.",
		en: "Anonymized aggregates from a published study; DEMO fixtures are excluded from official scoring.",
	};
}

export function buildSurveyDistributionCharts(
	studies: readonly PublishedSurveyStudy[],
	selectedGeoIds: readonly string[],
	provinceNamesById: ReadonlyMap<string, string>,
): SurveyDistributionChart[] {
	const selectedSet =
		selectedGeoIds.length > 0 ? new Set(selectedGeoIds) : null;
	const charts: SurveyDistributionChart[] = [];

	for (const study of studies) {
		const filteredAggs = selectedSet
			? study.aggregates.filter((agg) => selectedSet.has(agg.geoId))
			: study.aggregates;
		if (filteredAggs.length === 0) continue;

		const questionMap = new Map(
			study.questions.map((question) => [question.questionId, question]),
		);

		const groupedByQuestion = new Map<
			string,
			PublishedSurveyStudy["aggregates"]
		>();
		for (const agg of filteredAggs) {
			const bucket = groupedByQuestion.get(agg.questionId) ?? [];
			bucket.push(agg);
			groupedByQuestion.set(agg.questionId, bucket);
		}

		for (const [questionId, aggs] of groupedByQuestion) {
			const question = questionMap.get(questionId);
			const questionCode = question?.questionCode ?? aggs[0].questionCode;
			const spec = resolveNeedsWantsIndicator(questionCode);
			const canonicalCode = spec?.code ?? null;

			const geoOrder = [...new Set(aggs.map((a) => a.geoId))];
			const provinces = geoOrder.map((geoId, idx) => ({
				geoId,
				name: provinceNamesById.get(geoId) ?? geoId,
				color: seriesColorForIndex(idx),
			}));
			const colorByGeo = new Map(provinces.map((p) => [p.geoId, p.color]));
			const nameByGeo = new Map(provinces.map((p) => [p.geoId, p.name]));

			const optionNames = [...new Set(aggs.map((a) => a.optionLabel))];
			const options: SurveyDistributionOption[] = optionNames
				.map((optionLabel) => {
					const matching = aggs.filter((a) => a.optionLabel === optionLabel);
					return {
						optionLabel,
						bars: matching.map((item) => ({
							geoId: item.geoId,
							provinceName: nameByGeo.get(item.geoId) ?? item.geoId,
							color: colorByGeo.get(item.geoId) ?? CHART_SERIES_COLORS[0],
							valuePercent:
								typeof item.valuePercent === "number" &&
								Number.isFinite(item.valuePercent)
									? item.valuePercent
									: null,
							valueNumeric:
								typeof item.valueNumeric === "number" &&
								Number.isFinite(item.valueNumeric)
									? item.valueNumeric
									: null,
							sampleSize: item.sampleSize,
							unit: item.unit,
						})),
					};
				})
				.sort((a, b) => {
					const maxA = Math.max(
						...a.bars.map((bar) => bar.valuePercent ?? bar.valueNumeric ?? 0),
					);
					const maxB = Math.max(
						...b.bars.map((bar) => bar.valuePercent ?? bar.valueNumeric ?? 0),
					);
					return maxB - maxA || a.optionLabel.localeCompare(b.optionLabel);
				});

			charts.push({
				studyId: study.studyId,
				studyCode: study.code,
				studyTitle: study.title,
				questionCode,
				canonicalCode,
				prompt: question?.prompt ?? { vi: questionCode, en: questionCode },
				sampleSize: study.sampleSize,
				periodLabel: study.periodLabel,
				isDemo: study.isDemo,
				caveat: chartCaveatForIndicator(canonicalCode),
				options,
				provinces,
			});
		}
	}

	return charts.sort((a, b) => {
		const rankA = a.canonicalCode
			? INDICATOR_CHART_PRIORITY[a.canonicalCode]
			: 99;
		const rankB = b.canonicalCode
			? INDICATOR_CHART_PRIORITY[b.canonicalCode]
			: 99;
		return rankA - rankB || a.questionCode.localeCompare(b.questionCode);
	});
}
