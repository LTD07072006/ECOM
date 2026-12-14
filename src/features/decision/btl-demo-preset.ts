import type { Profile } from "../geography/types";
import { type SectorId, sectorScenarios } from "./model";

export const BTL_DEMO_PROVINCE_CODES = ["01", "79", "48"] as const;
export const ECOM_OPEN_CHAT_EVENT = "ecom:open-chat";

export type BtlDemoStepAction =
	| "map"
	| "compare"
	| "official_score"
	| "what_if"
	| "ai_chat"
	| "export_dossier";

export type BtlDemoStep = {
	code: string;
	title: { vi: string; en: string };
	description: { vi: string; en: string };
	action: BtlDemoStepAction;
};

export type BtlDemoPreset = {
	sector: SectorId;
	selectedGeoIds: string[];
	selectedProvinceNames: string[];
	minimums: string[];
	weights: string[];
	targetSegment: string;
	hypotheses: string;
	aiDemoPrompt: string;
	walkthroughSteps: readonly BtlDemoStep[];
};

const BTL_WALKTHROUGH_STEPS: readonly BtlDemoStep[] = [
	{
		code: "T01",
		title: {
			vi: "1. Bản đồ 34 tỉnh & ranh giới",
			en: "1. 34-province map & boundaries",
		},
		description: {
			vi: "Xem ranh giới hành chính, khu công nghiệp và hạ tầng trên bản đồ.",
			en: "View provincial boundaries, industrial zones and infrastructure on the map.",
		},
		action: "map",
	},
	{
		code: "T02–T03",
		title: {
			vi: "2. Bảng so sánh 3 địa bàn",
			en: "2. 3-province comparison",
		},
		description: {
			vi: "Đối chiếu bán lẻ và lực lượng lao động giữa Hà Nội, TP.HCM và Đà Nẵng.",
			en: "Compare retail sales and labour force across Ha Noi, HCMC and Da Nang.",
		},
		action: "compare",
	},
	{
		code: "T04–T05",
		title: {
			vi: "3. Kiểm tra chấm điểm chính thức",
			en: "3. Official scoring check",
		},
		description: {
			vi: "Kiểm tra điều kiện bằng chứng khảo sát trước khi tính điểm chính thức.",
			en: "Check survey evidence requirements before running official scoring.",
		},
		action: "official_score",
	},
	{
		code: "What-if",
		title: {
			vi: "4. So sánh trọng số tham khảo",
			en: "4. What-if weight comparison",
		},
		description: {
			vi: "Xem xếp hạng tham khảo theo trọng số 60% / 40% trên dữ liệu công bố.",
			en: "View exploratory ranking using 60% / 40% weights on published data.",
		},
		action: "what_if",
	},
	{
		code: "AI Copilot",
		title: {
			vi: "5. Hỏi trợ lý thị trường",
			en: "5. Ask Market Assistant",
		},
		description: {
			vi: "Mở trợ lý với câu hỏi so sánh Hà Nội–TP.HCM và rà soát Nghị định 342/2026/NĐ-CP.",
			en: "Open the assistant with a Ha Noi–HCMC comparison and Decree 342/2026/ND-CP check.",
		},
		action: "ai_chat",
	},
	{
		code: "T06",
		title: {
			vi: "6. Xuất hồ sơ thị trường",
			en: "6. Export market dossier",
		},
		description: {
			vi: "Tải báo cáo tổng hợp chỉ tiêu, pháp lý và ưu đãi (.md, .json hoặc PDF).",
			en: "Download the combined indicators, legal and incentives report (.md, .json or PDF).",
		},
		action: "export_dossier",
	},
];

export function buildBtlDemoPreset(
	provinces: readonly Profile[],
	locale: "vi" | "en",
): BtlDemoPreset {
	const sector: SectorId = "retail";
	const scenario = sectorScenarios[sector];

	const byCode = new Map(provinces.map((p) => [p.code, p]));
	const preferred = BTL_DEMO_PROVINCE_CODES.map((code) =>
		byCode.get(code),
	).filter((profile): profile is Profile => profile !== undefined);
	const resolved = preferred.length >= 2 ? preferred : provinces.slice(0, 3);

	return {
		sector,
		selectedGeoIds: resolved.map((p) => p.id),
		selectedProvinceNames: resolved.map((p) => p.displayName),
		minimums: scenario.criteria.map(() => ""),
		weights: [...scenario.defaultWeights],
		targetSegment:
			locale === "vi"
				? "B2C: Hộ gia đình đô thị thu nhập trung bình–khá mua sắm đa kênh tại Hà Nội, TP.HCM và Đà Nẵng"
				: "B2C: Urban middle-to-upper income households shopping omnichannel in Ha Noi, HCMC and Da Nang",
		hypotheses:
			locale === "vi"
				? "Địa bàn có doanh thu bán lẻ và lực lượng lao động cao thuận lợi cho mô hình bán lẻ đa kênh; cần bổ sung khảo sát nhu cầu chưa đáp ứng và kiểm tra đối thủ trước khi quyết định."
				: "Provinces with higher retail turnover and labour scale favour omnichannel retail; field verification of unmet demand and local competition is still required before deciding.",
		aiDemoPrompt:
			locale === "vi"
				? "So sánh Hà Nội, TP.HCM và Đà Nẵng cho ngành bán lẻ; kiểm tra Nghị định 342/2026/NĐ-CP và cho biết còn thiếu dữ liệu khảo sát hay đối thủ nào?"
				: "Compare Ha Noi, HCMC, and Da Nang for retail; check Decree 342/2026/ND-CP and summarize any missing survey or competitor evidence.",
		walkthroughSteps: BTL_WALKTHROUGH_STEPS,
	};
}
