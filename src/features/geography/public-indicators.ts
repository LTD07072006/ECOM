import rents from "../../../data/communes/rents.json";
import roles from "../../../data/communes/roles.json";
import estimates from "../../../data/communes/urban.json";

const sectors: Record<string, [string, string]> = {
	bank: ["Giao dịch ngân hàng Vietcombank", "Vietcombank banking services"],
	textiles: ["Dệt", "Textiles"],
	garments: ["May mặc", "Garments"],
	yarn: ["Sợi", "Yarn"],
	footwear: ["Giày dép", "Footwear"],
	steel: ["Thép", "Steel"],
	plastics: ["Nhựa", "Plastics"],
	rubber: ["Cao su", "Rubber"],
	cement: ["Xi măng", "Cement"],
	paper: ["Giấy", "Paper"],
	food: ["Thực phẩm", "Food"],
	seafood: ["Thủy sản", "Seafood"],
	feed: ["Thức ăn chăn nuôi", "Animal feed"],
	beer: ["Bia", "Beer"],
	electronics: ["Điện tử", "Electronics"],
	wood: ["Chế biến gỗ", "Wood processing"],
	bricks: ["Gạch", "Bricks"],
	ceramics: ["Gốm", "Ceramics"],
	power: ["Điện năng", "Power generation"],
	hotel: ["Khách sạn", "Hotels"],
	hospital: ["Bệnh viện", "Hospitals"],
	retail: ["Bán lẻ", "Retail"],
	transport: ["Vận tải", "Transport"],
	cars: ["Ô tô", "Automotive"],
	autoparts: ["Linh kiện ô tô", "Auto parts"],
	fertilizer: ["Phân bón", "Fertilizers"],
	chemicals: ["Hóa chất", "Chemicals"],
	metal: ["Sản phẩm kim loại", "Metal products"],
	mining: ["Khai khoáng", "Mining"],
	batteries: ["Pin", "Batteries"],
	packaging: ["Bao bì", "Packaging"],
	coffee: ["Chế biến cà phê", "Coffee processing"],
	tea: ["Chế biến chè", "Tea processing"],
};
const activities: Record<string, Record<string, number>> = roles;
const urban: Record<string, Record<string, number>> = estimates;
// Hải Phòng, November 2026 listings and competitive offers. Asset number, annual floor price and denominator.
const offers: Record<string, (number | string)[][]> = rents;
export function publicIndicators(province: string, code: string) {
	const sources: { vi: string; en: string; url: string }[] = [];
	const add = (vi: string, en: string, url: string) =>
		sources.push({ vi, en, url });
	const share = urban[province]?.[code] ?? null;
	const labels: [string, string][] = [];
	if (code === "03598") {
		labels.push([
			"Vùng chè, theo kế hoạch sản xuất 2026",
			"Tea growing, 2026 production plan",
		]);
		add(
			"UBND xã Tân Uyên · kế hoạch 2026",
			"Tân Uyên commune · 2026 plan",
			"https://xatanuyen.laichau.gov.vn/tin-tuc-su-kien/kinh-te/hoi-nghi-giao-chi-tieu-ke-hoach-phat-trien-kinh-te-xa-hoi-nam-2026.html",
		);
	}
	if (code === "03127") {
		labels.push([
			"Du lịch và dịch vụ lưu trú · báo cáo chung với Mường Thanh",
			"Tourism and lodging · joint report with Mường Thanh",
		]);
		add(
			"Phường Điện Biên Phủ · 2026",
			"Điện Biên Phủ ward · 2026",
			"https://dienbienphu.dienbien.gov.vn/TIN_TUC/View/?PageIndex=13&UserKey=Thuong-truc-Tinh-uy-lam-viec-voi-dang-uy-phuong-Dien-Bien-Phu-va-Muong-Thanh",
		);
	}
	if (code === "00145") {
		labels.push([
			"Thương mại và dịch vụ ăn uống, gồm 5 chợ dân sinh",
			"Retail and food services, including five local markets",
		]);
		add(
			"UBND phường Long Biên · 04/2026",
			"Long Biên ward · Apr 2026",
			"https://longbien.hanoi.gov.vn/cong-tac-lanh-dao-chi-dao-giai-quyet-5-diem-nghen-phuong-long-bien/chung-tay-bao-dam-an-toan-thuc-pham-vi-suc-khoe-cong-dong-281126042916505643.htm",
		);
	}
	for (const [tag, page] of Object.entries(activities[code] ?? {})) {
		const pair = sectors[tag];
		labels.push(pair);
		if (tag === "bank")
			add(
				`Vietcombank · 07/2025, tr. ${page}`,
				`Vietcombank · Jul 2025, p. ${page}`,
				"https://www.vietcombank.com.vn/-/media/Project/VCB-Sites/VCB/Tin-tuc/2025/Vietcombank/Vietcombank_202507/Vietcombank_20250701/20250701_Phu-luc-dia-chi-moi-CN-va-PGD-dinh-kem-QD-2221.pdf?ts=20250702093820#page=" +
					page,
			);
		else
			add(
				`${pair[0]} · QĐ 42/2026, tr. ${page}`,
				`${pair[1]} · Decision 42/2026, p. ${page}`,
				"https://datafiles.chinhphu.vn/cpp/files/vbpq/2026/8/42_2026_qd-ttg_10082026_1-signed.pdf#page=" +
					page,
			);
	}
	let demand = null;
	if (code === "10525") {
		demand = {
			vi: "Sức mua giảm trong ba ngày đầu Tết 2026.",
			en: "Demand declined over the first three days of Lunar New Year 2026.",
		};
		add(
			"UBND phường Hải Dương · 02/2026, tr. 2",
			"Hải Dương ward · Feb 2026, p. 2",
			"https://cdn.haiphong.gov.vn/gov-hpg/6804/tintuc/2026/3/bao-cao-ktxh-thang-2.2026.signed639081282403763155.pdf#page=2",
		);
	}
	if (code === "21349") {
		demand = {
			vi: "Sức mua tăng nhẹ cận Tết 2026.",
			en: "Demand rose slightly ahead of Lunar New Year 2026.",
		};
		add(
			"UBND xã Sơn Mai · 02/2026, tr. 2",
			"Sơn Mai commune · Feb 2026, p. 2",
			"https://sonmai.quangngai.gov.vn/upload/2007046/20260222/BC%20t%C3%ACnh%20h%C3%ACnh%20tr%C6%B0%E1%BB%9Bc%2C%20trong%20v%C3%A0%20sau%20T%E1%BA%BFt%20B%C3%ADnh%20Ng%E1%BB%8D%20n%C4%83m%202026%2C.pdf#page=2",
		);
	}
	const assets = offers[code];
	let rent = null;
	if (province === "31" && assets) {
		const format = (vi: boolean) =>
			assets
				.map(([id, price, type]) => {
					const unit =
						type === "land" ? (vi ? "đất" : "land") : vi ? "sàn" : "floor";
					return `TPHP${String(id).padStart(3, "0")} · ${Number(price).toLocaleString(vi ? "vi-VN" : "en-US")} ${vi ? `đ/m² ${unit}/năm` : `VND/m² of ${unit}/year`}`;
				})
				.join(" · ");
		rent = {
			vi:
				"Giá sàn tài sản công cho thương mại, dịch vụ (11/2026). " +
				format(true),
			en: `Public commercial property price floors (Nov 2026). ${format(false)}`,
		};
		if (assets.some(([id]) => Number(id) >= 104))
			add(
				"Hải Phòng · niêm yết đợt 2",
				"Hải Phòng · second listing",
				"https://cdn.haiphong.gov.vn/gov-hpg/6848/tintuc/2026/11/pl1-niem-yet-gia639311960414240599.pdf",
			);
		if (assets.some(([id]) => Number(id) >= 18 && Number(id) < 104))
			add(
				"Hải Phòng · chào giá đợt 1, phụ lục 2",
				"Hải Phòng · first bidding round, appendix 2",
				"https://cdn.haiphong.gov.vn/gov-hpg/1/tintuc/2026/11/phu-luc-2.-danh-muc-cho-thue-theo-pt-chao-gia-canh-tranh639307629179515699.pdf",
			);
		if (assets.some(([id]) => Number(id) < 18))
			add(
				"Hải Phòng · 707/TB-UBND, phụ lục 1",
				"Hải Phòng · 707/TB-UBND, appendix 1",
				"https://cdn.haiphong.gov.vn/gov-hpg/6768/tintuc/2026/11/phu-luc-1.-danh-muc-cho-thue-theo-pt-niem-yet-gia.signed639307894634311483.pdf",
			);
	}
	if (code === "00145") {
		rent = {
			vi: "Bãi đỗ xe tạm · giá khởi điểm năm 2025 là 253.620 đ/m² đất/năm. Chưa xác minh giá mặt bằng bán lẻ.",
			en: "Temporary parking · 2025 opening price of 253,620 VND/m² of land/year. Retail rents unverified.",
		};
		add(
			"Hà Nội · thông báo thuê đất 2025",
			"Hà Nội · 2025 land lease notice",
			"https://hanoi.gov.vn/tin-dia-phuong/cong-khai-lua-chon-thue-dat-ngan-han-02-khu-dat-thua-dat-tren-dia-ban-phuong-long-bien-4251031090342353.htm",
		);
	}
	return { sources, share, rent, demand, labels };
}
