import type { SectorId } from "../decision/model";
import type {
	PublishedSurveyAggregate,
	PublishedSurveyQuestion,
	PublishedSurveyStudy,
} from "../decision/survey-evidence-repository";

export type LocalSurveySeed = {
	code: string;
	segment: "b2c" | "b2b";
	sampleSize: number;
	title: { vi: string; en: string };
	segmentProfile: NonNullable<PublishedSurveyStudy["segmentProfile"]>;
	questions: PublishedSurveyQuestion[];
};

const provinceCodes = ["01", "79", "48", "31", "92"] as const;

const questionPrompts: Record<
	string,
	{ vi: string; en: string; responseType: string }
> = {
	UNMET_NEEDS_RATE: {
		vi: "Mức độ thường xuyên bạn chưa tìm được sản phẩm phù hợp là bao nhiêu?",
		en: "How often do you fail to find a suitable product?",
		responseType: "scale",
	},
	PURCHASE_CHANNEL_PREFERENCE: {
		vi: "Bạn ưu tiên kênh nào khi mua sắm?",
		en: "Which channel do you prefer when shopping?",
		responseType: "single_choice",
	},
	WILLINGNESS_TO_PAY_BAND: {
		vi: "Bạn sẵn sàng trả thêm bao nhiêu cho sản phẩm hoặc dịch vụ tốt hơn?",
		en: "How much more are you willing to pay for a better product or service?",
		responseType: "single_choice",
	},
	PURCHASE_FREQUENCY: {
		vi: "Bạn mua nhóm sản phẩm này với tần suất thế nào?",
		en: "How frequently do you purchase this product category?",
		responseType: "single_choice",
	},
	B2B_SUPPLIER_CRITERIA: {
		vi: "Tiêu chí nào quan trọng nhất khi lựa chọn nhà cung cấp?",
		en: "Which criteria matter most when selecting a supplier?",
		responseType: "multi_choice",
	},
};

function question(
	code: string,
	questionCode: keyof typeof questionPrompts,
): PublishedSurveyQuestion {
	const prompt = questionPrompts[questionCode];
	return {
		questionId: `${code}-${questionCode}`,
		questionCode,
		prompt: { vi: prompt.vi, en: prompt.en },
		responseType: prompt.responseType,
	};
}

function aggregate(
	studyCode: string,
	question: PublishedSurveyQuestion,
	geoId: string,
	index: number,
	optionLabel: string,
	valuePercent: number,
	sampleSize: number,
): PublishedSurveyAggregate {
	return {
		aggregateId: `${studyCode}-${index + 1}-${question.questionCode}`
			.toLowerCase()
			.replace(/[^a-z0-9-]/g, "-"),
		questionId: question.questionId,
		questionCode: question.questionCode,
		geoId,
		sampleSize,
		optionLabel,
		valuePercent,
		valueNumeric: null,
		unit: "%",
		qualityStatus: "supported",
	};
}

