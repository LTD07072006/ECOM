import { spreadsheetCsvCell } from "../../lib/csv";
import type { Locale } from "../../lib/i18n/locale";
import { safeSourceUrl } from "../../lib/source-url";
import type { SectorId } from "./model";

export type LegalReferenceStatus =
	| "pending_review"
	| "effective"
	| "partially_effective"
	| "expired"
	| "repealed";

export type RequirementReviewStatus =
	| "to_verify"
	| "needs_specialist_review"
	| "verified_by_counsel"
	| "retired";

export type LegalReadinessItem = {
	id: string;
	code: string;
	sector: SectorId;
	geoId: string | null;
	investorType: string;
	channel: "online" | "offline" | "both";
	displayOrder: number;
	title: { vi: string; en: string };
	checklistItem: { vi: string; en: string };
	advisoryNote: { vi: string; en: string } | null;
	reviewStatus: Exclude<RequirementReviewStatus, "retired">;
	reference: {
		documentCode: string;
		title: { vi: string; en: string };
		issuingAuthority: { vi: string; en: string };
		issuedOn: string;
		effectiveFrom: string;
		effectiveTo: string | null;
		officialUrl: string;
		status: Exclude<LegalReferenceStatus, "repealed">;
	};
};

export type LegalChecklistBySector = Record<SectorId, LegalReadinessItem[]>;

export function selectLegalReadinessItems(
	items: readonly LegalReadinessItem[],
	filters: {
		channel?: LegalReadinessItem["channel"];
		investorType?: string;
		geoId?: string;
	},
): LegalReadinessItem[] {
	return items.filter((item) => {
		const channelMatches =
			!filters.channel ||
			filters.channel === "both" ||
			item.channel === "both" ||
			item.channel === filters.channel;
		const investorMatches =
			!filters.investorType || item.investorType === filters.investorType;
		const geographyMatches =
			!filters.geoId || item.geoId === null || item.geoId === filters.geoId;
		return channelMatches && investorMatches && geographyMatches;
	});
}

export const LAW_INVESTMENT_2020 = {
	documentCode: "61/2020/QH14",
	title: {
		vi: "Luật Đầu tư 2020",
		en: "Law on Investment 2020",
	},
	issuingAuthority: {
		vi: "Quốc hội Việt Nam",
		en: "National Assembly of Vietnam",
	},
	issuedOn: "2020-06-17",
	effectiveFrom: "2021-01-01",
	effectiveTo: null,
	officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=143072",
	status: "effective" as const,
};

export const LAW_ENTERPRISES_2020 = {
	documentCode: "59/2020/QH14",
	title: {
		vi: "Luật Doanh nghiệp 2020",
		en: "Law on Enterprises 2020",
	},
	issuingAuthority: {
		vi: "Quốc hội Việt Nam",
		en: "National Assembly of Vietnam",
	},
	issuedOn: "2020-06-17",
	effectiveFrom: "2021-01-01",
	effectiveTo: null,
	officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=143069",
	status: "effective" as const,
};

const DECREE_31_2021 = {
	documentCode: "31/2021/NĐ-CP",
	title: {
		vi: "Nghị định 31/2021/NĐ-CP hướng dẫn Luật Đầu tư",
		en: "Decree 31/2021/ND-CP guiding the Law on Investment",
	},
	issuingAuthority: {
		vi: "Chính phủ Việt Nam",
		en: "Government of Vietnam",
	},
	issuedOn: "2021-03-26",
	effectiveFrom: "2021-03-26",
	effectiveTo: null,
	officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=147463",
	status: "effective" as const,
};

const DECREE_09_2018 = {
	documentCode: "09/2018/NĐ-CP",
	title: {
		vi: "Nghị định 09/2018/NĐ-CP về hoạt động mua bán hàng hóa của nhà đầu tư nước ngoài",
		en: "Decree 09/2018/ND-CP on goods trading and retail outlets by foreign-invested enterprises",
	},
	issuingAuthority: {
		vi: "Chính phủ Việt Nam",
		en: "Government of Vietnam",
	},
	issuedOn: "2018-01-15",
	effectiveFrom: "2018-01-15",
	effectiveTo: null,
	officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=127514",
	status: "effective" as const,
};

const DECREE_35_2022 = {
	documentCode: "35/2022/NĐ-CP",
	title: {
		vi: "Nghị định 35/2022/NĐ-CP về quản lý khu công nghiệp và khu kinh tế",
		en: "Decree 35/2022/ND-CP on management of industrial parks and economic zones",
	},
	issuingAuthority: {
		vi: "Chính phủ Việt Nam",
		en: "Government of Vietnam",
	},
	issuedOn: "2022-05-28",
	effectiveFrom: "2022-07-15",
	effectiveTo: null,
	officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=154572",
	status: "effective" as const,
};

const LAW_ENVIRONMENT_2020 = {
	documentCode: "72/2020/QH14",
	title: {
		vi: "Luật Bảo vệ môi trường 2020",
		en: "Law on Environmental Protection 2020",
	},
	issuingAuthority: {
		vi: "Quốc hội Việt Nam",
		en: "National Assembly of Vietnam",
	},
	issuedOn: "2020-11-17",
	effectiveFrom: "2022-01-01",
	effectiveTo: null,
	officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=145764",
	status: "effective" as const,
};

const LABOR_CODE_2019 = {
	documentCode: "45/2019/QH14",
	title: {
		vi: "Bộ luật Lao động 2019",
		en: "Labor Code 2019",
	},
	issuingAuthority: {
		vi: "Quốc hội Việt Nam",
		en: "National Assembly of Vietnam",
	},
	issuedOn: "2019-11-20",
	effectiveFrom: "2021-01-01",
	effectiveTo: null,
	officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=139256",
	status: "effective" as const,
};

const DECREE_163_2017 = {
	documentCode: "163/2017/NĐ-CP",
	title: {
		vi: "Nghị định 163/2017/NĐ-CP về kinh doanh dịch vụ logistics",
		en: "Decree 163/2017/ND-CP on logistics service business conditions",
	},
	issuingAuthority: {
		vi: "Chính phủ Việt Nam",
		en: "Government of Vietnam",
	},
	issuedOn: "2017-12-30",
	effectiveFrom: "2018-02-20",
	effectiveTo: null,
	officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=127147",
	status: "effective" as const,
};

const LAW_CUSTOMS_2014 = {
	documentCode: "54/2014/QH13",
	title: {
		vi: "Luật Hải quan 2014",
		en: "Law on Customs 2014",
	},
	issuingAuthority: {
		vi: "Quốc hội Việt Nam",
		en: "National Assembly of Vietnam",
	},
	issuedOn: "2014-06-23",
	effectiveFrom: "2015-01-01",
	effectiveTo: null,
	officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=36877",
	status: "effective" as const,
};

const DECREE_13_2023 = {
	documentCode: "13/2023/NĐ-CP",
	title: {
		vi: "Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân",
		en: "Decree 13/2023/ND-CP on personal data protection",
	},
	issuingAuthority: {
		vi: "Chính phủ Việt Nam",
		en: "Government of Vietnam",
	},
	issuedOn: "2023-04-17",
	effectiveFrom: "2023-07-01",
	effectiveTo: null,
	officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=160146",
	status: "effective" as const,
};

