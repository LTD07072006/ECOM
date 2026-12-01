import type { SectorId } from "./model";

export type VerticalPackSector =
	| "data_center"
	| "semiconductor"
	| "agritech_coldchain";

export type VerticalPackCriterion = {
	code: string;
	label: { vi: string; en: string };
	threshold: { vi: string; en: string };
	critical: boolean;
	sourceHint: string;
};

export type VerticalPackSpec = {
	sector: VerticalPackSector;
	headline: { vi: string; en: string };
	summary: { vi: string; en: string };
	mandatoryGates: readonly string[];
	criteria: readonly VerticalPackCriterion[];
	targetProvinceCodes: readonly string[];
	legalHighlights: readonly { vi: string; en: string }[];
	parcelPreset: {
		minAreaM2: number;
		minPowerMva: number;
		maxFloodClass: "none" | "low";
		leaseStatus: "available";
		suggestedQuery: { vi: string; en: string };
	};
};

export const VERTICAL_PACK_SECTORS: readonly VerticalPackSector[] = [
	"data_center",
	"semiconductor",
	"agritech_coldchain",
];

export const verticalPackSpecs: Record<VerticalPackSector, VerticalPackSpec> = {
	data_center: {
		sector: "data_center",
		headline: {
			vi: "Gói thẩm định Hạ tầng Data Center & AI",
			en: "Data Center & AI Infrastructure Pack",
		},
		summary: {
			vi: "Đánh giá nguồn điện MVA dự phòng kép, hành lang cáp quang biển, ổn định lưới điện/DPPA và loại trừ rủi ro ngập lụt (= 0).",
			en: "Screens dual-feed MVA power capacity, subsea cable/IXP proximity, DPPA renewable access, and zero flood-hazard tolerance.",
		},
		mandatoryGates: [
			"power_capacity_mva >= 20",
			"flood_risk == 0 (flood_class = none)",
			"dual_110kv_or_220kv_substation",
			"subsea_cable_or_tier1_ixp_corridor",
		],
		criteria: [
			{
				code: "POWER_MVA",
				label: {
					vi: "Công suất nguồn điện (MVA) & trạm 110kV/220kV kép",
					en: "Substation capacity (MVA) & dual 110kV/220kV feeds",
				},
				threshold: {
					vi: ">= 20 MVA (Tier III/AI cluster thường cần 30–50+ MVA)",
					en: ">= 20 MVA (Tier III / AI clusters typically 30–50+ MVA)",
				},
				critical: true,
				sourceHint: "KCN utility sheet / EVN grid connection agreement",
			},
			{
				code: "SUBSEA_FIBER",
				label: {
					vi: "Kết nối cáp quang biển & IXP đa tuyến",
					en: "Subsea cable landing & multi-carrier IXP access",
				},
				threshold: {
					vi: "Hành lang trạm cập bờ Đà Nẵng / Vũng Tàu–TP.HCM / Quy Nhơn",
					en: "Corridor access to Da Nang, Vung Tau/HCMC, or Quy Nhon landings",
				},
				critical: true,
				sourceHint:
					"MIC telecom topology & terrestrial dark-fiber carrier records",
			},
			{
				code: "FLOOD_ZERO",
				label: {
					vi: "Rủi ro ngập lụt = 0 (không nằm trong vùng ngập)",
					en: "Zero flood hazard (flood_class = none)",
				},
				threshold: {
					vi: "Bắt buộc không ngập theo dữ liệu địa hình/lũ lịch sử (P99 < 0.05m)",
					en: "Mandatory non-flooded zone across elevation & historical return periods",
				},
				critical: true,
				sourceHint: "MONRE / ECOM flood screening overlay",
			},
			{
				code: "GRID_DPPA",
				label: {
					vi: "Độ ổn định lưới & cơ chế mua bán điện trực tiếp (DPPA)",
					en: "Grid reliability & Direct Power Purchase Agreement (DPPA) readiness",
				},
				threshold: {
					vi: "Khả năng đấu nối năng lượng tái tạo theo NĐ 80/2024/NĐ-CP",
					en: "Renewable sourcing pathway under Decree 80/2024/ND-CP",
				},
				critical: false,
				sourceHint: "Decree 80/2024/ND-CP & Electricity Law 2024",
			},
		],
		targetProvinceCodes: ["01", "48", "79", "31"],
		legalHighlights: [
			{
				vi: "Luật Viễn thông 2023 (24/2023/QH15): cho phép 100% vốn nước ngoài với dịch vụ trung tâm dữ liệu & điện toán đám mây từ 01/01/2025.",
				en: "Law on Telecommunications 2023 (24/2023/QH15): removes foreign ownership caps for data center and cloud computing services.",
			},
			{
				vi: "Nghị định 53/2022/NĐ-CP & Luật An ninh mạng: kiểm tra nghĩa vụ lưu trữ dữ liệu trong nước đối với nhóm dịch vụ quy định.",
				en: "Decree 53/2022/ND-CP & Cybersecurity Law: verify statutory local-data residency scope if applicable.",
			},
		],
		parcelPreset: {
			minAreaM2: 30_000,
			minPowerMva: 20,
			maxFloodClass: "none",
			leaseStatus: "available",
			suggestedQuery: {
				vi: "Cần 3 ha đất công nghiệp không ngập, điện >= 20 MVA, bàn giao trước Q4/2027",
				en: "Need 3 ha industrial land not flooded, power >= 20 MVA, handover before Q4/2027",
			},
		},
	},
	semiconductor: {
		sector: "semiconductor",
		headline: {
			vi: "Gói thẩm định Bán dẫn & Công nghệ cao (ATP / Fab / IC)",
			en: "Semiconductor & High-Tech Pack (ATP / Fab / IC Design)",
		},
		summary: {
			vi: "Tập trung vào hạ tầng nước siêu tinh khiết (UPW), xử lý nước thải hóa chất đặc thù, nhân lực STEM và ưu đãi Khu Công nghệ cao.",
			en: "Evaluates ultra-pure water (UPW) & chemical wastewater capacity, grid stability, STEM talent supply, and High-Tech Park incentives.",
		},
		mandatoryGates: [
			"water_supply_m3_day >= 5000 (UPW pre-treatment ready)",
			"wastewater_class_a_chemical_permit",
			"low_vibration_dual_110kv_grid >= 15 MVA",
			"stem_university_and_air_cargo_corridor <= 45 min",
		],
		criteria: [
			{
				code: "UPW_WATER",
				label: {
					vi: "Nước cấp công nghiệp cho hệ thống nước siêu tinh khiết (UPW)",
					en: "Industrial water capacity for Ultra-Pure Water (UPW) plants",
				},
				threshold: {
					vi: ">= 5.000–15.000 m³/ngày đêm & áp lực ổn định",
					en: ">= 5,000–15,000 m³/day capacity with redundant treatment feeds",
				},
				critical: true,
				sourceHint: "KCN utility profile / provincial water authority",
			},
			{
				code: "WASTEWATER_HT",
				label: {
					vi: "Nhà máy xử lý nước thải chuẩn A (kim loại nặng / axit / dung môi)",
					en: "Class-A chemical/heavy-metal capable wastewater treatment plant",
				},
				threshold: {
					vi: "Đáp ứng QCVN 40:2011/BTNMT Cột A & ĐTM cấp Bộ/Tỉnh",
					en: "QCVN 40:2011/BTNMT Column A and hazardous discharge EIA clearance",
				},
				critical: true,
				sourceHint: "Law on Environmental Protection 2020 & park EIA permit",
			},
			{
				code: "STEM_LABOR",
				label: {
					vi: "Tỷ lệ lao động qua đào tạo & cụm đại học kỹ thuật (STEM)",
					en: "Trained labour rate & nearby STEM/engineering university cluster",
				},
				threshold: {
					vi: "Trong bán kính 45 phút tới trung tâm ĐH kỹ thuật & cảng hàng không quốc tế",
					en: "Within 45 min of engineering universities & international air-cargo hub",
				},
				critical: true,
				sourceHint: "Published GSO labour indicators & airport isochrone",
			},
			{
				code: "HTP_INCENTIVE",
				label: {
					vi: "Ưu đãi Khu Công nghệ cao & Quỹ Hỗ trợ Đầu tư (NĐ 182/2024)",
					en: "High-Tech Park regime & Investment Support Fund (Decree 182/2024)",
				},
				threshold: {
					vi: "Thuế suất TNDN 10% (15 năm, miễn 4 giảm 9) hoặc hỗ trợ chi phí trực tiếp",
					en: "10% CIT for 15 yrs (4 exempt + 9 at 50%) or eligible direct cost grants",
				},
				critical: false,
				sourceHint: "High-Tech Law 21/2008/QH12 & Decree 182/2024/ND-CP",
			},
		],
		targetProvinceCodes: ["01", "31", "48", "79"],
		legalHighlights: [
			{
				vi: "Nghị định 182/2024/NĐ-CP về Quỹ Hỗ trợ Đầu tư: hỗ trợ chi phí đào tạo nhân lực, R&D và tài sản cố định cho dự án bán dẫn/AI đủ ngưỡng vốn.",
				en: "Decree 182/2024/ND-CP Investment Support Fund: direct cash support for R&D, STEM workforce training, and fixed assets in qualifying semiconductor/AI projects.",
			},
			{
				vi: "Luật Công nghệ cao 21/2008/QH12: yêu cầu tỷ lệ chi R&D và chứng nhận hoạt động công nghệ cao khi đặt tại KCNC Hòa Lạc, TP.HCM, Đà Nẵng.",
				en: "Law on High Technology 21/2008/QH12: statutory R&D spend ratio and High-Tech Certificate rules inside national High-Tech Parks.",
			},
		],
		parcelPreset: {
			minAreaM2: 50_000,
			minPowerMva: 15,
			maxFloodClass: "none",
			leaseStatus: "available",
			suggestedQuery: {
				vi: "Cần 5 ha đất công nghiệp không ngập gần sân bay <= 45 phút, điện >= 15 MVA",
				en: "Need 5 ha industrial land not flooded near airport <= 45 minutes, power >= 15 MVA",
			},
		},
	},
	agritech_coldchain: {
		sector: "agritech_coldchain",
		headline: {
			vi: "Gói thẩm định Nông nghiệp CNC & Chuỗi lạnh",
			en: "Agritech & Cold-Chain Infrastructure Pack",
		},
		summary: {
			vi: "Sàng lọc vị trí kho lạnh/chế biến gần cảng reefer và cao tốc, điện dự phòng ổn định, nguồn nước sạch và chuẩn VSATTP/HACCP.",
			en: "Assesses cold-storage/processing sites by reefer port & expressway access, standby power, food-grade water, and HACCP/food safety gates.",
		},
		mandatoryGates: [
			"seaport_or_expressway_node <= 60 min",
			"flood_class in (none, low) for loading docks",
			"continuous_power_plus_backup >= 5 MVA",
			"food_safety_haccp_and_quarantine_zoning",
		],
		criteria: [
			{
				code: "REEFER_CORRIDOR",
				label: {
					vi: "Khoảng cách tới cảng container lạnh / nút giao cao tốc xuất khẩu",
					en: "Travel time to reefer container port / export expressway node",
				},
				threshold: {
					vi: "<= 60 phút tới cảng nước sâu hoặc cửa ngõ cao tốc vùng nguyên liệu",
					en: "<= 60 min to deep-sea reefer port or raw-material expressway corridor",
				},
				critical: true,
				sourceHint: "ECOM isochrone & seaport proximity engine",
			},
			{
				code: "COLD_POWER",
				label: {
					vi: "Nguồn điện liên tục cho máy nén lạnh & sân bãi không ngập",
					en: "Uninterrupted compressor power & flood-resilient dock apron",
				},
				threshold: {
					vi: ">= 5 MVA & flood_class <= low để bảo vệ chuỗi lạnh -18°C",
					en: ">= 5 MVA and flood_class <= low for -18°C cold-chain continuity",
				},
				critical: true,
				sourceHint: "Flood screening & park utility specs",
			},
			{
				code: "FOOD_SAFETY",
				label: {
					vi: "Giấy chứng nhận cơ sở đủ điều kiện ATTP, HACCP & kiểm dịch",
					en: "Food safety certification, HACCP / ISO 22000 & phytosanitary clearance",
				},
				threshold: {
					vi: "Phù hợp Luật An toàn thực phẩm 2010 & NĐ 15/2018/NĐ-CP",
					en: "Compliant with Food Safety Law 2010 & Decree 15/2018/ND-CP",
				},
				critical: true,
				sourceHint: "MARD / MOH food safety licensing guidelines",
			},
			{
				code: "AGRI_INCENTIVE",
				label: {
					vi: "Ưu đãi nông nghiệp CNC & miễn giảm tiền thuê đất vùng nguyên liệu",
					en: "High-tech agritech incentives & difficult-area land-rent exemption",
				},
				threshold: {
					vi: "Hỗ trợ chế biến/bảo quản nông sản theo NĐ 57/2018/NĐ-CP & NĐ 31/2021",
					en: "Agro-cold-chain relief under Decree 57/2018/ND-CP & Decree 31/2021",
				},
				critical: false,
				sourceHint: "Decree 57/2018/ND-CP & Decree 31/2021/ND-CP",
			},
		],
		targetProvinceCodes: ["31", "48", "79", "91"],
		legalHighlights: [
			{
				vi: "Luật An toàn thực phẩm 55/2010/QH12 & NĐ 15/2018/NĐ-CP: bắt buộc thẩm định điều kiện kho lạnh, truy xuất nguồn gốc và nước cấp chế biến.",
				en: "Food Safety Law 55/2010/QH12 & Decree 15/2018/ND-CP: mandatory cold-storage hygiene audit, traceability, and potable process water.",
			},
			{
				vi: "Nghị định 57/2018/NĐ-CP: cơ chế ưu đãi đặc thù cho cơ sở bảo quản nông sản, giết mổ và chế biến nông lâm thủy sản công nghệ cao.",
				en: "Decree 57/2018/ND-CP: dedicated land-rent and infrastructure support for agricultural cold storage and high-tech processing.",
			},
		],
		parcelPreset: {
			minAreaM2: 20_000,
			minPowerMva: 5,
			maxFloodClass: "low",
			leaseStatus: "available",
			suggestedQuery: {
				vi: "Cần 2 ha kho hoặc đất gần cảng < 60 phút, không ngập sâu, điện >= 5 MVA",
				en: "Need 2 ha warehouse or land near port < 60 minutes, not deeply flooded, power >= 5 MVA",
			},
		},
	},
};

export function isVerticalPackSector(
	sector: string,
): sector is VerticalPackSector {
	return (VERTICAL_PACK_SECTORS as readonly string[]).includes(sector);
}

export function getVerticalPack(sector: SectorId): VerticalPackSpec | null {
	if (!isVerticalPackSector(sector)) return null;
	return verticalPackSpecs[sector];
}
