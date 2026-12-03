import { expect, test } from "bun:test";
import { demoCatalog } from "../../src/db/seed-data";
import { verifyRfiSummary } from "../../src/features/ai/extraction";
import {
	composeDeterministicInquiryDraft,
	type InquiryReplyInput,
	verifyInquiryDraftReply,
} from "../../src/features/ai/inquiry-reply-draft";
import {
	type ChatContext,
	type ChatEvidenceBundle,
	redactPii,
	verifyChatReply,
} from "../../src/features/ai/investor-chat-intent";
import { parseScreeningRules } from "../../src/features/ai/screening-request";
import { buildProvinceComparisonChartData } from "../../src/features/decision/decision-charts";
import {
	defaultLegalChecklistBySector,
	selectLegalReadinessItems,
} from "../../src/features/decision/legal-readiness";
import { criteria } from "../../src/features/decision/model";
import { aggregatePilotSurveyCsv } from "../../src/features/decision/pilot-survey-aggregator";
import { getProfile } from "../../src/features/geography/domain";
import { nextInquiryStatus } from "../../src/features/inquiries/validation";

function buildRegressionEvidence(): {
	context: ChatContext;
	evidence: ChatEvidenceBundle;
} {
	const context: ChatContext = {
		provinceCodes: ["79"],
		sector: "logistics",
		intents: ["parcels", "province_stats"],
		carriedProvinceContext: false,
		carriedSectorContext: false,
		latestUserQuery: "KCN tại TP.HCM diện tích 12.500 m²",
	};

	const evidence: ChatEvidenceBundle = {
		provinces: [
			{
				geoId: "00000000-0000-0000-0000-000000000079",
				code: "79",
				name: "TP.HCM",
				indicators: [
					{
						code: "RETAIL_TOTAL",
						label: "Total retail sales",
						value: 12345.67,
						unit: "billion VND",
						period: "2025",
						source: "Niên giám Thống kê",
					},
				],
			},
		],
		parcels: [
			{
				id: "parcel-1",
				code: "LOT-01",
				parkName: "KCN Hiệp Phước",
				provinceCode: "79",
				kind: "warehouse",
				areaM2: 12500,
				expectedHandover: "2026-Q4",
				isDemo: true,
				confirmedAt: "2026-01-15",
			},
		],
		legalItems: [],
		incentives: [],
		surveys: [],
		marketActors: [],
		citations: [
			{
				id: "c1",
				label: "Luật Đầu tư",
				source: "Cổng thông tin Chính phủ",
				period: "2025",
				url: "https://chinhphu.vn/van-ban-phap-luat",
				isDemo: false,
			},
		],
		dataGaps: [],
		geographyIds: ["00000000-0000-0000-0000-000000000079"],
		geographyLabels: ["TP.HCM"],
	};

	return { context, evidence };
}

test("redactPii masks +84 formatted phones and spaced/dashed 12-digit CCCD (Law 91/2025/QH15)", () => {
	const sample =
		"Liên hệ +84 912-345-678 hoặc +84(0)912.345.678, CCCD 079 203 001 234 và 079-203-001-235, email test@example.vn";
	const result = redactPii(sample);
	expect(result.redactedKinds).toContain("email");
	expect(result.redactedKinds).toContain("phone");
	expect(result.redactedKinds).toContain("cccd");
	expect(result.sanitized).not.toContain("912");
	expect(result.sanitized).not.toContain("001 234");
	expect(result.sanitized).not.toContain("001-235");
	expect(result.sanitized).not.toContain("test@example.vn");
});

test("verifyChatReply accepts formatted numbers in evidence and blocks fabricated numbers/URLs across all reply fields", () => {
	const { context, evidence } = buildRegressionEvidence();

	const valid = verifyChatReply(
		{
			answer:
				"TP.HCM ghi nhận chỉ tiêu 12,345.67 tỷ đồng và lô LOT-01 rộng 12.500 m² theo https://chinhphu.vn/van-ban-phap-luat.",
			citationIds: ["c1"],
			dataGaps: ["Khảo sát hiện trường bổ sung tại lô 12.500 m²."],
			suggestedFollowUps: ["So sánh thêm lô 12.500 m² với Bình Dương"],
			suggestInquiry: false,
		},
		context,
		evidence,
		"vi",
	);
	expect(valid.rejectedNumbers).toEqual([]);
	expect(valid.warnings).toEqual([]);

	const badFollowUp = verifyChatReply(
		{
			answer: "TP.HCM có lô 12.500 m².",
			citationIds: ["c1"],
			dataGaps: [],
			suggestedFollowUps: ["Xem thêm gói ưu đãi 888 tỷ đồng?"],
			suggestInquiry: false,
		},
		context,
		evidence,
		"vi",
	);
	expect(badFollowUp.rejectedNumbers).toContain(888);
	expect(badFollowUp.warnings.length).toBeGreaterThan(0);

	const badUrl = verifyChatReply(
		{
			answer:
				"Xem thêm tài liệu tại https://fabricated-portal.example/report để biết chi tiết.",
			citationIds: ["c1"],
			dataGaps: [],
			suggestedFollowUps: [],
			suggestInquiry: false,
		},
		context,
		evidence,
		"vi",
	);
	expect(badUrl.warnings.length).toBeGreaterThan(0);
});