const LAW_CYBERSECURITY_2018 = {
	documentCode: "24/2018/QH14",
	title: {
		vi: "Luật An ninh mạng 2018",
		en: "Law on Cybersecurity 2018",
	},
	issuingAuthority: {
		vi: "Quốc hội Việt Nam",
		en: "National Assembly of Vietnam",
	},
	issuedOn: "2018-06-12",
	effectiveFrom: "2019-01-01",
	effectiveTo: null,
	officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=130198",
	status: "effective" as const,
};

const LAW_TELECOM_2023 = {
	documentCode: "24/2023/QH15",
	title: {
		vi: "Luật Viễn thông 2023 (dịch vụ trung tâm dữ liệu & điện toán đám mây)",
		en: "Law on Telecommunications 2023 (data center & cloud services)",
	},
	issuingAuthority: {
		vi: "Quốc hội Việt Nam",
		en: "National Assembly of Vietnam",
	},
	issuedOn: "2023-11-24",
	effectiveFrom: "2024-07-01",
	effectiveTo: null,
	officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=163951",
	status: "effective" as const,
};

const DECREE_80_2024 = {
	documentCode: "80/2024/NĐ-CP",
	title: {
		vi: "Nghị định 80/2024/NĐ-CP về cơ chế mua bán điện trực tiếp (DPPA)",
		en: "Decree 80/2024/ND-CP on Direct Power Purchase Agreement (DPPA)",
	},
	issuingAuthority: {
		vi: "Chính phủ Việt Nam",
		en: "Government of Vietnam",
	},
	issuedOn: "2024-07-03",
	effectiveFrom: "2024-07-03",
	effectiveTo: null,
	officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=168854",
	status: "effective" as const,
};

const LAW_HIGHTECH_2008 = {
	documentCode: "21/2008/QH12",
	title: {
		vi: "Luật Công nghệ cao 2008",
		en: "Law on High Technology 2008",
	},
	issuingAuthority: {
		vi: "Quốc hội Việt Nam",
		en: "National Assembly of Vietnam",
	},
	issuedOn: "2008-11-13",
	effectiveFrom: "2009-07-01",
	effectiveTo: null,
	officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=12333",
	status: "effective" as const,
};

const DECREE_182_2024 = {
	documentCode: "182/2024/NĐ-CP",
	title: {
		vi: "Nghị định 182/2024/NĐ-CP thành lập, quản lý và sử dụng Quỹ Hỗ trợ đầu tư",
		en: "Decree 182/2024/ND-CP on Investment Support Fund for high-tech & semiconductors",
	},
	issuingAuthority: {
		vi: "Chính phủ Việt Nam",
		en: "Government of Vietnam",
	},
	issuedOn: "2024-12-31",
	effectiveFrom: "2024-12-31",
	effectiveTo: null,
	officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=173475",
	status: "effective" as const,
};

const LAW_FOOD_SAFETY_2010 = {
	documentCode: "55/2010/QH12",
	title: {
		vi: "Luật An toàn thực phẩm 2010",
		en: "Law on Food Safety 2010",
	},
	issuingAuthority: {
		vi: "Quốc hội Việt Nam",
		en: "National Assembly of Vietnam",
	},
	issuedOn: "2010-06-17",
	effectiveFrom: "2011-07-01",
	effectiveTo: null,
	officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=25982",
	status: "effective" as const,
};

const DECREE_57_2018 = {
	documentCode: "57/2018/NĐ-CP",
	title: {
		vi: "Nghị định 57/2018/NĐ-CP về cơ chế, chính sách khuyến khích doanh nghiệp đầu tư vào nông nghiệp, nông thôn",
		en: "Decree 57/2018/ND-CP on incentives for enterprises investing in agriculture and rural areas",
	},
	issuingAuthority: {
		vi: "Chính phủ Việt Nam",
		en: "Government of Vietnam",
	},
	issuedOn: "2018-04-17",
	effectiveFrom: "2018-04-17",
	effectiveTo: null,
	officialUrl: "https://vbpl.vn/TW/Pages/vbpq-toanvan.aspx?ItemID=128770",
	status: "effective" as const,
};

const LAW_PDPL_2025 = {
	documentCode: "91/2025/QH15",
	title: {
		vi: "Luật Bảo vệ dữ liệu cá nhân 2025",
		en: "Law on Personal Data Protection 2025",
	},
	issuingAuthority: {
		vi: "Quốc hội Việt Nam",
		en: "National Assembly of Vietnam",
	},
	issuedOn: "2025-06-26",
	effectiveFrom: "2026-01-01",
	effectiveTo: null,
	officialUrl:
		"https://vanban.chinhphu.vn/?classid=1&docid=214590&pageid=27160&typegroupid=3",
	status: "effective" as const,
};

const LAW_ECOMMERCE_2025 = {
	documentCode: "122/2025/QH15",
	title: {
		vi: "Luật Thương mại điện tử 2025",
		en: "Law on E-Commerce 2025",
	},
	issuingAuthority: {
		vi: "Quốc hội Việt Nam",
		en: "National Assembly of Vietnam",
	},
	issuedOn: "2025-12-10",
	effectiveFrom: "2026-07-01",
	effectiveTo: null,
	officialUrl:
		"https://vanban.chinhphu.vn/?classid=1&docid=216503&pageid=27160&typegroupid=3",
	status: "effective" as const,
};

const DECREE_342_2026 = {
	documentCode: "342/2026/NĐ-CP",
	title: {
		vi: "Nghị định 342/2026/NĐ-CP về hoạt động mua bán hàng hóa của nhà đầu tư nước ngoài",
		en: "Decree 342/2026/ND-CP on goods trading activities of foreign investors",
	},
	issuingAuthority: {
		vi: "Chính phủ Việt Nam",
		en: "Government of Vietnam",
	},
	issuedOn: "2026-08-31",
	effectiveFrom: "2026-10-18",
	effectiveTo: null,
	officialUrl:
		"https://vanban.chinhphu.vn/?classid=1&docid=219372&orggroupid=2&pageid=27160",
	status: "effective" as const,
};

export const canonicalLegalReferences = [
	LAW_INVESTMENT_2020,
	LAW_ENTERPRISES_2020,
	DECREE_31_2021,
	DECREE_09_2018,
	DECREE_35_2022,
	LAW_ENVIRONMENT_2020,
	LABOR_CODE_2019,
	DECREE_163_2017,
	LAW_CUSTOMS_2014,
	DECREE_13_2023,
	LAW_CYBERSECURITY_2018,
	LAW_TELECOM_2023,
	DECREE_80_2024,
	LAW_HIGHTECH_2008,
	DECREE_182_2024,
	LAW_FOOD_SAFETY_2010,
	DECREE_57_2018,
	LAW_PDPL_2025,
	LAW_ECOMMERCE_2025,
	DECREE_342_2026,
] as const;

