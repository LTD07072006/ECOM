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
			vi: "1. Bản đồ 34 tỉnh & Ranh giới",
			en: "1. 34-Province Map & Boundaries",
		},
		description: {
			vi: "Mở bản đồ PostGIS 34 tỉnh/thành (theo đơn vị sau 2025) để xem ranh giới, KCN và lớp hạ tầng.",
			en: "Inspect the 34-province PostGIS map (post-2025 geography), industrial zones, and infrastructure.",
		},
		action: "map",
	},
	{
		code: "T02–T03",
		title: {
			vi: "2. Bảng so sánh 3 địa bàn trọng điểm",
			en: "2. 3-Province Indicator Comparison",
		},
		description: {
			vi: "Đối chiếu chỉ tiêu Bán lẻ & Lực lượng lao động giữa Hà Nội, TP.HCM và Đà Nẵng kèm nguồn & kỳ dữ liệu.",
			en: "Compare published Retail Sales and Labour Force indicators across Ha Noi, HCMC, and Da Nang with provenance.",
		},
		action: "compare",
	},
	{
		code: "T04–T05",
		title: {
			vi: "3. Kiểm chứng từ chối chấm điểm (M03)",
			en: "3. Official Scoring Refusal Check (M03)",
		},
		description: {
			vi: "Chạy chấm điểm chính thức khi chưa có khảo sát thực tế đã xác minh để minh họa cơ chế không suy đoán số liệu.",
			en: "Run official scoring without a verified survey to demonstrate refusal instead of guessing demand.",
		},
		action: "official_score",
	},
	{
		code: "What-if",
		title: {
			vi: "4. Xếp hạng What-if tham khảo",
			en: "4. Exploratory What-If Ranking",
		},
		description: {
			vi: "Bật bảng xếp hạng phi chính thức dựa trên trọng số 60% / 40% (gắn cảnh báo không đại diện cho nhu cầu thật).",
			en: "Toggle non-official weight-based ranking (60% / 40%) explicitly labeled as exploratory.",
		},
		action: "what_if",
	},
	{
		code: "AI Copilot",
		title: {
			vi: "5. Hỏi trợ lý AI đa lượt (Grounded)",
			en: "5. Grounded Multi-Turn AI Copilot",
		},
		description: {
			vi: "Mở sẵn câu hỏi mẫu cho Trợ lý AI kiểm tra số liệu Hà Nội–TP.HCM, Nghị định 342/2026/NĐ-CP và khoảng trống dữ liệu.",
			en: "Open the AI assistant prefilled with Ha Noi–HCMC comparison, Decree 342/2026/ND-CP, and data gap checks.",
		},
		action: "ai_chat",
	},
	{
		code: "T06",
		title: {
			vi: "6. Xuất Hồ sơ Market Entry 4 lớp",
			en: "6. Export 4-Layer Market Entry Dossier",
		},
		description: {
			vi: "Tải về trọn bộ báo cáo (.md / .json) tổng hợp chỉ tiêu, khoảng trống M03, pháp lý 2025–2026 và ưu đãi.",
			en: "Download the unified dossier (.md / .json) bundling indicators, M03 gaps, 2025–2026 legal checklist, and incentives.",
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
				? "B2C — Hộ gia đình đô thị thu nhập trung bình–khá mua sắm đa kênh tại Hà Nội, TP.HCM và Đà Nẵng"
				: "B2C — Urban middle-to-upper income households shopping omnichannel across Ha Noi, HCMC, and Da Nang",
		hypotheses:
			locale === "vi"
				? "Giả thuyết BTL: Địa bàn có tổng mức bán lẻ và quy mô lao động cao sẽ hấp thụ tốt mô hình bán lẻ đa kênh, nhưng vẫn cần khảo sát thực tế nhu cầu chưa đáp ứng (UNMET_NEEDS_RATE) và kiểm chứng đối thủ trước khi quyết định đầu tư."
				: "Demo hypothesis: Provinces with higher retail turnover and labour scale favor omnichannel retail, yet verified UNMET_NEEDS_RATE fieldwork and competitor screening remain required before investment decisions.",
		aiDemoPrompt:
			locale === "vi"
				? "So sánh Hà Nội, TP.HCM và Đà Nẵng cho ngành bán lẻ; kiểm tra Nghị định 342/2026/NĐ-CP và cho biết còn thiếu dữ liệu khảo sát hay đối thủ nào?"
				: "Compare Ha Noi, HCMC, and Da Nang for retail; check Decree 342/2026/ND-CP and summarize any missing survey or competitor evidence.",
		walkthroughSteps: BTL_WALKTHROUGH_STEPS,
	};
}