test("verifyInquiryDraftReply and verifyRfiSummary catch fabricated numbers and invented URLs", () => {
	const { evidence } = buildRegressionEvidence();
	const inquiry: InquiryReplyInput = {
		referenceCode: "INQ-2026-ABCDEF12",
		country: "Singapore",
		sector: "logistics",
		message: "Cần tìm kho 12.500 m² tại TP.HCM",
		locale: "vi",
	};

	const groundedDraft = verifyInquiryDraftReply(
		{
			subject: "Phản hồi INQ-2026-ABCDEF12 về kho 12.500 m²",
			replyBody:
				"Cảm ơn quý nhà đầu tư đã gửi yêu cầu cho lô 12.500 m² với chỉ số 12,345.67 tỷ đồng.",
			clarifyingQuestions: [
				"Quý công ty có yêu cầu bàn giao kho 12.500 m² đúng quý 4/2026 không?",
				"Mục tiêu công suất PUE hoặc tải trọng sàn mong muốn là bao nhiêu?",
			],
			citationIds: ["c1"],
			dataGaps: [],
		},
		inquiry,
		"logistics",
		evidence,
	);
	expect(groundedDraft.rejectedNumbers).toEqual([]);
	expect(groundedDraft.warnings).toEqual([]);

	const fabricatedSubject = verifyInquiryDraftReply(
		{
			subject: "Ưu đãi 777 tỷ đồng cho INQ-2026-ABCDEF12",
			replyBody: "Đã nhận yêu cầu kho 12.500 m² từ nhà đầu tư.",
			clarifyingQuestions: [
				"Xin xác nhận tiến độ triển khai dự kiến tại khu công nghiệp.",
				"Xin xác nhận nguồn vốn dự kiến đăng ký tại Việt Nam.",
			],
			citationIds: ["c1"],
			dataGaps: ["Kiểm tra thêm mục tiêu tại https://invented.example/guide"],
		},
		inquiry,
		"logistics",
		evidence,
	);
	const baselineDraft = composeDeterministicInquiryDraft(
		inquiry,
		"logistics",
		evidence,
	);
	expect(fabricatedSubject.rejectedNumbers).toContain(777);
	expect(fabricatedSubject.warnings.length).toBeGreaterThan(0);
	expect(fabricatedSubject.subject).toBe(baselineDraft.subject);

	const rfiResult = verifyRfiSummary(
		{
			overview: "Có 999 nhà cung cấp đã phản hồi.",
			questions: [
				{
					questionId: "q1",
					summary: "Lô A có diện tích 12.500 m².",
					claims: [{ recipientId: "r1", value: "12.500 m²" }],
				},
			],
		},
		[
			{
				recipientId: "r1",
				candidateName: "KCN Hiệp Phước",
				status: "responded",
				answers: { q1: "12.500 m²" },
			},
		],
		[
			{
				id: "q1",
				topic: "site",
				prompt: "Diện tích sẵn sàng",
				answerType: "text",
				unit: "m²",
			},
		],
	);
	expect(rfiResult.warnings.length).toBeGreaterThan(0);
	expect(rfiResult.summary.overview).not.toContain("999");
});

test("parseScreeningRules extracts m² values from Vietnamese queries with m² unit", () => {
	const parsed = parseScreeningRules("Kho 10.000 m² tại TP.HCM");
	expect(parsed.minAreaM2).toBe(10_000);
	expect(parsed.provinces).toContain("ho chi minh");
});