export const defaultLegalChecklistBySector: LegalChecklistBySector = {
	retail: [
		{
			id: "retail-scope-model",
			code: "RETAIL_SCOPE_MODEL",
			sector: "retail",
			geoId: null,
			investorType: "foreign_investor",
			channel: "both",
			displayOrder: 1,
			title: {
				vi: "Phạm vi ngành bán lẻ và tiếp cận thị trường",
				en: "Retail scope and market-access conditions",
			},
			checklistItem: {
				vi: "Xác định hoạt động bán lẻ, phân khúc khách hàng và mô hình vận hành.",
				en: "Define the retail activity, customer segment and operating model.",
			},
			advisoryNote: {
				vi: "Đối chiếu mã ngành VSIC/CPC và danh mục ngành nghề tiếp cận thị trường có điều kiện đối với nhà đầu tư nước ngoài.",
				en: "Cross-check VSIC/CPC codes against Vietnam's conditional market-access list for foreign investors.",
			},
			reviewStatus: "to_verify",
			reference: DECREE_31_2021,
		},
		{
			id: "retail-irc-erc",
			code: "RETAIL_IRC_ERC",
			sector: "retail",
			geoId: null,
			investorType: "foreign_investor",
			channel: "both",
			displayOrder: 2,
			title: {
				vi: "Giấy chứng nhận đầu tư (IRC) và đăng ký doanh nghiệp (ERC)",
				en: "Investment registration (IRC) and enterprise registration (ERC)",
			},
			checklistItem: {
				vi: "Kiểm tra yêu cầu về đầu tư, đăng ký kinh doanh và tỷ lệ sở hữu của nhà đầu tư.",
				en: "Verify investment, business registration and ownership requirements for the investor.",
			},
			advisoryNote: {
				vi: "Xác nhận cơ quan cấp phép (Sở Kế hoạch và Đầu tư hoặc Ban Quản lý KCN/KKT) theo địa bàn đã chọn.",
				en: "Confirm licensing authority (DPI or Industrial Park Management Board) for the selected provinces.",
			},
			reviewStatus: "needs_specialist_review",
			reference: LAW_INVESTMENT_2020,
		},
		{
			id: "retail-trading-ent",
			code: "RETAIL_TRADING_ENT",
			sector: "retail",
			geoId: null,
			investorType: "foreign_investor",
			channel: "offline",
			displayOrder: 3,
			title: {
				vi: "Giấy phép kinh doanh bán lẻ & kiểm tra nhu cầu kinh tế (ENT)",
				en: "Retail trading license and Economic Needs Test (ENT)",
			},
			checklistItem: {
				vi: "Kiểm tra điều kiện cấp Giấy phép kinh doanh, lập cơ sở bán lẻ và quy định ENT với Sở Công Thương.",
				en: "Check trading license, retail outlet establishment and ENT applicability with the Department of Industry and Trade.",
			},
			advisoryNote: {
				vi: "Cơ sở bán lẻ thứ hai trở đi ngoài trung tâm thương mại có thể thuộc diện thẩm định ENT tùy quy mô diện tích và loại hàng hóa.",
				en: "Second and subsequent retail outlets outside shopping malls may require an Economic Needs Test depending on size and goods.",
			},
			reviewStatus: "needs_specialist_review",
			reference: DECREE_09_2018,
		},
		{
			id: "retail-tax-labor-product",
			code: "RETAIL_TAX_LABOR_PRODUCT",
			sector: "retail",
			geoId: null,
			investorType: "foreign_investor",
			channel: "both",
			displayOrder: 4,
			title: {
				vi: "Nghĩa vụ doanh nghiệp, thuế, lao động và hàng hóa chuyên ngành",
				en: "Corporate governance, tax, employment and product compliance",
			},
			checklistItem: {
				vi: "Xác nhận nghĩa vụ thuế, lao động, ghi nhãn và giấy phép riêng của sản phẩm với chuyên gia tư vấn.",
				en: "Confirm tax, employment, labelling and product-specific obligations with qualified advisers.",
			},
			advisoryNote: {
				vi: "Kiểm tra thêm giấy phép chuyên ngành nếu phân phối thực phẩm, mỹ phẩm, dược phẩm hoặc hàng hóa chịu điều kiện riêng.",
				en: "Verify sector-specific permits when distributing food, cosmetics, pharmaceuticals or regulated goods.",
			},
			reviewStatus: "to_verify",
			reference: LAW_ENTERPRISES_2020,
		},
		{
			id: "retail-foreign-trading-342",
			code: "RETAIL_FOREIGN_TRADING_342",
			sector: "retail",
			geoId: null,
			investorType: "foreign_investor",
			channel: "both",
			displayOrder: 5,
			title: {
				vi: "Quy định mua bán hàng hóa và cơ sở bán lẻ theo Nghị định 342/2026/NĐ-CP",
				en: "Foreign goods-trading and retail outlet rules (Decree 342/2026/ND-CP)",
			},
			checklistItem: {
				vi: "Đối chiếu quy định chuyển tiếp hoặc thay thế đối với hoạt động mua bán hàng hóa và lập cơ sở bán lẻ của nhà đầu tư nước ngoài.",
				en: "Review applicable market-access, licensing and transition rules for foreign-invested goods trading and retail outlets.",
			},
			advisoryNote: {
				vi: "Chỉ áp dụng cho phân ngành mua bán hàng hóa/bán lẻ có hiệu lực từ 18/10/2026; không tự động suy rộng sang các ngành phi thương mại khác.",
				en: "Scoped specifically to retail goods trading (effective 2026-10-18); do not generalize by default to non-retail sectors.",
			},
			reviewStatus: "needs_specialist_review",
			reference: DECREE_342_2026,
		},
		{
			id: "retail-ecommerce-122",
			code: "RETAIL_ECOMMERCE_122",
			sector: "retail",
			geoId: null,
			investorType: "foreign_investor",
			channel: "online",
			displayOrder: 6,
			title: {
				vi: "Nghĩa vụ nền tảng & bán hàng trực tuyến theo Luật TMĐT 122/2025/QH15",
				en: "Online retail and platform compliance under E-Commerce Law 122/2025/QH15",
			},
			checklistItem: {
				vi: "Kiểm tra điều kiện cung cấp dịch vụ sàn, định danh người bán và nghĩa vụ công bố thông tin hàng hóa khi vận hành kênh TMĐT.",
				en: "Verify marketplace platform, seller verification and product disclosure obligations for online retail channels.",
			},
			advisoryNote: {
				vi: "Luật Thương mại điện tử 122/2025/QH15 có hiệu lực từ 01/07/2026; cần luật sư rà soát mô hình vận hành trực tuyến.",
				en: "Law 122/2025/QH15 takes effect 2026-07-01; specialist counsel should confirm online channel classification.",
			},
			reviewStatus: "needs_specialist_review",
			reference: LAW_ECOMMERCE_2025,
		},
	],
	manufacturing: [
		{
			id: "mfg-irc-incentives",
			code: "MFG_IRC_INCENTIVES",
			sector: "manufacturing",
			geoId: null,
			investorType: "foreign_investor",
			channel: "offline",
			displayOrder: 1,
			title: {
				vi: "Chủ trương đầu tư, IRC và địa bàn ưu đãi đầu tư",
				en: "Investment policy approval, IRC and incentive zones",
			},
			checklistItem: {
				vi: "Xác định dự án sản xuất có thuộc diện chấp thuận chủ trương đầu tư và kiểm tra điều kiện cấp IRC.",
				en: "Check whether the manufacturing project requires investment policy approval and confirm IRC conditions.",
			},
			advisoryNote: {
				vi: "Ưu đãi thuế/đất đai phụ thuộc cả ngành nghề khuyến khích và danh mục địa bàn ưu đãi theo phụ lục Nghị định 31/2021/NĐ-CP.",
				en: "Tax and land incentives depend on both encouraged sectors and geographical incentive lists under Decree 31/2021/ND-CP.",
			},
			reviewStatus: "needs_specialist_review",
			reference: LAW_INVESTMENT_2020,
		},
		{
			id: "mfg-ip-land",
			code: "MFG_IP_LAND",
			sector: "manufacturing",
			geoId: null,
			investorType: "foreign_investor",
			channel: "offline",
			displayOrder: 2,
			title: {
				vi: "Thuê đất khu công nghiệp, quy hoạch ngành và PCCC",
				en: "Industrial park land sublease, sector zoning and fire safety",
			},
			checklistItem: {
				vi: "Xác nhận ngành sản xuất phù hợp ngành thu hút của KCN, thời hạn thuê lại đất và giấy phép xây dựng/PCCC.",
				en: "Verify sector compatibility with the target industrial park, sublease term, construction and fire-safety permits.",
			},
			advisoryNote: {
				vi: "Làm việc trực tiếp với Ban Quản lý KCN tỉnh và chủ đầu tư hạ tầng về quy hoạch phân khu và đấu nối hạ tầng.",
				en: "Confirm zoning and utility connections directly with the provincial Industrial Park Management Board and park developer.",
			},
			reviewStatus: "to_verify",
			reference: DECREE_35_2022,
		},
		{
			id: "mfg-environment",
			code: "MFG_ENVIRONMENT",
			sector: "manufacturing",
			geoId: null,
			investorType: "foreign_investor",
			channel: "offline",
			displayOrder: 3,
			title: {
				vi: "Đánh giá tác động môi trường (ĐTM) và Giấy phép môi trường",
				en: "Environmental Impact Assessment (EIA) and Environmental Permit",
			},
			checklistItem: {
				vi: "Phân loại nhóm dự án môi trường để xác định yêu cầu lập ĐTM hoặc Giấy phép môi trường trước khi vận hành.",
				en: "Classify the project's environmental risk group to determine EIA or Environmental Permit obligations prior to operation.",
			},
			advisoryNote: {
				vi: "Thẩm quyền thẩm định (Bộ TN&MT hay UBND tỉnh) phụ thuộc nhóm dự án và lưu lượng phát thải.",
				en: "Approving authority (MONRE vs provincial People's Committee) depends on project risk classification and discharge volume.",
			},
			reviewStatus: "needs_specialist_review",
			reference: LAW_ENVIRONMENT_2020,
		},
		{
			id: "mfg-labor-workpermit",
			code: "MFG_LABOR_WORKPERMIT",
			sector: "manufacturing",
			geoId: null,
			investorType: "foreign_investor",
			channel: "offline",
			displayOrder: 4,
			title: {
				vi: "Lao động địa phương, an toàn vệ sinh lao động và chuyên gia nước ngoài",
				en: "Local employment, occupational safety and foreign work permits",
			},
			checklistItem: {
				vi: "Rà soát quy định hợp đồng lao động, BHXH, an toàn lao động và giấy phép lao động cho chuyên gia nước ngoài.",
				en: "Review employment contracts, social insurance, occupational safety and work-permit quotas for foreign specialists.",
			},
			advisoryNote: {
				vi: "Nhu cầu sử dụng lao động nước ngoài phải giải trình trước với cơ quan lao động địa phương.",
				en: "Demand for foreign personnel requires prior explanation and approval from local labour authorities.",
			},
			reviewStatus: "to_verify",
			reference: LABOR_CODE_2019,
		},
	],
	logistics: [
		{
			id: "log-business-conditions",
			code: "LOG_BUSINESS_CONDITIONS",
			sector: "logistics",
			geoId: null,
			investorType: "foreign_investor",
			channel: "both",
			displayOrder: 1,
			title: {
				vi: "Điều kiện kinh doanh dịch vụ logistics và tỷ lệ sở hữu nước ngoài",
				en: "Logistics business conditions and foreign equity caps",
			},
			checklistItem: {
				vi: "Đối chiếu từng phân nhóm dịch vụ logistics (vận tải biển, đường bộ, kho bãi, đại lý) với trần sở hữu nước ngoài.",
				en: "Check each logistics sub-service (maritime, road freight, warehousing, agency) against foreign ownership limits.",
			},
			advisoryNote: {
				vi: "Một số phân nhóm như vận tải đường bộ hoặc dịch vụ hỗ trợ vận tải biển yêu cầu liên doanh hoặc giới hạn tỷ lệ góp vốn theo cam kết WTO/FTA.",
				en: "Several sub-services (e.g., road transport, maritime auxiliary services) require joint ventures or equity caps under WTO/FTA commitments.",
			},
			reviewStatus: "needs_specialist_review",
			reference: DECREE_163_2017,
		},
		{
			id: "log-irc-land-warehouse",
			code: "LOG_IRC_LAND_WAREHOUSE",
			sector: "logistics",
			geoId: null,
			investorType: "foreign_investor",
			channel: "offline",
			displayOrder: 2,
			title: {
				vi: "Chấp thuận đầu tư kho bãi, ICD và quy hoạch hạ tầng kết nối",
				en: "Warehouse/ICD investment licensing and transport zoning",
			},
			checklistItem: {
				vi: "Kiểm tra điều kiện cấp IRC, mục đích sử dụng đất thương mại/kho bãi và kết nối giao thông cấp tỉnh.",
				en: "Verify IRC conditions, commercial/warehousing land-use zoning and provincial transport corridor connectivity.",
			},
			advisoryNote: {
				vi: "Phân biệt rõ quyền thuê lại đất trong KCN/KKT với thuê đất ngoài KCN cho trung tâm phân phối và ICD.",
				en: "Distinguish land-use rights inside industrial/economic zones versus outside zones for distribution centers and ICDs.",
			},
			reviewStatus: "to_verify",
			reference: LAW_INVESTMENT_2020,
		},
		{
			id: "log-customs-bonded",
			code: "LOG_CUSTOMS_BONDED",
			sector: "logistics",
			geoId: null,
			investorType: "foreign_investor",
			channel: "offline",
			displayOrder: 3,
			title: {
				vi: "Thủ tục hải quan, kho ngoại quan và đại lý làm thủ tục hải quan",
				en: "Customs procedures, bonded warehouses and customs brokerage",
			},
			checklistItem: {
				vi: "Xác nhận điều kiện thành lập kho ngoại quan/địa điểm thu gom hàng lẻ (CFS) và đăng ký đại lý hải quan.",
				en: "Confirm eligibility to operate bonded warehouses/CFS facilities and customs brokerage registration requirements.",
			},
			advisoryNote: {
				vi: "Kho ngoại quan và kho CFS cần đáp ứng diện tích tối thiểu, phần mềm kết nối dữ liệu và camera giám sát với cơ quan Hải quan.",
				en: "Bonded and CFS warehouses must satisfy minimum area, customs IT integration and CCTV supervision requirements.",
			},
			reviewStatus: "needs_specialist_review",
			reference: LAW_CUSTOMS_2014,
		},
		{
			id: "log-entity-subpermits",
			code: "LOG_ENTITY_SUBPERMITS",
			sector: "logistics",
			geoId: null,
			investorType: "foreign_investor",
			channel: "both",
			displayOrder: 4,
			title: {
				vi: "Đăng ký doanh nghiệp và giấy phép kinh doanh vận tải chuyên ngành",
				en: "Enterprise registration and specialised transport permits",
			},
			checklistItem: {
				vi: "Hoàn tất ERC đúng mã ngành và rà soát giấy phép kinh doanh vận tải bằng xe ô tô/đường thủy/hàng không nếu trực tiếp khai thác.",
				en: "Align ERC business lines and check road/inland-waterway/air transport operator permits if operating fleets directly.",
			},
			advisoryNote: {
				vi: "Kiểm tra cả nghĩa vụ PCCC kho hàng, vận chuyển hàng nguy hiểm và bảo hiểm trách nhiệm nghề nghiệp.",
				en: "Include warehouse fire-safety certification, dangerous-goods transport rules and carrier liability insurance.",
			},
			reviewStatus: "to_verify",
			reference: LAW_ENTERPRISES_2020,
		},
	],
	enterprise: [
		{
			id: "ent-market-access",
			code: "ENT_MARKET_ACCESS",
			sector: "enterprise",
			geoId: null,
			investorType: "foreign_investor",
			channel: "both",
			displayOrder: 1,
			title: {
				vi: "Tiếp cận thị trường cho dịch vụ CNTT, phần mềm và dịch vụ doanh nghiệp",
				en: "Market access for IT, software and enterprise services",
			},
			checklistItem: {
				vi: "Kiểm tra phạm vi dịch vụ công nghệ/tư vấn có thuộc ngành mở cửa 100% vốn nước ngoài hay có điều kiện riêng.",
				en: "Verify whether the proposed technology/consulting services permit 100% foreign ownership or carry sector conditions.",
			},
			advisoryNote: {
				vi: "Dịch vụ viễn thông có/không có hạ tầng mạng, trung gian thanh toán hoặc sàn TMĐT có điều kiện riêng ngoài dịch vụ phần mềm thuần túy.",
				en: "Telecom services, payment intermediaries and e-commerce marketplaces carry distinct licensing rules beyond pure software services.",
			},
			reviewStatus: "to_verify",
			reference: LAW_INVESTMENT_2020,
		},
		{
			id: "ent-irc-erc-office",
			code: "ENT_IRC_ERC_OFFICE",
			sector: "enterprise",
			geoId: null,
			investorType: "foreign_investor",
			channel: "both",
			displayOrder: 2,
			title: {
				vi: "Thành lập pháp nhân (IRC/ERC) và trụ sở hợp pháp",
				en: "Legal entity setup (IRC/ERC) and compliant office address",
			},
			checklistItem: {
				vi: "Xác nhận loại hình doanh nghiệp (TNHH/CP), người đại diện theo pháp luật cư trú tại Việt Nam và địa điểm thuê văn phòng hợp lệ.",
				en: "Confirm corporate structure (LLC/JSC), Vietnam-resident legal representative and valid commercial office lease.",
			},
			advisoryNote: {
				vi: "Địa chỉ trụ sở doanh nghiệp không được là căn hộ chung cư chỉ có chức năng để ở.",
				en: "Registered office addresses cannot be residential-only apartments.",
			},
			reviewStatus: "to_verify",
			reference: LAW_ENTERPRISES_2020,
		},
		{
			id: "ent-pdpd",
			code: "ENT_PDPD",
			sector: "enterprise",
			geoId: null,
			investorType: "foreign_investor",
			channel: "online",
			displayOrder: 3,
			title: {
				vi: "Bảo vệ dữ liệu cá nhân và hồ sơ đánh giá tác động (DPIA / TIA)",
				en: "Personal data protection and impact assessments (DPIA / TIA)",
			},
			checklistItem: {
				vi: "Rà soát nghĩa vụ lập hồ sơ đánh giá tác động xử lý dữ liệu cá nhân và chuyển dữ liệu cá nhân ra nước ngoài.",
				en: "Assess obligations to prepare and submit Personal Data Processing (DPIA) and Cross-Border Transfer (TIA) dossiers.",
			},
			advisoryNote: {
				vi: "Cần xác định rõ vai trò Bên kiểm soát dữ liệu / Bên xử lý dữ liệu và thời hạn nộp hồ sơ với cơ quan chuyên trách.",
				en: "Clarify Data Controller vs Data Processor roles and filing deadlines with the competent authority.",
			},
			reviewStatus: "needs_specialist_review",
			reference: DECREE_13_2023,
		},
		{
			id: "ent-cybersecurity",
			code: "ENT_CYBERSECURITY",
			sector: "enterprise",
			geoId: null,
			investorType: "foreign_investor",
			channel: "online",
			displayOrder: 4,
			title: {
				vi: "An ninh mạng, lưu trữ dữ liệu và tuân thủ dịch vụ số",
				en: "Cybersecurity, data localization and digital service compliance",
			},
			checklistItem: {
				vi: "Kiểm tra nghĩa vụ an toàn hệ thống thông tin và quy định lưu trữ dữ liệu tại Việt Nam nếu cung cấp dịch vụ trực tuyến.",
				en: "Review information-system security obligations and local data-storage triggers for online/cloud services.",
			},
			advisoryNote: {
				vi: "Tham vấn luật sư chuyên ngành công nghệ về ngưỡng áp dụng lưu trữ dữ liệu và hiện diện thương mại.",
				en: "Consult technology counsel on triggers for local data storage and commercial presence.",
			},
			reviewStatus: "needs_specialist_review",
			reference: LAW_CYBERSECURITY_2018,
		},
		{
			id: "ent-pdpl-91-2025",
			code: "ENT_PDPL_91_2025",
			sector: "enterprise",
			geoId: null,
			investorType: "foreign_investor",
			channel: "both",
			displayOrder: 5,
			title: {
				vi: "Tuân thủ Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15",
				en: "Personal Data Protection compliance under Law 91/2025/QH15",
			},
			checklistItem: {
				vi: "Rà soát căn cứ pháp lý thu thập, thời hạn lưu trữ, ẩn danh dữ liệu khảo sát và nghĩa vụ thông báo chuyển dữ liệu.",
				en: "Verify lawful basis, retention limits, survey anonymization and data-transfer notices under Law 91/2025/QH15.",
			},
			advisoryNote: {
				vi: "Luật 91/2025/QH15 có hiệu lực từ 01/01/2026; ưu tiên dữ liệu tổng hợp không định danh trong ECOM.",
				en: "Law 91/2025/QH15 is effective from 2026-01-01; ECOM stores only aggregated non-identifying survey data.",
			},
			reviewStatus: "needs_specialist_review",
			reference: LAW_PDPL_2025,
		},
		{
			id: "ent-ecommerce-122",
			code: "ENT_ECOMMERCE_122",
			sector: "enterprise",
			geoId: null,
			investorType: "foreign_investor",
			channel: "online",
			displayOrder: 6,
			title: {
				vi: "Nghĩa vụ dịch vụ số & giao kết điện tử theo Luật 122/2025/QH15",
				en: "Digital platform & e-commerce obligations (Law 122/2025/QH15)",
			},
			checklistItem: {
				vi: "Xác định mô hình dịch vụ doanh nghiệp có kích hoạt nghĩa vụ sàn hoặc nền tảng trung gian theo Luật TMĐT 2025.",
				en: "Assess whether enterprise SaaS or B2B portal features trigger intermediary platform duties under Law 122/2025/QH15.",
			},
			advisoryNote: {
				vi: "Cần đơn vị tư vấn pháp lý đánh giá phạm vi áp dụng nếu có giao dịch trực tuyến hoặc tích hợp thanh toán.",
				en: "Obtain independent counsel review if online transactions or payment facilitation are introduced.",
			},
			reviewStatus: "needs_specialist_review",
			reference: LAW_ECOMMERCE_2025,
		},
	],
	data_center: [
		{
			id: "dc-telecom-100-fdi",
			code: "DC_TELECOM_100_FDI",
			sector: "data_center",
			geoId: null,
			investorType: "foreign_investor",
			channel: "online",
			displayOrder: 1,
			title: {
				vi: "Điều kiện kinh doanh dịch vụ trung tâm dữ liệu & 100% vốn nước ngoài",
				en: "Data center & cloud service market-access (100% foreign equity)",
			},
			checklistItem: {
				vi: "Xác nhận mã ngành VSIC viễn thông / trung tâm dữ liệu theo Luật Viễn thông 2023 và thủ tục thông báo cung cấp dịch vụ.",
				en: "Confirm telecom/data-center VSIC classification under the 2023 Law on Telecommunications and service notification steps.",
			},
			advisoryNote: {
				vi: "Từ 01/01/2025, dịch vụ trung tâm dữ liệu và điện toán đám mây được phép 100% vốn đầu tư nước ngoài nhưng vẫn phải tuân thủ quy chuẩn kỹ thuật và an toàn thông tin.",
				en: "100% foreign equity is permitted for data center and cloud services under the 2023 Law, subject to technical and security compliance.",
			},
			reviewStatus: "needs_specialist_review",
			reference: LAW_TELECOM_2023,
		},
		{
			id: "dc-grid-dppa-mva",
			code: "DC_GRID_DPPA_MVA",
			sector: "data_center",
			geoId: null,
			investorType: "foreign_investor",
			channel: "offline",
			displayOrder: 2,
			title: {
				vi: "Thỏa thuận đấu nối lưới điện >= 20 MVA & cơ chế mua bán điện trực tiếp (DPPA)",
				en: "Grid interconnection (>= 20 MVA) & DPPA renewable pathway",
			},
			checklistItem: {
				vi: "Kiểm tra văn bản thỏa thuận đấu nối trạm biến áp 110kV/220kV dự phòng kép và điều kiện tham gia cơ chế DPPA với EVN/KCN.",
				en: "Verify dual 110kV/220kV substation interconnection commitments and DPPA eligibility with EVN and park operators.",
			},
			advisoryNote: {
				vi: "Phân biệt đấu nối qua lưới riêng KCN và đấu nối lưới điện quốc gia để bảo đảm công suất cam kết cho cụm AI/GPU.",
				en: "Confirm whether high-density MVA capacity is dedicated at plot level or shared across existing park tenants.",
			},
			reviewStatus: "needs_specialist_review",
			reference: DECREE_80_2024,
		},
		{
			id: "dc-flood-eia-fire",
			code: "DC_FLOOD_EIA_FIRE",
			sector: "data_center",
			geoId: null,
			investorType: "foreign_investor",
			channel: "offline",
			displayOrder: 3,
			title: {
				vi: "Miễn nhiễm ngập lụt (= 0), đánh giá ĐTM máy phát diesel & PCCC",
				en: "Zero flood exposure, backup-generator EIA & fire-safety clearance",
			},
			checklistItem: {
				vi: "Đối chiếu cốt san nền, rủi ro ngập lụt (= 0), giấy phép môi trường cho bể dầu/máy phát dự phòng và thẩm duyệt PCCC.",
				en: "Verify zero flood-hazard classification, EIA/environmental permits for backup fuel storage/generators, and fire-safety approval.",
			},
			advisoryNote: {
				vi: "Trung tâm dữ liệu Tier III/IV đòi hỏi cao trình không ngập và thiết kế hệ thống chữa cháy khí sạch đáp ứng QCVN PCCC.",
				en: "Tier III/IV facilities require zero-flood elevation verification and clean-agent fire suppression review.",
			},
			reviewStatus: "needs_specialist_review",
			reference: LAW_ENVIRONMENT_2020,
		},
		{
			id: "dc-cyber-localization",
			code: "DC_CYBER_LOCALIZATION",
			sector: "data_center",
			geoId: null,
			investorType: "foreign_investor",
			channel: "online",
			displayOrder: 4,
			title: {
				vi: "Bảo vệ dữ liệu cá nhân & an ninh mạng hạ tầng trọng yếu",
				en: "Data residency, cybersecurity & personal data protection",
			},
			checklistItem: {
				vi: "Rà soát cấp độ an toàn hệ thống thông tin, quy định lưu trữ dữ liệu và đánh giá tác động xử lý dữ liệu cá nhân.",
				en: "Assess information-system security grading, statutory local storage rules, and personal data processing impact filings.",
			},
			advisoryNote: {
				vi: "Cần xác định rõ vai trò giữa nhà đầu tư hạ tầng cho thuê chỗ đặt máy chủ (colocation) và đơn vị vận hành dữ liệu.",
				en: "Distinguish physical colocation landlord obligations from tenant application data-controller compliance.",
			},
			reviewStatus: "to_verify",
			reference: LAW_CYBERSECURITY_2018,
		},
	],
	semiconductor: [
		{
			id: "semi-hightech-cert",
			code: "SEMI_HIGHTECH_CERT",
			sector: "semiconductor",
			geoId: null,
			investorType: "foreign_investor",
			channel: "offline",
			displayOrder: 1,
			title: {
				vi: "Chấp thuận đặt tại Khu Công nghệ cao & chứng nhận hoạt động công nghệ cao",
				en: "High-Tech Park admission & High-Tech Activity Certificate",
			},
			checklistItem: {
				vi: "Kiểm tra điều kiện tỷ lệ chi R&D, nhân lực trình độ đại học trở lên và ngành nghề bán dẫn thuộc danh mục công nghệ cao được ưu tiên.",
				en: "Verify R&D spend ratios, qualified STEM headcount thresholds, and priority semiconductor classification under High-Tech Law rules.",
			},
			advisoryNote: {
				vi: "Ban Quản lý KCNC Hòa Lạc, TP.HCM, Đà Nẵng thẩm định trực tiếp hồ sơ công nghệ trước khi cấp IRC.",
				en: "High-Tech Park Management Boards (Hoa Lac, HCMC, Da Nang) review technology compliance prior to IRC issuance.",
			},
			reviewStatus: "needs_specialist_review",
			reference: LAW_HIGHTECH_2008,
		},
		{
			id: "semi-support-fund",
			code: "SEMI_SUPPORT_FUND",
			sector: "semiconductor",
			geoId: null,
			investorType: "foreign_investor",
			channel: "offline",
			displayOrder: 2,
			title: {
				vi: "Điều kiện tiếp cận Quỹ Hỗ trợ Đầu tư (NĐ 182/2024/NĐ-CP) & ưu đãi KCNC",
				en: "Investment Support Fund (Decree 182/2024) & HTP incentive eligibility",
			},
			checklistItem: {
				vi: "Đối chiếu quy mô vốn đầu tư/doanh thu tối thiểu và hạng mục hỗ trợ chi phí đào tạo nhân lực, R&D và tài sản cố định.",
				en: "Check minimum CAPEX/revenue thresholds and eligible direct grant categories for training, R&D, and fixed assets.",
			},
			advisoryNote: {
				vi: "Cơ chế hỗ trợ tiền mặt áp dụng bổ sung song song hoặc thay thế ưu đãi thuế đối với doanh nghiệp chịu tác động Thuế tối thiểu toàn cầu (Pillar 2).",
				en: "Evaluate cash-grant interaction with Global Minimum Tax (Pillar 2) before locking financial model assumptions.",
			},
			reviewStatus: "needs_specialist_review",
			reference: DECREE_182_2024,
		},
		{
			id: "semi-upw-chemical-eia",
			code: "SEMI_UPW_CHEMICAL_EIA",
			sector: "semiconductor",
			geoId: null,
			investorType: "foreign_investor",
			channel: "offline",
			displayOrder: 3,
			title: {
				vi: "Hạ tầng nước siêu tinh khiết (UPW), hóa chất bán dẫn & ĐTM nước thải loại A",
				en: "Ultra-pure water (UPW) supply, chemical handling & Class-A wastewater EIA",
			},
			checklistItem: {
				vi: "Xác nhận công suất cấp nước thô cho trạm UPW, giấy phép sử dụng/lưu trữ tiền chất hóa học và khả năng đấu nối nước thải chuẩn A.",
				en: "Confirm raw-water allocation for UPW treatment, hazardous/precursor chemical licensing, and Class-A industrial effluent capacity.",
			},
			advisoryNote: {
				vi: "Dự án đóng gói/kiểm thử (ATP) hoặc chế tạo wafer cần kiểm tra giới hạn thông số flo, kim loại nặng và amoni tại nhà máy xử lý tập trung KCN.",
				en: "Verify fluoride, heavy-metal, and solvent pre-treatment discharge limits at the park's central treatment plant.",
			},
			reviewStatus: "needs_specialist_review",
			reference: LAW_ENVIRONMENT_2020,
		},
		{
			id: "semi-stem-customs",
			code: "SEMI_STEM_CUSTOMS",
			sector: "semiconductor",
			geoId: null,
			investorType: "foreign_investor",
			channel: "both",
			displayOrder: 4,
			title: {
				vi: "Giấy phép lao động chuyên gia STEM & thông quan thiết bị phòng sạch công nghệ cao",
				en: "Foreign STEM specialist work permits & high-tech customs clearance",
			},
			checklistItem: {
				vi: "Kiểm tra điều kiện miễn/cấp giấy phép lao động cho kỹ sư bán dẫn nước ngoài và danh mục máy móc nhập khẩu tạo tài sản cố định được miễn thuế.",
				en: "Review foreign specialist work-permit rules and duty-exempt machinery/cleanroom equipment import registration.",
			},
			advisoryNote: {
				vi: "Thủ tục miễn thuế nhập khẩu máy móc đã qua sử dụng trong dây chuyền bán dẫn tuân theo tiêu chuẩn tuổi thiết bị của Bộ KH&CN.",
				en: "Any imported used equipment is subject to statutory age and technical standards prior to customs clearance.",
			},
			reviewStatus: "to_verify",
			reference: LABOR_CODE_2019,
		},
	],
	agritech_coldchain: [
		{
			id: "agri-food-safety-haccp",
			code: "AGRI_FOOD_SAFETY_HACCP",
			sector: "agritech_coldchain",
			geoId: null,
			investorType: "foreign_investor",
			channel: "both",
			displayOrder: 1,
			title: {
				vi: "Điều kiện an toàn thực phẩm, kho lạnh & chứng nhận HACCP/ISO 22000",
				en: "Food safety licensing, cold-storage hygiene & HACCP readiness",
			},
			checklistItem: {
				vi: "Kiểm tra thẩm quyền cấp Giấy chứng nhận cơ sở đủ điều kiện ATTP (Bộ NN&PTNT / Bộ Công Thương / Bộ Y tế) và quy chuẩn thiết kế kho lạnh.",
				en: "Confirm food-safety licensing authority (MARD/MOIT/MOH) and statutory cold-storage construction/hygiene requirements.",
			},
			advisoryNote: {
				vi: "Doanh nghiệp xuất khẩu thủy sản, nông sản chế biến cần chứng nhận HACCP/ISO 22000 và mã số cơ sở xuất khẩu.",
				en: "Export-oriented cold facilities require HACCP/ISO 22000 alignment and phytosanitary/veterinary quarantine clearance.",
			},
			reviewStatus: "needs_specialist_review",
			reference: LAW_FOOD_SAFETY_2010,
		},
		{
			id: "agri-decree57-land-tax",
			code: "AGRI_DECREE57_LAND_TAX",
			sector: "agritech_coldchain",
			geoId: null,
			investorType: "foreign_investor",
			channel: "offline",
			displayOrder: 2,
			title: {
				vi: "Chính sách ưu đãi nông nghiệp CNC & miễn giảm tiền thuê đất (NĐ 57/2018)",
				en: "Agritech & rural cold-storage incentives (Decree 57/2018/ND-CP)",
			},
			checklistItem: {
				vi: "Đối chiếu quy mô dự án bảo quản, chế biến nông sản thuộc danh mục được miễn giảm tiền thuê đất và hỗ trợ hạ tầng vùng nguyên liệu.",
				en: "Check agricultural preservation and processing eligibility for land-rent exemption and infrastructure support.",
			},
			advisoryNote: {
				vi: "Cần đối chiếu điều kiện tiếp cận đất nông nghiệp và quyền chuyển mục đích sử dụng đất đối với tổ chức có vốn đầu tư nước ngoài.",
				en: "Foreign-invested entities must confirm permitted agricultural land-use rights and zoning conversion limits.",
			},
			reviewStatus: "needs_specialist_review",
			reference: DECREE_57_2018,
		},
		{
			id: "agri-bonded-reefer-customs",
			code: "AGRI_BONDED_REEFER_CUSTOMS",
			sector: "agritech_coldchain",
			geoId: null,
			investorType: "foreign_investor",
			channel: "offline",
			displayOrder: 3,
			title: {
				vi: "Kho ngoại quan lạnh, kiểm dịch thực/động vật & hạ tầng cảng xuất khẩu",
				en: "Cold bonded warehousing, quarantine inspection & export port customs",
			},
			checklistItem: {
				vi: "Xác nhận điều kiện thành lập kho ngoại quan lạnh (nếu lưu hàng xuất nhập khẩu) và luồng thông quan kiểm dịch tại cảng.",
				en: "Verify bonded cold-warehouse licensing criteria and port quarantine/customs inspection clearance processes.",
			},
			advisoryNote: {
				vi: "Bố trí kho gần cửa khẩu/cảng container lạnh giúp giảm rủi ro đứt gãy chuỗi lạnh khi kiểm hóa thực tế.",
				en: "Siting within 60 minutes of reefer port terminals reduces thermal excursion during physical customs inspection.",
			},
			reviewStatus: "to_verify",
			reference: LAW_CUSTOMS_2014,
		},
		{
			id: "agri-water-wastewater",
			code: "AGRI_WATER_WASTEWATER",
			sector: "agritech_coldchain",
			geoId: null,
			investorType: "foreign_investor",
			channel: "offline",
			displayOrder: 4,
			title: {
				vi: "Giấy phép xả thải hữu cơ (BOD/COD) & an toàn môi chất lạnh công nghiệp",
				en: "Organic effluent permitting (BOD/COD) & industrial refrigerant safety",
			},
			checklistItem: {
				vi: "Kiểm tra quy chuẩn xử lý nước thải chế biến thực phẩm (QCVN 40/QCVN 11) và hồ sơ an toàn hóa chất đối với hệ thống lạnh NH3/CO2.",
				en: "Review food-processing wastewater limits and chemical safety plans for industrial ammonia (NH3) or CO2 refrigeration.",
			},
			advisoryNote: {
				vi: "Hệ thống làm lạnh dùng NH3 yêu cầu khoảng cách an toàn, kế hoạch ứng phó sự cố hóa chất và PCCC định kỳ.",
				en: "Ammonia refrigeration installations trigger chemical incident-response plans and statutory safety buffer checks.",
			},
			reviewStatus: "to_verify",
			reference: LAW_ENVIRONMENT_2020,
		},
	],
};