export function buildLocalSurveyStudies(
	provinceIds: Record<string, string>,
): PublishedSurveyStudy[] {
	const geos = provinceCodes
		.map((code) => provinceIds[code])
		.filter((geoId): geoId is string => Boolean(geoId));

	const definitions: LocalSurveySeed[] = [
		{
			code: "LOCAL-RETAIL-B2C-2026",
			segment: "b2c",
			sampleSize: 1200,
			title: {
				vi: "Khảo sát bán lẻ tiêu dùng địa phương 2026",
				en: "2026 Local Consumer Retail Survey",
			},
			segmentProfile: {
				customerType: "b2c",
				geography: "Urban and peri-urban consumers in selected provinces",
				demographicsOrOrg:
					"Adults aged 18-55, mixed income and household profiles",
				behavior: "Regular grocery and household-product shoppers",
				needsWants:
					"Convenience, trustworthy products, promotions, and fast delivery",
				recallPeriod: "Previous three months",
			},
			questions: [
				question("LOCAL-RETAIL-B2C-2026", "UNMET_NEEDS_RATE"),
				question("LOCAL-RETAIL-B2C-2026", "PURCHASE_CHANNEL_PREFERENCE"),
				question("LOCAL-RETAIL-B2C-2026", "WILLINGNESS_TO_PAY_BAND"),
				question("LOCAL-RETAIL-B2C-2026", "PURCHASE_FREQUENCY"),
			],
		},
		{
			code: "LOCAL-FMCG-B2C-2026",
			segment: "b2c",
			sampleSize: 900,
			title: {
				vi: "Khảo sát nhu cầu FMCG địa phương 2026",
				en: "2026 Local FMCG Demand Survey",
			},
			segmentProfile: {
				customerType: "b2c",
				geography:
					"Households in selected provinces, with urban and rural coverage",
				demographicsOrOrg: "Adults responsible for household FMCG purchasing",
				behavior:
					"Frequent buyers of food, beverage, and personal-care products",
				needsWants:
					"Value for money, safety, local availability, and brand reliability",
				recallPeriod: "Previous four weeks",
			},
			questions: [
				question("LOCAL-FMCG-B2C-2026", "UNMET_NEEDS_RATE"),
				question("LOCAL-FMCG-B2C-2026", "PURCHASE_CHANNEL_PREFERENCE"),
				question("LOCAL-FMCG-B2C-2026", "WILLINGNESS_TO_PAY_BAND"),
				question("LOCAL-FMCG-B2C-2026", "PURCHASE_FREQUENCY"),
			],
		},
		{
			code: "LOCAL-LOGISTICS-B2B-2026",
			segment: "b2b",
			sampleSize: 300,
			title: {
				vi: "Khảo sát nhu cầu logistics doanh nghiệp địa phương 2026",
				en: "2026 Local B2B Logistics Demand Survey",
			},
			segmentProfile: {
				customerType: "b2b",
				geography: "Businesses operating across selected provinces",
				demographicsOrOrg:
					"SMEs and mid-market firms in retail, manufacturing, and distribution",
				behavior:
					"Regular users of transport, warehousing, and fulfillment services",
				needsWants:
					"Reliable delivery, transparent pricing, tracking, and flexible capacity",
				buyerRole: "Procurement, operations, or supply-chain decision maker",
				recallPeriod: "Previous six months",
			},
			questions: [
				question("LOCAL-LOGISTICS-B2B-2026", "UNMET_NEEDS_RATE"),
				question("LOCAL-LOGISTICS-B2B-2026", "B2B_SUPPLIER_CRITERIA"),
				question("LOCAL-LOGISTICS-B2B-2026", "WILLINGNESS_TO_PAY_BAND"),
				question("LOCAL-LOGISTICS-B2B-2026", "PURCHASE_FREQUENCY"),
			],
		},
	];

	const values: Record<string, number[]> = {
		UNMET_NEEDS_RATE: [24, 28, 21, 26, 23],
		PURCHASE_CHANNEL_PREFERENCE: [46, 41, 38, 44, 49],
		WILLINGNESS_TO_PAY_BAND: [31, 27, 35, 29, 33],
		PURCHASE_FREQUENCY: [52, 48, 55, 50, 57],
		B2B_SUPPLIER_CRITERIA: [68, 63, 71, 66, 74],
	};

	return definitions.map((definition, studyIndex) => {
		const aggregates = definition.questions.flatMap((q, questionIndex) =>
			geos.map((geoId, geoIndex) =>
				aggregate(
					definition.code,
					q,
					geoId,
					studyIndex * 100 + questionIndex * 10 + geoIndex,
					q.questionCode === "B2B_SUPPLIER_CRITERIA"
						? "Delivery reliability"
						: q.questionCode === "PURCHASE_CHANNEL_PREFERENCE"
							? "Online"
							: q.questionCode === "WILLINGNESS_TO_PAY_BAND"
								? "5-10%"
								: q.questionCode === "PURCHASE_FREQUENCY"
									? "Monthly or more often"
									: "Sometimes",
					values[q.questionCode][geoIndex] ?? 30,
					Math.max(
						1,
						Math.round(definition.sampleSize / Math.max(1, geos.length)),
					),
				),
			),
		);

		return {
			studyId: `00000000-0000-4000-8000-${String(studyIndex + 1).padStart(12, "0")}`,
			code: definition.code,
			sector: "retail" as SectorId,
			title: definition.title,
			segment: definition.segment,
			segmentProfile: definition.segmentProfile,
			method: "CATI + online panel (demo)",
			sampleSize: definition.sampleSize,
			periodStart: "2026-01-01",
			periodEnd: "2026-06-30",
			periodLabel: "H1 2026",
			sourceName: "ECOM demo fieldwork (illustrative)",
			sourceUrl: null,
			isDemo: true,
			publicationStatus: "published" as const,
			verifiedAt: null,
			coveredGeoIds: geos,
			questions: definition.questions,
			aggregates,
		};
	});
}