test("selectLegalReadinessItems with channel='both' keeps online, offline, and both items across sectors", () => {
	const retailBoth = selectLegalReadinessItems(
		defaultLegalChecklistBySector.retail,
		{ channel: "both" },
	);
	const manufacturingBoth = selectLegalReadinessItems(
		defaultLegalChecklistBySector.manufacturing,
		{ channel: "both" },
	);
	expect(manufacturingBoth.length).toBeGreaterThan(0);
	expect(retailBoth.some((item) => item.id === "retail-ecommerce-122")).toBe(
		true,
	);
	expect(retailBoth.some((item) => item.channel === "online")).toBe(true);
	expect(retailBoth.some((item) => item.channel === "offline")).toBe(true);
});

test("aggregatePilotSurveyCsv merges multi-choice options case-insensitively and skips empty delimiter rows", () => {
	const csv = [
		"respondent_id,province_code,customer_type,indicator_code,response_value,is_valid",
		'resp-1,79,b2c,PURCHASE_CHANNEL_PREFERENCE,"Shopee;Tiki",true',
		'resp-2,79,b2c,PURCHASE_CHANNEL_PREFERENCE,"shopee;Lazada",true',
		'resp-3,79,b2c,PURCHASE_CHANNEL_PREFERENCE,";;;",true',
	].join("\n");

	const result = aggregatePilotSurveyCsv(csv, {
		indicatorCode: "PURCHASE_CHANNEL_PREFERENCE",
		validProvinceCodes: new Set(["79"]),
		minSamplePerProvince: 1,
	});

	expect(result.summary.validRespondents).toBe(2);
	expect(result.summary.excludedRespondents).toBe(1);
	const shopeeRows = result.rows.filter(
		(row) => row.optionLabel.toLowerCase() === "shopee",
	);
	expect(shopeeRows).toHaveLength(1);
	expect(shopeeRows[0].valuePercent).toBe(100);
});

test("buildProvinceComparisonChartData excludes unavailable observations and preserves zero/negative values", () => {
	const baseProfiles = demoCatalog.geographies
		.filter((geo) => geo.level === "province")
		.slice(0, 2)
		.map((geo) => getProfile(demoCatalog, geo.id))
		.filter((item): item is NonNullable<typeof item> => item !== null);
	expect(baseProfiles).toHaveLength(2);
	const template = baseProfiles[0].observations[0];
	expect(template).toBeDefined();

	const chartData = buildProvinceComparisonChartData(
		[
			{
				...baseProfiles[0],
				observations: [
					{
						...template,
						indicator: "GRDP_GROWTH",
						label: "GRDP growth",
						value: 0,
						quality: "verified",
					},
					{
						...template,
						indicator: "RETAIL_TOTAL",
						label: "Retail",
						value: 999,
						quality: "unavailable",
					},
				],
			},
			{
				...baseProfiles[1],
				observations: [
					{
						...template,
						indicator: "GRDP_GROWTH",
						label: "GRDP growth",
						value: -2.5,
						quality: "verified",
					},
				],
			},
		],
		[criteria[0]],
		[100],
	);

	expect(chartData.groups).toHaveLength(1);
	const group = chartData.groups[0];
	expect(group.code).toBe("RETAIL_TOTAL");
	expect(group.bars[0].value).toBeNull();

	const grdpChart = buildProvinceComparisonChartData(
		[
			{
				...baseProfiles[0],
				observations: [
					{
						...template,
						indicator: "GRDP_GROWTH",
						label: "GRDP growth",
						value: 0,
						quality: "verified",
					},
				],
			},
			{
				...baseProfiles[1],
				observations: [
					{
						...template,
						indicator: "GRDP_GROWTH",
						label: "GRDP growth",
						value: -2.5,
						quality: "verified",
					},
				],
			},
		],
		[
			{
				...criteria[0],
				code: "GRDP_GROWTH",
				label: "GRDP growth",
				unit: "%",
			},
		],
		[100],
	);

	expect(grdpChart.groups[0].bars[0].value).toBe(0);
	expect(grdpChart.groups[0].bars[0].normalizedPercent).toBe(100);
	expect(grdpChart.groups[0].bars[1].value).toBe(-2.5);
	expect(grdpChart.groups[0].bars[1].normalizedPercent).toBe(0);
});

test("nextInquiryStatus rejects closeReason when target status is not closed", () => {
	const rejected = nextInquiryStatus("new", "contacted", "resolved");
	expect(rejected.ok).toBe(false);
	const accepted = nextInquiryStatus("new", "closed", "spam");
	expect(accepted.ok).toBe(true);
});