export type ReadinessSummary = {
	completedCount: number;
	totalCount: number;
	completionPercent: number;
	counselReferenceRecorded: boolean;
	advisoryOutcome:
		| "not_started_to_verify"
		| "in_progress_to_verify"
		| "prepared_requires_specialist_verification"
		| "counsel_reference_recorded_advisory_only";
	/** Always false: this advisory tool never certifies legal eligibility or approval. */
	investmentEligibilityCertified: false;
};

export function summarizeLegalReadiness(
	items: readonly LegalReadinessItem[],
	checkedIds: readonly string[],
	counselReference?: string,
): ReadinessSummary {
	const itemIds = new Set(items.map((item) => item.id));
	const completedCount = checkedIds.filter((id) => itemIds.has(id)).length;
	const totalCount = items.length;
	const completionPercent =
		totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);
	const counselReferenceRecorded = Boolean(counselReference?.trim());

	let advisoryOutcome: ReadinessSummary["advisoryOutcome"] =
		"not_started_to_verify";
	if (completedCount === 0) {
		advisoryOutcome = "not_started_to_verify";
	} else if (completedCount < totalCount) {
		advisoryOutcome = "in_progress_to_verify";
	} else if (counselReferenceRecorded) {
		advisoryOutcome = "counsel_reference_recorded_advisory_only";
	} else {
		advisoryOutcome = "prepared_requires_specialist_verification";
	}

	return {
		completedCount,
		totalCount,
		completionPercent,
		counselReferenceRecorded,
		advisoryOutcome,
		investmentEligibilityCertified: false,
	};
}

export type LegalReadinessExportPayload = {
	advisoryOnly: true;
	investmentEligibilityCertified: false;
	eligibilityNotice: string;
	generatedAt: string;
	locale: Locale;
	sector: SectorId;
	sectorLabel: string;
	selectedProvinces: Array<{ id: string; name: string }>;
	counselReference: string | null;
	summary: ReadinessSummary;
	items: Array<{
		code: string;
		title: string;
		checklistItem: string;
		completed: boolean;
		reviewStatus: LegalReadinessItem["reviewStatus"];
		channel: LegalReadinessItem["channel"];
		investorType: string;
		documentCode: string;
		documentTitle: string;
		issuingAuthority: string;
		issuedOn: string;
		effectiveFrom: string;
		effectiveTo: string | null;
		referenceStatus: LegalReadinessItem["reference"]["status"];
		officialUrl: string;
		advisoryNote: string | null;
	}>;
};

export function buildLegalReadinessExport(input: {
	sector: SectorId;
	sectorLabel: string;
	locale: Locale;
	items: readonly LegalReadinessItem[];
	checkedIds: readonly string[];
	selectedProvinces: Array<{ id: string; name: string }>;
	counselReference?: string;
	generatedAt?: Date;
}): LegalReadinessExportPayload {
	const checkedSet = new Set(input.checkedIds);
	const trimmedCounsel = input.counselReference?.trim() || null;
	const summary = summarizeLegalReadiness(
		input.items,
		input.checkedIds,
		trimmedCounsel ?? undefined,
	);
	const pick = (pair: { vi: string; en: string }) =>
		input.locale === "vi" ? pair.vi : pair.en;

	return {
		advisoryOnly: true,
		investmentEligibilityCertified: false,
		eligibilityNotice:
			input.locale === "vi"
				? "Chỉ mang tính chất tham khảo chuẩn bị hồ sơ; không phải ý kiến pháp lý và không xác nhận đủ điều kiện hay được chấp thuận đầu tư nếu chưa có xác minh của chuyên gia/cơ quan có thẩm quyền."
				: "Advisory planning checklist only; not legal advice and does not certify investment eligibility or approval without documented expert and authority verification.",
		generatedAt: (input.generatedAt ?? new Date()).toISOString(),
		locale: input.locale,
		sector: input.sector,
		sectorLabel: input.sectorLabel,
		selectedProvinces: input.selectedProvinces,
		counselReference: trimmedCounsel,
		summary,
		items: input.items.map((item) => ({
			code: item.code,
			title: pick(item.title),
			checklistItem: pick(item.checklistItem),
			completed: checkedSet.has(item.id),
			reviewStatus: item.reviewStatus,
			channel: item.channel,
			investorType: item.investorType,
			documentCode: item.reference.documentCode,
			documentTitle: pick(item.reference.title),
			issuingAuthority: pick(item.reference.issuingAuthority),
			issuedOn: item.reference.issuedOn,
			effectiveFrom: item.reference.effectiveFrom,
			effectiveTo: item.reference.effectiveTo,
			referenceStatus: item.reference.status,
			officialUrl: safeSourceUrl(item.reference.officialUrl) ?? "",
			advisoryNote: item.advisoryNote ? pick(item.advisoryNote) : null,
		})),
	};
}

export function legalReadinessToCsv(
	payload: LegalReadinessExportPayload,
): string {
	const header = [
		"sector",
		"provinces",
		"generated_at",
		"advisory_only",
		"eligibility_certified",
		"advisory_outcome",
		"counsel_reference",
		"requirement_code",
		"title",
		"checklist_item",
		"completed",
		"review_status",
		"channel",
		"document_code",
		"document_title",
		"issuing_authority",
		"effective_from",
		"reference_status",
		"official_url",
		"advisory_note",
	];
	const provinceNames = payload.selectedProvinces
		.map((province) => province.name)
		.join("; ");
	const rows = payload.items.map((item) => [
		payload.sectorLabel,
		provinceNames,
		payload.generatedAt,
		"true",
		"false",
		payload.summary.advisoryOutcome,
		payload.counselReference ?? "",
		item.code,
		item.title,
		item.checklistItem,
		item.completed ? "yes" : "no",
		item.reviewStatus,
		item.channel,
		item.documentCode,
		item.documentTitle,
		item.issuingAuthority,
		item.effectiveFrom,
		item.referenceStatus,
		item.officialUrl,
		item.advisoryNote ?? "",
	]);
	const lines = [
		header.map((cell) => spreadsheetCsvCell(cell)).join(","),
		...rows.map((row) => row.map((cell) => spreadsheetCsvCell(cell)).join(",")),
	];
	return `\uFEFF${lines.join("\r\n")}\r\n`;
}
